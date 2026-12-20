// Crater Clash: an original turn-based tank artillery game.
// Copyright (c) 2026 Nitesh Turaga. All rights reserved.
// Plain JavaScript + canvas. No build step, no assets. Online rooms use PeerJS (loaded only when you go online).
(() => {
'use strict';

// ------------------------------------------------------------------ constants
const W = 960, H = 600, TOP = 44, BAR = 58, FLOOR = H - BAR;
const STEP = 1 / 60, VS = 8.2, WINDK = 6, TR = 11;
// match settings: each one can be a fixed choice or 'random' (rerolled every round)
const OPTS = { wind: ['off', 'calm', 'normal', 'wild'], gravity: ['moon', 'normal', 'heavy'], hills: ['flat', 'rolling', 'mountains'], edges: ['open', 'bounce', 'wrap'] };
const SET_LABEL = { wind: 'Wind', gravity: 'Gravity', hills: 'Hills', edges: 'Screen edges' };
const WIND_MAX = { off: 0, calm: 4, normal: 12, wild: 24 }, WIND_STEP = { off: 0, calm: 1, normal: 4, wild: 8 };
const GRAV = { moon: 170, normal: 380, heavy: 600 };
const STORE_KEY = 'craterclash.settings.v2';
const PEERJS_URL = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
const ROOM_PREFIX = 'craterclash-v1-';

const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
let view = 1;
// The 960x600 game frame is scaled to fit. On wide phone screens extra room on the sides,
// and on tall (portrait) screens extra room below, holds big touch controls.
const LAY = { cw: W, ch: H, ox: 0, side: null };
function resize() {
  const vv = window.visualViewport, vw = (vv && vv.width) || innerWidth, vh = (vv && vv.height) || innerHeight;
  const ar = vw / vh, base = W / H;
  LAY.cw = W; LAY.ch = H; LAY.ox = 0; LAY.side = null;
  if (ar > base * 1.15) { const cw = Math.min(Math.round(H * ar), W + 2 * 260); if (cw - W >= 200) { LAY.cw = cw; LAY.ox = (cw - W) / 2; LAY.side = 'lr'; } }
  else if (ar < base * 0.9) { const ch = Math.min(Math.round(W / ar), H + 780); if (ch - H >= 220) { LAY.ch = ch; LAY.side = 'bottom'; } }
  const s = Math.min(vw / LAY.cw, vh / LAY.ch), d = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = Math.round(LAY.cw * s * d); cv.height = Math.round(LAY.ch * s * d);
  cv.style.width = Math.round(LAY.cw * s) + 'px'; cv.style.height = Math.round(LAY.ch * s) + 'px';
  view = s * d;
}
addEventListener('resize', resize);
addEventListener('orientationchange', () => setTimeout(resize, 250));
if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);
resize();

const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const r1 = v => Math.round(v * 10) / 10;
const fin = v => typeof v === 'number' && Number.isFinite(v);
function seeded(seed) { return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

// ------------------------------------------------------------------ players and arsenal
const PL = [['Ember', '#ff5a3c'], ['Cobalt', '#3f8ee8'], ['Sunny', '#f2c230'], ['Moss', '#4cc36b'],
  ['Violet', '#a874f0'], ['Tangerine', '#ff9a3c'], ['Frost', '#4fd8d2'], ['Bubblegum', '#f06bb0']].map(([name, color]) => ({ name, color }));

// start = ammo in the starting kit (-1 means unlimited). Stock carries over between rounds.
const WEAPONS = [
  { id: 'light',   name: 'Light Shell',    kind: 'blast',   r: 20,  dmg: 30,  price: 0,   start: -1, color: '#ffe08a', desc: 'Unlimited basic shot' },
  { id: 'heavy',   name: 'Heavy Shell',    kind: 'blast',   r: 32,  dmg: 48,  price: 40,  start: 3,  color: '#ffc04d', desc: 'A bigger, harder hit' },
  { id: 'mini',    name: 'Mini Nuke',      kind: 'blast',   r: 55,  dmg: 62,  price: 120, start: 1,  color: '#9bff6b', desc: 'Wide blast', nuke: true },
  { id: 'big',     name: 'Big Nuke',       kind: 'blast',   r: 88,  dmg: 80,  price: 250, start: 0,  color: '#6bffd8', desc: 'Huge blast', nuke: true },
  { id: 'doom',    name: 'Doomsday Shell', kind: 'blast',   r: 145, dmg: 110, price: 500, start: 0,  color: '#ff4dd2', desc: 'The big one', nuke: true },
  { id: 'cluster', name: 'Cluster Bomb',   kind: 'cluster', r: 20,  dmg: 24,  price: 100, start: 1,  color: '#ff9a3c', desc: 'Splits in 6 at the top of its arc' },
  { id: 'bounce',  name: 'Bouncer',        kind: 'bounce',  r: 30,  dmg: 42,  price: 60,  start: 0,  color: '#7fd0ff', desc: 'Bounces 3 times, then blows' },
  { id: 'roll',    name: 'Roller',         kind: 'roll',    r: 34,  dmg: 46,  price: 60,  start: 0,  color: '#c9c9c9', desc: 'Rolls downhill into dips' },
  { id: 'fire',    name: 'Fire Bomb',      kind: 'fire',    r: 16,  dmg: 12,  price: 90,  start: 0,  color: '#ff6a2a', desc: 'Sets the ground on fire' },
  { id: 'mound',   name: 'Dirt Mound',     kind: 'mound',   r: 60,  dmg: 0,   price: 40,  start: 1,  color: '#b07a4a', desc: 'Piles up a hill of dirt' },
  { id: 'dig',     name: 'Dirt Digger',    kind: 'dig',     r: 70,  dmg: 6,   price: 40,  start: 1,  color: '#8a6440', desc: 'Scoops out a big hole' },
];
const CLUSTER_CHILD = { id: 'bomblet', name: 'Bomblet', kind: 'blast', r: 20, dmg: 24, color: '#ff9a3c' };
const ITEMS = [{ id: 'shield', name: 'Shield', price: 120, desc: 'Soaks up 50 damage next round' },
               { id: 'chute', name: 'Parachute', price: 60, desc: 'No damage from one fall' }];
const SHOP = WEAPONS.slice(1).map((w, k) => ({ type: 'w', wi: k + 1, id: w.id, name: w.name, price: w.price, desc: w.desc }))
  .concat(ITEMS.map(it => ({ type: 'i', id: it.id, name: it.name, price: it.price, desc: it.desc })));
const hasAmmo = n => n < 0 || n > 0;

// ------------------------------------------------------------------ sound
const sfx = (() => {
  let ac = null, master = null, nb = null, muted = false;
  function init() {
    if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); master = ac.createGain(); master.gain.value = 0.3; master.connect(ac.destination); } catch (e) { ac = null; } }
    if (ac && ac.state === 'suspended') ac.resume();
  }
  function tone(f, d, type, v, f2) {
    if (!ac || muted) return;
    const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'square'; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
    g.gain.setValueAtTime(v || 0.2, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + d + 0.02);
  }
  function noise(d, v, lp) {
    if (!ac || muted) return;
    if (!nb) { nb = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const a = nb.getChannelData(0); for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1; }
    const t = ac.currentTime, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = nb; f.type = 'lowpass'; f.frequency.setValueAtTime(lp, t); f.frequency.exponentialRampToValueAtTime(50, t + d);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
    s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + d);
  }
  return {
    init, get muted() { return muted; }, toggle() { muted = !muted; },
    fire() { tone(160, 0.18, 'sawtooth', 0.15, 60); noise(0.12, 0.2, 2000); },
    boom(r, nuke) { noise(nuke ? 1.6 : 0.5 + r / 120, nuke ? 0.9 : 0.6, nuke ? 2600 : 1600); tone(nuke ? 70 : 100, nuke ? 1.4 : 0.4, 'sine', 0.35, 30); },
    buy() { tone(660, 0.06, 'square', 0.1); setTimeout(() => tone(990, 0.08, 'square', 0.1), 60); },
    click() { tone(180, 0.05, 'square', 0.07); },
    beep(f) { tone(f || 440, 0.12, 'square', 0.1); },
    win() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.16, 'square', 0.12), i * 120)); },
  };
})();

// ------------------------------------------------------------------ shared game state (the host's copy is the truth)
const S = {
  mode: 'menu', // menu | play | roundEnd | shop | matchEnd
  slots: PL.map((p, i) => ({ kind: i < 2 ? 'human' : i < 4 ? 'bot' : 'off', owner: 'local', name: p.name })),
  rounds: 3, round: 0, wind: 0, turn: 0, turnNo: 0, phase: 'aim',
  settings: { wind: 'random', gravity: 'random', hills: 'random', edges: 'bounce' },
  cur: { wind: 'normal', gravity: 'normal', hills: 'rolling', edges: 'open' }, g: GRAV.normal,
  surf: new Float32Array(W), terrV: 0,
  tanks: [], stock: [], proj: [], booms: [], flames: [], texts: [],
  shopPending: [], roundWinner: -1, matchWinner: -1, flash: 0,
  nextId: 1, waitT: 0, endT: 0, bot: null,
};
let paused = false, showSettings = false;
function loadSettings() {
  try {
    const d = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    if (!d) return;
    for (const k of Object.keys(OPTS)) if (d.settings && (d.settings[k] === 'random' || OPTS[k].includes(d.settings[k]))) S.settings[k] = d.settings[k];
    if ([1, 3, 5, 7, 10].includes(d.rounds)) S.rounds = d.rounds;
  } catch (e) { /* storage unavailable */ }
}
function saveSettings() { try { localStorage.setItem(STORE_KEY, JSON.stringify({ settings: S.settings, rounds: S.rounds })); } catch (e) { /* ignore */ } }
function resolveSettings() {
  for (const k of Object.keys(OPTS)) { const v = S.settings[k]; S.cur[k] = v === 'random' ? OPTS[k][(Math.random() * OPTS[k].length) | 0] : v; }
  S.g = GRAV[S.cur.gravity];
}
function settingsText(o) {
  return (o.wind === 'off' ? 'no wind' : o.wind + ' wind') + ', ' + o.gravity + ' gravity, ' + o.hills + (o.hills === 'mountains' ? '' : ' hills') + ', ' + o.edges + ' edges';
}
loadSettings();

// ------------------------------------------------------------------ networking
const NET = { role: 'local', peer: null, conns: [], hostConn: null, code: '', mySlot: -1, status: '', snapT: 0, joinCode: '', lastSnapAt: 0 };
try { const q = new URLSearchParams(location.search).get('room'); if (q) NET.joinCode = q.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); } catch (e) { /* ignore */ }

function loadPeer(cb) {
  if (window.Peer) return cb();
  NET.status = 'Loading online play...';
  const s = document.createElement('script'); s.src = PEERJS_URL; s.async = true;
  s.onload = () => window.Peer ? cb() : (NET.status = 'Could not load online play.');
  s.onerror = () => { NET.status = 'Could not load online play. Check the connection and try again.'; };
  document.head.appendChild(s);
}
function genCode() { const a = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 5; i++) s += a[(Math.random() * a.length) | 0]; return s; }
function joinLink() { return location.origin + location.pathname + '?room=' + NET.code; }

let menuScreen = 'home', botCount = 2;   // home | local (local is the one-device setup)
function defaultSlots() { return PL.map((p, i) => ({ kind: i < 2 ? 'human' : i < 4 ? 'bot' : 'off', owner: 'local', name: p.name })); }
function hostRoom() {
  if (NET.role !== 'local') return;
  loadPeer(() => openHostPeer(0));
}
function enterHostLobby() {
  // online: the host plays seat 1; every other seat waits for someone to join (or for bots at Start)
  NET.savedSlots = S.slots.map(s => ({ ...s }));
  S.slots = PL.map((p, i) => ({ kind: i === 0 ? 'human' : 'off', owner: 'local', name: p.name }));
  S.mode = 'menu'; showSettings = false;
}
function humanSeats() { return S.slots.map((s, i) => s.kind === 'human' ? i : -1).filter(i => i >= 0); }
function cycleBots() { const max = 8 - humanSeats().length; botCount = botCount >= max ? 0 : botCount + 1; sfx.beep(560); }
function startOnline() {
  if (NET.role !== 'host') return;
  // clear old bots, then fill the first empty seats with the chosen number of bots
  S.slots.forEach(s => { if (s.kind === 'bot') s.kind = 'off'; });
  let n = Math.min(botCount, 8 - humanSeats().length);
  for (const s of S.slots) if (n > 0 && s.kind === 'off') { s.kind = 'bot'; s.owner = 'local'; n--; }
  if (activeSlots().length < 2) { S.slots.forEach(s => { if (s.kind === 'bot') s.kind = 'off'; }); sfx.click(); return; }
  startMatch();
}
function shareInvite() {
  const url = joinLink();
  if (navigator.share) { navigator.share({ title: 'Crater Clash', text: 'Join my Crater Clash game! Room ' + NET.code, url }).catch(() => {}); return; }
  copyLink();
}
function copyLink() {
  try { navigator.clipboard.writeText(joinLink()).then(() => { NET.status = 'Link copied. Paste it to your friends.'; }, () => { NET.status = joinLink(); }); }
  catch (e) { NET.status = joinLink(); }
}
function openHostPeer(tries) {
  const code = genCode();
  NET.status = 'Opening a room...';
  const peer = new window.Peer(ROOM_PREFIX + code);
  peer.on('open', () => { NET.role = 'host'; NET.peer = peer; NET.code = code; NET.status = ''; enterHostLobby(); sfx.beep(700); });
  peer.on('connection', conn => hostConn(conn));
  peer.on('error', e => {
    if (e && e.type === 'unavailable-id' && tries < 4) { try { peer.destroy(); } catch (x) { /* ignore */ } openHostPeer(tries + 1); return; }
    NET.status = 'Online problem: ' + ((e && e.type) || 'unknown') + '. Local play still works.';
  });
  peer.on('disconnected', () => { try { peer.reconnect(); } catch (x) { /* ignore */ } });
}
function freeSlotFor() {
  // in setup an empty seat comes first; mid-game a bot seat comes first, so the newcomer takes over a tank now
  const off = S.slots.findIndex(s => s.kind === 'off'), bot = S.slots.findIndex(s => s.kind === 'bot');
  if (S.mode === 'menu') return off >= 0 ? off : bot;
  return bot >= 0 ? bot : off;
}
function hostConn(conn) {
  conn.slot = -1; conn.terrV = -1;
  conn.on('data', d => {
    if (!d || typeof d !== 'object') return;
    if (d.t === 'hello' && conn.slot < 0) {
      const i = freeSlotFor();
      if (i < 0) { conn.send({ t: 'full' }); setTimeout(() => conn.close(), 300); return; }
      conn.slot = i;
      S.slots[i] = { kind: 'human', owner: conn.peer, name: PL[i].name };
      if (S.stock.length && !S.stock[i]) S.stock[i] = newStock();
      NET.conns.push(conn);
      conn.send({ t: 'welcome', slot: i });
      addText(W / 2, TOP + 40, S.slots[i].name + ' joined', '#fff');
      sfx.beep(820);
    } else if (conn.slot >= 0) hostMsg(conn.slot, d);
  });
  conn.on('close', () => dropConn(conn));
  conn.on('error', () => dropConn(conn));
}
function dropConn(conn) {
  const k = NET.conns.indexOf(conn); if (k >= 0) NET.conns.splice(k, 1);
  if (conn.slot >= 0 && S.slots[conn.slot].owner === conn.peer) {
    const s = S.slots[conn.slot];
    addText(W / 2, TOP + 40, s.name + ' left, a bot takes over', '#fff');
    S.slots[conn.slot] = { kind: 'bot', owner: 'local', name: s.name };
    S.shopPending = S.shopPending.filter(x => x !== conn.slot);
    if (S.mode === 'shop') { botShop(conn.slot); if (!S.shopPending.length) nextRound(); }
  }
  conn.slot = -1;
}
function hostMsg(slot, d) {
  const t = S.tanks[S.turn];
  const myTurn = S.mode === 'play' && S.phase === 'aim' && t && t.i === slot && t.alive;
  if ((d.t === 'aim' || d.t === 'fire') && myTurn) {
    if (fin(d.ang)) t.ang = clamp(d.ang, 0, 180);
    if (fin(d.pow)) t.pow = clamp(d.pow, 5, 100);
    if (fin(d.wi) && d.wi >= 0 && d.wi < WEAPONS.length && hasAmmo(S.stock[slot].ammo[d.wi])) t.wi = d.wi | 0;
    if (d.t === 'fire') fire(t);
  } else if (d.t === 'buy' && typeof d.id === 'string') buy(slot, d.id);
  else if (d.t === 'done') shopDone(slot);
}
function joinRoom() {
  if (NET.role !== 'local' || !NET.joinCode) return;
  loadPeer(() => {
    NET.status = 'Joining room ' + NET.joinCode + '...';
    const peer = new window.Peer();
    NET.peer = peer;
    peer.on('open', () => {
      const conn = peer.connect(ROOM_PREFIX + NET.joinCode, { reliable: true, serialization: 'json' });
      NET.hostConn = conn;
      conn.on('open', () => { conn.send({ t: 'hello' }); });
      conn.on('data', d => clientMsg(d));
      conn.on('close', () => leaveOnline('The host closed the room.'));
      conn.on('error', () => leaveOnline('Lost the connection to the host.'));
    });
    peer.on('error', e => { leaveOnline(e && e.type === 'peer-unavailable' ? 'No room with code ' + NET.joinCode + '. Check the code.' : 'Online problem: ' + ((e && e.type) || 'unknown') + '.'); });
  });
}
function askJoin() {
  if (NET.joinCode) { joinRoom(); return; }
  let c = null; try { c = window.prompt('Room code?'); } catch (e) { /* ignore */ }
  if (c) { NET.joinCode = c.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); if (NET.joinCode) joinRoom(); }
}
function leaveOnline(msg) {
  try { if (NET.hostConn) NET.hostConn.close(); } catch (e) { /* ignore */ }
  for (const c of NET.conns.slice()) { try { c.close(); } catch (e) { /* ignore */ } }
  try { if (NET.peer) NET.peer.destroy(); } catch (e) { /* ignore */ }
  const wasHost = NET.role === 'host';
  NET.role = 'local'; NET.peer = null; NET.hostConn = null; NET.conns = []; NET.mySlot = -1; NET.code = '';
  NET.status = msg || '';
  S.mode = 'menu'; paused = false; showSettings = false; menuScreen = 'home';
  S.slots = wasHost && NET.savedSlots ? NET.savedSlots : defaultSlots();
  NET.savedSlots = null;
  for (const s of S.slots) if (s.owner !== 'local') { s.kind = 'bot'; s.owner = 'local'; }
}
function clientMsg(d) {
  if (!d || typeof d !== 'object') return;
  if (d.t === 'welcome') { NET.role = 'client'; NET.mySlot = d.slot | 0; NET.code = NET.joinCode; NET.status = 'Joined room ' + NET.joinCode; sfx.beep(820); }
  else if (d.t === 'full') leaveOnline('That room is full.');
  else if (d.t === 'snap' && NET.role === 'client') applySnap(d.s);
}
function send(msg) { if (NET.hostConn && NET.hostConn.open) NET.hostConn.send(msg); }

function packState(withSurf) {
  return {
    mode: S.mode, rounds: S.rounds, round: S.round, wind: S.wind, settings: S.settings, cur: S.cur, g: S.g, turn: S.turn, turnNo: S.turnNo, phase: S.phase,
    slots: S.slots.map(s => ({ kind: s.kind, name: s.name, online: s.owner !== 'local' })),
    tanks: S.tanks.map(t => ({ i: t.i, x: r1(t.x), y: r1(t.y), hp: Math.ceil(t.hp), ang: r1(t.ang), pow: r1(t.pow), wi: t.wi, alive: t.alive, shield: Math.ceil(t.shield), chute: t.chuteOpen })),
    stock: S.stock.map(st => st && ({ cash: st.cash, ammo: st.ammo, shields: st.shields, chutes: st.chutes, wins: st.wins, kills: st.kills, earn: st.earn })),
    proj: S.proj.map(p => ({ id: p.id, x: r1(p.x), y: r1(p.y), vx: r1(p.vx), vy: r1(p.vy), c: p.w.color, k: p.w.kind })),
    booms: S.booms.map(b => ({ id: b.id, x: r1(b.x), y: r1(b.y), r: b.r, t: r1(b.t * 10) / 10, dur: b.dur, nuke: b.nuke, color: b.color, kill: b.kill })),
    flames: S.flames.map(f => ({ id: f.id, x0: f.x0 | 0, x1: f.x1 | 0, t: r1(f.t) })),
    texts: S.texts.map(t => ({ x: t.x | 0, y: t.y | 0, t: t.t, c: t.c, life: r1(t.life) })),
    shopPending: S.shopPending, roundWinner: S.roundWinner, matchWinner: S.matchWinner, flash: r1(S.flash), terrV: S.terrV,
    surf: withSurf ? Array.from(S.surf, v => Math.round(v)) : undefined,
  };
}
function applySnap(s) {
  if (!s || typeof s !== 'object') return;
  for (const k of ['settings', 'cur', 'g', 'mode', 'rounds', 'round', 'wind', 'turn', 'turnNo', 'phase', 'slots', 'tanks', 'stock', 'proj', 'booms', 'flames', 'texts', 'shopPending', 'roundWinner', 'matchWinner', 'flash', 'terrV']) if (k in s) S[k] = s[k];
  if (Array.isArray(s.surf) && s.surf.length === W) S.surf = Float32Array.from(s.surf);
  NET.lastSnapAt = performance.now();
}
function broadcast(dt) {
  if (NET.role !== 'host' || !NET.conns.length) return;
  NET.snapT += dt;
  if (NET.snapT < 0.05) return;
  NET.snapT = 0;
  let base = null, withT = null;
  for (const c of NET.conns) {
    if (!c.open) continue;
    const needSurf = c.terrV !== S.terrV;
    let s;
    if (needSurf) { withT = withT || packState(true); s = withT; c.terrV = S.terrV; } else { base = base || packState(false); s = base; }
    try { c.send({ t: 'snap', s }); } catch (e) { /* ignore */ }
  }
}

// ------------------------------------------------------------------ terrain
function genTerrain() {
  const h = S.cur.hills;
  const base = h === 'flat' ? rand(380, 430) : h === 'mountains' ? rand(300, 360) : rand(290, 380);
  const a = h === 'flat' ? [rand(4, 9), rand(2, 4), 0] : h === 'mountains' ? [rand(120, 165), rand(40, 70), rand(8, 16)] : [rand(45, 95), rand(18, 45), rand(5, 14)];
  const f = [rand(0.7, 1.7), rand(2.5, 5), rand(8, 14)], ph = [rand(0, TAU), rand(0, TAU), rand(0, TAU)];
  for (let x = 0; x < W; x++) { let y = base; for (let k = 0; k < 3; k++) y += a[k] * Math.sin(x / W * TAU * f[k] + ph[k]); S.surf[x] = clamp(y, TOP + (h === 'mountains' ? 70 : 110), FLOOR - 26); }
  S.terrV++;
}
function groundAt(x) { let m = FLOOR; for (let k = Math.max(0, (x | 0) - 8); k <= Math.min(W - 1, (x | 0) + 8); k++) if (S.surf[k] < m) m = S.surf[k]; return m; }
function carve(cx, cy, r) {
  for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(W - 1, Math.ceil(cx + r)); x++) {
    const dx = x - cx, d = Math.sqrt(Math.max(0, r * r - dx * dx)), top = cy - d, bot = cy + d, s = S.surf[x];
    if (s >= bot) continue;
    S.surf[x] = Math.min(FLOOR - 2, s >= top ? bot : s + 2 * d);   // dirt above a buried blast falls into the hole
  }
  S.terrV++;
}
function addDirt(cx, cy, r) {
  for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(W - 1, Math.ceil(cx + r)); x++) {
    const dx = x - cx, top = cy - Math.sqrt(Math.max(0, r * r - dx * dx));
    if (top < S.surf[x]) S.surf[x] = Math.max(TOP + 24, top);
  }
  S.terrV++;
}

