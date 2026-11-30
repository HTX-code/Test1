const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { spawn } = require('node:child_process');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-'));
const port = 9400 + Math.floor(Math.random() * 300);
const chrome = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', ['--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--remote-debugging-port=' + port, '--user-data-dir=' + dir, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  let ver = null;
  for (let i = 0; i < 80; i++) { try { const r = await fetch('http://127.0.0.1:' + port + '/json/version'); if (r.ok) { ver = await r.json(); break; } } catch (e) {} await sleep(150); }
  if (!ver) throw new Error('no devtools');
  const ws = new WebSocket(ver.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const send = (method, params = {}, sessionId) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params, ...(sessionId ? { sessionId } : {}) })); });
  const t = await send('Target.createTarget', { url: 'about:blank' });
  const targetId = t.result.targetId;
  const a = await send('Target.attachToTarget', { targetId, flatten: true });
  const sid = a.result.sessionId;
  const html = '<div style="display:grid;grid-template-columns:repeat(2,1fr);width:600px"><div style="background:red;height:50px"></div><div style="background:blue;height:120px"></div></div>';
  await send('Runtime.evaluate', { expression: 'document.body.innerHTML = ' + JSON.stringify(html) }, sid);
  await sleep(300);
  const ev = await send('Runtime.evaluate', { expression: 'JSON.stringify(Array.from(document.querySelectorAll("body > div > div")).map(d => d.getBoundingClientRect().height))', returnByValue: true }, sid);
  console.log(ev.result.result.value);
  ws.close(); chrome.kill();
  process.exit(0);
})().catch(e => { console.error('ERR', e.message); chrome.kill(); process.exit(1); });
