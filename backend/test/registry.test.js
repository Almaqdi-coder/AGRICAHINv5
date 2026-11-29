import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { network } from 'hardhat';
import { BrowserProvider, ContractFactory, ZeroAddress, ZeroHash, id } from 'ethers';

const artifact = JSON.parse(fs.readFileSync(new URL('../artifacts/AgriChainRegistry.json', import.meta.url)));
// Content references are fixtures only; these tests do not upload evidence to IPFS.
const CID = 'Qm' + 'a'.repeat(44);
const conditions = [2460, 6800];
let connection, provider, registry, signers, addresses, snapshot;
let admin, supplier, farmer, certifier, transporter, retailer, farmerB, transporterB, retailerB, outsider, certifierB;
const mined = async promise => (await promise).wait();
const rpc = (method, params = []) => connection.provider.request({ method, params });
const timestamp = async () => BigInt((await rpc('eth_getBlockByNumber', ['latest', false])).timestamp);
const advance = async seconds => { await rpc('evm_increaseTime', [seconds]); await rpc('evm_mine'); };
const as = signer => registry.connect(signer);

async function rejects(action, expected) {
  await assert.rejects(action, error => {
    let parsed = error.revert?.name;
    let data = error.data ?? error.info?.error?.data;
    if (typeof data === 'object') data = data?.data;
    if (!parsed && typeof data === 'string') {
      try { parsed = registry.interface.parseError(data)?.name; } catch {}
    }
    assert.equal(parsed, expected, `Expected ${expected}, got ${parsed}: ${error.shortMessage ?? error.message}`);
    return true;
  });
}
async function approve() {
  await mined(as(certifier).reviewBatch(1, 1, true, true, CID));
  return (await registry.getBatch(1)).latestReviewId;
}
async function certify(lifetime = 86400) {
  const reviewId = await approve();
  await mined(as(certifier).issueCertificate(1, reviewId, 0, CID, (await timestamp()) + BigInt(lifetime)));
  return (await registry.getBatch(1)).currentCertificateId;
}
async function collect() { await mined(as(transporter).collectBatch(1, conditions, CID)); }

before(async () => {
  // This pinned Hardhat 3.0.6 project uses its network.connect API.
  connection = await network.connect('local');
  provider = new BrowserProvider(connection.provider, undefined, { cacheTimeout: -1 });
  signers = await Promise.all(Array.from({length: 11}, (_, i) => provider.getSigner(i)));
  [admin,supplier,farmer,certifier,transporter,retailer,farmerB,transporterB,retailerB,outsider,certifierB] = signers;
  addresses = await Promise.all(signers.map(s => s.getAddress()));
  registry = await new ContractFactory(artifact.abi, artifact.bytecode, admin).deploy(addresses[0], 3600);
  await registry.waitForDeployment();
  const assignments = [[1,'SUPPLIER'],[2,'FARMER'],[3,'CERTIFIER'],[4,'TRANSPORTER'],[5,'RETAILER'],[6,'FARMER'],[7,'TRANSPORTER'],[8,'RETAILER'],[10,'CERTIFIER']];
  for (const [index, role] of assignments) await mined(registry.registerStakeholder(addresses[index], id(role+'_ROLE'), CID));
  await mined(as(supplier).recordInput(addresses[2], 50000, 0, 1, CID));
  await mined(as(farmer).registerBatch([1], 200000, (await timestamp()) - 60n, CID));
  await mined(as(farmer).assignLogistics(1, addresses[4], addresses[5]));
  snapshot = await rpc('evm_snapshot');
});
beforeEach(async () => {
  assert.equal(await rpc('evm_revert', [snapshot]), true);
  snapshot = await rpc('evm_snapshot');
});
after(async () => { provider?.destroy(); if (connection) await connection.close(); });

