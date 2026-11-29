const {test}=require('node:test');const assert=require('node:assert/strict');
const {createApp}=require('../start-local.cjs');const {pinataFixture}=require('./pinata-fixture.cjs');
async function app(options){const server=createApp(options);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));return {server,base:`http://127.0.0.1:${server.address().port}`};}
test('Pinata adapter: public upload, metadata retrieval, verified download and request boundaries',async()=>{
 const fixture=pinataFixture();const {server,base}=await app({jwt:'test-token',fetchImpl:fixture.fetch});
 try{
  const settings=await(await fetch(base+'/api/storage')).json();assert.equal(settings.configured,true);assert.equal(JSON.stringify(settings).includes('test-token'),false);
  const headers={'X-AgriChain-Token':settings.uploadToken};
  const post=(route,body,type='application/json',extra={})=>fetch(base+route,{method:'POST',headers:{...headers,'Content-Type':type,...extra},body});
  for(const path of ['/.env','/.env.example','/start-local.cjs','/server/storage.cjs','/tests/pinata-fixture.cjs'])assert.equal((await fetch(base+path)).status,404);
  assert.equal((await fetch(base+'/api/storage',{headers:{Origin:'https://unrelated.example'}})).status,403);
  assert.equal((await fetch(base+'/api/storage/metadata',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status,403);
  assert.equal((await post('/api/storage/file','not a PDF','application/pdf')).status,400);
  assert.equal((await post('/api/storage/file','<html>bad</html>','text/html')).status,400);
  assert.equal((await post('/api/storage/metadata','{')).status,400);
  assert.equal((await post('/api/storage/metadata',JSON.stringify({unknown:'not allowed'}))).status,400);
  assert.equal((await post('/api/storage/file',Buffer.alloc(5*1024*1024+1),'text/plain')).status,413);
  const bytes=Buffer.from('%PDF-1.4\nAgriChain test evidence\n%%EOF');
  const document=await(await post('/api/storage/file',bytes,'application/pdf',{'X-File-Name':'certificate.pdf'})).json();assert.ok(document.cid);assert.equal(document.size,bytes.length);
  const data={body:'Test certification authority',notes:'Original source evidence',evidence:document};
  const stored=await(await post('/api/storage/metadata',JSON.stringify(data))).json();assert.match(stored.reference,/^ipfs:\/\/bafkrei/);
  const cid=stored.reference.slice(7);assert.deepEqual((await(await fetch(base+'/api/storage/metadata/'+cid)).json()).data,data);
  const download=await fetch(base+'/api/storage/document/'+cid);assert.equal(download.status,200);assert.match(download.headers.get('Content-Disposition'),/attachment/);assert.deepEqual(Buffer.from(await download.arrayBuffer()),bytes);
  // Metadata cached after verification; altered document is still rejected.
  fixture.files.set(document.cid,Buffer.from('changed'));const bad=await fetch(base+'/api/storage/document/'+cid);assert.equal(bad.status,502);assert.match((await bad.json()).error,/integrity/);
  const another=await(await post('/api/storage/metadata',JSON.stringify({name:'Uncached'}))).json();fixture.tamper=true;assert.equal((await fetch(base+'/api/storage/metadata/'+another.reference.slice(7))).status,502);fixture.tamper=false;
  fixture.failUploads=true;const failure=await post('/api/storage/metadata',JSON.stringify({name:'Failure'}));assert.equal(failure.status,502);assert.equal((await failure.text()).includes('test-token'),false);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
test('No key keeps read-only mode available and refuses uploads',async()=>{
 const {server,base}=await app({});try{
  const settings=await(await fetch(base+'/api/storage')).json();assert.equal(settings.configured,false);
  const r=await fetch(base+'/api/storage/metadata',{method:'POST',headers:{'Content-Type':'application/json','X-AgriChain-Token':settings.uploadToken},body:JSON.stringify({name:'Example'})});assert.equal(r.status,503);
  assert.equal((await fetch(base+'/js/vendor/ethers.umd.min.js')).status,200);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
