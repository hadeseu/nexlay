// Packt den app-Ordner in eine Update-Datei (dist/app-bundle.json).
// Setzt dabei updateRepo, damit die App weiß, wo sie nach Updates sucht.
const fs = require('fs');
const path = require('path');

const appDir = path.join(__dirname, '..', 'app');
const out = path.join(__dirname, '..', 'dist');
const repo = process.env.UPDATE_REPO || process.env.GITHUB_REPOSITORY || '';

const files = {};
(function walk(d) {
  for (const f of fs.readdirSync(d).sort()) {
    const p = path.join(d, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else files[path.relative(appDir, p).split(path.sep).join('/')] = fs.readFileSync(p);
  }
})(appDir);

const pkg = JSON.parse(files['package.json'].toString('utf8'));
if (repo) pkg.updateRepo = repo;
files['package.json'] = Buffer.from(JSON.stringify(pkg, null, 2) + '\n');

fs.mkdirSync(path.join(out, 'app'), { recursive: true });
const encoded = {};
for (const [rel, buf] of Object.entries(files)) {
  encoded[rel] = buf.toString('base64');
  const target = path.join(out, 'app', rel);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, buf);
}
fs.writeFileSync(path.join(out, 'app-bundle.json'), JSON.stringify({ version: pkg.version, files: encoded }));
console.log(`Version ${pkg.version}, ${Object.keys(files).length} Dateien, Update-Quelle: ${pkg.updateRepo || '(keine)'}`);
