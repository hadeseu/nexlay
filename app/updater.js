// Sucht auf GitHub nach neuen Versionen und installiert sie.
const fs = require('fs');
const path = require('path');
const { cmp } = require('./version');

function createUpdater({ userData, appDir }) {
  const pkg = JSON.parse(fs.readFileSync(path.join(appDir, 'package.json'), 'utf8'));
  const repo = pkg.updateRepo || '';
  const current = pkg.version;
  const root = path.join(userData, 'updates');
  const enabled = /^[\w.-]+\/[\w.-]+$/.test(repo);
  // OVERLAY_UPDATE_API nur zum Testen mit einem nachgestellten GitHub
  const api = process.env.OVERLAY_UPDATE_API || 'https://api.github.com';
  const headers = { 'User-Agent': 'OverlayStudio-Updater', Accept: 'application/vnd.github+json' };
  let busy = false;

  async function latestRelease() {
    const r = await fetch(`${api}/repos/${repo}/releases/latest`, { headers });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`GitHub antwortet nicht (Fehler ${r.status})`);
    const j = await r.json();
    const asset = (j.assets || []).find(a => a.name === 'app-bundle.json');
    return { version: String(j.tag_name || '').replace(/^v/, ''), notes: String(j.body || '').slice(0, 3000), url: asset && asset.browser_download_url };
  }

  async function check() {
    if (!enabled) return { current, enabled: false };
    const rel = await latestRelease();
    if (!rel) return { current, enabled: true, available: false };
    return { current, enabled: true, latest: rel.version, notes: rel.notes, available: !!rel.url && cmp(rel.version, current) > 0 };
  }

  async function install() {
    if (!enabled) throw new Error('Updates sind nicht eingerichtet');
    if (busy) throw new Error('Update läuft schon');
    busy = true;
    try {
      const rel = await latestRelease();
      if (!rel || !rel.url || cmp(rel.version, current) <= 0) throw new Error('Kein neueres Update gefunden');
      const r = await fetch(rel.url, { headers: { 'User-Agent': headers['User-Agent'] } });
      if (!r.ok) throw new Error(`Download fehlgeschlagen (Fehler ${r.status})`);
      const bundle = await r.json();
      if (!bundle || bundle.version !== rel.version || typeof bundle.files !== 'object') throw new Error('Update-Datei ist ungültig');
      if (!bundle.files['main.js'] || !bundle.files['package.json']) throw new Error('Update-Datei ist unvollständig');

      const dir = path.join(root, rel.version), tmp = dir + '.tmp';
      fs.rmSync(tmp, { recursive: true, force: true });
      for (const [rel2, data] of Object.entries(bundle.files)) {
        const file = path.resolve(tmp, rel2);
        if (!file.startsWith(path.resolve(tmp) + path.sep)) throw new Error('Ungültiger Dateipfad im Update');
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, Buffer.from(String(data), 'base64'));
      }
      fs.rmSync(dir, { recursive: true, force: true });
      fs.renameSync(tmp, dir);
      fs.writeFileSync(path.join(root, 'current.json'), JSON.stringify({ version: rel.version }));
      // alte Versionen aufräumen
      for (const d of fs.readdirSync(root)) {
        if (d !== rel.version && d !== 'current.json') fs.rmSync(path.join(root, d), { recursive: true, force: true });
      }
      return rel.version;
    } finally { busy = false; }
  }

  return { current, enabled, check, install };
}

module.exports = { createUpdater };
