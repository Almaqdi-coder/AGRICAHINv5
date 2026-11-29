/* Explicit local demonstration seeder. Never used by the browser application. */
const fs=require('node:fs'),path=require('node:path');
const ethers=require('../frontend/js/vendor/ethers.umd.min.js');
const root=path.resolve(__dirname,'..'),config=JSON.parse(fs.readFileSync(path.join(root,'frontend/config/deployment.json')));
if(config.version===2)throw Error('This seeder is for the earlier registry. Use the product forms and the new walkthrough for V2.');
const progressFile=path.join(root,'backend/deployments/supervisor-demo.json');
const base=new URL(process.env.AGRICHAIN_FRONTEND_URL||'http://127.0.0.1:8080');
if(base.protocol!=='http:'||!['127.0.0.1','localhost'].includes(base.hostname))throw Error('Use the local frontend URL only.');
const provider=new ethers.JsonRpcProvider('http://127.0.0.1:8545',undefined,{cacheTimeout:-1,batchMaxCount:1});
async function api(route,options={}){const r=await fetch(new URL(route,base),{...options,signal:AbortSignal.timeout(65000)});const data=await r.json();if(!r.ok)throw Error(data.error||'Frontend storage request failed');return data;}
(async()=>{
 if((await provider.getNetwork()).chainId!==31337n||config.chainId!==31337)throw Error('Only local chain 31337 is supported.');
 const deployment=await provider.getTransactionReceipt(config.transactionHash);
 if(!deployment||deployment.contractAddress?.toLowerCase()!==config.address.toLowerCase())throw Error('Deployment changed or the node restarted. Run npm run deploy first.');
 const served=await api('/config/deployment.json');if(served.address.toLowerCase()!==config.address.toLowerCase())throw Error('The running frontend uses a different deployment. Sync its configuration first.');
 const storage=await api('/api/storage');if(!storage.configured)throw Error('Configure Pinata in the frontend .env and restart the frontend first.');
 const headers={'Content-Type':'application/json','X-AgriChain-Token':storage.uploadToken};
 const metadata=async data=>(await api('/api/storage/metadata',{method:'POST',headers,body:JSON.stringify(data)})).reference;
 let progress={address:config.address,deployment:config.transactionHash,transactions:[]};
 if(fs.existsSync(progressFile)){const old=JSON.parse(fs.readFileSync(progressFile));if(old.address===config.address&&old.deployment===config.transactionHash)progress=old;}
 if(progress.transactions.length && !await provider.getTransactionReceipt(progress.transactions.at(-1).hash))progress={address:config.address,deployment:config.transactionHash,transactions:[]};
 const save=()=>fs.writeFileSync(progressFile,JSON.stringify(progress,null,2));
 const signers=await Promise.all(Array.from({length:6},(_,i)=>provider.getSigner(i))),addresses=await Promise.all(signers.map(s=>s.getAddress()));
 const registry=new ethers.Contract(config.address,config.abi,signers[0]);
 async function record(label,promise){const receipt=await(await promise).wait();if(receipt.status!==1)throw Error(label+' failed');progress.transactions.push({label,hash:receipt.hash,block:receipt.blockNumber});save();console.log(label+' confirmed in block '+receipt.blockNumber);}
 for(const [index,role] of ['SUPPLIER','FARMER','CERTIFIER','TRANSPORTER','RETAILER'].entries()){
  const wallet=addresses[index+1];
  if(!await registry.hasRole(ethers.id(role+'_ROLE'),wallet)){
   const registered=await registry.queryFilter(registry.filters.StakeholderRegistered(wallet),config.deploymentBlock);
   if(registered.length)throw Error(role+' account is registered without its expected role. Restore that role explicitly.');
   await record('Register '+role,registry.registerStakeholder(wallet,ethers.id(role+'_ROLE'),await metadata({name:'Demonstration '+role.toLowerCase()})));
  }
 }
 if(progress.complete){
  const batch=await registry.getBatch(progress.batchId);
  if(batch.custody===3n&&await registry.isCertificateValid(progress.certificateId)){console.log('Demonstration already ready: '+progress.batchLabel);return;}
  throw Error('The prepared certificate is no longer current or valid. Review the existing demo before preparing another.');
 }
 if(!progress.inputId){progress.inputId=String(await registry.nextInputId());await record('Supplier input',registry.connect(signers[1]).recordInput(addresses[2],25000,0,1,await metadata({type:'Organic Fertilizer',product:'Demonstration compost',date:new Date().toISOString().slice(0,10),field:'Demonstration Plot A',notes:'Academic demonstration data; no claim of physical inspection.'})));save();}
 if(!progress.batchId){
  const block=await provider.getBlock('latest');progress.batchId=String(await registry.nextBatchId());progress.batchLabel='BATCH-'+progress.batchId.padStart(3,'0');
  await record('Farmer batch',registry.connect(signers[2]).registerBatch([progress.inputId],120000,block.timestamp-60,await metadata({name:'Supervisor Demo — Arabica Coffee',variety:'Arabica',location:'Demonstration Farm, Malaysia',gi:'Demonstration only'})));save();
 }
 let batch=await registry.getBatch(progress.batchId);
 if(batch.transporter===ethers.ZeroAddress)await record('Assign logistics',registry.connect(signers[2]).assignLogistics(progress.batchId,addresses[4],addresses[5]));
 if(!progress.reviewId){progress.reviewId=String(await registry.nextReviewId());await record('Approve sample review',registry.connect(signers[3]).reviewBatch(progress.batchId,1,true,true,await metadata({notes:'Demonstration review: input linkage, harvest and custody workflow checked in software. No physical farm audit performed.'})));save();}
 if(!progress.evidence){
  const bytes=fs.readFileSync(path.join(root,'frontend/samples/certificate-example.txt'));
  progress.evidence=await api('/api/storage/file',{method:'POST',headers:{'Content-Type':'text/plain','X-AgriChain-Token':storage.uploadToken,'X-File-Name':'certificate-example.txt'},body:bytes});save();
 }
 if(!progress.certificateId){const block=await provider.getBlock('latest');progress.certificateId=String(await registry.nextCertificateId());await record('Issue demonstration certificate',registry.connect(signers[3]).issueCertificate(progress.batchId,progress.reviewId,1,await metadata({body:'Academic Demonstration Certifier',notes:'Sample evidence for software demonstration; not an accredited certification.',evidence:progress.evidence}),block.timestamp+90*86400));save();}
 batch=await registry.getBatch(progress.batchId);
 if(batch.custody===0n)await record('Collect at demonstration farm',registry.connect(signers[4]).collectBatch(progress.batchId,[2400,6500],await metadata({location:'Demonstration farm pickup — manually entered conditions'})));
 if(!progress.checkpoint){await record('Distribution checkpoint',registry.connect(signers[4]).recordCheckpoint(progress.batchId,[2450,6700],await metadata({location:'Demonstration distribution hub — manually entered conditions'})));progress.checkpoint=true;save();}
 batch=await registry.getBatch(progress.batchId);
 if(batch.custody===1n)await record('Deliver to retailer',registry.connect(signers[4]).deliverBatch(progress.batchId,[2500,6800],await metadata({location:'Demonstration retailer — manually entered conditions'})));
 batch=await registry.getBatch(progress.batchId);
 if(batch.custody===2n)await record('Retail receipt',registry.connect(signers[5]).confirmReceipt(progress.batchId,await metadata({outlet:'Demonstration Coffee Store'})));
 if(!await registry.isCertificateValid(progress.certificateId))throw Error('Certificate verification failed.');
 progress.complete=true;save();console.log('Ready: '+progress.batchLabel+' — open /review.html to inspect its history.');
})().catch(error=>{console.error(error.shortMessage||error.message);process.exitCode=1;}).finally(()=>provider.destroy());
