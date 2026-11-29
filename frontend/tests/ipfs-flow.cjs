const {chromium}=require('playwright');
const assert=require('node:assert/strict');const fs=require('node:fs');
let base;
async function rpc(method,params=[]){const r=await fetch('http://127.0.0.1:8545',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});const j=await r.json();if(j.error)throw Error(j.error.message);return j.result;}
(async()=>{
 if(!process.env.AGRICHAIN_BACKEND_ARTIFACT)throw Error('Set AGRICHAIN_BACKEND_ARTIFACT to the Step 2 artifacts/AgriChainRegistry.json path.');
 const {createApp}=require('../start-local.cjs');
 const {pinataFixture}=require('./pinata-fixture.cjs');
 const ethers=require('../js/vendor/ethers.umd.min.js');
 const fixture=pinataFixture(),server=createApp({jwt:'test-token',fetchImpl:fixture.fetch});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));base=`http://127.0.0.1:${server.address().port}/`;
 const provider=new ethers.JsonRpcProvider('http://127.0.0.1:8545',undefined,{cacheTimeout:-1,batchMaxCount:1});
 assert.equal((await provider.getNetwork()).chainId,31337n,'Use the local development chain only.');
 const signers=await Promise.all(Array.from({length:6},(_,i)=>provider.getSigner(i)));
 const addresses=await Promise.all(signers.map(s=>s.getAddress()));
 const artifact=JSON.parse(fs.readFileSync(process.env.AGRICHAIN_BACKEND_ARTIFACT));
 const registry=await new ethers.ContractFactory(artifact.abi,artifact.bytecode,signers[0]).deploy(addresses[0],3600);const receipt=await registry.deploymentTransaction().wait();
 const deployment={chainId:31337,address:await registry.getAddress(),admin:addresses[0],abi:artifact.abi,transactionHash:receipt.hash,deploymentBlock:receipt.blockNumber};
 for(const [i,key] of ['SUPPLIER','FARMER','CERTIFIER','TRANSPORTER','RETAILER'].entries())await(await registry.registerStakeholder(addresses[i+1],ethers.id(key+'_ROLE'),'local:fixture')).wait();
 const browser=await chromium.launch({headless:true,...(process.env.AGRICHAIN_BROWSER_PATH?{executablePath:process.env.AGRICHAIN_BROWSER_PATH}:{})});
 const checks=[], errors=[];const pass=s=>{checks.push(s);console.log('PASS',s);};
 try {
 const accounts=(await rpc('eth_accounts')).map(require('../js/vendor/ethers.umd.min.js').getAddress); const context=await browser.newContext({viewport:{width:1440,height:1050}});
 await context.addInitScript(({accounts})=>{
  const listeners={};let selected=0,allowed=false,wrong=false,reject=false;
  window.testWallet={select(i){selected=i;allowed=true;(listeners.accountsChanged||[]).forEach(fn=>fn([accounts[i]]));},wrong(){wrong=true;(listeners.chainChanged||[]).forEach(fn=>fn('0x1'));},reject(){reject=true;}};
  window.ethereum={on(name,fn){(listeners[name]??=[]).push(fn);},removeListener(){},async request({method,params=[]}){
   if(method==='eth_accounts')return allowed?[accounts[selected]]:[];
   if(method==='eth_requestAccounts'){allowed=true;return [accounts[selected]];}
   if(method==='eth_chainId')return wrong?'0x1':'0x7a69';
   if(method==='wallet_switchEthereumChain'){wrong=false;(listeners.chainChanged||[]).forEach(fn=>fn('0x7a69'));return null;}
   if(method==='eth_sendTransaction'&&reject){reject=false;throw Object.assign(Error('Rejected by test user'),{code:4001});}
   const response=await fetch('http://127.0.0.1:8545',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:Date.now(),method,params})});const result=await response.json();if(result.error)throw Object.assign(Error(result.error.message),result.error);return result.result;
  }};
 },{accounts});
 await context.route('**/config/deployment.json',route=>route.fulfill({json:deployment}));
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'?mode=live',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>agriChainConnection.ready,{},{timeout:30000});
 assert.equal(await page.locator('[onclick="registerStakeholder()"]').isDisabled(),true);pass('Read-only contract loading without wallet authorization');
 await page.locator('#connect-wallet').click();await page.waitForFunction(()=>agriChainConnection.roles.includes('ADMIN'));
 const role=async(name,view)=>page.evaluate(([r,v])=>v?openDashboard(r,v):selectRole(r),[name,view]);
 const wallet=async(i,key)=>{await page.evaluate(i=>testWallet.select(i),i);await page.waitForFunction(key=>agriChainConnection.roles.includes(key),key);};
 const fill=async(obj)=>{for(const [id,val]of Object.entries(obj))await page.locator('#'+id).fill(String(val));};
 const snapshot=()=>page.evaluate(()=>JSON.parse(JSON.stringify(state)));
 const tx=async(selector)=>{await page.locator(selector).click();await page.waitForFunction(()=>!agriChainConnection.busy,{},{timeout:30000});const message=await page.locator('#transaction-status').innerText();assert.match(message,/^Confirmed/,message);await page.locator('#modal-tx .full-btn').click();};
 await role('admin');const newAddress='0x'+require('crypto').randomBytes(20).toString('hex');await fill({'reg-name':'Browser integration participant','reg-address':newAddress});await page.locator('#reg-role').selectOption('Farmer');await tx('[onclick="registerStakeholder()"]');assert.ok((await snapshot()).users.some(u=>u.address.toLowerCase()===newAddress));pass('Admin registration through wallet signing and confirmed receipt');
 await role('supplier');assert.equal(await page.locator('[onclick="recordInput()"]').isDisabled(),true);await wallet(1,'SUPPLIER');
 await fill({'inp-product':'Browser test compost','inp-qty':500,'inp-date':'2026-09-18','inp-field':'Plot Browser'});await page.locator('#inp-type').selectOption('Organic Fertilizer');await page.locator('#inp-compliance').selectOption('Compliant');await page.locator('#inp-farmer').selectOption(accounts[2]);
 const count=(await snapshot()).inputs.length;fixture.failUploads=true;await page.locator('[onclick="recordInput()"]').click();await page.waitForFunction(()=>!agriChainConnection.busy);assert.match(await page.locator('#transaction-status').innerText(),/503/);assert.equal((await snapshot()).inputs.length,count);fixture.failUploads=false;pass('Failed IPFS upload prevents the blockchain write');await page.evaluate(()=>testWallet.reject());await page.locator('[onclick="recordInput()"]').click();await page.waitForFunction(()=>!agriChainConnection.busy);assert.match(await page.locator('#transaction-status').innerText(),/Cancelled/);assert.equal((await snapshot()).inputs.length,count);pass('Wrong role disabled and rejected wallet request adds no record');
 await tx('[onclick="recordInput()"]');const input=(await snapshot()).inputs.at(-1).id;
 await wallet(2,'FARMER');await role('farmer');await fill({'bat-name':'Browser Test Coffee','bat-variety':'Arabica','bat-harvest':'2026-09-18','bat-location':'Test farm','bat-weight':2.5,'bat-inputs':input});await tx('[onclick="registerBatch()"]');const batch=(await snapshot()).batches.at(-1).id;
 await fill({'assign-batch':batch});await page.locator('#assign-transporter').selectOption(accounts[4]);await page.locator('#assign-retailer').selectOption(accounts[5]);await tx('#assign-submit');pass('Supplier input, farmer batch and explicit logistics assignment');
 await wallet(3,'CERTIFIER');await role('certifier','compliance');await page.locator('#review-batch').selectOption(batch);await fill({'review-notes':'Checked source and harvest evidence for integration test.'});await page.locator('#review-origin').check();await page.locator('#review-inputs').check();await tx('[data-action="approve-review"]');
 await role('certifier','certificates');await fill({'cert-batch':batch,'cert-body':'Local Test Certification','cert-expiry':'2099-12-31'});await page.locator('#cert-type').selectOption('Organic');await page.locator('#cert-file').setInputFiles({name:'certificate.txt',mimeType:'text/plain',buffer:Buffer.from('AgriChain evidence integration test')});await tx('[onclick="issueCert()"]');const cert=(await snapshot()).certs.at(-1).id;pass('On-chain approved review and valid certificate');
 await wallet(4,'TRANSPORTER');await role('transporter');await fill({'tr-batch':batch,'tr-location':'Farm pickup','tr-temp':24,'tr-humidity':68});await page.locator('#tr-status').selectOption('Collected');await tx('[onclick="confirmShipment()"]');
 await fill({'tr-location':'Distribution hub','tr-temp':34,'tr-humidity':85});await page.locator('#tr-status').selectOption('In Transit');await tx('[onclick="confirmShipment()"]');await role('transporter','conditions');await page.locator('#conditions-batch').selectOption(batch);assert.match(await page.locator('#condition-summary').innerText(),/threshold exceeded/);
 await role('transporter','shipments');await fill({'tr-location':'Retail entrance','tr-temp':24,'tr-humidity':68});await page.locator('#tr-status').selectOption('Delivered');await tx('[onclick="confirmShipment()"]');pass('Collection, checkpoint condition alert and delivery transactions');
 await wallet(5,'RETAILER');await role('retailer');await fill({'rt-batch':batch,'rt-outlet':'Browser Test Store'});await tx('[onclick="confirmRetailReceipt()"]');assert.equal((await snapshot()).batches.at(-1).stage,'Retail');
 await role('retailer','qr');await page.locator('#qr-batch').selectOption(batch);await page.locator('[data-action="generate-qr"]').click();const url=await page.locator('#qr-url').inputValue();assert.match(url,/mode=live/);assert.match(url,/contract=0x/);assert.ok(await page.locator('.qr-code svg').count());await page.locator('[data-action="preview-qr"]').click();assert.match(await page.locator('#trust-title').innerText(),/Valid on-chain/);assert.match(await page.locator('#provenance-timeline').innerText(),/Browser Test Store/);pass('Retail receipt, QR link with deployment identity and consumer verification');
 const clean=await browser.newContext();await clean.route('**/config/deployment.json',route=>route.fulfill({json:deployment}));const consumer=await clean.newPage();await consumer.goto(url,{waitUntil:'domcontentloaded'});await consumer.waitForFunction(()=>agriChainConnection.ready);assert.match(await consumer.locator('#trust-title').innerText(),/Valid on-chain/);assert.equal(await consumer.locator('#v-name').innerText(),'Browser Test Coffee');const [downloaded]=await Promise.all([consumer.waitForEvent('download'),consumer.locator('#v-cert-body [data-ipfs-document]').click()]);assert.equal(fs.readFileSync(await downloaded.path(),'utf8'),'AgriChain evidence integration test');await clean.close();pass('Fresh browser retrieves IPFS descriptions and integrity-checked certificate without localStorage or wallet');
 await wallet(3,'CERTIFIER');await role('certifier','certificates');await fill({'revoke-id':cert,'revoke-reason':'Integration revocation test'});await tx('#revoke-submit');await page.evaluate(id=>previewBatch(id),batch);assert.match(await page.locator('#trust-title').innerText(),/no current valid/);pass('Certificate revocation removes valid verification status');
 await page.evaluate(()=>testWallet.wrong());await page.waitForFunction(()=>!agriChainConnection.account);assert.equal(await page.locator('[onclick="issueCert()"]').isDisabled(),true);await page.locator('#switch-chain').click();await page.waitForFunction(()=>agriChainConnection.roles.includes('CERTIFIER'));pass('Wrong-network writes blocked and network switch restores role');
 const views={admin:['overview','stakeholders','transactions'],supplier:['inputs','transactions'],farmer:['batches','iot','transactions'],certifier:['certificates','compliance'],transporter:['shipments','conditions'],retailer:['receipts','qr']};for(const[r,vs]of Object.entries(views)){for(const v of vs){await role(r,v);assert.equal(await page.locator(`#screen-${r} .dashboard-view:visible`).count(),1);}}
 await role('farmer','iot');assert.match(await page.locator('#feed-status').innerText(),/pending/);assert.equal(await page.locator('[data-action="take-reading"]').isDisabled(),true);
 const ids=await page.evaluate(()=>{const all=[...document.querySelectorAll('[id]')].map(e=>e.id);return all.filter((id,i)=>all.indexOf(id)!==i)});assert.deepEqual(ids,[]);assert.equal(await page.evaluate(()=>localStorage.getItem(STORAGE_KEY)),null);assert.deepEqual(errors,[]);pass('All sidebar views, unique DOM IDs, no console exceptions and demo storage isolation');
 await page.screenshot({path:'tests/ipfs-live-iot.png',fullPage:true});await role('admin','transactions');await page.screenshot({path:'tests/ipfs-live-ledger.png',fullPage:true});
 fs.writeFileSync('tests/ipfs-live-results.json',JSON.stringify({checks,batch,cert,errors},null,2));console.log('COMPLETE isolated test deployment',deployment.address,batch,cert);
 } finally {await browser.close();provider.destroy();await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error(e);process.exitCode=1});
