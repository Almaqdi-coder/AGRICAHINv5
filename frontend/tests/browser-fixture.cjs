const assert = require('node:assert/strict');

async function routeLocalChain(context, rpcUrl) {
  await context.route('**/api/connection', route => route.fulfill({
    json:{shared:false,rpcUrl:'http://127.0.0.1:8545',chainId:31337}
  }));
  await context.route('http://127.0.0.1:8545/**', async route => {
    const response=await fetch(rpcUrl, {
      method:'POST',headers:{'Content-Type':'application/json'},body:route.request().postData()
    });
    await route.fulfill({status:response.status,contentType:'application/json',body:await response.text()});
  });
}

async function signInExplorer(page, base) {
  await page.goto(base+'/review.html');
  assert.equal(await page.locator('#login').isVisible(), true);
  await page.evaluate(() => testWallet.select(2));
  await page.click('#login');
  await page.waitForFunction(() => document.getElementById('status').textContent.includes('Administrator'));
  assert.equal(await page.locator('#review-product').count(), 0);
  await page.evaluate(() => testWallet.select(0));
  await page.click('#login');
  await page.waitForFunction(() => document.getElementById('review-status')?.textContent.includes('Connected'));
}

module.exports={routeLocalChain,signInExplorer};
