import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { JsonRpcProvider, ContractFactory, Contract, Wallet, id, parseEther } from 'ethers';
import { backend, remote, readJournal, saveJournal, createEngine, restore, lockDirectory } from '../scripts/persistence.js';
import { startPersistentNode } from '../scripts/persistent-node.js';
import { importChain, checkRegistry } from '../scripts/chain-files.js';

const artifact = JSON.parse(fs.readFileSync(path.join(backend,'artifacts/AgriChainRegistry.json')));
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(),'agrichain-persistence-'));
async function launch(dir, fresh = false) {
  const child = fork(path.join(backend,'test/persistent-child.js'), { env: { ...process.env, TEST_CHAIN_DIR: dir, TEST_FRESH: fresh ? 'yes' : 'no' }, silent: true });
  let errors = ''; child.stderr.on('data', d => errors += d);
  const { port } = await new Promise((resolve,reject) => {
    const timeout = setTimeout(() => { child.kill(); reject(Error('Node startup timed out: '+errors)); },30000);
    child.once('message', m => { clearTimeout(timeout); resolve(m); });
    child.once('exit', code => { clearTimeout(timeout); reject(Error('Node exited '+code+': '+errors)); });
  });
  return { child, url: 'http://127.0.0.1:'+port, async stop(force = false) {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const done = once(child,'exit'); if (force) child.kill('SIGKILL'); else child.send('close'); await done;
  } };
}

test('Confirmed full supply-chain records, signed transfers and receipts survive graceful and forced process restarts', { timeout: 90000 }, async () => {
  const dir = temp(), imported = temp(); let node, provider;
  const receipts = [];
  const mined = async tx => { const r = await (await tx).wait(); receipts.push(r.hash); return r; };
  try {
    node = await launch(dir,true);
    provider = new JsonRpcProvider(node.url,undefined,{cacheTimeout:-1});
    const signers = await Promise.all(Array.from({length:6},(_,i)=>provider.getSigner(i)));
    const addresses = await Promise.all(signers.map(s=>s.getAddress()));
    const deployed = await new ContractFactory(artifact.abi,artifact.bytecode,signers[0]).deploy(addresses[0],3600);
    const dep = await mined(deployed.deploymentTransaction()), address = await deployed.getAddress();
    const registry = new Contract(address,artifact.abi,provider);
    for (const [i,role] of [[1,'SUPPLIER'],[2,'FARMER'],[3,'CERTIFIER'],[4,'TRANSPORTER'],[5,'RETAILER']])
      await mined(registry.connect(signers[0]).registerStakeholder(addresses[i],id(role+'_ROLE'),'test:profile'));
    await mined(registry.connect(signers[1]).recordInput(addresses[2],1000,0,1,'test:input'));
    const block = await provider.getBlock('latest');
    await mined(registry.connect(signers[2]).registerBatch([1],1000,block.timestamp,'test:batch'));
    await mined(registry.connect(signers[2]).assignLogistics(1,addresses[4],addresses[5]));
    await mined(registry.connect(signers[3]).reviewBatch(1,1,true,true,'test:review'));
    await mined(registry.connect(signers[3]).issueCertificate(1,1,0,'test:evidence',block.timestamp+86400));
    await mined(registry.connect(signers[4]).collectBatch(1,[2400,6500],'test:collection'));
    await mined(registry.connect(signers[4]).recordCheckpoint(1,[2500,6600],'test:checkpoint'));
    const wallet = Wallet.createRandom().connect(provider);
    await mined(signers[0].sendTransaction({to:wallet.address,value:parseEther('1')}));
    await mined(wallet.sendTransaction({to:addresses[1],value:parseEther('0.1')}));
    const rpc = remote(node.url);
    const expectedLogs = await rpc('eth_getLogs',[{address,fromBlock:'0x0',toBlock:'latest'}]);
    const expectedBalance = await rpc('eth_getBalance',[wallet.address,'latest']);
    const head = await rpc('eth_getBlockByNumber',['latest',false]);
    assert.equal(readJournal(path.join(dir,'chain.json')).blocks.at(-1).header.hash,head.hash,'Disk commit precedes transaction acknowledgement');
    const deploymentFile = path.join(imported,'deployment.json');
    fs.writeFileSync(deploymentFile,JSON.stringify({address,abi:artifact.abi,transactionHash:dep.hash}));
    await importChain({dataDir:imported,url:node.url,deploymentFile,log:()=>{}});
    await assert.rejects(importChain({dataDir:imported,url:node.url,deploymentFile,log:()=>{}}),/already exists/);
    await assert.rejects(rpc('hardhat_reset'),/disabled/);
    await assert.rejects(rpc('hardhat_setBalance',[wallet.address,'0xffff']),/disabled/);
    const denied = await fetch(node.url,{method:'POST',headers:{Origin:'https://untrusted.example'},body:'{}'});
    assert.equal(denied.status,403);
    provider.destroy(); provider = null;
    await node.stop(); node = await launch(dir);
    let after = remote(node.url);
    assert.deepEqual(await after('eth_getLogs',[{address,fromBlock:'0x0',toBlock:'latest'}]),expectedLogs);
    assert.equal(await after('eth_getBalance',[wallet.address,'latest']),expectedBalance);
    assert.equal((await after('eth_getBlockByNumber',['latest',false])).hash,head.hash);
    for (const hash of receipts) assert.equal((await after('eth_getTransactionReceipt',[hash])).status,'0x1');
    provider = new JsonRpcProvider(node.url,undefined,{cacheTimeout:-1});
    const resumed = new Contract(address,artifact.abi,provider);
    assert.equal((await resumed.getBatch(1)).checkpointCount,2n);
    await mined(resumed.connect(await provider.getSigner(4)).deliverBatch(1,[2450,6500],'test:delivery'));
    await mined(resumed.connect(await provider.getSigner(5)).confirmReceipt(1,'test:retailer'));
    const finalBlock = await after('eth_getBlockByNumber',['latest',false]);
    provider.destroy(); provider = null;
    await node.stop(true); // no graceful shutdown hook
    node = await launch(dir); after = remote(node.url);
    assert.equal((await after('eth_getBlockByNumber',['latest',false])).hash,finalBlock.hash);
    provider = new JsonRpcProvider(node.url,undefined,{cacheTimeout:-1});
    const recovered = new Contract(address,artifact.abi,provider);
    assert.equal((await recovered.getBatch(1)).custody,3n);
    assert.equal((await recovered.getReceipt(1)).retailer,addresses[5]);
    assert.equal(await recovered.isCertificateValid(1),true);
    const oldNonce = await provider.getTransactionCount(addresses[0]);
    await mined((await provider.getSigner(0)).sendTransaction({to:addresses[1],value:1n}));
    assert.equal(await provider.getTransactionCount(addresses[0]),oldNonce+1);
  } finally { provider?.destroy(); await node?.stop(); fs.rmSync(dir,{recursive:true,force:true}); fs.rmSync(imported,{recursive:true,force:true}); }
});

test('Missing/corrupt chain fails closed, backup file validates, and duplicate writers are blocked', {timeout:30000}, async () => {
  const dir = temp(); let node;
  try {
    await assert.rejects(startPersistentNode({dataDir:dir,port:0,log:()=>{}}),/No saved chain/);
    assert.equal(fs.existsSync(path.join(dir,'chain.json')),false);
    node = await startPersistentNode({dataDir:dir,port:0,allowFresh:true,log:()=>{}});
    assert.throws(()=>lockDirectory(dir),/locked/);
    const journal = readJournal(node.file);
    const copy = path.join(dir,'backup.json'); saveJournal(copy,journal);
    assert.deepEqual(readJournal(copy),journal);
    await node.close(); node = null;
    const broken = JSON.parse(fs.readFileSync(copy)); broken.payload.blocks[0].header.hash = '0xdead';
    fs.writeFileSync(path.join(dir,'chain.json'),JSON.stringify(broken));
    await assert.rejects(startPersistentNode({dataDir:dir,port:0,allowFresh:true,log:()=>{}}),/integrity/);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'chain.json'))).payload.blocks[0].header.hash,'0xdead','Invalid archive is never replaced by a fresh chain');
  } finally { await node?.close(); fs.rmSync(dir,{recursive:true,force:true}); }
});

test('A disk failure never acknowledges a transaction as saved and preserves the previous complete file', {timeout:30000}, async () => {
  const dir = temp(); let node; const rename = fs.renameSync;
  try {
    node = await startPersistentNode({dataDir:dir,port:0,allowFresh:true,log:()=>{}});
    const previous = fs.readFileSync(node.file,'utf8');
    fs.renameSync = (a,b) => { if (b === node.file) throw Object.assign(Error('Injected disk failure'),{code:'EIO'}); return rename(a,b); };
    const rpc = remote('http://127.0.0.1:'+node.port);
    const accounts = await rpc('eth_accounts');
    await assert.rejects(rpc('eth_sendTransaction',[{from:accounts[0],to:accounts[1],value:'0x1',gas:'0x5208'}]),/durable storage/);
    assert.equal(fs.readFileSync(node.file,'utf8'),previous);
    await assert.rejects(rpc('eth_blockNumber'),/saving failed/);
    assert.equal(readJournal(node.file).blocks.length,1);
  } finally { fs.renameSync = rename; await node?.close(); fs.rmSync(dir,{recursive:true,force:true}); }
});
