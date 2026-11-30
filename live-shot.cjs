const pw = require('C:/Program Files/WindowsApps/OpenAI.Codex_26.1117.4957.0_x64__2p2nqsd0c76g0/app/resources/cua_node/bin/node_modules/playwright');
(async () => {
  const browser = await pw.chromium.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://127.0.0.1:3000/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(700);
  console.log('title:', await page.title());
  console.log('logo:', (await page.textContent('.logo')).trim());
  console.log('products:', await page.locator('#product-grid .product-card').count());
  console.log('errors:', JSON.stringify(errors));
  await page.screenshot({ path: 'live-home.png' });
  await page.goto('http://127.0.0.1:3000/admin/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(700);
  console.log('admin login visible:', await page.isVisible('#login-screen'));
  await page.screenshot({ path: 'live-admin.png' });
  await browser.close();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });