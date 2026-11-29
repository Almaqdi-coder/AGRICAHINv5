// One-time, resumable V4 to V5 deployment on the saved development chain. Keep the source idle during migration.
const fs=require('node:fs'),path=require('node:path');
const {Contract,ContractFactory,JsonRpcProvider,getCreateAddress,id,keccak256}=require('../backend/node_modules/ethers');
const root=path.resolve(__dirname,'..'),progressFile=path.join(root,'backend/deployments/inputs-upgrade.json');
const write=(file,data)=>{const tmp=file+'.tmp';fs.writeFileSync(tmp,JSON.stringify(data,null,2));fs.renameSync(tmp,file);};
async function upgrade(){
 const rpcUrl=new URL(process.env.LOCAL_RPC_URL||'http://127.0.0.1:8545');
 if(rpcUrl.protocol!=='http:'||!['127.0.0.1','localhost'].includes(rpcUrl.hostname))throw Error('Only a local development RPC is supported.');
 const provider=new JsonRpcProvider(rpcUrl.href,undefined,{cacheTimeout:-1,batchMaxCount:1});
 try{
  if(Number((await provider.getNetwork()).chainId)!==31337)throw Error('Use the saved local chain 31337.');
  const status=await provider.send('agrichain_status',[]);if(!status.persistent)throw Error('Start the saved-chain launcher first.');
  if(path.resolve(status.file).toLowerCase()!==path.join(root,'backend/data/chain.json').toLowerCase())throw Error('The node is saving into another project. Start the saved chain from this project before upgrading.');
  const current=JSON.parse(fs.readFileSync(path.join(root,'backend/deployments/local.json')));
  if(current.version===5){
   if(await provider.getCode(current.address)==='0x')throw Error('The active contract is missing. Restore the saved chain rather than redeploying.');
   console.log('Input status V5 is already active. No new deployment created.');return;
  }
  if(current.version!==4)throw Error('Input status updates require the existing Assurance V4 registry.');
  const originalReceipt=await provider.getTransactionReceipt(current.transactionHash);
  if(originalReceipt?.contractAddress?.toLowerCase()!==current.address.toLowerCase())throw Error('The earlier registry is not present. Restore the correct saved chain first.');
  const old=new Contract(current.address,current.abi,provider),admin=await old.defaultAdmin();
  const signer=await provider.getSigner(admin);
  const {backupChain}=await import('../backend/scripts/chain-files.js');
  const artifact=JSON.parse(fs.readFileSync(path.join(root,'backend/artifacts/AgriChainRegistryV5.json')));
  let progress=fs.existsSync(progressFile)?JSON.parse(fs.readFileSync(progressFile)):null;
  if(progress&&progress.previous.address.toLowerCase()!==current.address.toLowerCase())throw Error('Upgrade journal belongs to another registry. Inspect it before proceeding.');
  if(!progress){
   const backup=backupChain(),nonce=await provider.getTransactionCount(admin);
   progress={previous:current,admin,nonce,startBlock:await provider.getBlockNumber(),address:getCreateAddress({from:admin,nonce}),backup,artifactHash:keccak256(artifact.deployedBytecode)};
   write(progressFile,progress);console.log('Saved-chain backup: '+backup);
  }
  const existing=await provider.getCode(progress.address);
  if(existing==='0x'){
   if(await provider.getTransactionCount(admin)!==progress.nonce)throw Error('Admin nonce changed before deployment. No automatic redeployment; inspect the upgrade journal.');
   const c=await new ContractFactory(artifact.abi,artifact.bytecode,signer).deploy(admin,3600,current.address,{nonce:progress.nonce});
   progress.transactionHash=c.deploymentTransaction().hash;write(progressFile,progress);
   const receipt=await c.deploymentTransaction().wait();progress.deploymentBlock=receipt.blockNumber;write(progressFile,progress);
  }else{
   if(keccak256(existing)!==progress.artifactHash)throw Error('Unexpected code at the planned deployment address.');
   if(!progress.transactionHash){
    for(let n=progress.startBlock;n<=await provider.getBlockNumber();n++){
     const block=await provider.getBlock(n,true);
     for(const hash of block.transactions){const receipt=await provider.getTransactionReceipt(hash);if(receipt?.contractAddress?.toLowerCase()===progress.address.toLowerCase()){progress.transactionHash=hash;progress.deploymentBlock=n;}}
    }
    if(!progress.transactionHash)throw Error('Cannot recover deployment receipt.');write(progressFile,progress);
   }else if(!progress.deploymentBlock){const r=await provider.getTransactionReceipt(progress.transactionHash);if(!r)throw Error('Wait for the saved deployment receipt.');progress.deploymentBlock=r.blockNumber;write(progressFile,progress);}
  }
  const next=new Contract(progress.address,artifact.abi,signer);
  const registrations=await old.queryFilter(old.filters.StakeholderRegistered());
  const registered=new Set((await next.queryFilter(next.filters.StakeholderRegistered())).map(e=>e.args.wallet.toLowerCase()));
  const roles=['SUPPLIER','FARMER','CERTIFIER','TRANSPORTER','RETAILER','PACKAGER'];
  const seen=new Set();
  for(const e of registrations){
   const wallet=e.args.wallet,key=wallet.toLowerCase();if(seen.has(key))continue;seen.add(key);
   const active=[];for(const role of roles)if(await old.hasRole(id(role+'_ROLE'),wallet))active.push(id(role+'_ROLE'));
   const profile=await old.getStakeholder(wallet);
   if(!registered.has(key)){await(await next.registerStakeholder(wallet,active[0]||e.args.role,profile.profileCID)).wait();registered.add(key);}
   if((await next.getStakeholder(wallet)).profileCID!==profile.profileCID)await(await next.updateStakeholderProfile(wallet,profile.profileCID)).wait();
   for(const role of roles){const key=id(role+'_ROLE'),has=await next.hasRole(key,wallet),want=active.includes(key);if(want&&!has)await(await next.grantRole(key,wallet)).wait();if(!want&&has)await(await next.revokeRole(key,wallet)).wait();}
  }
  const limit=await next.importLimit();
  if(await old.nextInputId()!==limit)throw Error('Source inputs changed during migration. Keep the source idle and inspect the upgrade journal; the active registry has not been switched.');
  while(await next.nextInputId()<limit){const n=await next.nextInputId();await(await next.importNextInput()).wait();console.log('Preserved input ID '+n);}
  // Verify all copied fields against the source before publishing the new registry.
  for(let n=1n;n<limit;n++){const a=await old.getInput(n),b=await next.getInput(n);if(JSON.stringify(a.toArray(),(_,v)=>typeof v==='bigint'?v.toString():v)!==JSON.stringify(b.toArray(),(_,v)=>typeof v==='bigint'?v.toString():v))throw Error('Input verification failed for '+n);}
  if(await old.nextInputId()!==limit)throw Error('Source changed during verification; active configuration unchanged.');
  const deployment={version:5,chainId:31337,address:progress.address,admin,adminTransferDelay:3600,transactionHash:progress.transactionHash,deploymentBlock:progress.deploymentBlock,abi:artifact.abi};
  const archivesFile=path.join(root,'frontend/config/registries.json');
  const archives=fs.existsSync(archivesFile)?JSON.parse(fs.readFileSync(archivesFile)).archives||[]:[];
  if(!archives.some(x=>x.address.toLowerCase()===current.address.toLowerCase()))archives.push({...current,readOnly:true});
  // Archive is published before switching the active config; interruption can be retried.
  write(archivesFile,{archives});write(path.join(root,'backend/deployments/pre-inputs.json'),current);
  write(path.join(root,'frontend/config/deployment.json'),deployment);
  write(path.join(root,'backend/deployments/local.json'),deployment);
  progress.complete=true;write(progressFile,progress);
  console.log('Input status V5 active: '+deployment.address);
  console.log('Input IDs and their original details/statuses are verified in V5. Participant profiles and active/revoked roles are preserved. Earlier batches, certificates and packages remain in their original read-only registry. New batches use V5; a V5 input update does not alter historical certification in V4.');
 }finally{provider.destroy();}
}
upgrade().catch(e=>{console.error(e.shortMessage||e.message);process.exitCode=1;});