test('full supply chain: approved certificate, collection, checkpoint, delivery, receipt and public reads', async () => {
  const certificateId = await certify();
  assert.equal(await registry.isCertificateValid(certificateId), true);
  await collect();
  await mined(as(transporter).recordCheckpoint(1, [2500,7000], CID));
  await mined(as(transporter).deliverBatch(1, conditions, CID));
  await mined(as(retailer).confirmReceipt(1, CID));
  const batch = await as(outsider).getBatch(1);
  assert.equal(batch.custody, 3n);
  assert.equal(batch.farmer, addresses[2]);
  assert.equal(batch.checkpointCount, 3n);
  assert.deepEqual([...batch.inputIds], [1n]);
  assert.equal((await as(outsider).getReceipt(1)).retailer, addresses[5]);
  assert.equal((await as(outsider).getInput(1)).supplier, addresses[1]);
  assert.equal((await as(outsider).getCertificate(certificateId)).issuer, addresses[3]);
});

test('every protected operation rejects all roles without its required role, including admin', async () => {
  const future = (await timestamp()) + 86400n;
  const cases = [
    [0,'registerStakeholder',[addresses[9],id('FARMER_ROLE'),CID]],
    [0,'updateStakeholderProfile',[addresses[2],CID]],
    [0,'grantRole',[id('FARMER_ROLE'),addresses[1]]],
    [0,'revokeRole',[id('FARMER_ROLE'),addresses[2]]],
    [1,'recordInput',[addresses[2],1,0,1,CID]],
    [2,'registerBatch',[[1],1,(await timestamp())-1n,CID]],
    [2,'assignLogistics',[1,addresses[4],addresses[5]]],
    [3,'reviewBatch',[1,1,true,true,CID]],
    [3,'issueCertificate',[1,1,0,CID,future]],
    [3,'revokeCertificate',[1,CID]],
    [4,'collectBatch',[1,conditions,CID]],
    [4,'recordCheckpoint',[1,conditions,CID]],
    [4,'deliverBatch',[1,conditions,CID]],
    [5,'confirmReceipt',[1,CID]]
  ];
  for (const [authorized, method, args] of cases) {
    for (let actor = 0; actor <= 5; actor++) {
      if (actor !== authorized) await rejects(async () => as(signers[actor])[method].staticCall(...args), 'AccessControlUnauthorizedAccount');
    }
    await rejects(async () => as(outsider)[method].staticCall(...args), 'AccessControlUnauthorizedAccount');
  }
});

test('registration and grantRole reject zero, duplicate, unregistered and unknown roles', async () => {
  await rejects(() => registry.registerStakeholder.staticCall(ZeroAddress,id('FARMER_ROLE'),CID), 'InvalidAddress');
  await rejects(() => registry.registerStakeholder.staticCall(addresses[2],id('FARMER_ROLE'),CID), 'AlreadyRegistered');
  await rejects(() => registry.registerStakeholder.staticCall(addresses[9],ZeroHash,CID), 'InvalidRole');
  await rejects(() => registry.grantRole.staticCall(id('FARMER_ROLE'),addresses[9]), 'Unregistered');
  await rejects(() => registry.grantRole.staticCall(id('UNSUPPORTED_ROLE'),addresses[2]), 'InvalidRole');
  await rejects(() => registry.grantRole.staticCall(ZeroHash,addresses[2]), 'InvalidRole');
});

test('farmer cannot link someone else’s input or assign someone else’s batch', async () => {
  await rejects(async () => as(farmerB).registerBatch.staticCall([1],1,1,CID), 'WrongInputFarmer');
  await rejects(async () => as(farmerB).assignLogistics.staticCall(1,addresses[7],addresses[8]), 'NotOwner');
});

test('only assigned transporter and retailer can change custody', async () => {
  await certify();
  await rejects(async () => as(transporterB).collectBatch.staticCall(1,conditions,CID), 'WrongAssignee');
  await collect();
  await rejects(async () => as(transporterB).recordCheckpoint.staticCall(1,conditions,CID), 'WrongAssignee');
  await rejects(async () => as(transporterB).deliverBatch.staticCall(1,conditions,CID), 'WrongAssignee');
  await mined(as(transporter).deliverBatch(1,conditions,CID));
  await rejects(async () => as(retailerB).confirmReceipt.staticCall(1,CID), 'WrongAssignee');
});

test('farmer holding a certifier role cannot review or certify their own batch', async () => {
  await mined(registry.grantRole(id('CERTIFIER_ROLE'), addresses[2]));
  await rejects(async () => as(farmer).reviewBatch.staticCall(1,1,true,true,CID), 'SelfCertification');
  await approve();
  await rejects(async () => as(farmer).issueCertificate.staticCall(1,1,0,CID,(await timestamp())+1000n), 'SelfCertification');
});

