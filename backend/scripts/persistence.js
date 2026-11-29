// File-backed replay journal for this project's pinned local Hardhat engine.
// No private keys are written. Signed transactions reconstruct the EVM state.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createHardhatRuntimeEnvironment } from 'hardhat/hre';
import { Transaction } from 'ethers';
import config from '../hardhat.config.js';

export const backend = path.resolve(import.meta.dirname, '..');
export const defaultDataDir = path.join(backend, 'data');
const version = JSON.parse(fs.readFileSync(path.join(backend, 'node_modules/hardhat/package.json'))).version;
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
const engine = 'hardhat/3.0.6';
export const hex = n => '0x' + Number(n).toString(16);

export function readJournal(file) {
  const outer = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!outer.payload || sha(JSON.stringify(outer.payload)) !== outer.sha256) throw Error('Saved chain integrity check failed. Restore a verified backup; do not initialise a new chain.');
  const j = outer.payload;
  if (j.schema !== 1 || j.engine !== engine || j.chainId !== 31337 || !Array.isArray(j.blocks) || !j.blocks.length) throw Error('Unsupported saved-chain format.');
  for (let i = 0; i < j.blocks.length; i++) {
    const b = j.blocks[i];
    if (Number(b.header.number) !== i || (i && b.header.parentHash !== j.blocks[i-1].header.hash)) throw Error('Saved blocks are not a continuous chain.');
  }
  return j;
}

export function saveJournal(file, payload) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const text = JSON.stringify({ sha256: sha(JSON.stringify(payload)), payload });
  const tmp = file + '.' + crypto.randomUUID() + '.tmp';
  let fd;
  try {
    fd = fs.openSync(tmp, 'wx', 0o600);
    fs.writeFileSync(fd, text); fs.fsyncSync(fd); fs.closeSync(fd); fd = undefined;
    // Replace only after the complete new file is flushed. Never delete the old file first.
    fs.renameSync(tmp, file);
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
  }
}

export function lockDirectory(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'chain.lock');
  if (fs.existsSync(file)) {
    const old = JSON.parse(fs.readFileSync(file));
    if (!Number.isSafeInteger(old.pid) || old.pid < 1) throw Error('Invalid chain lock. Inspect it before proceeding.');
    try { process.kill(old.pid, 0); throw Error('This data folder is already locked by a running process.'); }
    catch (e) { if (e.code !== 'ESRCH') throw e; }
    fs.unlinkSync(file);
  }
  const token = crypto.randomUUID();
  fs.writeFileSync(file, JSON.stringify({ pid: process.pid, token }), { flag: 'wx', mode: 0o600 });
  return () => { if (fs.existsSync(file) && JSON.parse(fs.readFileSync(file)).token === token) fs.unlinkSync(file); };
}

export function remote(url = 'http://127.0.0.1:8545') {
  const u = new URL(url);
  if (u.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(u.hostname)) throw Error('Only a local development RPC is supported.');
  return async (method, params = []) => {
    const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(30000) });
    const j = await r.json();
    if (j.error) throw Object.assign(Error(j.error.message), j.error);
    return j.result;
  };
}

async function captureBlock(rpc, number) {
  const b = await rpc('eth_getBlockByNumber', [hex(number), true]);
  if (!b) throw Error('Missing block ' + number);
  const transactions = [];
  for (const tx of b.transactions) {
    if (![0, 1, 2].includes(Number(tx.type))) throw Error('Unsupported transaction type for this local journal.');
    const fields = { type: Number(tx.type), to: tx.to, nonce: Number(tx.nonce), gasLimit: tx.gas,
      value: tx.value, data: tx.input, chainId: tx.chainId || '0x7a69',
      signature: { r: tx.r, s: tx.s, v: Number(tx.v) } };
    if (Number(tx.type) < 2) fields.gasPrice = tx.gasPrice;
    else { fields.maxFeePerGas = tx.maxFeePerGas; fields.maxPriorityFeePerGas = tx.maxPriorityFeePerGas; }
    if (Number(tx.type) > 0) fields.accessList = tx.accessList;
    const signed = Transaction.from(fields);
    if (signed.hash !== tx.hash) throw Error('Cannot reconstruct signed transaction ' + tx.hash);
    transactions.push({ raw: signed.serialized, hash: tx.hash, receipt: await rpc('eth_getTransactionReceipt', [tx.hash]) });
  }
  const { transactions: ignored, ...header } = b;
  return { header, transactions };
}

export async function capture(rpc) {
  if (Number(await rpc('eth_chainId')) !== 31337) throw Error('Expected chain ID 31337.');
  const client = await rpc('web3_clientVersion');
  if (!client.includes('HardhatNetwork/3.0.6/')) throw Error('Import requires the existing Hardhat 3.0.6 local node.');
  const count = Number(await rpc('eth_blockNumber'));
  const journal = { schema: 1, engine, chainId: 31337, blocks: [] };
  for (let i = 0; i <= count; i++) journal.blocks.push(await captureBlock(rpc, i));
  const head = await rpc('eth_getBlockByNumber', [hex(count), false]);
  if (head.hash !== journal.blocks.at(-1).header.hash || Number(await rpc('eth_blockNumber')) !== count) throw Error('Chain changed during export. Pause transactions and retry.');
  return journal;
}

export async function createEngine(journal) {
  if ('hardhat/' + version !== engine) throw Error('Use the locked Hardhat 3.0.6 dependencies (npm --prefix backend ci).');
  const initialDate = journal ? new Date(Number(journal.blocks[0].header.timestamp) * 1000) : new Date(Math.floor(Date.now()/1000)*1000);
  const hre = await createHardhatRuntimeEnvironment({ ...config, networks: { local: {
    ...config.networks.local, initialDate
  } } }, {}, backend);
  const connection = await hre.network.connect('local');
  const rpc = (method, params = []) => connection.provider.request({ method, params });
  return { rpc, close: () => connection.close() };
}

export async function restore(rpc, journal, progress = () => {}) {
  const genesis = await rpc('eth_getBlockByNumber', ['0x0', false]);
  if (genesis.hash !== journal.blocks[0].header.hash) throw Error('Genesis differs. Saved chain was not modified. Check dependency/config versions.');
  await rpc('evm_setAutomine', [false]);
  for (const block of journal.blocks.slice(1)) {
    const h = block.header;
    await rpc('evm_setNextBlockTimestamp', [Number(h.timestamp)]);
    await rpc('hardhat_setPrevRandao', [h.mixHash]);
    await rpc('hardhat_setCoinbase', [h.miner]);
    await rpc('hardhat_setNextBlockBaseFeePerGas', [h.baseFeePerGas]);
    for (const tx of block.transactions) {
      if (await rpc('eth_sendRawTransaction', [tx.raw]) !== tx.hash) throw Error('Transaction hash differs during restore.');
    }
    await rpc('evm_mine');
    const actual = await rpc('eth_getBlockByNumber', [h.number, false]);
    if (actual.hash !== h.hash) throw Error('Block hash differs at ' + Number(h.number) + '. Saved chain was not modified.');
    for (const tx of block.transactions) {
      const receipt = await rpc('eth_getTransactionReceipt', [tx.hash]);
      if (!receipt || receipt.blockHash !== tx.receipt.blockHash || receipt.status !== tx.receipt.status ||
          receipt.gasUsed !== tx.receipt.gasUsed || JSON.stringify(receipt.logs) !== JSON.stringify(tx.receipt.logs)) throw Error('Receipt differs: ' + tx.hash);
    }
    progress(Number(h.number));
  }
  await rpc('evm_setAutomine', [true]);
}

export async function appendMined(rpc, journal) {
  const head = Number(await rpc('eth_blockNumber'));
  const previous = journal.blocks.at(-1).header;
  if ((await rpc('eth_getBlockByNumber', [previous.number, false]))?.hash !== previous.hash) throw Error('Unexpected chain reset or reorganisation.');
  for (let n = journal.blocks.length; n <= head; n++) journal.blocks.push(await captureBlock(rpc, n));
}

export async function compareLatestAccounts(source, restored, journal) {
  // Check all transaction participants (including created contracts), plus default wallets.
  const accounts = new Set(await source('eth_accounts'));
  for (const b of journal.blocks) for (const t of b.transactions) {
    const tx = Transaction.from(t.raw); accounts.add(tx.from);
    if (tx.to) accounts.add(tx.to);
    if (t.receipt.contractAddress) accounts.add(t.receipt.contractAddress);
  }
  const tag = journal.blocks.at(-1).header.number;
  for (const a of accounts) for (const method of ['eth_getBalance','eth_getTransactionCount','eth_getCode']) {
    if (await source(method, [a, tag]) !== await restored(method, [a, tag])) throw Error('Imported account state differs: ' + a + ' / ' + method + '. Out-of-band changes cannot be migrated.');
  }
}