// ------------------------------------------------------------------ match flow (host)
function newStock() { return { cash: 0, ammo: WEAPONS.map(w => w.start), shields: 0, chutes: 0, wins: 0, kills: 0, dmg: 0, earn: 0 }; }
function activeSlots() { return S.slots.map((s, i) => s.kind !== 'off' ? i : -1).filter(i => i >= 0); }
function startMatch() {
  if (activeSlots().length < 2) { sfx.click(); return; }
  S.stock = S.slots.map(() => newStock());
  S.round = 0; S.matchWinner = -1; paused = false;
  startRound();
}
function startRound() {
  resolveSettings();
  genTerrain();
  const act = activeSlots();
  for (let k = act.length - 1; k > 0; k--) { const j = (Math.random() * (k + 1)) | 0; [act[k], act[j]] = [act[j], act[k]]; }
  const n = act.length;
  S.tanks = act.map((i, k) => {
    if (!S.stock[i]) S.stock[i] = newStock();
    const x = Math.round((k + 0.5) / n * W + rand(-0.22, 0.22) * W / n);
    let m = 0; for (let d = -12; d <= 12; d++) m += S.surf[clamp(x + d, 0, W - 1)]; m /= 25;
    for (let d = -12; d <= 12; d++) S.surf[clamp(x + d, 0, W - 1)] = m;
    const st = S.stock[i]; let shield = 0; if (st.shields > 0) { st.shields--; shield = 50; }
    return { i, x, y: m, hp: 100, ang: x < W / 2 ? 60 : 120, pow: 55, wi: 0, alive: true, shield, chuteOpen: false, falling: false, fallV: 0, fallFrom: 0, rdmg: 0, rkills: 0, burn: 0, mem: {} };
  });
  S.tanks.sort((a, b) => a.i - b.i);
  S.terrV++;
  S.proj = []; S.booms = []; S.flames = []; S.texts = [];
  S.wind = Math.round(rand(-1, 1) * WIND_MAX[S.cur.wind]);
  S.turn = S.round % S.tanks.length; S.turnNo++; S.phase = 'aim'; S.bot = null; S.waitT = 0;
  S.roundWinner = -1; S.mode = 'play';
  addText(W / 2, TOP + 60, 'Round ' + (S.round + 1) + ' of ' + S.rounds, '#ffd34d', 3.5);
  addText(W / 2, TOP + 82, settingsText(S.cur), '#8fe9ff', 3.5);
}
function nextTurn() {
  const alive = S.tanks.filter(t => t.alive);
  if (alive.length <= 1) { endRound(); return; }
  let k = S.turn;
  for (let n = 0; n < S.tanks.length; n++) { k = (k + 1) % S.tanks.length; if (S.tanks[k].alive) break; }
  S.turn = k; S.turnNo++; S.phase = 'aim'; S.bot = null; S.waitT = 0;
  const wm = WIND_MAX[S.cur.wind], ws = WIND_STEP[S.cur.wind];
  S.wind = clamp(Math.round(S.wind + rand(-ws, ws)), -wm, wm);
}
function endRound() {
  const alive = S.tanks.filter(t => t.alive);
  const w = alive.length === 1 ? alive[0] : null;
  S.roundWinner = w ? w.i : -1;
  for (const t of S.tanks) {
    const st = S.stock[t.i];
    st.earn = 50 + Math.min(250, Math.round(t.rdmg)) + t.rkills * 100 + (w === t ? 150 : 0);
    st.cash += st.earn;
  }
  if (w) S.stock[w.i].wins++;
  S.endT = 0; S.proj = []; S.flames = [];
  if (S.round + 1 >= S.rounds) {
    let best = -1, bs = -1;
    for (const t of S.tanks) { const st = S.stock[t.i], sc = st.wins * 10000 + st.kills * 100 + st.dmg / 10; if (sc > bs) { bs = sc; best = t.i; } }
    S.matchWinner = best; S.mode = 'matchEnd'; sfx.win();
  } else { S.mode = 'roundEnd'; sfx.beep(660); }
}
function goShop() {
  if (S.mode !== 'roundEnd') return;
  S.shopPending = [];
  for (const t of S.tanks) { const s = S.slots[t.i]; if (s.kind === 'bot') botShop(t.i); else if (s.kind === 'human') S.shopPending.push(t.i); }
  for (const i of activeSlots()) if (!S.tanks.some(t => t.i === i) && S.slots[i].kind === 'human') S.shopPending.push(i);
  S.mode = 'shop';
  if (!S.shopPending.length) nextRound();
}
function nextRound() { S.round++; S.shopPending = []; startRound(); }
function buy(slot, id) {
  if (S.mode !== 'shop' || !S.shopPending.includes(slot)) return false;
  const it = SHOP.find(x => x.id === id), st = S.stock[slot];
  if (!it || !st || st.cash < it.price) return false;
  st.cash -= it.price;
  if (it.type === 'w') st.ammo[it.wi] = Math.min(99, st.ammo[it.wi] + 1);
  else if (it.id === 'shield') st.shields = Math.min(9, st.shields + 1);
  else st.chutes = Math.min(9, st.chutes + 1);
  return true;
}
function shopDone(slot) {
  if (S.mode !== 'shop') return;
  S.shopPending = S.shopPending.filter(x => x !== slot);
  if (!S.shopPending.length) nextRound();
}
function botShop(slot) {
  const st = S.stock[slot]; if (!st) return;
  for (let guard = 0; guard < 14 && st.cash >= 40; guard++) {
    let pick = null;
    if (st.chutes < 1 && st.cash >= 60 && Math.random() < 0.5) pick = 'chute';
    else if (st.shields < 1 && st.cash >= 120 && Math.random() < 0.35) pick = 'shield';
    else if (st.cash >= 500 && Math.random() < 0.3) pick = 'doom';
    else if (st.cash >= 250 && Math.random() < 0.35) pick = 'big';
    else { const opts = SHOP.filter(o => o.price <= st.cash && o.type === 'w' && o.id !== 'mound' && o.id !== 'dig'); if (opts.length) pick = opts[(Math.random() * opts.length) | 0].id; }
    if (!pick) break;
    const it = SHOP.find(x => x.id === pick);
    if (it.price > st.cash) continue;
    st.cash -= it.price;
    if (it.type === 'w') st.ammo[it.wi]++; else if (it.id === 'shield') st.shields++; else st.chutes++;
  }
}

// ------------------------------------------------------------------ combat (host)
function addText(x, y, t, c, life) { S.texts.push({ x, y, t, c, life: life || 1.8 }); if (S.texts.length > 30) S.texts.shift(); }
function addBoom(x, y, r, color, nuke, kill) { S.booms.push({ id: S.nextId++, x, y, r, t: 0, dur: nuke ? 1.3 : kill ? 0.7 : 0.5, nuke: !!nuke, color, kill: !!kill }); if (nuke) S.flash = 1; }
function hurt(t, amt, by) {
  if (!t.alive || amt <= 0) return;
  if (t.shield > 0) { const a = Math.min(t.shield, amt); t.shield -= a; amt -= a; if (amt <= 0) { addText(t.x, t.y - 42, 'shield', '#8fe9ff'); return; } }
  amt = Math.min(amt, t.hp); t.hp -= amt;
  if (amt >= 1) addText(t.x, t.y - 40, '-' + Math.round(amt), '#ffb0a0');
  if (by && by !== t) { by.rdmg += amt; S.stock[by.i].dmg += amt; }
  if (t.hp <= 0.5) {
    t.hp = 0; t.alive = false;
    if (by && by !== t) { by.rkills++; S.stock[by.i].kills++; }
    addBoom(t.x, t.y - 6, 30, '#ff8a2a', false, true);
    addText(t.x, t.y - 56, S.slots[t.i].name + ' is out!', '#ffffff');
  }
}
function damageArea(x, y, r, dmg, by) {
  for (const t of S.tanks) {
    if (!t.alive) continue;
    const d = Math.hypot(t.x - x, t.y - 7 - y);
    if (d < r + TR) { const f = clamp(1 - Math.max(0, d - TR) / r, 0, 1); hurt(t, Math.max(3, dmg * Math.pow(f, 0.7)), by); }
  }
}
function detonate(p, x, y) {
  p.dead = true;
  const w = p.w, by = p.owner;
  x = clamp(x, 0, W - 1);
  if (w.kind === 'mound') { addDirt(x, y, w.r); addBoom(x, y, 18, '#b07a4a', false); return; }
  if (w.kind === 'dig') { carve(x, y, w.r); damageArea(x, y, w.r * 0.6, w.dmg, by); addBoom(x, y, 26, '#8a6440', false); return; }
  if (w.kind === 'fire') {
    carve(x, y, 12); damageArea(x, y, w.r, w.dmg, by);
    S.flames.push({ id: S.nextId++, x0: Math.max(0, x - 75), x1: Math.min(W - 1, x + 75), t: 2.6, owner: by });
    addBoom(x, y, 24, '#ff6a2a', false); return;
  }
  carve(x, y, w.r * 0.85);
  damageArea(x, y, w.r, w.dmg, by);
  addBoom(x, y, w.r, w.color, w.nuke);
}
function fire(t) {
  if (S.mode !== 'play' || S.phase !== 'aim' || S.tanks[S.turn] !== t || !t.alive) return;
  const st = S.stock[t.i];
  if (!hasAmmo(st.ammo[t.wi])) t.wi = 0;
  if (st.ammo[t.wi] > 0) st.ammo[t.wi]--;
  const w = WEAPONS[t.wi], a = t.ang * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), v = t.pow * VS;
  S.proj.push({ id: S.nextId++, x: t.x + c * 18, y: t.y - 13 - s * 18, vx: c * v, vy: -s * v, w, owner: t, age: 0, bounces: 0, rolling: false });
  S.phase = 'resolve'; S.waitT = 0; S.bot = null;
}
function edgeWrapBounce(p) {
  if (S.cur.edges === 'wrap') { p.x = ((p.x % W) + W) % W; return true; }
  if (S.cur.edges === 'bounce') { p.x = p.x < 0 ? -p.x : 2 * (W - 1) - p.x; p.x = clamp(p.x, 0, W - 1); p.vx = -p.vx * 0.85; return true; }
  return false;
}
function stepProj(p, dt) {
  if (p.rolling) {
    p.rollT += dt;
    let nx = p.x + p.dir * 150 * dt;
    if (nx < 0 || nx >= W) {
      if (S.cur.edges === 'wrap') nx = (nx + W) % W;
      else if (S.cur.edges === 'bounce') { p.dir = -p.dir; nx = clamp(p.x, 0, W - 1); }
      else { p.dead = true; return; }
    }
    const ns = S.surf[nx | 0];
    if ((ns < p.y - 1.2 && p.rollT > 0.08) || p.rollT > 4) { detonate(p, p.x, p.y); return; }
    p.x = nx; p.y = ns; p.vx = p.dir * 150; p.vy = 0;
    for (const t of S.tanks) if (t.alive && t !== p.owner && Math.abs(t.x - p.x) < TR + 4 && Math.abs(t.y - p.y) < 20) { detonate(p, p.x, p.y - 4); return; }
    return;
  }
  p.age += dt;
  p.vx += S.wind * WINDK * dt; p.vy += S.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
  if ((p.x < 0 || p.x >= W) && edgeWrapBounce(p)) { /* kept in play */ }
  else if (p.x < 0 || p.x >= W) { p.dead = true; if (!p.child) addText(clamp(p.x, 40, W - 40), clamp(p.y, TOP + 30, FLOOR - 20), 'off the map', '#cccccc'); return; }
  if (p.w.kind === 'cluster' && p.vy > 0) {
    p.dead = true;
    for (let k = 0; k < 6; k++) S.proj.push({ id: S.nextId++, x: p.x, y: p.y, vx: p.vx + (k - 2.5) * 34, vy: p.vy + rand(-20, 30), w: CLUSTER_CHILD, owner: p.owner, age: 1, bounces: 0, rolling: false, child: true });
    return;
  }
  for (const t of S.tanks) if (t.alive && (t !== p.owner || p.age > 0.3) && Math.hypot(t.x - p.x, t.y - 7 - p.y) < TR) { detonate(p, p.x, p.y); return; }
  const s = S.surf[p.x | 0];
  if (p.y >= s || p.y >= FLOOR) {
    if (p.w.kind === 'bounce' && p.bounces < 3) {
      const xi = p.x | 0, sl = (S.surf[Math.min(W - 1, xi + 3)] - S.surf[Math.max(0, xi - 3)]) / 6;
      const len = Math.hypot(sl, 1), nx = sl / len, ny = -1 / len, vn = p.vx * nx + p.vy * ny;
      if (vn < 0) { p.vx -= 2 * vn * nx; p.vy -= 2 * vn * ny; }
      p.vx *= 0.68; p.vy *= 0.68; p.y = Math.min(s, FLOOR) - 2; p.bounces++;
      if (Math.hypot(p.vx, p.vy) < 40) detonate(p, p.x, p.y);
      return;
    }
    if (p.w.kind === 'roll') {
      const xi = p.x | 0, l = S.surf[Math.max(0, xi - 6)], r = S.surf[Math.min(W - 1, xi + 6)];
      p.rolling = true; p.rollT = 0; p.y = s; p.dir = r > l + 0.5 ? 1 : l > r + 0.5 ? -1 : (p.vx >= 0 ? 1 : -1);
      return;
    }
    detonate(p, p.x, Math.min(p.y, s));
    return;
  }
  if (p.age > 15) p.dead = true;
}
function settleTanks(dt) {
  let falling = false;
  for (const t of S.tanks) {
    const g = groundAt(t.x);
    if (t.y < g - 0.5) {
      if (!t.falling) { t.falling = true; t.fallFrom = t.y; t.fallV = 0; }
      if (t.alive && !t.chuteOpen && g - t.fallFrom > 30 && S.stock[t.i].chutes > 0) { S.stock[t.i].chutes--; t.chuteOpen = true; addText(t.x, t.y - 40, 'parachute', '#ffffff'); }
      t.fallV = t.chuteOpen ? Math.min(70, t.fallV + S.g * dt) : t.fallV + S.g * dt;
      t.y = Math.min(g, t.y + t.fallV * dt);
      falling = true;
    } else {
      t.y = g;
      if (t.falling) {
        t.falling = false;
        const fd = t.y - t.fallFrom;
        if (t.alive && !t.chuteOpen && fd > 25) hurt(t, (fd - 25) * 0.45, null);
        t.chuteOpen = false;
      }
    }
  }
  return falling;
}

