// Nexlay Editor: Bausteine platzieren, einstellen, eigene Dateien verwalten und live an OBS schicken.
(function () {
  const $ = s => document.querySelector(s);
  const T = OW.TYPES, esc = OW.esc;
  let S = null;            // Projekt
  let sel = null;          // ausgewählter Baustein
  let previewAlert = null; // Alert-Vorschau im Editor
  const undoStack = [], redoStack = [];

  /* ---------- Speichern & Rückgängig ---------- */
  let saveTimer = 0;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      fetch('/api/state', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(S) })
        .then(r => { if (!r.ok) return r.json().then(j => { throw new Error(j.error); }); })
        .catch(e => toast('Nicht gespeichert: ' + e.message));
    }, 200);
  }
  function snapshot() {
    undoStack.push(JSON.stringify(S));
    if (undoStack.length > 120) undoStack.shift();
    redoStack.length = 0; updateUndo();
  }
  function restore(from, to) {
    if (!from.length) return;
    to.push(JSON.stringify(S));
    S = JSON.parse(from.pop());
    if (sel && !widget(sel)) sel = null;
    OW.setAssets(S.assets);
    save(); renderAll(); updateUndo();
  }
  function updateUndo() { $('#undo').disabled = !undoStack.length; $('#redo').disabled = !redoStack.length; }

  const scene = () => S.scenes.find(s => s.id === S.active) || S.scenes[0];
  const widget = id => scene().widgets.find(w => w.id === id);
  const live = () => S.scenes.find(s => s.id === S.live) || S.scenes[0];
  const obsUrl = id => `http://127.0.0.1:${location.port}/overlay${id ? '?scene=' + id : ''}`;

  /* ---------- Hilfen ---------- */
  let toastT = 0;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2400);
  }
  function ask(text, yes = 'OK') {
    return new Promise(res => {
      const m = $('#modal'); $('#modalText').textContent = text; $('#modalYes').textContent = yes;
      m.hidden = false; $('#modalYes').focus();
      const done = v => { m.hidden = true; $('#modalYes').onclick = $('#modalNo').onclick = null; document.removeEventListener('keydown', key, true); res(v); };
      const key = e => { if (e.key === 'Escape') { e.stopPropagation(); done(false); } };
      document.addEventListener('keydown', key, true);
      $('#modalYes').onclick = () => done(true); $('#modalNo').onclick = () => done(false);
    });
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast('Link kopiert'); }
    catch { toast('Kopieren ging nicht. Markiere den Link und drück Strg+C.'); }
  }
  function layerName(w) {
    const p = w.p;
    const extra = { text: p.text, ticker: p.text, goal: p.label, cam: p.tag, music: p.title, fx: p.kind && (T.fx.fields[0][3].find(o => o[0] === p.kind) || [])[1] }[w.type] || '';
    return `${T[w.type].label}${extra ? ` <small>${esc(String(extra).slice(0, 24))}</small>` : ''}`;
  }
  const fmtSize = b => b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB';

  /* ---------- Spielbild als Hintergrund ---------- */
  (function makeGame() {
    const c = document.createElement('canvas'); c.width = 1920; c.height = 1080;
    const g = c.getContext('2d');
    const sky = g.createLinearGradient(0, 0, 0, 1080);
    sky.addColorStop(0, '#0e1a33'); sky.addColorStop(.55, '#33305e'); sky.addColorStop(.75, '#a65a7a'); sky.addColorStop(1, '#170d1f');
    g.fillStyle = sky; g.fillRect(0, 0, 1920, 1080);
    for (let i = 0; i < 220; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * .7})`; g.fillRect(Math.random() * 1920, Math.random() * 560, 2, 2); }
    g.fillStyle = '#ffd37a'; g.beginPath(); g.arc(1300, 640, 150, 0, 7); g.fill();
    [['#2a1d42', 560, 180], ['#1d1331', 660, 140], ['#110b1d', 760, 110]].forEach(([color, base, amp], k) => {
      g.fillStyle = color; g.beginPath(); g.moveTo(0, 1080);
      for (let x = 0; x <= 1920; x += 20) g.lineTo(x, base - Math.abs(Math.sin(x * .004 + k * 2) * amp) - Math.sin(x * .013 + k) * 30);
      g.lineTo(1920, 1080); g.fill();
    });
    g.strokeStyle = 'rgba(255,110,170,.3)'; g.lineWidth = 2;
    for (let y = 820; y < 1080; y += (y - 800) * .25 + 6) { g.beginPath(); g.moveTo(0, y); g.lineTo(1920, y); g.stroke(); }
    for (let x = -1920; x < 3840; x += 120) { g.beginPath(); g.moveTo(960, 800); g.lineTo(x, 1080); g.stroke(); }
    document.documentElement.style.setProperty('--game', `url(${c.toDataURL('image/jpeg', .82)})`);
  })();

  /* ---------- Bühne ---------- */
  const stage = $('#stage'), wrap = $('#stageWrap'), viewport = $('#viewport');
  let scale = .5;
  function fit() {
    const r = viewport.getBoundingClientRect(), pad = 36;
    scale = Math.max(.1, Math.min((r.width - pad * 2) / 1920, (r.height - pad * 2) / 1080));
    const w = 1920 * scale, h = 1080 * scale;
    Object.assign(wrap.style, { width: w + 'px', height: h + 'px', left: (r.width - w) / 2 + 'px', top: (r.height - h) / 2 + 'px' });
    stage.style.transform = `scale(${scale})`;
    if (S) renderStage();
  }
  new ResizeObserver(fit).observe(viewport);

  const ctx = () => ({ mode: 'editor', alert: previewAlert, timer: S.timer, now: Date.now() });
  function widgetHTML(w) {
    const handles = sel === w.id ? ['nw', 'ne', 'sw', 'se'].map(h => `<div class="h ${h}" data-h="${h}" style="transform:scale(${1 / scale})"></div>`).join('') : '';
    return OW.render(w, ctx()) + handles;
  }
  function renderStage() {
    stage.classList.toggle('game', S.showGame !== false);
    stage.innerHTML = '';
    scene().widgets.forEach((w, i) => {
      if (w.hidden) return;
      const el = document.createElement('div');
      el.className = 'w' + (sel === w.id ? ' sel' : '');
      el.dataset.id = w.id;
      el.style.cssText = `left:${w.x}px;top:${w.y}px;width:${w.w}px;height:${w.h}px;z-index:${i + 1}`;
      el.innerHTML = widgetHTML(w);
      stage.appendChild(el);
    });
  }
  function renderWidget(w) {
    const el = stage.querySelector(`.w[data-id="${w.id}"]`);
    if (!el) return;
    el.style.left = w.x + 'px'; el.style.top = w.y + 'px'; el.style.width = w.w + 'px'; el.style.height = w.h + 'px';
    el.innerHTML = widgetHTML(w);
  }
  // Renderung bremsen, wenn Regler schnell bewegt werden
  const pending = new Set(); let rafId = 0;
  function renderSoon(w) {
    pending.add(w.id);
    if (!rafId) rafId = requestAnimationFrame(() => { rafId = 0; pending.forEach(id => { const x = widget(id); if (x) renderWidget(x); }); pending.clear(); });
  }
  setInterval(() => { if (S) scene().widgets.filter(w => w.type === 'timer' && !w.hidden).forEach(renderWidget); }, 1000);

  /* ---------- Ziehen & Größe ändern ---------- */
  let drag = null;
  const SNAP = 12;
  function snapAxis(pos, size, lines) {
    let best = null;
    [0, size / 2, size].forEach(off => lines.forEach(L => {
      const d = L - (pos + off);
      if (Math.abs(d) <= SNAP && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, line: L };
    }));
    return best;
  }
  function snapLines(axis) {
    const own = axis === 'x' ? [0, 960, 1920] : [0, 540, 1080];
    scene().widgets.forEach(o => {
      if (o.id === sel || o.hidden) return;
      if (axis === 'x') own.push(o.x, o.x + o.w / 2, o.x + o.w); else own.push(o.y, o.y + o.h / 2, o.y + o.h);
    });
    return own;
  }
  function showGuide(id, pos, axis) {
    const g = $(id);
    if (pos == null) { g.style.display = 'none'; return; }
    g.style.display = 'block';
    if (axis === 'x') g.style.left = pos * scale + 'px'; else g.style.top = pos * scale + 'px';
  }
  stage.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const el = e.target.closest('.w');
    if (!el) { if (sel) { sel = null; renderStage(); renderLayers(); renderProps(); } return; }
    const id = el.dataset.id, handle = e.target.dataset.h;
    if (sel !== id) { sel = id; renderStage(); renderLayers(); renderProps(); }
    const w = widget(id);
    drag = { id, handle, sx: e.clientX, sy: e.clientY, x: w.x, y: w.y, w: w.w, h: w.h, before: JSON.stringify(S), moved: false };
    stage.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  stage.addEventListener('pointermove', e => {
    if (!drag) {
      stage.querySelectorAll('.w.hov').forEach(x => x.classList.remove('hov'));
      const el = e.target.closest('.w'); if (el) el.classList.add('hov');
      return;
    }
    const w = widget(drag.id); if (!w) return;
    const dx = (e.clientX - drag.sx) / scale, dy = (e.clientY - drag.sy) / scale;
    if (!drag.moved && Math.hypot(dx, dy) * scale < 3) return;
    drag.moved = true;
    if (!drag.handle) {
      let x = Math.round(drag.x + dx), y = Math.round(drag.y + dy), gx = null, gy = null;
      if (!e.altKey) {
        const sx = snapAxis(x, w.w, snapLines('x')); if (sx) { x += Math.round(sx.d); gx = sx.line; }
        const sy = snapAxis(y, w.h, snapLines('y')); if (sy) { y += Math.round(sy.d); gy = sy.line; }
      }
      w.x = x; w.y = y;
      showGuide('#gv', gx, 'x'); showGuide('#gh', gy, 'y');
      const el = stage.querySelector(`.w[data-id="${w.id}"]`);
      el.style.left = x + 'px'; el.style.top = y + 'px';
    } else {
      const hd = drag.handle;
      let x = drag.x, y = drag.y, ww = drag.w, hh = drag.h;
      if (hd.includes('e')) ww = drag.w + dx; if (hd.includes('s')) hh = drag.h + dy;
      if (hd.includes('w')) ww = drag.w - dx; if (hd.includes('n')) hh = drag.h - dy;
      if (e.shiftKey) { const k = Math.max(ww / drag.w, hh / drag.h); ww = drag.w * k; hh = drag.h * k; }
      ww = Math.max(30, Math.round(ww)); hh = Math.max(20, Math.round(hh));
      if (hd.includes('w')) x = drag.x + drag.w - ww; if (hd.includes('n')) y = drag.y + drag.h - hh;
      Object.assign(w, { x, y, w: ww, h: hh });
      renderSoon(w);
    }
    updateXYWH(w);
  });
  function endDrag() {
    if (!drag) return;
    if (drag.moved) { undoStack.push(drag.before); redoStack.length = 0; updateUndo(); save(); }
    drag = null; showGuide('#gv', null); showGuide('#gh', null);
  }
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);
  stage.addEventListener('pointerleave', () => stage.querySelectorAll('.w.hov').forEach(x => x.classList.remove('hov')));

  /* ---------- Szenen-Leiste ---------- */
  function renderScenes() {
    const nav = $('#scenes'); nav.innerHTML = '';
    S.scenes.forEach(s => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'scene-tab' + (s.id === S.active ? ' on' : '');
      b.innerHTML = `${s.id === S.live ? '<span class="dot" title="Ist gerade auf Sendung"></span>' : ''}<span>${esc(s.name)}</span>`;
      b.title = 'Doppelklick zum Umbenennen';
      b.onclick = () => { if (S.active !== s.id) { S.active = s.id; sel = null; save(); renderAll(); } };
      b.ondblclick = () => rename(b, s);
      nav.appendChild(b);
    });
    const add = document.createElement('button');
    add.type = 'button'; add.className = 'icon'; add.textContent = '+'; add.title = 'Neue Szene'; add.setAttribute('aria-label', 'Neue Szene');
    add.onclick = () => {
      snapshot();
      const s = { id: OW.uid(), name: 'Szene ' + (S.scenes.length + 1), widgets: [] };
      S.scenes.push(s); S.active = s.id; sel = null; save(); renderAll();
    };
    nav.appendChild(add);
  }
  function rename(btn, s) {
    const inp = document.createElement('input'); inp.type = 'text'; inp.value = s.name; inp.maxLength = 40;
    btn.replaceChildren(inp); inp.focus(); inp.select();
    const done = ok => {
      inp.onblur = null;
      if (ok && inp.value.trim() && inp.value.trim() !== s.name) { snapshot(); s.name = inp.value.trim(); save(); }
      renderScenes(); renderProps();
    };
    inp.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); };
    inp.onblur = () => done(true);
  }

  /* ---------- Bausteine & Ebenen ---------- */
  const ICONS = {
    cam: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3"/>',
    text: '<path d="M5 6h14M12 6v13M9 19h6"/>',
    goal: '<rect x="3" y="9" width="18" height="6" rx="3"/><path d="M3 12h10"/>',
    alert: '<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.5 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/>',
    timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>',
    chat: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>',
    socials: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.2 10.8l7.6-3.6M8.2 13.2l7.6 3.6"/>',
    music: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
    fx: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6"/>',
    box: '<rect x="4" y="4" width="16" height="16" rx="4"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>',
    video: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9v6l5-3z"/>',
    ticker: '<path d="M3 8h18v8H3z"/><path d="M7 12h10M14 10l3 2-3 2"/>'
  };
  function renderAddGrid() {
    const g = $('#addgrid'); g.innerHTML = '';
    Object.keys(T).forEach(type => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'add';
      b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[type]}</svg>${T[type].label}`;
      b.onclick = () => addWidget(type);
      g.appendChild(b);
    });
  }
  function addWidget(type, over) {
    snapshot();
    const t = T[type];
    const w = OW.makeWidget(type, Math.round((1920 - t.w) / 2), Math.round((1080 - t.h) / 2), over);
    if (type === 'ticker') { w.x = 0; w.y = 1080 - t.h; }
    if (type === 'fx') { w.x = 0; w.y = 0; }
    scene().widgets.push(w); sel = w.id;
    save(); renderStage(); renderLayers(); renderProps();
    return w;
  }
  function renderLayers() {
    const ul = $('#layers'); ul.innerHTML = '';
    const ws = scene().widgets;
    if (!ws.length) { ul.innerHTML = '<li class="empty">Noch leer. Klick oben auf einen Baustein oder nimm ein Design.</li>'; return; }
    [...ws].reverse().forEach(w => {
      const li = document.createElement('li');
      li.className = 'layer' + (w.id === sel ? ' on' : '') + (w.hidden ? ' off' : '');
      li.innerHTML = `<span class="lname">${layerName(w)}</span>
        <button type="button" data-a="up" title="Nach vorne" aria-label="Nach vorne">▲</button>
        <button type="button" data-a="down" title="Nach hinten" aria-label="Nach hinten">▼</button>
        <button type="button" data-a="eye" title="${w.hidden ? 'Einblenden' : 'Ausblenden'}" aria-label="${w.hidden ? 'Einblenden' : 'Ausblenden'}">${w.hidden ? '○' : '●'}</button>`;
      li.onclick = e => {
        const a = e.target.dataset.a;
        if (!a) { sel = w.id; renderStage(); renderLayers(); renderProps(); return; }
        snapshot();
        const i = ws.indexOf(w);
        if (a === 'eye') w.hidden = !w.hidden;
        if (a === 'up' && i < ws.length - 1) [ws[i], ws[i + 1]] = [ws[i + 1], ws[i]];
        if (a === 'down' && i > 0) [ws[i], ws[i - 1]] = [ws[i - 1], ws[i]];
        save(); renderStage(); renderLayers();
      };
      ul.appendChild(li);
    });
  }

  /* ---------- Eigene Dateien ---------- */
  const KIND_LABEL = { image: 'Bild', video: 'Video', audio: 'Sound', font: 'Schrift' };
  const ACCEPT = { image: '.png,.jpg,.jpeg,.gif,.webp,.svg', video: '.mp4,.webm', audio: '.mp3,.wav,.ogg,.m4a', font: '.ttf,.otf,.woff,.woff2' };
  async function uploadFiles(files) {
    const done = [];
    for (const f of files) {
      toast(`Lade „${f.name}“ hoch …`);
      try {
        const r = await fetch('/api/assets?name=' + encodeURIComponent(f.name), { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'X-Nexlay': '1' }, body: f });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error);
        const a = { id: j.id, name: f.name.replace(/\.[^.]+$/, '').slice(0, 60), kind: j.kind, url: j.url, size: j.size };
        S.assets = S.assets || []; S.assets.push(a); done.push(a);
      } catch (e) { toast(`„${f.name}“: ${e.message}`); }
    }
    if (done.length) { OW.setAssets(S.assets); save(); renderFiles(); renderProps(); toast(done.length === 1 ? `„${done[0].name}“ hochgeladen` : `${done.length} Dateien hochgeladen`); }
    return done;
  }
  function pickFile(kind) {
    return new Promise(res => {
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = ACCEPT[kind];
      inp.onchange = async () => res(inp.files[0] ? (await uploadFiles([inp.files[0]]))[0] : null);
      inp.click();
    });
  }
  function renderFiles() {
    const box = $('#files'); const list = S.assets || [];
    if (!list.length) { box.innerHTML = '<p class="note" style="margin-top:12px">Noch keine eigenen Dateien. Lade Logos, Emotes, Alert-GIFs, Sounds oder Schriftarten hoch und nutze sie in allen Bausteinen.</p>'; return; }
    box.innerHTML = ['image', 'video', 'audio', 'font'].map(k => {
      const items = list.filter(a => a.kind === k); if (!items.length) return '';
      return `<h3>${{ image: 'Bilder & GIFs', video: 'Videos', audio: 'Sounds', font: 'Schriftarten' }[k]}</h3><ul class="flist">${items.map(a => `
        <li class="file"><div class="thumb" style="${k === 'image' ? `background-image:url('${a.url}')` : ''}">${k === 'video' ? `<video src="${a.url}" muted preload="metadata"></video>` : k === 'font' ? `<span style="font-family:'U-${a.id}';font-size:20px;color:#fff">Aa</span>` : k === 'audio' ? '♪' : ''}</div>
        <div class="fname">${esc(a.name)}<small>${KIND_LABEL[k]}${a.size ? ' · ' + fmtSize(a.size) : ''}</small></div>
        ${k === 'image' || k === 'video' ? `<button type="button" data-use="${a.id}">Einfügen</button>` : k === 'audio' ? `<button type="button" data-play="${a.id}">▶</button>` : ''}
        <button type="button" data-del="${a.id}" class="danger" aria-label="Löschen" title="Löschen">✕</button></li>`).join('')}</ul>`;
    }).join('');
    box.querySelectorAll('[data-use]').forEach(b => b.onclick = () => {
      const a = list.find(x => x.id === b.dataset.use);
      if (a.kind === 'video') addWidget('video', { src: a.url }); else addWidget('image', { src: a.url });
      toast(`„${a.name}“ eingefügt`);
    });
    box.querySelectorAll('[data-play]').forEach(b => b.onclick = () => OW.playSound(list.find(x => x.id === b.dataset.play).url, 80));
    box.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      const a = list.find(x => x.id === b.dataset.del);
      const ref = a.kind === 'font' ? 'U-' + a.id : a.url;
      const used = S.scenes.some(s => s.widgets.some(w => Object.values(w.p).includes(ref)));
      if (!(await ask(`„${a.name}“ löschen?${used ? '\nDie Datei wird noch in deinen Szenen benutzt und verschwindet dort.' : ''}`, 'Löschen'))) return;
      S.assets = list.filter(x => x !== a); OW.setAssets(S.assets); save(); renderFiles(); renderStage(); renderProps();
      fetch('/api/assets/' + a.url.split('/').pop(), { method: 'DELETE', headers: { 'X-Nexlay': '1' } });
    });
  }
  $('#upload').onchange = e => { uploadFiles([...e.target.files]); e.target.value = ''; };
  const drop = $('#drop');
  drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); uploadFiles([...e.dataTransfer.files]); });
  // Dateien direkt auf die Bühne ziehen
  viewport.addEventListener('dragover', e => e.preventDefault());
  viewport.addEventListener('drop', async e => {
    e.preventDefault();
    const done = await uploadFiles([...e.dataTransfer.files]);
    done.forEach(a => { if (a.kind === 'image') addWidget('image', { src: a.url }); if (a.kind === 'video') addWidget('video', { src: a.url }); });
  });

  /* ---------- Einstellungen ---------- */
  const SWATCHES = ['#ffffff', '#000000', '#8f8f8f', '#ff3b3b', '#ff8a00', '#ffe600', '#39ff14', '#00e5ff', '#2f6bff', '#b04dff', '#ff2bd6'];
  function assetOptions(kind, v, extra = []) {
    const list = (S.assets || []).filter(a => a.kind === kind);
    const opts = extra.map(([val, txt]) => `<option value="${esc(val)}"${val === v ? ' selected' : ''}>${esc(txt)}</option>`).join('')
      + (list.length ? `<optgroup label="Meine Dateien">${list.map(a => `<option value="${esc(kind === 'font' ? 'U-' + a.id : a.url)}"${(kind === 'font' ? 'U-' + a.id : a.url) === v ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}</optgroup>` : '')
      + '<option value="__upload">Hochladen …</option>';
    return opts;
  }
  function field(f, w) {
    const [k, label, kind, a, b] = f, v = w.p[k], id = 'prop-' + k;
    if (kind === 'heading') return `<div class="sect">${esc(label)}</div>`;
    if (kind === 'color') return `<div class="field"><span>${label}</span><div class="colorrow">
      <input type="color" id="${id}" data-k="${k}" value="${esc(v)}"><input type="text" data-k="${k}" data-hex value="${esc(v)}" maxlength="7" aria-label="${label} als Hex"></div>
      <div class="swatches">${SWATCHES.map(c => `<button type="button" data-sw="${k}" data-c="${c}" style="background:${c}" aria-label="${c}"></button>`).join('')}</div></div>`;
    if (kind === 'range') return `<div class="field"><span><label for="${id}">${label}</label><output id="${id}-o">${v}</output></span>
      <input type="range" id="${id}" data-k="${k}" min="${a}" max="${b}" step="1" value="${v}"></div>`;
    if (kind === 'select') return `<div class="field"><label for="${id}"><span>${label}</span></label><select id="${id}" data-k="${k}">
      ${a.map(([val, txt]) => `<option value="${esc(val)}"${val === v ? ' selected' : ''}>${esc(txt)}</option>`).join('')}</select></div>`;
    if (kind === 'font') return `<div class="field"><label for="${id}"><span>${label}</span></label><select id="${id}" data-k="${k}" data-asset="font" style="font-family:'${esc(v)}'">
      ${assetOptions('font', v, OW.FONTS.map(fn => [fn, fn]))}</select></div>`;
    if (kind === 'image' || kind === 'video') return `<div class="field"><label for="${id}"><span>${label}</span></label><select id="${id}" data-k="${k}" data-asset="${kind}">
      ${assetOptions(kind, v, [['', 'Keins']])}</select></div>`;
    if (kind === 'sound') return `<div class="field"><label for="${id}"><span>${label}</span></label><div class="row2" style="gap:6px"><select id="${id}" data-k="${k}" data-asset="audio" style="flex:1">
      ${assetOptions('audio', v, OW.SOUNDS)}</select><button type="button" id="hear" style="flex:none" title="Anhören" aria-label="Sound anhören">▶</button></div></div>`;
    if (kind === 'toggle') return `<div class="field inline"><label for="${id}"><span>${label}</span></label>
      <span class="switch"><input type="checkbox" id="${id}" data-k="${k}"${v ? ' checked' : ''}><i></i></span></div>`;
    if (kind === 'textarea') return `<div class="field"><label for="${id}"><span>${label}</span></label><textarea id="${id}" data-k="${k}" rows="3">${esc(v)}</textarea></div>`;
    if (kind === 'number') return `<div class="field"><label for="${id}"><span>${label}</span></label><input type="number" id="${id}" data-k="${k}" value="${esc(v)}"></div>`;
    return `<div class="field"><label for="${id}"><span>${label}</span></label><input type="text" id="${id}" data-k="${k}" value="${esc(v)}"></div>`;
  }
  function updateXYWH(w) {
    ['x', 'y', 'w', 'h'].forEach(k => { const i = document.getElementById('pos-' + k); if (i && document.activeElement !== i) i.value = w[k]; });
  }

  function renderProps() {
    const box = $('#props');
    const w = sel && widget(sel);
    if (!w) return renderSceneProps(box);
    const t = T[w.type];
    box.innerHTML = `<div class="ptitle"><h2>${t.label}</h2><div class="row2" style="flex:none">
        <button type="button" id="dup" title="Duplizieren (Strg+D)">Kopie</button><button type="button" id="del" class="danger" title="Löschen (Entf)">Löschen</button></div></div>
      <div class="xywh">${['x', 'y', 'w', 'h'].map(k => `<label>${{ x: 'X', y: 'Y', w: 'Breite', h: 'Höhe' }[k]}<input type="number" id="pos-${k}" value="${w[k]}"></label>`).join('')}</div>
      ${w.type === 'timer' ? `<div class="card"><h4>Countdown</h4><p class="note">Läuft gleichzeitig im Editor und in OBS.</p>
        <div class="row2"><button type="button" id="tStart" class="primary">${S.timer && S.timer.endsAt > Date.now() ? 'Neu starten' : 'Starten'}</button><button type="button" id="tStop">Zurücksetzen</button></div></div>` : ''}
      ${w.type === 'alert' ? `<p class="note" style="margin-top:12px">Teste den Alert oben mit „Test-Alert“. Eigene GIFs und Sounds lädst du unter „Dateien“ hoch.</p>` : ''}
      ${w.type === 'chat' ? `<p class="note" style="margin-top:12px">${S.twitch && S.twitch.channel ? `Zeigt in OBS den Chat von <b>${esc(S.twitch.channel)}</b>.` : 'Trag deinen Twitch-Kanal ein (Klick auf eine leere Stelle der Bühne), damit dein echter Chat erscheint.'} Im Editor siehst du Beispiel-Nachrichten.</p>` : ''}
      ${w.type === 'socials' ? `<p class="note" style="margin-top:12px">Plattformen mit Symbol: tiktok, instagram, youtube, twitch, kick, discord, x, snapchat. Alles andere bekommt ein Globus-Symbol.</p>` : ''}
      ${t.fields.map(f => field(f, w)).join('')}`;

    ['x', 'y', 'w', 'h'].forEach(k => {
      const i = $('#pos-' + k);
      i.addEventListener('focus', () => snapshot());
      i.addEventListener('input', () => { const n = Math.round(+i.value); if (!Number.isFinite(n)) return; w[k] = (k === 'w' || k === 'h') ? Math.max(20, n) : n; renderSoon(w); save(); });
    });
    $('#dup').onclick = duplicate; $('#del').onclick = removeSel;
    if ($('#tStart')) {
      $('#tStart').onclick = () => { snapshot(); S.timer = { endsAt: Date.now() + Math.max(0, +w.p.minutes || 0) * 60000 }; save(); renderWidget(w); renderProps(); toast('Countdown läuft'); };
      $('#tStop').onclick = () => { snapshot(); S.timer = { endsAt: 0 }; save(); renderWidget(w); renderProps(); };
    }
    if ($('#hear')) $('#hear').onclick = () => OW.playSound(w.p.sound, w.p.volume);
    let snapped = false;
    const apply = (k, val) => {
      if (!snapped) { snapshot(); snapped = true; }
      w.p[k] = val; renderSoon(w); save();
      if (['text', 'label', 'tag', 'title', 'kind'].includes(k)) renderLayers();
    };
    box.querySelectorAll('[data-k]').forEach(inp => {
      const k = inp.dataset.k;
      inp.addEventListener('input', async () => {
        let val = inp.type === 'checkbox' ? inp.checked : inp.value;
        if (inp.type === 'range' || inp.type === 'number') { val = +inp.value; if (!Number.isFinite(val)) return; }
        if (inp.dataset.asset && val === '__upload') {
          inp.value = w.p[k];
          const a = await pickFile(inp.dataset.asset);
          if (a) { snapped = false; apply(k, inp.dataset.asset === 'font' ? 'U-' + a.id : a.url); snapped = false; renderProps(); }
          return;
        }
        if ('hex' in inp.dataset) { if (!/^#[0-9a-f]{6}$/i.test(val)) return; box.querySelector(`input[type=color][data-k="${k}"]`).value = val; }
        if (inp.type === 'color') { const hx = box.querySelector(`input[data-hex][data-k="${k}"]`); if (hx) hx.value = val; }
        if (inp.type === 'range') { const o = document.getElementById(inp.id + '-o'); if (o) o.textContent = val; }
        if (inp.dataset.asset === 'font') inp.style.fontFamily = `'${val}'`;
        apply(k, val);
      });
      inp.addEventListener('change', () => { snapped = false; });
    });
    box.querySelectorAll('[data-sw]').forEach(b => b.onclick = () => {
      const k = b.dataset.sw, c = b.dataset.c;
      snapped = false; apply(k, c); snapped = false;
      box.querySelectorAll(`[data-k="${k}"]`).forEach(i => i.value = c);
    });
  }

  function renderSceneProps(box) {
    const sc = scene(), isLive = sc.id === S.live;
    box.innerHTML = `<div class="ptitle"><h2>Szene</h2>${isLive ? '<span class="livebadge">AUF SENDUNG</span>' : ''}</div>
      <div class="field"><label for="sceneName"><span>Name</span></label><input type="text" id="sceneName" value="${esc(sc.name)}" maxlength="40"></div>
      <div class="row2" style="margin-top:10px">
        <button type="button" id="goLive" class="primary"${isLive ? ' disabled' : ''}>${isLive ? 'Ist auf Sendung' : 'Auf Sendung schalten'}</button>
        <button type="button" id="delScene" class="danger"${S.scenes.length < 2 ? ' disabled' : ''}>Löschen</button>
      </div>
      <div class="card"><h4>In OBS einbinden</h4>
        <ol class="steps"><li>In OBS bei Quellen auf + und dann „Browser“.</li><li>Den Link unten einfügen, Breite 1920, Höhe 1080.</li><li>Nexlay dabei offen lassen.</li></ol>
        <div class="url"><code>${obsUrl()}</code><button type="button" data-copy="${obsUrl()}">Kopieren</button></div>
        <p class="note" style="margin:8px 0 0">Dieser Link zeigt immer die Szene, die auf Sendung ist. Nur diese Szene:</p>
        <div class="url"><code>${obsUrl(sc.id)}</code><button type="button" data-copy="${obsUrl(sc.id)}">Kopieren</button></div>
      </div>
      <div class="card"><h4>Twitch-Chat</h4><p class="note">Dein Kanalname, damit Chat, Abos, Raids und Bits im Overlay erscheinen. Kein Login nötig.</p>
        <input type="text" id="channel" placeholder="z. B. deinname" value="${esc(S.twitch && S.twitch.channel || '')}" maxlength="25" aria-label="Twitch-Kanal"></div>`;
    const nm = $('#sceneName'); let snapped = false;
    nm.addEventListener('input', () => { if (!nm.value.trim()) return; if (!snapped) { snapshot(); snapped = true; } sc.name = nm.value.trim(); save(); renderScenes(); });
    nm.addEventListener('change', () => { snapped = false; });
    $('#goLive').onclick = () => { snapshot(); S.live = sc.id; save(); renderScenes(); renderProps(); toast(`„${sc.name}“ ist jetzt auf Sendung`); };
    $('#delScene').onclick = async () => {
      if (!(await ask(`Szene „${sc.name}“ mit allen Bausteinen löschen?`, 'Löschen'))) return;
      snapshot();
      S.scenes = S.scenes.filter(s => s !== sc);
      if (S.live === sc.id) S.live = S.scenes[0].id;
      S.active = S.scenes[0].id; save(); renderAll();
    };
    box.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => copy(b.dataset.copy));
    const ch = $('#channel'); let chSnap = false;
    ch.addEventListener('input', () => {
      if (!chSnap) { snapshot(); chSnap = true; }
      S.twitch = { channel: ch.value.trim().replace(/^https?:\/\/(www\.)?twitch\.tv\//i, '').replace(/[^a-zA-Z0-9_]/g, '') };
      save();
    });
    ch.addEventListener('change', () => { chSnap = false; if (S.twitch.channel) toast('Twitch-Kanal gespeichert'); });
  }

  /* ---------- Aktionen ---------- */
  function duplicate() {
    const w = widget(sel); if (!w) return;
    snapshot();
    const c = JSON.parse(JSON.stringify(w)); c.id = OW.uid(); c.x += 30; c.y += 30;
    const ws = scene().widgets; ws.splice(ws.indexOf(w) + 1, 0, c); sel = c.id;
    save(); renderStage(); renderLayers(); renderProps();
  }
  function removeSel() {
    const w = widget(sel); if (!w) return;
    snapshot();
    scene().widgets = scene().widgets.filter(x => x !== w); sel = null;
    save(); renderStage(); renderLayers(); renderProps();
  }
  document.addEventListener('keydown', e => {
    if (!$('#modal').hidden) return;
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); e.shiftKey ? restore(redoStack, undoStack) : restore(undoStack, redoStack); return; }
    if (mod && e.key.toLowerCase() === 'y' && !typing) { e.preventDefault(); restore(redoStack, undoStack); return; }
    if (typing) return;
    if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicate(); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { e.preventDefault(); removeSel(); return; }
    if (e.key === 'Escape' && sel) { sel = null; renderStage(); renderLayers(); renderProps(); return; }
    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (arrows && sel) {
      e.preventDefault();
      const w = widget(sel), step = e.shiftKey ? 10 : 1;
      if (!e.repeat) snapshot();
      w.x += arrows[0] * step; w.y += arrows[1] * step; renderWidget(w); updateXYWH(w); save();
    }
  });
  $('#undo').onclick = () => restore(undoStack, redoStack);
  $('#redo').onclick = () => restore(redoStack, undoStack);
  $('#copyObs').onclick = () => copy(obsUrl());
  $('#bgToggle').onchange = e => { S.showGame = e.target.checked; save(); renderStage(); };
  $('#testAlert').onclick = () => {
    const kind = $('#alertKind').value;
    const names = ['NightOwl', 'pixelqueen', 'Kai_77', 'luna.exe', 'xMoritz'];
    const a = { kind, name: names[Math.floor(Math.random() * names.length)], amount: kind === 'raid' ? 42 : kind === 'bits' ? 500 : '' };
    fetch('/api/alert', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(a) })
      .then(() => toast(live().widgets.some(w => w.type === 'alert' && !w.hidden) ? 'Test-Alert gesendet' : 'Gesendet, aber die Szene auf Sendung hat keinen Alert-Baustein'));
  };

  // Alert-Vorschau im Editor
  let prevT = 0;
  const es = new EventSource('/events');
  es.addEventListener('alert', e => {
    previewAlert = JSON.parse(e.data);
    const ws = scene().widgets.filter(w => w.type === 'alert' && !w.hidden);
    ws.forEach(renderWidget);
    clearTimeout(prevT);
    prevT = setTimeout(() => { previewAlert = null; scene().widgets.filter(w => w.type === 'alert').forEach(renderWidget); }, ((ws[0] && ws[0].p.duration) || 6) * 1000);
  });

  /* ---------- Tabs, Designs, Pakete ---------- */
  document.querySelectorAll('.tab').forEach(t => t.onclick = () => {
    document.querySelectorAll('.tab').forEach(x => x.classList.toggle('on', x === t));
    ['blocks', 'packs', 'files'].forEach(n => { $('#tab-' + n).hidden = t.dataset.tab !== n; });
    if (t.dataset.tab === 'packs') renderPacks();
    if (t.dataset.tab === 'files') renderFiles();
  });
  let packsDone = false;
  function renderPacks() {
    if (packsDone) return; packsDone = true;
    const box = $('#packs'); box.innerHTML = '';
    Object.entries(OW.PACKS).forEach(([k, P]) => {
      const sc = OW.makePack(k)[0];
      const d = document.createElement('button'); d.type = 'button'; d.className = 'pack';
      const prev = sc.widgets.map((w, i) => `<div class="w" style="left:${w.x}px;top:${w.y}px;width:${w.w}px;height:${w.h}px;z-index:${i + 1}">${OW.render(w, { mode: 'editor', now: Date.now() })}</div>`).join('');
      d.innerHTML = `<div class="pack-prev"><div class="stage">${prev}</div></div><div class="pack-foot"><b>${esc(P.name)}</b><small>${esc(P.tag)}</small></div>`;
      d.onclick = async () => {
        if (!(await ask(`Design „${P.name}“ übernehmen?\nDeine aktuellen Szenen werden ersetzt. Mit Strg+Z holst du sie zurück.`, 'Übernehmen'))) return;
        snapshot();
        const scenes = OW.makePack(k);
        S.scenes = scenes; S.active = scenes[1].id; S.live = scenes[1].id; sel = null;
        save(); renderAll(); toast(`Design „${P.name}“ übernommen`);
      };
      box.appendChild(d);
    });
  }
  // Export: Szenen plus alle benutzten eigenen Dateien in einer Datei
  $('#exportPack').onclick = async () => {
    const used = (S.assets || []).filter(a => S.scenes.some(s => s.widgets.some(w => Object.values(w.p).includes(a.kind === 'font' ? 'U-' + a.id : a.url))));
    toast('Paket wird erstellt …');
    const assets = [];
    for (const a of used) {
      const buf = await (await fetch(a.url)).arrayBuffer();
      let bin = ''; const bytes = new Uint8Array(buf);
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      assets.push({ id: a.id, name: a.name, kind: a.kind, url: a.url, data: btoa(bin) });
    }
    const data = { format: 'nexlay-pack', version: 2, name: 'Mein Design', scenes: S.scenes, assets };
    const el = document.createElement('a');
    el.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    el.download = 'mein-design.nexlay.json'; el.click();
    setTimeout(() => URL.revokeObjectURL(el.href), 10000);
  };
  $('#importPack').onchange = e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    f.text().then(async txt => {
      let data; try { data = JSON.parse(txt); } catch { return toast('Die Datei ist kein Nexlay-Paket.'); }
      if (!data || !['nexlay-pack', 'overlay-studio-pack'].includes(data.format)) return toast('Die Datei ist kein Nexlay-Paket.');
      let scenes = OW.sanitizeScenes(data.scenes);
      if (!scenes.length) return toast('Das Paket enthält keine Szenen.');
      if (!(await ask(`${scenes.length} Szene(n) aus „${String(data.name || f.name).slice(0, 40)}“ hinzufügen?`, 'Hinzufügen'))) return;
      snapshot();
      // mitgelieferte Dateien hochladen und Verweise umschreiben
      const map = {};
      for (const a of Array.isArray(data.assets) ? data.assets.slice(0, 100) : []) {
        try {
          const ext = { image: 'png', video: 'mp4', audio: 'mp3', font: 'ttf' }[a.kind];
          const origExt = String(a.url || '').split('.').pop();
          const bin = atob(String(a.data || '')); const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          const [up] = await uploadFiles([new File([bytes], `${String(a.name || 'datei').replace(/[^\w -]/g, '')}.${/^[a-z0-9]{2,5}$/.test(origExt) ? origExt : ext}`)]);
          if (up) map[a.kind === 'font' ? 'U-' + a.id : a.url] = a.kind === 'font' ? 'U-' + up.id : up.url;
        } catch { /* einzelne Datei überspringen */ }
      }
      scenes.forEach(s => s.widgets.forEach(w => { for (const k in w.p) if (map[w.p[k]]) w.p[k] = map[w.p[k]]; }));
      S.scenes.push(...scenes); S.active = scenes[0].id; sel = null; save(); renderAll(); toast('Paket importiert');
    });
  };

  /* ---------- Updates ---------- */
  let upd = null;
  function checkUpdate(manual) {
    fetch('/api/version').then(r => r.json()).then(info => {
      upd = info;
      $('#ver').textContent = info.current === 'dev' ? 'dev' : 'v' + info.current;
      const b = $('#updateBtn');
      b.hidden = !info.available;
      if (info.available) b.textContent = `Update auf v${info.latest} installieren`;
      if (manual) toast(info.error ? 'Update-Suche fehlgeschlagen: ' + info.error : !info.enabled ? 'Updates sind in dieser Version nicht eingerichtet' : info.available ? `Version ${info.latest} ist da` : 'Du hast die neueste Version');
    }).catch(() => { if (manual) toast('Update-Suche fehlgeschlagen'); });
  }
  $('#ver').onclick = () => checkUpdate(true);
  $('#ver').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); checkUpdate(true); } };
  $('#updateBtn').onclick = async () => {
    if (!upd || !upd.available) return;
    const notes = upd.notes ? '\n\nNeu:\n' + upd.notes.slice(0, 600) : '';
    if (!(await ask(`Version ${upd.latest} installieren? Nexlay startet danach neu, dein Projekt bleibt erhalten.${notes}`, 'Installieren'))) return;
    const b = $('#updateBtn'); b.disabled = true; b.textContent = 'Wird geladen …';
    fetch('/api/update', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
      .then(r => r.json())
      .then(j => { if (!j.ok) throw new Error(j.error); toast('Update installiert, Nexlay startet neu …'); })
      .catch(e => { b.disabled = false; b.textContent = `Update auf v${upd.latest} installieren`; toast('Update fehlgeschlagen: ' + e.message); });
  };

  /* ---------- Start ---------- */
  function renderAll() {
    $('#bgToggle').checked = S.showGame !== false;
    renderScenes(); renderStage(); renderLayers(); renderProps();
    if (!$('#tab-files').hidden) renderFiles();
  }
  fetch('/api/state').then(r => r.json()).then(state => {
    if (!state || !Array.isArray(state.scenes) || !state.scenes.length) {
      const scenes = OW.makePack('mono');
      state = { version: 2, scenes, active: scenes[1].id, live: scenes[1].id, twitch: { channel: '' }, timer: { endsAt: 0 }, showGame: true, assets: [] };
      S = state; save();
    } else S = state;
    S.assets = S.assets || [];
    S.scenes.forEach(sc => (sc.widgets || []).forEach(OW.fillDefaults));
    OW.setAssets(S.assets);
    renderAddGrid(); fit(); renderAll(); updateUndo(); checkUpdate(false);
    setInterval(() => checkUpdate(false), 30 * 60 * 1000);
  }).catch(() => toast('Verbindung zur App verloren. Starte Nexlay neu.'));
})();
