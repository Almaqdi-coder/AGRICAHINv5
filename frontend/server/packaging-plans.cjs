// Producer-signed plans for unfinished batches created before planning was added.
// No private keys are used. Records live outside the public static-file whitelist.
const fs=require('node:fs'),path=require('node:path');
const ethers=(()=>{try{return require('../../backend/node_modules/ethers');}catch{return require('ethers');}})();
const core=require('../js/packaging-plan-core.js');
function createPlans(options={}){
 const directory=options.planDirectory||path.join(__dirname,'data','packaging-plans');
 const configuration=options.planConfig||(()=>JSON.parse(fs.readFileSync(path.join(__dirname,'../config/deployment.json'),'utf8')));
 let pending=Promise.resolve();
 function file(e){return path.join(directory,`${e.chainId}-${e.registry.toLowerCase()}-${e.batchId}.json`);}
 async function handle(req,res,url){const send=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));};let provider;
  try{
   const cfg=configuration();if(Number(cfg.version)<3)throw Error('Select the active package registry.');
   if(req.method==='GET'){
    const id=url.searchParams.get('batch'),registry=url.searchParams.get('registry');if(!/^[1-9][0-9]*$/.test(id)||registry?.toLowerCase()!==cfg.address.toLowerCase())throw Error('Select the current registry and batch.');
    const name=file({chainId:Number(cfg.chainId),registry,batchId:id});send(200,{record:fs.existsSync(name)?JSON.parse(fs.readFileSync(name,'utf8')):null});return;
   }
   if(req.method!=='POST'){send(405,{error:'Use GET or POST.'});return;}
   if(req.headers['content-type']!=='application/json')throw Error('Expected JSON.');
   const chunks=[];let length=0;for await(const chunk of req){length+=chunk.length;if(length>20000)throw Error('Plan is too large.');chunks.push(chunk);}
   const body=JSON.parse(Buffer.concat(chunks).toString('utf8')),e=core.envelope(body.envelope);
   if(e.registry!==cfg.address.toLowerCase()||e.chainId!==Number(cfg.chainId))throw Error('The registry changed. Refresh before signing.');
   if(ethers.verifyMessage(core.message(e),body.signature).toLowerCase()!==e.producer)throw Error('The batch producer must sign this plan.');
   provider=new ethers.JsonRpcProvider(options.planRPC||'http://127.0.0.1:8545',undefined,{batchMaxCount:1});
   if(Number((await provider.getNetwork()).chainId)!==e.chainId)throw Error('Wrong blockchain network.');
   const contract=new ethers.Contract(cfg.address,cfg.abi,provider);
   const [b,p,packing,active]=await Promise.all([contract.getBatch(e.batchId),contract.getProduct(e.batchId),contract.getPacking(e.batchId),contract.hasRole(ethers.id('FARMER_ROLE'),e.producer)]);
   if(b.farmer.toLowerCase()!==e.producer||!active)throw Error('Only the active owning producer can save the plan.');
   if(packing.packed||packing.cancelled||packing.onHold)throw Error('This batch is packed, cancelled or on hold.');
   core.normalize(e.plan,String(p.quantity),Number(p.unit));
   if(e.quantity!==String(p.quantity))throw Error('Quantity does not match this batch.');
   const record={envelope:e,signature:body.signature};
   // Serialize writes, refuse replacement, and fsync before acknowledging.
   const save=async()=>{fs.mkdirSync(directory,{recursive:true});const name=file(e);if(fs.existsSync(name)){const old=JSON.parse(fs.readFileSync(name,'utf8'));if(JSON.stringify(old.envelope)!==JSON.stringify(e))throw Error('A final producer plan already exists. It cannot be replaced.');return old;}const temp=name+'.pending';const fd=fs.openSync(temp,'w',0o600);try{fs.writeFileSync(fd,JSON.stringify(record));fs.fsyncSync(fd);}finally{fs.closeSync(fd);}fs.renameSync(temp,name);return record;};
   const operation=pending.then(save);pending=operation.catch(()=>{});send(200,{record:await operation});
  }catch(error){send(400,{error:error.code==='ECONNREFUSED'?'Start the saved blockchain before saving a plan.':error.shortMessage||error.message});}finally{provider?.destroy();}
 }
 return {handle};
}
module.exports={createPlans};
