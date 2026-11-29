import fs from 'node:fs';
import { Contract, id } from 'ethers';
import { localProvider } from './local-provider.js';

const provider = await localProvider();
try {
  const deployment = JSON.parse(fs.readFileSync(new URL('../deployments/local.json', import.meta.url)));
  if(await provider.getCode(deployment.address)==='0x') throw new Error('Local chain was reset. Run npm run deploy:local again.');
  const signers=await Promise.all(Array.from({length:6},(_,i)=>provider.getSigner(i)));
  const addresses=await Promise.all(signers.map(s=>s.getAddress()));
  const registry=new Contract(deployment.address,deployment.abi,signers[0]);
  const CID='Qm'+'a'.repeat(44); // Fixture reference, not an uploaded document.
  const journal=[];
  async function record(label, promise) {
    const receipt=await (await promise).wait();
    journal.push({action:label,transactionHash:receipt.hash,blockNumber:receipt.blockNumber});
    console.log(`${label}: block ${receipt.blockNumber}, ${receipt.hash}`);
  }
  for(const [index,role] of [[1,'SUPPLIER'],[2,'FARMER'],[3,'CERTIFIER'],[4,'TRANSPORTER'],[5,'RETAILER']]) {
    // A missing stakeholder getter reverts. Some HTTP nodes omit its revert data.
    // Registration events are permanent, so check them without provoking a revert.
    const registrations = await registry.queryFilter(
      registry.filters.StakeholderRegistered(addresses[index]),
      deployment.deploymentBlock,
      'latest'
    );
    if (registrations.length === 0) {
      await record(`Register ${role}`,registry.registerStakeholder(addresses[index],id(role+'_ROLE'),CID));
    } else if (!await registry.hasRole(id(role+'_ROLE'), addresses[index])) {
      throw new Error(`${role} demo wallet is registered but lacks its required role. Restore the role explicitly before rerunning the demo.`);
    }
  }
  const inputId=await registry.nextInputId();
  await record('Supplier input',registry.connect(signers[1]).recordInput(addresses[2],50000,0,1,CID));
  const latest=await provider.getBlock('latest');
  const batchId=await registry.nextBatchId();
  await record('Farmer batch',registry.connect(signers[2]).registerBatch([inputId],200000,latest.timestamp-60,CID));
  await record('Assign logistics',registry.connect(signers[2]).assignLogistics(batchId,addresses[4],addresses[5]));
  const reviewId=await registry.nextReviewId();
  await record('Approve review',registry.connect(signers[3]).reviewBatch(batchId,1,true,true,CID));
  const certificateId=await registry.nextCertificateId();
  await record('Issue certificate',registry.connect(signers[3]).issueCertificate(batchId,reviewId,0,CID,latest.timestamp+86400));
  for(const [label,method] of [['Collect','collectBatch'],['Checkpoint','recordCheckpoint'],['Deliver','deliverBatch']]) {
    await record(label,registry.connect(signers[4])[method](batchId,[2460,6800],CID));
  }
  await record('Retail receipt',registry.connect(signers[5]).confirmReceipt(batchId,CID));
  const batch=await registry.getBatch(batchId);
  const valid=await registry.isCertificateValid(certificateId);
  if(batch.custody!==3n || !valid) throw new Error('Final verification failed.');
  const result={chainId:31337,address:deployment.address,batchId:batchId.toString(),certificateId:certificateId.toString(),custody:'Received',certificateValid:valid,transactions:journal};
  fs.writeFileSync(new URL('../deployments/demo-result.json',import.meta.url),JSON.stringify(result,null,2));
  console.log(`Verified local batch ${batchId}: received by retailer, certificate valid.`);
} finally { provider.destroy(); }
