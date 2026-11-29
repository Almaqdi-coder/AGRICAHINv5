const {createHash,randomBytes}=require('node:crypto');
const MAX_FILE=5*1024*1024, MAX_META=32*1024;
const alphabet='abcdefghijklmnopqrstuvwxyz234567';
function base32(bytes){let n=0,bits=0,out='';for(const b of bytes){n=(n<<8)|b;bits+=8;while(bits>=5){bits-=5;out+=alphabet[(n>>>bits)&31];}}if(bits)out+=alphabet[(n<<(5-bits))&31];return out;}
const digest=bytes=>createHash('sha256').update(bytes).digest();
const rawCID=bytes=>'b'+base32(Buffer.concat([Buffer.from([1,0x55,0x12,32]),digest(bytes)]));
const validCID=cid=>typeof cid==='string' && (/^b[a-z2-7]{58}$/.test(cid)||/^Qm[1-9A-HJ-NP-Za-km-z]{44}$/.test(cid));
const rawReference=ref=>typeof ref==='string' && /^ipfs:\/\/bafkrei[a-z2-7]{52}$/.test(ref);
function fail(status,message){return Object.assign(Error(message),{status});}
async function bounded(stream,max){let size=0;const chunks=[];for await(const part of stream){size+=part.length;if(size>max)throw fail(413,'File or response exceeds the allowed size.');chunks.push(Buffer.from(part));}return Buffer.concat(chunks);}
function cleanMetadata(data){
 if(!data||typeof data!=='object'||Array.isArray(data))throw fail(400,'Metadata must be an object.');
 const result={};const fields=['name','type','product','date','field','notes','evidenceCID','body','variety','location','gi','outlet','reason','category','productDetails','productionNotes','inputReason','displayUnit','assignedCertifier','inputAllocations','photoRef','packagingPlan','producerPlanRecord','organisation','previousStatus','inputId'];
 for(const [key,value] of Object.entries(data)){
  if(key==='evidence'){
   if(!value||!validCID(value.cid)||!/^0x[0-9a-f]{64}$/.test(value.sha256)||!Number.isSafeInteger(value.size)||value.size<1||value.size>MAX_FILE||!['application/pdf','image/png','image/jpeg','text/plain'].includes(value.mime)||typeof value.name!=='string'||value.name.length>160)throw fail(400,'Invalid evidence description.');
   result.evidence={cid:value.cid,sha256:value.sha256,size:value.size,mime:value.mime,name:value.name};
  }else if(fields.includes(key)&&typeof value==='string'&&value.length<=4000){result[key]=value;}
  else throw fail(400,'Unsupported metadata field or field length.');
 }
 return result;
}
function validateFile(bytes,mime){
 if(!bytes.length)throw fail(400,'Choose a non-empty file.');
 const valid=mime==='application/pdf'?bytes.subarray(0,5).toString()==='%PDF-':mime==='image/png'?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):mime==='image/jpeg'?bytes[0]===255&&bytes[1]===216&&bytes[2]===255:mime==='text/plain'?!bytes.includes(0):false;
 if(!valid)throw fail(400,'Choose a PDF, PNG, JPEG or plain-text file matching its file type.');
}
function createStorage({jwt='',gateway='gateway.pinata.cloud',fetchImpl=fetch}={}){
 if(!/^(?:[a-z0-9-]+\.)*mypinata\.cloud$|^gateway\.pinata\.cloud$/.test(gateway))throw Error('PINATA_GATEWAY must be a Pinata hostname without https:// or a path.');
 const token=randomBytes(32).toString('hex'),cache=new Map();let active=0;
 async function upstream(url,options={}){
  let response;try{response=await fetchImpl(url,{...options,redirect:'error',signal:AbortSignal.timeout(45000)});}catch{throw fail(502,'IPFS service could not be reached. Check your internet connection and retry.');}
  if(!response.ok){await response.body?.cancel();throw fail(502,response.status===401||response.status===403?'Pinata denied access. Check the server key and Files write permission.':response.status===429?'Pinata rate limit reached. Wait before retrying.':`IPFS service returned ${response.status}. Retry later.`);}
  return response;
 }
 async function upload(bytes,name,mime,metadata=false){
  if(!jwt)throw fail(503,'Set PINATA_JWT in .env and restart npm start before uploading.');
  const form=new FormData();form.set('network','public');form.set('cid_version','v1');form.set('file',new Blob([bytes],{type:mime}),name);form.set('name',name);
  const response=await upstream('https://uploads.pinata.cloud/v3/files',{method:'POST',headers:{Authorization:`Bearer ${jwt}`},body:form});
  let cid;try{cid=JSON.parse((await bounded(response.body,65536)).toString()).data?.cid;}catch{throw fail(502,'Pinata returned an invalid upload response.');}
  if(!validCID(cid)||(metadata&&cid!==rawCID(bytes)))throw fail(502,'Uploaded content identifier did not match the expected format or metadata bytes. No blockchain transaction was requested.');
  return cid;
 }
 async function metadata(cid){
  if(!rawReference('ipfs://'+cid))throw fail(400,'Unsupported metadata reference.');
  if(cache.has(cid))return cache.get(cid);
  const response=await upstream(`https://${gateway}/ipfs/${cid}`);
  const bytes=await bounded(response.body,MAX_META);
  if(rawCID(bytes)!==cid)throw fail(502,'Metadata integrity check failed.');
  let envelope;try{envelope=JSON.parse(bytes.toString('utf8'));}catch{throw fail(502,'IPFS metadata is not valid JSON.');}
  if(envelope.schema!=='agrichain.metadata.v1')throw fail(422,'This IPFS reference is not AgriChain metadata.');
  const data=cleanMetadata(envelope.data);if(cache.size>=256)cache.delete(cache.keys().next().value);cache.set(cid,data);return data;
 }
 async function handle(req,res,url){
  const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));};
  try{
   if(url.pathname==='/api/storage'&&req.method==='GET'){send(200,{configured:!!jwt,provider:'Pinata',public:true,maxFileBytes:MAX_FILE,uploadToken:token});return;}
   if(req.method==='POST'){
    if(req.headers['x-agrichain-token']!==token)throw fail(403,'Reload the page before uploading.');
    if(Number(req.headers['content-length'])>(url.pathname==='/api/storage/file'?MAX_FILE:MAX_META)){req.resume();throw fail(413,'File or metadata exceeds the allowed size.');}
    if(active>=2)throw fail(429,'Another upload is running. Please wait.');
    active++;
    try{
     if(url.pathname==='/api/storage/metadata'){
      if(req.headers['content-type']!=='application/json')throw fail(415,'Expected JSON metadata.');
      let data;try{data=JSON.parse((await bounded(req,MAX_META)).toString('utf8'));}catch(error){if(error.status)throw error;throw fail(400,'Invalid JSON metadata.');}
      data=cleanMetadata(data);const bytes=Buffer.from(JSON.stringify({schema:'agrichain.metadata.v1',data}));if(bytes.length>MAX_META)throw fail(413,'Metadata is too large.');
      const cid=await upload(bytes,'agrichain-metadata.json','application/json',true);send(200,{reference:'ipfs://'+cid});return;
     }
     if(url.pathname==='/api/storage/file'){
      const bytes=await bounded(req,MAX_FILE),mime=req.headers['content-type'];validateFile(bytes,mime);
      let name;try{name=decodeURIComponent(req.headers['x-file-name']||'evidence').replace(/[^a-zA-Z0-9._ -]/g,'_').slice(0,160);}catch{throw fail(400,'Invalid file name.');}
      const cid=await upload(bytes,name,mime);send(200,{cid,name,mime,size:bytes.length,sha256:'0x'+digest(bytes).toString('hex')});return;
     }
    }finally{active--;}
   }
   const match=url.pathname.match(/^\/api\/storage\/(metadata|document)\/([^/]+)$/);
   if(match&&req.method==='GET'){
    const data=await metadata(match[2]);
    if(match[1]==='metadata'){send(200,{data});return;}
    if(!data.evidence)throw fail(404,'No document is attached to this certificate.');
    const e=data.evidence,response=await upstream(`https://${gateway}/ipfs/${e.cid}`),bytes=await bounded(response.body,MAX_FILE);
    if(bytes.length!==e.size||'0x'+digest(bytes).toString('hex')!==e.sha256)throw fail(502,'Document integrity check failed. Download blocked.');
    res.writeHead(200,{'Content-Type':e.mime,'Content-Length':bytes.length,'Content-Disposition':`attachment; filename="${e.name.replace(/[^a-zA-Z0-9._ -]/g,'_')}"`,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"sandbox; default-src 'none'"});res.end(bytes);return;
   }
   throw fail(404,'Storage endpoint not found.');
  }catch(error){if(!res.headersSent)send(error.status||500,{error:error.status?error.message:'Storage request failed.'});else res.destroy();}
 }
 return {handle};
}
module.exports={createStorage,rawCID,rawReference,cleanMetadata,MAX_FILE,MAX_META};
