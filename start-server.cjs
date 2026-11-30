const { spawn } = require('child_process');
const fs = require('fs');
const out = fs.openSync('server.log', 'w');
const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], {
  cwd: __dirname, detached: true, stdio: ['ignore', out, out], windowsHide: true
});
child.unref();
console.log('pid ' + child.pid);
setTimeout(() => process.exit(0), 200);