test('approval requires checks and compliant input declarations', async () => {
  await rejects(async () => as(certifier).reviewBatch.staticCall(1,1,false,true,CID), 'IncompleteReview');
  await rejects(async () => as(certifier).reviewBatch.staticCall(1,1,true,false,CID), 'IncompleteReview');
  await mined(as(supplier).recordInput(addresses[2],1,0,0,CID));
  await mined(as(farmer).registerBatch([2],1,1,CID));
  await rejects(async () => as(certifier).reviewBatch.staticCall(2,1,true,true,CID), 'NonCompliantInput');
  await mined(as(certifier).reviewBatch(2,0,false,false,CID));
  assert.equal((await registry.getReview(1)).decision, 0n);
});

test('certificate requires an existing latest approval by the issuing certifier', async () => {
  const future = (await timestamp())+1000n;
  await rejects(async () => as(certifier).issueCertificate.staticCall(1,1,0,CID,future), 'RecordNotFound');
  await mined(as(certifier).reviewBatch(1,0,false,false,CID));
  await rejects(async () => as(certifier).issueCertificate.staticCall(1,1,0,CID,future), 'ReviewNotApproved');
  await approve();
  await rejects(async () => as(certifier).issueCertificate.staticCall(1,1,0,CID,future), 'ReviewNotApproved');
  await rejects(async () => as(certifierB).issueCertificate.staticCall(1,2,0,CID,future), 'NotReviewAuthor');
});

test('certificates require evidence and a strictly future expiry', async () => {
  await approve();
  const now = await timestamp();
  await rejects(async () => as(certifier).issueCertificate.staticCall(1,1,0,'',now+1000n), 'InvalidReference');
  await rejects(async () => as(certifier).issueCertificate.staticCall(1,1,0,CID,now), 'InvalidExpiry');
  await rejects(async () => as(certifier).issueCertificate.staticCall(1,1,0,CID,now-1n), 'InvalidExpiry');
});

test('new reviews invalidate old certificates; later approval does not silently reactivate them', async () => {
  await certify();
  await mined(as(certifier).reviewBatch(1,0,false,false,CID));
  assert.equal(await registry.isCertificateValid(1), false);
  await approve();
  assert.equal(await registry.isCertificateValid(1), false);
  assert.equal((await registry.getCertificate(1)).revoked, false);
  await mined(as(certifier).issueCertificate(1,3,0,CID,(await timestamp())+86400n));
  assert.equal(await registry.isCertificateValid(2), true);
  assert.equal(await registry.isCertificateValid(1), false);
});

test('renewal selects a new certificate while preserving the superseded record', async () => {
  await certify();
  await mined(as(certifier).issueCertificate(1,1,1,CID,(await timestamp())+172800n));
  assert.equal(await registry.isCertificateValid(1), false);
  assert.equal(await registry.isCertificateValid(2), true);
  assert.equal((await registry.getCertificate(1)).reviewId, 1n);
});

test('only issuer can revoke; revocation is permanent and requires a reason', async () => {
  await certify();
  await rejects(async () => as(certifierB).revokeCertificate.staticCall(1,CID), 'NotIssuer');
  await rejects(async () => as(certifier).revokeCertificate.staticCall(1,''), 'InvalidReference');
  await mined(as(certifier).revokeCertificate(1,CID));
  await rejects(async () => as(certifier).revokeCertificate.staticCall(1,CID), 'AlreadyRevoked');
  await approve();
  assert.equal((await registry.getCertificate(1)).revoked, true);
  assert.equal(await registry.isCertificateValid(1), false);
});

test('expired or missing certificate blocks collection', async () => {
  await rejects(async () => as(transporter).collectBatch.staticCall(1,conditions,CID), 'InvalidCertificate');
  await certify(100);
  await advance(101);
  assert.equal(await registry.isCertificateValid(1), false);
  await rejects(async () => as(transporter).collectBatch.staticCall(1,conditions,CID), 'InvalidCertificate');
});

