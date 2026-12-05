// Nexlay – gemeinsame Bausteine: rendert jedes Overlay-Element gleich im Editor und in OBS.
(function () {
  const FONTS = ['Geist', 'Unbounded', 'Syne', 'Orbitron', 'Audiowide', 'Russo One', 'Bebas Neue', 'Anton', 'Archivo Black',
    'Montserrat', 'Poppins', 'Rubik', 'Press Start 2P', 'Silkscreen', 'VT323', 'Bangers', 'Permanent Marker', 'Pacifico',
    'Caveat', 'Creepster', 'Cinzel', 'Space Mono'];
  const FONT_URL = 'https://fonts.googleapis.com/css2?' + [
    'Geist:wght@400;500;600;700;900', 'Unbounded:wght@500;700;900', 'Syne:wght@600;800', 'Orbitron:wght@500;700;900', 'Audiowide',
    'Russo+One', 'Bebas+Neue', 'Anton', 'Archivo+Black', 'Montserrat:wght@500;700;900', 'Poppins:wght@500;700;900',
    'Rubik:wght@500;700;900', 'Press+Start+2P', 'Silkscreen', 'VT323', 'Bangers', 'Permanent+Marker', 'Pacifico',
    'Caveat:wght@600;700', 'Creepster', 'Cinzel:wght@600;800', 'Space+Mono:wght@400;700'
  ].map(f => 'family=' + f.replace(/ /g, '+')).join('&') + '&display=swap';

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const col = c => /^#[0-9a-f]{3,8}$/i.test(c || '') ? c : '#ffffff';
  const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
  const isUserFont = f => /^U-[a-z0-9]+$/.test(f || '');
  const font = f => `'${FONTS.includes(f) || isUserFont(f) ? f : 'Geist'}', 'Segoe UI', sans-serif`;
  const media = u => /^\/assets\/[\w.-]+$/.test(u || '') || /^data:(image|video|audio)\/[\w.+-]+;base64,/.test(u || '');
  function rgba(hex, a) {
    let h = col(hex).slice(1);
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    const n = parseInt(h.slice(0, 6), 16);
    return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`;
  }

  // Eigene Dateien (Bilder, Videos, Sounds, Schriften), vom Editor/Overlay gesetzt
  let ASSETS = [];
  function setAssets(list) {
    ASSETS = Array.isArray(list) ? list : [];
    let st = document.getElementById('nx-userfonts');
    if (!st) { st = document.createElement('style'); st.id = 'nx-userfonts'; document.head.appendChild(st); }
    st.textContent = ASSETS.filter(a => a.kind === 'font' && /^\/assets\/[\w.-]+$/.test(a.url))
      .map(a => `@font-face{font-family:'U-${a.id}';src:url('${a.url}');font-display:block}`).join('\n');
  }

  const sel = (opts) => opts.map(o => Array.isArray(o) ? o : [o, o]);
  const COMMON = [
    ['_h', 'Allgemein', 'heading'],
    ['_op', 'Deckkraft', 'range', 0, 100], ['_rot', 'Drehung', 'range', -180, 180], ['_shadow', 'Schatten', 'range', 0, 60]
  ];
  const COMMON_DEF = { _op: 100, _rot: 0, _shadow: 0 };

  const TYPES = {
    cam: {
      label: 'Webcam-Rahmen', w: 480, h: 270,
      props: { style: 'ring', c1: '#ffffff', c2: '#7a7a7a', border: 6, radius: 18, glow: 16, anim: 'none', corner: 22, tag: 'LIVE', tagPos: 'bottom', tagColor: '#0a0a0a', font: 'Unbounded' },
      fields: [
        ['style', 'Rahmen-Stil', 'select', [['ring', 'Verlauf-Rahmen'], ['corners', 'Ecken'], ['double', 'Doppelt'], ['minimal', 'Schlicht']]],
        ['c1', 'Farbe 1', 'color'], ['c2', 'Farbe 2', 'color'],
        ['border', 'Rahmenbreite', 'range', 1, 30], ['radius', 'Rundung', 'range', 0, 140], ['corner', 'Eckenlänge (Ecken-Stil)', 'range', 5, 50],
        ['glow', 'Leuchten', 'range', 0, 80],
        ['anim', 'Animation', 'select', [['none', 'Keine'], ['pulse', 'Pulsieren'], ['spin', 'Drehender Verlauf'], ['rainbow', 'Regenbogen']]],
        ['_h2', 'Schild', 'heading'],
        ['tag', 'Schild-Text', 'text'], ['tagPos', 'Position', 'select', [['bottom', 'Unten Mitte'], ['top', 'Oben links'], ['none', 'Aus']]],
        ['tagColor', 'Schild-Textfarbe', 'color'], ['font', 'Schrift', 'font']
      ]
    },
    text: {
      label: 'Text', w: 760, h: 150,
      props: { text: 'DEIN NAME', font: 'Unbounded', size: 90, weight: '700', upper: false, spacing: 2, c1: '#ffffff', c2: '#ffffff', glow: 0, stroke: 0, strokeColor: '#000000', bg: '#000000', bgOpacity: 0, align: 'center', anim: 'none' },
      fields: [
        ['text', 'Text', 'textarea'], ['font', 'Schrift', 'font'],
        ['weight', 'Stärke', 'select', [['400', 'Normal'], ['700', 'Fett'], ['900', 'Extra fett']]],
        ['size', 'Größe', 'range', 12, 260], ['spacing', 'Buchstabenabstand', 'range', -6, 40], ['upper', 'GROSSBUCHSTABEN', 'toggle'],
        ['c1', 'Farbe', 'color'], ['c2', 'Verlauf bis', 'color'], ['glow', 'Leuchten', 'range', 0, 60],
        ['stroke', 'Umrandung', 'range', 0, 14], ['strokeColor', 'Umrandungsfarbe', 'color'],
        ['bg', 'Hintergrund', 'color'], ['bgOpacity', 'Hintergrund-Deckkraft', 'range', 0, 100],
        ['align', 'Ausrichtung', 'select', [['left', 'Links'], ['center', 'Mitte'], ['right', 'Rechts']]],
        ['anim', 'Animation', 'select', [['none', 'Keine'], ['float', 'Schweben'], ['pulse', 'Pulsieren'], ['flicker', 'Neon-Flackern'], ['shine', 'Glanz'], ['glitch', 'Glitch']]]
      ]
    },
    goal: {
      label: 'Ziel-Balken', w: 560, h: 96,
      props: { style: 'bar', label: 'Follower-Ziel', current: 87, target: 100, pct: false, c1: '#ffffff', c2: '#9a9a9a', track: '#1a1a1a', textColor: '#ffffff', font: 'Geist', radius: 12 },
      fields: [
        ['style', 'Stil', 'select', [['bar', 'Balken'], ['thin', 'Dünne Linie'], ['segments', 'Segmente']]],
        ['label', 'Beschriftung', 'text'], ['current', 'Aktuell', 'number'], ['target', 'Ziel', 'number'], ['pct', 'Prozent zeigen', 'toggle'],
        ['c1', 'Farbe 1', 'color'], ['c2', 'Farbe 2', 'color'], ['track', 'Hintergrund', 'color'],
        ['textColor', 'Textfarbe', 'color'], ['font', 'Schrift', 'font'], ['radius', 'Rundung', 'range', 0, 48]
      ]
    },
    alert: {
      label: 'Alert', w: 760, h: 240,
      props: {
        layout: 'card', style: 'pop', c1: '#ffffff', c2: '#bdbdbd', textColor: '#0a0a0a', font: 'Unbounded', duration: 6,
        image: '', sound: 'builtin:chime', volume: 60,
        tFollow: 'folgt dir jetzt!', tSub: 'hat abonniert!', tRaid: 'raidet mit {amount} Leuten!', tBits: 'schickt {amount} Bits!'
      },
      fields: [
        ['layout', 'Layout', 'select', [['card', 'Karte'], ['minimal', 'Nur Text'], ['banner', 'Banner']]],
        ['style', 'Einblendung', 'select', [['pop', 'Aufploppen'], ['slide', 'Reinrutschen'], ['drop', 'Runterfallen'], ['glitch', 'Glitch']]],
        ['c1', 'Farbe 1', 'color'], ['c2', 'Farbe 2', 'color'], ['textColor', 'Textfarbe', 'color'],
        ['font', 'Schrift', 'font'], ['duration', 'Dauer (Sekunden)', 'range', 2, 15],
        ['image', 'Bild / GIF', 'image'], ['sound', 'Sound', 'sound'], ['volume', 'Lautstärke', 'range', 0, 100],
        ['_h2', 'Texte ({name}, {amount})', 'heading'],
        ['tFollow', 'Follower', 'text'], ['tSub', 'Abo', 'text'], ['tRaid', 'Raid', 'text'], ['tBits', 'Bits', 'text']
      ]
    },
    timer: {
      label: 'Countdown / Uhr', w: 460, h: 180,
      props: { mode: 'countdown', minutes: 5, label: 'Start in', doneText: "Los geht's!", font: 'Unbounded', size: 92, c1: '#ffffff', c2: '#9a9a9a' },
      fields: [
        ['mode', 'Modus', 'select', [['countdown', 'Countdown'], ['clock', 'Uhrzeit']]],
        ['minutes', 'Minuten', 'number'], ['label', 'Überschrift', 'text'], ['doneText', 'Text bei 0', 'text'],
        ['font', 'Schrift', 'font'], ['size', 'Größe', 'range', 24, 240], ['c1', 'Farbe', 'color'], ['c2', 'Verlauf bis', 'color']
      ]
    },
    chat: {
      label: 'Chat', w: 400, h: 540,
      props: { style: 'cards', font: 'Geist', fontSize: 21, textColor: '#ffffff', bg: '#0a0a0a', bgOpacity: 60, msgBg: '#ffffff', radius: 14, max: 12, upper: false, fade: true },
      fields: [
        ['style', 'Stil', 'select', [['plain', 'Schlicht'], ['bubbles', 'Sprechblasen'], ['cards', 'Karten']]],
        ['font', 'Schrift', 'font'], ['fontSize', 'Schriftgröße', 'range', 14, 44],
        ['textColor', 'Textfarbe', 'color'], ['bg', 'Hintergrund', 'color'], ['bgOpacity', 'Deckkraft Hintergrund', 'range', 0, 100],
        ['msgBg', 'Farbe Nachrichten (Blasen/Karten)', 'color'],
        ['radius', 'Rundung', 'range', 0, 48], ['max', 'Max. Nachrichten', 'range', 3, 25],
        ['upper', 'Namen in GROSS', 'toggle'], ['fade', 'Alte Nachrichten ausblenden', 'toggle']
      ]
    },
    socials: {
      label: 'Socials', w: 900, h: 64,
      props: { list: 'tiktok @deinname\ninstagram @deinname\nyoutube @deinname\ndiscord deinserver', layout: 'row', font: 'Geist', size: 28, iconColor: '#ffffff', textColor: '#ffffff', bg: '#000000', bgOpacity: 0, radius: 32, every: 4 },
      fields: [
        ['list', 'Einträge (Plattform Name, eine pro Zeile)', 'textarea'],
        ['layout', 'Anordnung', 'select', [['row', 'Nebeneinander'], ['column', 'Untereinander'], ['cycle', 'Nacheinander wechseln']]],
        ['every', 'Wechsel alle (Sekunden)', 'range', 2, 15],
        ['font', 'Schrift', 'font'], ['size', 'Größe', 'range', 14, 70],
        ['iconColor', 'Symbolfarbe', 'color'], ['textColor', 'Textfarbe', 'color'],
        ['bg', 'Hintergrund', 'color'], ['bgOpacity', 'Deckkraft Hintergrund', 'range', 0, 100], ['radius', 'Rundung', 'range', 0, 40]
      ]
    },
    music: {
      label: 'Musik', w: 520, h: 110,
      props: { label: 'JETZT LÄUFT', title: 'Lofi Beats', artist: 'Chill Radio', cover: '', font: 'Geist', c1: '#ffffff', c2: '#8a8a8a', bg: '#0a0a0a', bgOpacity: 70, radius: 18, bars: true },
      fields: [
        ['label', 'Überschrift', 'text'], ['title', 'Titel', 'text'], ['artist', 'Künstler', 'text'], ['cover', 'Cover', 'image'],
        ['bars', 'Equalizer', 'toggle'], ['font', 'Schrift', 'font'],
        ['c1', 'Farbe', 'color'], ['c2', 'Zweitfarbe', 'color'], ['bg', 'Hintergrund', 'color'], ['bgOpacity', 'Deckkraft Hintergrund', 'range', 0, 100],
        ['radius', 'Rundung', 'range', 0, 50]
      ]
    },
    fx: {
      label: 'Effekte', w: 1920, h: 1080,
      props: { kind: 'snow', count: 90, speed: 50, size: 50, c1: '#ffffff', c2: '#9a9a9a' },
      fields: [
        ['kind', 'Effekt', 'select', [['snow', 'Schnee'], ['stars', 'Sterne'], ['sparkles', 'Funkeln'], ['embers', 'Glut'], ['confetti', 'Konfetti'], ['rain', 'Regen'], ['bubbles', 'Blasen'], ['hearts', 'Herzen'], ['matrix', 'Zahlenregen']]],
        ['count', 'Menge', 'range', 5, 300], ['speed', 'Tempo', 'range', 5, 100], ['size', 'Größe', 'range', 10, 100],
        ['c1', 'Farbe 1', 'color'], ['c2', 'Farbe 2', 'color']
      ]
    },
    box: {
      label: 'Fläche', w: 600, h: 340,
      props: { c1: '#0a0a0a', c2: '#1f1f1f', opacity: 90, angle: 135, radius: 24, blur: 0, border: 0, borderColor: '#ffffff', pattern: 'none' },
      fields: [
        ['c1', 'Farbe 1', 'color'], ['c2', 'Farbe 2', 'color'], ['angle', 'Verlaufswinkel', 'range', 0, 360],
        ['opacity', 'Deckkraft Füllung', 'range', 0, 100], ['radius', 'Rundung', 'range', 0, 300],
        ['pattern', 'Muster', 'select', [['none', 'Keins'], ['grid', 'Raster'], ['dots', 'Punkte'], ['lines', 'Linien'], ['noise', 'Körnung']]],
        ['blur', 'Milchglas', 'range', 0, 40], ['border', 'Rand', 'range', 0, 20], ['borderColor', 'Randfarbe', 'color']
      ]
    },
    image: {
      label: 'Bild / GIF', w: 300, h: 300,
      props: { src: '', fit: 'contain', radius: 0, glow: 0, glowColor: '#ffffff', anim: 'none' },
      fields: [
        ['src', 'Bild', 'image'],
        ['fit', 'Einpassen', 'select', [['contain', 'Ganz zeigen'], ['cover', 'Ausfüllen']]],
        ['radius', 'Rundung', 'range', 0, 300], ['glow', 'Leuchten', 'range', 0, 60], ['glowColor', 'Leuchtfarbe', 'color'],
        ['anim', 'Animation', 'select', [['none', 'Keine'], ['float', 'Schweben'], ['pulse', 'Pulsieren'], ['spin', 'Drehen'], ['wiggle', 'Wackeln']]]
      ]
    },
    video: {
      label: 'Video', w: 640, h: 360,
      props: { src: '', fit: 'cover', radius: 0 },
      fields: [['src', 'Video (MP4/WebM)', 'video'], ['fit', 'Einpassen', 'select', [['contain', 'Ganz zeigen'], ['cover', 'Ausfüllen']]], ['radius', 'Rundung', 'range', 0, 300]]
    },
    ticker: {
      label: 'Laufband', w: 1920, h: 64,
      props: { text: 'Danke fürs Zuschauen  ✦  Folgen nicht vergessen  ✦  Neue Streams jede Woche', sep: '✦', font: 'Geist', size: 28, speed: 110, color: '#ffffff', bg: '#000000', bgOpacity: 70 },
      fields: [
        ['text', 'Text', 'textarea'], ['sep', 'Trennzeichen', 'text'], ['font', 'Schrift', 'font'], ['size', 'Größe', 'range', 14, 80],
        ['speed', 'Tempo', 'range', 20, 400], ['color', 'Textfarbe', 'color'],
        ['bg', 'Hintergrund', 'color'], ['bgOpacity', 'Deckkraft Hintergrund', 'range', 0, 100]
      ]
    }
  };
  for (const t of Object.values(TYPES)) { t.fields = t.fields.concat(COMMON); t.props = { ...t.props, ...COMMON_DEF }; }

  const ALERT_KINDS = { follow: ['NEUER FOLLOWER', 'tFollow'], sub: ['NEUES ABO', 'tSub'], raid: ['RAID', 'tRaid'], bits: ['BITS', 'tBits'] };
  const DEMO_CHAT = [
    ['NightOwl', '#ff6b6b', 'yooo wir sind live'], ['pixelqueen', '#4dd0e1', 'der rahmen ist so clean'],
    ['Kai_77', '#ffd54f', 'GG das war krank'], ['luna.exe', '#ba68c8', 'hi chat'],
    ['Br0tchen', '#81c784', 'wann kommt das nächste video?'], ['xMoritz', '#ff8a65', 'clip it!!'],
    ['saphira', '#64b5f6', 'overlay goes hard'], ['NightOwl', '#ff6b6b', 'noch 13 bis zum ziel']
  ].map(([name, color, text], i) => ({ id: 'd' + i, name, color, text, t: 0 }));

  // Eigene, schlichte Symbole für die Socials-Leiste
  const ICON = {
    tiktok: '<path d="M14 3v11.5a3.5 3.5 0 1 1-3.5-3.5"/><path d="M14 3c.5 2.6 2.4 4.4 5 4.6"/>',
    instagram: '<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.2" cy="6.8" r=".9" fill="currentColor"/>',
    youtube: '<rect x="2.5" y="5.5" width="19" height="13" rx="4"/><path d="M10 9.2v5.6l4.8-2.8z" fill="currentColor"/>',
    twitch: '<path d="M4 3h16v11l-5 5h-4l-3 3v-3H4z"/><path d="M11 8v4M16 8v4"/>',
    kick: '<path d="M5 3h5v6l4-4h5l-6 7 6 7h-5l-4-4v4H5z"/>',
    discord: '<path d="M6 7c4-2 8-2 12 0l2 9c-2 2-4 3-6 3l-1-2c-1 .3-1 .3-2 0l-1 2c-2 0-4-1-6-3z"/><circle cx="9.5" cy="12.5" r="1.3" fill="currentColor"/><circle cx="14.5" cy="12.5" r="1.3" fill="currentColor"/>',
    x: '<path d="M4 4l16 16M20 4L4 20"/>',
    twitter: '<path d="M4 4l16 16M20 4L4 20"/>',
    snapchat: '<path d="M12 3c3 0 5 2.2 5 5v3l2 1-2 1c0 2 2 3 3 3.5-1.5.8-3 .5-4 1.5-1 1.5-2.5 2-4 2s-3-.5-4-2c-1-1-2.5-.7-4-1.5C5 16 7 15 7 13l-2-1 2-1V8c0-2.8 2-5 5-5z"/>',
    web: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>'
  };
  function parseSocials(list) {
    return String(list || '').split('\n').map(l => l.trim()).filter(Boolean).slice(0, 10).map(l => {
      const m = l.match(/^(\S+)\s+(.*)$/) || [null, l, ''];
      const key = m[1].toLowerCase().replace(/[^a-z]/g, '');
      return { icon: ICON[key] || ICON.web, text: m[2] || m[1] };
    });
  }

  function nameColor(name) { let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360; return `hsl(${h} 80% 68%)`; }
  function gradText(c1, c2, angle = 90) {
    return c2 && c2 !== c1
      ? `background:linear-gradient(${angle}deg,${col(c1)},${col(c2)});-webkit-background-clip:text;background-clip:text;color:transparent;`
      : `color:${col(c1)};`;
  }
  const pad = n => String(n).padStart(2, '0');
  function timerValue(p, ctx) {
    const now = ctx.now || Date.now();
    if (p.mode === 'clock') { const d = new Date(now); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
    const endsAt = ctx.timer && ctx.timer.endsAt;
    const ms = endsAt ? Math.max(0, endsAt - now) : Math.max(0, num(p.minutes, 5)) * 60000;
    if (endsAt && ms === 0) return null;
    const s = Math.ceil(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
    return (h ? h + ':' + pad(m) : pad(m)) + ':' + pad(s % 60);
  }
  const PATTERNS = {
    grid: 'background-image:linear-gradient(rgba(255,255,255,.07) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.07) 1px,transparent 1px);background-size:48px 48px;',
    dots: 'background-image:radial-gradient(rgba(255,255,255,.12) 1.5px,transparent 1.6px);background-size:28px 28px;',
    lines: 'background-image:repeating-linear-gradient(135deg,rgba(255,255,255,.05) 0 2px,transparent 2px 22px);',
    noise: "background-image:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)' opacity='.18'/%3E%3C/svg%3E\");"
  };

  function inner(w, ctx) {
    const p = w.p, H = w.h;
    switch (w.type) {
      case 'cam': {
        const bw = num(p.border, 6), r = num(p.radius), c1 = col(p.c1), c2 = col(p.c2);
        const grad = p.anim === 'spin' ? `conic-gradient(from var(--a), ${c1}, ${c2}, ${c1})` : `linear-gradient(135deg, ${c1}, ${c2})`;
        let frame = '';
        if (p.style === 'corners') {
          const L = num(p.corner, 22) + '%';
          frame = ['tl', 'tr', 'bl', 'br'].map(k => `<i class="cn ${k}" style="width:${L};height:${L};border-width:${bw}px;border-color:${k[1] === 'l' ? c1 : c2};border-${k[0] === 't' ? 'top' : 'bottom'}-${k[1] === 'l' ? 'left' : 'right'}-radius:${r}px"></i>`).join('');
        } else if (p.style === 'double') {
          frame = `<div class="cam-ring" style="padding:${bw}px;border-radius:${r}px;background:${grad}"></div>
            <div class="cam-ring" style="inset:${bw * 2.2}px;padding:${Math.max(1, bw / 2.5)}px;border-radius:${Math.max(0, r - bw * 2)}px;background:${grad};opacity:.6"></div>`;
        } else if (p.style === 'minimal') {
          frame = `<div style="position:absolute;inset:0;border:${bw}px solid ${c1};border-radius:${r}px"></div>`;
        } else {
          frame = `<div class="cam-ring" style="padding:${bw}px;border-radius:${r}px;background:${grad}"></div>`;
        }
        const tag = p.tag && p.tagPos !== 'none'
          ? `<div class="cam-tag ${p.tagPos === 'top' ? 'top' : ''}" style="background:linear-gradient(90deg,${c1},${c2});color:${col(p.tagColor)};font-family:${font(p.font)};border-radius:${Math.min(r, 12)}px">${esc(p.tag)}</div>` : '';
        return `<div class="cam anim-${esc(p.anim)}" style="--glow:${num(p.glow)}px;--c1:${c1}"><div class="cam-glow">${frame}</div>${tag}</div>`;
      }
      case 'text': {
        const bgA = num(p.bgOpacity) / 100;
        const stroke = num(p.stroke) ? `-webkit-text-stroke:${num(p.stroke)}px ${col(p.strokeColor)};paint-order:stroke fill;` : '';
        return `<div class="txt anim-${esc(p.anim)}" style="justify-content:${{ left: 'flex-start', right: 'flex-end' }[p.align] || 'center'};text-align:${esc(p.align)};font-family:${font(p.font)};font-weight:${esc(p.weight || 700)};font-size:${num(p.size, 60)}px;letter-spacing:${num(p.spacing)}px;${p.upper ? 'text-transform:uppercase;' : ''}${num(p.glow) ? `filter:drop-shadow(0 0 ${num(p.glow)}px ${rgba(p.c2 || p.c1, .75)});` : ''}">
          <span data-t="${esc(p.text)}" style="${gradText(p.c1, p.c2)}${stroke}${bgA ? `background-color:${rgba(p.bg, bgA)};padding:.1em .4em;border-radius:.25em;-webkit-box-decoration-break:clone;box-decoration-break:clone;` : ''}">${esc(p.text)}</span></div>`;
      }
      case 'goal': {
        const t = Math.max(1, num(p.target, 1)), c = Math.max(0, num(p.current));
        const pct = Math.min(100, c / t * 100), fs = Math.max(12, Math.round(H * (p.style === 'thin' ? .32 : .27)));
        const fill = `linear-gradient(90deg,${col(p.c1)},${col(p.c2)})`;
        let bar;
        if (p.style === 'segments') {
          const n = 10;
          bar = `<div class="goal-seg">${Array.from({ length: n }, (_, i) => `<i style="border-radius:${num(p.radius) / 2}px;background:${(i + 1) / n * 100 <= pct + .001 ? fill : col(p.track)}"></i>`).join('')}</div>`;
        } else {
          bar = `<div class="goal-track${p.style === 'thin' ? ' thin' : ''}" style="background:${col(p.track)};border-radius:${num(p.radius)}px">
            <div class="goal-fill" style="width:${pct}%;background:${fill};border-radius:${num(p.radius)}px;box-shadow:0 0 18px ${rgba(p.c1, .45)}"></div></div>`;
        }
        return `<div class="goal" style="font-family:${font(p.font)};color:${col(p.textColor)};font-size:${fs}px">
          <div class="goal-head"><span>${esc(p.label)}</span><span>${p.pct ? Math.floor(pct) + ' %' : `${c} / ${t}`}</span></div>${bar}</div>`;
      }
      case 'alert': {
        if (ctx.mode === 'overlay' && !ctx.alert) return '';
        const a = ctx.alert || { kind: 'follow', name: 'MaxMustermann', amount: 25 };
        const [kicker, key] = ALERT_KINDS[a.kind] || ALERT_KINDS.follow;
        const sub = String(p[key] || '').replace(/\{name\}/g, a.name).replace(/\{amount\}/g, a.amount ?? '');
        const img = media(p.image) ? `<img class="alert-img" alt="" src="${esc(p.image)}" style="height:${Math.round(H * (p.layout === 'banner' ? .8 : .42))}px">` : '';
        const bg = p.layout === 'minimal' ? 'transparent' : `linear-gradient(135deg,${rgba(p.c1, .96)},${rgba(p.c2, .96)})`;
        const shadow = p.layout === 'minimal' ? 'none' : `0 20px 60px rgba(0,0,0,.45), 0 0 40px ${rgba(p.c1, .35)}`;
        const tc = p.layout === 'minimal' ? col(p.c1) : col(p.textColor);
        return `<div class="alert lay-${esc(p.layout)} st-${esc(p.style)} ${ctx.alert ? 'show' : 'ghost'}" style="--dur:${num(p.duration, 6)}s;font-family:${font(p.font)};color:${tc}">
          <div class="alert-card" style="background:${bg};box-shadow:${shadow}">${img}
            <div class="alert-text"><div class="alert-kicker" style="font-size:${Math.round(H * .1)}px">${kicker}</div>
            <div class="alert-name" style="font-size:${Math.round(H * (p.layout === 'banner' ? .3 : .24))}px;${p.layout === 'minimal' ? `filter:drop-shadow(0 0 18px ${rgba(p.c1, .7)});` : ''}">${esc(a.name)}</div>
            <div class="alert-sub" style="font-size:${Math.round(H * .12)}px">${esc(sub)}</div></div>
          </div></div>`;
      }
      case 'timer': {
        const v = timerValue(p, ctx), size = num(p.size, 90);
        return `<div class="timer" style="font-family:${font(p.font)}">
          ${p.label && v !== null ? `<div class="timer-label" style="font-size:${Math.round(size * .26)}px;color:${col(p.c1)}">${esc(p.label)}</div>` : ''}
          <div class="timer-val" style="font-size:${v === null ? Math.round(size * .6) : size}px;${gradText(p.c1, p.c2)}">${esc(v === null ? p.doneText : v)}</div></div>`;
      }
      case 'chat': {
        let msgs = ctx.mode === 'editor' ? DEMO_CHAT : (ctx.chat || []);
        const now = ctx.now || Date.now();
        if (p.fade && ctx.mode !== 'editor') msgs = msgs.filter(m => now - m.t < 45000);
        msgs = msgs.slice(-Math.max(1, num(p.max, 12)));
        const st = p.style === 'bubbles' ? `background:${rgba(p.msgBg, .14)};border-radius:${Math.max(10, num(p.radius))}px;` :
          p.style === 'cards' ? `background:${rgba(p.msgBg, .07)};border-left:3px solid ${rgba(p.msgBg, .7)};border-radius:${Math.min(8, num(p.radius))}px;` : '';
        return `<div class="chat st-${esc(p.style)}" style="font-family:${font(p.font)};font-size:${num(p.fontSize, 22)}px;color:${col(p.textColor)};background:${rgba(p.bg, num(p.bgOpacity) / 100)};border-radius:${num(p.radius)}px">
          ${msgs.map(m => `<div class="msg${now - m.t < 700 ? ' new' : ''}" style="${st}"><b style="color:${/^#[0-9a-f]{6}$/i.test(m.color || '') ? m.color : nameColor(m.name)};${p.upper ? 'text-transform:uppercase;' : ''}">${esc(m.name)}</b> <span>${esc(m.text)}</span></div>`).join('')}</div>`;
      }
      case 'socials': {
        const items = parseSocials(p.list), size = num(p.size, 28), n = items.length || 1, every = num(p.every, 4);
        const item = (it, i) => `<div class="so-item"${p.layout === 'cycle' ? ` style="animation:so-${w.id} ${n * every}s ${i * every}s infinite both"` : ''}>
          <svg viewBox="0 0 24 24" style="width:${size * 1.1}px;height:${size * 1.1}px;color:${col(p.iconColor)}" aria-hidden="true">${it.icon}</svg><span>${esc(it.text)}</span></div>`;
        const a = (100 / n * .15).toFixed(2), b = (100 / n * .85).toFixed(2), c = (100 / n).toFixed(2);
        const kf = p.layout === 'cycle' ? `<style>@keyframes so-${w.id}{0%{opacity:0;transform:translateY(40%)}${a}%{opacity:1;transform:none}${b}%{opacity:1;transform:none}${c}%{opacity:0;transform:translateY(-40%)}100%{opacity:0}}</style>` : '';
        return `${kf}<div class="socials lay-${esc(p.layout)}" style="font-family:${font(p.font)};font-size:${size}px;color:${col(p.textColor)};background:${rgba(p.bg, num(p.bgOpacity) / 100)};border-radius:${num(p.radius)}px">${items.map(item).join('')}</div>`;
      }
      case 'music': {
        const cover = media(p.cover) ? `<img alt="" src="${esc(p.cover)}">` : `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>`;
        const bars = p.bars ? `<div class="eq">${[0, 1, 2, 3, 4].map(i => `<i style="background:${col(p.c1)};animation-delay:-${(i * .37).toFixed(2)}s"></i>`).join('')}</div>` : '';
        return `<div class="music" style="font-family:${font(p.font)};background:${rgba(p.bg, num(p.bgOpacity) / 100)};border-radius:${num(p.radius)}px;--h:${H}px">
          <div class="mu-cover" style="border-radius:${Math.min(num(p.radius), 14)}px;color:${col(p.c1)};background:${rgba(p.c2, .25)}">${cover}</div>
          <div class="mu-text"><div class="mu-label" style="color:${col(p.c2)}">${esc(p.label)}</div><div class="mu-title" style="color:${col(p.c1)}">${esc(p.title)}</div><div class="mu-artist" style="color:${col(p.c2)}">${esc(p.artist)}</div></div>${bars}</div>`;
      }
      case 'fx':
        return `<canvas class="fx" width="${Math.round(w.w)}" height="${Math.round(w.h)}" data-kind="${esc(p.kind)}" data-count="${num(p.count, 80)}" data-speed="${num(p.speed, 50)}" data-size="${num(p.size, 50)}" data-c1="${col(p.c1)}" data-c2="${col(p.c2)}"></canvas>`;
      case 'box':
        return `<div class="box" style="background:linear-gradient(${num(p.angle)}deg,${rgba(p.c1, num(p.opacity) / 100)},${rgba(p.c2, num(p.opacity) / 100)});border-radius:${num(p.radius)}px;border:${num(p.border)}px solid ${col(p.borderColor)};${num(p.blur) ? `backdrop-filter:blur(${num(p.blur)}px);` : ''}">${PATTERNS[p.pattern] ? `<div class="pat" style="${PATTERNS[p.pattern]}border-radius:${num(p.radius)}px"></div>` : ''}</div>`;
      case 'image':
        if (!media(p.src)) return ctx.mode === 'editor' ? '<div class="img-empty">Bild wählen →</div>' : '';
        return `<img class="img anim-${esc(p.anim)}" alt="" src="${esc(p.src)}" style="object-fit:${p.fit === 'cover' ? 'cover' : 'contain'};border-radius:${num(p.radius)}px;${num(p.glow) ? `filter:drop-shadow(0 0 ${num(p.glow)}px ${col(p.glowColor)})` : ''}">`;
      case 'video':
        if (!media(p.src)) return ctx.mode === 'editor' ? '<div class="img-empty">Video wählen →</div>' : '';
        return `<video class="img" src="${esc(p.src)}" autoplay muted loop playsinline style="object-fit:${p.fit === 'contain' ? 'contain' : 'cover'};border-radius:${num(p.radius)}px"></video>`;
      case 'ticker': {
        const size = num(p.size, 30), sep = esc(p.sep || '✦');
        const unit = `<span class="tk-item">${esc(p.text)}&nbsp;&nbsp;${sep}&nbsp;&nbsp;</span>`;
        const unitW = (String(p.text).length + 6) * size * .6, reps = Math.max(2, Math.ceil(w.w / unitW) + 1);
        const half = unit.repeat(reps), dur = (unitW * reps) / Math.max(10, num(p.speed, 100));
        return `<div class="ticker" style="background:${rgba(p.bg, num(p.bgOpacity) / 100)};font-family:${font(p.font)};font-size:${size}px;color:${col(p.color)}">
          <div class="tk-track" style="animation-duration:${dur.toFixed(2)}s">${half}${half}</div></div>`;
      }
    }
    return '';
  }

  // ctx: { mode: 'editor' | 'overlay', alert, chat, timer, now }
  function render(w, ctx) {
    fillDefaults(w);
    const p = w.p, sh = num(p._shadow);
    return `<div class="in" style="opacity:${num(p._op, 100) / 100};rotate:${num(p._rot)}deg;${sh ? `filter:drop-shadow(0 ${sh / 3}px ${sh}px rgba(0,0,0,.7));` : ''}">${inner(w, ctx)}</div>`;
  }

  /* ---------- Partikel-Effekte ---------- */
  const fxState = new WeakMap();
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function fxInit(c) {
    const d = c.dataset, W = c.width, H = c.height, n = Math.min(400, num(d.count, 80));
    const sp = num(d.speed, 50) / 50, sz = num(d.size, 50) / 50, kind = d.kind;
    const parts = Array.from({ length: n }, () => fxSpawn(kind, W, H, sp, sz, true, d));
    return { kind, W, H, sp, sz, parts, d, last: 0 };
  }
  function fxSpawn(kind, W, H, sp, sz, first, d) {
    const r = Math.random, c = r() < .5 ? d.c1 : d.c2;
    const p = { x: r() * W, y: first ? r() * H : -20, vx: 0, vy: 0, c, ph: r() * 6.28, life: 0 };
    switch (kind) {
      case 'snow': Object.assign(p, { s: (1.5 + r() * 3.5) * sz, vy: (20 + r() * 40) * sp, vx: 0 }); break;
      case 'rain': Object.assign(p, { s: (10 + r() * 18) * sz, vy: (600 + r() * 300) * sp, vx: -60 * sp }); break;
      case 'embers': Object.assign(p, { y: first ? r() * H : H + 10, s: (1.2 + r() * 3) * sz, vy: -(25 + r() * 60) * sp, vx: 0 }); break;
      case 'bubbles': Object.assign(p, { y: first ? r() * H : H + 30, s: (4 + r() * 14) * sz, vy: -(20 + r() * 40) * sp, vx: 0 }); break;
      case 'hearts': Object.assign(p, { y: first ? r() * H : H + 30, s: (12 + r() * 22) * sz, vy: -(30 + r() * 50) * sp, vx: 0 }); break;
      case 'confetti': Object.assign(p, { s: (6 + r() * 8) * sz, vy: (60 + r() * 90) * sp, vx: (r() - .5) * 40, rot: r() * 6.28, vr: (r() - .5) * 8, hue: Math.floor(r() * 360), useHue: r() < .5 }); break;
      case 'stars': Object.assign(p, { s: (.6 + r() * 1.8) * sz, tw: .5 + r() * 2 }); break;
      case 'sparkles': Object.assign(p, { s: (5 + r() * 12) * sz, max: .8 + r() * 1.6, life: first ? r() * 2 : 0 }); break;
      case 'matrix': Object.assign(p, { x: Math.floor(r() * (W / (16 * sz))) * 16 * sz, s: 16 * sz, vy: (80 + r() * 160) * sp, ch: '' }); break;
    }
    return p;
  }
  function fxStep(c, st, dt, t) {
    const g = c.getContext('2d'), { W, H, kind, sp, sz, d } = st;
    g.clearRect(0, 0, W, H);
    g.globalCompositeOperation = kind === 'embers' || kind === 'sparkles' ? 'lighter' : 'source-over';
    for (let i = 0; i < st.parts.length; i++) {
      let p = st.parts[i];
      p.life += dt;
      if (kind === 'stars') {
        g.globalAlpha = .35 + .65 * Math.abs(Math.sin(t * p.tw + p.ph));
        g.fillStyle = p.c; g.beginPath(); g.arc(p.x, p.y, p.s, 0, 6.28); g.fill(); continue;
      }
      if (kind === 'sparkles') {
        const k = p.life / p.max;
        if (k >= 1) { st.parts[i] = fxSpawn(kind, W, H, sp, sz, false, d); st.parts[i].y = Math.random() * H; continue; }
        const s = p.s * Math.sin(k * Math.PI);
        g.globalAlpha = Math.sin(k * Math.PI); g.fillStyle = p.c; g.beginPath();
        g.moveTo(p.x, p.y - s); g.quadraticCurveTo(p.x, p.y, p.x + s, p.y); g.quadraticCurveTo(p.x, p.y, p.x, p.y + s);
        g.quadraticCurveTo(p.x, p.y, p.x - s, p.y); g.quadraticCurveTo(p.x, p.y, p.x, p.y - s); g.fill(); continue;
      }
      const sway = kind === 'snow' || kind === 'bubbles' || kind === 'hearts' || kind === 'embers' ? Math.sin(t * 1.3 + p.ph) * 20 * sp : 0;
      p.x += (p.vx + sway) * dt; p.y += p.vy * dt;
      if (p.y > H + 40 || p.y < -60 || p.x < -60 || p.x > W + 60) { st.parts[i] = fxSpawn(kind, W, H, sp, sz, false, d); continue; }
      g.globalAlpha = 1;
      switch (kind) {
        case 'snow': g.globalAlpha = .85; g.fillStyle = p.c; g.beginPath(); g.arc(p.x, p.y, p.s, 0, 6.28); g.fill(); break;
        case 'rain': g.globalAlpha = .55; g.strokeStyle = p.c; g.lineWidth = 1.5 * sz; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x + p.vx * .03, p.y + p.s); g.stroke(); break;
        case 'embers': {
          g.globalAlpha = Math.max(0, Math.min(1, p.y / H)) * (.6 + .4 * Math.sin(t * 8 + p.ph));
          const gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.s * 4);
          gr.addColorStop(0, p.c); gr.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = gr; g.beginPath(); g.arc(p.x, p.y, p.s * 4, 0, 6.28); g.fill(); break;
        }
        case 'bubbles': g.globalAlpha = .55; g.strokeStyle = p.c; g.lineWidth = 1.5; g.beginPath(); g.arc(p.x, p.y, p.s, 0, 6.28); g.stroke();
          g.globalAlpha = .35; g.beginPath(); g.arc(p.x - p.s * .35, p.y - p.s * .35, p.s * .2, 0, 6.28); g.fillStyle = p.c; g.fill(); break;
        case 'hearts': g.globalAlpha = Math.max(0, Math.min(1, p.y / H + .1)); g.fillStyle = p.c; g.font = `${p.s}px sans-serif`; g.fillText('♥', p.x, p.y); break;
        case 'confetti': p.rot += p.vr * dt; g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.scale(1, Math.cos(t * 4 + p.ph));
          g.fillStyle = p.useHue ? `hsl(${p.hue} 90% 60%)` : p.c; g.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); g.restore(); break;
        case 'matrix': {
          if (!p.ch || Math.random() < .08) p.ch = String.fromCharCode(48 + Math.floor(Math.random() * 10));
          g.font = `700 ${p.s}px monospace`;
          for (let k = 0; k < 8; k++) { g.globalAlpha = (1 - k / 8) * .9; g.fillStyle = k ? p.c : d.c1; g.fillText(k ? String((Math.floor(p.y / p.s) + k * 7) % 10) : p.ch, p.x, p.y - k * p.s); }
          break;
        }
      }
    }
    g.globalAlpha = 1;
  }
  let fxLast = 0;
  function fxLoop(now) {
    const dt = Math.min(.05, (now - (fxLast || now)) / 1000); fxLast = now;
    document.querySelectorAll('canvas.fx').forEach(c => {
      let st = fxState.get(c);
      if (!st) { st = fxInit(c); fxState.set(c, st); if (reduced) fxStep(c, st, 0, 0); }
      if (!reduced) fxStep(c, st, dt, now / 1000);
    });
    requestAnimationFrame(fxLoop);
  }
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(fxLoop);

  /* ---------- Sounds ---------- */
  const SOUNDS = [['builtin:chime', 'Klang'], ['builtin:retro', 'Retro'], ['builtin:bass', 'Bass-Drop'], ['builtin:sparkle', 'Glitzer'], ['builtin:whoosh', 'Whoosh'], ['none', 'Kein Sound']];
  let ac = null;
  function playSound(spec, vol) {
    vol = Math.max(0, Math.min(1, num(vol, 60) / 100));
    if (!spec || spec === 'none' || !vol) return;
    if (media(spec)) { try { const a = new Audio(spec); a.volume = vol; a.play().catch(() => {}); } catch { } return; }
    try {
      ac = ac || new AudioContext();
      const tone = (f, t0, dur, type = 'triangle', g0 = .25, f2) => {
        const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + t0;
        o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(g0 * vol, t + .015); g.gain.exponentialRampToValueAtTime(.0008, t + dur);
        o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur + .05);
      };
      if (spec === 'builtin:retro') [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * .07, .18, 'square', .12));
      else if (spec === 'builtin:bass') { tone(160, 0, .9, 'sine', .5, 40); tone(1200, 0, .2, 'triangle', .12); }
      else if (spec === 'builtin:sparkle') [1568, 2093, 2637, 3136, 2637, 3520].forEach((f, i) => tone(f, i * .05, .25, 'sine', .14));
      else if (spec === 'builtin:whoosh') {
        const len = ac.sampleRate * .6, buf = ac.createBuffer(1, len, ac.sampleRate), ch = buf.getChannelData(0);
        for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * i / len);
        const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
        f.type = 'bandpass'; f.frequency.setValueAtTime(300, ac.currentTime); f.frequency.exponentialRampToValueAtTime(3000, ac.currentTime + .5);
        g.gain.value = .6 * vol; s.buffer = buf; s.connect(f).connect(g).connect(ac.destination); s.start();
      } else [660, 880, 1320].forEach((f, i) => tone(f, i * .09, .5));
    } catch { /* Ton ist optional */ }
  }

  /* ---------- Designs ---------- */
  function uid() { return Math.random().toString(36).slice(2, 10); }
  function makeWidget(type, x, y, over) {
    const T = TYPES[type];
    return { id: uid(), type, x, y, w: T.w, h: T.h, hidden: false, p: { ...T.props, ...(over || {}) } };
  }
  const PACKS = {
    mono:   { name: 'Mono', tag: 'Schwarz-Weiß, clean', c1: '#ffffff', c2: '#8f8f8f', bg1: '#050505', bg2: '#171717', text: '#ffffff', ink: '#0a0a0a', font: 'Unbounded', body: 'Geist', cam: 'corners', anim: 'none', glow: 0, k: 1, textAnim: 'none', chat: 'cards', goal: 'thin', alert: 'card', alertAnim: 'slide', fx: 'stars', pattern: 'grid' },
    neon:   { name: 'Neon', tag: 'Gaming, Shooter', c1: '#00e5ff', c2: '#ff2bd6', bg1: '#05030f', bg2: '#1c0633', text: '#ffffff', ink: '#05030f', font: 'Orbitron', body: 'Rubik', cam: 'ring', anim: 'spin', glow: 26, k: 1, textAnim: 'flicker', chat: 'plain', goal: 'bar', alert: 'card', alertAnim: 'pop', fx: 'sparkles', pattern: 'grid' },
    cyber:  { name: 'Cyber', tag: 'Sci-Fi, Tech', c1: '#fcee0a', c2: '#00f0ff', bg1: '#060606', bg2: '#141400', text: '#ffffff', ink: '#060606', font: 'Russo One', body: 'Space Mono', cam: 'corners', anim: 'none', glow: 14, k: 1, textAnim: 'glitch', chat: 'cards', goal: 'segments', alert: 'banner', alertAnim: 'glitch', fx: 'matrix', pattern: 'lines' },
    esport: { name: 'Esports', tag: 'Turniere, Ranked', c1: '#ff2d55', c2: '#2d7dff', bg1: '#07090f', bg2: '#121a2e', text: '#ffffff', ink: '#ffffff', font: 'Anton', body: 'Geist', cam: 'minimal', anim: 'none', glow: 0, k: 1.2, textAnim: 'none', chat: 'cards', goal: 'segments', alert: 'banner', alertAnim: 'slide', fx: null, pattern: 'lines' },
    sunset: { name: 'Sunset', tag: 'Chill, Just Chatting', c1: '#ffb347', c2: '#ff3d77', bg1: '#190812', bg2: '#3d0f26', text: '#ffffff', ink: '#190812', font: 'Bebas Neue', body: 'Poppins', cam: 'ring', anim: 'pulse', glow: 30, k: 1.25, textAnim: 'float', chat: 'bubbles', goal: 'bar', alert: 'card', alertAnim: 'pop', fx: 'embers', pattern: 'none' },
    retro:  { name: 'Retro', tag: 'Pixel, Arcade', c1: '#39ff14', c2: '#ffd400', bg1: '#040904', bg2: '#0f220c', text: '#ffffff', ink: '#040904', font: 'Press Start 2P', body: 'VT323', cam: 'double', anim: 'rainbow', glow: 18, k: .62, textAnim: 'shine', chat: 'plain', goal: 'segments', alert: 'card', alertAnim: 'drop', fx: 'stars', pattern: 'dots' },
    kawaii: { name: 'Kawaii', tag: 'Cute, Pastell, VTuber', c1: '#ffb6e1', c2: '#b8a9ff', bg1: '#2a1830', bg2: '#45264f', text: '#ffffff', ink: '#2a1830', font: 'Pacifico', body: 'Poppins', cam: 'ring', anim: 'pulse', glow: 22, k: .9, textAnim: 'float', chat: 'bubbles', goal: 'bar', alert: 'card', alertAnim: 'pop', fx: 'hearts', pattern: 'dots' },
    horror: { name: 'Horror', tag: 'Horror, Survival', c1: '#ff1a1a', c2: '#5c0000', bg1: '#050000', bg2: '#1a0303', text: '#f2e6e6', ink: '#ffffff', font: 'Creepster', body: 'Geist', cam: 'double', anim: 'pulse', glow: 28, k: 1.1, textAnim: 'flicker', chat: 'plain', goal: 'thin', alert: 'minimal', alertAnim: 'drop', fx: 'embers', pattern: 'noise' },
    ocean:  { name: 'Ocean', tag: 'Ruhig, Kreativ', c1: '#5ee7ff', c2: '#2f6bff', bg1: '#021526', bg2: '#05325a', text: '#ffffff', ink: '#021526', font: 'Syne', body: 'Geist', cam: 'ring', anim: 'none', glow: 20, k: 1, textAnim: 'float', chat: 'bubbles', goal: 'bar', alert: 'card', alertAnim: 'slide', fx: 'bubbles', pattern: 'none' },
    gold:   { name: 'Luxus', tag: 'Edel, Casino, Talk', c1: '#f5d78e', c2: '#b8862b', bg1: '#0b0906', bg2: '#1d160b', text: '#fff7e6', ink: '#0b0906', font: 'Cinzel', body: 'Geist', cam: 'double', anim: 'none', glow: 16, k: .95, textAnim: 'shine', chat: 'cards', goal: 'thin', alert: 'card', alertAnim: 'pop', fx: 'sparkles', pattern: 'none' },
    cozy:   { name: 'Cozy', tag: 'Lofi, Lernen, Malen', c1: '#f2d3a8', c2: '#c98d5b', bg1: '#1b130d', bg2: '#2b1e14', text: '#fff5e8', ink: '#1b130d', font: 'Caveat', body: 'Poppins', cam: 'minimal', anim: 'none', glow: 0, k: 1.3, textAnim: 'none', chat: 'bubbles', goal: 'bar', alert: 'card', alertAnim: 'slide', fx: 'snow', pattern: 'noise' },
    comic:  { name: 'Comic', tag: 'Fun, Variety', c1: '#ffe600', c2: '#ff4d00', bg1: '#1b1bff', bg2: '#5a00d6', text: '#ffffff', ink: '#000000', font: 'Bangers', body: 'Poppins', cam: 'minimal', anim: 'none', glow: 0, k: 1.3, textAnim: 'pulse', chat: 'cards', goal: 'bar', alert: 'card', alertAnim: 'pop', fx: 'confetti', pattern: 'dots' }
  };
  function makePack(k) {
    const P = PACKS[k];
    const { c1, c2, bg1, bg2, font: f, body, k: fs } = P;
    const W = (type, x, y, w, h, over) => ({ ...makeWidget(type, x, y, over), w, h });
    const bg = () => ({ ...W('box', 0, 0, 1920, 1080, { c1: bg1, c2: bg2, opacity: 100, radius: 0, angle: 135, pattern: P.pattern }), locked: true });
    const fx = () => P.fx ? [{ ...W('fx', 0, 0, 1920, 1080, { kind: P.fx, c1, c2, count: P.fx === 'matrix' ? 60 : P.fx === 'stars' ? 160 : 70, speed: 40, size: 50 }), locked: true }] : [];
    const title = (text, y, size) => W('text', 120, y, 1680, Math.round(size * 1.5), { text, font: f, size: Math.round(size * fs), c1, c2, glow: P.glow ? 20 : 0, spacing: 4, anim: P.textAnim, weight: '900' });
    const sub = (text, y) => W('text', 160, y, 1600, 90, { text, font: body, size: Math.round(44 * (fs > 1.15 ? 1.1 : 1)), c1: P.text, c2: P.text, glow: 0, spacing: 1, weight: '500' });
    const ticker = () => W('ticker', 0, 1016, 1920, 64, { font: body, size: 28, color: c1, bg: bg1, bgOpacity: 85 });
    const chat = (x, y, w, h) => W('chat', x, y, w, h, { style: P.chat, font: body, bg: bg1, bgOpacity: 55, msgBg: c1, textColor: '#ffffff' });
    const socials = (x, y, w, h, layout) => W('socials', x, y, w, h, { layout, font: body, size: 26, iconColor: c1, textColor: P.text, bg: bg1, bgOpacity: layout === 'cycle' ? 70 : 0 });
    const cam = (x, y) => W('cam', x, y, 480, 270, { style: P.cam, c1, c2, anim: P.anim, font: f, glow: P.glow, tagColor: P.ink });
    return [
      { id: uid(), name: 'Startet gleich', widgets: [bg(), ...fx(), title('STREAM STARTET GLEICH', 270, 104), sub('Hol dir was zu trinken, gleich geht es los', 450),
        W('timer', 660, 560, 600, 220, { font: f, c1, c2, size: Math.round(110 * fs), label: 'Start in' }), socials(510, 900, 900, 60, 'row'), ticker()] },
      { id: uid(), name: 'Live', widgets: [cam(40, 770),
        W('goal', 40, 40, 560, 96, { style: P.goal, font: body, c1, c2, track: bg2, textColor: P.text }),
        socials(560, 975, 460, 64, 'cycle'),
        chat(1480, 300, 400, 580),
        W('alert', 580, 60, 760, 240, { layout: P.alert, style: P.alertAnim, font: f, c1, c2, textColor: P.ink })] },
      { id: uid(), name: 'Pause', widgets: [bg(), ...fx(), title('KURZE PAUSE', 300, 140), sub('Bin gleich zurück, nicht weggehen', 540),
        W('music', 120, 820, 520, 110, { font: body, c1: P.text, c2: c1, bg: bg2, bgOpacity: 80 }), chat(1480, 120, 400, 560), ticker()] },
      { id: uid(), name: 'Ende', widgets: [bg(), ...fx(), title('DANKE FÜRS ZUSCHAUEN', 320, 104), sub('Bis zum nächsten Stream', 520), socials(510, 680, 900, 60, 'row'), ticker()] }
    ];
  }

  // Importierte Pakete säubern: nur bekannte Bausteine und Werte übernehmen
  function fillDefaults(w) {
    const T = TYPES[w.type]; if (!T) return w;
    w.p = w.p || {};
    for (const k in T.props) if (w.p[k] === undefined) w.p[k] = T.props[k];
    return w;
  }
  function sanitizeScenes(scenes) {
    if (!Array.isArray(scenes)) return [];
    return scenes.slice(0, 30).map(s => ({
      id: uid(), name: String(s && s.name || 'Szene').slice(0, 40),
      widgets: (Array.isArray(s && s.widgets) ? s.widgets : []).filter(w => w && TYPES[w.type]).slice(0, 150).map(w => {
        const T = TYPES[w.type], p = {};
        for (const k in T.props) {
          const d = T.props[k], v = w.p ? w.p[k] : undefined;
          p[k] = typeof d === 'number' ? (Number.isFinite(+v) ? +v : d) : typeof d === 'boolean' ? (typeof v === 'boolean' ? v : d) : (typeof v === 'string' ? v.slice(0, 2000) : d);
        }
        const n = (v, d) => Number.isFinite(+v) ? Math.round(+v) : d;
        const o = { id: uid(), type: w.type, x: n(w.x, 0), y: n(w.y, 0), w: Math.max(20, n(w.w, T.w)), h: Math.max(20, n(w.h, T.h)), hidden: !!w.hidden, p };
        if (w.locked) o.locked = true;
        if (typeof w.name === 'string' && w.name.trim()) o.name = w.name.trim().slice(0, 40);
        return o;
      })
    }));
  }

  window.OW = { TYPES, FONTS, FONT_URL, PACKS, ALERT_KINDS, SOUNDS, render, makeWidget, makePack, sanitizeScenes, fillDefaults, uid, rgba, timerValue, setAssets, playSound, media, esc };
})();