// ------------------------------------------------------------------ bots (host)
function simLand(t, angDeg, pow) {
  const a = angDeg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  let x = t.x + c * 18, y = t.y - 13 - s * 18, vx = c * pow * VS, vy = -s * pow * VS;
  for (let k = 0; k < 1300; k++) {
    vx += S.wind * WINDK * STEP; vy += S.g * STEP; x += vx * STEP; y += vy * STEP;
    if (x < 0 || x >= W) {
      if (S.cur.edges === 'wrap') x = ((x % W) + W) % W;
      else if (S.cur.edges === 'bounce') { x = clamp(x < 0 ? -x : 2 * (W - 1) - x, 0, W - 1); vx = -vx * 0.85; }
      else return null;
    }
    const sf = S.surf[x | 0];
    if (y >= sf || y >= FLOOR) return { x, y: Math.min(y, sf) };
    if (k > 18) for (const o of S.tanks) if (o.alive && Math.hypot(o.x - x, o.y - 7 - y) < TR) return { x, y };
  }
  return null;
}
function planBot(t) {
  const st = S.stock[t.i];
  const enemies = S.tanks.filter(o => o.alive && o !== t);
  let target = enemies[0], bs = 1e9;
  for (const o of enemies) { const sc = Math.abs(o.x - t.x) * rand(0.7, 1.3) + o.hp * 1.2; if (sc < bs) { bs = sc; target = o; } }
  const tx = target.x, ty = target.y - 7, right = tx > t.x;
  let best = { err: 1e9, ang: right ? 50 : 130, pow: 60, land: null };
  const tryShot = (a, p) => { const l = simLand(t, a, p); if (!l) return; const err = Math.abs(l.x - tx) + Math.abs(l.y - ty) * 0.4; if (err < best.err) best = { err, ang: a, pow: p, land: l }; };
  const open = S.cur.edges === 'open';
  for (let a = open ? (right ? 14 : 98) : 8; a <= (open ? (right ? 82 : 166) : 172); a += 3) for (let p = 22; p <= 100; p += 3) tryShot(a, p);
  const b0 = best;
  for (let da = -2; da <= 2; da += 0.5) for (let dp = -2; dp <= 2; dp += 0.5) tryShot(clamp(b0.ang + da, 0, 180), clamp(b0.pow + dp, 5, 100));
  const land = best.land || { x: tx, y: ty };
  let wBest = 0, wScore = -1e9;
  WEAPONS.forEach((w, wi) => {
    if (!hasAmmo(st.ammo[wi]) || w.kind === 'mound' || w.kind === 'dig') return;
    let r = w.r, dmg = w.dmg;
    if (w.kind === 'cluster') { r = 55; dmg = 40; } else if (w.kind === 'fire') { r = 75; dmg = 30; }
    if (Math.hypot(t.x - land.x, t.y - 7 - land.y) < r + TR + 14) return;  // never blow yourself up
    let v = 0;
    for (const o of enemies) { const d = Math.hypot(o.x - land.x, o.y - 7 - land.y); if (d < r + TR) { const f = clamp(1 - Math.max(0, d - TR) / r, 0, 1), hit = dmg * Math.pow(f, 0.7); v += Math.min(o.hp, hit) + (hit >= o.hp ? 40 : 0); } }
    const sc = v - w.price / 6 + rand(0, 8);
    if (sc > wScore) { wScore = sc; wBest = wi; }
  });
  const shots = t.mem[target.i] || 0; t.mem[target.i] = shots + 1;
  const err = Math.max(0.4, 3.2 - shots * 0.9);
  return { ang: clamp(best.ang + rand(-err, err), 0, 180), pow: clamp(best.pow + rand(-err, err) * 1.3, 5, 100), wi: wBest, t: 0, a0: t.ang, p0: t.pow };
}

// ------------------------------------------------------------------ host simulation step
function update(dt) {
  S.flash = Math.max(0, S.flash - dt * 1.4);
  for (const b of S.booms) b.t += dt;
  S.booms = S.booms.filter(b => b.t < b.dur);
  for (const t of S.texts) { t.y -= 18 * dt; t.life -= dt; }
  S.texts = S.texts.filter(t => t.life > 0);
  if (NET.role === 'client') return;   // clients only animate; the host runs the game
  if (S.mode === 'roundEnd') { S.endT += dt; if (S.endT > 6) goShop(); return; }
  if (S.mode !== 'play' || (paused && NET.role === 'local')) return;

  const cur = S.tanks[S.turn];
  if (S.phase === 'aim' && cur && cur.alive && S.slots[cur.i].kind === 'bot') {
    if (!S.bot) S.bot = planBot(cur);
    const b = S.bot; b.t += dt;
    const k = clamp(b.t / 1.0, 0, 1);
    cur.ang = b.a0 + (b.ang - b.a0) * k; cur.pow = b.p0 + (b.pow - b.p0) * k; cur.wi = b.wi;
    if (b.t > 1.35) fire(cur);
  }
  if (S.phase === 'aim' && (!cur || !cur.alive)) nextTurn();

  for (const p of S.proj) if (!p.dead) stepProj(p, dt);
  S.proj = S.proj.filter(p => !p.dead);
  for (const f of S.flames) {
    f.t -= dt;
    for (const t of S.tanks) if (t.alive && t.x >= f.x0 && t.x <= f.x1 && Math.abs(t.y - S.surf[t.x | 0]) < 24) { t.burn += 12 * dt; if (t.burn >= 4) { hurt(t, t.burn, f.owner); t.burn = 0; } }
  }
  S.flames = S.flames.filter(f => f.t > 0);
  const falling = settleTanks(dt);
  if (S.phase === 'resolve' && !S.proj.length && !S.flames.length && !falling && !S.booms.some(b => b.nuke)) {
    S.waitT += dt; if (S.waitT > 0.6) nextTurn();
  }
}

// ------------------------------------------------------------------ local input (both host and joined devices)
const keys = new Set();
const aim = { turnNo: -1, ang: 60, pow: 55, wi: 0, sendT: 0, dirty: false };
let shopSel = 0, held = null, dragging = false, isTouch = false;

function isMine(slot) { return NET.role === 'client' ? slot === NET.mySlot : S.slots[slot] && S.slots[slot].kind === 'human' && S.slots[slot].owner === 'local'; }
function myTurnTank() { const t = S.tanks[S.turn]; return S.mode === 'play' && S.phase === 'aim' && t && t.alive && isMine(t.i) && !(paused && NET.role === 'local') ? t : null; }
function myShopSlot() { if (S.mode !== 'shop') return -1; if (NET.role === 'client') return S.shopPending.includes(NET.mySlot) ? NET.mySlot : -1; const s = S.shopPending.find(i => isMine(i)); return s === undefined ? -1 : s; }
function myStock(slot) { return S.stock[slot] || { ammo: WEAPONS.map(w => w.start), cash: 0, shields: 0, chutes: 0 }; }
function cycleWeapon(dir) {
  const t = myTurnTank(); if (!t) return;
  const st = myStock(t.i);
  for (let n = 1; n <= WEAPONS.length; n++) { const k = (aim.wi + dir * n + WEAPONS.length * 2) % WEAPONS.length; if (hasAmmo(st.ammo[k])) { aim.wi = k; break; } }
  aim.dirty = true; sfx.click();
}
function pushAim(t) { if (NET.role === 'client') { aim.dirty = true; } else { t.ang = aim.ang; t.pow = aim.pow; t.wi = aim.wi; } }
function doFire() {
  const t = myTurnTank(); if (!t) return;
  sfx.init();
  if (NET.role === 'client') send({ t: 'fire', ang: aim.ang, pow: aim.pow, wi: aim.wi });
  else { pushAim(t); fire(t); }
}
function doBuy(id) {
  const s = myShopSlot(); if (s < 0) return;
  const it = SHOP.find(x => x.id === id);
  if (!it || myStock(s).cash < it.price) { sfx.click(); return; }
  if (NET.role === 'client') send({ t: 'buy', id }); else buy(s, id);
  sfx.buy();
}
function doDone() { const s = myShopSlot(); if (s < 0) return; if (NET.role === 'client') send({ t: 'done' }); else shopDone(s); sfx.beep(520); }

function localInput(dt) {
  const t = myTurnTank();
  if (!t) { aim.turnNo = -1; return; }
  if (aim.turnNo !== S.turnNo) {
    aim.turnNo = S.turnNo; aim.ang = t.ang; aim.pow = t.pow; aim.wi = hasAmmo(myStock(t.i).ammo[t.wi]) ? t.wi : 0;
    sfx.beep(600);
  }
  const fine = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 0.25 : 1;
  const on = (...c) => c.some(k => keys.has(k));
  let ch = false;
  if (on('ArrowLeft', 'KeyA') || held === 'angL') { aim.ang = clamp(aim.ang + 45 * fine * dt, 0, 180); ch = true; }
  if (on('ArrowRight', 'KeyD') || held === 'angR') { aim.ang = clamp(aim.ang - 45 * fine * dt, 0, 180); ch = true; }
  if (on('ArrowUp', 'KeyW') || held === 'powUp') { aim.pow = clamp(aim.pow + 30 * fine * dt, 5, 100); ch = true; }
  if (on('ArrowDown', 'KeyS') || held === 'powDn') { aim.pow = clamp(aim.pow - 30 * fine * dt, 5, 100); ch = true; }
  if (ch) aim.dirty = true;
  pushAim(t);
  if (NET.role === 'client') {
    aim.sendT += dt;
    if (aim.dirty && aim.sendT > 0.1) { aim.sendT = 0; aim.dirty = false; send({ t: 'aim', ang: r1(aim.ang), pow: r1(aim.pow), wi: aim.wi }); }
  }
}

const GAME_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'Enter', 'Tab', 'Escape']);
addEventListener('keydown', e => {
  sfx.init();
  if (GAME_KEYS.has(e.code)) e.preventDefault();
  keys.add(e.code);
  if (!e.repeat) onKey(e.code);
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); held = null; dragging = false; });

function onKey(code) {
  const host = NET.role !== 'client';
  if (S.mode === 'menu') {
    if (!host) return;
    if (showSettings) {
      const k = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].indexOf(code);
      if (k === 0) cycleRounds(); else if (k > 0) cycleSetting(Object.keys(OPTS)[k - 1]);
      else if (code === 'KeyR') randomizeAll();
      else if (code === 'KeyD') resetDefaults();
      else if (code === 'Enter' || code === 'Escape' || code === 'KeyS') showSettings = false;
      return;
    }
    if (code === 'KeyM') { sfx.toggle(); return; }
    if (NET.role === 'host') {
      if (code === 'KeyS') showSettings = true;
      else if (code === 'KeyB') cycleBots();
      else if (code === 'Enter' || code === 'Space') startOnline();
      return;
    }
    if (code === 'KeyH') { hostRoom(); return; }
    if (code === 'KeyJ') { askJoin(); return; }
    if (menuScreen === 'home') { if (code === 'Enter' || code === 'Space' || code === 'KeyL') menuScreen = 'local'; return; }
    if (code === 'Escape') { menuScreen = 'home'; return; }
    if (code === 'KeyS') { showSettings = true; return; }
    const n = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8'].indexOf(code);
    if (n >= 0) cycleSlot(n);
    else if (code === 'KeyR') cycleRounds();
    else if (code === 'Enter' || code === 'Space') startMatch();
  } else if (paused && (S.mode === 'play' || S.mode === 'roundEnd' || S.mode === 'matchEnd')) {
    if (code === 'Escape' || code === 'KeyP' || code === 'Enter' || code === 'Space') paused = false;
    else if (code === 'KeyQ') leaveMatch();
  } else if (S.mode === 'play') {
    if (code === 'Space' || code === 'Enter') doFire();
    else if (code === 'KeyQ' || code === 'PageUp') cycleWeapon(-1);
    else if (code === 'KeyE' || code === 'Tab' || code === 'PageDown') cycleWeapon(1);
    else if (code === 'Escape' || code === 'KeyP') paused = true;
    else if (code === 'KeyM') sfx.toggle();
  } else if (S.mode === 'roundEnd') {
    if (code === 'Escape') paused = true;
    else if (host && (code === 'Enter' || code === 'Space') && S.endT > 1) goShop();
  } else if (S.mode === 'shop') {
    if (myShopSlot() < 0) return;
    if (code === 'ArrowRight' || code === 'KeyD') shopSel = (shopSel + 1) % SHOP.length;
    else if (code === 'ArrowLeft' || code === 'KeyA') shopSel = (shopSel + SHOP.length - 1) % SHOP.length;
    else if (code === 'ArrowDown' || code === 'KeyS') shopSel = (shopSel + 4) % SHOP.length;
    else if (code === 'ArrowUp' || code === 'KeyW') shopSel = (shopSel + SHOP.length - 4) % SHOP.length;
    else if (code === 'Space') doBuy(SHOP[shopSel].id);
    else if (code === 'Enter') doDone();
  } else if (S.mode === 'matchEnd') {
    if (host && (code === 'Enter' || code === 'Space')) startMatch();
    else if (host && code === 'Escape') S.mode = 'menu';
  }
}
// leave the current match: back to setup (and the lobby for an online room), or out of the room for a joined player
function leaveMatch() {
  paused = false;
  if (NET.role === 'client') { leaveOnline('You left the room.'); return; }
  S.mode = 'menu'; S.proj = []; S.flames = []; S.shopPending = [];
}
function exitFullscreen() { try { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); } catch (e) { /* ignore */ } }
const MODES = ['human', 'bot', 'off'];
function cycleSlot(n) { const s = S.slots[n]; if (s.owner !== 'local') return; s.kind = MODES[(MODES.indexOf(s.kind) + 1) % 3]; sfx.beep(520); }
const ROUND_OPTS = [1, 3, 5, 7, 10];
function cycleRounds() { S.rounds = ROUND_OPTS[(ROUND_OPTS.indexOf(S.rounds) + 1) % ROUND_OPTS.length]; saveSettings(); sfx.beep(600); }
function setSetting(k, v) { S.settings[k] = v; saveSettings(); sfx.beep(560); }
function cycleSetting(k) { const all = ['random'].concat(OPTS[k]); setSetting(k, all[(all.indexOf(S.settings[k]) + 1) % all.length]); }
function randomizeAll() { for (const k of Object.keys(OPTS)) S.settings[k] = 'random'; saveSettings(); sfx.beep(700); }
function resetDefaults() { S.settings = { wind: 'random', gravity: 'random', hills: 'random', edges: 'bounce' }; S.rounds = 3; saveSettings(); sfx.beep(520); }

// pointer: buttons, hold-to-repeat bar buttons, and drag-to-aim
function toLogical(e) { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * LAY.cw - LAY.ox, y: (e.clientY - r.top) / r.height * LAY.ch }; }
let uiButtons = [];
function hit(b, p) { return p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h; }
function dragAim(p) {
  const t = myTurnTank(); if (!t) return;
  const dx = p.x - t.x, dy = (t.y - 13) - p.y;
  if (Math.hypot(dx, dy) < 8) return;
  aim.ang = clamp(Math.atan2(dy, dx) * 180 / Math.PI, 0, 180);
  if (dy < 0) aim.ang = dx > 0 ? 0 : 180;
  aim.pow = clamp(Math.hypot(dx, dy) / 3.2, 5, 100);
  aim.dirty = true;
}
cv.addEventListener('pointerdown', e => {
  sfx.init();
  if (e.pointerType === 'touch') isTouch = true;
  const p = toLogical(e);
  for (const b of uiButtons) if (hit(b, p)) {
    e.preventDefault();
    if (b.hold) { held = b.hold; try { cv.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } }
    if (b.act) b.act();
    return;
  }
  if (paused) return;
  if (S.mode === 'play' && p.y > TOP && p.y < FLOOR && p.x >= 0 && p.x <= W && myTurnTank()) { dragging = true; dragAim(p); try { cv.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } }
  else if (S.mode === 'roundEnd' && NET.role !== 'client' && S.endT > 1) goShop();
});
cv.addEventListener('pointermove', e => { if (dragging) dragAim(toLogical(e)); });
const release = () => { held = null; dragging = false; };
cv.addEventListener('pointerup', release); cv.addEventListener('pointercancel', release);

// ------------------------------------------------------------------ local visual effects
let parts = [], shake = 0;
const seenBoom = new Set(), seenProj = new Set(), trails = new Map();
function burst(x, y, n, colors, spd, life, size) {
  for (let i = 0; i < n && parts.length < 700; i++) {
    const a = Math.random() * TAU, s = Math.random() * spd;
    parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - spd * 0.3, life: life * (0.4 + Math.random() * 0.6), max: life, c: colors[(Math.random() * colors.length) | 0], s: size * (0.5 + Math.random()) });
  }
}
function fxScan(dt) {
  for (const b of S.booms) if (!seenBoom.has(b.id)) {
    seenBoom.add(b.id);
    sfx.boom(b.r, b.nuke);
    shake = Math.max(shake, b.nuke ? 16 : 4 + b.r / 8);
    burst(b.x, b.y, b.nuke ? 70 : 18 + b.r / 2, [b.color, '#fff3b0', '#8a6440', '#5a4430'], b.nuke ? 420 : 160 + b.r * 2, b.nuke ? 1.6 : 0.9, b.nuke ? 5 : 3);
  }
  const ids = new Set();
  for (const p of S.proj) {
    ids.add(p.id);
    if (!seenProj.has(p.id)) { seenProj.add(p.id); if (!p.child && p.vy < 0 && (p.k || p.w)) sfx.fire(); }
    let tr = trails.get(p.id); if (!tr) { tr = []; trails.set(p.id, tr); }
    const age = NET.role === 'client' ? Math.min(0.12, (performance.now() - NET.lastSnapAt) / 1000) : 0;
    p.dx = p.x + p.vx * age; p.dy = p.y + p.vy * age;
    if (tr.length >= 2 && Math.abs(tr[tr.length - 2] - p.dx) > W / 2) tr.length = 0;
    tr.push(p.dx, p.dy); if (tr.length > 80) tr.splice(0, 2);
  }
  for (const id of trails.keys()) if (!ids.has(id)) trails.delete(id);
  if (seenBoom.size > 400) seenBoom.clear();
  if (seenProj.size > 400) seenProj.clear();
  for (const p of parts) { p.vy += 300 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; if (p.y > S.surf[clamp(p.x | 0, 0, W - 1)]) { p.vy *= -0.3; p.vx *= 0.6; p.y = S.surf[clamp(p.x | 0, 0, W - 1)]; } }
  parts = parts.filter(p => p.life > 0);
  shake = Math.max(0, shake - 30 * dt);
}

// ------------------------------------------------------------------ drawing
let sky = null;
function buildSky() {
  const g = document.createElement('canvas'); g.width = W * 2; g.height = H * 2;
  const c = g.getContext('2d'); c.scale(2, 2);
  const gr = c.createLinearGradient(0, 0, 0, FLOOR); gr.addColorStop(0, '#0b1230'); gr.addColorStop(0.6, '#2b2350'); gr.addColorStop(1, '#5a3550');
  c.fillStyle = gr; c.fillRect(0, 0, W, H);
  const rnd = seeded(7);
  for (let i = 0; i < 160; i++) { c.fillStyle = 'rgba(255,255,255,' + (0.2 + rnd() * 0.6) + ')'; c.fillRect(rnd() * W, rnd() * (FLOOR * 0.7), 1 + rnd() * 1.2, 1 + rnd() * 1.2); }
  c.fillStyle = '#f2e9d0'; c.beginPath(); c.arc(820, 110, 26, 0, TAU); c.fill();
  c.fillStyle = '#2b2350'; c.beginPath(); c.arc(810, 102, 24, 0, TAU); c.fill();
  for (const [base, amp, col] of [[300, 50, 'rgba(40,30,70,.7)'], [350, 35, 'rgba(30,22,52,.8)']]) {
    c.fillStyle = col; c.beginPath(); c.moveTo(0, FLOOR);
    const p = rnd() * TAU, f = 1 + rnd() * 2;
    for (let x = 0; x <= W; x += 8) c.lineTo(x, base + Math.sin(x / W * TAU * f + p) * amp + Math.sin(x / 37) * 6);
    c.lineTo(W, FLOOR); c.closePath(); c.fill();
  }
  return g;
}
function drawTerrain() {
  const gr = ctx.createLinearGradient(0, TOP + 100, 0, FLOOR);
  gr.addColorStop(0, '#7a9a46'); gr.addColorStop(0.12, '#6a5a34'); gr.addColorStop(1, '#3a2818');
  ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(0, FLOOR);
  for (let x = 0; x < W; x += 2) ctx.lineTo(x, S.surf[x]);
  ctx.lineTo(W, S.surf[W - 1]); ctx.lineTo(W, FLOOR); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#a3cf5c'; ctx.lineWidth = 2; ctx.beginPath();
  for (let x = 0; x < W; x += 2) { if (x === 0) ctx.moveTo(x, S.surf[x]); else ctx.lineTo(x, S.surf[x]); }
  ctx.stroke();
}
function drawTank(t, a, icon) {
  const x = t.x, y = t.y, col = t.alive ? PL[t.i].color : '#3a3532';
  if (t.chute || t.chuteOpen) { ctx.strokeStyle = '#ddd'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x - 10, y - 12); ctx.lineTo(x - 16, y - 40); ctx.moveTo(x + 10, y - 12); ctx.lineTo(x + 16, y - 40); ctx.stroke(); ctx.fillStyle = '#f3ece2'; ctx.beginPath(); ctx.arc(x, y - 38, 18, Math.PI, 0); ctx.fill(); }
  ctx.fillStyle = '#161616'; rr(x - 13, y - 6, 26, 6, 3); ctx.fill();
  ctx.fillStyle = '#5a5a5a'; for (const k of [-9, -3, 3, 9]) { ctx.beginPath(); ctx.arc(x + k, y - 3, 1.8, 0, TAU); ctx.fill(); }
  ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x - 12, y - 6); ctx.lineTo(x + 12, y - 6); ctx.lineTo(x + 8, y - 11); ctx.lineTo(x - 8, y - 11); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.arc(x, y - 11, 6, Math.PI, 0); ctx.fill();
  const r = a * Math.PI / 180;
  ctx.strokeStyle = t.alive ? '#d8d8d8' : '#444'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, y - 13); ctx.lineTo(x + Math.cos(r) * 17, y - 13 - Math.sin(r) * 17); ctx.stroke(); ctx.lineCap = 'butt';
  if (t.shield > 0) { ctx.strokeStyle = 'rgba(140,230,255,' + (0.3 + 0.4 * t.shield / 50) + ')'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y - 8, 20, 0, TAU); ctx.stroke(); }
  if (!t.alive || icon) return;
  // name above the tank; health bar and number just under it, kept on screen even in a deep crater
  const w = 44, hp = Math.max(0, Math.ceil(t.hp));
  ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
  const s = S.slots[t.i], label = (s ? s.name : '') + (s && s.kind === 'bot' ? ' (bot)' : '');
  ctx.fillStyle = '#000'; ctx.fillText(label, x + 1, y - 21); ctx.fillStyle = PL[t.i].color; ctx.fillText(label, x, y - 22);
  const by = Math.min(y + 4, FLOOR - 26);
  ctx.fillStyle = 'rgba(0,0,0,.75)'; rr(x - w / 2 - 3, by - 1, w + 6, 24, 4); ctx.fill();
  ctx.fillStyle = hp > 50 ? '#5fd86f' : hp > 25 ? '#f0c23a' : '#e8553f'; ctx.fillRect(x - w / 2, by + 2, w * hp / 100, 6);
  ctx.font = 'bold 12px sans-serif'; ctx.fillText(String(hp), x, by + 20);
}
function drawWorld(dt) {
  if (!sky) sky = buildSky();
  ctx.drawImage(sky, 0, 0, W, H);
  drawTerrain();
  if (S.cur.edges === 'bounce') {
    for (const x of [0, W - 6]) {
      ctx.fillStyle = '#9a9a9a'; ctx.fillRect(x, TOP, 6, FLOOR - TOP);
      ctx.fillStyle = '#e0b52c'; for (let y = TOP; y < FLOOR; y += 24) ctx.fillRect(x, y, 6, 12);
    }
  } else if (S.cur.edges === 'wrap') {
    ctx.setLineDash([6, 8]); ctx.strokeStyle = 'rgba(143,233,255,.6)'; ctx.lineWidth = 3;
    for (const x of [2, W - 2]) { ctx.beginPath(); ctx.moveTo(x, TOP); ctx.lineTo(x, FLOOR); ctx.stroke(); }
    ctx.setLineDash([]);
  }
  for (const f of S.flames) for (let x = f.x0; x <= f.x1; x += 7) {
    const s = S.surf[clamp(x | 0, 0, W - 1)], h = 8 + Math.random() * 12 * Math.min(1, f.t);
    ctx.fillStyle = Math.random() < 0.5 ? '#ff6a2a' : '#ffc04d';
    ctx.beginPath(); ctx.moveTo(x - 4, s + 1); ctx.lineTo(x + 4, s + 1); ctx.lineTo(x + rand(-2, 2), s - h); ctx.closePath(); ctx.fill();
  }
  const mine = myTurnTank();
  for (const t of S.tanks) drawTank(t, mine === t ? aim.ang : t.ang);
  const cur = S.tanks[S.turn];
  if (S.mode === 'play' && S.phase === 'aim' && cur && cur.alive) {
    const bob = Math.sin(performance.now() / 180) * 3;
    ctx.fillStyle = PL[cur.i].color; ctx.beginPath(); ctx.moveTo(cur.x - 7, cur.y - 48 + bob); ctx.lineTo(cur.x + 7, cur.y - 48 + bob); ctx.lineTo(cur.x, cur.y - 38 + bob); ctx.closePath(); ctx.fill();
    if (mine) { // aim guide
      const r = aim.ang * Math.PI / 180, L = 20 + aim.pow * 0.7;
      ctx.setLineDash([3, 5]); ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(cur.x + Math.cos(r) * 18, cur.y - 13 - Math.sin(r) * 18); ctx.lineTo(cur.x + Math.cos(r) * (18 + L), cur.y - 13 - Math.sin(r) * (18 + L)); ctx.stroke(); ctx.setLineDash([]);
    }
  }
  for (const p of S.proj) {
    const tr = trails.get(p.id);
    if (tr && tr.length > 2) { ctx.strokeStyle = 'rgba(255,240,200,.35)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(tr[0], tr[1]); for (let k = 2; k < tr.length; k += 2) ctx.lineTo(tr[k], tr[k + 1]); ctx.stroke(); }
    const px = p.dx !== undefined ? p.dx : p.x, py = p.dy !== undefined ? p.dy : p.y;
    ctx.fillStyle = p.c || (p.w && p.w.color) || '#fff'; ctx.beginPath(); ctx.arc(px, Math.max(TOP + 4, py), 3.5, 0, TAU); 
    if (py < TOP) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(px - 5, TOP + 12); ctx.lineTo(px + 5, TOP + 12); ctx.lineTo(px, TOP + 4); ctx.fill(); ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('↑ ' + Math.round(TOP - py), px, TOP + 26); }

  }
  for (const b of S.booms) {
    const k = clamp(b.t / b.dur, 0, 1), rad = b.r * (b.nuke ? 0.4 + 0.8 * Math.sqrt(k) : 0.5 + 0.7 * Math.sqrt(k));
    const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, Math.max(1, rad));
    g.addColorStop(0, 'rgba(255,255,230,' + (1 - k) + ')'); g.addColorStop(0.5, b.color); g.addColorStop(1, 'rgba(255,80,20,0)');
    ctx.globalAlpha = 1 - k * 0.8; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(b.x, b.y, rad, 0, TAU); ctx.fill();
    if (b.nuke) { ctx.strokeStyle = 'rgba(255,255,255,' + (0.6 * (1 - k)) + ')'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(b.x, b.y, b.r * (0.6 + k * 1.2), 0, TAU); ctx.stroke(); }
    ctx.globalAlpha = 1;
  }
  for (const p of parts) { ctx.globalAlpha = clamp(p.life / p.max, 0, 1); ctx.fillStyle = p.c; ctx.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s); }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  for (const t of S.texts) { ctx.globalAlpha = clamp(t.life, 0, 1); ctx.font = 'bold 13px sans-serif'; ctx.fillStyle = '#000'; ctx.fillText(t.t, t.x + 1, t.y + 1); ctx.fillStyle = t.c; ctx.fillText(t.t, t.x, t.y); }
  ctx.globalAlpha = 1;
  if (S.flash > 0) { ctx.fillStyle = 'rgba(255,255,240,' + Math.min(0.85, S.flash) + ')'; ctx.fillRect(0, 0, W, H); }
}

function button(x, y, w, h, label, act, style, hold) {
  ctx.fillStyle = style === 'primary' ? '#e8553f' : style === 'off' ? '#2a2520' : '#3a322b'; rr(x, y, w, h, 8); ctx.fill();
  ctx.strokeStyle = style === 'primary' ? '#ffb19f' : '#6b6258'; ctx.lineWidth = 2; rr(x, y, w, h, 8); ctx.stroke();
  let fs = h >= 90 ? 28 : h >= 64 ? 22 : h < 40 ? 14 : 17;
  ctx.font = 'bold ' + fs + 'px sans-serif';
  while (fs > 10 && ctx.measureText(label).width > w - 14) { fs -= 2; ctx.font = 'bold ' + fs + 'px sans-serif'; }
  ctx.fillStyle = style === 'off' ? '#6b6258' : '#fff'; ctx.textAlign = 'center'; ctx.fillText(label, x + w / 2, y + h / 2 + fs * 0.35);
  if (act || hold) uiButtons.push({ x, y, w, h, act, hold });
}
function bigText(t, y, size, color) {
  ctx.textAlign = 'center'; ctx.font = '900 ' + size + 'px Impact, "Arial Black", sans-serif';
  ctx.fillStyle = '#000'; ctx.fillText(t, W / 2 + 3, y + 3); ctx.fillStyle = color; ctx.fillText(t, W / 2, y);
}

function drawHUD() {
  ctx.fillStyle = 'rgba(10,8,14,.85)'; ctx.fillRect(0, 0, W, TOP);
  button(6, 6, 72, 32, 'Menu', () => { paused = true; }, '');
  const cur = S.tanks[S.turn];
  ctx.textAlign = 'left'; ctx.font = 'bold 17px sans-serif';
  if (cur) {
    const s = S.slots[cur.i];
    ctx.fillStyle = PL[cur.i].color; ctx.fillText(s.name + "'s turn", 90, 28);
    const nw = ctx.measureText(s.name + "'s turn").width;
    ctx.font = '12px sans-serif'; ctx.fillStyle = '#a99d90';
    const online = s.online || (s.owner && s.owner !== 'local');
    ctx.fillText(s.kind === 'bot' ? 'bot is aiming' : isMine(cur.i) ? (NET.role === 'local' ? '' : 'your turn') : online ? 'playing online' : '', 98 + nw, 27);
  }
  // everyone's health, always visible
  if (S.tanks.length) {
    const n = S.tanks.length, cw = Math.min(150, (W - 16) / n), x0 = W / 2 - cw * n / 2;
    ctx.fillStyle = 'rgba(10,8,14,.6)'; ctx.fillRect(x0 - 4, TOP, cw * n + 8, 22);
    S.tanks.forEach((t, k) => {
      const x = x0 + k * cw, hp = Math.max(0, Math.ceil(t.hp)), s = S.slots[t.i];
      ctx.fillStyle = PL[t.i].color; ctx.beginPath(); ctx.arc(x + 8, TOP + 11, 5, 0, TAU); ctx.fill();
      ctx.textAlign = 'left'; ctx.font = 'bold 12px sans-serif'; ctx.fillStyle = t.alive ? '#f3ece2' : '#6b6258';
      let name = s ? s.name : ''; while (name.length > 3 && ctx.measureText(name).width > cw - 52) name = name.slice(0, -1);
      ctx.fillText(name, x + 17, TOP + 15);
      ctx.textAlign = 'right'; ctx.fillStyle = !t.alive ? '#6b6258' : hp > 50 ? '#5fd86f' : hp > 25 ? '#f0c23a' : '#e8553f';
      ctx.fillText(t.alive ? String(hp) : 'out', x + cw - 6, TOP + 15);
    });
  }
  // wind
  ctx.textAlign = 'center'; ctx.fillStyle = '#f3ece2'; ctx.font = 'bold 12px sans-serif';
  ctx.fillText(S.wind === 0 ? 'NO WIND' : 'WIND ' + Math.abs(S.wind), W / 2, 16);
  if (S.wind) {
    const L = Math.abs(S.wind) * 6, d = Math.sign(S.wind), y = 30;
    ctx.strokeStyle = '#8fe9ff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(W / 2 - d * L / 2, y); ctx.lineTo(W / 2 + d * L / 2, y); ctx.stroke();
    ctx.fillStyle = '#8fe9ff'; ctx.beginPath(); ctx.moveTo(W / 2 + d * (L / 2 + 7), y); ctx.lineTo(W / 2 + d * L / 2, y - 5); ctx.lineTo(W / 2 + d * L / 2, y + 5); ctx.fill();
  }
  ctx.textAlign = 'right'; ctx.font = 'bold 13px sans-serif'; ctx.fillStyle = '#d8cfc4';
  ctx.fillText('Round ' + (S.round + 1) + ' of ' + S.rounds + (NET.code ? '   Room ' + NET.code : ''), W - 14, 19);
  ctx.font = '11px sans-serif'; ctx.fillStyle = '#8fe9ff'; ctx.fillText(settingsText(S.cur), W - 14, 36);
}

function drawBar() {
  ctx.fillStyle = '#14110e'; ctx.fillRect(0, FLOOR, W, BAR);
  const mine = myTurnTank(), cur = S.tanks[S.turn];
  const src = mine ? aim : cur || aim;
  if (LAY.side) {
    // the big side or bottom buttons are the controls here, so this strip only shows the numbers (no second FIRE)
    const wpn = WEAPONS[src.wi | 0] || WEAPONS[0], st0 = cur ? myStock(cur.i) : null, n0 = st0 ? st0.ammo[src.wi | 0] : -1;
    ctx.textAlign = 'center'; ctx.font = 'bold 20px sans-serif'; ctx.fillStyle = '#f3ece2';
    ctx.fillText('Angle ' + Math.round(src.ang) + '\u00b0     Power ' + Math.round(src.pow) + '     ', W / 2 - 120, FLOOR + 36);
    ctx.fillStyle = wpn.color; ctx.fillText(wpn.name + (n0 < 0 ? '' : ' (' + n0 + ' left)'), W / 2 + 170, FLOOR + 36);
    return;
  }
  const st = cur ? myStock(cur.i) : null;
  const y = FLOOR + 7, h = 44, sty = mine ? '' : 'off';
  button(8, y, 52, h, '<', null, sty, mine ? 'angL' : null);
  ctx.fillStyle = '#f3ece2'; ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('Angle ' + Math.round(src.ang) + '\u00b0', 118, y + 28);
  button(176, y, 52, h, '>', null, sty, mine ? 'angR' : null);
  button(240, y, 52, h, '-', null, sty, mine ? 'powDn' : null);
  ctx.fillStyle = '#f3ece2'; ctx.textAlign = 'center'; ctx.fillText('Power ' + Math.round(src.pow), 350, y + 28);
  button(408, y, 52, h, '+', null, sty, mine ? 'powUp' : null);
  button(472, y, 44, h, '<', mine ? () => cycleWeapon(-1) : null, sty);
  const wi = src.wi | 0, w = WEAPONS[wi] || WEAPONS[0], n = st ? st.ammo[wi] : -1;
  ctx.fillStyle = w.color; ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(w.name, 620, y + 20);
  ctx.fillStyle = '#a99d90'; ctx.font = '12px sans-serif'; ctx.fillText(n < 0 ? 'unlimited' : n + ' left', 620, y + 37);
  button(724, y, 44, h, '>', mine ? () => cycleWeapon(1) : null, sty);
  if (mine) button(780, y, 172, h, 'FIRE', doFire, 'primary');
  else { const s = cur && S.slots[cur.i]; button(780, y, 172, h, s ? 'Waiting: ' + s.name : 'Waiting', null, 'off'); }
}

function drawSettings() {
  if (!sky) sky = buildSky();
  ctx.drawImage(sky, 0, 0, W, H);
  ctx.fillStyle = 'rgba(10,8,14,.75)'; ctx.fillRect(0, 0, W, H);
  bigText('MATCH SETTINGS', 62, 44, '#ffd34d');
  ctx.font = '13px sans-serif'; ctx.fillStyle = '#d8cfc4'; ctx.textAlign = 'center';
  ctx.fillText('Shells bounce off the walls unless you change Screen edges. Random picks a new one every round. Choices are remembered here.', W / 2, 92);
  const rows = [['Rounds', ROUND_OPTS.map(String), String(S.rounds), v => { S.rounds = +v; saveSettings(); sfx.beep(600); }]]
    .concat(Object.keys(OPTS).map(k => [SET_LABEL[k], ['random'].concat(OPTS[k]), S.settings[k], v => setSetting(k, v)]));
  rows.forEach(([label, opts, cur, set], r) => {
    const y = 116 + r * 70;
    ctx.textAlign = 'left'; ctx.font = 'bold 17px sans-serif'; ctx.fillStyle = '#f3ece2';
    ctx.fillText((r + 1) + '  ' + label, 40, y + 29);
    opts.forEach((o, k) => {
      const x = 230 + k * 140, name = o === 'random' ? 'Random' : o[0].toUpperCase() + o.slice(1);
      button(x, y, 130, 44, name, () => set(o), o === cur ? 'primary' : '');
    });
  });
  button(W / 2 - 345, 500, 210, 48, 'Randomize all (R)', randomizeAll, '');
  button(W / 2 - 105, 500, 210, 48, 'Defaults (D)', resetDefaults, '');
  button(W / 2 + 135, 500, 210, 48, 'Done (Enter)', () => { showSettings = false; }, 'primary');
  ctx.font = '12px sans-serif'; ctx.fillStyle = '#a99d90'; ctx.textAlign = 'center';
  ctx.fillText('Keys 1 to 5 step through each row. Moon gravity makes long floaty shots; wrap sends shells out one side and in the other.', W / 2, 575);
}

function menuBackdrop() {
  if (!sky) sky = buildSky();
  ctx.drawImage(sky, 0, 0, W, H);
  ctx.fillStyle = 'rgba(10,8,14,.6)'; ctx.fillRect(0, 0, W, H);
}
function menuFooter() {
  if (NET.status) { ctx.font = 'bold 14px sans-serif'; ctx.fillStyle = '#8fe9ff'; ctx.textAlign = 'center'; ctx.fillText(NET.status, W / 2, 560); }
  ctx.fillStyle = '#5a524a'; ctx.font = '11px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('Crater Clash \u00a9 2026 Nitesh Turaga. All rights reserved. \u00b7 M toggles sound (' + (sfx.muted ? 'off' : 'on') + ')', W / 2, 590);
  uiButtons.push({ x: W / 2 - 160, y: 578, w: 320, h: 18, act: () => sfx.toggle() });
}
function playerRows(y0, you) {
  // the people in an online room, two columns of four
  const seats = S.slots.map((s, i) => ({ s, i })).filter(o => o.s.kind === 'human');
  seats.forEach(({ s, i }, k) => {
    const x = seats.length <= 4 ? W / 2 - 150 : (k < 4 ? 170 : 520), y = y0 + (k % 4) * 44;
    ctx.fillStyle = '#28222e'; rr(x, y, 300, 36, 8); ctx.fill();
    ctx.strokeStyle = PL[i].color; ctx.lineWidth = 2; rr(x, y, 300, 36, 8); ctx.stroke();
    ctx.save(); ctx.translate(x + 26, y + 28); drawTank({ i, x: 0, y: 0, alive: true, hp: 100, shield: 0 }, 50, true); ctx.restore();
    ctx.textAlign = 'left'; ctx.font = 'bold 17px sans-serif'; ctx.fillStyle = PL[i].color; ctx.fillText(s.name, x + 52, y + 24);
    ctx.textAlign = 'right'; ctx.font = '13px sans-serif'; ctx.fillStyle = '#a99d90';
    ctx.fillText(i === you ? 'you' : i === 0 ? 'host' : 'joined', x + 288, y + 23);
  });
  return seats.length;
}
function drawHome() {
  menuBackdrop();
  bigText('CRATER CLASH', 92, 68, '#ffd34d');
  ctx.font = '15px sans-serif'; ctx.fillStyle = '#d8cfc4'; ctx.textAlign = 'center';
  ctx.fillText('Turn-based tank artillery for 2 to 8 players.', W / 2, 128);
  button(W / 2 - 230, 160, 460, 90, 'Play on this device', () => { menuScreen = 'local'; }, 'primary');
  ctx.font = '13px sans-serif'; ctx.fillStyle = '#a99d90'; ctx.textAlign = 'center';
  ctx.fillText('Take turns on one screen, with bots if you like.', W / 2, 272);
  ctx.font = 'bold 20px sans-serif'; ctx.fillStyle = '#f3ece2'; ctx.fillText('Play online', W / 2, 322);
  ctx.font = '13px sans-serif'; ctx.fillStyle = '#a99d90'; ctx.fillText('Everyone plays on their own phone or laptop.', W / 2, 344);
  button(W / 2 - 230, 360, 220, 80, 'Host a game', hostRoom, '');
  if (NET.joinCode) button(W / 2 + 10, 360, 220, 80, 'Join room ' + NET.joinCode, joinRoom, 'primary');
  else button(W / 2 + 10, 360, 220, 80, 'Join a game', askJoin, '');
  ctx.font = '12px sans-serif'; ctx.fillStyle = '#8a7f74';
  ctx.fillText('Hold your phone sideways to play. Keyboard: Enter plays here, H hosts, J joins.', W / 2, 480);
  menuFooter();
}
function drawLocalSetup() {
  menuBackdrop();
  bigText('PLAY ON THIS DEVICE', 52, 40, '#ffd34d');
  ctx.font = '13px sans-serif'; ctx.fillStyle = '#d8cfc4'; ctx.textAlign = 'center';
  ctx.fillText('Tap a seat to switch it between player, bot and off. Players take turns on this screen.', W / 2, 84);
  for (let i = 0; i < 8; i++) {
    const c = i % 4, row = (i / 4) | 0, x = 45 + c * 222, y = 100 + row * 112, w = 204, h = 100, s = S.slots[i];
    ctx.fillStyle = s.kind === 'off' ? '#1b1720' : '#28222e'; rr(x, y, w, h, 10); ctx.fill();
    ctx.strokeStyle = s.kind === 'off' ? '#3a332c' : PL[i].color; ctx.lineWidth = 3; rr(x, y, w, h, 10); ctx.stroke();
    ctx.globalAlpha = s.kind === 'off' ? 0.3 : 1;
    ctx.save(); ctx.translate(x + 36, y + 62); ctx.scale(1.8, 1.8); drawTank({ i, x: 0, y: 0, alive: true, hp: 100, shield: 0 }, 50, true); ctx.restore();
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left'; ctx.font = 'bold 16px sans-serif'; ctx.fillStyle = '#f3ece2';
    ctx.fillText((i + 1) + '  ' + s.name, x + 74, y + 34);
    ctx.font = '900 19px Impact, "Arial Black", sans-serif';
    ctx.fillStyle = s.kind === 'human' ? PL[i].color : s.kind === 'bot' ? '#a99d90' : '#5a524a';
    ctx.fillText(s.kind === 'human' ? 'PLAYER' : s.kind === 'bot' ? 'BOT' : 'OFF', x + 74, y + 62);
    ctx.font = '11px sans-serif'; ctx.fillStyle = '#8a7f74'; ctx.fillText('tap to change', x + 74, y + 84);
    uiButtons.push({ x, y, w, h, act: () => cycleSlot(i) });
  }
  ctx.textAlign = 'center'; ctx.font = '12px sans-serif'; ctx.fillStyle = '#8fe9ff';
  ctx.fillText(S.rounds + ' round' + (S.rounds > 1 ? 's' : '') + ' \u00b7 ' + Object.keys(OPTS).map(k => SET_LABEL[k].toLowerCase() + ': ' + S.settings[k]).join(' \u00b7 '), W / 2, 335);
  const ok = activeSlots().length >= 2, by = 350;
  button(110, by, 220, 50, 'Back (Esc)', () => { menuScreen = 'home'; }, '');
  button(370, by, 220, 50, 'Settings (S)', () => { showSettings = true; }, '');
  button(630, by, 220, 50, ok ? 'START (Enter)' : 'Need 2 tanks', startMatch, ok ? 'primary' : 'off');
  ctx.font = '12px sans-serif'; ctx.fillStyle = '#cfc6bb'; ctx.textAlign = 'center';
  ctx.fillText('On your turn: Left/Right or A/D aims, Up/Down or W/S sets power (Shift for fine), Q/E changes weapon, Space fires.', W / 2, 440);
  ctx.fillText('On a phone, hold it sideways: drag from your tank to aim or use the big side buttons, then tap FIRE.', W / 2, 460);
  ctx.fillStyle = '#a99d90';
  ctx.fillText('Arsenal: ' + WEAPONS.map(w => w.name).join(', ') + ', plus Shields and Parachutes.', W / 2, 488);
  ctx.fillText('Earn cash each round from damage, knockouts and wins, then restock in the shop. Last tank standing wins the round.', W / 2, 508);
  menuFooter();
}
function drawHostLobby() {
  menuBackdrop();
  bigText('ONLINE ROOM', 50, 36, '#ffd34d');
  ctx.textAlign = 'center'; ctx.font = '14px sans-serif'; ctx.fillStyle = '#d8cfc4';
  ctx.fillText('Room code', W / 2, 82);
  ctx.font = '900 64px Impact, "Arial Black", sans-serif'; ctx.fillStyle = '#f3ece2'; ctx.fillText(NET.code, W / 2, 146);
  if (navigator.share) { button(W / 2 - 250, 166, 240, 50, 'Share invite', shareInvite, 'primary'); button(W / 2 + 10, 166, 240, 50, 'Copy link', copyLink, ''); }
  else button(W / 2 - 130, 166, 260, 50, 'Copy invite link', copyLink, 'primary');
  const n = humanSeats().length;
  ctx.font = 'bold 15px sans-serif'; ctx.fillStyle = '#f3ece2'; ctx.textAlign = 'center';
  ctx.fillText(n === 1 ? 'Waiting for players to join...' : n + ' players in the room', W / 2, 242);
  playerRows(254, 0);
  const free = 8 - n, bots = Math.min(botCount, free), total = n + bots, ok = total >= 2;
  const by = 438;
  button(60, by, 200, 50, 'Bots: ' + bots + ' (B)', cycleBots, '');
  button(280, by, 200, 50, 'Settings (S)', () => { showSettings = true; }, '');
  button(500, by, 200, 50, ok ? 'START (Enter)' : 'Need 2 tanks', startOnline, ok ? 'primary' : 'off');
  button(720, by, 180, 50, 'Close room', () => leaveOnline('Room closed.'), '');
  ctx.font = '12px sans-serif'; ctx.fillStyle = '#a99d90'; ctx.textAlign = 'center';
  ctx.fillText('Bots fill empty seats when you start. Anyone who joins after the start takes over a bot (or joins next round).', W / 2, 510);
  ctx.fillStyle = '#8fe9ff';
  ctx.fillText(S.rounds + ' round' + (S.rounds > 1 ? 's' : '') + ' \u00b7 ' + Object.keys(OPTS).map(k => SET_LABEL[k].toLowerCase() + ': ' + S.settings[k]).join(' \u00b7 '), W / 2, 532);
  menuFooter();
}
function drawClientLobby() {
  menuBackdrop();
  bigText('ONLINE ROOM ' + NET.code, 56, 40, '#ffd34d');
  const me = S.slots[NET.mySlot];
  ctx.textAlign = 'center'; ctx.font = 'bold 18px sans-serif'; ctx.fillStyle = me ? PL[NET.mySlot].color : '#f3ece2';
  ctx.fillText(me ? 'You are ' + me.name + '.' : 'Joining...', W / 2, 98);
  ctx.font = '14px sans-serif'; ctx.fillStyle = '#a99d90'; ctx.fillText('Waiting for the host to start the game.', W / 2, 124);
  playerRows(150, NET.mySlot);
  button(W / 2 - 110, 350, 220, 50, 'Leave room', () => leaveOnline(''), '');
  ctx.font = '12px sans-serif'; ctx.fillStyle = '#cfc6bb'; ctx.textAlign = 'center';
  ctx.fillText('Hold your phone sideways. On your turn: aim, set power, pick a weapon and tap FIRE.', W / 2, 440);
  ctx.fillStyle = '#8fe9ff';
  ctx.fillText(S.rounds + ' round' + (S.rounds > 1 ? 's' : '') + ' \u00b7 ' + Object.keys(OPTS).map(k => SET_LABEL[k].toLowerCase() + ': ' + S.settings[k]).join(' \u00b7 '), W / 2, 466);
  menuFooter();
}
function drawMenu() {
  if (NET.role === 'client') drawClientLobby();
  else if (NET.role === 'host') drawHostLobby();
  else if (menuScreen === 'local') drawLocalSetup();
  else drawHome();
}

function standings(y) {
  const rows = activeSlots().filter(i => S.stock[i]).sort((a, b) => (S.stock[b].wins - S.stock[a].wins) || (S.stock[b].kills - S.stock[a].kills));
  ctx.font = 'bold 12px sans-serif'; ctx.fillStyle = '#a99d90';
  const cols = [260, 470, 560, 650, 750];
  ctx.textAlign = 'left'; ctx.fillText('PLAYER', cols[0], y);
  ctx.textAlign = 'right'; ['WINS', 'KOS', 'EARNED', 'CASH'].forEach((h, k) => ctx.fillText(h, cols[k + 1], y));
  rows.forEach((i, k) => {
    const st = S.stock[i], yy = y + 24 + k * 24;
    ctx.textAlign = 'left'; ctx.font = 'bold 15px sans-serif'; ctx.fillStyle = PL[i].color; ctx.fillText(S.slots[i].name, cols[0], yy);
    ctx.textAlign = 'right'; ctx.fillStyle = '#f3ece2'; ctx.font = '15px sans-serif';
    ctx.fillText(st.wins, cols[1], yy); ctx.fillText(st.kills, cols[2], yy); ctx.fillText('+$' + (st.earn || 0), cols[3], yy); ctx.fillText('$' + st.cash, cols[4], yy);
  });
}

