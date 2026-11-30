const pw = require('C:/Program Files/WindowsApps/OpenAI.Codex_26.1117.4957.0_x64__2p2nqsd0c76g0/app/resources/cua_node/bin/node_modules/playwright');
(async () => {
  const browser = await pw.chromium.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto('http://127.0.0.1:3000/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const box = await page.locator('.hero-badge').boundingBox();
  console.log('badge box', JSON.stringify(box));
  console.log('badge text:', (await page.textContent('.hero-badge')).trim());
  console.log('topmost at badge center:', await page.evaluate(b => {
    const el = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
    return el ? el.className || el.tagName : 'none';
  }, box));
  await page.screenshot({ path: 'live-hero-fixed.png' });
  await browser.close();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });