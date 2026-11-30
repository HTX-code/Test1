const pw = require('C:/Program Files/WindowsApps/OpenAI.Codex_26.1117.4957.0_x64__2p2nqsd0c76g0/app/resources/cua_node/bin/node_modules/playwright');
const fs = require('fs');
(async () => {
  const pwd = fs.readFileSync('data/admin-password.txt', 'utf8').trim();
  const browser = await pw.chromium.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://127.0.0.1:3000/admin/', { waitUntil: 'networkidle' });
  await page.fill('#login-password', pwd);
  await page.click('#login-form button[type=submit]');
  await page.waitForSelector('#admin-app:not([hidden])');
  await page.waitForTimeout(600);
  console.log('status:', (await page.textContent('#admin-status')).trim());
  await page.screenshot({ path: 'live-admin-dash.png' });
  for (const section of ['products','lines','recipes','news','content','settings','messages','pages']) {
    await page.click('.admin-nav a[data-section="' + section + '"]');
    await page.waitForTimeout(250);
    console.log(section, 'visible:', await page.isVisible('#admin-' + section));
  }
  await page.click('.admin-nav a[data-section="products"]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'live-admin-products.png' });
  await page.click('.admin-nav a[data-section="content"]');
  await page.waitForTimeout(300);
  console.log('hero preview src:', await page.getAttribute('#hero-form [data-preview="hero.image"]', 'src'));
  await page.screenshot({ path: 'live-admin-content.png' });
  console.log('errors:', JSON.stringify(errors));
  await browser.close();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });