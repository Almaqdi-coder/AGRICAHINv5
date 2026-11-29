import fs from 'node:fs';
import path from 'node:path';
import { Interface } from 'ethers';
import { backend, defaultDataDir, remote, capture, createEngine, restore, compareLatestAccounts, readJournal, saveJournal, lockDirectory } from './persistence.js';

export async function checkRegistry(source, restored, journal, deployment) {
  const iface = new Interface(deployment.abi), tag = journal.blocks.at(-1).header.number;
  async function check(name, args = []) {
    const request = [{ to: deployment.address, data: iface.encodeFunctionData(name, args) }, tag];
    const a = await source('eth_call', request), b = await restored('eth_call', request);
    if (a !== b) throw Error('Registry record differs after replay: ' + name + ' ' + args.join(','));
    return iface.decodeFunctionResult(name, a);
  }
  const receipt = await restored('eth_getTransactionReceipt', [deployment.transactionHash]);
  if (receipt?.contractAddress?.toLowerCase() !== deployment.address.toLowerCase()) throw Error('Deployment configuration does not match the captured chain.');
  const addresses = new Set();
  for (const block of journal.blocks) for (const tx of block.transactions) for (const log of tx.receipt.logs) {
    if (log.address.toLowerCase() !== deployment.address.toLowerCase()) continue;
    const event = iface.parseLog(log);
    if (event?.name === 'StakeholderRegistered') addresses.add(event.args[0]);
  }
  for (const address of addresses) await check('getStakeholder', [address]);
  for (const [counter, getter] of [['nextInputId','getInput'],['nextBatchId','getBatch'],['nextReviewId','getReview'],['nextCertificateId','getCertificate']]) {
    const [next] = await check(counter);
    for (let i = 1n; i < next; i++) {
      const record = await check(getter, [i]);
      if (getter === 'getBatch' && Number(record[0].custody) === 3) await check('getReceipt', [i]);
      if (getter === 'getBatch' && deployment.version>=2) { await check('getProduct',[i]); await check('getPacking',[i]); const [packages]=await check('getPackages',[i]); if(deployment.version>=3)for(const pkg of packages){await check('getPackageJourney',[pkg.id]);await check('isPackageValid',[pkg.id]);await check('findPackageBySeal',[pkg.seal]);} }
      if (getter === 'getCertificate') await check('isCertificateValid', [i]);
    }
  }
}

export async function importChain({ dataDir = defaultDataDir, url, deploymentFile = path.join(backend,'deployments/local.json'), log = console.log } = {}) {
  const unlock = lockDirectory(dataDir); let engine;
  try {
    const file = path.join(dataDir, 'chain.json');
    if (fs.existsSync(file)) throw Error('A saved chain already exists. Import will not overwrite it. Back it up and use a separate data folder for another import.');
    const source = remote(url);
    log('Reading existing local chain. Do not submit transactions during this import...');
    const journal = await capture(source);
    engine = await createEngine(journal);
    await restore(engine.rpc, journal);
    await compareLatestAccounts(source, engine.rpc, journal);
    const deployment = JSON.parse(fs.readFileSync(deploymentFile));
    await checkRegistry(source, engine.rpc, journal, deployment);
    if (Number(await source('eth_blockNumber')) !== journal.blocks.length-1) throw Error('New transactions arrived during validation. Retry the import before stopping the old node.');
    saveJournal(file, journal);
    fs.writeFileSync(path.join(dataDir, 'import-report.json'), JSON.stringify({ importedAt: new Date().toISOString(),
      blocks: journal.blocks.length-1, transactions: journal.blocks.reduce((n,b)=>n+b.transactions.length,0),
      headHash: journal.blocks.at(-1).header.hash, contract: deployment.address,
      verified: ['block hashes','transaction hashes','receipt status and logs','participant balances/nonces/code','AgriChain records'] },null,2));
    log(`VERIFIED IMPORT: ${journal.blocks.length-1} blocks saved to ${file}`);
    log('No writes were made to the old blockchain. Stop the old node now, then run npm run chain. Do not redeploy.');
    return journal;
  } finally { await engine?.close(); unlock(); }
}

export function backupChain(dataDir = defaultDataDir) {
  const source = path.join(dataDir, 'chain.json');
  const journal = readJournal(source); // atomic reads also work while the node is running
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const folder = path.join(backend, 'backups', stamp);
  fs.mkdirSync(folder, { recursive: true });
  saveJournal(path.join(folder, 'chain.json'), journal);
  for (const [name, sourceFile] of [
    ['local.json',path.join(backend,'deployments/local.json')],
    ['deployment.json',path.join(backend,'../frontend/config/deployment.json')],
    ['supervisor-demo.json',path.join(backend,'deployments/supervisor-demo.json')],
    ['registries.json',path.join(backend,'../frontend/config/registries.json')],
    ['legacy.json',path.join(backend,'deployments/legacy.json')],
    ['products-upgrade.json',path.join(backend,'deployments/products-upgrade.json')],
    ['assurance-upgrade.json',path.join(backend,'deployments/assurance-upgrade.json')],
    ['pre-assurance.json',path.join(backend,'deployments/pre-assurance.json')],
    ['packages-upgrade.json',path.join(backend,'deployments/packages-upgrade.json')],
    ['pre-packages.json',path.join(backend,'deployments/pre-packages.json')]
  ]) if (fs.existsSync(sourceFile)) fs.copyFileSync(sourceFile,path.join(folder,name));
  fs.writeFileSync(path.join(folder,'BACKUP.txt'), `AgriChain saved block ${journal.blocks.length-1}.\nBack up frontend/.env separately and privately. IPFS content is not included.\nRestore only while the chain is stopped; see docs/PERSISTENT_CHAIN.md.\n`);
  return folder;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  try {
    if (process.argv[2] === 'import') await importChain();
    else if (process.argv[2] === 'backup') console.log('Backup saved: ' + backupChain());
    else if (process.argv[2] === 'verify') {
      const journal = readJournal(path.join(defaultDataDir,'chain.json'));
      const e = await createEngine(journal);
      try { await restore(e.rpc,journal); console.log(`Verified saved chain through block ${journal.blocks.length-1}.`); } finally { await e.close(); }
    } else throw Error('Use import, backup or verify.');
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
