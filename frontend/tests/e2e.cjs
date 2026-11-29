const {chromium} = require('playwright');
const fs = require('fs');
const assert = require('assert/strict');
const path = require('path');
const root=path.join(__dirname,'..');
(async()=>{
const browser=await chromium.launch({headless:true,...(process.env.AGRICHAIN_BROWSER_PATH ? {executablePath:process.env.AGRICHAIN_BROWSER_PATH} : {})});
const context=await browser.newContext({viewport:{width:1440,height:1000}});
const page=await context.newPage();
const errors=[];page.on('pageerror',e=>errors.push(e.message));
const checks=[];
const pass=name=>{checks.push(name);console.log('PASS',name)};
await page.goto((process.env.AGRICHAIN_BASE_URL || 'http://127.0.0.1:8765'),{waitUntil:'domcontentloaded'});
await page.waitForFunction(()=>typeof dashboardsReady!=='undefined' && dashboardsReady);
const role=async name=>{await page.locator('.site-header .brand').click();await page.locator(`.workspace-card[onclick="selectRole('${name}')"]`).click();};
const side=async (name,label)=>{await page.locator(`#screen-${name} .side-link`).filter({hasText:label}).click();};
const close=async()=>{await page.locator('#modal-tx .full-btn').click();};
const state=()=>page.evaluate(()=>JSON.parse(JSON.stringify(window.eval('state'))));
const count=async(key,n)=>assert.equal((await state())[key].length,n,key);
await role('admin'); await page.getByRole('button',{name:'Use demo data',exact:true}).click();await page.getByRole('button',{name:'Register on Blockchain',exact:true}).click();await close();
await side('admin','Stakeholders');assert.equal(await page.locator('#admin-table-body tr').count(),1);
await page.locator('#stakeholder-search').fill('not present');assert.match(await page.locator('#admin-table-body').innerText(),/No matching/);await page.locator('#stakeholder-search').fill('Ahmad');assert.match(await page.locator('#admin-table-body').innerText(),/Active/);
await side('admin','Transactions');assert.equal(await page.locator('#ledger-admin tbody tr').count(),1);await page.locator('#ledger-admin button').click();await close();pass('Admin registration, registry search, transactions and detail modal');
await role('supplier');await page.getByRole('button',{name:'Use demo data',exact:true}).click();await page.getByRole('button',{name:'Record Input',exact:true}).click();await close();await count('inputs',1);await side('supplier','Transactions');assert.equal(await page.locator('#ledger-supplier tbody tr').count(),1);pass('Supplier input and transaction view');
await role('farmer');await page.getByRole('button',{name:'Use demo data',exact:true}).click();await page.getByRole('button',{name:'Register Batch',exact:true}).click();await close();await count('batches',1);
await side('farmer','IoT Monitor');await page.getByRole('button',{name:'Take reading',exact:true}).click();await count('sensorHistory',1);
await page.waitForTimeout(5500);assert.ok((await state()).sensorHistory.length>=2);await page.getByRole('button',{name:'Pause feed',exact:true}).click();const sensorCount=(await state()).sensorHistory.length;await page.waitForTimeout(5200);await count('sensorHistory',sensorCount);
await page.screenshot({path:path.join(__dirname,'iot.png'),fullPage:true});pass('Farmer batch creation, live readings, pause, chart and history');
await role('certifier');await side('certifier','Compliance');await page.getByRole('button',{name:'Approve review',exact:true}).click();assert.match(await page.locator('#review-alert').innerText(),/Add assessment/);
await page.locator('#review-notes').fill('Origin, harvest and supplier evidence checked.');await page.locator('#review-origin').check();await page.locator('#review-inputs').check();await page.getByRole('button',{name:'Approve review',exact:true}).click();assert.equal((await state()).reviews['BATCH-001'].status,'Approved');
await page.getByRole('button',{name:'Prepare certificate',exact:true}).click();assert.equal(await page.locator('#cert-batch').inputValue(),'BATCH-001');await page.locator('#cert-type').selectOption('Organic');await page.locator('#cert-body').fill('Demo Certification Authority');await page.locator('#cert-expiry').fill('2099-12-31');await page.locator('#cert-file').setInputFiles({name:'evidence.txt',mimeType:'text/plain',buffer:Buffer.from('Demo evidence')});await page.getByRole('button',{name:'Issue Certificate',exact:true}).click();await close();await count('certs',1);assert.equal((await state()).certs[0].evidenceName,'evidence.txt');pass('Compliance validation, saved approval, evidence metadata and certification');
await role('transporter');await page.locator('#tr-batch').fill('BATCH-001');await page.locator('#tr-location').fill('Distribution Hub');await page.locator('#tr-temp').fill('34');await page.locator('#tr-humidity').fill('85');await page.locator('#tr-status').selectOption('In Transit');await page.getByRole('button',{name:'Record Checkpoint',exact:true}).click();await close();
await side('transporter','Conditions');assert.match(await page.locator('#condition-summary').innerText(),/threshold exceeded/);await page.getByRole('button',{name:'Record another checkpoint',exact:true}).click();await page.locator('#tr-temp').fill('24');await page.locator('#tr-humidity').fill('68');await page.locator('#tr-status').selectOption('Delivered');await page.getByRole('button',{name:'Record Checkpoint',exact:true}).click();await close();await count('shipments',2);pass('Shipment checkpoints, temperature/humidity alert, delivery history');
await role('retailer');await page.locator('#rt-batch').fill('BATCH-001');await page.locator('#rt-outlet').fill('Demo Coffee Store');await page.getByRole('button',{name:'Confirm Receipt',exact:true}).click();await close();await count('retailReceipts',1);await page.getByRole('button',{name:'Confirm Receipt',exact:true}).click();assert.match(await page.locator('#rt-alert').innerText(),/already/);await count('retailReceipts',1);
await side('retailer','QR Verification');await page.getByRole('button',{name:'Generate QR',exact:true}).click();assert.ok(await page.locator('.qr-code svg').count());assert.match(await page.locator('#qr-url').inputValue(),/#verify\/BATCH-001$/);await page.screenshot({path:path.join(__dirname,'qr.png'),fullPage:true});
const download=page.waitForEvent('download');await page.getByRole('button',{name:'Download QR SVG',exact:true}).click();assert.equal((await download).suggestedFilename(),'BATCH-001-verification.svg');
await page.getByRole('button',{name:'Preview consumer view',exact:true}).click();assert.equal(await page.locator('#v-id').innerText(),'BATCH-001');assert.equal(await page.locator('#trust-title').innerText(),'Verified product');assert.match(await page.locator('#provenance-timeline').innerText(),/Demo Coffee Store/);assert.match(await page.locator('#v-sensors').innerText(),/Humidity/);pass('Retail receipt, duplicate prevention, QR generation/download, consumer verification');
await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>dashboardsReady);assert.equal(await page.locator('#v-id').innerText(),'BATCH-001');assert.equal((await state()).batches[0].stage,'Retail');pass('localStorage persistence and QR deep link after reload');
for(const [name,labels] of Object.entries({admin:['Overview','Stakeholders','Transactions'],supplier:['Input Records','Transactions'],farmer:['Batches','IoT Monitor','Transactions'],certifier:['Certificates','Compliance'],transporter:['Shipments','Conditions'],retailer:['Received Batches','QR Verification']})){
 await role(name);for(const label of labels){await side(name,label);assert.equal(await page.locator(`#screen-${name} .dashboard-view:visible`).count(),1);assert.equal(await page.locator(`#screen-${name} .side-link[aria-current="page"]`).innerText(),label);}
}pass('All 14 sidebar buttons open exactly one view with correct active state');
await role('admin');await side('admin','Transactions');const s=await state();const total=['users','inputs','batches','certs','shipments','retailReceipts','reviewEvents'].reduce((n,key)=>n+s[key].length,0);assert.equal(await page.locator('#ledger-admin tbody tr').count(),total);
await role('farmer');await side('farmer','Transactions');assert.equal(await page.locator('#ledger-farmer tbody tr').count(),total-1);await page.locator('#tx-search-farmer').fill('Certificate');assert.equal(await page.locator('#ledger-farmer tbody tr').count(),1);pass('Consistent cross-role ledger, farmer batch scope and search');
const issues=await page.evaluate(()=>{
 const ids=[...document.querySelectorAll('[id]')].map(el=>el.id),duplicates=ids.filter((id,i)=>ids.indexOf(id)!==i);
 const missing=[];for(const el of document.querySelectorAll('[onclick]')){const handler=el.getAttribute('onclick');for(const match of handler.matchAll(/\b([A-Za-z_$][\w$]*)\s*\(/g)){const name=match[1];if(['if','getElementById','scrollIntoView','getAttribute','querySelector'].includes(name))continue;if(typeof window[name]!=='function') missing.push(name);}}
 return {duplicates,missing};
});assert.deepEqual(issues,{duplicates:[],missing:[]});pass('Unique DOM IDs and all inline button function names resolve');
await page.setViewportSize({width:390,height:844});await role('retailer');await side('retailer','QR Verification');await page.getByRole('button',{name:'Generate QR',exact:true}).click();assert.ok(await page.locator('.qr-code').isVisible());assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth),false);await page.screenshot({path:path.join(__dirname,'mobile.png'),fullPage:true});pass('Mobile QR view and no page overflow at 390px');
assert.deepEqual(errors,[]);pass('No browser JavaScript exceptions throughout end-to-end flow');
fs.writeFileSync(path.join(__dirname,'test-results.json'),JSON.stringify({checks,errors,recordCounts:Object.fromEntries(['users','inputs','batches','certs','shipments','retailReceipts'].map(key=>[key,s[key].length]))},null,2));
await browser.close();
})().catch(error=>{console.error(error);process.exit(1)});