test('certificate expiry during transit permits physical delivery and receipt but remains invalid', async () => {
  await certify(100); await collect(); await advance(101);
  await mined(as(transporter).deliverBatch(1,conditions,CID));
  await mined(as(retailer).confirmReceipt(1,CID));
  assert.equal((await registry.getBatch(1)).custody, 3n);
  assert.equal(await registry.isCertificateValid(1), false);
});

test('certificate revocation during transit does not erase custody', async () => {
  await certify(); await collect(); await mined(as(certifier).revokeCertificate(1,CID));
  await mined(as(transporter).recordCheckpoint(1,conditions,CID));
  await mined(as(transporter).deliverBatch(1,conditions,CID));
  await mined(as(retailer).confirmReceipt(1,CID));
  assert.equal((await registry.getBatch(1)).custody, 3n);
  assert.equal(await registry.isCertificateValid(1), false);
});

test('role revocation blocks future writes without deleting prior records', async () => {
  await certify();
  await mined(registry.revokeRole(id('SUPPLIER_ROLE'),addresses[1]));
  await rejects(async () => as(supplier).recordInput.staticCall(addresses[2],1,0,1,CID), 'AccessControlUnauthorizedAccount');
  assert.equal((await registry.getInput(1)).id,1n);
  await mined(registry.revokeRole(id('CERTIFIER_ROLE'),addresses[3]));
  assert.equal(await registry.isCertificateValid(1),true);
  await rejects(async () => as(certifier).revokeCertificate.staticCall(1,CID), 'AccessControlUnauthorizedAccount');
});

test('revoked assignees cannot progress; re-grant restores the same recorded assignment', async () => {
  await certify(); await collect();
  await mined(registry.revokeRole(id('TRANSPORTER_ROLE'),addresses[4]));
  await rejects(async () => as(transporter).deliverBatch.staticCall(1,conditions,CID), 'AccessControlUnauthorizedAccount');
  await mined(registry.grantRole(id('TRANSPORTER_ROLE'),addresses[4]));
  await mined(as(transporter).deliverBatch(1,conditions,CID));
  await mined(registry.revokeRole(id('RETAILER_ROLE'),addresses[5]));
  await rejects(async () => as(retailer).confirmReceipt.staticCall(1,CID), 'AccessControlUnauthorizedAccount');
  assert.equal((await registry.getBatch(1)).custody,2n);
});

test('collection also rejects an inactive retailer assignment', async () => {
  await certify(); await mined(registry.revokeRole(id('RETAILER_ROLE'),addresses[5]));
  await rejects(async () => as(transporter).collectBatch.staticCall(1,conditions,CID), 'AccessControlUnauthorizedAccount');
});

test('custody cannot skip, move backwards, duplicate receipt or change assignment after collection', async () => {
  await rejects(async () => as(transporter).deliverBatch.staticCall(1,conditions,CID), 'WrongCustody');
  await rejects(async () => as(retailer).confirmReceipt.staticCall(1,CID), 'WrongCustody');
  await certify(); await collect();
  await rejects(async () => as(transporter).collectBatch.staticCall(1,conditions,CID), 'WrongCustody');
  await rejects(async () => as(farmer).assignLogistics.staticCall(1,addresses[7],addresses[8]), 'WrongCustody');
  await mined(as(transporter).deliverBatch(1,conditions,CID));
  await rejects(async () => as(transporter).recordCheckpoint.staticCall(1,conditions,CID), 'WrongCustody');
  await rejects(async () => as(transporter).deliverBatch.staticCall(1,conditions,CID), 'WrongCustody');
  await mined(as(retailer).confirmReceipt(1,CID));
  await rejects(async () => as(retailer).confirmReceipt.staticCall(1,CID), 'WrongCustody');
});