function drawShop() {
  if (!sky) sky = buildSky();
  ctx.drawImage(sky, 0, 0, W, H); ctx.fillStyle = 'rgba(10,8,14,.75)'; ctx.fillRect(0, 0, W, H);
  const s = myShopSlot();
  if (s < 0) {
    bigText('SHOPPING', 200, 48, '#ffd34d');
    ctx.font = '16px sans-serif'; ctx.fillStyle = '#d8cfc4'; ctx.textAlign = 'center';
    ctx.fillText('Waiting for ' + S.shopPending.map(i => S.slots[i].name).join(', ') + ' to finish shopping.', W / 2, 250);
    return;
  }
  const st = myStock(s);
  ctx.textAlign = 'left'; ctx.font = '900 30px Impact, "Arial Black", sans-serif'; ctx.fillStyle = PL[s].color;
  ctx.fillText(S.slots[s].name + "'s shop", 30, 52);
  ctx.textAlign = 'right'; ctx.fillStyle = '#7dffa0'; ctx.fillText('$' + st.cash, W - 30, 52);
  ctx.font = '12px sans-serif'; ctx.fillStyle = '#a99d90'; ctx.textAlign = 'left';
  ctx.fillText('Tap an item to buy one. Keyboard: arrows pick, Space buys, Enter is done. Stock carries into later rounds.', 30, 74);
  SHOP.forEach((it, k) => {
    const c = k % 4, row = (k / 4) | 0, x = 30 + c * 228, y = 88 + row * 112, w = 216, h = 100;
    const owned = it.type === 'w' ? st.ammo[it.wi] : it.id === 'shield' ? st.shields : st.chutes, afford = st.cash >= it.price;
    ctx.fillStyle = afford ? '#2c2531' : '#1d1920'; rr(x, y, w, h, 10); ctx.fill();
    ctx.strokeStyle = k === shopSel && !isTouch ? '#ffd34d' : '#463c4c'; ctx.lineWidth = k === shopSel && !isTouch ? 3 : 2; rr(x, y, w, h, 10); ctx.stroke();
    const col = it.type === 'w' ? WEAPONS[it.wi].color : '#8fe9ff';
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x + 22, y + 26, 9, 0, TAU); ctx.fill();
    ctx.textAlign = 'left'; ctx.font = 'bold 15px sans-serif'; ctx.fillStyle = afford ? '#f3ece2' : '#7a7068'; ctx.fillText(it.name, x + 40, y + 31);
    ctx.font = '12px sans-serif'; ctx.fillStyle = '#a99d90'; ctx.fillText(it.desc, x + 14, y + 56);
    ctx.font = 'bold 14px sans-serif'; ctx.fillStyle = afford ? '#7dffa0' : '#6b6258'; ctx.fillText('$' + it.price, x + 14, y + 84);
    ctx.textAlign = 'right'; ctx.fillStyle = '#d8cfc4'; ctx.fillText('have ' + owned, x + w - 14, y + 84);
    uiButtons.push({ x, y, w, h, act: () => { shopSel = k; doBuy(it.id); } });
  });
  button(W / 2 - 110, 430, 220, 48, 'Done shopping (Enter)', doDone, 'primary');
  ctx.font = '12px sans-serif'; ctx.fillStyle = '#a99d90'; ctx.textAlign = 'center';
  ctx.fillText('Light Shells are always unlimited. Shields switch on at the start of the next round; parachutes open by themselves when you fall.', W / 2, 505);
}

function frameT() { ctx.setTransform(view, 0, 0, view, LAY.ox * view, 0); }
function drawPad() {
  if (!LAY.side || S.mode !== 'play') return;
  const mine = myTurnTank(), cur = S.tanks[S.turn], src = mine ? aim : cur || aim;
  const w = WEAPONS[src.wi | 0] || WEAPONS[0], st = cur ? myStock(cur.i) : null, n = st ? st.ammo[src.wi | 0] : -1;
  const sty = mine ? '' : 'off', who = cur && S.slots[cur.i];
  ctx.fillStyle = '#14110e';
  if (LAY.side === 'lr') {
    const pw = LAY.ox, bw = pw - 20, lx = -pw + 10, rx = W + 10, bh = 120;
    ctx.fillRect(-pw, 0, pw, H); ctx.fillRect(W, 0, pw, H);
    ctx.textAlign = 'center'; ctx.font = 'bold 18px sans-serif'; ctx.fillStyle = '#f3ece2';
    ctx.fillText('Angle ' + Math.round(src.ang) + '\u00b0', lx + bw / 2, 34); ctx.fillText('Power ' + Math.round(src.pow), lx + bw / 2, 58);
    button(lx, 76, bw, bh, 'Aim left', null, sty, mine ? 'angL' : null);
    button(lx, 76 + (bh + 10), bw, bh, 'Aim right', null, sty, mine ? 'angR' : null);
    button(lx, 76 + 2 * (bh + 10), bw, bh, 'Power +', null, sty, mine ? 'powUp' : null);
    button(lx, 76 + 3 * (bh + 10), bw, bh, 'Power -', null, sty, mine ? 'powDn' : null);
    ctx.textAlign = 'center'; ctx.font = 'bold 17px sans-serif'; ctx.fillStyle = w.color; ctx.fillText(w.name, rx + bw / 2, 34);
    ctx.font = '14px sans-serif'; ctx.fillStyle = '#a99d90'; ctx.fillText(n < 0 ? 'unlimited' : n + ' left', rx + bw / 2, 56);
    button(rx, 76, bw, 100, 'Prev weapon', mine ? () => cycleWeapon(-1) : null, sty);
    button(rx, 186, bw, 100, 'Next weapon', mine ? () => cycleWeapon(1) : null, sty);
    button(rx, 300, bw, 290, mine ? 'FIRE' : 'Wait', mine ? doFire : null, mine ? 'primary' : 'off');
    if (!mine && who) { ctx.font = '15px sans-serif'; ctx.fillStyle = '#a99d90'; ctx.textAlign = 'center'; ctx.fillText(who.name + "'s turn", rx + bw / 2, 490); }
  } else {
    const ph = LAY.ch - H, top = H;
    ctx.fillRect(0, top, W, ph);
    ctx.textAlign = 'center'; ctx.font = 'bold 34px sans-serif'; ctx.fillStyle = '#f3ece2';
    ctx.fillText('Angle ' + Math.round(src.ang) + '\u00b0   Power ' + Math.round(src.pow), W / 2, top + 48);
    ctx.font = 'bold 30px sans-serif'; ctx.fillStyle = w.color; ctx.fillText(w.name + (n < 0 ? '' : '  (' + n + ' left)'), W / 2, top + 92);
    const bh = Math.max(90, Math.min(190, (ph - 190) / 3)), gap = 14, bw = (W - 3 * gap) / 2, qw = (W - 4 * gap) / 4;
    let y = top + 116;
    button(gap, y, bw, bh, 'Aim left', null, sty, mine ? 'angL' : null); button(gap * 2 + bw, y, bw, bh, 'Aim right', null, sty, mine ? 'angR' : null); y += bh + gap;
    button(gap, y, bw, bh, 'Power -', null, sty, mine ? 'powDn' : null); button(gap * 2 + bw, y, bw, bh, 'Power +', null, sty, mine ? 'powUp' : null); y += bh + gap;
    button(gap, y, qw, bh, 'Prev', mine ? () => cycleWeapon(-1) : null, sty); button(gap * 2 + qw, y, qw, bh, 'Next', mine ? () => cycleWeapon(1) : null, sty);
    button(gap * 3 + qw * 2, y, qw * 2, bh, mine ? 'FIRE' : (who ? who.name + "'s turn" : 'Wait'), mine ? doFire : null, mine ? 'primary' : 'off');
    y += bh + gap;
    if (isTouch && y + 40 < LAY.ch) { ctx.font = '24px sans-serif'; ctx.fillStyle = '#8a7f74'; ctx.textAlign = 'center'; ctx.fillText('Turn your phone sideways for a bigger view.', W / 2, Math.min(LAY.ch - 24, y + 44)); }
  }
}
function drawExtras() {
  // full screen helps on phones; iPhones don't allow it for web pages, so the button only shows where it works
  if (S.mode === 'menu' && !showSettings && document.fullscreenElement) button(W - 150, 8, 142, 32, 'Exit full screen', exitFullscreen, '');
  else if (isTouch && S.mode === 'menu' && !showSettings && document.fullscreenEnabled && !document.fullscreenElement) {
    button(W - 130, 8, 122, 32, 'Full screen', () => {
      document.documentElement.requestFullscreen().then(() => { try { screen.orientation.lock('landscape').catch(() => {}); } catch (e) { /* not supported */ } }).catch(() => {});
    }, '');
  }
  if (LAY.side === 'bottom' && S.mode !== 'play' && isTouch) {
    const mid = H + Math.min(180, (LAY.ch - H) / 2);
    ctx.textAlign = 'center'; ctx.font = 'bold 32px sans-serif'; ctx.fillStyle = '#ffd34d'; ctx.fillText('Turn your phone sideways', W / 2, mid);
    ctx.font = '22px sans-serif'; ctx.fillStyle = '#a99d90'; ctx.fillText('The game is easier to see and play that way.', W / 2, mid + 40);
  }
}
function draw(dt) {
  uiButtons = [];
  ctx.setTransform(view, 0, 0, view, 0, 0);
  ctx.fillStyle = '#0b0910'; ctx.fillRect(0, 0, LAY.cw, LAY.ch);
  frameT();
  if (S.mode === 'menu') { if (showSettings && NET.role !== 'client') drawSettings(); else drawMenu(); drawExtras(); return; }
  if (S.mode === 'shop') { drawShop(); drawExtras(); return; }
  if (shake > 0) ctx.translate(rand(-shake, shake) * 0.5, rand(-shake, shake) * 0.5);
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
  drawWorld(dt);
  ctx.restore();
  frameT();
  drawHUD();
  drawBar();
  drawPad();
  drawExtras();
  if (paused) {
    uiButtons = [];   // only the menu's own buttons work while it is open
    ctx.fillStyle = 'rgba(0,0,0,.72)'; ctx.fillRect(-LAY.ox, 0, LAY.cw, LAY.ch);
    bigText(NET.role === 'local' ? 'PAUSED' : 'MENU', 150, 56, '#ffd34d');
    if (NET.role !== 'local') { ctx.font = '14px sans-serif'; ctx.fillStyle = '#a99d90'; ctx.textAlign = 'center'; ctx.fillText('The online game keeps going while this is open.', W / 2, 186); }
    button(W / 2 - 150, 210, 300, 64, 'Resume', () => { paused = false; }, 'primary');
    button(W / 2 - 150, 290, 300, 64, NET.role === 'client' ? 'Leave the room' : NET.role === 'host' ? 'End match for everyone' : 'Quit to setup', leaveMatch, '');
    if (document.fullscreenElement) button(W / 2 - 150, 370, 300, 64, 'Exit full screen', exitFullscreen, '');
    ctx.font = '13px sans-serif'; ctx.fillStyle = '#8a7f74'; ctx.textAlign = 'center'; ctx.fillText('Keyboard: Esc resumes, Q leaves.', W / 2, 470);
  } else if (S.mode === 'roundEnd' || S.mode === 'matchEnd') {
    ctx.fillStyle = 'rgba(0,0,0,.62)'; ctx.fillRect(0, 0, W, H);
    const host = NET.role !== 'client';
    if (S.mode === 'matchEnd') {
      const w = S.matchWinner;
      bigText(w >= 0 ? S.slots[w].name.toUpperCase() + ' WINS THE MATCH!' : 'MATCH OVER', 130, 50, w >= 0 ? PL[w].color : '#fff');
      standings(180);
      if (host) { button(W / 2 - 230, 420, 210, 46, 'Rematch (Enter)', startMatch, 'primary'); button(W / 2 + 20, 420, 210, 46, 'Setup (Esc)', () => { S.mode = 'menu'; }, ''); }
      else { ctx.font = '14px sans-serif'; ctx.fillStyle = '#a99d90'; ctx.textAlign = 'center'; ctx.fillText('Waiting for the host.', W / 2, 440); }
    } else {
      const w = S.roundWinner;
      bigText(w >= 0 ? S.slots[w].name.toUpperCase() + ' TAKES ROUND ' + (S.round + 1) : 'NOBODY SURVIVED ROUND ' + (S.round + 1), 130, 44, w >= 0 ? PL[w].color : '#fff');
      standings(180);
      ctx.font = '14px sans-serif'; ctx.fillStyle = '#a99d90'; ctx.textAlign = 'center';
      ctx.fillText(host ? (isTouch ? 'Tap to go to the shop' : 'Enter to go to the shop') : 'The shop opens in a moment.', W / 2, 440);
    }
  }
}

// ------------------------------------------------------------------ loop
if (matchMedia && matchMedia('(pointer: coarse)').matches) isTouch = true;
let last = performance.now(), acc = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now; acc += dt;
  while (acc >= STEP) { localInput(STEP); update(STEP); acc -= STEP; }
  broadcast(dt);
  fxScan(dt);
  draw(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// small hook for automated tests
window.CC = { S, NET, get mode() { return S.mode; }, start: startMatch, goShop, shopDone, buy, fire,
  step: n => { for (let i = 0; i < n; i++) { localInput(STEP); update(STEP); } broadcast(1); fxScan(STEP); draw(STEP); },
  hostRoom, joinRoom, startOnline, setBots: n => { botCount = n; }, screen: v => { if (v) menuScreen = v; return menuScreen; }, doFire, doBuy, doDone, aim, layout: () => ({ ...LAY }), buttons: () => uiButtons.slice() };
})();
