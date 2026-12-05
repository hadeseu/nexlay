// Startpunkt: nimmt die neueste installierte Version (aus einem Update) oder die mitgelieferte.
const { app } = require('electron');
const fs = require('fs');
const path = require('path');
const { cmp } = require('./version');

const bundled = require('./package.json').version;
let dir = __dirname;
try {
  const root = path.join(app.getPath('userData'), 'updates');
  const cur = JSON.parse(fs.readFileSync(path.join(root, 'current.json'), 'utf8'));
  const d = path.join(root, String(cur.version));
  if (cmp(cur.version, bundled) > 0 && fs.existsSync(path.join(d, 'main.js'))) dir = d;
} catch { /* kein Update installiert */ }

try {
  require(path.join(dir, 'main.js'));
} catch (e) {
  // Kaputtes Update: auf die mitgelieferte Version zurückfallen
  if (dir === __dirname) throw e;
  console.error('Update konnte nicht starten, nutze mitgelieferte Version:', e);
  require('./main.js');
}
