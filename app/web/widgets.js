// Gemeinsame Bausteine: rendert jedes Overlay-Element gleich im Editor und in OBS.
(function () {
  const FONTS = ['Orbitron', 'Bebas Neue', 'Montserrat', 'Rubik', 'Press Start 2P', 'Permanent Marker'];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const font = f => `'${FONTS.includes(f) ? f : 'Montserrat'}', 'Segoe UI', sans-serif`;
  const col = c => /^#[0-9a-f]{3,8}$/i.test(c || '') ? c : '#ffffff';
  const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
  function rgba(hex, a) {
    let h = col(hex).slice(1);
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    const n = parseInt(h.slice(0, 6), 16);
    return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`;
  }
  const fontOpts = FONTS.map(f => [f, f]);

  // Jeder Baustein: Name, Startgröße, Standardwerte und welche Regler es im Editor gibt
  const TYPES = {
    cam: {
      label: 'Webcam-Rahmen', w: 480, h: 270,
      props: { c1: '#00e5ff', c2: '#ff2bd6', border: 8, radius: 18, glow: 24, anim: 'spin', tag: 'LIVE', tagColor: '#0b0b12', font: 'Orbitron' },
      fields: [
        ['c1', 'Farbe 1', 'color'], ['c2', 'Farbe 2', 'color'],
        ['border', 'Rahmenbreite', 'range', 0, 30], ['radius', 'Rundung', 'range', 0, 140],
        ['glow', 'Leuchten', 'range', 0, 80],
        ['anim', 'Animation', 'select', [['none', 'Keine'], ['pulse', 'Pulsieren'], ['spin', 'Drehender Verlauf'], ['rainbow', 'Regenbogen']]],
        ['tag', 'Schild-Text', 'text'], ['tagColor', 'Schild-Textfarbe', 'color'], ['font', 'Schrift', 'select', fontOpts]
      ]
    },
    text: {
      label: 'Text', w: 700, h: 140,
      props: { text: 'DEIN NAME', font: 'Orbitron', size: 96, c1: '#ffffff', c2: '#00e5ff', glow: 18, align: 'center', spacing: 4, anim: 'none' },
      fields: [
        ['text', 'Text', 'textarea'], ['font', 'Schrift', 'select', fontOpts],
        ['size', 'Größe', 'range', 16, 240], ['spacing', 'Buchstabenabstand', 'range', -4, 40],
        ['c1', 'Farbe', 'color'], ['c2', 'Verlauf bis', 'color'], ['glow', 'Leuchten', 'range', 0, 60],
        ['align', 'Ausrichtung', 'select', [['left', 'Links'], ['center', 'Mitte'], ['right', 'Rechts']]],
        ['anim', 'Animation', 'select', [['none', 'Keine'], ['float', 'Schweben'], ['flicker', 'Neon-Flackern'], ['shine', 'Glanz']]]
      ]
    },
    goal: {
      label: 'Ziel-Balken', w: 560, h: 96,
      props: { label: 'Follower-Ziel', current: 87, target: 100, c1: '#00e5ff', c2: '#ff2bd6', track: '#1b1d2a', textColor: '#ffffff', font: 'Orbitron', radius: 14 },
      fields: [
        ['label', 'Beschriftung', 'text'], ['current', 'Aktuell', 'number'], ['target', 'Ziel', 'number'],
        ['c1', 'Farbe 1', 'color'], ['c2', 'Farbe 2', 'color'], ['track', 'Hintergrund', 'color'],
        ['textColor', 'Textfarbe', 'color'], ['font', 'Schrift', 'select', fontOpts], ['radius', 'Rundung', 'range', 0, 48]
      ]
    },
    alert: {
      label: 'Alert', w: 720, h: 230,
      props: {
        style: 'pop', c1: '#00e5ff', c2: '#ff2bd6', textColor: '#ffffff', font: 'Orbitron', duration: 6, sound: true, volume: 60,
        tFollow: 'folgt dir jetzt!', tSub: 'hat abonniert!', tRaid: 'raidet mit {amount} Leuten!', tBits: 'schickt {amount} Bits!'
      },
      fields: [
        ['style', 'Einblendung', 'select', [['pop', 'Aufploppen'], ['slide', 'Reinrutschen'], ['glitch', 'Glitch']]],
        ['c1', 'Farbe 1', 'color'], ['c2', 'Farbe 2', 'color'], ['textColor', 'Textfarbe', 'color'],
        ['font', 'Schrift', 'select', fontOpts], ['duration', 'Dauer (Sekunden)', 'range', 2, 15],
        ['sound', 'Sound', 'toggle'], ['volume', 'Lautstärke', 'range', 0, 100],
        ['tFollow', 'Text Follower', 'text'], ['tSub', 'Text Abo', 'text'], ['tRaid', 'Text Raid', 'text'], ['tBits', 'Text Bits', 'text']
      ]
    },
    timer: {
      label: 'Countdown / Uhr', w: 420, h: 170,
      props: { mode: 'countdown', minutes: 5, label: 'Start in', doneText: "Los geht's!", font: 'Orbitron', size: 92, c1: '#ffffff', c2: '#00e5ff' },
      fields: [
        ['mode', 'Modus', 'select', [['countdown', 'Countdown'], ['clock', 'Uhrzeit']]],
        ['minutes', 'Minuten', 'number'], ['label', 'Überschrift', 'text'], ['doneText', 'Text bei 0', 'text'],
        ['font', 'Schrift', 'select', fontOpts], ['size', 'Größe', 'range', 24, 220],
        ['c1', 'Farbe', 'color'], ['c2', 'Verlauf bis', 'color']
      ]
    },
    chat: {
      label: 'Chat', w: 400, h: 520,
      props: { font: 'Rubik', fontSize: 22, textColor: '#ffffff', bg: '#0b0b12', bgOpacity: 55, radius: 16, max: 12, fade: true },
      fields: [
        ['font', 'Schrift', 'select', fontOpts], ['fontSize', 'Schriftgröße', 'range', 14, 44],
        ['textColor', 'Textfarbe', 'color'], ['bg', 'Hintergrund', 'color'], ['bgOpacity', 'Deckkraft', 'range', 0, 100],
        ['radius', 'Rundung', 'range', 0, 48], ['max', 'Max. Nachrichten', 'range', 3, 25],
        ['fade', 'Alte Nachrichten ausblenden', 'toggle']
      ]
    },
    box: {
      label: 'Fläche', w: 600, h: 340,
      props: { c1: '#0a0618', c2: '#2a0a3a', opacity: 90, angle: 135, radius: 24, blur: 0, border: 0, borderColor: '#ffffff' },
      fields: [
        ['c1', 'Farbe 1', 'color'], ['c2', 'Farbe 2', 'color'], ['angle', 'Verlaufswinkel', 'range', 0, 360],
        ['opacity', 'Deckkraft', 'range', 0, 100], ['radius', 'Rundung', 'range', 0, 200],
        ['blur', 'Milchglas', 'range', 0, 40], ['border', 'Rand', 'range', 0, 20], ['borderColor', 'Randfarbe', 'color']
      ]
    },
    image: {
      label: 'Bild / Logo', w: 300, h: 300,
      props: { src: '', fit: 'contain', radius: 0, opacity: 100, glow: 0, glowColor: '#00e5ff' },
      fields: [
        ['src', 'Bild', 'image'],
        ['fit', 'Einpassen', 'select', [['contain', 'Ganz zeigen'], ['cover', 'Ausfüllen']]],
        ['radius', 'Rundung', 'range', 0, 300], ['opacity', 'Deckkraft', 'range', 0, 100],
        ['glow', 'Leuchten', 'range', 0, 60], ['glowColor', 'Leuchtfarbe', 'color']
      ]
    },
    ticker: {
      label: 'Laufband', w: 1920, h: 64,
      props: { text: 'Danke fürs Zuschauen  ✦  Folgen nicht vergessen  ✦  Neue Streams jede Woche', font: 'Orbitron', size: 30, speed: 110, color: '#ffffff', bg: '#000000', bgOpacity: 60 },
      fields: [
        ['text', 'Text', 'textarea'], ['font', 'Schrift', 'select', fontOpts], ['size', 'Größe', 'range', 14, 80],
        ['speed', 'Tempo', 'range', 20, 400], ['color', 'Textfarbe', 'color'],
        ['bg', 'Hintergrund', 'color'], ['bgOpacity', 'Deckkraft', 'range', 0, 100]
      ]
    }
  };

  const ALERT_KINDS = {
    follow: ['NEUER FOLLOWER', 'tFollow'], sub: ['NEUES ABO', 'tSub'],
    raid: ['RAID', 'tRaid'], bits: ['BITS', 'tBits']
  };
  const DEMO_CHAT = [
    ['NightOwl', '#ff6b6b', 'yooo wir sind live'], ['pixelqueen', '#4dd0e1', 'der rahmen ist so clean'],
    ['Kai_77', '#ffd54f', 'GG das war krank'], ['luna.exe', '#ba68c8', 'hi chat 👋'],
    ['Br0tchen', '#81c784', 'wann kommt das nächste video?'], ['xMoritz', '#ff8a65', 'clip it!!'],
    ['saphira', '#64b5f6', 'overlay goes hard'], ['NightOwl', '#ff6b6b', 'noch 13 bis zum ziel']
  ].map(([name, color, text], i) => ({ id: 'd' + i, name, color, text, t: 0 }));

  function nameColor(name) {
    let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
    return `hsl(${h} 80% 68%)`;
  }
  function gradText(c1, c2) {
    return c2 && c2 !== c1
      ? `background:linear-gradient(90deg,${col(c1)},${col(c2)});-webkit-background-clip:text;background-clip:text;color:transparent;`
      : `color:${col(c1)};`;
  }
  function pad(n) { return String(n).padStart(2, '0'); }

  function timerValue(p, ctx) {
    const now = ctx.now || Date.now();
    if (p.mode === 'clock') { const d = new Date(now); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
    const endsAt = ctx.timer && ctx.timer.endsAt;
    let ms = endsAt ? Math.max(0, endsAt - now) : Math.max(0, num(p.minutes, 5)) * 60000;
    if (endsAt && ms === 0) return null;
    const s = Math.ceil(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
    return (h ? h + ':' + pad(m) : pad(m)) + ':' + pad(s % 60);
  }

  // ctx: { mode: 'editor' | 'overlay', alert, chat, timer, now, w }
  function render(w, ctx) {
    const p = w.p, H = w.h;
    switch (w.type) {
      case 'cam': {
        const bg = p.anim === 'spin'
          ? `conic-gradient(from var(--a), ${col(p.c1)}, ${col(p.c2)}, ${col(p.c1)})`
          : `linear-gradient(135deg, ${col(p.c1)}, ${col(p.c2)})`;
        const tag = p.tag ? `<div class="cam-tag" style="background:linear-gradient(90deg,${col(p.c1)},${col(p.c2)});color:${col(p.tagColor)};font-family:${font(p.font)};border-radius:${Math.min(num(p.radius), 14)}px">${esc(p.tag)}</div>` : '';
        return `<div class="cam anim-${esc(p.anim)}" style="--glow:${num(p.glow)}px;--c1:${col(p.c1)}">
          <div class="cam-glow"><div class="cam-ring" style="padding:${num(p.border)}px;border-radius:${num(p.radius)}px;background:${bg}"></div></div>${tag}</div>`;
      }
      case 'text':
        return `<div class="txt anim-${esc(p.anim)}" style="justify-content:${{ left: 'flex-start', right: 'flex-end' }[p.align] || 'center'};text-align:${esc(p.align)};font-family:${font(p.font)};font-size:${num(p.size, 60)}px;letter-spacing:${num(p.spacing)}px;filter:drop-shadow(0 0 ${num(p.glow)}px ${rgba(p.c2 || p.c1, .75)})">
          <span style="${gradText(p.c1, p.c2)}">${esc(p.text)}</span></div>`;
      case 'goal': {
        const t = Math.max(1, num(p.target, 1)), c = Math.max(0, num(p.current));
        const pct = Math.min(100, c / t * 100);
        const fs = Math.max(12, Math.round(H * .27));
        return `<div class="goal" style="font-family:${font(p.font)};color:${col(p.textColor)};font-size:${fs}px">
          <div class="goal-head"><span>${esc(p.label)}</span><span>${c} / ${t}</span></div>
          <div class="goal-track" style="background:${col(p.track)};border-radius:${num(p.radius)}px">
            <div class="goal-fill" style="width:${pct}%;background:linear-gradient(90deg,${col(p.c1)},${col(p.c2)});border-radius:${num(p.radius)}px;box-shadow:0 0 22px ${rgba(p.c2, .7)}"></div>
          </div></div>`;
      }
      case 'alert': {
        if (ctx.mode === 'overlay' && !ctx.alert) return '';
        const a = ctx.alert || { kind: 'follow', name: 'MaxMustermann', amount: 25 };
        const [kicker, key] = ALERT_KINDS[a.kind] || ALERT_KINDS.follow;
        const sub = String(p[key] || '').replace(/\{name\}/g, a.name).replace(/\{amount\}/g, a.amount ?? '');
        return `<div class="alert st-${esc(p.style)} ${ctx.alert ? 'show' : 'ghost'}" style="--dur:${num(p.duration, 6)}s;--c1:${col(p.c1)};--c2:${col(p.c2)};font-family:${font(p.font)};color:${col(p.textColor)}">
          <div class="alert-card" style="background:linear-gradient(135deg,${rgba(p.c1, .94)},${rgba(p.c2, .94)});box-shadow:0 0 50px ${rgba(p.c2, .6)}">
            <div class="alert-kicker" style="font-size:${Math.round(H * .11)}px">${kicker}</div>
            <div class="alert-name" style="font-size:${Math.round(H * .27)}px">${esc(a.name)}</div>
            <div class="alert-sub" style="font-size:${Math.round(H * .13)}px">${esc(sub)}</div>
          </div></div>`;
      }
      case 'timer': {
        const v = timerValue(p, ctx), size = num(p.size, 90);
        return `<div class="timer" style="font-family:${font(p.font)}">
          ${p.label && v !== null ? `<div class="timer-label" style="font-size:${Math.round(size * .3)}px;color:${col(p.c1)}">${esc(p.label)}</div>` : ''}
          <div class="timer-val" style="font-size:${v === null ? Math.round(size * .6) : size}px;${gradText(p.c1, p.c2)}filter:drop-shadow(0 0 14px ${rgba(p.c2 || p.c1, .6)})">${esc(v === null ? p.doneText : v)}</div></div>`;
      }
      case 'chat': {
        let msgs = ctx.mode === 'editor' ? DEMO_CHAT : (ctx.chat || []);
        const now = ctx.now || Date.now();
        if (p.fade && ctx.mode !== 'editor') msgs = msgs.filter(m => now - m.t < 45000);
        msgs = msgs.slice(-Math.max(1, num(p.max, 12)));
        return `<div class="chat" style="font-family:${font(p.font)};font-size:${num(p.fontSize, 22)}px;color:${col(p.textColor)};background:${rgba(p.bg, num(p.bgOpacity) / 100)};border-radius:${num(p.radius)}px">
          ${msgs.map(m => `<div class="msg${now - m.t < 700 ? ' new' : ''}"><b style="color:${/^#[0-9a-f]{6}$/i.test(m.color || '') ? m.color : nameColor(m.name)}">${esc(m.name)}</b> <span>${esc(m.text)}</span></div>`).join('')}</div>`;
      }
      case 'box':
        return `<div class="box" style="background:linear-gradient(${num(p.angle)}deg,${rgba(p.c1, num(p.opacity) / 100)},${rgba(p.c2, num(p.opacity) / 100)});border-radius:${num(p.radius)}px;border:${num(p.border)}px solid ${col(p.borderColor)};${num(p.blur) ? `backdrop-filter:blur(${num(p.blur)}px);` : ''}"></div>`;
      case 'image':
        if (!/^data:image\//.test(p.src || '')) return ctx.mode === 'editor' ? '<div class="img-empty">Bild wählen →</div>' : '';
        return `<img class="img" alt="" src="${esc(p.src)}" style="object-fit:${p.fit === 'cover' ? 'cover' : 'contain'};border-radius:${num(p.radius)}px;opacity:${num(p.opacity, 100) / 100};${num(p.glow) ? `filter:drop-shadow(0 0 ${num(p.glow)}px ${col(p.glowColor)})` : ''}">`;
      case 'ticker': {
        const size = num(p.size, 30);
        const unit = `<span class="tk-item">${esc(p.text)}&nbsp;&nbsp;✦&nbsp;&nbsp;</span>`;
        const unitW = (String(p.text).length + 6) * size * .62;
        const reps = Math.max(2, Math.ceil(w.w / unitW) + 1);
        const half = unit.repeat(reps);
        const dur = (unitW * reps) / Math.max(10, num(p.speed, 100));
        return `<div class="ticker" style="background:${rgba(p.bg, num(p.bgOpacity) / 100)};font-family:${font(p.font)};font-size:${size}px;color:${col(p.color)}">
          <div class="tk-track" style="animation-duration:${dur.toFixed(2)}s">${half}${half}</div></div>`;
      }
    }
    return '';
  }

  function makeWidget(type, x, y, over) {
    const T = TYPES[type];
    return { id: uid(), type, x, y, w: T.w, h: T.h, hidden: false, p: { ...T.props, ...(over || {}) } };
  }
  function uid() { return Math.random().toString(36).slice(2, 10); }

  // Ein Paket aus vier Szenen in einem Farbstil
  function makePack(k) {
    const P = PACKS[k];
    const { c1, c2, bg1, bg2, font: f, anim, k: fs } = P;
    const W = (type, x, y, w, h, over) => ({ ...makeWidget(type, x, y, over), w, h });
    const bg = () => W('box', 0, 0, 1920, 1080, { c1: bg1, c2: bg2, opacity: 100, radius: 0, angle: 135 });
    const title = (text, y, size) => W('text', 160, y, 1600, Math.round(size * 1.5), { text, font: f, size: Math.round(size * fs), c1, c2, glow: 22, spacing: 6, anim: P.textAnim });
    const ticker = () => W('ticker', 0, 1016, 1920, 64, { font: f, size: Math.round(28 * fs), color: c1, bg: bg1, bgOpacity: 85 });
    const chat = (x, y, w, h) => W('chat', x, y, w, h, { bg: bg1, bgOpacity: 55, textColor: '#ffffff' });
    const cam = (x, y) => W('cam', x, y, 480, 270, { c1, c2, anim, font: f, glow: P.glow, tagColor: bg1 });
    return [
      { id: uid(), name: 'Startet gleich', widgets: [bg(), title('STREAM STARTET GLEICH', 300, 110),
        W('timer', 660, 520, 600, 220, { font: f, c1, c2, size: Math.round(120 * fs), label: 'Start in' }), ticker()] },
      { id: uid(), name: 'Live', widgets: [cam(40, 750),
        W('goal', 40, 40, 560, 96, { font: f, c1, c2, track: bg1 }),
        chat(1480, 320, 400, 560),
        W('alert', 600, 60, 720, 230, { font: f, c1, c2 })] },
      { id: uid(), name: 'Pause', widgets: [bg(), title('KURZE PAUSE', 330, 140),
        W('text', 160, 560, 1600, 90, { text: 'Bin gleich zurück, nicht weggehen', font: f, size: Math.round(48 * fs), c1: '#ffffff', c2: '#ffffff', glow: 0, spacing: 2 }),
        chat(1480, 120, 400, 560), ticker()] },
      { id: uid(), name: 'Ende', widgets: [bg(), title('DANKE FÜRS ZUSCHAUEN', 340, 110),
        W('text', 160, 560, 1600, 90, { text: 'Bis zum nächsten Stream', font: f, size: Math.round(48 * fs), c1: '#ffffff', c2: '#ffffff', glow: 0, spacing: 2 }), ticker()] }
    ];
  }
  const PACKS = {
    neon: { name: 'Neon', c1: '#00e5ff', c2: '#ff2bd6', bg1: '#05030f', bg2: '#1c0633', font: 'Orbitron', anim: 'spin', glow: 26, k: 1, textAnim: 'flicker' },
    clean: { name: 'Clean', c1: '#ffffff', c2: '#9ab8ff', bg1: '#0e1116', bg2: '#1c2433', font: 'Montserrat', anim: 'none', glow: 8, k: 1, textAnim: 'none' },
    sunset: { name: 'Sunset', c1: '#ffb347', c2: '#ff3d77', bg1: '#190812', bg2: '#3d0f26', font: 'Bebas Neue', anim: 'pulse', glow: 30, k: 1.25, textAnim: 'float' },
    retro: { name: 'Retro', c1: '#39ff14', c2: '#ffd400', bg1: '#040904', bg2: '#0f220c', font: 'Press Start 2P', anim: 'rainbow', glow: 20, k: .62, textAnim: 'shine' }
  };

  // Importierte Pakete säubern: nur bekannte Bausteine und Werte übernehmen
  function sanitizeScenes(scenes) {
    if (!Array.isArray(scenes)) return [];
    return scenes.slice(0, 30).map(s => ({
      id: uid(), name: String(s && s.name || 'Szene').slice(0, 40),
      widgets: (Array.isArray(s && s.widgets) ? s.widgets : []).filter(w => w && TYPES[w.type]).slice(0, 100).map(w => {
        const T = TYPES[w.type], p = {};
        for (const k in T.props) {
          const d = T.props[k], v = w.p ? w.p[k] : undefined;
          p[k] = typeof d === 'number' ? (Number.isFinite(+v) ? +v : d) : typeof d === 'boolean' ? (typeof v === 'boolean' ? v : d) : (typeof v === 'string' ? v.slice(0, k === 'src' ? 20e6 : 500) : d);
        }
        const n = (v, d) => Number.isFinite(+v) ? Math.round(+v) : d;
        return { id: uid(), type: w.type, x: n(w.x, 0), y: n(w.y, 0), w: Math.max(20, n(w.w, T.w)), h: Math.max(20, n(w.h, T.h)), hidden: !!w.hidden, p };
      })
    }));
  }

  window.OW = { TYPES, FONTS, PACKS, ALERT_KINDS, render, makeWidget, makePack, sanitizeScenes, uid, rgba, timerValue };
})();
