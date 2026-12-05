// Editor: Bausteine platzieren, einstellen und live an OBS schicken.
(function () {
  const $ = s => document.querySelector(s);
  const T = OW.TYPES;
  let S = null;            // Projekt
  let sel = null;          // ausgewählter Baustein
  let previewAlert = null; // Alert-Vorschau im Editor
  const undoStack = [], redoStack = [];

  /* ---------- Speichern ---------- */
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
    save(); renderAll(); updateUndo();
  }
  function updateUndo() { $('#undo').disabled = !undoStack.length; $('#redo').disabled = !redoStack.length; }

  const scene = () => S.scenes.find(s => s.id === S.active) || S.scenes[0];
  const widget = id => scene().widgets.find(w => w.id === id);
  const live = () => S.scenes.find(s => s.id === S.live) || S.scenes[0];
  const port = location.port;
  const obsUrl = id => `http://127.0.0.1:${port}/overlay${id ? '?scene=' + id : ''}`;

  /* ---------- Hilfen ---------- */
  let toastT = 0;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2200);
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
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function layerName(w) {
    const p = w.p;
    const extra = w.type === 'text' || w.type === 'ticker' ? p.text : w.type === 'goal' ? p.label : w.type === 'cam' ? p.tag : '';
    return `${T[w.type].label}${extra ? ` <small>${esc(String(extra).slice(0, 24))}</small>` : ''}`;
  }

  /* ---------- Spielbild als Hintergrund ---------- */
  (function makeGame() {
    const c = document.createElement('canvas'); c.width = 1920; c.height = 1080;
    const g = c.getContext('2d');
    const sky = g.createLinearGradient(0, 0, 0, 1080);
    sky.addColorStop(0, '#0d1b3d'); sky.addColorStop(.55, '#3b2a6b'); sky.addColorStop(.75, '#c4567a'); sky.addColorStop(1, '#1a0e22');
    g.fillStyle = sky; g.fillRect(0, 0, 1920, 1080);
    for (let i = 0; i < 220; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * .7})`; g.fillRect(Math.random() * 1920, Math.random() * 560, 2, 2); }
    g.fillStyle = '#ffcf6b'; g.beginPath(); g.arc(1300, 640, 150, 0, 7); g.fill();
    const layers = [['#2a1840', 560, 180], ['#1d1030', 660, 140], ['#120a1e', 760, 110]];
    layers.forEach(([color, base, amp], k) => {
      g.fillStyle = color; g.beginPath(); g.moveTo(0, 1080);
      for (let x = 0; x <= 1920; x += 20) g.lineTo(x, base - Math.abs(Math.sin(x * .004 + k * 2) * amp) - Math.sin(x * .013 + k) * 30);
      g.lineTo(1920, 1080); g.fill();
    });
    g.strokeStyle = 'rgba(255,80,160,.35)'; g.lineWidth = 2;
    for (let y = 820; y < 1080; y += (y - 800) * .25 + 6) { g.beginPath(); g.moveTo(0, y); g.lineTo(1920, y); g.stroke(); }
    for (let x = -1920; x < 3840; x += 120) { g.beginPath(); g.moveTo(960, 800); g.lineTo(x, 1080); g.stroke(); }
    g.fillStyle = 'rgba(255,255,255,.85)'; g.font = '700 28px Segoe UI, sans-serif'; g.fillText('HP ████████░░', 1500, 60);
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
    // Griffe sollen auf dem Bildschirm gleich groß bleiben
    document.documentElement.style.setProperty('--hs', 1 / scale);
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
  setInterval(() => { if (!S) return; scene().widgets.filter(w => w.type === 'timer' && !w.hidden).forEach(renderWidget); }, 1000);

  /* ---------- Ziehen & Größe ändern ---------- */
  let drag = null;
  const SNAP = 12;
  function snapAxis(pos, size, lines) {
    // prüft linke Kante, Mitte und rechte Kante gegen Hilfslinien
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
    const free = e.altKey;
    if (!drag.handle) {
      let x = Math.round(drag.x + dx), y = Math.round(drag.y + dy);
      let gx = null, gy = null;
      if (!free) {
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
      if (hd.includes('w')) { ww = drag.w - dx; } if (hd.includes('n')) { hh = drag.h - dy; }
      if (e.shiftKey) { const k = Math.max(ww / drag.w, hh / drag.h); ww = drag.w * k; hh = drag.h * k; }
      ww = Math.max(30, Math.round(ww)); hh = Math.max(20, Math.round(hh));
      if (hd.includes('w')) x = drag.x + drag.w - ww; if (hd.includes('n')) y = drag.y + drag.h - hh;
      Object.assign(w, { x, y, w: ww, h: hh });
      renderWidget(w);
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
    box: '<rect x="4" y="4" width="16" height="16" rx="4"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>',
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
  function addWidget(type) {
    snapshot();
    const t = T[type];
    const w = OW.makeWidget(type, Math.round((1920 - t.w) / 2), Math.round((1080 - t.h) / 2));
    if (type === 'ticker') { w.x = 0; w.y = 1080 - t.h; }
    scene().widgets.push(w); sel = w.id;
    save(); renderStage(); renderLayers(); renderProps();
    if (type === 'image') setTimeout(() => { const f = $('#prop-src'); if (f) f.click(); }, 50);
  }
  function renderLayers() {
    const ul = $('#layers'); ul.innerHTML = '';
    const ws = scene().widgets;
    if (!ws.length) { ul.innerHTML = '<li class="empty">Noch leer. Klick oben auf einen Baustein.</li>'; return; }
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

  /* ---------- Einstellungen ---------- */
  function field(f, w) {
    const [k, label, kind, a, b] = f, v = w.p[k], id = 'prop-' + k;
    if (kind === 'color') return `<div class="field"><span>${label}</span><div class="colorrow">
      <input type="color" id="${id}" data-k="${k}" value="${esc(v)}"><input type="text" data-k="${k}" data-hex value="${esc(v)}" maxlength="7" aria-label="${label} als Hex"></div></div>`;
    if (kind === 'range') return `<div class="field"><span><label for="${id}">${label}</label><output id="${id}-o">${v}</output></span>
      <input type="range" id="${id}" data-k="${k}" min="${a}" max="${b}" step="1" value="${v}"></div>`;
    if (kind === 'select') return `<div class="field"><label for="${id}"><span>${label}</span></label><select id="${id}" data-k="${k}">
      ${a.map(([val, txt]) => `<option value="${esc(val)}"${val === v ? ' selected' : ''}>${esc(txt)}</option>`).join('')}</select></div>`;
    if (kind === 'toggle') return `<div class="field inline"><label for="${id}"><span>${label}</span></label>
      <span class="switch"><input type="checkbox" id="${id}" data-k="${k}"${v ? ' checked' : ''}><i></i></span></div>`;
    if (kind === 'textarea') return `<div class="field"><label for="${id}"><span>${label}</span></label><textarea id="${id}" data-k="${k}" rows="2">${esc(v)}</textarea></div>`;
    if (kind === 'number') return `<div class="field"><label for="${id}"><span>${label}</span></label><input type="number" id="${id}" data-k="${k}" value="${esc(v)}"></div>`;
    if (kind === 'image') return `<div class="field"><span>${label}</span><div class="row2">
      <label class="btn" for="${id}">${v ? 'Bild ändern' : 'Bild wählen'}</label>${v ? '<button type="button" data-clear="src">Entfernen</button>' : ''}</div>
      <input type="file" id="${id}" data-k="${k}" accept="image/png,image/jpeg,image/gif,image/webp,image/svg+xml" hidden></div>`;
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
      ${w.type === 'alert' ? `<p class="note" style="margin-top:12px">Platzhalter im Text: {name} und {amount}. Teste den Alert oben mit „Test-Alert“.</p>` : ''}
      ${w.type === 'chat' ? `<p class="note" style="margin-top:12px">${S.twitch && S.twitch.channel ? `Zeigt in OBS den Chat von <b>${esc(S.twitch.channel)}</b>.` : 'Trag deinen Twitch-Kanal ein (Klick auf leere Stelle der Bühne), damit dein echter Chat erscheint.'} Im Editor siehst du Beispiel-Nachrichten.</p>` : ''}
      ${t.fields.map(f => field(f, w)).join('')}`;

    ['x', 'y', 'w', 'h'].forEach(k => {
      const i = $('#pos-' + k);
      i.addEventListener('focus', () => snapshot());
      i.addEventListener('input', () => { const n = Math.round(+i.value); if (!Number.isFinite(n)) return; w[k] = (k === 'w' || k === 'h') ? Math.max(20, n) : n; renderWidget(w); save(); });
    });
    $('#dup').onclick = duplicate; $('#del').onclick = removeSel;
    if ($('#tStart')) {
      $('#tStart').onclick = () => { snapshot(); S.timer = { endsAt: Date.now() + Math.max(0, +w.p.minutes || 0) * 60000 }; save(); renderWidget(w); renderProps(); toast('Countdown läuft'); };
      $('#tStop').onclick = () => { snapshot(); S.timer = { endsAt: 0 }; save(); renderWidget(w); renderProps(); };
    }
    let snapped = false;
    box.querySelectorAll('[data-k]').forEach(inp => {
      const k = inp.dataset.k;
      const apply = val => {
        if (!snapped) { snapshot(); snapped = true; }
        w.p[k] = val; renderWidget(w); save();
        if (k === 'text' || k === 'label' || k === 'tag') renderLayers();
      };
      if (inp.type === 'file') {
        inp.addEventListener('change', () => {
          const f = inp.files[0]; if (!f) return;
          if (f.size > 15e6) { toast('Bild ist zu groß (max. 15 MB)'); return; }
          const r = new FileReader();
          r.onload = () => { apply(r.result); renderProps(); };
          r.readAsDataURL(f);
        });
        return;
      }
      const ev = inp.tagName === 'SELECT' || inp.type === 'checkbox' || inp.type === 'color' ? 'input' : 'input';
      inp.addEventListener(ev, () => {
        let val = inp.type === 'checkbox' ? inp.checked : inp.value;
        if (inp.type === 'range' || inp.type === 'number') { val = +inp.value; if (!Number.isFinite(val)) return; }
        if ('hex' in inp.dataset) { if (!/^#[0-9a-f]{6}$/i.test(val)) return; box.querySelector(`input[type=color][data-k="${k}"]`).value = val; }
        if (inp.type === 'color') { const hx = box.querySelector(`input[data-hex][data-k="${k}"]`); if (hx) hx.value = val; }
        if (inp.type === 'range') { const o = document.getElementById(inp.id + '-o'); if (o) o.textContent = val; }
        apply(val);
      });
      inp.addEventListener('change', () => { snapped = false; });
    });
    box.querySelectorAll('[data-clear]').forEach(b => b.onclick = () => { snapshot(); w.p[b.dataset.clear] = ''; renderWidget(w); save(); renderProps(); });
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
        <ol class="steps"><li>In OBS bei Quellen auf + und dann „Browser“.</li><li>Den Link unten einfügen, Breite 1920, Höhe 1080.</li><li>Overlay Studio dabei offen lassen.</li></ol>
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

  /* ---------- Tabs, Vorlagen, Pakete ---------- */
  document.querySelectorAll('.tab').forEach(t => t.onclick = () => {
    document.querySelectorAll('.tab').forEach(x => x.classList.toggle('on', x === t));
    $('#tab-blocks').hidden = t.dataset.tab !== 'blocks'; $('#tab-packs').hidden = t.dataset.tab !== 'packs';
    if (t.dataset.tab === 'packs') renderPacks();
  });
  function renderPacks() {
    const box = $('#packs'); box.innerHTML = '';
    Object.entries(OW.PACKS).forEach(([k, P]) => {
      const scenes = OW.makePack(k), sc = scenes[1];
      const d = document.createElement('div'); d.className = 'pack';
      const prev = sc.widgets.map((w, i) => `<div class="w" style="left:${w.x}px;top:${w.y}px;width:${w.w}px;height:${w.h}px;z-index:${i + 1}">${OW.render(w, { mode: 'editor', now: Date.now() })}</div>`).join('');
      d.innerHTML = `<div class="pack-prev"><div class="stage game" style="background:var(--game) center/cover">${prev}</div></div>
        <div class="pack-foot"><span>${esc(P.name)}</span><button type="button">Übernehmen</button></div>`;
      d.querySelector('button').onclick = async () => {
        if (!(await ask(`Paket „${P.name}“ übernehmen? Deine aktuellen Szenen werden ersetzt. Mit Strg+Z kannst du zurück.`, 'Übernehmen'))) return;
        snapshot();
        S.scenes = scenes; S.active = scenes[1].id; S.live = scenes[1].id; sel = null;
        save(); renderAll(); toast(`Paket „${P.name}“ übernommen`);
      };
      box.appendChild(d);
    });
  }
  $('#exportPack').onclick = () => {
    const data = { format: 'overlay-studio-pack', version: 1, name: 'Mein Paket', scenes: S.scenes };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
    a.download = 'mein-paket.overlay.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  $('#importPack').onchange = e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    f.text().then(async txt => {
      let data; try { data = JSON.parse(txt); } catch { return toast('Die Datei ist kein Overlay-Paket.'); }
      if (!data || data.format !== 'overlay-studio-pack') return toast('Die Datei ist kein Overlay-Paket.');
      const scenes = OW.sanitizeScenes(data.scenes);
      if (!scenes.length) return toast('Das Paket enthält keine Szenen.');
      if (!(await ask(`${scenes.length} Szene(n) aus „${String(data.name || f.name).slice(0, 40)}“ hinzufügen?`, 'Hinzufügen'))) return;
      snapshot(); S.scenes.push(...scenes); S.active = scenes[0].id; sel = null; save(); renderAll(); toast('Paket importiert');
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
  $('#updateBtn').onclick = async () => {
    if (!upd || !upd.available) return;
    const notes = upd.notes ? '\n\nNeu:\n' + upd.notes.slice(0, 600) : '';
    if (!(await ask(`Version ${upd.latest} installieren? Die App startet danach neu, dein Projekt bleibt erhalten.${notes}`, 'Installieren'))) return;
    const b = $('#updateBtn'); b.disabled = true; b.textContent = 'Wird geladen …';
    fetch('/api/update', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
      .then(r => r.json())
      .then(j => { if (!j.ok) throw new Error(j.error); toast('Update installiert, App startet neu …'); })
      .catch(e => { b.disabled = false; b.textContent = `Update auf v${upd.latest} installieren`; toast('Update fehlgeschlagen: ' + e.message); });
  };
  checkUpdate(false);
  setInterval(() => checkUpdate(false), 30 * 60 * 1000);

  /* ---------- Start ---------- */
  function renderAll() {
    $('#bgToggle').checked = S.showGame !== false;
    renderScenes(); renderStage(); renderLayers(); renderProps();
  }
  fetch('/api/state').then(r => r.json()).then(state => {
    if (!state || !Array.isArray(state.scenes) || !state.scenes.length) {
      const scenes = OW.makePack('neon');
      state = { version: 1, scenes, active: scenes[1].id, live: scenes[1].id, twitch: { channel: '' }, timer: { endsAt: 0 }, showGame: true };
      S = state; save();
    } else S = state;
    renderAddGrid(); fit(); renderAll(); updateUndo();
  }).catch(() => toast('Verbindung zur App verloren. Starte Overlay Studio neu.'));
})();
