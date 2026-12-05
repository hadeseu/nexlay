// Nexlay Editor: Bausteine platzieren, einstellen, eigene Dateien verwalten und live an OBS schicken.
(function () {
  const $ = s => document.querySelector(s);
  const T = OW.TYPES, esc = OW.esc;
  let S = null;            // Projekt
  let sel = null;          // ausgewählter Baustein (zuletzt angeklickt)
  const extra = new Set(); // weitere ausgewählte Bausteine (Mehrfachauswahl)
  let clip = null, styleClip = null; // Zwischenablage für Bausteine und für ein Format
  let zoom = 0;            // 0 = Bühne automatisch einpassen
  const prefs = { snap: true, grid: false, safe: false };
  try { Object.assign(prefs, JSON.parse(localStorage.getItem('nexlay.prefs') || '{}')); } catch { /* egal */ }
  const savePrefs = () => { try { localStorage.setItem('nexlay.prefs', JSON.stringify(prefs)); } catch { /* egal */ } };
  let previewAlert = null; // Alert-Vorschau im Editor
  const undoStack = [], redoStack = [];

  /* ---------- Speichern & Rückgängig ---------- */
  let saveTimer = 0;
  function save() {
    clearTimeout(saveTimer); setSaved('busy');
    saveTimer = setTimeout(() => {
      fetch('/api/state', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(S) })
        .then(r => { if (!r.ok) return r.json().then(j => { throw new Error(j.error); }); setSaved('ok'); })
        .catch(e => { setSaved('err'); toast('Nicht gespeichert: ' + e.message); });
    }, 200);
  }
  function setSaved(st) {
    const el = $('#saved'); if (!el) return;
    el.dataset.st = st; el.textContent = { busy: 'Speichert …', ok: 'Gespeichert', err: 'Nicht gespeichert' }[st];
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
    [...extra].forEach(id => { if (!widget(id)) extra.delete(id); });
    if (sel && !widget(sel)) { sel = null; extra.clear(); }
    OW.setAssets(S.assets);
    save(); renderAll(); updateUndo();
  }
  function updateUndo() { $('#undo').disabled = !undoStack.length; $('#redo').disabled = !redoStack.length; }

  const scene = () => S.scenes.find(s => s.id === S.active) || S.scenes[0];
  const widget = id => scene().widgets.find(w => w.id === id);
  const live = () => S.scenes.find(s => s.id === S.live) || S.scenes[0];
  const isSel = id => id === sel || extra.has(id);
  const selWidgets = () => (sel ? [sel, ...extra] : []).map(widget).filter(Boolean);
  const movable = () => selWidgets().filter(w => !w.locked);
  function setSel(id, toggle) {
    if (toggle && sel && id) {
      if (id === sel) { const rest = [...extra]; sel = rest.pop() || null; if (sel) extra.delete(sel); }
      else if (extra.has(id)) extra.delete(id);
      else { extra.add(sel); sel = id; }
    } else {
      if (sel === id && !extra.size) return;
      sel = id; extra.clear();
    }
    renderStage(); renderLayers(); renderProps();
  }
  function selectMany(ids) {
    ids = ids.filter(id => widget(id));
    sel = ids.pop() || null; extra.clear(); ids.forEach(id => extra.add(id));
    renderStage(); renderLayers(); renderProps();
  }
  const clearSel = () => setSel(null);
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
    if (w.name) return `${esc(w.name)} <small>${T[w.type].label}</small>`;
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
  const stage = $('#stage'), wrap = $('#stageWrap'), viewport = $('#viewport'), spacer = $('#spacer');
  const GRID = 40;
  let scale = .5;
  function fit() {
    const pad = 36, vw = viewport.clientWidth, vh = viewport.clientHeight;
    const fitScale = Math.max(.05, Math.min((vw - pad * 2) / 1920, (vh - pad * 2) / 1080));
    scale = zoom || fitScale;
    const w = 1920 * scale, h = 1080 * scale;
    const left = Math.max(pad, (vw - w) / 2), top = Math.max(pad, (vh - h) / 2);
    Object.assign(wrap.style, { width: w + 'px', height: h + 'px', left: left + 'px', top: top + 'px' });
    spacer.style.width = Math.floor(2 * left + w) + 'px'; spacer.style.height = Math.floor(2 * top + h) + 'px';
    stage.style.transform = `scale(${scale})`;
    wrap.style.setProperty('--g', GRID * scale + 'px');
    $('#zoomLbl').textContent = Math.round(scale * 100) + ' %';
    $('#zoomLbl').title = zoom ? 'Klicken: Ansicht einpassen (Strg+0)' : 'Klicken: Originalgröße 100 % (Strg+1)';
    if (S) renderStage();
  }
  new ResizeObserver(fit).observe(viewport);

  const ctx = () => ({ mode: 'editor', alert: previewAlert, timer: S.timer, now: Date.now() });
  function widgetHTML(w) {
    const handles = sel === w.id && !extra.size && !w.locked ? ['nw', 'ne', 'sw', 'se'].map(h => `<div class="h ${h}" data-h="${h}" style="transform:scale(${1 / scale})"></div>`).join('') : '';
    return OW.render(w, ctx()) + handles;
  }
  function renderStage() {
    stage.classList.toggle('game', S.showGame !== false);
    stage.innerHTML = '';
    scene().widgets.forEach((w, i) => {
      if (w.hidden) return;
      const el = document.createElement('div');
      el.className = 'w' + (isSel(w.id) ? ' sel' : '') + (w.locked ? ' locked' : '');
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

  /* ---------- Ziehen, Größe ändern, Auswahlrahmen ---------- */
  let drag = null;
  function bbox(ws) {
    if (!ws.length) return null;
    const x = Math.min(...ws.map(w => w.x)), y = Math.min(...ws.map(w => w.y));
    return { x, y, w: Math.max(...ws.map(w => w.x + w.w)) - x, h: Math.max(...ws.map(w => w.y + w.h)) - y };
  }
  function snapLines(axis) {
    const own = axis === 'x' ? [0, 960, 1920] : [0, 540, 1080];
    if (prefs.safe) own.push(...(axis === 'x' ? [96, 1824] : [54, 1026]));
    scene().widgets.forEach(o => {
      if (isSel(o.id) || o.hidden) return;
      if (axis === 'x') own.push(o.x, o.x + o.w / 2, o.x + o.w); else own.push(o.y, o.y + o.h / 2, o.y + o.h);
    });
    return own;
  }
  function snapAxis(pos, size, lines, dist) {
    let best = null;
    [0, size / 2, size].forEach(off => lines.forEach(L => {
      const d = L - (pos + off);
      if (Math.abs(d) <= dist && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, line: L };
    }));
    return best;
  }
  const snapPoint = (v, lines, dist) => snapAxis(v, 0, lines, dist);
  const toGrid = v => Math.round(v / GRID) * GRID;
  function showGuide(id, pos, axis) {
    const g = $(id);
    if (pos == null) { g.style.display = 'none'; return; }
    g.style.display = 'block';
    if (axis === 'x') g.style.left = pos * scale + 'px'; else g.style.top = pos * scale + 'px';
  }
  function readout(e, txt) {
    const r = $('#readout');
    if (!txt) { r.hidden = true; return; }
    r.hidden = false; r.textContent = txt;
    r.style.left = e.clientX + 16 + 'px'; r.style.top = e.clientY + 18 + 'px';
  }
  function stagePoint(e) {
    const r = wrap.getBoundingClientRect();
    return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
  }
  stage.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    hideMenu();
    const el = e.target.closest('.w'), add = e.shiftKey || e.ctrlKey || e.metaKey;
    stage.setPointerCapture(e.pointerId); e.preventDefault();
    if (!el) {
      const p = stagePoint(e);
      drag = { marquee: true, add, x0: p.x, y0: p.y, base: add ? selWidgets().map(w => w.id) : [], moved: false };
      return;
    }
    const id = el.dataset.id, handle = e.target.dataset.h;
    let fresh = false;
    if (add) { setSel(id, true); if (!isSel(id)) { drag = null; return; } }
    else if (!isSel(id)) { setSel(id); fresh = true; }
    const ws = movable(), w = widget(id);
    drag = { id, handle, add, fresh, sx: e.clientX, sy: e.clientY, x: w.x, y: w.y, w: w.w, h: w.h,
      start: ws.map(o => ({ o, x: o.x, y: o.y })), box: bbox(ws), before: JSON.stringify(S), moved: false };
  });
  stage.addEventListener('pointermove', e => {
    if (!drag) {
      stage.querySelectorAll('.w.hov').forEach(x => x.classList.remove('hov'));
      const el = e.target.closest('.w'); if (el) el.classList.add('hov');
      return;
    }
    if (drag.marquee) {
      const p = stagePoint(e);
      const r = { x: Math.min(p.x, drag.x0), y: Math.min(p.y, drag.y0), w: Math.abs(p.x - drag.x0), h: Math.abs(p.y - drag.y0) };
      if (!drag.moved && Math.max(r.w, r.h) * scale < 4) return;
      drag.moved = true;
      Object.assign($('#marquee').style, { display: 'block', left: r.x * scale + 'px', top: r.y * scale + 'px', width: r.w * scale + 'px', height: r.h * scale + 'px' });
      drag.hit = scene().widgets.filter(w => !w.hidden && !w.locked && w.x < r.x + r.w && w.x + w.w > r.x && w.y < r.y + r.h && w.y + w.h > r.y).map(w => w.id);
      stage.querySelectorAll('.w').forEach(x => x.classList.toggle('hov', drag.hit.includes(x.dataset.id)));
      return;
    }
    const dx = (e.clientX - drag.sx) / scale, dy = (e.clientY - drag.sy) / scale;
    if (!drag.moved && Math.hypot(dx, dy) * scale < 3) return;
    if (!drag.start.length) return; // alles gesperrt
    drag.moved = true;
    const useSnap = prefs.snap && !e.altKey, dist = Math.max(3, 8 / scale);
    let gx = null, gy = null;
    if (!drag.handle) {
      const b = drag.box;
      let x = Math.round(b.x + dx), y = Math.round(b.y + dy);
      if (useSnap) {
        const sx = snapAxis(x, b.w, snapLines('x'), dist); if (sx) { x += Math.round(sx.d); gx = sx.line; } else if (prefs.grid) x = toGrid(x);
        const sy = snapAxis(y, b.h, snapLines('y'), dist); if (sy) { y += Math.round(sy.d); gy = sy.line; } else if (prefs.grid) y = toGrid(y);
      }
      const ox = x - b.x, oy = y - b.y;
      drag.start.forEach(s => {
        s.o.x = s.x + ox; s.o.y = s.y + oy;
        const el = stage.querySelector(`.w[data-id="${s.o.id}"]`);
        if (el) { el.style.left = s.o.x + 'px'; el.style.top = s.o.y + 'px'; }
      });
      readout(e, `X ${x}   Y ${y}`);
      if (drag.start.length === 1) updateXYWH(drag.start[0].o);
    } else {
      const w = widget(drag.id); if (!w || w.locked) return;
      const hd = drag.handle;
      let L = drag.x, Tp = drag.y, R = drag.x + drag.w, B = drag.y + drag.h;
      if (hd.includes('e')) R += dx; if (hd.includes('w')) L += dx;
      if (hd.includes('s')) B += dy; if (hd.includes('n')) Tp += dy;
      let ww = R - L, hh = B - Tp;
      if (e.shiftKey) {
        const k = Math.max(ww / drag.w, hh / drag.h); ww = drag.w * k; hh = drag.h * k;
      } else if (useSnap) {
        const lx = snapLines('x'), ly = snapLines('y');
        const edge = (v, lines, set) => { const s = snapPoint(v, lines, dist); if (s) { set(s.line); return s.line; } if (prefs.grid) set(toGrid(v)); return null; };
        if (hd.includes('e')) gx = edge(R, lx, v => R = v); if (hd.includes('w')) gx = edge(L, lx, v => L = v);
        if (hd.includes('s')) gy = edge(B, ly, v => B = v); if (hd.includes('n')) gy = edge(Tp, ly, v => Tp = v);
        ww = R - L; hh = B - Tp;
      }
      ww = Math.max(30, Math.round(ww)); hh = Math.max(20, Math.round(hh));
      const x = hd.includes('w') ? drag.x + drag.w - ww : drag.x, y = hd.includes('n') ? drag.y + drag.h - hh : drag.y;
      Object.assign(w, { x, y, w: ww, h: hh });
      renderSoon(w); updateXYWH(w);
      readout(e, `${ww} × ${hh}`);
    }
    showGuide('#gv', gx, 'x'); showGuide('#gh', gy, 'y');
  });
  function endDrag() {
    if (!drag) return;
    const d = drag; drag = null;
    showGuide('#gv', null); showGuide('#gh', null); readout(null, ''); $('#marquee').style.display = 'none';
    if (d.marquee) {
      if (d.moved) selectMany([...new Set([...d.base, ...(d.hit || [])])]);
      else if (!d.add && sel) clearSel();
      return;
    }
    if (d.moved) { undoStack.push(d.before); redoStack.length = 0; updateUndo(); save(); if (extra.size) renderProps(); }
    else if (!d.add && !d.fresh && extra.size) setSel(d.id); // Klick in eine Mehrfachauswahl wählt nur diesen
  }
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);
  stage.addEventListener('pointerleave', () => { if (!drag) stage.querySelectorAll('.w.hov').forEach(x => x.classList.remove('hov')); });
  stage.addEventListener('contextmenu', e => {
    e.preventDefault();
    const el = e.target.closest('.w');
    if (el && !isSel(el.dataset.id)) setSel(el.dataset.id);
    showMenu(el ? widgetMenu() : stageMenu(), e.clientX, e.clientY);
  });

  /* ---------- Zoom & Verschieben der Ansicht ---------- */
  function setZoom(z, cx, cy) {
    const vr = viewport.getBoundingClientRect();
    if (cx == null) { cx = vr.left + vr.width / 2; cy = vr.top + vr.height / 2; }
    const wr = wrap.getBoundingClientRect(), px = (cx - wr.left) / scale, py = (cy - wr.top) / scale;
    zoom = z ? Math.min(4, Math.max(.1, z)) : 0;
    fit();
    if (!zoom) { viewport.scrollLeft = viewport.scrollTop = 0; return; }
    const nr = wrap.getBoundingClientRect();
    viewport.scrollLeft += nr.left + px * scale - cx; viewport.scrollTop += nr.top + py * scale - cy;
  }
  viewport.addEventListener('wheel', e => {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    setZoom(scale * (e.deltaY < 0 ? 1.12 : 1 / 1.12), e.clientX, e.clientY);
  }, { passive: false });
  let pan = null, spaceDown = false;
  viewport.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });
  viewport.addEventListener('pointerdown', e => {
    if (e.button !== 1 && !(e.button === 0 && spaceDown)) return;
    e.preventDefault(); e.stopPropagation();
    pan = { x: e.clientX, y: e.clientY, sl: viewport.scrollLeft, st: viewport.scrollTop };
    viewport.setPointerCapture(e.pointerId); viewport.classList.add('panning');
  }, true);
  viewport.addEventListener('pointermove', e => {
    if (!pan) return;
    viewport.scrollLeft = pan.sl - (e.clientX - pan.x); viewport.scrollTop = pan.st - (e.clientY - pan.y);
  });
  const endPan = () => { pan = null; viewport.classList.remove('panning'); };
  viewport.addEventListener('pointerup', endPan);
  viewport.addEventListener('pointercancel', endPan);
  $('#zoomIn').onclick = () => setZoom(scale * 1.25);
  $('#zoomOut').onclick = () => setZoom(scale / 1.25);
  $('#zoomLbl').onclick = () => setZoom(zoom ? 0 : 1);

  /* ---------- Hilfen auf der Bühne: Raster, sicherer Bereich, Einrasten ---------- */
  function applyPrefs() {
    wrap.classList.toggle('show-grid', !!prefs.grid);
    wrap.classList.toggle('show-safe', !!prefs.safe);
    $('#optGrid').checked = !!prefs.grid; $('#optSnap').checked = !!prefs.snap; $('#optSafe').checked = !!prefs.safe;
  }
  function togglePref(k) {
    prefs[k] = !prefs[k]; savePrefs(); applyPrefs();
    toast({ grid: 'Raster', snap: 'Einrasten', safe: 'Sicherer Bereich' }[k] + (prefs[k] ? ' an' : ' aus'));
  }
  [['optGrid', 'grid'], ['optSnap', 'snap'], ['optSafe', 'safe']].forEach(([id, k]) => { $('#' + id).onchange = e => { prefs[k] = e.target.checked; savePrefs(); applyPrefs(); }; });
  applyPrefs();

  /* ---------- Szenen-Leiste ---------- */
  function renderScenes() {
    const nav = $('#scenes'); nav.innerHTML = '';
    S.scenes.forEach(s => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'scene-tab' + (s.id === S.active ? ' on' : '');
      b.innerHTML = `${s.id === S.live ? '<span class="dot" title="Ist gerade auf Sendung"></span>' : ''}<span>${esc(s.name)}</span>`;
      b.title = 'Doppelklick: umbenennen · Rechtsklick: mehr';
      b.onclick = () => openScene(s);
      b.ondblclick = () => rename(b, s);
      b.oncontextmenu = e => sceneMenu(e, s, b);
      nav.appendChild(b);
    });
    const add = document.createElement('button');
    add.type = 'button'; add.className = 'icon'; add.textContent = '+'; add.title = 'Neue Szene'; add.setAttribute('aria-label', 'Neue Szene');
    add.onclick = newScene;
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
    scene().widgets.push(w); sel = w.id; extra.clear();
    save(); renderStage(); renderLayers(); renderProps();
    return w;
  }
  const EYE_ON = '<svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const EYE_OFF = '<svg viewBox="0 0 24 24"><path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6C3.7 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
  const LOCK_ON = '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
  const LOCK_OFF = '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/></svg>';
  let dragLayer = null;
  function renderLayers() {
    const ul = $('#layers'); ul.innerHTML = '';
    const ws = scene().widgets;
    if (!ws.length) { ul.innerHTML = '<li class="empty">Noch leer. Klick oben auf einen Baustein oder nimm ein Design.</li>'; return; }
    [...ws].reverse().forEach(w => {
      const li = document.createElement('li');
      li.className = 'layer' + (isSel(w.id) ? ' on' : '') + (w.hidden ? ' off' : '') + (w.locked ? ' locked' : '');
      li.draggable = true; li.dataset.id = w.id;
      li.innerHTML = `<span class="lname" title="Doppelklick zum Umbenennen · ziehen zum Sortieren">${layerName(w)}</span>
        <button type="button" data-a="lock" class="${w.locked ? 'act' : ''}" title="${w.locked ? 'Entsperren' : 'Sperren'} (L)" aria-label="${w.locked ? 'Entsperren' : 'Sperren'}">${w.locked ? LOCK_ON : LOCK_OFF}</button>
        <button type="button" data-a="eye" class="${w.hidden ? 'act' : ''}" title="${w.hidden ? 'Einblenden' : 'Ausblenden'} (H)" aria-label="${w.hidden ? 'Einblenden' : 'Ausblenden'}">${w.hidden ? EYE_OFF : EYE_ON}</button>`;
      li.onclick = e => {
        const b = e.target.closest('button');
        if (!b) { setSel(w.id, e.shiftKey || e.ctrlKey || e.metaKey); return; }
        snapshot();
        if (b.dataset.a === 'eye') w.hidden = !w.hidden;
        if (b.dataset.a === 'lock') w.locked = !w.locked;
        commit();
      };
      li.ondblclick = e => { if (!e.target.closest('button')) renameLayer(w); };
      li.oncontextmenu = e => { e.preventDefault(); if (!isSel(w.id)) setSel(w.id); showMenu(widgetMenu(), e.clientX, e.clientY); };
      li.ondragstart = e => { dragLayer = w.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'nexlay-layer'); li.classList.add('dragging'); };
      li.ondragend = () => { dragLayer = null; ul.querySelectorAll('.layer').forEach(x => x.classList.remove('dragging', 'drop-above', 'drop-below')); };
      const above = e => { const r = li.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; };
      li.ondragover = e => {
        if (!dragLayer || dragLayer === w.id) return;
        e.preventDefault(); e.dataTransfer.dropEffect = 'move';
        const a = above(e); li.classList.toggle('drop-above', a); li.classList.toggle('drop-below', !a);
      };
      li.ondragleave = () => li.classList.remove('drop-above', 'drop-below');
      li.ondrop = e => {
        e.preventDefault();
        if (!dragLayer || dragLayer === w.id) return;
        const a = above(e), list = scene().widgets, moving = widget(dragLayer);
        dragLayer = null; if (!moving) return;
        snapshot();
        list.splice(list.indexOf(moving), 1);
        const ti = list.indexOf(w);
        list.splice(a ? ti + 1 : ti, 0, moving); // Liste ist hinten→vorne, die Ansicht umgekehrt
        commit();
      };
      ul.appendChild(li);
    });
  }
  function renameLayer(w) {
    if (!w) return;
    document.querySelector('.tab[data-tab="blocks"]').click();
    const li = document.querySelector(`#layers .layer[data-id="${w.id}"]`); if (!li) return;
    const inp = document.createElement('input');
    inp.type = 'text'; inp.value = w.name || ''; inp.placeholder = T[w.type].label; inp.maxLength = 40; inp.className = 'lrename';
    li.querySelector('.lname').replaceWith(inp); li.draggable = false; inp.focus(); inp.select();
    const done = ok => {
      inp.onblur = null;
      const v = inp.value.trim();
      if (ok && v !== (w.name || '')) { snapshot(); if (v) w.name = v; else delete w.name; save(); renderProps(); }
      renderLayers();
    };
    inp.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); };
    inp.onblur = () => done(true);
    inp.onclick = e => e.stopPropagation();
    inp.ondblclick = e => e.stopPropagation();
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

  const AICON = {
    l: '<path d="M4 3v18"/><rect x="8" y="6" width="12" height="4" rx="1"/><rect x="8" y="14" width="7" height="4" rx="1"/>',
    hc: '<path d="M12 3v18"/><rect x="5" y="6" width="14" height="4" rx="1"/><rect x="8" y="14" width="8" height="4" rx="1"/>',
    r: '<path d="M20 3v18"/><rect x="4" y="6" width="12" height="4" rx="1"/><rect x="9" y="14" width="7" height="4" rx="1"/>',
    t: '<path d="M3 4h18"/><rect x="6" y="8" width="4" height="12" rx="1"/><rect x="14" y="8" width="4" height="7" rx="1"/>',
    vc: '<path d="M3 12h18"/><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="8" width="4" height="8" rx="1"/>',
    b: '<path d="M3 20h18"/><rect x="6" y="4" width="4" height="12" rx="1"/><rect x="14" y="9" width="4" height="7" rx="1"/>',
    dx: '<path d="M3 4v16M21 4v16"/><rect x="9" y="7" width="6" height="10" rx="1"/>',
    dy: '<path d="M4 3h16M4 21h16"/><rect x="7" y="9" width="10" height="6" rx="1"/>',
    size: '<rect x="3" y="6" width="8" height="12" rx="1"/><rect x="13" y="6" width="8" height="12" rx="1"/>',
    fill: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
    mid: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4"/><rect x="8" y="8" width="8" height="8" rx="1"/>'
  };
  function alignBar(multi) {
    const b = (k, title) => `<button type="button" class="ab" data-al="${k}" title="${title}" aria-label="${title}"><svg viewBox="0 0 24 24">${AICON[k]}</svg></button>`;
    const to = multi ? 'an der Auswahl' : 'an der Bühne';
    return `<div class="alignbar">${b('l', 'Links ' + to)}${b('hc', 'Waagerecht mittig ' + to)}${b('r', 'Rechts ' + to)}<i></i>${b('t', 'Oben ' + to)}${b('vc', 'Senkrecht mittig ' + to)}${b('b', 'Unten ' + to)}<i></i>${multi
      ? b('dx', 'Waagerecht gleichmäßig verteilen') + b('dy', 'Senkrecht gleichmäßig verteilen') + b('size', 'Alle so groß wie der zuletzt angeklickte')
      : b('mid', 'In die Mitte der Bühne') + b('fill', 'Ganze Bühne füllen')}</div>`;
  }
  function wireCommon(box) {
    box.querySelectorAll('[data-al]').forEach(b => b.onclick = () => {
      const k = b.dataset.al;
      if (k === 'dx' || k === 'dy') distribute(k === 'dx' ? 'x' : 'y');
      else if (k === 'size') sameSize(); else if (k === 'fill') fillStage(); else if (k === 'mid') align(['hc', 'vc'], true);
      else align([k]);
    });
    box.querySelectorAll('details.grp').forEach(d => d.addEventListener('toggle', () => {
      prefs.closed = prefs.closed || {};
      if (d.open) delete prefs.closed[d.dataset.g]; else prefs.closed[d.dataset.g] = 1;
      savePrefs();
    }));
    const on = (id, fn) => { const el = box.querySelector('#' + id); if (el) el.onclick = fn; };
    on('dup', duplicate); on('del', removeSel); on('unlock', toggleLock);
    on('copyStyle', copyStyle); on('pasteStyle', pasteStyle); on('resetStyle', resetStyle);
    on('mLock', toggleLock); on('mHide', toggleHide);
  }
  function groupFields(fields, w) {
    let html = '', open = false;
    const closed = prefs.closed || {};
    fields.forEach(f => {
      if (f[2] !== 'heading') { html += field(f, w); return; }
      if (open) html += '</div></details>';
      const key = w.type + ':' + f[1];
      html += `<details class="grp" data-g="${esc(key)}"${closed[key] ? '' : ' open'}><summary>${esc(f[1])}</summary><div class="grpin">`;
      open = true;
    });
    if (open) html += '</div></details>';
    return html;
  }
  function renderMultiProps(box, ws) {
    const labels = [...new Set(ws.map(w => T[w.type].label))];
    const others = S.scenes.filter(s => s !== scene()), p = ws[0].p;
    const locked = ws.every(w => w.locked), hidden = ws.every(w => w.hidden);
    const rng = (k, label, a, b) => `<div class="field"><span><label for="m-${k}">${label}</label><output id="m-${k}-o">${p[k]}</output></span><input type="range" id="m-${k}" data-mk="${k}" min="${a}" max="${b}" value="${p[k]}"></div>`;
    box.innerHTML = `<div class="ptitle"><h2>${ws.length} Bausteine</h2><div class="row2" style="flex:none">
        <button type="button" id="dup" title="Duplizieren (Strg+D)">Kopie</button><button type="button" id="del" class="danger" title="Löschen (Entf)">Löschen</button></div></div>
      <p class="note">${esc(labels.join(', '))}</p>
      ${alignBar(true)}
      <div class="row2" style="margin-top:10px"><button type="button" id="mLock">${locked ? 'Entsperren' : 'Sperren'}</button><button type="button" id="mHide">${hidden ? 'Einblenden' : 'Ausblenden'}</button></div>
      <div class="row2" style="margin-top:8px"><button type="button" id="pasteStyle"${styleClip ? '' : ' disabled'} title="Strg+Shift+V">Format einfügen</button><button type="button" id="resetStyle">Format zurücksetzen</button></div>
      ${others.length ? `<div class="field"><label for="mScene"><span>Kopieren in Szene</span></label><select id="mScene"><option value="">Szene wählen …</option>${others.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}${others.length > 1 ? '<option value="*">Alle anderen Szenen</option>' : ''}</select></div>` : ''}
      <details class="grp" open><summary>Für alle gleichzeitig</summary><div class="grpin">
        ${rng('_op', 'Deckkraft', 0, 100)}${rng('_rot', 'Drehung', -180, 180)}${rng('_shadow', 'Schatten', 0, 60)}
      </div></details>
      <p class="note" style="margin-top:14px">Shift+Klick nimmt Bausteine dazu oder raus. Auf leerer Fläche ziehen wählt mehrere aus.</p>`;
    wireCommon(box);
    const ms = box.querySelector('#mScene');
    if (ms) ms.onchange = () => { const v = ms.value; if (!v) return; copyToScenes(v === '*' ? others : others.filter(s => s.id === v)); ms.value = ''; };
    let snapped = false;
    box.querySelectorAll('[data-mk]').forEach(inp => {
      inp.addEventListener('input', () => {
        if (!snapped) { snapshot(); snapped = true; }
        const k = inp.dataset.mk, v = +inp.value;
        box.querySelector(`#m-${k}-o`).textContent = v;
        ws.forEach(w => { w.p[k] = v; renderSoon(w); }); save();
      });
      inp.addEventListener('change', () => { snapped = false; });
    });
  }

  let propsKey = '';
  function renderProps() {
    const box = $('#props');
    const ws = selWidgets();
    const key = S.active + ':' + ws.map(w => w.id).join(',');
    if (key !== propsKey) { propsKey = key; box.scrollTop = 0; }
    if (ws.length > 1) return renderMultiProps(box, ws);
    const w = ws[0];
    if (!w) return renderSceneProps(box);
    const t = T[w.type];
    box.innerHTML = `<div class="ptitle"><h2>${w.name ? esc(w.name) : t.label}</h2><div class="row2" style="flex:none">
        <button type="button" id="dup" title="Duplizieren (Strg+D)">Kopie</button><button type="button" id="del" class="danger" title="Löschen (Entf)">Löschen</button></div></div>
      ${w.locked ? `<div class="lockbar">${LOCK_ON}<span>Gesperrt, auf der Bühne nicht verschiebbar</span><button type="button" id="unlock">Entsperren</button></div>` : ''}
      <div class="field"><label for="wname"><span>Name in der Ebenen-Liste</span></label><input type="text" id="wname" maxlength="40" placeholder="${t.label}" value="${esc(w.name || '')}"></div>
      ${alignBar(false)}
      <div class="xywh">${['x', 'y', 'w', 'h'].map(k => `<label>${{ x: 'X', y: 'Y', w: 'Breite', h: 'Höhe' }[k]}<input type="number" id="pos-${k}" value="${w[k]}"></label>`).join('')}</div>
      ${w.type === 'timer' ? `<div class="card"><h4>Countdown</h4><p class="note">Läuft gleichzeitig im Editor und in OBS.</p>
        <div class="row2"><button type="button" id="tStart" class="primary">${S.timer && S.timer.endsAt > Date.now() ? 'Neu starten' : 'Starten'}</button><button type="button" id="tStop">Zurücksetzen</button></div></div>` : ''}
      ${w.type === 'alert' ? `<p class="note" style="margin-top:12px">Teste den Alert oben mit „Test-Alert“. Eigene GIFs und Sounds lädst du unter „Dateien“ hoch.</p>` : ''}
      ${w.type === 'chat' ? `<p class="note" style="margin-top:12px">${S.twitch && S.twitch.channel ? `Zeigt in OBS den Chat von <b>${esc(S.twitch.channel)}</b>.` : 'Trag deinen Twitch-Kanal ein (Klick auf eine leere Stelle der Bühne), damit dein echter Chat erscheint.'} Im Editor siehst du Beispiel-Nachrichten.</p>` : ''}
      ${w.type === 'socials' ? `<p class="note" style="margin-top:12px">Plattformen mit Symbol: tiktok, instagram, youtube, twitch, kick, discord, x, snapchat. Alles andere bekommt ein Globus-Symbol.</p>` : ''}
      ${groupFields(t.fields, w)}
      <div class="row2 pfoot"><button type="button" id="copyStyle" title="Strg+Shift+C">Format kopieren</button><button type="button" id="pasteStyle"${styleClip ? '' : ' disabled'} title="Strg+Shift+V">Format einfügen</button></div>
      <button type="button" id="resetStyle" class="wide">Format auf Standard zurücksetzen</button>`;
    wireCommon(box);
    const wn = $('#wname'); let nSnap = false;
    wn.addEventListener('input', () => {
      if (!nSnap) { snapshot(); nSnap = true; }
      const v = wn.value.trim(); if (v) w.name = v; else delete w.name;
      save(); renderLayers(); box.querySelector('.ptitle h2').textContent = v || t.label;
    });
    wn.addEventListener('change', () => { nSnap = false; });

    ['x', 'y', 'w', 'h'].forEach(k => {
      const i = $('#pos-' + k);
      i.addEventListener('focus', () => snapshot());
      i.addEventListener('input', () => { const n = Math.round(+i.value); if (!Number.isFinite(n)) return; w[k] = (k === 'w' || k === 'h') ? Math.max(20, n) : n; renderSoon(w); save(); });
    });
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
      <button type="button" id="dupScene" class="wide" style="margin-top:8px">Szene duplizieren</button>
      <div class="card"><h4>In OBS einbinden</h4>
        <ol class="steps"><li>In OBS bei Quellen auf + und dann „Browser“.</li><li>Den Link unten einfügen, Breite 1920, Höhe 1080.</li><li>Nexlay dabei offen lassen.</li></ol>
        <div class="url"><code>${obsUrl()}</code><button type="button" data-copy="${obsUrl()}">Kopieren</button></div>
        <p class="note" style="margin:8px 0 0">Dieser Link zeigt immer die Szene, die auf Sendung ist. Nur diese Szene:</p>
        <div class="url"><code>${obsUrl(sc.id)}</code><button type="button" data-copy="${obsUrl(sc.id)}">Kopieren</button></div>
      </div>
      <div class="card"><h4>Twitch-Chat</h4><p class="note">Dein Kanalname, damit Chat, Abos, Raids und Bits im Overlay erscheinen. Kein Login nötig.</p>
        <input type="text" id="channel" placeholder="z. B. deinname" value="${esc(S.twitch && S.twitch.channel || '')}" maxlength="25" aria-label="Twitch-Kanal"></div>
      <div class="card tips"><h4>Schneller bearbeiten</h4><ul>
        <li><kbd>Strg</kbd> <kbd>K</kbd> findet jede Funktion</li><li>Rechtsklick auf Bausteine, Ebenen und Szenen zeigt mehr</li>
        <li>Auf leerer Fläche ziehen wählt mehrere aus</li><li><kbd>Strg</kbd> + Mausrad zoomt, Leertaste + Ziehen verschiebt</li>
        <li><kbd>?</kbd> zeigt alle Tastenkürzel</li></ul></div>`;
    const nm = $('#sceneName'); let snapped = false;
    nm.addEventListener('input', () => { if (!nm.value.trim()) return; if (!snapped) { snapshot(); snapped = true; } sc.name = nm.value.trim(); save(); renderScenes(); });
    nm.addEventListener('change', () => { snapped = false; });
    $('#goLive').onclick = () => goLive(sc);
    $('#dupScene').onclick = () => dupScene(sc);
    $('#delScene').onclick = () => delScene(sc);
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
  function commit() { save(); renderStage(); renderLayers(); renderProps(); }
  function cloneW(w) { const c = JSON.parse(JSON.stringify(w)); c.id = OW.uid(); return c; }
  function duplicate() {
    const ws = selWidgets(); if (!ws.length) return;
    snapshot();
    const list = scene().widgets, made = [];
    ws.forEach(w => { const c = cloneW(w); c.x += 30; c.y += 30; c.locked = false; list.splice(list.indexOf(w) + 1, 0, c); made.push(c.id); });
    save(); selectMany(made);
  }
  function removeSel() {
    const ws = selWidgets(), del = ws.filter(w => !w.locked);
    if (!del.length) { if (ws.length) toast('Gesperrt. Erst entsperren (L), dann löschen.'); return; }
    snapshot();
    scene().widgets = scene().widgets.filter(x => !del.includes(x));
    sel = null; extra.clear(); commit();
    if (del.length < ws.length) toast('Gesperrte Bausteine wurden nicht gelöscht');
  }
  function copySel(quiet) {
    const ws = selWidgets(); if (!ws.length) return;
    clip = ws.map(w => JSON.parse(JSON.stringify(w)));
    if (!quiet) toast(ws.length === 1 ? 'Kopiert. Mit Strg+V einfügen, auch in einer anderen Szene.' : `${ws.length} Bausteine kopiert`);
  }
  function cutSel() { copySel(true); removeSel(); if (clip) toast('Ausgeschnitten. Mit Strg+V wieder einfügen.'); }
  function paste() {
    if (!clip || !clip.length) return toast('Nichts zum Einfügen. Erst etwas kopieren (Strg+C).');
    snapshot();
    const list = scene().widgets;
    let k = 0; // versetzen, solange genau an der Stelle schon etwas liegt
    while (k < 20 && clip.some(c => list.some(w => w.type === c.type && w.x === c.x + k * 30 && w.y === c.y + k * 30))) k++;
    const made = clip.map(c => { const n = cloneW(c); n.x += k * 30; n.y += k * 30; list.push(n); return n.id; });
    save(); selectMany(made);
  }
  function selectAll() { selectMany(scene().widgets.filter(w => !w.hidden && !w.locked).map(w => w.id)); }
  function copyToScenes(targets) {
    const ws = selWidgets(); if (!ws.length || !targets.length) return;
    snapshot();
    targets.forEach(s => ws.forEach(w => s.widgets.push(cloneW(w))));
    save();
    toast(targets.length === 1 ? `In „${targets[0].name}“ kopiert` : `In ${targets.length} Szenen kopiert`);
  }
  function order(dir) {
    if (!sel) return;
    snapshot();
    let list = scene().widgets;
    if (dir === 'top') list = list.filter(w => !isSel(w.id)).concat(list.filter(w => isSel(w.id)));
    if (dir === 'bottom') list = list.filter(w => isSel(w.id)).concat(list.filter(w => !isSel(w.id)));
    if (dir === 'up') for (let i = list.length - 2; i >= 0; i--) if (isSel(list[i].id) && !isSel(list[i + 1].id)) [list[i], list[i + 1]] = [list[i + 1], list[i]];
    if (dir === 'down') for (let i = 1; i < list.length; i++) if (isSel(list[i].id) && !isSel(list[i - 1].id)) [list[i], list[i - 1]] = [list[i - 1], list[i]];
    scene().widgets = list; commit();
  }
  function toggleLock() {
    const ws = selWidgets(); if (!ws.length) return;
    const v = !ws.every(w => w.locked);
    snapshot(); ws.forEach(w => { w.locked = v; }); commit();
    toast(v ? 'Gesperrt: lässt sich nicht mehr aus Versehen verschieben' : 'Entsperrt');
  }
  function toggleHide() {
    const ws = selWidgets(); if (!ws.length) return;
    const v = !ws.every(w => w.hidden);
    snapshot(); ws.forEach(w => { w.hidden = v; }); commit();
  }
  function align(dirs, toStage) {
    const ws = movable(); if (!ws.length) return;
    const t = !toStage && ws.length > 1 ? bbox(ws) : { x: 0, y: 0, w: 1920, h: 1080 };
    snapshot();
    ws.forEach(w => dirs.forEach(d => {
      if (d === 'l') w.x = t.x; if (d === 'r') w.x = t.x + t.w - w.w; if (d === 'hc') w.x = Math.round(t.x + (t.w - w.w) / 2);
      if (d === 't') w.y = t.y; if (d === 'b') w.y = t.y + t.h - w.h; if (d === 'vc') w.y = Math.round(t.y + (t.h - w.h) / 2);
    }));
    commit();
  }
  function distribute(axis) {
    const ws = movable(); if (ws.length < 3) return toast('Dafür mindestens 3 Bausteine auswählen');
    const P = axis === 'x' ? 'x' : 'y', D = axis === 'x' ? 'w' : 'h', b = bbox(ws);
    const sorted = [...ws].sort((a, c) => a[P] - c[P]);
    const gap = (b[D] - sorted.reduce((s, w) => s + w[D], 0)) / (sorted.length - 1);
    snapshot();
    let pos = b[P];
    sorted.forEach(w => { w[P] = Math.round(pos); pos += w[D] + gap; });
    commit();
  }
  function sameSize() {
    const p = widget(sel), ws = movable(); if (!p || ws.length < 2) return;
    snapshot(); ws.forEach(w => { w.w = p.w; w.h = p.h; }); commit();
  }
  function fillStage() {
    const ws = movable(); if (!ws.length) return;
    snapshot(); ws.forEach(w => Object.assign(w, { x: 0, y: 0, w: 1920, h: 1080 })); commit();
  }
  // Format = alles Aussehen (Farben, Regler, Auswahl, Schrift, Schalter), aber kein Inhalt
  const kindOf = (type, k) => (T[type].fields.find(f => f[0] === k) || [])[2];
  const styleKeys = type => T[type].fields.filter(f => ['color', 'range', 'select', 'font', 'toggle'].includes(f[2])).map(f => f[0]);
  function copyStyle() {
    const w = widget(sel); if (!w) return;
    styleClip = { type: w.type, p: {} };
    styleKeys(w.type).forEach(k => { styleClip.p[k] = w.p[k]; });
    toast('Format kopiert. Wähle andere Bausteine und drück Strg+Shift+V.'); renderProps();
  }
  function pasteStyle() {
    if (!styleClip) return toast('Erst ein Format kopieren (Strg+Shift+C)');
    const ws = selWidgets(); if (!ws.length) return;
    snapshot(); let n = 0;
    ws.forEach(w => {
      const keys = styleKeys(w.type);
      for (const k in styleClip.p) {
        if (!keys.includes(k)) continue;
        const kind = kindOf(w.type, k);
        if (w.type === styleClip.type || (['color', 'range', 'font'].includes(kind) && kind === kindOf(styleClip.type, k))) { w.p[k] = styleClip.p[k]; n++; }
      }
    });
    if (!n) { undoStack.pop(); updateUndo(); return toast('Das Format passt nicht zu diesem Baustein'); }
    commit(); toast('Format übertragen');
  }
  function resetStyle() {
    const ws = selWidgets(); if (!ws.length) return;
    snapshot(); ws.forEach(w => styleKeys(w.type).forEach(k => { w.p[k] = T[w.type].props[k]; })); commit();
    toast('Format zurückgesetzt. Strg+Z macht es rückgängig.');
  }

  /* ---------- Szenen-Aktionen ---------- */
  function goLive(s) { snapshot(); S.live = s.id; save(); renderScenes(); renderProps(); toast(`„${s.name}“ ist jetzt auf Sendung`); }
  function openScene(s) { if (S.active === s.id) return; S.active = s.id; sel = null; extra.clear(); save(); renderAll(); }
  function dupScene(s) {
    snapshot();
    const c = JSON.parse(JSON.stringify(s)); c.id = OW.uid(); c.name = (s.name + ' Kopie').slice(0, 40);
    c.widgets.forEach(w => { w.id = OW.uid(); });
    S.scenes.splice(S.scenes.indexOf(s) + 1, 0, c);
    S.active = c.id; sel = null; extra.clear(); save(); renderAll(); toast('Szene dupliziert');
  }
  function moveScene(s, d) {
    const i = S.scenes.indexOf(s), j = i + d; if (j < 0 || j >= S.scenes.length) return;
    snapshot(); [S.scenes[i], S.scenes[j]] = [S.scenes[j], S.scenes[i]]; save(); renderScenes();
  }
  async function delScene(s) {
    if (S.scenes.length < 2) return;
    if (!(await ask(`Szene „${s.name}“ mit allen Bausteinen löschen?`, 'Löschen'))) return;
    snapshot();
    S.scenes = S.scenes.filter(x => x !== s);
    if (S.live === s.id) S.live = S.scenes[0].id;
    if (S.active === s.id) { S.active = S.scenes[0].id; sel = null; extra.clear(); }
    save(); renderAll();
  }
  function newScene() {
    snapshot();
    const s = { id: OW.uid(), name: 'Szene ' + (S.scenes.length + 1), widgets: [] };
    S.scenes.push(s); S.active = s.id; sel = null; extra.clear(); save(); renderAll();
  }
  function sceneMenu(e, s, btn) {
    e.preventDefault();
    const i = S.scenes.indexOf(s);
    showMenu([
      { label: 'Öffnen', run: () => openScene(s), off: S.active === s.id },
      { label: 'Auf Sendung schalten', run: () => goLive(s), off: s.id === S.live },
      { label: 'Umbenennen', run: () => rename(btn, s) },
      { label: 'Duplizieren', run: () => dupScene(s) },
      '-',
      { label: 'Nach links', run: () => moveScene(s, -1), off: i === 0 },
      { label: 'Nach rechts', run: () => moveScene(s, 1), off: i === S.scenes.length - 1 },
      '-',
      { label: 'Löschen', run: () => delScene(s), danger: true, off: S.scenes.length < 2 }
    ], e.clientX, e.clientY);
  }

  /* ---------- Rechtsklick-Menü ---------- */
  function showMenu(items, x, y) {
    const m = $('#ctx'); m.innerHTML = '';
    items.filter(Boolean).forEach(it => {
      if (it === '-') { if (m.lastElementChild && m.lastElementChild.tagName !== 'HR') m.appendChild(document.createElement('hr')); return; }
      if (it.head) { m.insertAdjacentHTML('beforeend', `<div class="mhead">${esc(it.head)}</div>`); return; }
      const b = document.createElement('button');
      b.type = 'button'; b.disabled = !!it.off; b.setAttribute('role', 'menuitem');
      if (it.danger) b.className = 'danger';
      b.innerHTML = `<span>${esc(it.label)}</span>${it.key ? `<kbd>${esc(it.key)}</kbd>` : ''}`;
      b.onclick = () => { hideMenu(); it.run(); };
      m.appendChild(b);
    });
    if (m.lastElementChild && m.lastElementChild.tagName === 'HR') m.lastElementChild.remove();
    m.style.left = '0px'; m.style.top = '0px'; m.hidden = false;
    const r = m.getBoundingClientRect();
    m.style.left = Math.max(6, Math.min(x, innerWidth - r.width - 6)) + 'px';
    m.style.top = Math.max(6, Math.min(y, innerHeight - r.height - 6)) + 'px';
    const first = m.querySelector('button:not(:disabled)'); if (first) first.focus();
  }
  function hideMenu() { $('#ctx').hidden = true; }
  document.addEventListener('pointerdown', e => { if (!e.target.closest('#ctx')) hideMenu(); }, true);
  window.addEventListener('blur', hideMenu);
  window.addEventListener('resize', hideMenu);
  function widgetMenu() {
    const ws = selWidgets(), one = ws.length === 1 ? ws[0] : null, others = S.scenes.filter(s => s !== scene());
    const locked = ws.length && ws.every(w => w.locked), hidden = ws.length && ws.every(w => w.hidden);
    return [
      ws.length > 1 ? { head: `${ws.length} Bausteine` } : null,
      { label: 'Kopieren', key: 'Strg+C', run: () => copySel() },
      { label: 'Ausschneiden', key: 'Strg+X', run: cutSel },
      { label: 'Einfügen', key: 'Strg+V', run: paste, off: !clip },
      { label: 'Duplizieren', key: 'Strg+D', run: duplicate },
      '-',
      { label: 'Ganz nach vorne', key: 'Shift+Bild↑', run: () => order('top') },
      { label: 'Eins nach vorne', key: 'Bild↑', run: () => order('up') },
      { label: 'Eins nach hinten', key: 'Bild↓', run: () => order('down') },
      { label: 'Ganz nach hinten', key: 'Shift+Bild↓', run: () => order('bottom') },
      '-',
      { label: 'In die Mitte der Bühne', run: () => align(['hc', 'vc'], true) },
      { label: 'Ganze Bühne füllen', run: fillStage },
      '-',
      { label: 'Format kopieren', key: 'Strg+Shift+C', run: copyStyle, off: !one },
      { label: 'Format einfügen', key: 'Strg+Shift+V', run: pasteStyle, off: !styleClip },
      { label: 'Format zurücksetzen', run: resetStyle },
      ...(others.length ? ['-', { head: 'Kopieren in Szene' }, ...others.map(s => ({ label: s.name, run: () => copyToScenes([s]) })),
        others.length > 1 ? { label: 'Alle anderen Szenen', run: () => copyToScenes(others) } : null] : []),
      '-',
      { label: locked ? 'Entsperren' : 'Sperren', key: 'L', run: toggleLock },
      { label: hidden ? 'Einblenden' : 'Ausblenden', key: 'H', run: toggleHide },
      { label: 'Umbenennen', run: () => renameLayer(one), off: !one },
      { label: 'Löschen', key: 'Entf', run: removeSel, danger: true }
    ];
  }
  function stageMenu() {
    return [
      { label: 'Einfügen', key: 'Strg+V', run: paste, off: !clip },
      { label: 'Alles auswählen', key: 'Strg+A', run: selectAll, off: !scene().widgets.length },
      '-',
      { label: (prefs.grid ? '✓  ' : '') + 'Raster zeigen', key: 'G', run: () => togglePref('grid') },
      { label: (prefs.snap ? '✓  ' : '') + 'Einrasten', run: () => togglePref('snap') },
      { label: (prefs.safe ? '✓  ' : '') + 'Sicherer Bereich', run: () => togglePref('safe') },
      '-',
      { label: 'Ansicht einpassen', key: 'Strg+0', run: () => setZoom(0) },
      { label: 'Originalgröße 100 %', key: 'Strg+1', run: () => setZoom(1) }
    ];
  }

  /* ---------- Befehlssuche (Strg+K) ---------- */
  function commands() {
    const c = [], has = !!sel;
    const A = (label, run, group, key) => c.push({ label, run, group, key });
    if (has) {
      A('Duplizieren', duplicate, 'Auswahl', 'Strg+D'); A('Kopieren', () => copySel(), 'Auswahl', 'Strg+C'); A('Löschen', removeSel, 'Auswahl', 'Entf');
      A('Links ausrichten', () => align(['l']), 'Auswahl'); A('Horizontal zentrieren', () => align(['hc']), 'Auswahl'); A('Rechts ausrichten', () => align(['r']), 'Auswahl');
      A('Oben ausrichten', () => align(['t']), 'Auswahl'); A('Vertikal zentrieren', () => align(['vc']), 'Auswahl'); A('Unten ausrichten', () => align(['b']), 'Auswahl');
      A('In die Mitte der Bühne', () => align(['hc', 'vc'], true), 'Auswahl'); A('Ganze Bühne füllen', fillStage, 'Auswahl');
      A('Horizontal verteilen', () => distribute('x'), 'Auswahl'); A('Vertikal verteilen', () => distribute('y'), 'Auswahl');
      A('Ganz nach vorne', () => order('top'), 'Auswahl'); A('Ganz nach hinten', () => order('bottom'), 'Auswahl');
      A('Sperren / Entsperren', toggleLock, 'Auswahl', 'L'); A('Ein- / Ausblenden', toggleHide, 'Auswahl', 'H');
      A('Format kopieren', copyStyle, 'Auswahl', 'Strg+Shift+C'); A('Format einfügen', pasteStyle, 'Auswahl', 'Strg+Shift+V'); A('Format zurücksetzen', resetStyle, 'Auswahl');
      S.scenes.filter(s => s !== scene()).forEach(s => A(`Auswahl in „${s.name}“ kopieren`, () => copyToScenes([s]), 'Auswahl'));
    }
    Object.keys(T).forEach(t => A(`${T[t].label} hinzufügen`, () => addWidget(t), 'Baustein'));
    A('Bild oder Datei hochladen', () => $('#upload').click(), 'Baustein');
    S.scenes.forEach(s => { if (s !== scene()) A(`Szene „${s.name}“ öffnen`, () => openScene(s), 'Szene'); });
    S.scenes.forEach(s => { if (s.id !== S.live) A(`„${s.name}“ auf Sendung schalten`, () => goLive(s), 'Szene'); });
    A('Neue Szene', newScene, 'Szene'); A('Szene duplizieren', () => dupScene(scene()), 'Szene');
    A('Einfügen', paste, 'Bearbeiten', 'Strg+V'); A('Alles auswählen', selectAll, 'Bearbeiten', 'Strg+A');
    A('Rückgängig', () => restore(undoStack, redoStack), 'Bearbeiten', 'Strg+Z'); A('Wiederholen', () => restore(redoStack, undoStack), 'Bearbeiten', 'Strg+Y');
    A('Raster an/aus', () => togglePref('grid'), 'Ansicht', 'G'); A('Einrasten an/aus', () => togglePref('snap'), 'Ansicht'); A('Sicherer Bereich an/aus', () => togglePref('safe'), 'Ansicht');
    A('Spielbild an/aus', () => { S.showGame = S.showGame === false; save(); renderAll(); }, 'Ansicht');
    A('Ansicht einpassen', () => setZoom(0), 'Ansicht', 'Strg+0'); A('Zoom 100 %', () => setZoom(1), 'Ansicht', 'Strg+1');
    Object.entries(OW.PACKS).forEach(([k, P]) => A(`Design „${P.name}“ übernehmen`, () => applyPack(k), 'Design'));
    A('Design exportieren', () => $('#exportPack').click(), 'Design');
    A('Test-Alert senden', () => $('#testAlert').click(), 'Stream'); A('OBS-Link kopieren', () => copy(obsUrl()), 'Stream');
    A('Tastenkürzel zeigen', openHelp, 'Hilfe', '?'); A('Nach Updates suchen', () => checkUpdate(true), 'Hilfe');
    return c;
  }
  let palItems = [], palIdx = 0;
  const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  function openPalette() {
    hideMenu();
    const p = $('#palette'), inp = $('#palIn');
    p.hidden = false; inp.value = ''; renderPalette(); inp.focus();
  }
  function closePalette() { $('#palette').hidden = true; }
  function renderPalette() {
    const q = norm($('#palIn').value.trim()).split(/\s+/).filter(Boolean);
    palItems = commands().filter(c => q.every(t => norm(c.label + ' ' + c.group).includes(t))).slice(0, 40);
    palIdx = 0; drawPalette();
  }
  function drawPalette() {
    const ul = $('#palList');
    ul.innerHTML = palItems.length ? palItems.map((c, i) => `<li data-i="${i}" class="${i === palIdx ? 'on' : ''}"><span>${esc(c.label)}</span><small>${esc(c.group)}</small>${c.key ? `<kbd>${esc(c.key)}</kbd>` : ''}</li>`).join('')
      : '<li class="none">Nichts gefunden</li>';
    const on = ul.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' });
  }
  function runPalette(i) { const c = palItems[i]; if (!c) return; closePalette(); c.run(); }
  $('#palIn').addEventListener('input', renderPalette);
  $('#palIn').addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); closePalette(); }
    if (e.key === 'ArrowDown') { e.preventDefault(); palIdx = Math.min(palItems.length - 1, palIdx + 1); drawPalette(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); palIdx = Math.max(0, palIdx - 1); drawPalette(); }
    if (e.key === 'Enter') { e.preventDefault(); runPalette(palIdx); }
  });
  $('#palList').addEventListener('click', e => { const li = e.target.closest('li[data-i]'); if (li) runPalette(+li.dataset.i); });
  $('#palette').addEventListener('pointerdown', e => { if (e.target.id === 'palette') closePalette(); });
  $('#palBtn').onclick = openPalette;

  /* ---------- Tastenkürzel-Hilfe ---------- */
  function openHelp() { hideMenu(); $('#help').hidden = false; $('#helpClose').focus(); }
  function closeHelp() { $('#help').hidden = true; }
  $('#helpBtn').onclick = openHelp;
  $('#helpClose').onclick = closeHelp;
  $('#help').addEventListener('pointerdown', e => { if (e.target.id === 'help') closeHelp(); });

  /* ---------- Tastatur ---------- */
  document.addEventListener('keydown', e => {
    if (!$('#modal').hidden) return;
    if (!$('#help').hidden) { if (e.key === 'Escape' || e.key === '?' || e.key === 'F1') { e.preventDefault(); closeHelp(); } return; }
    if (!$('#palette').hidden) return;
    if (!$('#ctx').hidden) {
      const bs = [...$('#ctx').querySelectorAll('button:not(:disabled)')], i = bs.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); hideMenu(); }
      if (e.key === 'ArrowDown') { e.preventDefault(); (bs[i + 1] || bs[0]).focus(); }
      if (e.key === 'ArrowUp') { e.preventDefault(); (bs[i - 1] || bs[bs.length - 1]).focus(); }
      return;
    }
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && document.activeElement.type !== 'checkbox' && document.activeElement.type !== 'range';
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (mod && k === 'k') { e.preventDefault(); openPalette(); return; }
    if (mod && k === 's') { e.preventDefault(); save(); toast('Gespeichert. Nexlay speichert aber auch von selbst.'); return; }
    if (mod && (k === '+' || k === '=')) { e.preventDefault(); setZoom(scale * 1.25); return; }
    if (mod && k === '-') { e.preventDefault(); setZoom(scale / 1.25); return; }
    if (mod && k === '0') { e.preventDefault(); setZoom(0); return; }
    if (mod && k === '1') { e.preventDefault(); setZoom(1); return; }
    if (typing) return;
    if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? restore(redoStack, undoStack) : restore(undoStack, redoStack); return; }
    if (mod && k === 'y') { e.preventDefault(); restore(redoStack, undoStack); return; }
    if (e.key === ' ') { e.preventDefault(); if (!spaceDown) { spaceDown = true; viewport.classList.add('space'); } return; }
    if (e.key === 'F1' || e.key === '?') { e.preventDefault(); openHelp(); return; }
    if (mod && e.shiftKey && k === 'c') { e.preventDefault(); copyStyle(); return; }
    if (mod && e.shiftKey && k === 'v') { e.preventDefault(); pasteStyle(); return; }
    if (mod && k === 'c') { if (sel) { e.preventDefault(); copySel(); } return; }
    if (mod && k === 'x') { if (sel) { e.preventDefault(); cutSel(); } return; }
    if (mod && k === 'v') { e.preventDefault(); paste(); return; }
    if (mod && k === 'a') { e.preventDefault(); selectAll(); return; }
    if (mod && k === 'd') { e.preventDefault(); duplicate(); return; }
    if (mod || e.altKey) return;
    if (k === 'g') { togglePref('grid'); return; }
    if (e.key === 'Escape' && sel) { clearSel(); return; }
    if (!sel) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSel(); return; }
    if (k === 'l') { toggleLock(); return; }
    if (k === 'h') { toggleHide(); return; }
    if (e.key === 'PageUp') { e.preventDefault(); order(e.shiftKey ? 'top' : 'up'); return; }
    if (e.key === 'PageDown') { e.preventDefault(); order(e.shiftKey ? 'bottom' : 'down'); return; }
    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (arrows) {
      e.preventDefault();
      const ws = movable(); if (!ws.length) return;
      const step = e.shiftKey ? 10 : 1;
      if (!e.repeat) snapshot();
      ws.forEach(w => { w.x += arrows[0] * step; w.y += arrows[1] * step; renderWidget(w); });
      if (ws.length === 1) updateXYWH(ws[0]);
      save();
    }
  });
  document.addEventListener('keyup', e => { if (e.key === ' ') { spaceDown = false; viewport.classList.remove('space'); } });
  window.addEventListener('blur', () => { spaceDown = false; viewport.classList.remove('space'); });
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
  async function applyPack(k) {
    const P = OW.PACKS[k];
    if (!(await ask(`Design „${P.name}“ übernehmen?\nDeine aktuellen Szenen werden ersetzt. Mit Strg+Z holst du sie zurück.`, 'Übernehmen'))) return;
    snapshot();
    const scenes = OW.makePack(k);
    S.scenes = scenes; S.active = scenes[1].id; S.live = scenes[1].id; sel = null; extra.clear();
    save(); renderAll(); toast(`Design „${P.name}“ übernommen`);
  }
  function renderPacks() {
    if (packsDone) return; packsDone = true;
    const box = $('#packs'); box.innerHTML = '';
    Object.entries(OW.PACKS).forEach(([k, P]) => {
      const sc = OW.makePack(k)[0];
      const d = document.createElement('button'); d.type = 'button'; d.className = 'pack';
      const prev = sc.widgets.map((w, i) => `<div class="w" style="left:${w.x}px;top:${w.y}px;width:${w.w}px;height:${w.h}px;z-index:${i + 1}">${OW.render(w, { mode: 'editor', now: Date.now() })}</div>`).join('');
      d.innerHTML = `<div class="pack-prev"><div class="stage">${prev}</div></div><div class="pack-foot"><b>${esc(P.name)}</b><small>${esc(P.tag)}</small></div>`;
      d.onclick = () => applyPack(k);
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
      S.scenes.push(...scenes); S.active = scenes[0].id; sel = null; extra.clear(); save(); renderAll(); toast('Paket importiert');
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
    // Einmalig: bildschirmfüllende Hintergründe und Effekte sperren, damit man durch sie hindurch auswählen kann
    if (!S.lockedBg) {
      S.scenes.forEach(sc => (sc.widgets || []).forEach(w => {
        if ((w.type === 'box' || w.type === 'fx') && w.locked === undefined && w.x <= 0 && w.y <= 0 && w.w >= 1920 && w.h >= 1080) w.locked = true;
      }));
      S.lockedBg = true; save();
    }
    OW.setAssets(S.assets);
    renderAddGrid(); fit(); renderAll(); updateUndo(); checkUpdate(false);
    setInterval(() => checkUpdate(false), 30 * 60 * 1000);
  }).catch(() => toast('Verbindung zur App verloren. Starte Nexlay neu.'));
})();
