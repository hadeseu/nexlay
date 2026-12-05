// Nexlay – lokaler Server: liefert Editor + Overlay aus, speichert Projekt und eigene Dateien, schickt Änderungen live an OBS.
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, 'web');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};
const MAX_BODY = 60 * 1024 * 1024;
const MAX_ASSET = 300 * 1024 * 1024;
// Erlaubte eigene Dateien: Endung -> [Art, MIME-Typ]
const ASSET_TYPES = {
  png: ['image', 'image/png'], jpg: ['image', 'image/jpeg'], jpeg: ['image', 'image/jpeg'], gif: ['image', 'image/gif'],
  webp: ['image', 'image/webp'], svg: ['image', 'image/svg+xml'],
  mp4: ['video', 'video/mp4'], webm: ['video', 'video/webm'],
  mp3: ['audio', 'audio/mpeg'], wav: ['audio', 'audio/wav'], ogg: ['audio', 'audio/ogg'], m4a: ['audio', 'audio/mp4'],
  ttf: ['font', 'font/ttf'], otf: ['font', 'font/otf'], woff: ['font', 'font/woff'], woff2: ['font', 'font/woff2']
};

function start({ dataFile, port = 7373, updater = null, onUpdated = () => {} }) {
  let state = null;
  try { state = JSON.parse(fs.readFileSync(dataFile, 'utf8')); } catch { state = null; }
  const clients = new Set();
  let actualPort = port;
  const assetDir = path.join(path.dirname(dataFile), 'assets');
  fs.mkdirSync(assetDir, { recursive: true });

  function save() {
    fs.mkdirSync(path.dirname(dataFile), { recursive: true });
    fs.writeFileSync(dataFile + '.tmp', JSON.stringify(state));
    fs.renameSync(dataFile + '.tmp', dataFile);
  }
  function send(ev, data) {
    const msg = `event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const c of clients) c.write(msg);
  }
  setInterval(() => { for (const c of clients) c.write(': ping\n\n'); }, 20000).unref();

  function json(res, code, data) {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(data));
  }
  function readBody(req, res, cb) {
    // Nur JSON annehmen: fremde Webseiten können so nichts heimlich hierher schicken
    if (!/^application\/json/.test(req.headers['content-type'] || '')) return json(res, 415, { error: 'JSON erwartet' });
    let size = 0; const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > MAX_BODY) { json(res, 413, { error: 'Zu groß' }); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (res.writableEnded) return;
      let data;
      try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return json(res, 400, { error: 'Ungültiges JSON' }); }
      cb(data);
    });
  }

  const server = http.createServer((req, res) => {
    // Schutz gegen DNS-Rebinding: nur direkte Aufrufe an localhost
    const host = (req.headers.host || '').toLowerCase();
    if (host !== `127.0.0.1:${actualPort}` && host !== `localhost:${actualPort}`) { res.writeHead(403); return res.end(); }

    const u = new URL(req.url, 'http://localhost');
    if (u.pathname === '/api/state') {
      if (req.method === 'GET') return json(res, 200, state);
      if (req.method === 'PUT') return readBody(req, res, b => {
        if (!b || !Array.isArray(b.scenes)) return json(res, 400, { error: 'Ungültiges Projekt' });
        state = b;
        try { save(); } catch (e) { return json(res, 500, { error: 'Speichern fehlgeschlagen: ' + e.message }); }
        send('state', state);
        json(res, 200, { ok: true });
      });
    }
    if (u.pathname === '/api/version' && req.method === 'GET') {
      if (!updater) return json(res, 200, { current: 'dev', enabled: false });
      return updater.check().then(info => json(res, 200, info), e => json(res, 200, { current: updater.current, enabled: true, error: e.message }));
    }
    if (u.pathname === '/api/update' && req.method === 'POST') {
      return readBody(req, res, () => {
        if (!updater) return json(res, 400, { error: 'Updates gibt es nur in der installierten App' });
        updater.install().then(v => { json(res, 200, { ok: true, version: v }); onUpdated(v); }, e => json(res, 500, { error: e.message }));
      });
    }
    if (u.pathname === '/api/assets' && req.method === 'POST') {
      // Eigene Datei hochladen. Der Extra-Header verhindert, dass fremde Webseiten hier etwas ablegen.
      if (req.headers['x-nexlay'] !== '1') return json(res, 403, { error: 'Nicht erlaubt' });
      const name = String(u.searchParams.get('name') || 'datei').slice(0, 120);
      const ext = (name.match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase();
      const type = ASSET_TYPES[ext];
      if (!type) return json(res, 415, { error: 'Dateityp wird nicht unterstützt' });
      const id = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
      const file = `${id}.${ext}`, target = path.join(assetDir, file), tmp = target + '.part';
      const out = fs.createWriteStream(tmp);
      let size = 0, failed = false;
      req.on('data', c => {
        size += c.length;
        if (size > MAX_ASSET && !failed) { failed = true; out.destroy(); fs.rm(tmp, { force: true }, () => {}); json(res, 413, { error: 'Datei ist zu groß (max. 300 MB)' }); req.destroy(); }
      });
      req.pipe(out);
      out.on('finish', () => {
        if (failed) return;
        fs.renameSync(tmp, target);
        json(res, 200, { id, file, url: '/assets/' + file, kind: type[0], name, size });
      });
      out.on('error', e => { if (!failed) { failed = true; json(res, 500, { error: 'Speichern fehlgeschlagen: ' + e.message }); } });
      return;
    }
    const del = u.pathname.match(/^\/api\/assets\/([\w.-]+)$/);
    if (del && req.method === 'DELETE') {
      if (req.headers['x-nexlay'] !== '1') return json(res, 403, { error: 'Nicht erlaubt' });
      fs.rm(path.join(assetDir, path.basename(del[1])), { force: true }, () => json(res, 200, { ok: true }));
      return;
    }
    const asset = u.pathname.match(/^\/assets\/([\w.-]+)$/);
    if (asset && req.method === 'GET') {
      const file = path.join(assetDir, path.basename(asset[1]));
      const type = ASSET_TYPES[path.extname(file).slice(1).toLowerCase()];
      fs.stat(file, (err, st) => {
        if (err || !type) { res.writeHead(404); return res.end(); }
        const head = {
          'Content-Type': type[1], 'Accept-Ranges': 'bytes', 'Cache-Control': 'max-age=31536000, immutable',
          'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': 'sandbox'
        };
        const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
        if (range) {
          const start = range[1] ? +range[1] : st.size - +range[2];
          const end = range[1] && range[2] ? Math.min(+range[2], st.size - 1) : st.size - 1;
          if (start > end || start < 0) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
          res.writeHead(206, { ...head, 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Content-Length': end - start + 1 });
          return fs.createReadStream(file, { start, end }).pipe(res);
        }
        res.writeHead(200, { ...head, 'Content-Length': st.size });
        fs.createReadStream(file).pipe(res);
      });
      return;
    }
    if (u.pathname === '/api/alert' && req.method === 'POST') {
      return readBody(req, res, b => { send('alert', b); json(res, 200, { ok: true }); });
    }
    if (u.pathname === '/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      res.write(`retry: 1500\nevent: state\ndata: ${JSON.stringify(state)}\n\n`);
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return;
    }
    if (req.method !== 'GET') { res.writeHead(405); return res.end(); }
    const p = u.pathname === '/' ? '/editor.html' : u.pathname === '/overlay' ? '/overlay.html' : u.pathname;
    const file = path.normalize(path.join(ROOT, decodeURIComponent(p)));
    if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end(); }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Nicht gefunden'); }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(data);
    });
  });

  return new Promise((resolve, reject) => {
    let tries = 0;
    const tryPort = p => {
      server.once('error', e => {
        if (e.code === 'EADDRINUSE' && tries++ < 20) tryPort(p + 1); else reject(e);
      });
      server.listen(p, '127.0.0.1', () => { actualPort = p; resolve({ port: p, server }); });
    };
    tryPort(port);
  });
}

module.exports = { start };

if (require.main === module) {
  start({ dataFile: path.join(__dirname, '..', 'dev-data', 'projekt.json'), port: Number(process.env.PORT) || 7373 })
    .then(({ port }) => console.log(`Nexlay läuft: http://127.0.0.1:${port}/`));
}
