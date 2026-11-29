import {before,beforeEach,after,test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {network} from 'hardhat';
import {BrowserProvider,ContractFactory,id} from 'ethers';
const artifact=JSON.parse(fs.readFileSync(new URL('../artifacts/AgriChainRegistryV2.json',import.meta.url)));
let connection,provider,c,s,a,snapshot;
const mined=async p=>(await p).wait();
const rpc=(method,params=[])=>connection.provider.request({method,params});
before(async()=>{
 connection=await network.connect('local');provider=new BrowserProvider(connection.provider);
 s=await Promise.all(Array.from({length:10},(_,i)=>provider.getSigner(i)));a=await Promise.all(s.map(x=>x.getAddress()));
 c=await new ContractFactory(artifact.abi,artifact.bytecode,s[0]).deploy(a[0],3600);await c.waitForDeployment();
 for(const [i,role] of [[1,'SUPPLIER'],[2,'FARMER'],[3,'CERTIFIER'],[4,'TRANSPORTER'],[5,'RETAILER'],[6,'PACKAGER'],[7,'FARMER'],[8,'CERTIFIER'],[9,'PACKAGER']])await mined(c.registerStakeholder(a[i],id(role+'_ROLE'),'test:profile'));
 snapshot=await rpc('evm_snapshot');
});
beforeEach(async()=>{await rpc('evm_revert',[snapshot]);snapshot=await rpc('evm_snapshot');});
after(async()=>{provider?.destroy();await connection?.close();});
async function rejects(p,name){await assert.rejects(p,e=>{let n=e.revert?.name;const d=e.data||e.info?.error?.data?.data||e.info?.error?.data;try{n||=c.interface.parseError(d)?.name;}catch{}assert.equal(n,name,e.shortMessage||e.message);return true;});}
async function batch(category=1,unit=1,quantity=10000,controlled=true){const n=await c.nextBatchId(),time=Number((await rpc('eth_getBlockByNumber',['latest',false])).timestamp);await mined(c.connect(s[2]).registerProductBatch(category,unit,quantity,time,[],controlled?1:0,'test:metadata','test:production'));await mined(c.connect(s[2]).assignLogistics(n,a[4],a[5]));if(controlled){await mined(c.connect(s[3]).assignPackager(n,a[6]));await mined(c.connect(s[6]).receiveForPacking(n,quantity,'test:facility'));}return n;}
async function certify(n){await mined(c.connect(s[3]).reviewProductBatch(n,1,true,true,true,'test:review'));const r=await c.getBatch(n);await mined(c.connect(s[3]).issueCertificate(n,r.latestReviewId,1,'test:evidence',4102444800));}
async function pack(n,quantities,seals,controlled=true){await mined(c.connect(s[controlled?6:2]).sealBatch(n,quantities,seals,'test:packing'));await mined(c.connect(s[controlled?6:2]).releasePacking(n));return (await c.getPackages(n)).map(x=>x.id);}
async function finish(n,ids,seals,q){await mined(c.connect(s[4]).collectCheckedBatch(n,ids,seals,q,[2400,6500],'test:collection'));await mined(c.connect(s[4]).recordCheckpoint(n,[2500,6500],'test:checkpoint'));await mined(c.connect(s[4]).deliverBatch(n,[2400,6500],'test:delivery'));await mined(c.connect(s[5]).confirmCheckedReceipt(n,ids,seals,q,'test:outlet'));}

test('Coffee (mass), honey (volume), and dates (count) complete both assurance routes with exact package totals',async()=>{
 for(const [cat,unit,q,controlled] of [[0,0,50000,false],[1,1,10000,true],[2,2,100,true]]){
  const n=await batch(cat,unit,q,controlled);await certify(n);const seals=controlled?[`S-${n}-1`,`S-${n}-2`]:['',''];const ids=await pack(n,[q/2,q/2],seals,controlled);await finish(n,ids,seals,q);
  assert.equal((await c.getBatch(n)).custody,3n);assert.equal((await c.getProduct(n)).quantity,BigInt(q));assert.equal((await c.getProduct(n)).unit,BigInt(unit));
  const p=await c.getPacking(n);assert.equal(p.collectionChecked,true);assert.equal(p.receiptChecked,true);assert.equal(p.packedBy,a[controlled?6:2]);
 }
});
test('Controlled approval requires the assigned facility receipt and product-specific checks',async()=>{
 const time=Number((await rpc('eth_getBlockByNumber',['latest',false])).timestamp);
 await mined(c.connect(s[2]).registerProductBatch(1,0,1000,time,[],1,'test:metadata','test:production'));
 await mined(c.connect(s[3]).assignPackager(1,a[6]));
 await rejects(c.connect(s[3]).reviewProductBatch.staticCall(1,1,true,true,true,'test'),'FacilityReceiptRequired');
 await rejects(c.connect(s[9]).receiveForPacking.staticCall(1,1000,'test'),'WrongAssignee');
 await rejects(c.connect(s[6]).receiveForPacking.staticCall(1,999,'test'),'InvalidQuantity');
 await mined(c.connect(s[6]).receiveForPacking(1,1000,'test'));
 await rejects(c.connect(s[8]).reviewProductBatch.staticCall(1,1,true,true,true,'test'),'FacilityReceiptRequired');
 await rejects(c.connect(s[3]).reviewProductBatch.staticCall(1,1,true,true,false,'test'),'IncompleteReview');
});
test('Independent staff and original producer ownership cannot be bypassed through multiple roles',async()=>{
 const n=await batch();await mined(c.grantRole(id('PACKAGER_ROLE'),a[2]));await mined(c.grantRole(id('CERTIFIER_ROLE'),a[2]));
 await rejects(c.connect(s[2]).reviewProductBatch.staticCall(n,1,true,true,true,'test'),'SelfCertification');
 await rejects(c.connect(s[7]).assignLogistics.staticCall(n,a[4],a[5]),'NotOwner');
 await mined(c.grantRole(id('TRANSPORTER_ROLE'),a[6]));
 await rejects(c.connect(s[2]).assignLogistics.staticCall(n,a[6],a[5]),'NotIndependent');
 await rejects(c.connect(s[9]).sealBatch.staticCall(n,[10000],['S-1'],'test'),'WrongAssignee');
 await rejects(c.connect(s[6]).issueCertificate.staticCall(n,1,0,'test',4102444800),'AccessControlUnauthorizedAccount');
});
test('Input links are optional with production evidence, but foreign/duplicate inputs and invalid dates/units are rejected',async()=>{
 const time=Number((await rpc('eth_getBlockByNumber',['latest',false])).timestamp);
 await mined(c.connect(s[1]).recordInput(a[7],10,0,1,'test'));
 await rejects(c.connect(s[2]).registerProductBatch.staticCall(0,0,100,time,[1],0,'test','test'),'WrongInputFarmer');
 await rejects(c.connect(s[2]).registerProductBatch.staticCall(0,0,100,time,[],0,'test',''),'InvalidReference');
 await rejects(c.connect(s[2]).registerProductBatch.staticCall(0,1,100,time,[],0,'test','test'),'InvalidQuantity');
 await rejects(c.connect(s[2]).registerProductBatch.staticCall(0,0,100,time+10000,[],0,'test','test'),'InvalidHarvest');
 await rejects(c.connect(s[2]).registerBatch.staticCall([1],100,time,'test'),'UseProductWorkflow');
});
test('Packing requires certification, unique controlled seals, exact quantities and cannot be changed or reused',async()=>{
 const n=await batch();await rejects(c.connect(s[6]).sealBatch.staticCall(n,[10000],['S-1'],'test'),'InvalidCertificate');await certify(n);
 await rejects(c.connect(s[6]).sealBatch.staticCall(n,[9000],['S-1'],'test'),'InvalidQuantity');
 await rejects(c.connect(s[6]).sealBatch.staticCall(n,[10000],[''],'test'),'InvalidSeal');
 await rejects(c.connect(s[6]).sealBatch.staticCall(n,[5000,5000],['SAME','SAME'],'test'),'DuplicateSeal');
 await pack(n,[10000],['UNIQUE']);
 await rejects(c.connect(s[6]).sealBatch.staticCall(n,[10000],['NEW'],'test'),'PackingLocked');
 await rejects(c.connect(s[3]).reviewProductBatch.staticCall(n,1,true,true,true,'test'),'PackingLocked');
 const n2=await batch();await certify(n2);await rejects(c.connect(s[6]).sealBatch.staticCall(n2,[10000],['UNIQUE'],'test'),'DuplicateSeal');
});
test('Wrong package lists, quantity mismatch, duplicate collection and legacy handover bypasses are rejected',async()=>{
 const n=await batch();await certify(n);const ids=await pack(n,[5000,5000],['A','B']);
 await rejects(c.connect(s[4]).collectBatch.staticCall(n,[2400,6500],'test'),'UseProductWorkflow');
 await rejects(c.connect(s[4]).collectCheckedBatch.staticCall(n,ids,['A','FAKE'],10000,[2400,6500],'test'),'PackageMismatch');
 await rejects(c.connect(s[4]).collectCheckedBatch.staticCall(n,[ids[0],ids[0]],['A','B'],10000,[2400,6500],'test'),'PackageMismatch');
 await rejects(c.connect(s[4]).collectCheckedBatch.staticCall(n,ids,['A','B'],20000,[2400,6500],'test'),'PackageMismatch');
 await finish(n,ids,['A','B'],10000);
 await rejects(c.connect(s[4]).collectCheckedBatch.staticCall(n,ids,['A','B'],10000,[2400,6500],'test'),'WrongCustody');
 await rejects(c.connect(s[5]).confirmReceipt.staticCall(n,'test'),'UseProductWorkflow');
});
test('Discrepancies block movement until the responsible certifier clears or cancels; history remains',async()=>{
 const n=await batch();await certify(n);const ids=await pack(n,[10000],['S-1']);
 await mined(c.connect(s[4]).reportDiscrepancy(n,'test:broken-seal'));
 await rejects(c.connect(s[4]).collectCheckedBatch.staticCall(n,ids,['S-1'],10000,[2400,6500],'test'),'OnHold');
 await rejects(c.connect(s[8]).resolveDiscrepancy.staticCall(n,false,'test'),'WrongAssignee');
 await mined(c.connect(s[3]).resolveDiscrepancy(n,false,'test:reinspection'));
 await finish(n,ids,['S-1'],10000);
 await mined(c.connect(s[5]).reportDiscrepancy(n,'test:retail-issue'));await mined(c.connect(s[3]).resolveDiscrepancy(n,true,'test:cancel'));
 assert.equal((await c.getPacking(n)).cancelled,true);assert.equal((await c.getPackages(n)).length,1);
 assert.equal((await c.queryFilter(c.filters.DiscrepancyReported(n))).length,2);
});
test('Expired certificate and revoked packager role block release without erasing the packing record',async()=>{
 const n=await batch();await certify(n);await mined(c.connect(s[6]).sealBatch(n,[10000],['SEAL'],'test'));
 await mined(c.revokeRole(id('PACKAGER_ROLE'),a[6]));await rejects(c.connect(s[6]).releasePacking.staticCall(n),'AccessControlUnauthorizedAccount');
 await mined(c.grantRole(id('PACKAGER_ROLE'),a[6]));await mined(c.connect(s[3]).revokeCertificate(1,'test'));
 await rejects(c.connect(s[6]).releasePacking.staticCall(n),'InvalidCertificate');assert.equal((await c.getPackages(n)).length,1);
});
