import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { Transaction } from 'ethers';
import { backend, defaultDataDir, lockDirectory, readJournal, saveJournal, createEngine, restore, capture, appendMined } from './persistence.js';

const reads = new Set(['web3_clientVersion','web3_sha3','net_version','net_listening','net_peerCount',
  'eth_chainId','eth_blockNumber','eth_accounts','eth_coinbase','eth_syncing','eth_gasPrice','eth_maxPriorityFeePerGas',
  'eth_feeHistory','eth_getBalance','eth_getCode','eth_getStorageAt','eth_getTransactionCount',
  'eth_call','eth_estimateGas','eth_getLogs','eth_getBlockByNumber','eth_getBlockByHash',
  'eth_getTransactionByHash','eth_getTransactionReceipt','eth_getTransactionByBlockHashAndIndex',
  'eth_getTransactionByBlockNumberAndIndex','eth_getBlockTransactionCountByHash','eth_getBlockTransactionCountByNumber',
  'eth_newFilter','eth_newBlockFilter','eth_getFilterChanges','eth_getFilterLogs','eth_uninstallFilter']);
const writes = new Set(['eth_sendRawTransaction','eth_sendTransaction']);

export async function startPersistentNode({ dataDir = defaultDataDir, port = 8545, allowFresh = false, log = console.log } = {}) {
  const file = path.join(dataDir, 'chain.json');
  const unlock = lockDirectory(dataDir);
  let engine, journal, queue = Promise.resolve(), ready = false, stopped = false, fatal;
  const server = http.createServer(async (req, res) => {
    const origin = req.headers.origin;
    const hostPort = server.address()?.port;
    if (![ `127.0.0.1:${hostPort}`, `localhost:${hostPort}` ].includes(req.headers.host) ||
      (origin && !/^http:\/\/(127\.0\.0\.1|localhost):(8080|3000)$/.test(origin) && !/^(?:(?:chrome|moz)-)?extension:\/\/[a-zA-Z0-9-]+$/.test(origin))) {
      res.writeHead(403); res.end('Local AgriChain access only.'); return;
    }
    if (origin) { res.setHeader('Access-Control-Allow-Origin', origin); res.setHeader('Vary', 'Origin'); }
    res.setHeader('Access-Control-Allow-Headers', 'content-type'); res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
    if (req.method !== 'POST') { res.writeHead(405); res.end('Use a JSON-RPC client.'); return; }
    res.setHeader('Content-Type', 'application/json');
    if (!ready || stopped) { res.writeHead(503); res.end(JSON.stringify({ error: 'Chain is restoring or stopping. Please wait.' })); return; }
    let chunks = [], size = 0;
    try {
      for await (const chunk of req) { size += chunk.length; if (size > 2*1024*1024) { res.writeHead(413); res.end(); return; } chunks.push(chunk); }
      const body = JSON.parse(Buffer.concat(chunks));
      if (Array.isArray(body) && (!body.length || body.length > 100)) throw Error('Invalid RPC batch.');
      const run = async () => {
        const result = [];
        for (const item of Array.isArray(body) ? body : [body]) result.push(await handle(item));
        return Array.isArray(body) ? result : result[0];
      };
      const task = queue.then(run); queue = task.catch(() => {});
      res.end(JSON.stringify(await task));
    } catch (e) { res.end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: e.message } })); }
  });
  server.requestTimeout = 30000;

  async function handle(item) {
    const reply = { jsonrpc: '2.0', id: item?.id ?? null };
    try {
      if (stopped) throw Error('Chain is stopping. Retry after restarting.');
      if (!item || item.jsonrpc !== '2.0' || typeof item.method !== 'string' || (item.params !== undefined && !Array.isArray(item.params))) throw Object.assign(Error('Invalid JSON-RPC request.'), { code: -32600 });
      if (fatal) throw Error('Chain stopped accepting requests because saving failed. ' + fatal.message);
      const { method, params = [] } = item;
      if (method === 'agrichain_status') return { ...reply, result: { persistent: true, blockNumber: journal.blocks.length-1, blockHash: journal.blocks.at(-1).header.hash, file } };
      // Replaying old timestamps leaves Hardhat's simulated time behind the wall
      // clock. Refresh the pending block before gas estimation AND submission.
      // Historical blocks are unchanged; the next mined timestamp is journalled.
      if (method === 'eth_estimateGas' || writes.has(method)) {
        const latest = await engine.rpc('eth_getBlockByNumber', ['latest', false]);
        await engine.rpc('evm_setNextBlockTimestamp', [Math.max(Math.floor(Date.now()/1000), Number(latest.timestamp)+1)]);
      }
      if (reads.has(method)) return { ...reply, result: await engine.rpc(method, params) };
      if (!writes.has(method)) throw Object.assign(Error('RPC method disabled on the saved chain. Reset, snapshots, manual mining and balance/storage overrides are not supported.'), { code: -32601 });
      let from, nonce;
      if (method === 'eth_sendRawTransaction') {
        const tx = Transaction.from(params[0]);
        if (![0,1,2].includes(tx.type) || tx.chainId !== 31337n || !tx.signature) throw Error('Expected a signed local-chain transaction of type 0, 1 or 2.');
        from = tx.from; nonce = tx.nonce;
      } else { from = params[0]?.from; nonce = params[0]?.nonce; }
      const expected = Number(await engine.rpc('eth_getTransactionCount', [from, 'latest']));
      if (nonce !== undefined && Number(nonce) !== expected) throw Error(`Account nonce must be ${expected}. Refresh the wallet; queued future transactions are not supported.`);
      let result, transactionError;
      try { result = await engine.rpc(method, params); } catch (e) { transactionError = e; }
      // Even a reverted transaction can mine a block. Save it before returning its error.
      try {
        const before = journal.blocks.length;
        await appendMined(engine.rpc, journal);
        if (journal.blocks.length !== before) { saveJournal(file, journal); log(`Saved block ${journal.blocks.length-1} to disk.`); }
        if (result && !await engine.rpc('eth_getTransactionReceipt', [result])) throw Error('Transaction was not immediately mined. Pending transactions cannot be saved.');
      } catch (e) { fatal = e; log('SAVE FAILURE: ' + e.message); throw Error('Could not confirm durable storage. Do not retry blindly; inspect the saved chain. ' + e.message); }
      if (transactionError) throw transactionError;
      return { ...reply, result };
    } catch (e) { return { ...reply, error: { code: Number.isInteger(e.code) ? e.code : -32000, message: e.message, ...(e.data === undefined ? {} : { data: e.data }) } }; }
  }

  async function close() {
    if (stopped) return; stopped = true; ready = false;
    const closed = new Promise(resolve => server.close(resolve));
    server.closeIdleConnections(); await queue; server.closeIdleConnections(); await closed;
    await engine?.close(); unlock();
  }
  try {
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve); });
    if (fs.existsSync(file)) journal = readJournal(file);
    else if (!allowFresh) throw Error('No saved chain exists. Keep the old node running and use npm run chain:import first. For an intentionally empty chain, use npm run chain:new.');
    engine = await createEngine(journal);
    if (journal) { log(`Restoring ${journal.blocks.length-1} blocks; please wait...`); await restore(engine.rpc, journal); }
    else { journal = await capture(engine.rpc); saveJournal(file, journal); }
    ready = true;
    log(`AgriChain saved blockchain ready: http://127.0.0.1:${server.address().port}`);
    log(`Block ${journal.blocks.length-1}. File: ${file}`);
    log('Transactions are saved before acknowledgement. Ctrl+C stops safely; restart with npm run chain.');
    return { close, port: server.address().port, file };
  } catch (e) { await close(); throw e; }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  try {
    const node = await startPersistentNode({ allowFresh: process.argv.includes('--new') });
    for (const signal of ['SIGINT','SIGTERM']) process.once(signal, async () => { console.log('\nStopping saved chain...'); await node.close(); process.exit(0); });
  } catch (e) { console.error(e.code === 'EADDRINUSE' ? 'Port 8545 is already in use. Do not stop the old chain until its import is verified.' : e.message); process.exitCode = 1; }
}
