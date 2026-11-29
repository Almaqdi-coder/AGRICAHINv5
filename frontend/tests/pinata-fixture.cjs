// Test-only Pinata transport. Never imported by the application entry point.
const {rawCID}=require('../server/storage.cjs');
function pinataFixture(){
 const files=new Map(),calls=[];const state={files,calls,failUploads:false,tamper:false};
 state.fetch=async(url,options={})=>{
  calls.push({url,method:options.method||'GET'});
  if(url==='https://uploads.pinata.cloud/v3/files'){
   if(options.headers.Authorization!=='Bearer test-token')return new Response('{}',{status:401});
   if(state.failUploads)return new Response('{}',{status:503});
   if(options.body.get('network')!=='public'||options.body.get('cid_version')!=='v1')throw Error('Incorrect Pinata upload fields');
   const file=options.body.get('file'),bytes=Buffer.from(await file.arrayBuffer()),cid=rawCID(bytes);files.set(cid,bytes);return Response.json({data:{cid,size:bytes.length,name:file.name}});
  }
  const cid=new URL(url).pathname.split('/').at(-1),bytes=files.get(cid);
  return bytes?new Response(state.tamper?Buffer.from('altered bytes'):bytes):new Response('{}',{status:404});
 };
 return state;
}
module.exports={pinataFixture};