test('quantities, dates and input list bounds are enforced without changing counters', async () => {
  const before = await registry.nextBatchId();
  await rejects(async () => as(supplier).recordInput.staticCall(addresses[2],0,0,1,CID), 'InvalidQuantity');
  await rejects(async () => as(farmer).registerBatch.staticCall([],1,1,CID), 'InvalidInputCount');
  await rejects(async () => as(farmer).registerBatch.staticCall(Array(21).fill(1),1,1,CID), 'InvalidInputCount');
  await rejects(async () => as(farmer).registerBatch.staticCall([1,1],1,1,CID), 'DuplicateInput');
  await rejects(async () => as(farmer).registerBatch.staticCall([999],1,1,CID), 'RecordNotFound');
  await rejects(async () => as(farmer).registerBatch.staticCall([1],0,1,CID), 'InvalidQuantity');
  await rejects(async () => as(farmer).registerBatch.staticCall([1],1,0,CID), 'InvalidHarvest');
  await rejects(async () => as(farmer).registerBatch.staticCall([1],1,(await timestamp())+1000n,CID), 'InvalidHarvest');
  assert.equal(await registry.nextBatchId(),before);
});

test('twenty distinct linked inputs are accepted', async () => {
  for(let i=2;i<=20;i++) await mined(as(supplier).recordInput(addresses[2],1,2,1,CID));
  await mined(as(farmer).registerBatch(Array.from({length:20},(_,i)=>i+1),1,1,CID));
  assert.equal((await registry.getBatch(2)).inputIds.length,20);
});

test('bounded references and condition boundaries are enforced', async () => {
  await rejects(async () => as(supplier).recordInput.staticCall(addresses[2],1,0,1,''), 'InvalidReference');
  await rejects(async () => as(farmer).registerBatch.staticCall([1],1,1,'x'.repeat(201)), 'InvalidReference');
  await certify();
  for (const bad of [[-5001,6800],[8001,6800],[2400,10001]]) {
    await rejects(async () => as(transporter).collectBatch.staticCall(1,bad,CID), 'InvalidConditions');
  }
  await mined(as(transporter).collectBatch(1,[-5000,0],CID));
  await mined(as(transporter).recordCheckpoint(1,[8000,10000],CID));
});

test('public getters reject nonexistent IDs; certificate validity returns false', async () => {
  for(const getter of ['getInput','getBatch','getReview','getCertificate','getReceipt']) {
    await rejects(() => registry[getter](999), 'RecordNotFound');
  }
  assert.equal(await registry.isCertificateValid(999),false);
});

test('receipt and checkpoint events agree with stored actors, sequence and blockchain time', async () => {
  await certify();
  const receipt = await mined(as(transporter).collectBatch(1,conditions,CID));
  const event = receipt.logs.map(log=>{try{return registry.interface.parseLog(log)}catch{return null}}).find(e=>e?.name==='CheckpointRecorded');
  assert.equal(event.args.batchId,1n); assert.equal(event.args.transporter,addresses[4]);
  assert.equal(event.args.sequence,1n); assert.equal(event.args.temperatureCentiC,2460n);
  const block = await rpc('eth_getBlockByNumber',['0x'+receipt.blockNumber.toString(16),false]);
  assert.equal(event.args.recordedAt,BigInt(block.timestamp));
  await mined(as(transporter).deliverBatch(1,conditions,CID));
  const retailTx = await mined(as(retailer).confirmReceipt(1,CID));
  const retailEvent = retailTx.logs.map(log=>{try{return registry.interface.parseLog(log)}catch{return null}}).find(e=>e?.name==='ReceiptConfirmed');
  assert.equal(retailEvent.args.receivedAt,(await registry.getReceipt(1)).receivedAt);
  assert.equal(retailEvent.args.retailer,(await registry.getReceipt(1)).retailer);
});

test('admin transfer requires the nominated account and the configured delay', async () => {
  await mined(registry.beginDefaultAdminTransfer(addresses[9]));
  await rejects(async () => as(outsider).acceptDefaultAdminTransfer.staticCall(), 'AccessControlEnforcedDefaultAdminDelay');
  await advance(3601);
  await mined(as(outsider).acceptDefaultAdminTransfer());
  assert.equal(await registry.defaultAdmin(),addresses[9]);
  assert.equal(await registry.hasRole(ZeroHash,addresses[0]),false);
  await rejects(() => registry.grantRole.staticCall(id('FARMER_ROLE'),addresses[1]), 'AccessControlUnauthorizedAccount');
  await mined(as(outsider).grantRole(id('FARMER_ROLE'),addresses[1]));
});
