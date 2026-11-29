// Integration test uses this WORK COPY only; refuses any existing saved chain.
const fs=require('fs'),path=require('path'),{spawn}=require('child_process'),assert=require('assert/strict');
const {pathToFileURL}=require('url');const ethers=require('../node_modules/ethers');
const root=path.resolve(__dirname,'../..'),data=path.join(root,'backend/data');
async function run(url){return new Promise((resolve,reject)=>{const p=spawn(process.execPath,[path.join(root,'scripts/upgrade-products.cjs')],{cwd:root,env:{...process.env,LOCAL_RPC_URL:url},windowsHide:true});let text='';p.stdout.on('data',d=>text+=d);p.stderr.on('data',d=>text+=d);p.on('error',reject);p.on('exit',code=>code?reject(Error(text)):resolve(text));});}
(async()=>{
 if(fs.existsSync(data))throw Error('Refusing to run upgrade test: this copy already has a data folder. Use an isolated project copy.');
 const files=['backend/deployments/local.json','frontend/config/deployment.json','frontend/config/registries.json','backend/deployments/legacy.json','backend/deployments/products-upgrade.json'];
 const originals=new Map(files.map(f=>[f,fs.existsSync(path.join(root,f))?fs.readFileSync(path.join(root,f)):null]));let node,p;
 try{
  const {startPersistentNode}=await import(pathToFileURL(path.join(root,'backend/scripts/persistent-node.js')));
  node=await startPersistentNode({dataDir:data,port:0,allowFresh:true,log:()=>{}});let url='http://127.0.0.1:'+node.port;
  p=new ethers.JsonRpcProvider(url,undefined,{cacheTimeout:-1,batchMaxCount:1});const s=await Promise.all([0,1,2,3,4,5,6].map(i=>p.getSigner(i))),a=await Promise.all(s.map(x=>x.getAddress()));
  const art=JSON.parse(fs.readFileSync(path.join(root,'backend/artifacts/AgriChainRegistry.json')));
  const old=await new ethers.ContractFactory(art.abi,art.bytecode,s[0]).deploy(a[0],3600),receipt=await old.deploymentTransaction().wait();
  for(const [i,key]of [[1,'SUPPLIER'],[2,'FARMER'],[3,'CERTIFIER'],[4,'TRANSPORTER'],[5,'RETAILER']])await(await old.registerStakeholder(a[i],ethers.id(key+'_ROLE'),'test:profile')).wait();
  await(await old.connect(s[1]).recordInput(a[2],1000,0,1,'test:input')).wait();const b=await p.getBlock('latest');await(await old.connect(s[2]).registerBatch([1],1000,b.timestamp,'test:legacy')).wait();
  const config={chainId:31337,address:await old.getAddress(),admin:a[0],abi:art.abi,transactionHash:receipt.hash,deploymentBlock:receipt.blockNumber};for(const f of ['backend/deployments/local.json','frontend/config/deployment.json'])fs.writeFileSync(path.join(root,f),JSON.stringify(config));
  for(const f of ['frontend/config/registries.json','backend/deployments/products-upgrade.json'])if(fs.existsSync(path.join(root,f)))fs.unlinkSync(path.join(root,f));
  const saved=await old.getBatch(1);const result=await run(url);assert.match(result,/V2 active/);
  const next=JSON.parse(fs.readFileSync(path.join(root,'frontend/config/deployment.json'))),archive=JSON.parse(fs.readFileSync(path.join(root,'frontend/config/registries.json')));
  assert.equal(next.version,2);assert.equal(archive.archives[0].address,config.address);assert.equal(archive.archives[0].readOnly,true);assert.deepEqual((await old.getBatch(1)).toArray(true),saved.toArray(true));
  const current=new ethers.Contract(next.address,next.abi,p);assert.equal(await current.hasRole(ethers.id('FARMER_ROLE'),a[2]),true);assert.equal(await current.nextBatchId(),1n);
  const height=await p.getBlockNumber();assert.match(await run(url),/already active/);assert.equal(await p.getBlockNumber(),height);
  // New-version records persist alongside the old deployment and events.
  await(await current.connect(s[2]).registerProductBatch(1,1,10000,b.timestamp,[],0,'test:honey','test:production')).wait();
  const head=await p.getBlock('latest');p.destroy();p=null;await node.close();node=await startPersistentNode({dataDir:data,port:0,log:()=>{}});
  p=new ethers.JsonRpcProvider('http://127.0.0.1:'+node.port,undefined,{cacheTimeout:-1});assert.equal((await p.getBlock('latest')).hash,head.hash);
  assert.equal((await new ethers.Contract(next.address,next.abi,p).getProduct(1)).quantity,10000n);
  assert.equal((await new ethers.Contract(config.address,art.abi,p).getBatch(1)).weightGrams,1000n);
  console.log('PASS: backup before upgrade, V1 record retained, roles copied, archived selector config, idempotent upgrade, both registries survive restart.');
 }finally{p?.destroy();await node?.close();for(const [f,bytes]of originals){const target=path.join(root,f);if(bytes===null){if(fs.existsSync(target))fs.unlinkSync(target);}else fs.writeFileSync(target,bytes);}fs.rmSync(data,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
