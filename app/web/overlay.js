// Läuft in OBS als Browser-Quelle. Zeigt die Live-Szene und reagiert auf Chat und Alerts.
(function () {
  const stage = document.getElementById('stage');
  const params = new URLSearchParams(location.search);
  const pinned = params.get('scene');
  let S = null, chat = [], alert = null, alertQueue = [], alertTimer = 0;
  let channel = '';

  const scene = () => S && (S.scenes.find(s => s.id === (pinned || S.live)) || S.scenes[0]);
  const ctx = () => ({ mode: 'overlay', alert, chat, timer: S && S.timer, now: Date.now() });

  function fit() {
    const k = Math.min(innerWidth / 1920, innerHeight / 1080);
    stage.style.transform = `scale(${k})`;
  }
  addEventListener('resize', fit); fit();

  function renderAll() {
    const sc = scene();
    stage.innerHTML = '';
    if (!sc) return;
    sc.widgets.forEach((w, i) => {
      if (w.hidden) return;
      const el = document.createElement('div');
      el.className = 'w'; el.dataset.id = w.id; el.dataset.type = w.type;
      el.style.cssText = `left:${w.x}px;top:${w.y}px;width:${w.w}px;height:${w.h}px;z-index:${i + 1}`;
      el.innerHTML = OW.render(w, ctx());
      stage.appendChild(el);
    });
  }
  function renderType(type) {
    const sc = scene(); if (!sc) return;
    const c = ctx();
    stage.querySelectorAll(`.w[data-type="${type}"]`).forEach(el => {
      const w = sc.widgets.find(x => x.id === el.dataset.id);
      if (w) el.innerHTML = OW.render(w, c);
    });
  }

  // Countdown und Uhr jede Sekunde aktualisieren, ausgeblendete Chat-Nachrichten entfernen
  let lastSec = 0;
  setInterval(() => {
    const s = Math.floor(Date.now() / 1000);
    if (s === lastSec) return; lastSec = s;
    renderType('timer');
    if (s % 5 === 0) renderType('chat');
  }, 200);

  /* ---------- Alerts ---------- */
  function alertWidget() { const sc = scene(); return sc && sc.widgets.find(w => w.type === 'alert' && !w.hidden); }
  function pushAlert(a) {
    alertQueue.push({ kind: a.kind in OW.ALERT_KINDS ? a.kind : 'follow', name: String(a.name || 'Jemand').slice(0, 40), amount: a.amount });
    if (!alert) nextAlert();
  }
  function nextAlert() {
    clearTimeout(alertTimer);
    alert = alertQueue.shift() || null;
    renderType('alert');
    if (!alert) return;
    const w = alertWidget();
    if (w && w.p.sound) chime(w.p.volume / 100, alert.kind);
    alertTimer = setTimeout(() => { alert = null; renderType('alert'); setTimeout(nextAlert, 400); }, (w ? w.p.duration : 6) * 1000);
  }
  let ac = null;
  function chime(vol, kind) {
    try {
      ac = ac || new AudioContext();
      const notes = { follow: [660, 880, 1320], sub: [523, 659, 784, 1047], raid: [392, 523, 659, 784, 1047], bits: [988, 1319, 1568] }[kind] || [660, 880];
      notes.forEach((f, i) => {
        const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * .09;
        o.type = 'triangle'; o.frequency.value = f;
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.25 * vol, t + .02); g.gain.exponentialRampToValueAtTime(.001, t + .5);
        o.connect(g).connect(ac.destination); o.start(t); o.stop(t + .55);
      });
    } catch (e) { /* Ton ist optional */ }
  }

  /* ---------- Twitch-Chat (anonym, ohne Login) ---------- */
  let ws = null, wsRetry = 0;
  function connectTwitch() {
    if (ws) { ws.onclose = null; ws.close(); ws = null; }
    if (!channel) return;
    ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443');
    ws.onopen = () => {
      wsRetry = 0;
      ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands');
      ws.send('PASS SCHMOOPIIE');
      ws.send('NICK justinfan' + Math.floor(10000 + Math.random() * 80000));
      ws.send('JOIN #' + channel);
    };
    ws.onmessage = e => String(e.data).split('\r\n').forEach(handleLine);
    ws.onclose = () => { ws = null; setTimeout(connectTwitch, Math.min(30000, 1000 * 2 ** wsRetry++)); };
  }
  function parseTags(raw) {
    const t = {};
    raw.split(';').forEach(kv => { const i = kv.indexOf('='); t[kv.slice(0, i)] = kv.slice(i + 1).replace(/\\s/g, ' ').replace(/\\:/g, ';').replace(/\\\\/g, '\\'); });
    return t;
  }
  function handleLine(line) {
    if (!line) return;
    if (line.startsWith('PING')) { ws && ws.send('PONG :tmi.twitch.tv'); return; }
    let tags = {}, rest = line;
    if (rest[0] === '@') { const sp = rest.indexOf(' '); tags = parseTags(rest.slice(1, sp)); rest = rest.slice(sp + 1); }
    const m = rest.match(/^:(\S+) (\S+)(?: (#\S+))?(?: :(.*))?$/);
    if (!m) return;
    const [, prefix, cmd, , text = ''] = m;
    const name = tags['display-name'] || prefix.split('!')[0];
    if (cmd === 'PRIVMSG') {
      const msg = text.replace(/^\u0001ACTION (.*)\u0001$/, '$1');
      chat.push({ id: tags.id || Math.random(), name, color: tags.color, text: msg, t: Date.now() });
      if (chat.length > 60) chat = chat.slice(-60);
      renderType('chat');
      if (tags.bits) pushAlert({ kind: 'bits', name, amount: tags.bits });
    } else if (cmd === 'USERNOTICE') {
      const id = tags['msg-id'];
      if (id === 'sub' || id === 'resub') pushAlert({ kind: 'sub', name });
      else if (id === 'subgift') pushAlert({ kind: 'sub', name: tags['msg-param-recipient-display-name'] || name });
      else if (id === 'raid') pushAlert({ kind: 'raid', name: tags['msg-param-displayName'] || name, amount: tags['msg-param-viewerCount'] });
    } else if (cmd === 'CLEARCHAT' || cmd === 'CLEARMSG') {
      const target = tags['target-msg-id'];
      chat = target ? chat.filter(c => c.id !== target) : (text ? chat.filter(c => c.name.toLowerCase() !== text.toLowerCase()) : []);
      renderType('chat');
    }
  }

  /* ---------- Verbindung zur App ---------- */
  const es = new EventSource('/events');
  es.addEventListener('state', e => {
    S = JSON.parse(e.data);
    if (!S) return;
    const ch = String((S.twitch && S.twitch.channel) || '').toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (ch !== channel) { channel = ch; chat = []; connectTwitch(); }
    renderAll();
  });
  es.addEventListener('alert', e => pushAlert(JSON.parse(e.data)));
})();
