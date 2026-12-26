// Crater Clash: an original turn-based tank artillery game.
// Copyright (c) 2026 Nitesh Turaga. All rights reserved.
// Plain JavaScript + canvas. No build step, no assets. Online rooms go through a small Cloudflare Worker (see worker/).
(() => {
'use strict';

// ------------------------------------------------------------------ constants
const W = 960, H = 600, TOP = 44, BAR = 58, FLOOR = H - BAR;
const STEP = 1 / 60, VS = 8.2, WINDK = 6, TR = 11;
// match settings: each one can be a fixed choice or 'random' (rerolled every round)
const OPTS = { wind: ['off', 'calm', 'normal', 'wild'], gravity: ['moon', 'normal', 'heavy'], hills: ['flat', 'rolling', 'mountains'], edges: ['open', 'bounce', 'wrap'] };
const SET_LABEL = { wind: 'Wind', gravity: 'Gravity', hills: 'Hills', edges: 'Screen edges' };
const WIND_MAX = { off: 0, calm: 4, normal: 12, wild: 24 };
// Wind limit (from pull request #6): shells hang in the air about twice as long under moon gravity, so wind pushed them
// several screens sideways there. Below normal gravity the wind's push is scaled down by (gravity / normal) squared, so a
// shot drifts about as far on the moon as it does under normal gravity. Normal and heavy gravity are exactly as before.
// Every flight uses this: real shells, bot aiming, the aim lines, an online player's drawing and the out of range check.
function windScale() { return S.g < GRAV.normal ? (S.g / GRAV.normal) * (S.g / GRAV.normal) : 1; }
function windAcc(w) { return (w === undefined ? S.wind : w) * WINDK * windScale(); }
function windPush(vx, dt) { return vx + windAcc() * dt; }
const GRAV = { moon: 170, normal: 380, heavy: 600 };
const STORE_KEY = 'craterclash.settings.v2';
// Address of the Cloudflare Worker that runs online rooms (see worker/). Empty means online play is off.
const ROOMS_URL = 'https://crater-clash.nitesh-turaga.workers.dev';
const TIP_URL = 'https://ko-fi.com/nturaga';   // Nitesh's Ko-fi page; the start screen's Tip the maker button opens it in a new tab

const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
let view = 1;
// The 960x600 game frame is scaled to fit. On wide phone screens extra room on the sides,
// and on tall (portrait) screens extra room below, holds big touch controls.
const LAY = { cw: W, ch: H, ox: 0, side: null, s: 1, battle: false };
// battle view: on a wide phone screen during a round, the strip under the battlefield is dropped (its numbers are in the
// side panels), so the battlefield is drawn bigger. Menus and the shop keep the full frame.
let battleView = false, sizeSeen = '';
function viewSize() { const vv = window.visualViewport; return ((vv && vv.width) || innerWidth) + 'x' + ((vv && vv.height) || innerHeight); }
function resize() {
  sizeSeen = viewSize();
  const vv = window.visualViewport; let vw = (vv && vv.width) || innerWidth, vh = (vv && vv.height) || innerHeight;
  try {   // keep clear of phone notches and the home bar (the page pads the body by the safe-area insets)
    const cs = getComputedStyle(document.body), px = k => parseFloat(cs[k]) || 0;
    vw = Math.max(200, vw - px('paddingLeft') - px('paddingRight')); vh = Math.max(150, vh - px('paddingTop') - px('paddingBottom'));
  } catch (e) { /* no styles yet */ }
  const ar = vw / vh, base = W / H;
  LAY.cw = W; LAY.ch = H; LAY.ox = 0; LAY.side = null;
  LAY.battle = false;
  if (ar > base * 1.15) {
    const cb = Math.min(Math.round(FLOOR * ar), W + 2 * 480), cw = Math.min(Math.round(H * ar), W + 2 * 480);
    if (battleView && cb - W >= 200) { LAY.cw = cb; LAY.ch = FLOOR; LAY.ox = (cb - W) / 2; LAY.side = 'lr'; LAY.battle = true; }
    else if (cw - W >= 200) { LAY.cw = cw; LAY.ox = (cw - W) / 2; LAY.side = 'lr'; }
  }
  else if (ar < base * 0.9) { const ch = Math.min(Math.round(W / ar), H + 780); if (ch - H >= 220) { LAY.ch = ch; LAY.side = 'bottom'; } }
  const s = Math.min(vw / LAY.cw, vh / LAY.ch), d = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = Math.round(LAY.cw * s * d); cv.height = Math.round(LAY.ch * s * d);
  cv.style.width = Math.round(LAY.cw * s) + 'px'; cv.style.height = Math.round(LAY.ch * s) + 'px';
  view = s * d; LAY.s = s;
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

// ------------------------------------------------------------------ commentary
// ===== COMMENTARY LINES: add more lines to any list. {Shooter} and {Target} become player names. =====
const COMMENTARY = {
  hit: [            // a shell touches an enemy tank
    "{Shooter} parked one right on {Target}'s roof!",
    "Special delivery for {Target}, courtesy of {Shooter}!",
    "{Target} just got a free haircut from {Shooter}.",
    "Bullseye! {Shooter} found {Target} on the first try.",
    "{Target} felt that one in their treads.",
    "{Target} just got an express dent from {Shooter}.",
    "{Shooter} sends their regards, by air mail, to {Target}.",
    "Somebody check on {Target}. That looked expensive.",
    "{Shooter} with the snipe! {Target} never saw it coming.",
  ],
  knockout: [       // a tank is knocked out
    "{Target} was blown to smithereens!",
    "{Target} has left the battlefield, in several pieces.",
    "{Shooter} sent {Target} into orbit!",
    "{Target}'s tank is now modern art.",
    "And {Target} is... scrap metal. Thanks for playing!",
    "{Target} has been promoted to crater.",
    "{Target} is out. Please send flowers to the dirt.",
    "{Shooter} turned {Target} into confetti!",
    "{Target} took a one-way trip to the scrapyard.",
  ],
  selfHit: [        // a player hits their own tank
    "{Shooter} played themselves. Bold strategy.",
  ],
  multiKill: [      // two or more knockouts from one shot
    "Multi-kill! {Shooter} is on a rampage!",
  ],
  nukeKill: [       // a knockout by Mini Nuke, Big Nuke or Doomsday Shell
    "{Target} has been vaporized. Not even the paint survived.",
  ],
  lastStanding: [   // the last tank left wins the round
    "{Shooter} rules the crater!",
  ],
  nearMiss: [       // a shell lands right next to an enemy tank and barely hurts it
    "{Target} can feel the breeze from that one.",
  ],
  offScreen: [      // a shell flies off the edge of the screen (Open edges)
    "{Shooter}'s shell is now visiting the moon.",
  ],
  fallKO: [         // a tank is knocked out by falling
    "Gravity: 1, {Target}: 0.",
  ],
  streak: [         // the same player lands direct hits on three turns in a row
    "{Shooter} is on fire!",
  ],
  lowWin: [         // the round winner has less than 15 health left
    "{Shooter} won with a scratch of health left. Legendary.",
  ],
  deflected: [      // a Deflector pushes a shell away
    "{Target}'s Deflector said \"not today.\"",
  ],
};
// ===== END OF COMMENTARY LINES =====
const CALLOUT_RANK = { nearMiss: 1, offScreen: 1, hit: 1, deflected: 2, selfHit: 2, knockout: 2, fallKO: 2, nukeKill: 3, streak: 4, multiKill: 4, lastStanding: 5, lowWin: 5 };
// The host picks a line; it travels to every device with the rest of the game state.
function commentary(kind, shooter, target) {
  if (NET.role === 'client') return;
  const rank = CALLOUT_RANK[kind] || 1;
  if (S.callout && S.callout.life > 0.8 && S.callout.rank > rank) return;
  const sName = shooter ? S.slots[shooter.i].name : '', tName = target ? S.slots[target.i].name : '';
  const pool = COMMENTARY[kind].filter(l => (sName || !l.includes('{Shooter}')) && (tName || !l.includes('{Target}')));
  if (!pool.length) return;
  const line = pool[(Math.random() * pool.length) | 0].split('{Shooter}').join(sName).split('{Target}').join(tName);
  S.callout = { t: line, life: 2.4, rank, c: kind === 'lastStanding' || kind === 'lowWin' ? '#7dffa0' : kind === 'hit' || kind === 'streak' ? '#ffe14d' : kind === 'selfHit' || kind === 'deflected' || kind === 'nearMiss' || kind === 'offScreen' ? '#8fe9ff' : '#ff8a5c' };
}

// ------------------------------------------------------------------ players and arsenal
const PL = [['Ember', '#ff5a3c'], ['Cobalt', '#3f8ee8'], ['Sunny', '#f2c230'], ['Moss', '#4cc36b'],
  ['Violet', '#a874f0'], ['Tangerine', '#ff9a3c'], ['Frost', '#4fd8d2'], ['Bubblegum', '#f06bb0'], ['Sand', '#d8b48a'], ['Slate', '#8794a8']].map(([name, color]) => ({ name, color }));

// start = ammo in the starting kit (-1 means unlimited). Stock carries over between rounds.
const WEAPONS = [
  { id: 'light',   name: 'Light Shell',    kind: 'blast',   r: 20,  dmg: 30,  price: 0,   start: -1, color: '#ffe08a', desc: 'Unlimited basic shot' },
  { id: 'heavy',   name: 'Heavy Shell',    kind: 'blast',   r: 32,  dmg: 48,  price: 28,  start: 3,  color: '#ffc04d', desc: 'A bigger, harder hit' },
  { id: 'mini',    name: 'Mini Nuke',      kind: 'blast',   r: 55,  dmg: 62,  price: 84,  start: 0,  color: '#9bff6b', desc: 'Wide blast', nuke: true },
  { id: 'big',     name: 'Big Nuke',       kind: 'blast',   r: 88,  dmg: 80,  price: 175, start: 0,  color: '#6bffd8', desc: 'Huge blast', nuke: true },
  { id: 'doom',    name: 'Doomsday Shell', kind: 'blast',   r: 145, dmg: 110, price: 350, start: 0,  color: '#ff4dd2', desc: 'The big one', nuke: true },
  { id: 'cluster', name: 'Cluster Bomb',   kind: 'cluster', r: 20,  dmg: 24,  price: 70,  start: 0,  color: '#ff9a3c', desc: 'Splits in 6 at the top of its arc' },
  { id: 'bounce',  name: 'Bouncer',        kind: 'bounce',  r: 30,  dmg: 42,  price: 42,  start: 0,  color: '#7fd0ff', desc: 'Bounces 3 times, then blows' },
  { id: 'roll',    name: 'Roller',         kind: 'roll',    r: 34,  dmg: 46,  price: 42,  start: 0,  color: '#c9c9c9', desc: 'Rolls downhill into dips' },
  { id: 'fire',    name: 'Fire Bomb',      kind: 'fire',    r: 16,  dmg: 12,  price: 63,  start: 0,  color: '#ff6a2a', desc: 'Sets the ground on fire' },
  { id: 'mound',   name: 'Dirt Mound',     kind: 'mound',   r: 60,  dmg: 0,   price: 28,  start: 1,  color: '#b07a4a', desc: 'Piles up a hill of dirt' },
  { id: 'dig',     name: 'Dirt Digger',    kind: 'dig',     r: 70,  dmg: 6,   price: 28,  start: 0,  color: '#8a6440', desc: 'Scoops out a big hole' },
  { id: 'seek',    name: 'Seeker',         kind: 'seek',    r: 28,  dmg: 44,  price: 105, start: 0,  color: '#ff5d7a', desc: 'Curves toward the nearest tank as it falls' },
  { id: 'skip',    name: 'Skipper',        kind: 'skip',    r: 30,  dmg: 44,  price: 49,  start: 0,  color: '#4d7cff', desc: 'Skims along the ground, blows on the third hop' },
  { id: 'drill',   name: 'Drill Bomb',     kind: 'drill',   r: 34,  dmg: 58,  price: 98,  start: 0,  color: '#d9a066', desc: 'Burrows into the dirt, erupts under a tank' },
  { id: 'acid',    name: 'Acid Rain',      kind: 'acid',    r: 95,  dmg: 7,   price: 112, start: 0,  color: '#b6ff3b', desc: 'A cloud that drips damage for three turns' },
  { id: 'shove',   name: 'Shockwave',      kind: 'shove',   r: 20,  dmg: 14,  price: 56,  start: 0,  color: '#d8e0ff', desc: 'Small blast that shoves tanks sideways' },
  { id: 'strike',  name: 'Sky Strike',     kind: 'strike',  r: 30,  dmg: 40,  price: 154, start: 0,  color: '#ff3b3b', desc: 'Marks a spot; three shells drop there next turn' },
  { id: 'vortex',  name: 'Vortex',         kind: 'vortex',  r: 34,  dmg: 36,  price: 77,  start: 0,  color: '#9d7bff', desc: 'Pulls nearby tanks together, then pops' },
  { id: 'storm',   name: 'Storm Rod',      kind: 'storm',   r: 16,  dmg: 26,  price: 91,  start: 0,  color: '#7ff0ff', desc: 'Lightning jumps to the 3 nearest tanks' },
  { id: 'quake',   name: 'Quake',          kind: 'quake',   r: 220, dmg: 20,  price: 126, start: 0,  color: '#c98b4a', desc: 'Shakes the ground so tanks fall' },
  { id: 'timer',   name: 'Time Bomb',      kind: 'timer',   r: 60,  dmg: 70,  price: 84,  start: 0,  color: '#ffb02e', desc: 'Ticks, then a big blast next turn' },
  { id: 'pilot',   name: 'Pilot Rocket',   kind: 'guided',  r: 30,  dmg: 50,  price: 140, start: 0,  color: '#ff8de0', desc: 'You steer it left and right while its fuel lasts' },
  { id: 'triple',  name: 'Triple Nuke',    kind: 'triple',  r: 44,  dmg: 50,  price: 224, start: 0,  color: '#c8ff4d', desc: 'Splits into 3 nuclear warheads at the top', nuke: true },
];
const INFO = {"light": ["The basic shot. A small blast, and you never run out.", "Damage up to 30, small blast"], "heavy": ["A heavier shell with a bigger blast than the Light Shell.", "Damage up to 48, medium blast"], "mini": ["A small nuke. A wide blast that lights up the sky.", "Damage up to 62, wide blast"], "big": ["A big nuke. Clears out a huge crater and anything near it.", "Damage up to 80, huge blast"], "doom": ["The biggest blast in the game. Keep well clear of it yourself.", "Damage up to 110, enormous blast"], "cluster": ["Splits into 6 bomblets at the top of its arc, which rain down over an area.", "Up to 24 per bomblet"], "bounce": ["Bounces off the ground up to 3 times before it goes off. Good for reaching behind hills.", "Damage up to 42, medium blast"], "roll": ["Lands, then rolls downhill and blows up in a dip or against a tank.", "Damage up to 46, medium blast"], "fire": ["Splashes fire along the ground. Tanks standing in it keep burning for a few seconds.", "Small hit, then about 30 from the fire"], "mound": ["Piles a hill of dirt where it lands. Use it to bury a tank or build a wall.", "No damage"], "dig": ["Scoops out a big hole. Tanks above it drop in and can take fall damage.", "Light damage, big hole"], "seek": ["Flies like a normal shell, then steers toward the nearest tank on the way down.", "Damage up to 44, medium blast"], "skip": ["Skims low along the ground in two hops and goes off on the third touch.", "Damage up to 44, medium blast"], "drill": ["Burrows into the dirt where it lands and tunnels sideways, then erupts right under the first tank it reaches.", "Damage up to 58, medium blast"], "acid": ["Bursts into a cloud that drips acid on everything below it, now and on each of the next two turns.", "About 15 a turn to tanks under it"], "shove": ["A small blast with a big shockwave that pushes nearby tanks sideways, maybe off a ledge.", "Damage up to 14, plus any fall"], "strike": ["Marks the spot where it lands. Three shells drop on that spot before the next player aims.", "Up to 40 per shell"], "vortex": ["Pulls every nearby tank toward the spot where it lands, then pops in the middle of them.", "Damage up to 36 when it pops"], "storm": ["Lands with a crack, then lightning jumps to the three nearest tanks within reach.", "26 to each tank it reaches"], "quake": ["Shakes the ground over a wide area. The dirt drops away, so tanks fall and take damage.", "Up to 20, plus any fall"], "timer": ["Lands, or sticks to a tank it hits, and ticks. It goes off with a big blast before the next player aims.", "Damage up to 70, wide blast"]};
INFO.pilot = ['A rocket you fly yourself. After you fire, hold Aim left or Aim right (or the arrow keys) to push it sideways for about 2.5 seconds, until the fuel bar runs out. Then it falls like a normal shell.', 'Damage up to 50, medium blast'];
INFO.triple = ['Flies as one shell, then splits into three nuclear warheads at the top of its arc. They spread out as they fall, so one shot can hit a whole group of tanks. Each warhead is a little smaller than a Mini Nuke.', 'Up to 50 per warhead, 3 warheads'];
const WARHEAD = { id: 'warhead', name: 'Warhead', kind: 'blast', r: 44, dmg: 50, color: '#c8ff4d', nuke: true };
const PILOT_FUEL = 2.5, PILOT_PUSH = 160;
const CLUSTER_CHILD = { id: 'bomblet', name: 'Bomblet', kind: 'blast', r: 20, dmg: 24, color: '#ff9a3c' };
const STRIKE_CHILD = { id: 'strikeShell', name: 'Strike Shell', kind: 'blast', r: 30, dmg: 40, color: '#ff3b3b' };
const SHOP_COLS = 6;
const ITEMS = [{ id: 'shield', name: 'Shield', price: 84, desc: 'Soaks up 50 damage next round' },
               { id: 'chute', name: 'Parachute', price: 42, desc: 'No damage from one fall' },
               { id: 'deflect', name: 'Deflector', price: 126, desc: 'Field that bends shells away, 3 times' },
               { id: 'plate', name: 'Blast Plating', price: 105, desc: 'Cuts blast damage by a third, up to 45' },
               { id: 'coat', name: 'Heat Coat', price: 63, desc: 'No fire, acid or lightning damage for a round' },
               { id: 'rebound', name: 'Rebound Spring', price: 140, desc: 'Sends the first direct hit back' },
               { id: 'sight', name: 'Aim Sight', price: 100, desc: 'Shows your whole shot path, all next round' }];
const ITEM_FIELD = { shield: 'shields', chute: 'chutes', deflect: 'deflects', plate: 'plates', coat: 'coats', rebound: 'rebounds', sight: 'sights' };
INFO.shield = ['A force field that switches on at the start of the next round and soaks up the first 50 damage.', 'Blocks 50 damage'];
INFO.chute = ['Opens by itself when your tank falls, so the fall does no damage. One use each.', 'Stops one fall'];
INFO.deflect = ['A force field that switches on at the start of the next round and pushes incoming enemy shells away, so they land off to the side. It weakens with each shell and wears out after 3. Big Nukes and Doomsday Shells are only partly turned aside.', 'Turns away 3 shells'];
INFO.plate = ['Armor plates that switch on at the start of the next round. Every blast that reaches your tank does a third less damage, until the plating has saved 45 points. The P by your tank shows what is left.', 'Saves up to 45 blast damage'];
INFO.coat = ['A heat-proof coat that switches on at the start of the next round and lasts the whole round. Fire, Acid Rain and Storm Rod lightning do no damage to you. The H by your tank shows it is on.', 'Blocks fire, acid and lightning'];
INFO.sight = ['For the whole next round, a dotted line shows where every shot of yours will go, all the way to where it lands, with wind, gravity and wall bounces counted. Only you see it. It does not use up your 2 free Aim helps, and bots never buy it.', 'Full aim line for a round'];
INFO.rebound = ['A spring that switches on at the start of the next round. The first enemy shell that hits your tank directly bounces back the way it came, as your shell now. Rolling and tunnelling shells and Time Bombs are not bounced. The R by your tank shows it is ready.', 'Bounces back one direct hit'];
const DEFLECT_R = 80;
const AIM_HELP_PER_GAME = 2;   // dotted path for the first half of the shot, at most twice per player per game
const TURN_TIME = 60;   // seconds a person has to take a turn in an online game
const TIMER_BLAST = { id: 'timerBlast', name: 'Time Bomb', kind: 'blast', r: 60, dmg: 70, color: '#ffb02e' };
// a hurt tank can't shoot as hard: top power equals its health, one to one, but never below POWER_FLOOR (from pull request #7),
// so a badly hurt tank can still fight back (5 is the lowest power anyone can set)
const POWER_FLOOR = 40;
const maxPow = t => t ? S.sudden ? 100 : clamp(Math.ceil(t.hp), POWER_FLOOR, 100) : 100;   // reach (which grows with power squared) follows health; from the health number shown, so every screen agrees
const SHOP = WEAPONS.slice(1).map((w, k) => ({ type: 'w', wi: k + 1, id: w.id, name: w.name, price: w.price, desc: w.desc }))
  .concat(ITEMS.map(it => ({ type: 'i', id: it.id, name: it.name, price: it.price, desc: it.desc })));
const hasAmmo = n => n < 0 || n > 0;

// ------------------------------------------------------------------ sound
const sfx = (() => {
  let ac = null, master = null, nb = null, muted = false;
  try { muted = localStorage.getItem('craterclash.sound') === 'off'; } catch (e) { /* ignore */ }   // the player's choice stays for next time
  function init() {
    if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); master = ac.createGain(); master.gain.value = muted ? 0 : 0.3; master.connect(ac.destination); } catch (e) { ac = null; } }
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
    init, get muted() { return muted; },
    toggle() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.3;   // also silences anything already playing
      try { localStorage.setItem('craterclash.sound', muted ? 'off' : 'on'); } catch (e) { /* ignore */ }
    },
    fire() { tone(160, 0.18, 'sawtooth', 0.15, 60); noise(0.12, 0.2, 2000); },
    boom(r, nuke) { noise(nuke ? 1.6 : 0.5 + r / 120, nuke ? 0.9 : 0.6, nuke ? 2600 : 1600); tone(nuke ? 70 : 100, nuke ? 1.4 : 0.4, 'sine', 0.35, 30); },
    buy() { tone(660, 0.06, 'square', 0.1); setTimeout(() => tone(990, 0.08, 'square', 0.1), 60); },
    click() { tone(180, 0.05, 'square', 0.07); },
    beep(f) { tone(f || 440, 0.12, 'square', 0.1); },
    whistle() { tone(1100, 0.9, 'sine', 0.12, 260); },
    win() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.16, 'square', 0.12), i * 120)); },
  };
})();

// ------------------------------------------------------------------ shared game state (the host's copy is the truth)
const S = {
  mode: 'menu', // menu | play | roundEnd | shop | matchEnd
  slots: PL.map((p, i) => ({ kind: i < 2 ? 'human' : i < 4 ? 'bot' : 'off', owner: 'local', name: p.name })),
  rounds: 3, botLevel: 'normal', round: 0, wind: 0, turn: 0, turnNo: 0, phase: 'aim',
  settings: { wind: 'random', gravity: 'random', hills: 'random', edges: 'bounce' },
  cur: { wind: 'normal', gravity: 'normal', hills: 'rolling', edges: 'open' }, g: GRAV.normal,
  surf: new Float32Array(W), terrV: 0,
  tanks: [], stock: [], proj: [], booms: [], flames: [], clouds: [], marks: [], timers: [], bolts: [], pops: [], texts: [], slow: 1, slowBudget: 0, hitKeys: [], callout: null, curWeapon: null, shotKills: 0, selfHitShot: false,
  shopPending: [], roundWinner: -1, matchWinner: -1, flash: 0,
  nextId: 1, waitT: 0, endT: 0, bot: null, reacts: [],
};
let paused = false, showSettings = false;
const BOT_LEVELS = ['easy', 'normal', 'hard'];
// How bots aim: first-shot error in degrees, how much it shrinks per shot at the same target, the smallest it gets,
// how badly they read the wind, how often they pick the best weapon, and whether they steer Pilot Rockets.
const BOT_SKILL = {
  easy: { err: 11, learn: 1.4, min: 5, wind: 0.9, pick: 0.35, steer: 0 },
  normal: { err: 9, learn: 1.4, min: 3.3, wind: 0.55, pick: 0.6, steer: 0.5 },
  hard: { err: 3.2, learn: 0.9, min: 0.4, wind: 0, pick: 1, steer: 1 },
};
function loadSettings() {
  try {
    const d = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    if (!d) return;
    for (const k of Object.keys(OPTS)) if (d.settings && (d.settings[k] === 'random' || OPTS[k].includes(d.settings[k]))) S.settings[k] = d.settings[k];
    if ([1, 3, 5, 7, 10].includes(d.rounds)) S.rounds = d.rounds;
    if (BOT_LEVELS.includes(d.botLevel)) S.botLevel = d.botLevel;
  } catch (e) { /* storage unavailable */ }
}
function saveSettings() { try { localStorage.setItem(STORE_KEY, JSON.stringify({ settings: S.settings, rounds: S.rounds, botLevel: S.botLevel })); } catch (e) { /* ignore */ } }
function resolveSettings() {
  for (const k of Object.keys(OPTS)) { const v = S.settings[k]; S.cur[k] = v === 'random' ? OPTS[k][(Math.random() * OPTS[k].length) | 0] : v; }
  S.g = GRAV[S.cur.gravity];
}
function settingsText(o) {
  return (o.wind === 'off' ? 'no wind' : o.wind + ' wind') + ', ' + o.gravity + ' gravity, ' + o.hills + (o.hills === 'mountains' ? '' : ' hills') + ', ' + o.edges + ' edges';
}
loadSettings();

// ------------------------------------------------------------------ networking
const NET = { role: 'local', link: null, players: {}, hostKey: '', awaySince: 0, retryT: 0, awayT: 0, conns: [], hostConn: null, code: '', mySlot: -1, status: '', snapT: 0, joinCode: '', lastSnapAt: 0 };
try { const q = new URLSearchParams(location.search).get('room'); if (q) NET.joinCode = q.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); } catch (e) { /* ignore */ }

function onlineReady() {
  if (/^https:\/\//.test(ROOMS_URL)) return true;
  NET.status = "Online play isn't switched on yet. Local play still works.";
  return false;
}
// One WebSocket to the room. The room answers "!ok", or "!taken" / "!none" / "!full" / "!closed".
function connectRoom(code, asHost, key, h, next) {
  let ws = null, done = false, pinger = 0;
  const stop = () => { done = true; clearInterval(pinger); };
  const link = {
    send(str) { if (ws && ws.readyState === 1) ws.send(str); },
    close() { stop(); try { if (ws) ws.close(1000); } catch (e) { /* ignore */ } },
  };
  try { ws = new WebSocket(ROOMS_URL.replace(/^http/, 'ws').replace(/\/+$/, '') + '/room/' + code + (asHost ? '?host=1&key=' + key + (next ? '&next=' + next : '') : '')); }
  catch (e) { setTimeout(() => h.lost(), 0); return link; }
  ws.onopen = () => { pinger = setInterval(() => link.send('ping'), 25000); };   // keeps quiet rooms from timing out
  ws.onmessage = e => {
    if (done) return;
    const m = String(e.data);
    if (m === 'pong') { link.pongAt = performance.now(); return; }
    if (m === '!ok') { h.ok(); return; }
    if (m === '!away' || m === '!back') { h.msg(m); return; }
    if (m[0] === '!') { stop(); h.refused(m.slice(1)); return; }
    h.msg(m);
  };
  ws.onclose = () => { if (!done) { stop(); h.lost(); } };
  return link;
}
// A player as the host sees them: same shape the game used before (on, send, close, open).
function playerConn(id) {
  const c = { peer: id, open: true, h: {},
    on(ev, f) { c.h[ev] = f; },
    sendRaw(str) { if (c.open && NET.link) NET.link.send(id + ':' + str); },
    send(obj) { c.sendRaw(JSON.stringify(obj)); },
    close() { if (!c.open) return; c.open = false; if (c.h.close) c.h.close(); },
  };
  return c;
}
function genCode() { const a = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 5; i++) s += a[(Math.random() * a.length) | 0]; return s; }
function joinLink() { return location.origin + location.pathname + '?room=' + NET.code; }

let menuScreen = 'home', botCount = 2;   // home | local (local is the one-device setup)
function defaultSlots() { return PL.map((p, i) => ({ kind: i < 2 ? 'human' : i < 4 ? 'bot' : 'off', owner: 'local', name: p.name })); }
function hostRoom() {
  if (NET.role !== 'local' || NET.link || !needName() || !onlineReady()) return;
  goFullscreen();
  openHostRoom(0);
}
function enterHostLobby() {
  // online: the host plays seat 1; every other seat waits for someone to join (or for bots at Start)
  NET.savedSlots = S.slots.map(s => ({ ...s }));
  S.slots = PL.map((p, i) => ({ kind: i === 0 ? 'human' : 'off', owner: 'local', name: i === 0 && myName ? myName : p.name }));
  S.mode = 'menu'; showSettings = false;
}
function humanSeats() { return S.slots.map((s, i) => s.kind === 'human' ? i : -1).filter(i => i >= 0); }
function cycleBots() { const max = PL.length - humanSeats().length; botCount = botCount >= max ? 0 : botCount + 1; sfx.beep(560); }
function startOnline() {
  if (NET.role !== 'host') return;
  // clear old bots, then fill the first empty seats with the chosen number of bots
  S.slots.forEach(s => { if (s.kind === 'bot') s.kind = 'off'; });
  let n = Math.min(botCount, PL.length - humanSeats().length);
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
function genKey() { let k = ''; for (let i = 0; i < 16; i++) k += 'abcdefghijkmnopqrstuvwxyz23456789'[(Math.random() * 33) | 0]; return k; }
function openHostRoom(tries) {
  NET.status = 'Opening a room...';
  hostConnect(genCode(), genKey(), true, tries);
}
// fresh: opening a new room. Otherwise: coming back to our room after the connection dropped
// (phones drop it when you switch apps, for example to share the invite).
function hostMessage(m) {
  const add = id => { const c = playerConn(id); NET.players[id] = c; hostConn(c); };
  const remove = id => { const c = NET.players[id]; delete NET.players[id]; if (c) c.close(); };
  if (m[0] === '=') { const ids = m.slice(1).split(',').filter(Boolean); for (const id of Object.keys(NET.players)) if (!ids.includes(id)) remove(id); for (const id of ids) if (!NET.players[id]) add(id); return; }
  if (m[0] === '+') { if (!NET.players[m.slice(1)]) add(m.slice(1)); return; }
  if (m[0] === '-') { remove(m.slice(1)); return; }
  const k = m.indexOf(':'); const c = k > 0 && NET.players[m.slice(0, k)];
  if (!c || !c.open || !c.h.data) return;
  let d = null; try { d = JSON.parse(m.slice(k + 1)); } catch (e) { return; }
  c.h.data(d);
}
function hostLinkHandlers() { NET.onHostMsg = hostMessage; }
function hostConnect(code, key, fresh, tries) {
  const link = connectRoom(code, true, key, {
    ok() {
      NET.awaySince = 0;
      if (fresh) { NET.role = 'host'; NET.code = code; NET.hostKey = key; NET.players = {}; NET.status = ''; enterHostLobby(); rememberRoom(code, 0); sfx.beep(700); return; }
      NET.status = '';
      for (const c of NET.conns) { c.last = {}; c.terrV = -1; }   // players missed updates: send everything again
    },
    refused(why) {
      NET.link = null;
      if (fresh && why === 'taken' && tries < 4) { openHostRoom(tries + 1); return; }
      if (fresh && why !== 'replaced') { NET.status = 'Could not open a room. Local play still works.'; return; }
      if (why === 'taken' || why === 'replaced') {   // someone else kept the game going while we were away: carry on as a player in our own seat
        const mine = S.slots.findIndex(x => x.kind === 'human' && x.owner === 'local');
        NET.role = 'client'; NET.mySlot = mine; NET.conns = []; NET.players = {}; NET.status = 'Rejoining room ' + code + '...';
        clientConnect(code, false);
      } else retryOnline();
    },
    msg(m) { hostMessage(m); },
    lost() {
      NET.link = null;
      if (NET.role === 'host') retryOnline();
      else NET.status = 'Could not reach online play. Check the connection. Local play still works.';
    },
  });
  NET.link = link;
}
// Try again every couple of seconds for up to 2 minutes, and straight away when the page is shown again.
function retryOnline(now) {
  if ((NET.role !== 'host' && NET.role !== 'client') || NET.link) return;
  if (!NET.awaySince) NET.awaySince = Date.now();
  if (Date.now() - NET.awaySince > 120000) { leaveOnline(NET.role === 'host' ? 'Lost the connection to online play.' : 'Lost the connection to the host.'); return; }
  NET.status = 'Connection dropped. Reconnecting...';
  clearTimeout(NET.retryT);
  NET.retryT = setTimeout(() => {
    if (NET.link) return;
    if (NET.role === 'host') hostConnect(NET.code, NET.hostKey, false, 0);
    else if (NET.role === 'client') clientConnect(NET.code, false);
  }, now ? 0 : 2000);
}
if (document.addEventListener) document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') retryOnline(true); });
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
      // a player coming back after a dropped connection gets their old seat if a bot is minding it
      // (after a new host takes over, everyone says hello again and keeps their seat)
      const sl = fin(d.slot) && d.slot >= 0 && d.slot < PL.length ? d.slot | 0 : -1, cur = sl >= 0 ? S.slots[sl] : null;
      const same = !!cur && cur.kind === 'human' && (cur.owner === conn.peer || cur.owner === 'away');
      const back = cur && (same || cur.kind !== 'human') ? sl : -1;
      const i = back >= 0 ? back : freeSlotFor();
      if (i < 0) { conn.send({ t: 'full' }); setTimeout(() => conn.close(), 300); return; }
      conn.slot = i;
      if (same) { S.slots[i].owner = conn.peer; NET.conns.push(conn); conn.send({ t: 'welcome', slot: i }); return; }
      S.slots[i] = { kind: 'human', owner: conn.peer, name: cleanName(d.name) || PL[i].name };
      if (S.stock.length && !S.stock[i]) S.stock[i] = newStock();
      NET.conns.push(conn);
      conn.send({ t: 'welcome', slot: i });
      addText(W / 2, TOP + 40, S.slots[i].name + (back >= 0 ? ' is back' : ' joined'), '#fff');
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
  const me = S.slots[slot];
  if (me && me.idle && ['back', 'aim', 'fire', 'help', 'steer', 'react'].includes(d.t)) {   // the away player is back: their turns are theirs again
    me.idle = false; me.missed = 0;
    const c = S.tanks[S.turn]; if (S.mode === 'play' && S.phase === 'aim' && c && c.i === slot) { S.bot = null; S.aimT = 0; }
    addText(W / 2, TOP + 60, me.name + ' is back', '#ffffff', 2.5);
  }
  const t = S.tanks[S.turn];
  const myTurn = S.mode === 'play' && S.phase === 'aim' && t && t.i === slot && t.alive;
  if ((d.t === 'aim' || d.t === 'fire') && myTurn) {
    if (fin(d.ang)) t.ang = clamp(d.ang, 0, 180);
    if (fin(d.pow)) t.pow = clamp(d.pow, 5, maxPow(t));
    if (fin(d.wi) && d.wi >= 0 && d.wi < WEAPONS.length && hasAmmo(S.stock[slot].ammo[d.wi])) t.wi = d.wi | 0;
    if (d.t === 'fire') fire(t);
  } else if (d.t === 'help' && myTurn) useHelp(t);
  else if (d.t === 'react' && fin(d.e)) react(slot, d.e | 0);
  else if (d.t === 'steer' && S.mode === 'play' && fin(d.d) && S.proj.some(p => p.w.kind === 'guided' && p.fuel > 0 && p.owner && p.owner.i === slot)) { S.steer = clamp(d.d | 0, -1, 1); S.steerSlot = slot; }
  else if (d.t === 'offer' && d.give && typeof d.give.id === 'string') offerTrade(slot, d.to | 0, d.give, d.get);
  else if (d.t === 'answer') answerTrade(slot, !!d.yes);
  else if (d.t === 'cancelTrade') cancelTrade(slot);
  else if (d.t === 'buy' && typeof d.id === 'string') buy(slot, d.id);
  else if (d.t === 'done') shopDone(slot);
  else if (d.t === 'checkout' && Array.isArray(d.items)) checkout(slot, d.items);
}
function joinRoom() {
  if (NET.role !== 'local' || !NET.joinCode || NET.link || !needName() || !onlineReady()) return;
  goFullscreen();
  NET.status = 'Joining room ' + NET.joinCode + '...';
  clientConnect(NET.joinCode, true);
}
function clientConnect(code, fresh) {
  const why = { none: 'No room with code ' + code + '. Check the code.', full: 'That room is full.', closed: 'The host closed the room.' };
  const link = connectRoom(code, false, '', {
    ok() {
      NET.awaySince = 0;
      NET.hostConn = { open: true, send: obj => link.send(JSON.stringify(obj)) };
      link.send(JSON.stringify({ t: 'hello', slot: fresh ? (NET.rejoinSlot >= 0 && NET.rejoinCode === code ? NET.rejoinSlot : -1) : NET.mySlot, name: myName }));
    },
    refused(r) {
      NET.link = null;
      if (!fresh && r === 'none') { retryOnline(); return; }   // the host may be reconnecting too
      if (fresh && r === 'none' && NET.rejoinCode === code && (NET.rejoinTries = (NET.rejoinTries || 0) + 1) < 12) {   // the room may be between hosts for a moment
        NET.status = 'Waiting for room ' + code + '...'; setTimeout(() => { if (NET.role === 'local' && !NET.link) clientConnect(code, true); }, 2500); return;
      }
      if (r === 'none' || r === 'closed') forgetRoom();
      leaveOnline(why[r] || 'Could not join that room.');
    },
    msg(m) {
      NET.quiet = 0;
      if (m === '!away') { hostGone(); return; }
      if (m === '!back') { NET.status = 'Joined room ' + code; clearTimeout(NET.awayT); clearTimeout(NET.takeT); link.send(JSON.stringify({ t: 'hello', slot: NET.mySlot, name: myName })); return; }
      let d = null; try { d = JSON.parse(m); } catch (e) { return; }
      clientMsg(d);
    },
    lost() {
      NET.link = null;
      if (NET.role === 'client') retryOnline();
      else leaveOnline('Could not reach online play. Check the connection.');
    },
  });
  NET.link = link;
}
function askJoin() {
  if (!needName()) return;
  if (NET.joinCode && NET.joinCode !== NET.rejoinCode) { joinRoom(); return; }   // a saved room has its own Rejoin button
  let c = null; try { c = window.prompt('Room code?'); } catch (e) { /* ignore */ }
  if (c) { NET.joinCode = c.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); if (NET.joinCode) joinRoom(); }
}
function leaveOnline(msg, endForAll) {
  // A host who leaves hands the game to another player so it keeps going; "End match for everyone" closes the room.
  const handed = NET.role === 'host' && !endForAll && NET.link && handOver();
  if (NET.role === 'host' && NET.code) { if (handed) rememberRoom(NET.code, S.slots.findIndex(x => x.kind === 'human' && x.owner === 'local')); else forgetRoom(); }
  try { if (NET.link) { if (NET.role === 'host' && !handed) NET.link.send('bye'); NET.link.close(); } } catch (e) { /* ignore */ }
  clearTimeout(NET.retryT); clearTimeout(NET.awayT); NET.awaySince = 0; NET.players = {};
  const wasHost = NET.role === 'host';
  NET.role = 'local'; NET.link = null; NET.hostConn = null; NET.conns = []; NET.mySlot = -1; NET.code = '';
  NET.status = msg || '';
  S.mode = 'menu'; paused = false; showSettings = false; menuScreen = 'home';
  S.slots = wasHost && NET.savedSlots ? NET.savedSlots : defaultSlots();
  NET.savedSlots = null;
  for (const s of S.slots) if (s.owner !== 'local') { s.kind = 'bot'; s.owner = 'local'; }
  offerRejoin();
}
function offerRejoin() { const lr = lastRoom(); if (lr) { NET.joinCode = lr.code; NET.rejoinCode = lr.code; NET.rejoinSlot = lr.slot; } else if (NET.rejoinCode === NET.joinCode) NET.joinCode = ''; }
// ---- keeping a room alive: Rejoin, handing the host role over, and taking over when the host is gone
const LAST_KEY = 'craterclash.lastRoom';
function rememberRoom(code, slot) { try { localStorage.setItem(LAST_KEY, JSON.stringify({ code, slot, at: Date.now() })); } catch (e) { /* ignore */ } }
function forgetRoom() { try { localStorage.removeItem(LAST_KEY); } catch (e) { /* ignore */ } NET.rejoinCode = ''; NET.rejoinSlot = -1; }
function lastRoom() { try { const d = JSON.parse(localStorage.getItem(LAST_KEY) || 'null'); if (d && /^[A-Z0-9]{4,8}$/.test(d.code) && Date.now() - d.at < 6 * 3600 * 1000) return d; } catch (e) { /* ignore */ } return null; }
const TANK_REFS = ['owner', 'safe', 'stuck'];
function hostState() {   // everything a new host needs to carry on, with tank links turned into seat numbers
  const ref = o => { const c = { ...o }; for (const k of TANK_REFS) if (c[k] && typeof c[k] === 'object') c[k] = { $t: c[k].i }; if (c.w && typeof c.w === 'object' && c.w.id && (WEAPONS.includes(c.w) || [CLUSTER_CHILD, STRIKE_CHILD, WARHEAD, TIMER_BLAST].includes(c.w))) c.w = { $w: c.w.id }; return c; };
  const st = {};
  for (const k of Object.keys(S)) {
    const v = S[k];
    if (k === 'surf') st.surf = Array.from(v, x => Math.round(x * 10) / 10);
    else if (k === 'curWeapon') st.curWeapon = null;
    else if (Array.isArray(v) && ['proj', 'flames', 'clouds', 'marks', 'timers', 'pops'].includes(k)) st[k] = v.map(ref);
    else st[k] = v;
  }
  st.slots = S.slots.map(x => x.kind === 'human' && x.owner === 'local' ? { kind: 'bot', owner: 'local', name: x.name } : { ...x });   // the leaving host's own seats get bots
  st.full = true;
  return st;
}
function adoptState(st, mySlot) {   // the new host takes over the game, from a full hand-over or from its last update
  const wpn = id => WEAPONS.find(w => w.id === id) || [CLUSTER_CHILD, STRIKE_CHILD, WARHEAD, TIMER_BLAST].find(w => w.id === id) || WEAPONS[0];
  for (const k of Object.keys(st)) if (k !== 'surf' && k !== 'full' && k !== 'hk') S[k] = st[k];
  if (Array.isArray(st.surf) && st.surf.length === W) S.surf = Float32Array.from(st.surf);
  const tank = i => S.tanks.find(t => t.i === i) || null;
  const unref = o => { for (const k of TANK_REFS) if (o[k] && o[k].$t !== undefined) o[k] = tank(o[k].$t); if (o.w && o.w.$w) o.w = wpn(o.w.$w); return o; };
  for (const k of ['proj', 'flames', 'clouds', 'marks', 'timers', 'pops']) S[k] = (S[k] || []).map(unref);
  if (!st.full) {   // only the last update: fill in what the players' copy leaves out, and replay a shot that was in the air
    S.tanks.forEach(t => { t.mem = t.mem || {}; t.rdmg = t.rdmg || 0; t.rkills = t.rkills || 0; t.rbonus = t.rbonus || 0; t.burn = 0; t.falling = false; t.fallV = 0; t.fallFrom = t.y; t.chuteOpen = !!t.chute; });
    S.stock.forEach(x => { if (x) { x.dmg = x.dmg || 0; x.ammo = WEAPONS.map((w, wi) => x.ammo[wi] !== undefined ? x.ammo[wi] : w.start); } });
    S.clouds.forEach(c => { c.rainT = c.rain || 0; });
    S.proj = []; S.booms = []; S.pops = []; S.bolts = [];
    if (S.mode === 'play' && S.phase === 'resolve') { S.phase = 'aim'; S.waitT = 0; }
    S.slots = S.slots.map((x, i) => i === mySlot ? { kind: 'human', owner: 'local', name: x.name } : x.kind === 'human' && x.online ? { kind: 'human', owner: 'away', name: x.name } : x.kind === 'human' ? { kind: 'bot', owner: 'local', name: x.name } : { kind: x.kind, owner: 'local', name: x.name });
  } else S.slots = S.slots.map((x, i) => i === mySlot ? { kind: 'human', owner: 'local', name: x.name } : x.kind === 'human' && x.owner !== 'local' ? { ...x, owner: 'away' } : x);
  S.nextId = Math.max(S.nextId || 1, 1000000) + ((Math.random() * 1000) | 0); S.bot = null; S.trade = null; S.awayUntil = Date.now() + 15000;
  S.texts.push({ x: W / 2, y: TOP + 40, t: S.slots[mySlot].name + ' is the host now', c: '#ffffff', life: 3, big: false });
}
function handOver() {   // the leaving host gives the game to the next person in it
  const next = NET.conns.filter(c => c.open && c.slot >= 0 && S.slots[c.slot] && S.slots[c.slot].kind === 'human').sort((a, b) => a.slot - b.slot)[0];
  if (!next) return false;
  try { next.send({ t: 'becomeHost', key: NET.hostKey, state: hostState() }); } catch (e) { return false; }
  return true;
}
function hostGone(silent) {
  NET.status = "The host's connection dropped. Waiting for them..."; NET.quiet = 0;
  clearTimeout(NET.awayT); NET.awayT = setTimeout(() => { if (NET.role === 'client') leaveOnline('The host left the room.'); }, 120000);
  planTakeover(silent);
}
function planTakeover(silent) {   // the host vanished: the first player in seat order takes over, then the next, and so on
  clearTimeout(NET.takeT);
  const online = S.slots.map((x, i) => x.kind === 'human' && x.online ? i : -1).filter(i => i >= 0);
  const rank = online.indexOf(NET.mySlot); if (rank < 0 || !S.hk) return;
  // in the lobby the host is often sharing the invite in another app, so wait longer before taking the room
  // (a host that went silent has already had that wait)
  NET.takeT = setTimeout(() => { if (NET.role === 'client' && NET.status.indexOf('dropped') >= 0) takeOver(S.hk, JSON.parse(JSON.stringify({ ...S, surf: Array.from(S.surf) })), true); }, (S.mode === 'menu' && !silent ? 20000 : 4000) + rank * 5000);
}
// A host whose page stopped (phone locked, app switched, tab hidden or closed on a phone) can leave its connection
// open, so the room never hears that it left. Players notice the silence instead: a host sends something at least
// every 2 seconds. The count only runs while this page runs, so a player whose own phone slept doesn't blame the host,
// and a ping to the relay tells "the host went quiet" apart from "my own connection died".
function watchHost(dt) {
  const link = NET.link;
  if (NET.role !== 'client' || !link || !NET.hostConn || NET.status.indexOf('Joined') !== 0) { NET.quiet = 0; return; }
  NET.quiet = (NET.quiet || 0) + Math.min(dt, 0.25);
  const limit = S.mode === 'menu' ? 20 : 6, now = performance.now();
  if (NET.quiet < limit - 3) { link.pingAt = 0; return; }
  if (!link.pingAt || now - link.pingAt > 1000) { link.pingAt = now; link.send('ping'); }
  if (NET.quiet < limit) return;
  if (link.pongAt && now - link.pongAt < 2500) hostGone(true);   // the relay answers but the host doesn't
  else if (NET.quiet > limit + 4) { link.close(); NET.link = null; NET.hostConn = null; NET.quiet = 0; retryOnline(true); }   // our own connection is dead: reconnect
}
function takeOver(key, st, fromSnap) {
  const code = NET.code, mySlot = NET.mySlot, next = genKey();
  clearTimeout(NET.awayT); clearTimeout(NET.takeT);
  try { if (NET.link) NET.link.close(); } catch (e) { /* ignore */ }
  NET.link = null; NET.hostConn = null; NET.status = 'Taking over as host...';
  let tries = 0;
  const go = () => {
    const link = connectRoom(code, true, key, {
      ok() {
        NET.role = 'host'; NET.code = code; NET.hostKey = next; NET.players = {}; NET.conns = []; NET.awaySince = 0; NET.status = '';
        adoptState(st, mySlot); rememberRoom(code, mySlot); sfx.beep(700);
        NET.link = link; hostLinkHandlers(link);
      },
      refused(why) {   // the old host is still leaving, someone else took over first, or later someone replaced us
        NET.link = null;
        if (why === 'taken' && NET.role !== 'host' && ++tries < (fromSnap ? 2 : 12)) { setTimeout(go, 700); return; }
        NET.role = 'client'; NET.mySlot = mySlot; NET.conns = []; NET.players = {}; NET.status = 'Rejoining room ' + code + '...'; clientConnect(code, false);
      },
      msg(m) { if (NET.onHostMsg) NET.onHostMsg(m); },
      lost() { NET.link = null; if (NET.role === 'host' || NET.role === 'client') retryOnline(); },
    }, next);
    NET.link = link;
  };
  go();
}
function clientMsg(d) {
  if (!d || typeof d !== 'object') return;
  if (d.t === 'welcome') { const again = NET.role === 'client' && NET.mySlot === (d.slot | 0); NET.role = 'client'; NET.mySlot = d.slot | 0; NET.code = NET.code || NET.joinCode; NET.status = 'Joined room ' + NET.code; rememberRoom(NET.code, NET.mySlot); NET.rejoinTries = 0; if (!again) sfx.beep(820); }
  else if (d.t === 'becomeHost' && typeof d.key === 'string' && d.state) takeOver(d.key, d.state, false);
  else if (d.t === 'full') leaveOnline('That room is full.');
  else if (d.t === 'snap' && NET.role === 'client') applySnap(d.s);
}
function send(msg) { if (NET.hostConn && NET.hostConn.open) NET.hostConn.send(msg); }

function packState(withSurf) {
  return {
    mode: S.mode, rounds: S.rounds, round: S.round, wind: S.wind, settings: S.settings, cur: S.cur, g: S.g, turn: S.turn, turnNo: S.turnNo, phase: S.phase, aimT: Math.round((S.aimT || 0) * 10) / 10,
    slots: S.slots.map(s => ({ kind: s.kind, name: s.name, online: s.owner !== 'local', idle: s.idle ? 1 : 0 })),
    tanks: S.tanks.map(t => ({ i: t.i, x: r1(t.x), y: r1(t.y), hp: Math.ceil(t.hp), ang: r1(t.ang), pow: r1(t.pow), wi: t.wi, alive: t.alive, shield: Math.ceil(t.shield), chute: t.chuteOpen, deflect: t.deflect || 0, plate: Math.ceil(t.plate || 0), coat: t.coat ? 1 : 0, rebound: t.rebound || 0, sight: t.sight ? 1 : 0, dflash: t.dflash > 0 ? 1 : 0 })),
    stock: S.stock.map(st => st && ({ cash: st.cash, ammo: st.ammo, shields: st.shields, chutes: st.chutes, deflects: st.deflects || 0, plates: st.plates || 0, coats: st.coats || 0, rebounds: st.rebounds || 0, sights: st.sights || 0, aimHelp: st.aimHelp || 0, wins: st.wins, kills: st.kills, earn: st.earn })),
    helpTurn: S.helpTurn, botLevel: S.botLevel, windTurns: S.windTurns, hk: NET.role === 'host' ? NET.hostKey : undefined, sudden: !!S.sudden, oorLeft: S.oorLeft || 0, roundDraw: !!S.roundDraw, trade: S.trade, tradeNote: S.tradeNote,
    proj: S.proj.map(p => p.w.kind === 'guided' ? { id: p.id, x: r1(p.x), y: r1(p.y), vx: r1(p.vx), vy: r1(p.vy), c: p.w.color, k: p.w.kind, f: Math.round(p.fuel * 10) / 10, o: p.owner ? p.owner.i : -1 } : { id: p.id, x: r1(p.x), y: r1(p.y), vx: r1(p.vx), vy: r1(p.vy), c: p.w.color, k: p.w.kind }),
    booms: S.booms.map(b => ({ id: b.id, x: r1(b.x), y: r1(b.y), r: b.r, t: r1(b.t * 10) / 10, dur: b.dur, nuke: b.nuke, color: b.color, kill: b.kill, ring: b.ring, swirl: b.swirl, quake: b.quake })),
    flames: S.flames.map(f => ({ id: f.id, x0: f.x0 | 0, x1: f.x1 | 0, t: r1(f.t) })),
    clouds: S.clouds.map(c => ({ id: c.id, x0: c.x0 | 0, x1: c.x1 | 0, y: c.y | 0, rain: r1(c.rainT), turns: c.turns })),
    marks: S.marks.map(m => ({ x: m.x | 0, y: m.y | 0 })),
    timers: S.timers.map(b => ({ x: b.x | 0, y: b.y | 0 })),
    bolts: S.bolts.map(b => ({ id: b.id, pts: b.pts, t: r1(b.t) })),
    slow: Math.round(S.slow * 100) / 100,
    callout: S.callout && S.callout.life > 0 ? { t: S.callout.t, life: r1(S.callout.life), c: S.callout.c } : null,
    texts: S.texts.map(t => ({ x: t.x | 0, y: t.y | 0, t: t.t, c: t.c, life: r1(t.life), big: t.big })),
    reacts: (S.reacts || []).map(r => ({ id: r.id, i: r.i, e: r.e, life: r1(r.life) })),
    shopPending: S.shopPending, roundWinner: S.roundWinner, matchWinner: S.matchWinner, flash: r1(S.flash), terrV: S.terrV,
    surf: withSurf ? Array.from(S.surf, v => Math.round(v)) : undefined,
  };
}
function applySnap(s) {
  if (!s || typeof s !== 'object') return;
  for (const k of ['settings', 'cur', 'g', 'mode', 'rounds', 'round', 'wind', 'turn', 'turnNo', 'phase', 'slots', 'tanks', 'stock', 'proj', 'booms', 'flames', 'clouds', 'marks', 'timers', 'bolts', 'slow', 'callout', 'texts', 'reacts', 'shopPending', 'roundWinner', 'matchWinner', 'flash', 'terrV', 'helpTurn', 'botLevel', 'windTurns', 'hk', 'sudden', 'oorLeft', 'roundDraw', 'trade', 'tradeNote', 'aimT']) if (k in s) S[k] = s[k];
  if (Array.isArray(s.surf) && s.surf.length === W) S.surf = Float32Array.from(s.surf);
  NET.lastSnapAt = performance.now();
}
// Send each player only the parts of the game that changed since their last update,
// and nothing at all while the game sits still (apart from a small keep-alive).
function broadcast(dt) {
  if (NET.role !== 'host' || !NET.conns.length) return;
  NET.snapT += dt;
  if (NET.snapT < 0.05) return;
  NET.snapT = 0;
  const st = packState(false), parts = {};
  for (const k in st) if (st[k] !== undefined) parts[k] = JSON.stringify(st[k]);
  let surf = null;
  const now = performance.now(), open = NET.conns.filter(c => c.open), groups = new Map();
  for (const c of open) {
    c.last = c.last || {};
    const o = [];
    for (const k in parts) if (c.last[k] !== parts[k]) { o.push('"' + k + '":' + parts[k]); c.last[k] = parts[k]; }
    if (c.terrV !== S.terrV) { surf = surf || JSON.stringify(Array.from(S.surf, v => Math.round(v))); o.push('"surf":' + surf); c.terrV = S.terrV; }
    if (!o.length && now - (c.sentAt || 0) < 2000) continue;
    c.sentAt = now;
    const msg = '{"t":"snap","s":{' + o.join(',') + '}}';
    if (!groups.has(msg)) groups.set(msg, []);
    groups.get(msg).push(c);
  }
  for (const [msg, cs] of groups) {
    if (cs.length === open.length && cs.length > 1 && NET.link) NET.link.send('*:' + msg);   // one message for everyone
    else for (const c of cs) c.sendRaw(msg);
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
function newStock() { return { cash: 0, ammo: WEAPONS.map(w => w.start), shields: 0, chutes: 0, deflects: 0, plates: 0, coats: 0, rebounds: 0, sights: 0, aimHelp: AIM_HELP_PER_GAME, wins: 0, kills: 0, dmg: 0, earn: 0 }; }
function activeSlots() { return S.slots.map((s, i) => s.kind !== 'off' ? i : -1).filter(i => i >= 0); }
// Match counter: the host (or the one device) tells the rooms Worker that a match started or finished,
// with only how many people and bots played. No names, no ids. If it fails, nothing waits for it.
function countMatch(kind) {
  if (NET.role === 'client' || !/^https:\/\//.test(ROOMS_URL) || typeof fetch !== 'function') return;
  const humans = S.slots.filter(s => s.kind === 'human').length, bots = S.slots.filter(s => s.kind === 'bot').length;
  try {
    fetch(ROOMS_URL.replace(/\/+$/, '') + '/count', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ kind, online: NET.role === 'host', humans, bots, rounds: S.rounds }) }).catch(() => {});
  } catch (e) { /* counting is optional */ }
}
function startMatch() {
  if (activeSlots().length < 2) { sfx.click(); return; }
  goFullscreen();
  countMatch('start');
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
    const x = Math.round((k + 0.5) / n * W + rand(-1, 1) * (n > 6 ? 0.12 : 0.22) * W / n);
    let m = 0; for (let d = -12; d <= 12; d++) m += S.surf[clamp(x + d, 0, W - 1)]; m /= 25;
    for (let d = -12; d <= 12; d++) S.surf[clamp(x + d, 0, W - 1)] = m;
    const st = S.stock[i]; let shield = 0, deflect = 0, plate = 0, coat = 0, rebound = 0; if (st.shields > 0) { st.shields--; shield = 50; } if (st.deflects > 0) { st.deflects--; deflect = 3; }
    if (st.plates > 0) { st.plates--; plate = 45; } if (st.coats > 0) { st.coats--; coat = 1; } if (st.rebounds > 0) { st.rebounds--; rebound = 1; } let sight = 0; if (st.sights > 0) { st.sights--; sight = 1; }
    return { i, x, y: m, hp: 100, ang: x < W / 2 ? 60 : 120, pow: 55, wi: 0, alive: true, shield, deflect, plate, coat, rebound, sight, chuteOpen: false, falling: false, fallV: 0, fallFrom: 0, rdmg: 0, rkills: 0, rbonus: 0, burn: 0, mem: {} };
  });
  S.tanks.sort((a, b) => a.i - b.i);
  S.terrV++;
  S.proj = []; S.booms = []; S.flames = []; S.clouds = []; S.marks = []; S.timers = []; S.bolts = []; S.pops = []; S.texts = []; S.slow = 1;
  S.wind = Math.round(rand(-1, 1) * WIND_MAX[S.cur.wind]); S.windTurns = {};
  S.turn = S.round % S.tanks.length; S.turnNo++; S.phase = 'aim'; S.bot = null; S.waitT = 0;
  S.roundWinner = -1; S.mode = 'play'; S.quiet = 0; S.sudden = false; S.roundTurns = 0; S.hpSum = -1; S.oorLeft = 0; S.roundDraw = false;
  const by = TOP + (S.tanks.length > 6 ? 80 : 60);   // below the health strip (two rows past 6 players)
  addText(W / 2, by, 'Round ' + (S.round + 1) + ' of ' + S.rounds, '#ffd34d', 3.5);
  addText(W / 2, by + 22, settingsText(S.cur), '#8fe9ff', 3.5);
}
// ---- Out of range: when no living tank can reach any other, everyone gets one last turn, then the round is a draw.
// "Reach" is judged generously so a round is never called off while a hit is still possible: every angle, at the
// tank's own top power (and a few lower powers), with the strongest wind this round's setting allows either way,
// with walls, the ceiling and wrap counted, and with hills ignored (they can be dug or blown away). Every weapon the
// tank holds counts with its own blast size; shells that travel along the ground or steer themselves always count as reaching.
const REACH_ALWAYS = ['roll', 'skip', 'drill', 'seek', 'guided', 'bounce'];
const REACH_AREA = { fire: 100, acid: 105, shove: 130, vortex: 160, storm: 270, quake: 230 };
function reachOf(w) { if (REACH_ALWAYS.includes(w.kind)) return Infinity; if (!(w.dmg > 0)) return 0; return REACH_AREA[w.kind] || w.r + TR + 8; }
function pathNear(x, y, vx, vy, wind, R, split, targets) {   // does this shell's open-air path come within R of a target?
  for (let k = 0; k < 1400; k++) {
    vx += windAcc(wind) * STEP; vy += S.g * STEP; x += vx * STEP; y += vy * STEP;
    if (S.cur.edges === 'bounce' && y < TOP && vy < 0) { y = 2 * TOP - y; vy = -vy * 0.85; }
    if (x < 0 || x >= W) {
      if (S.cur.edges === 'wrap') x = ((x % W) + W) % W;
      else if (S.cur.edges === 'bounce') { x = clamp(x < 0 ? -x : 2 * (W - 1) - x, 0, W - 1); vx = -vx * 0.85; }
      else return false;
    }
    if (split && vy > 0) {   // Cluster Bomb and Triple Nuke: follow each piece from the top of the arc
      for (const [dvx, dvy] of split.parts) if (pathNear(x, y, vx + dvx, vy + dvy, wind, split.R, null, targets)) return true;
      return false;
    }
    for (const o of targets) if (Math.hypot(o.x - x, o.y - 7 - y) < R) return true;
    if (y > FLOOR + 30) return false;
  }
  return false;
}
function canReach(t, targets) {
  const st = S.stock[t.i]; if (!st || !targets.length) return false;
  let R = 0; const splits = [];
  WEAPONS.forEach((w, wi) => {
    if (!hasAmmo(st.ammo[wi])) return;
    if (w.kind === 'cluster') splits.push({ R: CLUSTER_CHILD.r + TR + 8, parts: [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5].flatMap(k => [[k * 34, -20], [k * 34, 30]]) });
    else if (w.kind === 'triple') splits.push({ R: WARHEAD.r + TR + 8, parts: [[-70, 0], [0, 0], [70, 0]] });
    else R = Math.max(R, reachOf(w));
  });
  if (R === Infinity) return true;
  // quick bound first: the farthest any shell could travel sideways, or climb, at full launch speed in both directions
  // with the strongest wind; a target past that is out of reach in any edge setting, so no paths need tracing for it
  const top0 = maxPow(t), v0 = top0 * VS, wmax = Math.abs(windAcc(WIND_MAX[S.cur.wind] || 0)), y0 = t.y - 13;
  const T = (v0 + Math.sqrt(v0 * v0 + 2 * S.g * Math.max(0, FLOOR + 30 - y0))) / S.g, spread = splits.length ? 85 * T : 0;
  const Rall = Math.max(R, ...splits.map(sp => sp.R)), D = v0 * T + 0.5 * wmax * T * T + spread + 18, apex = y0 - v0 * v0 / (2 * S.g) - 18;
  targets = targets.filter(o => { const dx = Math.abs(o.x - t.x), gap = S.cur.edges === 'wrap' ? Math.min(dx, W - dx) : dx; return gap <= D + Rall && o.y - 7 >= apex - Rall; });
  if (!targets.length) return false;
  const top = top0, pows = [...new Set([top, top * 0.75, top * 0.5, top * 0.3].map(v => Math.max(5, Math.round(v))))];
  const wm = WIND_MAX[S.cur.wind] || 0, winds = wm ? [wm, -wm, 0] : [0];
  for (const wind of winds) for (const pow of pows) for (let ang = 0; ang <= 180; ang++) {
    const a = ang * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a), x = t.x + c * 18, y = t.y - 13 - sn * 18, vx = c * pow * VS, vy = -sn * pow * VS;
    if (R > 0 && pathNear(x, y, vx, vy, wind, R, null, targets)) return true;
    for (const sp of splits) if (pathNear(x, y, vx, vy, wind, 0, sp, targets)) return true;
  }
  return false;
}
function allOutOfRange(alive) {   // strongest tanks first, so the usual answer (someone can reach) comes quickly
  return alive.slice().sort((a, b) => maxPow(b) - maxPow(a)).every(t => !canReach(t, alive.filter(o => o !== t)));
}
function nextTurn() {
  const alive = S.tanks.filter(t => t.alive);
  if (alive.length <= 1) { endRound(); return; }
  if (!S.sudden) {   // before sudden death: a round where nobody can reach anybody ends as a draw after one last turn each
    if (allOutOfRange(alive)) {
      if (!(S.oorLeft > 0)) { S.oorLeft = alive.length; addText(W / 2, TOP + 60, 'Out of range! Nobody can reach anybody. One last turn each, then the round is a draw.', '#8fe9ff', 4, true); }
      else if (--S.oorLeft <= 0) { S.roundDraw = true; endRound(); return; }
    } else if (S.oorLeft > 0) { S.oorLeft = 0; addText(W / 2, TOP + 60, 'Back in range: the round goes on', '#8fe9ff', 3); }
  }
  // No one hurt for a while (hurt tanks can't fire far): lift the power limit, and end a round that drags on far too long.
  const hpSum = alive.reduce((a, t) => a + t.hp + (t.shield || 0), 0);
  S.quiet = hpSum < S.hpSum - 0.5 ? 0 : (S.quiet || 0) + 1; S.hpSum = hpSum; S.roundTurns = (S.roundTurns || 0) + 1;
  if (!S.sudden && !(S.oorLeft > 0) && S.quiet >= alive.length * 2 + 2) { S.sudden = true; addText(W / 2, TOP + 60, 'Sudden death: everyone fires at full power', '#ff8a5c', 3.5, true); }
  if (S.roundTurns >= 90) { S.timeUp = true; endRound(); return; }
  if (S.marks.length || S.timers.length) { dropStrikes(); return; }   // marked spots and time bombs go off before the next player aims
  for (const c of S.clouds) if (c.turns > 0) { c.turns--; c.rainT = 2.2; }
  const ended = S.tanks[S.turn], wt = S.windTurns || (S.windTurns = {});
  if (ended) wt[ended.i] = (wt[ended.i] || 0) + 1;   // a skipped turn counts too
  let k = S.turn;
  for (let n = 0; n < S.tanks.length; n++) { k = (k + 1) % S.tanks.length; if (S.tanks[k].alive) break; }
  S.turn = k; S.turnNo++; S.phase = 'aim'; S.bot = null; S.waitT = 0;
  if (WIND_MAX[S.cur.wind] && S.tanks.every(t => !t.alive || (wt[t.i] || 0) >= 2)) changeWind();
}
// The wind (or a calm spell with none) holds until every tank still standing has had two turns in it,
// then changes by a clear amount within the wind setting's limit, with a notice on screen.
function changeWind() {
  const wm = WIND_MAX[S.cur.wind], gap = Math.max(1, Math.round(wm / 3)), was = S.wind;
  let w = was; for (let n = 0; n < 30 && Math.abs(w - was) < gap; n++) w = Math.round(rand(-1, 1) * wm);
  S.wind = w; S.windTurns = {};
  addText(W / 2, TOP + 84, w === 0 ? 'The wind dies down' : was === 0 ? 'The wind picks up: ' + Math.abs(w) + (w > 0 ? ' to the right' : ' to the left') : 'The wind changes: ' + Math.abs(w) + (w > 0 ? ' to the right' : ' to the left'), '#8fe9ff', 3);
}
function dropStrikes() {
  S.shotId = (S.shotId || 0) + 1;
  for (const m of S.marks) for (let k = 0; k < 3; k++) {
    S.proj.push({ id: S.nextId++, x: clamp(m.x + (k - 1) * 26 + rand(-4, 4), 0, W - 1), y: TOP - 30, vx: 0, vy: 120, w: STRIKE_CHILD, owner: m.owner, age: 1, bounces: 0, rolling: false, child: true, delay: k * 0.35, shot: S.shotId });
  }
  if (S.marks.length) addText(W / 2, TOP + 40, 'Sky strike incoming!', '#ff8a8a');
  for (const b of S.timers) detonate({ w: TIMER_BLAST, owner: b.owner }, b.x, b.y);
  S.marks = []; S.timers = []; S.phase = 'resolve'; S.waitT = 0; S.bot = null; S.slowBudget = Math.max(S.slowBudget, 1.2);
}
function endRound() {
  const alive = S.tanks.filter(t => t.alive);
  const draw = !!S.roundDraw && alive.length > 1;
  const w = draw ? null : alive.length === 1 ? alive[0] : S.timeUp && alive.length ? alive.slice().sort((a, b) => b.hp - a.hp)[0] : null;
  const share = draw ? Math.round(150 / alive.length) : 0;   // a draw: the $150 win bonus is split among the tanks still standing
  if (draw) addText(W / 2, TOP + 60, 'Out of range: the round is a draw. The $150 bonus is split, $' + share + ' each.', '#8fe9ff', 4, true);
  S.roundDraw = draw; S.oorLeft = 0;
  if (S.timeUp && w) addText(W / 2, TOP + 60, "Time's up! " + S.slots[w.i].name + ' has the most health left.', '#ffd34d', 3.5);
  S.timeUp = false;
  S.roundWinner = w ? w.i : -1;
  for (const t of S.tanks) {
    const st = S.stock[t.i];
    st.earn = 50 + Math.min(250, Math.round(t.rdmg)) + t.rkills * 100 + (w === t ? 150 : 0) + (draw && t.alive ? share : 0) + (t.rbonus || 0);
    st.cash += st.earn;
  }
  if (w) { S.stock[w.i].wins++; commentary(w.hp < 15 ? 'lowWin' : 'lastStanding', w, null); }
  S.endT = 0; S.proj = []; S.flames = []; S.clouds = []; S.marks = []; S.timers = []; S.pops = []; S.slow = 1;
  if (S.round + 1 >= S.rounds) {
    let best = -1, bs = -1;
    let tie = false;
    for (const t of S.tanks) { const st = S.stock[t.i], sc = st.wins * 10000 + st.kills * 100 + st.dmg / 10; if (sc > bs) { bs = sc; best = t.i; tie = false; } else if (sc === bs) tie = true; }
    S.matchWinner = tie ? -1 : best; S.mode = 'matchEnd'; sfx.win(); countMatch('end');
  } else { S.mode = 'roundEnd'; sfx.beep(660); }
}
function refillKit() {   // the standard kit comes back after every round, before the shop, so purchases add on top
  for (const st of S.stock) if (st) WEAPONS.forEach((w, wi) => { if (w.start > 0 && (st.ammo[wi] || 0) < w.start) st.ammo[wi] = w.start; });
}
function goShop() {
  if (S.mode !== 'roundEnd') return;
  refillKit();
  S.shopPending = [];
  for (const t of S.tanks) { const s = S.slots[t.i]; if (s.kind === 'bot') botShop(t.i); else if (s.kind === 'human' && !s.idle) S.shopPending.push(t.i); }   // an away player doesn't hold up the shop
  for (const i of activeSlots()) if (!S.tanks.some(t => t.i === i) && S.slots[i].kind === 'human') S.shopPending.push(i);
  S.mode = 'shop';
  if (!S.shopPending.length) nextRound();
}
function nextRound() { S.round++; S.shopPending = []; S.trade = null; S.tradeNote = null; startRound(); }
function buy(slot, id) {
  if (S.mode !== 'shop' || !S.shopPending.includes(slot)) return false;
  const it = SHOP.find(x => x.id === id), st = S.stock[slot];
  if (!it || !st || st.cash < it.price) return false;
  st.cash -= it.price;
  if (it.type === 'w') st.ammo[it.wi] = Math.min(99, (st.ammo[it.wi] || 0) + 1);
  else { const f = ITEM_FIELD[it.id]; st[f] = Math.min(9, (st[f] || 0) + 1); }
  return true;
}
// ---- trading between rounds: one player offers one thing (cash or an item) for one thing (or as a gift); the other accepts or declines
const TRADE_CASH = [25, 50, 100, 200];
function tradeHas(st, g) {   // g = { id: '$' or a shop id, n }
  if (!st || !g) return false;
  if (g.id === '$') return TRADE_CASH.includes(g.n) && st.cash >= g.n;
  const it = SHOP.find(x => x.id === g.id); return !!it && g.n === 1 && ownedOf(st, it) >= 1;
}
function tradeMove(from, to, g) {
  if (!g) return;
  if (g.id === '$') { from.cash -= g.n; to.cash += g.n; return; }
  const it = SHOP.find(x => x.id === g.id);
  if (it.type === 'w') { from.ammo[it.wi]--; to.ammo[it.wi] = Math.min(99, (to.ammo[it.wi] || 0) + 1); }
  else { const f = ITEM_FIELD[it.id]; from[f]--; to[f] = Math.min(9, (to[f] || 0) + 1); }
}
function tradeName(g) { if (!g) return 'nothing'; if (g.id === '$') return '$' + g.n; const it = SHOP.find(x => x.id === g.id); return '1 ' + (it ? it.name : '?'); }
function canTrade(a, b) { return S.mode === 'shop' && a !== b && S.shopPending.includes(a) && S.shopPending.includes(b) && S.slots[a] && S.slots[b] && S.slots[a].kind === 'human' && S.slots[b].kind === 'human'; }
function cleanGood(g) { return g && typeof g.id === 'string' && fin(g.n) ? { id: g.id, n: g.n | 0 } : null; }
function offerTrade(from, to, give, get) {   // host
  give = cleanGood(give); get = cleanGood(get);
  if (S.trade || !canTrade(from, to) || !give || !tradeHas(S.stock[from], give)) return;
  if (get && !(tradeHas(S.stock[to], get))) return;
  if (get && get.id === give.id) return;
  S.trade = { id: S.nextId++, from, to, give, get };
}
function answerTrade(slot, yes) {   // host
  const tr = S.trade; if (!tr || tr.to !== slot) return;
  S.trade = null;
  const a = S.stock[tr.from], b = S.stock[tr.to];
  if (yes && canTrade(tr.from, tr.to) && tradeHas(a, tr.give) && (!tr.get || tradeHas(b, tr.get))) {
    tradeMove(a, b, tr.give); tradeMove(b, a, tr.get);
    S.tradeNote = { t: S.slots[tr.to].name + ' took the trade: ' + tradeName(tr.give) + (tr.get ? ' for ' + tradeName(tr.get) : ' as a gift') + '.', at: S.nextId++ };
    sfx.buy();
  } else S.tradeNote = { t: S.slots[tr.to].name + (yes ? " couldn't take the trade (something changed)." : ' said no to the trade.'), at: S.nextId++ };
}
function cancelTrade(slot) { if (S.trade && (S.trade.from === slot || slot < 0)) S.trade = null; }
function checkout(slot, list) {
  if (S.mode !== 'shop' || !S.shopPending.includes(slot)) return;
  for (const e of list.slice(0, 40)) {
    if (!Array.isArray(e) || typeof e[0] !== 'string' || !fin(e[1])) continue;
    for (let q = 0; q < Math.min(99, e[1] | 0); q++) if (!buy(slot, e[0])) break;
  }
  shopDone(slot);
}
function shopDone(slot) {
  if (S.mode !== 'shop') return;
  if (S.trade && (S.trade.from === slot || S.trade.to === slot)) S.trade = null;
  S.shopPending = S.shopPending.filter(x => x !== slot);
  if (!S.shopPending.length) nextRound();
}
function botShop(slot) {
  const st = S.stock[slot]; if (!st) return;
  for (let guard = 0; guard < 14 && st.cash >= 40; guard++) {
    let pick = null;
    if (st.chutes < 1 && st.cash >= 60 && Math.random() < 0.5) pick = 'chute';
    else if (st.shields < 1 && st.cash >= 120 && Math.random() < 0.35) pick = 'shield';
    else if (!st.deflects && st.cash >= 180 && Math.random() < 0.25) pick = 'deflect';
    else if (!st.plates && st.cash >= 150 && Math.random() < 0.2) pick = 'plate';
    else if (!st.coats && st.cash >= 90 && Math.random() < 0.12) pick = 'coat';
    else if (!st.rebounds && st.cash >= 200 && Math.random() < 0.12) pick = 'rebound';
    else if (st.cash >= 500 && Math.random() < 0.3 * (S.botLevel === 'easy' ? 0.2 : S.botLevel === 'normal' ? 0.5 : 1)) pick = 'doom';
    else if (st.cash >= 250 && Math.random() < 0.35 * (S.botLevel === 'easy' ? 0.3 : S.botLevel === 'normal' ? 0.6 : 1)) pick = 'big';
    else { const opts = SHOP.filter(o => o.price <= st.cash && o.type === 'w' && o.id !== 'mound' && o.id !== 'dig'); if (opts.length) pick = opts[(Math.random() * opts.length) | 0].id; }
    if (!pick) break;
    const it = SHOP.find(x => x.id === pick);
    if (it.price > st.cash) continue;
    st.cash -= it.price;
    if (it.type === 'w') st.ammo[it.wi] = (st.ammo[it.wi] || 0) + 1; else { const f = ITEM_FIELD[it.id]; st[f] = (st[f] || 0) + 1; }
  }
}

// ------------------------------------------------------------------ combat (host)
function addText(x, y, t, c, life, big) { S.texts.push({ x: clamp(x, 80, W - 80), y, t, c, life: life || 1.8, big: !!big }); if (S.texts.length > 30) S.texts.shift(); }
function addBoom(x, y, r, color, nuke, kill) { S.booms.push({ id: S.nextId++, x, y, r, t: 0, dur: nuke ? 1.3 : kill ? 0.7 : 0.5, nuke: !!nuke, color, kill: !!kill }); if (nuke) S.flash = 1; }
function hurt(t, amt, by, kind) {
  if (!t.alive || amt <= 0) return;
  if (kind === 'heat' && t.coat) return;   // Heat Coat
  if ((kind || 'blast') === 'blast' && t.plate > 0) { const cut = Math.min(t.plate, amt / 3); t.plate -= cut; amt -= cut; if (cut >= 1) addText(t.x + 20, t.y - 64, 'plating -' + Math.round(cut), '#c8d0dc'); }
  if (t.shield > 0) { const a = Math.min(t.shield, amt); t.shield -= a; amt -= a; if (a >= 1) addText(t.x - 18, t.y - 52, 'shield -' + Math.round(a), '#8fe9ff'); if (amt <= 0) return; }
  amt = Math.min(amt, t.hp); t.hp -= amt;
  if (amt >= 1) addText(t.x, t.y - 40, '-' + Math.round(amt), '#ffb0a0');
  if (by === t && amt >= 3 && !S.selfHitShot) { S.selfHitShot = true; commentary('selfHit', t, t); }
  if (by && by !== t) { by.rdmg += amt; S.stock[by.i].dmg += amt; }
  if (t.hp <= 0.5) {
    t.hp = 0; t.alive = false;
    if (by && by !== t) { by.rkills++; S.stock[by.i].kills++; }
    const killer = by && by !== t ? by : null;
    if (killer) S.shotKills++;
    if (killer && S.shotKills >= 2) commentary('multiKill', killer, t);
    else if (S.curWeapon && S.curWeapon.nuke) commentary('nukeKill', killer, t);
    else if (!by) commentary('fallKO', null, t);
    else if (by !== t) commentary('knockout', killer, t);
    addBoom(t.x, t.y - 6, 30, '#ff8a2a', false, true);
    addText(t.x, t.y - 56, S.slots[t.i].name + ' is out!', '#ffffff');
  }
}
function damageArea(x, y, r, dmg, by) {
  for (const t of S.tanks) {
    if (!t.alive) continue;
    const d = Math.hypot(t.x - x, t.y - 7 - y);
    if (d < r + TR) { const f = clamp(1 - Math.max(0, d - TR) / r, 0, 1); if (dmg * f >= 1) hurt(t, dmg * f, by); }   // full damage within a tank's width of the centre, falling in a straight line to 0 at the edge
  }
}
function detonate(p, x, y) {
  S.curWeapon = p.w;   // lets a knockout know it came from a nuke
  try { detonateNow(p, x, y); } finally { S.curWeapon = null; }
}
function detonateNow(p, x, y) {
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
  if (w.kind === 'acid') {
    addBoom(x, y, 16, w.color, false);
    S.clouds.push({ id: S.nextId++, x0: Math.max(0, x - w.r), x1: Math.min(W - 1, x + w.r), y: TOP + 46, rainT: 2.2, turns: 2, owner: by });
    return;
  }
  if (w.kind === 'shove') {
    carve(x, y, 12); damageArea(x, y, w.r, w.dmg, by);
    S.booms.push({ id: S.nextId++, x, y, r: 120, t: 0, dur: 0.6, nuke: false, color: 'rgba(216,224,255,.5)', kill: false, ring: true });
    for (const t of S.tanks) {
      if (!t.alive) continue;
      const d = Math.abs(t.x - x); if (d > 120 || Math.abs(t.y - y) > 140) continue;
      const dir = t.x === x ? (Math.random() < 0.5 ? -1 : 1) : Math.sign(t.x - x);
      t.slide = (t.slide || 0) + dir * (25 + 85 * (1 - d / 120));
    }
    return;
  }
  if (w.kind === 'vortex') {
    carve(x, y, 10); damageArea(x, y, 18, 8, by);
    S.booms.push({ id: S.nextId++, x, y, r: 150, t: 0, dur: 0.7, nuke: false, color: w.color, kill: false, swirl: true });
    for (const t of S.tanks) {
      if (!t.alive) continue;
      const d = Math.abs(t.x - x); if (d < 16 || d > 150 || Math.abs(t.y - y) > 160) continue;
      t.slide = (t.slide || 0) - Math.sign(t.x - x) * Math.min(d - 14, 40 + 80 * (1 - d / 150));
    }
    S.pops.push({ x, y, t: 0.75, w: { id: 'vortexPop', kind: 'blast', r: w.r, dmg: w.dmg, color: w.color }, owner: by });
    return;
  }
  if (w.kind === 'storm') {
    carve(x, y, 10); damageArea(x, y, w.r, 10, by); addBoom(x, y, 14, w.color, false);
    const near = S.tanks.filter(t => t.alive && t !== by && Math.hypot(t.x - x, t.y - y) < 260).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y)).slice(0, 3);
    let fx = x, fy = y - 4;
    for (const t of near) {   // the bolt hops from tank to tank
      const pts = [fx | 0, fy | 0]; for (let k = 1; k < 6; k++) pts.push((fx + (t.x - fx) * k / 6 + rand(-10, 10)) | 0, (fy + (t.y - 10 - fy) * k / 6 + rand(-10, 10)) | 0);
      pts.push(t.x | 0, (t.y - 10) | 0);
      S.bolts.push({ id: S.nextId++, pts, t: 0.6 });
      hurt(t, w.dmg, by, 'heat'); fx = t.x; fy = t.y - 10;
    }
    if (!near.length) addText(x, y - 30, 'no tank in reach', '#7ff0ff');
    S.flash = Math.max(S.flash, 0.35);
    return;
  }
  if (w.kind === 'quake') {
    addBoom(x, y, 20, w.color, false);
    S.booms.push({ id: S.nextId++, x, y, r: w.r, t: 0, dur: 0.9, nuke: false, color: w.color, kill: false, quake: true });
    for (let xx = Math.max(0, Math.floor(x - w.r)); xx <= Math.min(W - 1, Math.ceil(x + w.r)); xx++) {
      const f = 1 - Math.abs(xx - x) / w.r;
      S.surf[xx] = Math.min(FLOOR - 2, S.surf[xx] + f * (45 + 18 * Math.sin(xx * 0.21)) + rand(0, 6) * f);
    }
    S.terrV++;
    for (const t of S.tanks) if (t.alive) { const d = Math.abs(t.x - x); if (d < w.r) hurt(t, w.dmg * (1 - d / w.r) + 4, by); }
    return;
  }
  if (w.kind === 'timer') {
    S.timers.push({ x, y: Math.min(y, S.surf[x | 0]) - 6, owner: by });
    addText(x, y - 30, 'tick... tick...', '#ffb02e');
    return;
  }
  if (w.kind === 'strike') {
    S.marks.push({ x, y: Math.min(y, S.surf[x | 0]), owner: by });
    addBoom(x, y, 10, w.color, false);
    addText(x, y - 30, 'target marked', '#ff8a8a');
    return;
  }
  carve(x, y, w.r * 0.85);
  const before = S.tanks.map(t => t.hp);
  damageArea(x, y, w.r, w.dmg, by);
  addBoom(x, y, w.r, w.color, w.nuke);
  if (!p.child && by) {
    const close = S.tanks.find((t, k) => t.alive && t !== by && Math.hypot(t.x - x, t.y - 7 - y) < w.r + 40 && before[k] - t.hp < 6);
    if (close) commentary('nearMiss', by, close);
  }
}
// A shell that touches a tank is a direct hit: bonus cash, and more if that hit knocks it out.
function hitTank(p, t, y) {
  if (t.rebound > 0 && p.owner && p.owner !== t && !p.rolling && !p.drilling && p.w.kind !== 'timer') {   // Rebound Spring
    const back = p.owner; t.rebound--; p.safe = t;   // never comes back down on the tank that bounced it
    p.vx = Math.sign((back.x - t.x) || -p.vx || 1) * Math.max(Math.abs(p.vx) * 0.9, 160); p.vy = -Math.max(Math.abs(p.vy) * 0.9, 220); p.owner = t; p.age = 0; p.fuel = 0;
    const d = Math.hypot(p.x - t.x, p.y - (t.y - 7)) || 1; p.x = t.x + (p.x - t.x) / d * (TR + 3); p.y = t.y - 7 + (p.y - (t.y - 7)) / d * (TR + 3);
    addText(t.x, t.y - 46, 'REBOUND!', '#ffe14d', 1.8, true); sfx.beep(990);
    return;
  }
  const by = p.owner, key = t.i, first = by && by !== t && !S.hitKeys.includes(key);
  if (p.w.kind === 'timer') { p.dead = true; S.timers.push({ x: t.x, y: t.y - 8, owner: by, stuck: t }); addText(t.x, t.y - 40, 'stuck!', '#ffb02e'); }
  else detonate(p, p.x, y === undefined ? p.y : y);
  if (!first) return;
  S.hitKeys.push(key);
  by.rbonus = (by.rbonus || 0) + 75;
  addText(t.x, t.y - 70, 'DIRECT HIT +$75', '#ffe14d', 2.2, true);
  if (t.alive) commentary('hit', by, t);
  if (!S.shotHadHit) { S.shotHadHit = true; by.streak = (by.streak || 0) + 1; if (by.streak >= 3) commentary('streak', by, t); }
  if (!t.alive) { by.rbonus += 100; addText(t.x, t.y - 96, 'KNOCKOUT +$100', '#ff7a5c', 2.6, true); }
}
function fire(t) {
  if (S.mode !== 'play' || S.phase !== 'aim' || S.tanks[S.turn] !== t || !t.alive) return;
  if (S.slots[t.i]) S.slots[t.i].missed = 0;
  const st = S.stock[t.i];
  if (!hasAmmo(st.ammo[t.wi])) t.wi = 0;
  if (st.ammo[t.wi] > 0) st.ammo[t.wi]--;
  t.pow = Math.min(t.pow, maxPow(t));
  if (S.lastShooter && !S.shotHadHit) S.lastShooter.streak = 0;
  S.lastShooter = t; S.shotHadHit = false;
  S.slowBudget = 1.5; S.hitKeys = []; S.shotKills = 0; S.selfHitShot = false; S.shotId = (S.shotId || 0) + 1;
  const w = WEAPONS[t.wi], a = t.ang * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), v = t.pow * VS;
  S.proj.push({ id: S.nextId++, x: t.x + c * 18, y: t.y - 13 - s * 18, vx: c * v, vy: -s * v, w, owner: t, age: 0, bounces: 0, rolling: false, shot: S.shotId, fuel: w.kind === 'guided' ? PILOT_FUEL : 0 });
  S.steer = 0;
  S.phase = 'resolve'; S.waitT = 0; S.bot = null;
}
function steerFor(p) {
  const o = p.owner; if (!o) return 0;
  if (S.slots[o.i] && S.slots[o.i].kind === 'bot') {   // bots steer toward the nearest enemy below them
    const sk = BOT_SKILL[S.botLevel] || BOT_SKILL.normal;
    if (p.vy < 0 || p.fuel > PILOT_FUEL * sk.steer) return 0;   // easier bots steer for less of the fuel
    let best = null, bd = 1e9; for (const t of S.tanks) if (t.alive && t !== o) { const d = Math.abs(t.x - p.x); if (d < bd) { bd = d; best = t; } }
    return !best || bd < 12 ? 0 : Math.sign(best.x - p.x);
  }
  return S.steerSlot === o.i ? clamp(S.steer | 0, -1, 1) : 0;
}
function edgeWrapBounce(p) {
  if (S.cur.edges === 'wrap') { p.x = ((p.x % W) + W) % W; return true; }
  if (S.cur.edges === 'bounce') { p.x = p.x < 0 ? -p.x : 2 * (W - 1) - p.x; p.x = clamp(p.x, 0, W - 1); p.vx = -p.vx * 0.85; return true; }
  return false;
}
// Fast shells (from pull request #8): a shell can move 15 to 20 pixels a step, so the points in between are checked too,
// the ground at every pixel column it crosses and tanks about every 4 pixels, along the path the step really took: past the ceiling and walls it is folded back the same way the
// step is (and carried round with wrap edges), so nothing is checked on the wrong side. The end point keeps its usual checks.
// Flights don't change; a shell only stops sooner where it used to skip through thin ground or a tank.
function foldPt(x, y, up) {
  let fx = false, fy = false;
  if (up && S.cur.edges === 'bounce' && y < TOP) { y = 2 * TOP - y; fy = true; }
  if (x < 0 || x >= W) {
    if (S.cur.edges === 'wrap') x = ((x % W) + W) % W;
    else if (S.cur.edges === 'bounce') { x = clamp(x < 0 ? -x : 2 * (W - 1) - x, 0, W - 1); fx = true; }
    else return null;   // open edges: it has left the map
  }
  return [x, y, fx, fy];
}
function sweep(x0, y0, x1, y1, up, tankAt) {   // first point between two steps that meets the ground or (tankAt) a tank, or null
  const adx = x1 > x0 ? x1 - x0 : x0 - x1, ady = y1 > y0 ? y1 - y0 : y0 - y1;
  if (x0 >= 0 && x1 >= 0 && x0 < W && x1 < W && y0 >= TOP && y1 >= TOP && adx <= 2 * LOW_R) {   // quick answer for the usual step high above everything
    if (lowV !== S.terrV || !lowMin) lowAround(0);
    const mx = (x0 + x1) / 2;
    if ((y0 > y1 ? y0 : y1) < lowMin[mx | 0]) {
      if (!tankAt) return null;
      const my = (y0 + y1) / 2, r = (adx + ady) / 2 + TR + 1;
      let near = false; for (const t of S.tanks) if (t.alive && Math.abs(t.x - mx) < r && Math.abs(t.y - 7 - my) < r) { near = true; break; }
      if (!near) return null;
    }
  }
  const len = Math.hypot(adx, ady), nt = Math.ceil(len / 4), n = Math.max(nt, Math.ceil(adx)), every = Math.max(1, Math.floor(n / Math.max(1, nt)));
  for (let k = 1; k < n; k++) {
    const f = k / n, q = foldPt(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, up); if (!q) return null;
    if (groundHit(q[0], q[1]) || (tankAt && k % every === 0 && tankAt(q[0], q[1]))) return q;
  }
  return null;
}
// the highest ground within LOW_R columns of each column, rebuilt when the ground changes, so most steps need no checks
const LOW_R = 12; let lowMin = null, lowV = -1;
function lowAround(x) {
  if (lowV !== S.terrV || !lowMin) { lowV = S.terrV; lowMin = new Float32Array(W); for (let c = 0; c < W; c++) { let m = FLOOR; for (let d = -LOW_R - 1; d <= LOW_R + 1; d++) { const v = S.surf[clamp(c + d, 0, W - 1)]; if (v < m) m = v; } lowMin[c] = m; } }
  return lowMin[clamp(x | 0, 0, W - 1)];
}
const anyTankAt = (x, y) => { for (const o of S.tanks) if (o.alive && Math.abs(o.x - x) < TR && Math.hypot(o.x - x, o.y - 7 - y) < TR) return true; return false; };
const groundHit = (x, y) => y >= S.surf[x | 0] || y >= FLOOR;
// Where an online player's guess of a shell lands once walls and the ceiling are counted (bounce or wrap edges)
function edgeGuess(x, y, flying) {
  if (flying && S.cur.edges === 'bounce' && y < TOP) y = 2 * TOP - y;
  if (S.cur.edges === 'bounce') { if (x < 0) x = -x; else if (x > W - 1) x = 2 * (W - 1) - x; x = clamp(x, 0, W - 1); }
  else if (S.cur.edges === 'wrap') x = ((x % W) + W) % W;
  return [x, y];
}
function stepProj(p, dt) {
  if (p.delay > 0) { p.delay -= dt; return; }
  if (p.drilling) {   // tunnels along under the surface until it is below a tank
    p.dist += 240 * dt;
    let nx = p.x + p.dir * 240 * dt;
    if (nx < 0 || nx >= W) {
      if (S.cur.edges === 'wrap') nx = (nx + W) % W;
      else if (S.cur.edges === 'bounce') { p.dir = -p.dir; nx = clamp(p.x, 0, W - 1); }
      else { detonate(p, clamp(p.x, 0, W - 1), S.surf[clamp(p.x | 0, 0, W - 1)]); return; }
    }
    p.x = nx; p.y = S.surf[nx | 0] + 12; p.vx = p.dir * 240; p.vy = 0;
    for (const t of S.tanks) if (t.alive && (t !== p.owner || p.dist > 60) && Math.abs(t.x - p.x) < 7) { detonate(p, p.x, S.surf[p.x | 0] + 2); return; }
    if (p.dist > 200) detonate(p, p.x, S.surf[p.x | 0] + 2);
    return;
  }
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
    for (const t of S.tanks) if (t.alive && t !== p.owner && Math.abs(t.x - p.x) < TR + 4 && Math.abs(t.y - p.y) < 20) { hitTank(p, t, p.y - 4); return; }
    return;
  }
  p.age += dt;
  if (p.w.kind === 'seek' && p.vy > 0) {   // homes in on the nearest tank on the way down
    let best = null, bd = 1e9;
    for (const t of S.tanks) if (t.alive && t !== p.owner) { const d = Math.hypot(t.x - p.x, t.y - p.y); if (d < bd) { bd = d; best = t; } }
    if (best) { const want = clamp((best.x - p.x) * 2.5, -320, 320); p.vx += (want - p.vx) * Math.min(1, 3 * dt); }
  }
  if (p.w.kind === 'guided' && p.fuel > 0) {   // the shooter pushes it sideways while the fuel lasts
    p.fuel = Math.max(0, p.fuel - dt);
    p.vx += steerFor(p) * PILOT_PUSH * dt;
  }
  for (const t of S.tanks) {   // Deflector field: one charge per enemy shot that heads into it
    if (!t.alive || t === p.owner) continue;
    const dx = p.x - t.x, dy = p.y - (t.y - 8), d = Math.hypot(dx, dy);
    if (d > DEFLECT_R || d < 1) continue;
    t.deflShots = t.deflShots || [];
    const caught = t.deflShots.includes(p.shot);
    if (!caught) {
      if (!(t.deflect > 0) || p.vx * dx + p.vy * dy >= 0) continue;   // no charge left, or moving away from the tank
      t.deflect--; t.deflShots.push(p.shot); if (t.deflShots.length > 20) t.deflShots.shift();
      t.dflash = 0.5; addText(t.x, t.y - 46, t.deflect ? 'deflected, ' + t.deflect + ' left' : 'deflector used up', '#c9a8ff'); commentary('deflected', p.owner, t);
    }
    const f = 2600 * (1 - d / DEFLECT_R) * (p.w.id === 'big' || p.w.id === 'doom' || p.w.id === 'warhead' ? 0.35 : 1);
    p.vx += dx / d * f * dt; p.vy += dy / d * f * dt;
  }
  const x0 = p.x, y0 = p.y;
  p.vx = windPush(p.vx, dt); p.vy += S.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
  const meets = (x, y) => S.tanks.some(t => t.alive && t !== p.safe && (t !== p.owner || p.age > 0.3) && Math.hypot(t.x - x, t.y - 7 - y) < TR);
  const early = sweep(x0, y0, p.x, p.y, p.vy < 0, meets);
  if (early) {   // touched ground or a tank partway through the step: stop there (turned round if it passed a wall or the ceiling first)
    p.x = early[0]; p.y = early[1]; if (early[2]) p.vx = -p.vx * 0.85; if (early[3]) p.vy = -p.vy * 0.85;
  }
  else if (S.cur.edges === 'bounce' && p.y < TOP && p.vy < 0) { p.y = 2 * TOP - p.y; p.vy = -p.vy * 0.85; }   // the ceiling is a wall too
  if (early) { /* already placed */ }
  else if ((p.x < 0 || p.x >= W) && edgeWrapBounce(p)) { /* kept in play */ }
  else if (p.x < 0 || p.x >= W) { p.dead = true; if (!p.child) commentary('offScreen', p.owner, null); if (!p.child) addText(clamp(p.x, 40, W - 40), clamp(p.y, TOP + 30, FLOOR - 20), 'off the map', '#cccccc'); return; }
  if (p.w.kind === 'triple' && p.vy > 0) {   // three warheads spread out from the top of the arc
    p.dead = true;
    for (let k = -1; k <= 1; k++) S.proj.push({ id: S.nextId++, x: p.x, y: p.y, vx: p.vx + k * 70, vy: p.vy, w: WARHEAD, owner: p.owner, age: 1, bounces: 0, rolling: false, child: true, shot: p.shot });
    return;
  }
  if (p.w.kind === 'cluster' && p.vy > 0) {
    p.dead = true;
    for (let k = 0; k < 6; k++) S.proj.push({ id: S.nextId++, x: p.x, y: p.y, vx: p.vx + (k - 2.5) * 34, vy: p.vy + rand(-20, 30), w: CLUSTER_CHILD, owner: p.owner, age: 1, bounces: 0, rolling: false, child: true, shot: p.shot });
    return;
  }
  for (const t of S.tanks) if (t.alive && t !== p.safe && (t !== p.owner || p.age > 0.3) && Math.hypot(t.x - p.x, t.y - 7 - p.y) < TR) { hitTank(p, t); return; }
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
    if (p.w.kind === 'skip' && p.bounces < 2) {   // two low skips, then it goes off on the third touch
      const dir = p.vx >= 0 ? 1 : -1;
      p.vx = dir * Math.max(170, Math.abs(p.vx) * 0.9); p.vy = -Math.max(180, Math.abs(p.vy) * 0.4);
      p.y = Math.min(s, FLOOR) - 2; p.bounces++;
      addBoom(p.x, p.y, 8, '#b07a4a', false);
      return;
    }
    if (p.w.kind === 'drill') { p.drilling = true; p.dist = 0; p.dir = p.vx >= 0 ? 1 : -1; p.y = Math.min(s, FLOOR) + 12; return; }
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
        if (t.alive && !t.chuteOpen && fd > 25) hurt(t, (fd - 25) * 0.45, null, 'fall');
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
    const x0 = x, y0 = y;
    vx = windPush(vx, STEP); vy += S.g * STEP; x += vx * STEP; y += vy * STEP;
    const e = sweep(x0, y0, x, y, vy < 0, k > 18 ? anyTankAt : null);
    if (e) return { x: e[0], y: Math.min(e[1], S.surf[e[0] | 0]) };
    if (S.cur.edges === 'bounce' && y < TOP && vy < 0) { y = 2 * TOP - y; vy = -vy * 0.85; }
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
  const sk = BOT_SKILL[S.botLevel] || BOT_SKILL.normal;
  const realWind = S.wind; S.wind = realWind * (1 + rand(-sk.wind, sk.wind)) + rand(-sk.wind, sk.wind) * 4;   // easier bots misjudge the wind
  try { return planBotWith(t, sk); } finally { S.wind = realWind; }
}
function planBotWith(t, sk) {
  const st = S.stock[t.i];
  const enemies = S.tanks.filter(o => o.alive && o !== t);
  let target = enemies[0], bs = 1e9;
  const reach = Math.pow(maxPow(t) * VS, 2) / S.g;   // rough flat-ground reach; a hurt tank goes for someone it can hit
  for (const o of enemies) { const sc = Math.abs(o.x - t.x) * rand(0.7, 1.3) + o.hp * 1.2 + (Math.abs(o.x - t.x) > reach ? 2000 : 0); if (sc < bs) { bs = sc; target = o; } }
  const tx = target.x, ty = target.y - 7, right = tx > t.x;
  let best = { err: 1e9, ang: right ? 50 : 130, pow: 60, land: null };
  const tryShot = (a, p) => { const l = simLand(t, a, p); if (!l) return; const err = Math.abs(l.x - tx) + Math.abs(l.y - ty) * 0.4; if (err < best.err) best = { err, ang: a, pow: p, land: l }; };
  const open = S.cur.edges === 'open';
  const cap = maxPow(t);
  for (let a = open ? (right ? 14 : 98) : 8; a <= (open ? (right ? 82 : 166) : 172); a += 3) for (let p = Math.min(22, cap); p <= cap; p += 3) tryShot(a, p);
  const b0 = best;
  for (let da = -2; da <= 2; da += 0.5) for (let dp = -2; dp <= 2; dp += 0.5) tryShot(clamp(b0.ang + da, 0, 180), clamp(b0.pow + dp, 5, cap));
  const land = best.land || { x: tx, y: ty };
  let wBest = 0, wScore = -1e9;
  WEAPONS.forEach((w, wi) => {
    if (!hasAmmo(st.ammo[wi]) || w.kind === 'mound' || w.kind === 'dig') return;
    let r = w.r, dmg = w.dmg;
    if (w.kind === 'cluster') { r = 55; dmg = 40; } else if (w.kind === 'fire') { r = 75; dmg = 30; }
    else if (w.kind === 'seek') { r = 45; } else if (w.kind === 'skip') { r = 40; dmg = 36; } else if (w.kind === 'drill') { r = 50; }
    else if (w.kind === 'acid') { r = 95; dmg = 40; } else if (w.kind === 'shove') { r = 90; dmg = 22; } else if (w.kind === 'strike') { r = 50; dmg = 85; }
    else if (w.kind === 'triple') { r = 110; dmg = 75; }
    else if (w.kind === 'vortex') { r = 120; dmg = 30; } else if (w.kind === 'storm') { r = 200; dmg = 30; } else if (w.kind === 'quake') { r = 150; dmg = 22; } else if (w.kind === 'timer') { r = 60; dmg = 60; }
    if (Math.hypot(t.x - land.x, t.y - 7 - land.y) < r + TR + 14) return;  // never blow yourself up
    let v = 0;
    for (const o of enemies) { const d = Math.hypot(o.x - land.x, o.y - 7 - land.y); if (d < r + TR) { const f = clamp(1 - Math.max(0, d - TR) / r, 0, 1), hit = dmg * f; v += Math.min(o.hp, hit) + (hit >= o.hp ? 40 : 0); } }
    const sc = v - w.price / 6 + rand(0, 8);
    if (sc > wScore) { wScore = sc; wBest = wi; }
  });
  if (Math.random() > sk.pick) {   // easier bots often grab something else they have
    const have = WEAPONS.map((w, wi) => wi).filter(wi => hasAmmo(st.ammo[wi]) && !['mound', 'dig'].includes(WEAPONS[wi].kind));
    const wi = have[(Math.random() * have.length) | 0]; if (wi !== undefined) wBest = wi;
  }
  const shots = t.mem[target.i] || 0; t.mem[target.i] = shots + 1;
  const err = Math.max(sk.min, sk.err - shots * sk.learn);
  return { ang: clamp(best.ang + rand(-err, err), 0, 180), pow: clamp(best.pow + rand(-err, err) * 1.3, 5, cap), wi: wBest, t: 0, a0: t.ang, p0: t.pow };
}

// ------------------------------------------------------------------ host simulation step
function update(dt) {
  if (S.awayUntil && Date.now() > S.awayUntil) { S.awayUntil = 0; S.slots.forEach(x => { if (x.kind === 'human' && x.owner === 'away') { x.kind = 'bot'; x.owner = 'local'; } }); }
  S.flash = Math.max(0, S.flash - dt * 1.4);
  if (S.callout) { S.callout.life -= dt; if (S.callout.life <= 0) S.callout = null; }
  for (const t of S.tanks) if (t.dflash > 0) t.dflash -= dt;
  for (const b of S.bolts) b.t -= dt;
  S.bolts = S.bolts.filter(b => b.t > 0);
  for (const b of S.booms) b.t += dt;
  S.booms = S.booms.filter(b => b.t < b.dur);
  for (const t of S.texts) { t.y -= 18 * dt; t.life -= dt; }
  S.texts = S.texts.filter(t => t.life > 0);
  S.reacts = (S.reacts || []).filter(r => (r.life -= dt) > 0);
  if (NET.role === 'client') return;   // clients only animate; the host runs the game
  if (S.mode === 'roundEnd') { S.endT += dt; if (S.endT > 6) goShop(); return; }
  if (S.mode !== 'play' || (paused && NET.role === 'local')) return;

  const cur = S.tanks[S.turn];
  if (S.phase === 'aim' && cur && cur.alive && (S.slots[cur.i].kind === 'bot' || S.slots[cur.i].idle)) {   // an away player's turns are played by a bot
    if (!S.bot) S.bot = planBot(cur);
    const b = S.bot; b.t += dt;
    const k = clamp(b.t / 1.0, 0, 1);
    cur.ang = b.a0 + (b.ang - b.a0) * k; cur.pow = b.p0 + (b.pow - b.p0) * k; cur.wi = b.wi;
    if (b.t > 1.35) fire(cur);
  }
  if (S.phase === 'aim' && (!cur || !cur.alive)) nextTurn();
  // Turn timer for online games (from pull request #9): every person's turn has a minute (TURN_TIME), kept by the host and shown to
  // everyone. Out of time, the turn is skipped. After 2 skipped turns in a row, a bot plays that tank's turns until the
  // player taps I'm back (or any control), so someone who just put the phone down never loses the tank for good.
  // The clock stops while the host's own connection is down, and only runs while a turn is being aimed (not in the shop
  // or while a shot is in the air). Games on one device have no timer.
  if (S.aimTurn !== S.turnNo) { S.aimTurn = S.turnNo; S.aimT = 0; }
  if (S.phase !== 'aim') S.aimT = 0;
  else if (NET.role === 'host' && NET.link && cur && cur.alive && S.slots[cur.i].kind === 'human' && !S.slots[cur.i].idle && S.slots[cur.i].owner !== 'away') {
    S.aimT = (S.aimT || 0) + dt;
    if (S.aimT >= TURN_TIME) {
      const sl = S.slots[cur.i]; sl.missed = (sl.missed || 0) + 1; S.aimT = 0;
      const remote = sl.owner !== 'local';
      if (remote && sl.missed >= 2) { sl.idle = true; addText(W / 2, TOP + 60, sl.name + " is away: a bot plays for them until they tap I'm back", '#cccccc', 3.5); }
      else addText(W / 2, TOP + 60, 'Out of time: ' + sl.name + "'s turn is skipped", '#cccccc', 3);
      nextTurn();
    }
  }

  for (const p of S.proj) if (!p.dead) stepProj(p, dt);
  S.proj = S.proj.filter(p => !p.dead);
  for (const f of S.flames) {
    f.t -= dt;
    for (const t of S.tanks) if (t.alive && t.x >= f.x0 && t.x <= f.x1 && Math.abs(t.y - S.surf[t.x | 0]) < 24) { t.burn += 12 * dt; if (t.burn >= 4) { hurt(t, t.burn, f.owner, 'heat'); t.burn = 0; } }
  }
  S.flames = S.flames.filter(f => f.t > 0);
  for (const c of S.clouds) {
    if (c.rainT <= 0) continue;
    c.rainT -= dt;
    for (const t of S.tanks) if (t.alive && t.x >= c.x0 && t.x <= c.x1) { t.acid = (t.acid || 0) + 7 * dt; if (t.acid >= 3) { hurt(t, t.acid, c.owner, 'heat'); t.acid = 0; } }
  }
  S.clouds = S.clouds.filter(c => c.rainT > 0 || c.turns > 0);
  for (const b of S.pops) { b.t -= dt; if (b.t <= 0) detonate({ w: b.w, owner: b.owner }, b.x, Math.min(b.y, S.surf[clamp(b.x | 0, 0, W - 1)])); }
  S.pops = S.pops.filter(b => b.t > 0);
  for (const b of S.timers) if (b.stuck) { if (b.stuck.alive) { b.x = b.stuck.x; b.y = b.stuck.y - 8; } else b.stuck = null; }
  let sliding = false;
  for (const t of S.tanks) {
    if (!t.slide) continue;
    const step = Math.sign(t.slide) * Math.min(Math.abs(t.slide), 320 * dt);
    let nx = t.x + step; t.slide -= step; if (Math.abs(t.slide) < 0.5) t.slide = 0;
    if (nx < 12 || nx > W - 12) { if (S.cur.edges === 'wrap') nx = (nx + W) % W; else { nx = clamp(nx, 12, W - 12); t.slide = 0; } }
    t.x = nx; const g = groundAt(t.x); if (g < t.y) t.y = g;   // pushed up a slope
    sliding = sliding || !!t.slide;
  }
  const falling = settleTanks(dt);
  if (S.phase === 'resolve' && !S.proj.length && !S.flames.length && !S.pops.length && !sliding && !falling && !S.booms.some(b => b.nuke || b.quake) && !S.clouds.some(c => c.rainT > 0)) {
    S.waitT += dt; if (S.waitT > 0.6) nextTurn();
  }
}

// ------------------------------------------------------------------ local input (both host and joined devices)
const keys = new Set();
const aim = { turnNo: -1, ang: 60, pow: 55, wi: 0, sendT: 0, dirty: false };
let shopSel = 0, held = null, dragging = false, isTouch = false;

function isMine(slot) { return NET.role === 'client' ? slot === NET.mySlot : S.slots[slot] && S.slots[slot].kind === 'human' && S.slots[slot].owner === 'local'; }
function myTurnTank() { const t = S.tanks[S.turn]; return S.mode === 'play' && S.phase === 'aim' && t && t.alive && isMine(t.i) && !(S.slots[t.i] && S.slots[t.i].idle) && !(paused && NET.role === 'local') ? t : null; }
function myShopSlot() { if (S.mode !== 'shop') return -1; if (NET.role === 'client') return S.shopPending.includes(NET.mySlot) ? NET.mySlot : -1; const s = S.shopPending.find(i => isMine(i)); return s === undefined ? -1 : s; }
function myStock(slot) { return S.stock[slot] || { ammo: WEAPONS.map(w => w.start), cash: 0, shields: 0, chutes: 0, deflects: 0 }; }
function cycleWeapon(dir) {
  const t = myTurnTank(); if (!t) return;
  const st = myStock(t.i);
  for (let n = 1; n <= WEAPONS.length; n++) { const k = (aim.wi + dir * n + WEAPONS.length * 2) % WEAPONS.length; if (hasAmmo(st.ammo[k])) { aim.wi = k; break; } }
  aim.dirty = true; sfx.click();
}
function pushAim(t) { if (NET.role === 'client') { aim.dirty = true; } else { t.ang = aim.ang; t.pow = aim.pow; t.wi = aim.wi; } }
// A guest's shot goes through the host, so a tap shows as pressed ("Firing...") straight away, until the shot shows.
// It clears by itself if the shot never comes (the host turned it down, or the connection dropped), so it can't stick.
let fireWait = 0, tickLeft = -1;
function firing() {
  if (fireWait && (NET.role !== 'client' || !NET.link || !myTurnTank() || performance.now() - fireWait > 1500)) fireWait = 0;
  return fireWait > 0;
}
function fireButton(x, y, w, h) { const f = firing(); button(x, y, w, h, f ? 'Firing...' : 'FIRE', doFire, f ? 'pressed' : 'primary'); }
function doFire() {
  const t = myTurnTank(); if (!t) return;
  sfx.init();
  if (NET.role === 'client') { if (firing()) return; fireWait = performance.now() || 1; sfx.click(); send({ t: 'fire', ang: aim.ang, pow: aim.pow, wi: aim.wi }); }
  else { pushAim(t); fire(t); }
}
// ---- Aim help: a dotted line along the first half of the shot's path, for the player whose turn it is.
// Each player gets AIM_HELP_PER_GAME uses per game (not per round); one use lasts the whole turn. Bots never use it.
function useHelp(t) {   // host
  const st = S.stock[t.i];
  if (!st || S.slots[t.i].kind !== 'human' || S.helpTurn === S.turnNo || !(st.aimHelp > 0)) return;
  st.aimHelp--; S.helpTurn = S.turnNo; sfx.beep(880);
}
function doHelp() {
  const t = myTurnTank(); if (!t || t.sight) return;
  if (S.helpTurn === S.turnNo || !(myStock(t.i).aimHelp > 0)) { sfx.click(); return; }
  if (NET.role === 'client') send({ t: 'help' }); else useHelp(t);
}
function helpLabel(t, short) {
  const n = t ? myStock(t.i).aimHelp || 0 : 0;
  if (t && t.sight) return short ? 'Sight on' : 'Aim Sight on';
  if (t && S.helpTurn === S.turnNo) return short ? 'Help on' : 'Aim help on';
  return n > 0 ? (short ? 'Help (' + n + ')' : 'Aim help (' + n + ' left)') : (short ? 'Help 0' : 'Aim help used up');
}
function helpButton(x, y, w, h, short) {
  const t = myTurnTank(); if (!t || S.slots[t.i].kind !== 'human') return;
  const on = S.helpTurn === S.turnNo || !!t.sight, n = myStock(t.i).aimHelp || 0;
  button(x, y, w, h, helpLabel(t, short), on || n <= 0 ? null : doHelp, on ? '' : n > 0 ? '' : 'off');
  if (on) { ctx.strokeStyle = '#8fe9ff'; ctx.lineWidth = 2; rr(x, y, w, h, 8); ctx.stroke(); }
}
function predictPath(t, ang, pow) {   // the same steps as a real shell, ignoring Seeker steering and Deflector fields
  const a = ang * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a), pts = [];
  let x = t.x + c * 18, y = t.y - 13 - sn * 18, vx = c * pow * VS, vy = -sn * pow * VS;
  for (let k = 0; k < 1300; k++) {
    const x0 = x, y0 = y;
    vx = windPush(vx, STEP); vy += S.g * STEP; x += vx * STEP; y += vy * STEP;
    const e = sweep(x0, y0, x, y, vy < 0, k > 18 ? anyTankAt : null);
    if (e) { pts.push(e[0], e[1]); break; }
    if (S.cur.edges === 'bounce' && y < TOP && vy < 0) { y = 2 * TOP - y; vy = -vy * 0.85; }
    if (x < 0 || x >= W) {
      if (S.cur.edges === 'wrap') x = ((x % W) + W) % W;
      else if (S.cur.edges === 'bounce') { x = clamp(x < 0 ? -x : 2 * (W - 1) - x, 0, W - 1); vx = -vx * 0.85; }
      else { pts.push(x, y); break; }
    }
    pts.push(x, y);
    if (y >= S.surf[x | 0] || y >= FLOOR) break;
    if (k > 18 && S.tanks.some(o => o.alive && Math.hypot(o.x - x, o.y - 7 - y) < TR)) break;
  }
  return pts;
}
function drawAimHelp(t) {
  const full = !!t.sight;   // a bought Aim Sight shows the whole path for the round; a free Aim help shows the first half for one turn
  if (!full && S.helpTurn !== S.turnNo) return;
  const pts = predictPath(t, aim.ang, aim.pow), n = full ? pts.length / 2 : Math.floor(pts.length / 2 * 0.5);
  ctx.fillStyle = full ? 'rgba(255,214,90,.9)' : 'rgba(143,233,255,.85)';
  for (let k = 0; k < n; k += 4) { const x = pts[k * 2], y = pts[k * 2 + 1]; if (y < TOP) continue; ctx.beginPath(); ctx.arc(x, y, 2.2, 0, TAU); ctx.fill(); }
  if (full && pts.length >= 2) {   // ring where it lands
    const x = pts[pts.length - 2], y = pts[pts.length - 1];
    if (y >= TOP && x >= 0 && x < W) { ctx.strokeStyle = 'rgba(255,214,90,.95)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 9, 0, TAU); ctx.stroke(); }
  }
}
// ---- trading screen (in the shop)
let tradeUI = null;   // { to, gi, ki } while the offer panel is open
function tradeOptions(st, withNothing) {
  const o = withNothing ? [null] : [];
  for (const n of TRADE_CASH) if (st && st.cash >= n) o.push({ id: '$', n });
  if (st) for (const it of SHOP) if (ownedOf(st, it) >= 1 && !(it.type === 'w' && WEAPONS[it.wi].start < 0)) o.push({ id: it.id, n: 1 });
  return o;
}
function tradePartners(me) { return S.shopPending.filter(i => i !== me && S.slots[i] && S.slots[i].kind === 'human'); }
function openTrade() { const me = myShopSlot(); const ps = tradePartners(me); if (me < 0 || !ps.length || S.trade) { sfx.click(); return; } tradeUI = { to: ps[0], gi: 0, ki: 0 }; sfx.click(); }
function sendOffer() {
  const me = myShopSlot(); if (me < 0 || !tradeUI) return;
  const give = tradeOptions(myStock(me), false)[tradeUI.gi], get = tradeOptions(myStock(tradeUI.to), true)[tradeUI.ki] || null;
  if (!give) { sfx.click(); return; }
  if (NET.role === 'client') send({ t: 'offer', to: tradeUI.to, give, get }); else offerTrade(me, tradeUI.to, give, get);
  tradeUI = null; sfx.beep(700);
}
function sayTrade(yes) { const tr = S.trade; if (!tr) return; if (NET.role === 'client') send({ t: 'answer', yes }); else answerTrade(tr.to, yes); }
function dropTrade() { const tr = S.trade; if (!tr) return; if (NET.role === 'client') send({ t: 'cancelTrade' }); else cancelTrade(tr.from); }
function cycler(x, y, w, label, onPrev, onNext) {
  button(x, y, 40, 40, '<', onPrev, ''); button(x + w - 40, y, 40, 40, '>', onNext, '');
  ctx.fillStyle = '#2c2531'; rr(x + 46, y, w - 92, 40, 8); ctx.fill();
  ctx.textAlign = 'center'; ctx.fillStyle = '#f3ece2'; fitText(label, x + w / 2, y + 26, w - 104, 16, 'bold'); ctx.textAlign = 'left';
}
function drawTrade() {   // drawn over the shop; returns true when it takes the screen
  const tr = S.trade, me = myShopSlot();
  const panel = (h, col) => { uiButtons = []; ctx.fillStyle = 'rgba(0,0,0,.72)'; ctx.fillRect(-LAY.ox, 0, LAY.cw, LAY.ch); ctx.fillStyle = '#1e1a24'; rr(W / 2 - 300, 90, 600, h, 14); ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 3; rr(W / 2 - 300, 90, 600, h, 14); ctx.stroke(); };
  if (tr && isMine(tr.to)) {   // an offer for me (on one screen: pass the device)
    panel(300, '#ffb34d');
    ctx.textAlign = 'center'; ctx.font = 'bold 24px sans-serif'; ctx.fillStyle = PL[tr.to].color; ctx.fillText(NET.role === 'client' ? 'Trade offer' : 'Pass to ' + S.slots[tr.to].name, W / 2, 132);
    ctx.font = '18px sans-serif'; ctx.fillStyle = '#f3ece2';
    ctx.fillText(S.slots[tr.from].name + ' offers you ' + tradeName(tr.give), W / 2, 178);
    ctx.fillText(tr.get ? 'for your ' + tradeName(tr.get) + '.' : 'as a gift.', W / 2, 206);
    button(W / 2 - 250, 280, 240, 70, 'Accept', () => sayTrade(true), 'primary');
    button(W / 2 + 10, 280, 240, 70, 'Decline', () => sayTrade(false), '');
    return true;
  }
  if (tr && isMine(tr.from)) {
    panel(220, '#6b6258');
    ctx.textAlign = 'center'; ctx.font = '18px sans-serif'; ctx.fillStyle = '#f3ece2';
    ctx.fillText('Waiting for ' + S.slots[tr.to].name + ' to answer your offer:', W / 2, 150);
    ctx.fillText(tradeName(tr.give) + (tr.get ? ' for ' + tradeName(tr.get) : ' as a gift'), W / 2, 180);
    button(W / 2 - 110, 220, 220, 56, 'Cancel offer', dropTrade, '');
    return true;
  }
  if (!tradeUI || me < 0) { tradeUI = null; return false; }
  const ps = tradePartners(me); if (!ps.length) { tradeUI = null; return false; }
  if (!ps.includes(tradeUI.to)) tradeUI.to = ps[0];
  const gs = tradeOptions(myStock(me), false), ks = tradeOptions(myStock(tradeUI.to), true);
  tradeUI.gi = clamp(tradeUI.gi, 0, Math.max(0, gs.length - 1)); tradeUI.ki = clamp(tradeUI.ki, 0, Math.max(0, ks.length - 1));
  panel(400, '#ffb34d');
  ctx.textAlign = 'center'; ctx.font = 'bold 24px sans-serif'; ctx.fillStyle = '#ffb34d'; ctx.fillText('Trade', W / 2, 128);
  ctx.textAlign = 'left'; ctx.font = 'bold 15px sans-serif'; ctx.fillStyle = '#d8cfc4';
  const L = W / 2 - 280, CW = 380, cx = W / 2 - 100;
  ctx.fillText('With', L, 172); cycler(cx, 146, CW, S.slots[tradeUI.to].name, () => { tradeUI.to = ps[(ps.indexOf(tradeUI.to) - 1 + ps.length) % ps.length]; tradeUI.ki = 0; }, () => { tradeUI.to = ps[(ps.indexOf(tradeUI.to) + 1) % ps.length]; tradeUI.ki = 0; });
  ctx.fillText('You give', L, 228); cycler(cx, 202, CW, gs.length ? tradeName(gs[tradeUI.gi]) : 'You have nothing to trade', () => { tradeUI.gi = (tradeUI.gi - 1 + gs.length) % Math.max(1, gs.length); }, () => { tradeUI.gi = (tradeUI.gi + 1) % Math.max(1, gs.length); });
  ctx.fillText('You get', L, 284); cycler(cx, 258, CW, ks[tradeUI.ki] ? tradeName(ks[tradeUI.ki]) : 'nothing (a gift)', () => { tradeUI.ki = (tradeUI.ki - 1 + ks.length) % ks.length; }, () => { tradeUI.ki = (tradeUI.ki + 1) % ks.length; });
  ctx.font = '13px sans-serif'; ctx.fillStyle = '#a99d90'; ctx.textAlign = 'center';
  ctx.fillText('You can only trade what you already own. Your cart is paid at checkout.', W / 2, 330);
  button(W / 2 - 250, 400, 240, 64, 'Send offer', gs.length ? sendOffer : null, gs.length ? 'primary' : 'off');
  button(W / 2 + 10, 400, 240, 64, 'Close', () => { tradeUI = null; }, '');
  return true;
}
// ---- shopping cart: pick items, change your mind, then pay for everything at checkout
let cart = { slot: -1, round: -1, items: {} }, cartMsg = '', cartMsgT = 0;
function cartItems(s) { if (cart.slot !== s || cart.round !== S.round) cart = { slot: s, round: S.round, items: {} }; return cart.items; }
function cartTotal(items) { let n = 0; for (const id in items) { const it = SHOP.find(x => x.id === id); if (it) n += it.price * items[id]; } return n; }
function ownedOf(st, it) { return it.type === 'w' ? st.ammo[it.wi] || 0 : st[ITEM_FIELD[it.id]] || 0; }
function cartNote(t) { cartMsg = t; cartMsgT = performance.now(); sfx.click(); }
function doBuy(id) {   // adds one to the cart
  const s = myShopSlot(); if (s < 0) return;
  const it = SHOP.find(x => x.id === id), items = cartItems(s), st = myStock(s);
  if (!it) return;
  const q = items[id] || 0, cap = it.type === 'w' ? 99 : 9;
  if (cartTotal(items) + it.price > st.cash) { cartNote('Not enough cash for ' + it.name); return; }
  if (ownedOf(st, it) + q >= cap) { cartNote('You can carry ' + cap + ' at most'); return; }
  items[id] = q + 1; sfx.buy();
}
function cartLess(id) { const items = cartItems(myShopSlot()); if (!items[id]) return; if (--items[id] <= 0) delete items[id]; sfx.click(); }
function cartRemove(id) { const items = cartItems(myShopSlot()); delete items[id]; sfx.click(); }
function shopKeyTrade(code) { if (code === 'KeyT' && !tradeUI && !S.trade) { openTrade(); return true; } if (code === 'Escape' && tradeUI) { tradeUI = null; return true; } return false; }
function doDone() {   // checkout: pay for the cart and finish shopping
  const s = myShopSlot(); if (s < 0) return;
  const items = cartItems(s), list = Object.keys(items).map(id => [id, items[id]]);
  if (cartTotal(items) > myStock(s).cash) { cartNote('The cart costs more than your cash'); return; }
  if (NET.role === 'client') send({ t: 'checkout', items: list }); else checkout(s, list);
  cart = { slot: -1, round: -1, items: {} };
  sfx.beep(520);
}

function myRocket() {   // my own Pilot Rocket while it still has fuel
  if (S.mode !== 'play' || paused) return null;
  return S.proj.find(p => (p.k || (p.w && p.w.kind)) === 'guided' && (p.f !== undefined ? p.f : p.fuel) > 0 && isMine(p.o !== undefined ? p.o : p.owner ? p.owner.i : -1)) || null;
}
function steerInput() {
  const r = myRocket(); let d = 0;
  if (r) { const on = (...c) => c.some(k => keys.has(k)); if (on('ArrowLeft', 'KeyA') || held === 'angL') d -= 1; if (on('ArrowRight', 'KeyD') || held === 'angR') d += 1; }
  if (NET.role === 'client') { if (r && d !== aim.steerSent) { aim.steerSent = d; send({ t: 'steer', d }); } if (!r) aim.steerSent = 0; }
  else if (r) { S.steer = d; S.steerSlot = r.owner.i; }
}
function localInput(dt) {
  steerInput();
  const t = myTurnTank();
  if (!t) { aim.turnNo = -1; return; }
  if (aim.turnNo !== S.turnNo) {
    aim.turnNo = S.turnNo; aim.ang = t.ang; aim.pow = Math.min(t.pow, maxPow(t)); aim.wi = hasAmmo(myStock(t.i).ammo[t.wi]) ? t.wi : 0;
    sfx.beep(600);
  }
  const fine = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 0.25 : 1;
  const on = (...c) => c.some(k => keys.has(k));
  let ch = false;
  if (on('ArrowLeft', 'KeyA') || held === 'angL') { aim.ang = clamp(aim.ang + 45 * fine * dt, 0, 180); ch = true; }
  if (on('ArrowRight', 'KeyD') || held === 'angR') { aim.ang = clamp(aim.ang - 45 * fine * dt, 0, 180); ch = true; }
  if (on('ArrowUp', 'KeyW') || held === 'powUp') { aim.pow = clamp(aim.pow + 30 * fine * dt, 5, maxPow(t)); ch = true; }
  if (on('ArrowDown', 'KeyS') || held === 'powDn') { aim.pow = clamp(aim.pow - 30 * fine * dt, 5, maxPow(t)); ch = true; }
  if (aim.pow > maxPow(t)) { aim.pow = maxPow(t); ch = true; }
  if (ch) aim.dirty = true;
  pushAim(t);
  if (NET.role === 'client') {
    aim.sendT += dt;
    if (aim.dirty && aim.sendT > 0.1) { aim.sendT = 0; aim.dirty = false; send({ t: 'aim', ang: r1(aim.ang), pow: r1(aim.pow), wi: aim.wi }); }
  }
}

const GAME_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'Enter', 'Tab', 'Escape']);
addEventListener('keydown', e => {
  if (e.target === nameBox) return;
  if (aboutOpen()) { if (e.code === 'Escape') { e.preventDefault(); closeAbout(); } return; }
  sfx.init();
  if (GAME_KEYS.has(e.code)) e.preventDefault();
  keys.add(e.code);
  if (!e.repeat) onKey(e.code);
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); held = null; dragging = false; });

function onKey(code) {
  if (infoFor) { if (['Escape', 'Enter', 'Space', 'KeyI'].includes(code)) infoFor = null; return; }
  if (code === 'KeyI') { if (S.mode === 'shop' && myShopSlot() >= 0) { const it = SHOP[shopSel]; infoFor = it.type === 'w' ? { wi: it.wi } : { id: it.id }; } else if (S.mode === 'play') infoFor = { wi: (myTurnTank() ? aim.wi : (S.tanks[S.turn] || aim).wi) | 0 }; return; }
  const host = NET.role !== 'client';
  if (S.mode === 'menu') {
    if (!host) return;
    if (showSettings) {
      const k = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].indexOf(code);
      if (k === 0) cycleRounds(); else if (k > 0) cycleSetting(Object.keys(OPTS)[k - 1]);
      else if (code === 'Digit6') { S.botLevel = BOT_LEVELS[(BOT_LEVELS.indexOf(S.botLevel) + 1) % 3]; saveSettings(); sfx.beep(600); }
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
    if (code === 'Slash' && menuScreen === 'home') { openAbout(); return; }
    if (code === 'KeyH') { hostRoom(); return; }
    if (code === 'KeyJ') { askJoin(); return; }
    if (menuScreen === 'home') { if (code === 'Enter' || code === 'Space' || code === 'KeyL') menuScreen = 'local'; return; }
    if (code === 'Escape') { menuScreen = 'home'; return; }
    if (code === 'KeyS') { showSettings = true; return; }
    const n = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0'].indexOf(code);
    if (n >= 0) cycleSlot(n);
    else if (code === 'KeyR') cycleRounds();
    else if (code === 'Enter' || code === 'Space') startMatch();
  } else if (paused && (S.mode === 'play' || S.mode === 'roundEnd' || S.mode === 'matchEnd')) {
    if (code === 'Escape' || code === 'KeyP' || code === 'Enter' || code === 'Space') paused = false;
    else if (code === 'KeyQ') leaveMatch();
    else if (code === 'KeyM') sfx.toggle();
  } else if (S.mode === 'play') {
    if (code === 'Space' || code === 'Enter') doFire();
    else if (code === 'KeyG') doHelp();
    else if (code === 'KeyQ' || code === 'PageUp') cycleWeapon(-1);
    else if (code === 'KeyE' || code === 'Tab' || code === 'PageDown') cycleWeapon(1);
    else if (code === 'Escape' || code === 'KeyP') paused = true;
    else if (/^Digit[1-6]$/.test(code)) sendReact(+code.slice(5) - 1);
    else if (code === 'KeyM') sfx.toggle();
  } else if (S.mode === 'roundEnd') {
    if (code === 'Escape') paused = true;
    else if (host && (code === 'Enter' || code === 'Space') && S.endT > 1) goShop();
  } else if (S.mode === 'shop') {
    if (myShopSlot() < 0) return;
    if (shopKeyTrade(code)) return;
    if (tradeUI || (S.trade && (isMine(S.trade.to) || isMine(S.trade.from)))) return;   // the trade panel is up
    if (code === 'ArrowRight' || code === 'KeyD') shopSel = (shopSel + 1) % SHOP.length;
    else if (code === 'ArrowLeft' || code === 'KeyA') shopSel = (shopSel + SHOP.length - 1) % SHOP.length;
    else if (code === 'ArrowDown' || code === 'KeyS') shopSel = (shopSel + SHOP_COLS) % SHOP.length;
    else if (code === 'ArrowUp' || code === 'KeyW') shopSel = (shopSel + SHOP.length - SHOP_COLS) % SHOP.length;
    else if (code === 'Space') doBuy(SHOP[shopSel].id);
    else if (code === 'Minus' || code === 'Backspace' || code === 'Delete') cartLess(SHOP[shopSel].id);
    else if (code === 'Enter') doDone();
  } else if (S.mode === 'matchEnd') {
    if (host && (code === 'Enter' || code === 'Space')) startMatch();
    else if (host && code === 'Escape') S.mode = 'menu';
  }
}
// leave the current match: back to setup (and the lobby for an online room), or out of the room for a joined player
function leaveMatch() {
  paused = false;
  if (NET.role === 'client') { leaveOnline('You left the room. Tap Rejoin to come back.'); return; }
  S.mode = 'menu'; S.proj = []; S.flames = []; S.clouds = []; S.marks = []; S.timers = []; S.pops = []; S.slow = 1; S.shopPending = [];
}
function exitFullscreen() { wantFull = false; try { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); } catch (e) { /* ignore */ } }
const MODES = ['human', 'bot', 'off'];
function cycleSlot(n) { const s = S.slots[n]; if (s.owner !== 'local') return; s.kind = MODES[(MODES.indexOf(s.kind) + 1) % 3]; sfx.beep(520); }
const ROUND_OPTS = [1, 3, 5, 7, 10];
function cycleRounds() { S.rounds = ROUND_OPTS[(ROUND_OPTS.indexOf(S.rounds) + 1) % ROUND_OPTS.length]; saveSettings(); sfx.beep(600); }
function setSetting(k, v) { S.settings[k] = v; saveSettings(); sfx.beep(560); }
function cycleSetting(k) { const all = ['random'].concat(OPTS[k]); setSetting(k, all[(all.indexOf(S.settings[k]) + 1) % all.length]); }
function randomizeAll() { for (const k of Object.keys(OPTS)) S.settings[k] = 'random'; saveSettings(); sfx.beep(700); }
function resetDefaults() { S.settings = { wind: 'random', gravity: 'random', hills: 'random', edges: 'bounce' }; S.rounds = 3; S.botLevel = 'normal'; saveSettings(); sfx.beep(520); }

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
const hpShown = new Map();   // health as drawn: follows the real number down so the drop is visible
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
    const br = b.ring || b.swirl ? 24 : b.quake ? 60 : b.r;
    if (b.quake) { shake = Math.max(shake, 18); for (let k = 0; k < 8; k++) burst(b.x + rand(-b.r, b.r), S.surf[clamp((b.x + rand(-b.r, b.r)) | 0, 0, W - 1)], 6, ['#8a6440', '#5a4430', '#c98b4a'], 120, 0.8, 3); }
    sfx.boom(br, b.nuke);
    shake = Math.max(shake, b.nuke ? 16 : 4 + br / 8);
    if (!b.ring && !b.swirl && !b.quake) burst(b.x, b.y, b.nuke ? 70 : 18 + b.r / 2, [b.color, '#fff3b0', '#8a6440', '#5a4430'], b.nuke ? 420 : 160 + b.r * 2, b.nuke ? 1.6 : 0.9, b.nuke ? 5 : 3);
  }
  const ids = new Set();
  for (const p of S.proj) {
    ids.add(p.id);
    if (!seenProj.has(p.id)) { seenProj.add(p.id); if (!p.child && p.vy < 0 && (p.k || p.w)) sfx.fire(); }
    let tr = trails.get(p.id); if (!tr) { tr = []; trails.set(p.id, tr); }
    const client = NET.role === 'client';
    const age = client ? Math.min(0.12, (performance.now() - NET.lastSnapAt) / 1000) * (S.slow || 1) : 0;
    const flying = !(p.vy === 0 && (p.k === 'roll' || p.k === 'drill'));   // a rolling or tunnelling shell feels no wind or gravity
    // An online player sees the shell a little ahead of the host's last update. That guess bounces off the
    // walls and ceiling the same way the real shell does, so it never slips out through a wall.
    const gx = p.x + p.vx * age + (flying ? 0.5 * windAcc() * age * age : 0), gy = p.y + p.vy * age + (flying ? 0.5 * S.g * age * age : 0);
    const stop = flying && age > 0 ? sweep(p.x, p.y, gx, gy, p.vy < 0, null) : null;   // never drawn inside the ground
    const g = stop || edgeGuess(gx, gy, flying);
    p.dx = g[0]; p.dy = g[1];
    // The trail only keeps points the host really sent (guesses can be wrong and would make the line wobble),
    // plus the spot where the shell touched a wall or the ceiling, so the line meets the wall.
    const n = tr.length, lx = tr.lx, ly = tr.ly;
    if (n && lx === p.x && ly === p.y) continue;
    if (n && Math.abs(lx - p.x) > W / 2) tr.push(NaN, NaN);   // wrapped round to the other side: start a new line
    else if (n && client && flying && (performance.now() - tr.lt) / 1000 * (S.slow || 1) > 0.1) {
      // a late update after a gap: draw the missing stretch by tracing the shell back from where it is now
      const ax = windAcc(), back = t => edgeGuess(p.x - p.vx * t + 0.5 * ax * t * t, p.y - p.vy * t + 0.5 * S.g * t * t, true);
      let gap = 0, bd = 1e9;   // how long ago the shell was at the last point we drew (arrival times don't say: updates can bunch up)
      for (let t = 1 / 60; t < 1.6; t += 1 / 60) { const q = back(t), d = Math.hypot(q[0] - lx, q[1] - ly); if (d < bd) { bd = d; gap = t; } }
      if (bd < 12) for (let t = gap - 1 / 30; t > 0.02; t -= 1 / 30) { const q = back(t); tr.push(q[0], q[1]); }
    }
    else if (n && client && flying) {
      const reach = (Math.abs(tr.lvx) + Math.abs(p.vx)) / 2 * ((performance.now() - tr.lt) / 1000 * (S.slow || 1) + 0.05);   // a wall bounce only when the shell could have got to that wall since the last update (a Rebound Spring also turns shells round)
      const wall = S.cur.edges !== 'bounce' || tr.lvx * p.vx >= 0 ? -1 : tr.lvx > 0 && W - 1 - lx < reach && W - 1 - p.x < reach ? W - 1 : tr.lvx < 0 && lx < reach && p.x < reach ? 0 : -1;
      if (wall >= 0 && Math.abs(wall - lx) + Math.abs(wall - p.x) > 0) { const k = Math.abs(wall - lx) / (Math.abs(wall - lx) + Math.abs(wall - p.x)); tr.push(wall, ly + (p.y - ly) * k); }
      if (S.cur.edges === 'bounce' && tr.lvy < 0 && p.vy > 0 && ly - tr.lvy * tr.lvy / (2 * S.g) < TOP) {   // went up into the ceiling, not over the top of its arc
        const k = Math.abs(ly - TOP) / (Math.abs(ly - TOP) + Math.abs(p.y - TOP) || 1); tr.push(lx + (p.x - lx) * k, TOP);
      }
    }
    tr.push(p.x, p.y); tr.lx = p.x; tr.ly = p.y; tr.lvx = p.vx; tr.lvy = p.vy; tr.lt = performance.now();
    if (tr.length > 80) tr.splice(0, tr.length - 80);
  }
  for (const id of trails.keys()) if (!ids.has(id)) trails.delete(id);
  if (seenBoom.size > 400) seenBoom.clear();
  if (seenProj.size > 400) seenProj.clear();
  for (const t of S.tanks) { const v = hpShown.has(t.i) ? hpShown.get(t.i) : t.hp; hpShown.set(t.i, v > t.hp ? Math.max(t.hp, v - 45 * dt) : t.hp); }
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
  const z = tankZoom(icon), zoom = () => { if (z !== 1) { ctx.save(); ctx.translate(x, y); ctx.scale(z, z); ctx.translate(-x, -y); } }, unzoom = () => { if (z !== 1) ctx.restore(); };
  zoom();
  if (t.chute || t.chuteOpen) { ctx.strokeStyle = '#ddd'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x - 10, y - 12); ctx.lineTo(x - 16, y - 40); ctx.moveTo(x + 10, y - 12); ctx.lineTo(x + 16, y - 40); ctx.stroke(); ctx.fillStyle = '#f3ece2'; ctx.beginPath(); ctx.arc(x, y - 38, 18, Math.PI, 0); ctx.fill(); }
  ctx.fillStyle = '#161616'; rr(x - 13, y - 6, 26, 6, 3); ctx.fill();
  ctx.fillStyle = '#5a5a5a'; for (const k of [-9, -3, 3, 9]) { ctx.beginPath(); ctx.arc(x + k, y - 3, 1.8, 0, TAU); ctx.fill(); }
  ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x - 12, y - 6); ctx.lineTo(x + 12, y - 6); ctx.lineTo(x + 8, y - 11); ctx.lineTo(x - 8, y - 11); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.arc(x, y - 11, 6, Math.PI, 0); ctx.fill();
  const r = a * Math.PI / 180;
  ctx.strokeStyle = t.alive ? '#d8d8d8' : '#444'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, y - 13); ctx.lineTo(x + Math.cos(r) * 17, y - 13 - Math.sin(r) * 17); ctx.stroke(); ctx.lineCap = 'butt';
  unzoom();
  if (t.deflect > 0 || t.dflash > 0) {   // the Deflector's ring shows its real reach, so it isn't enlarged
    const k = t.dflash > 0 ? 1 : 0.25 + 0.12 * t.deflect, wob = Math.sin(performance.now() / 300) * 3;
    ctx.strokeStyle = 'rgba(190,150,255,' + k + ')'; ctx.lineWidth = t.dflash > 0 ? 3 : 1.5; ctx.setLineDash([5, 7]);
    ctx.beginPath(); ctx.arc(x, y - 8, (icon ? 26 : DEFLECT_R) + wob, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
  }
  zoom();
  if (t.plate > 0) { ctx.strokeStyle = '#b8c0cc'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x - 13, y - 6); ctx.lineTo(x - 9, y - 12); ctx.lineTo(x + 9, y - 12); ctx.lineTo(x + 13, y - 6); ctx.stroke(); }
  if (t.coat) { ctx.strokeStyle = 'rgba(255,150,60,.55)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y - 7, 15, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke(); }
  if (t.rebound > 0) { ctx.strokeStyle = '#ffe14d'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x - 4, y - 18); for (let k = 1; k <= 4; k++) ctx.lineTo(x + (k % 2 ? 4 : -4), y - 18 - k * 3); ctx.stroke(); }
  if (t.shield > 0) { ctx.strokeStyle = 'rgba(140,230,255,' + (0.3 + 0.4 * t.shield / 50) + ')'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y - 8, 20, 0, TAU); ctx.stroke(); }
  unzoom();
  if (!t.alive || icon) return;
  // name above the tank; health bar and number just under it, kept on screen even in a deep crater
  const w = 44, hp = Math.max(0, Math.ceil(t.hp));
  ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
  const s = S.slots[t.i], label = (s ? s.name : '') + (s && s.kind === 'bot' ? ' (bot)' : '');
  const ly = y - 22 - (z - 1) * 18; ctx.fillStyle = '#000'; ctx.fillText(label, x + 1, ly + 1); ctx.fillStyle = PL[t.i].color; ctx.fillText(label, x, ly);
  const by = Math.min(y + 4, FLOOR - 26);
  const shown = hpShown.has(t.i) ? hpShown.get(t.i) : t.hp;
  ctx.fillStyle = 'rgba(0,0,0,.75)'; rr(x - w / 2 - 3, by - 1, w + 6, 24, 4); ctx.fill();
  if (shown > t.hp) { ctx.fillStyle = '#ffd2c8'; ctx.fillRect(x - w / 2, by + 2, w * Math.min(100, shown) / 100, 6); }   // the part just lost, draining away
  ctx.fillStyle = hp > 50 ? '#5fd86f' : hp > 25 ? '#f0c23a' : '#e8553f'; ctx.fillRect(x - w / 2, by + 2, w * Math.max(0, t.hp) / 100, 6);
  ctx.font = 'bold 12px sans-serif'; ctx.fillText(String(hp), x, by + 20);
  let bx = x + w / 2 + 6;
  for (const [v, col, lab] of [[Math.ceil(t.shield || 0), '#8fe9ff', 'S'], [t.deflect || 0, '#c9a8ff', 'D'], [Math.ceil(t.plate || 0), '#c8d0dc', 'P'], [t.coat ? 1 : 0, '#ffa05a', 'H'], [t.rebound || 0, '#ffe14d', 'R']]) {
    if (!(v > 0)) continue;
    const txt = lab === 'H' || lab === 'R' ? lab : lab + v; ctx.font = 'bold 10px sans-serif'; const tw = ctx.measureText(txt).width + 6;
    ctx.fillStyle = 'rgba(0,0,0,.75)'; rr(bx, by - 1, tw, 15, 4); ctx.fill();
    ctx.fillStyle = col; ctx.textAlign = 'left'; ctx.fillText(txt, bx + 3, by + 10); ctx.textAlign = 'center'; bx += tw + 2;
  }
}
function tankZoom(icon) { return !icon && isTouch && LAY.s < 0.85 ? 1.4 : 1; }   // phones: tanks are drawn 40% bigger
function drawWorld(dt) {
  if (!sky) sky = buildSky();
  ctx.drawImage(sky, 0, 0, W, H);
  drawTerrain();
  if (S.cur.edges === 'bounce') {
    for (const x of [0, W - 6]) {
      ctx.fillStyle = '#9a9a9a'; ctx.fillRect(x, TOP, 6, FLOOR - TOP);
      ctx.fillStyle = '#e0b52c'; for (let y = TOP; y < FLOOR; y += 24) ctx.fillRect(x, y, 6, 12);
    }
    ctx.fillStyle = '#9a9a9a'; ctx.fillRect(0, TOP, W, 5);   // ceiling
    ctx.fillStyle = '#e0b52c'; for (let x = 0; x < W; x += 24) ctx.fillRect(x, TOP, 12, 5);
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
  for (const b of S.timers) {   // ticking time bomb
    const on = Math.sin(performance.now() / 110) > 0;
    ctx.fillStyle = '#2a2a2a'; ctx.beginPath(); ctx.arc(b.x, b.y, 8, 0, TAU); ctx.fill();
    ctx.fillStyle = on ? '#ff3b3b' : '#5a1a1a'; ctx.beginPath(); ctx.arc(b.x, b.y - 9, 3, 0, TAU); ctx.fill();
    ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#ffb02e'; ctx.fillText('BOOM next turn', b.x, b.y - 18);
  }
  for (const m of S.marks) {   // sky strike target
    const blink = 0.5 + 0.5 * Math.sin(performance.now() / 120);
    ctx.strokeStyle = 'rgba(255,70,70,' + (0.4 + 0.5 * blink) + ')'; ctx.lineWidth = 2;
    ctx.setLineDash([4, 6]); ctx.beginPath(); ctx.moveTo(m.x, TOP + 4); ctx.lineTo(m.x, m.y - 14); ctx.stroke(); ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(m.x, m.y - 4, 10, 0, TAU); ctx.moveTo(m.x - 15, m.y - 4); ctx.lineTo(m.x + 15, m.y - 4); ctx.stroke();
  }
  for (const c of S.clouds) {   // acid cloud, dripping while it rains
    const mid = (c.x0 + c.x1) / 2, half = (c.x1 - c.x0) / 2;
    if (c.rain > 0 || c.rainT > 0) {
      ctx.strokeStyle = 'rgba(182,255,59,.7)'; ctx.lineWidth = 2;
      for (let k = 0; k < 26; k++) { const x = c.x0 + Math.random() * (c.x1 - c.x0), y0 = c.y + 10 + Math.random() * (S.surf[clamp(x | 0, 0, W - 1)] - c.y - 20); ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x - 1, y0 + 9); ctx.stroke(); }
    }
    ctx.fillStyle = 'rgba(120,150,80,.8)';
    for (let k = -3; k <= 3; k++) { ctx.beginPath(); ctx.arc(mid + k * half / 3.6, c.y + Math.abs(k) * 3, 18 + (3 - Math.abs(k)) * 4, 0, TAU); ctx.fill(); }
    ctx.fillStyle = 'rgba(182,255,59,.9)'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
    if (c.turns > 0) ctx.fillText(c.turns + ' more', mid, c.y + 4);
  }
  const mine = myTurnTank();
  for (const t of S.tanks) drawTank(t, mine === t ? aim.ang : t.ang);
  const cur = S.tanks[S.turn];
  if (S.mode === 'play' && S.phase === 'aim' && cur && cur.alive) {
    const bob = Math.sin(performance.now() / 180) * 3;
    ctx.fillStyle = PL[cur.i].color; ctx.beginPath(); ctx.moveTo(cur.x - 7, cur.y - 48 + bob); ctx.lineTo(cur.x + 7, cur.y - 48 + bob); ctx.lineTo(cur.x, cur.y - 38 + bob); ctx.closePath(); ctx.fill();
    if (mine) { // aim guide
      drawAimHelp(cur);
      const r = aim.ang * Math.PI / 180, L = 20 + aim.pow * 0.7;
      ctx.setLineDash([3, 5]); ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(cur.x + Math.cos(r) * 18, cur.y - 13 - Math.sin(r) * 18); ctx.lineTo(cur.x + Math.cos(r) * (18 + L), cur.y - 13 - Math.sin(r) * (18 + L)); ctx.stroke(); ctx.setLineDash([]);
    }
  }
  for (const p of S.proj) {
    const fuel = p.f !== undefined ? p.f : p.fuel;
    if ((p.k || (p.w && p.w.kind)) === 'guided' && fuel > 0) {
      const px = p.dx !== undefined ? p.dx : p.x, py = (p.dy !== undefined ? p.dy : p.y) - 14;
      ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(px - 15, py - 3, 30, 6); ctx.fillStyle = '#ff8de0'; ctx.fillRect(px - 14, py - 2, 28 * fuel / PILOT_FUEL, 4);
    }
  }
  if (myRocket()) { ctx.font = 'bold 16px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#ff8de0'; ctx.fillText(LAY.side ? 'Steer your rocket with Steer left / Steer right' : 'Steer your rocket: hold < or > (or the arrow keys)', W / 2, TOP + 74); }
  for (const p of S.proj) {
    const tr = trails.get(p.id);
    const px = p.dx !== undefined ? p.dx : p.x, py = p.dy !== undefined ? p.dy : p.y;
    if (tr && tr.length >= 2) {   // the trail, then a last short piece to where the shell is drawn now
      ctx.strokeStyle = 'rgba(255,240,200,.35)'; ctx.lineWidth = 1.5; ctx.beginPath(); let pen = false;
      for (let k = 0; k < tr.length; k += 2) { if (Number.isNaN(tr[k])) { pen = false; continue; } if (pen) ctx.lineTo(tr[k], tr[k + 1]); else { ctx.moveTo(tr[k], tr[k + 1]); pen = true; } }
      if (pen && Math.abs(tr[tr.length - 2] - px) < W / 2) ctx.lineTo(px, py);
      ctx.stroke();
    }
    const col = p.c || (p.w && p.w.color) || '#fff';
    if (py >= TOP) { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(px, py, 3.5, 0, TAU); ctx.fill(); }
    else if (!(p.delay > 0)) {   // above the screen: a marker on the top edge follows it, with how high it is
      const up = Math.round(TOP - py), mx = clamp(px, 14, W - 14), fall = p.vy > 0;
      const my = TOP + (S.tanks.length > 6 ? 46 : 26);   // just below the health strip
      ctx.fillStyle = 'rgba(0,0,0,.65)'; rr(mx - 22, my, 44, 34, 6); ctx.fill();
      ctx.strokeStyle = col; ctx.lineWidth = 1.5; rr(mx - 22, my, 44, 34, 6); ctx.stroke();
      ctx.fillStyle = col; ctx.beginPath();
      if (fall) { ctx.moveTo(mx - 7, my + 5); ctx.lineTo(mx + 7, my + 5); ctx.lineTo(mx, my + 15); }
      else { ctx.moveTo(mx - 7, my + 15); ctx.lineTo(mx + 7, my + 15); ctx.lineTo(mx, my + 5); }
      ctx.closePath(); ctx.fill();
      ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.fillText(String(up), mx, my + 29);
    }
  }
  for (const b of S.bolts) {   // lightning
    ctx.globalAlpha = clamp(b.t / 0.6, 0, 1); ctx.strokeStyle = '#e9fbff'; ctx.lineWidth = 3; ctx.beginPath();
    for (let k = 0; k < b.pts.length; k += 2) { const x = b.pts[k] + (k && k < b.pts.length - 2 ? rand(-3, 3) : 0), y = b.pts[k + 1]; if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
    ctx.stroke(); ctx.strokeStyle = 'rgba(127,240,255,.6)'; ctx.lineWidth = 7; ctx.stroke(); ctx.globalAlpha = 1;
  }
  for (const b of S.booms) {
    if (b.swirl) { const q = clamp(b.t / b.dur, 0, 1); ctx.strokeStyle = 'rgba(157,123,255,' + (0.9 * (1 - q)) + ')'; ctx.lineWidth = 3; for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(b.x, b.y, Math.max(2, b.r * (1 - q) - k * 22), q * 8 + k, q * 8 + k + 4.5); ctx.stroke(); } continue; }
    if (b.quake) continue;
    if (b.ring) { const q = clamp(b.t / b.dur, 0, 1); ctx.strokeStyle = 'rgba(216,224,255,' + (0.8 * (1 - q)) + ')'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(b.x, b.y, 10 + b.r * q, 0, TAU); ctx.stroke(); continue; }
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
  for (const t of S.texts) {
    ctx.globalAlpha = clamp(t.life, 0, 1);
    if (t.big) { ctx.font = '900 26px Impact, "Arial Black", sans-serif'; ctx.lineWidth = 5; ctx.strokeStyle = '#000'; ctx.strokeText(t.t, t.x, t.y); ctx.fillStyle = t.c; ctx.fillText(t.t, t.x, t.y); continue; }
    ctx.font = 'bold 13px sans-serif'; ctx.fillStyle = '#000'; ctx.fillText(t.t, t.x + 1, t.y + 1); ctx.fillStyle = t.c; ctx.fillText(t.t, t.x, t.y);
  }
  ctx.globalAlpha = 1;
  if (S.flash > 0) { ctx.fillStyle = 'rgba(255,255,240,' + Math.min(0.85, S.flash) + ')'; ctx.fillRect(0, 0, W, H); }
  if (S.slow < 0.95) {   // slow motion: cinema bars close in
    const k = clamp((1 - S.slow) / 0.7, 0, 1);
    ctx.fillStyle = 'rgba(0,0,0,' + (0.85 * k) + ')'; ctx.fillRect(0, TOP, W, 26 * k); ctx.fillRect(0, FLOOR - 26 * k, W, 26 * k);
  }
}

// Menu buttons get a small drawn symbol beside their name (no image files, so the game stays light).
const ICON_RULES = [[/^Play on this device|^START|^Resume|^Rematch/, 'play'], [/^Host a game/, 'host'], [/^Rejoin/, 'rejoin'], [/^Join /, 'join'],
  [/^Help/, 'help'], [/^Sound/, () => sfx.muted ? 'mute' : 'sound'], [/^Tip the maker/, 'heart'], [/^Full screen/, 'full'], [/^Exit full screen/, 'unfull'],
  [/^Settings/, 'gear'], [/^Back|^Setup/, 'back'], [/^Copy invite/, 'link'], [/^Bots:/, 'bot'], [/^Close room|^End match/, 'close'],
  [/^Leave|^Quit to setup/, 'exit'], [/^Menu$/, 'menu'], [/^Randomize/, 'dice'], [/^Defaults/, 'rejoin'], [/^Done/, 'check']];
function iconFor(label) { for (const [re, ic] of ICON_RULES) if (re.test(label)) return typeof ic === 'function' ? ic() : ic; return ''; }
function drawIcon(name, cx, cy, s, col) {
  const u = s / 2;
  ctx.save(); ctx.translate(cx, cy); ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = Math.max(1.6, s * 0.12); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const line = (...p) => { ctx.beginPath(); ctx.moveTo(p[0] * u, p[1] * u); for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i] * u, p[i + 1] * u); ctx.stroke(); };
  const circ = (x, y, r, fill) => { ctx.beginPath(); ctx.arc(x * u, y * u, r * u, 0, TAU); fill ? ctx.fill() : ctx.stroke(); };
  if (name === 'play') { ctx.beginPath(); ctx.moveTo(-0.6 * u, -0.8 * u); ctx.lineTo(0.85 * u, 0); ctx.lineTo(-0.6 * u, 0.8 * u); ctx.closePath(); ctx.fill(); }
  else if (name === 'host') { circ(0, 0.55, 0.2, true); for (const r of [0.6, 1]) { ctx.beginPath(); ctx.arc(0, 0.55 * u, r * u, -Math.PI * 0.8, -Math.PI * 0.2); ctx.stroke(); } }
  else if (name === 'join') { line(-0.9, 0, 0.35, 0); line(-0.1, -0.45, 0.35, 0, -0.1, 0.45); line(0.2, -0.85, 0.85, -0.85, 0.85, 0.85, 0.2, 0.85); }
  else if (name === 'exit') { line(-0.4, 0, 0.85, 0); line(0.4, -0.45, 0.85, 0, 0.4, 0.45); line(-0.2, -0.85, -0.85, -0.85, -0.85, 0.85, -0.2, 0.85); }
  else if (name === 'rejoin') { ctx.beginPath(); ctx.arc(0, 0, 0.72 * u, -Math.PI * 0.35, Math.PI * 1.35); ctx.stroke(); line(0.15, -0.95, 0.5, -0.62, 0.12, -0.38); }
  else if (name === 'help') { circ(0, 0, 0.88); ctx.font = 'bold ' + Math.round(s * 0.8) + 'px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('?', 0, s * 0.29); }
  else if (name === 'sound' || name === 'mute') {
    ctx.beginPath(); ctx.moveTo(-0.9 * u, -0.3 * u); ctx.lineTo(-0.5 * u, -0.3 * u); ctx.lineTo(-0.05 * u, -0.75 * u); ctx.lineTo(-0.05 * u, 0.75 * u); ctx.lineTo(-0.5 * u, 0.3 * u); ctx.lineTo(-0.9 * u, 0.3 * u); ctx.closePath(); ctx.fill();
    if (name === 'sound') for (const r of [0.4, 0.75]) { ctx.beginPath(); ctx.arc(0.05 * u, 0, r * u, -0.9, 0.9); ctx.stroke(); }
    else { line(0.3, -0.35, 0.9, 0.35); line(0.9, -0.35, 0.3, 0.35); } }
  else if (name === 'heart') { ctx.beginPath(); ctx.moveTo(0, 0.85 * u); ctx.bezierCurveTo(-1.1 * u, 0.05 * u, -0.75 * u, -1 * u, 0, -0.38 * u); ctx.bezierCurveTo(0.75 * u, -1 * u, 1.1 * u, 0.05 * u, 0, 0.85 * u); ctx.fill(); }
  else if (name === 'full' || name === 'unfull') { const a = name === 'full' ? 0.85 : 0.3, b = name === 'full' ? 0.35 : 0.85;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) line(sx * b, sy * a, sx * a, sy * a, sx * a, sy * b); }
  else if (name === 'gear') { ctx.beginPath(); for (let i = 0; i < 16; i++) { const r = (i % 2 ? 0.62 : 0.92) * u, a0 = (i - 0.5) * TAU / 16, a1 = (i + 0.5) * TAU / 16;
      ctx.lineTo(Math.cos(a0) * r, Math.sin(a0) * r); ctx.lineTo(Math.cos(a1) * r, Math.sin(a1) * r); } ctx.closePath(); ctx.fill();
    ctx.globalCompositeOperation = 'destination-out'; circ(0, 0, 0.3, true); ctx.globalCompositeOperation = 'source-over'; }
  else if (name === 'back') { line(0.85, 0, -0.75, 0); line(-0.25, -0.55, -0.8, 0, -0.25, 0.55); }
  else if (name === 'link') { ctx.save(); ctx.rotate(-Math.PI / 4); rr(-0.95 * u, -0.32 * u, 1.05 * u, 0.64 * u, 0.3 * u); ctx.stroke(); rr(-0.1 * u, -0.32 * u, 1.05 * u, 0.64 * u, 0.3 * u); ctx.stroke(); ctx.restore(); }
  else if (name === 'bot') { rr(-0.75 * u, -0.45 * u, 1.5 * u, 1.2 * u, 0.25 * u); ctx.stroke(); line(0, -0.45, 0, -0.85); circ(0, -0.92, 0.12, true); circ(-0.3, 0.1, 0.14, true); circ(0.3, 0.1, 0.14, true); }
  else if (name === 'close') { line(-0.65, -0.65, 0.65, 0.65); line(0.65, -0.65, -0.65, 0.65); }
  else if (name === 'menu') { for (const y of [-0.6, 0, 0.6]) line(-0.8, y, 0.8, y); }
  else if (name === 'dice') { rr(-0.85 * u, -0.85 * u, 1.7 * u, 1.7 * u, 0.3 * u); ctx.stroke(); for (const [px, py] of [[-0.4, -0.4], [0, 0], [0.4, 0.4]]) circ(px, py, 0.15, true); }
  else if (name === 'check') line(-0.8, 0.05, -0.25, 0.6, 0.8, -0.55);
  else if (name === 'smile') { circ(0, 0, 0.88); circ(-0.32, -0.25, 0.12, true); circ(0.32, -0.25, 0.12, true); ctx.beginPath(); ctx.arc(0, 0.05, 0.48 * u, 0.2 * Math.PI, 0.8 * Math.PI); ctx.stroke(); }
  ctx.restore();
}
// two lines of a label, split at the space that leaves the shorter longest line, at the biggest size from top to least that fits
function twoLines(label, maxW, top, least) {
  const words = String(label).split(' ');
  for (let fs = top; fs >= least; fs--) {
    ctx.font = 'bold ' + fs + 'px sans-serif';
    if (ctx.measureText(label).width <= maxW) return { t: [label], fs };
    let best = null;
    for (let k = 1; k < words.length; k++) { const a = words.slice(0, k).join(' '), b = words.slice(k).join(' '); if (a.length < 2 || b.length < 2) continue; const m = Math.max(ctx.measureText(a).width, ctx.measureText(b).width); if (m <= maxW && (!best || m < best.m)) best = { m, t: [a, b] }; }
    if (best) return { t: best.t, fs };
  }
  return { t: [label], fs: least };
}
function button(x, y, w, h, label, act, style, hold) {
  ctx.fillStyle = style === 'primary' ? '#e8553f' : style === 'pressed' ? '#8f2e20' : style === 'off' ? '#2a2520' : '#3a322b'; rr(x, y, w, h, 8); ctx.fill();
  ctx.strokeStyle = style === 'primary' || style === 'pressed' ? '#ffb19f' : '#6b6258'; ctx.lineWidth = 2; rr(x, y, w, h, 8); ctx.stroke();
  const icon = iconFor(label);
  let fs = h >= 90 ? 28 : h >= 64 ? 22 : h < 40 ? 14 : 17;
  const fs0 = fs;
  const fit = () => { ctx.font = 'bold ' + fs + 'px sans-serif'; const tw = ctx.measureText(label).width; return icon ? tw + fs * 1.15 + 8 : tw; };
  while (fs > 10 && fit() > w - 14) fs -= 2;
  const col = style === 'off' ? '#6b6258' : '#fff';
  // a label squeezed well below its size in a narrow button goes on two lines instead, with its icon above when there's room
  if (fs < fs0 * 0.8 && label.indexOf(' ') > 0 && h >= 44) {
    const least = Math.min(fs0, Math.max(13, fs + 2)), two = twoLines(label, w - 12, fs0, least);
    if (two.t.length === 2 && two.fs > fs) {
      const lh = two.fs * 1.15, is = icon && h >= two.fs * 4.2 ? Math.min(two.fs * 1.15, 30) : 0, total = (is ? is + 6 : 0) + lh * 2;
      let ty = y + (h - total) / 2;
      if (is) { drawIcon(icon, x + w / 2, ty + is / 2, is, col); ty += is + 6; }
      ctx.fillStyle = col; ctx.textAlign = 'center'; ctx.font = 'bold ' + two.fs + 'px sans-serif';
      two.t.forEach((ln, k) => ctx.fillText(ln, x + w / 2, ty + lh * k + two.fs * 0.9));
      if (act || hold) uiButtons.push({ x, y, w, h, act, hold });
      return;
    }
  }
  const tw = fit();
  ctx.fillStyle = col;
  if (icon) {
    const is = fs * 1.15, x0 = x + (w - tw) / 2;
    drawIcon(icon, x0 + is / 2, y + h / 2, is, col);
    ctx.fillStyle = col; ctx.textAlign = 'left'; ctx.fillText(label, x0 + is + 8, y + h / 2 + fs * 0.35);
  } else { ctx.textAlign = 'center'; ctx.fillText(label, x + w / 2, y + h / 2 + fs * 0.35); }
  if (act || hold) uiButtons.push({ x, y, w, h, act, hold });
}
function bigText(t, y, size, color) {
  ctx.textAlign = 'center'; ctx.font = '900 ' + size + 'px Impact, "Arial Black", sans-serif';
  ctx.fillStyle = '#000'; ctx.fillText(t, W / 2 + 3, y + 3); ctx.fillStyle = color; ctx.fillText(t, W / 2, y);
}

function drawHUD() {
  ctx.fillStyle = 'rgba(10,8,14,.85)'; ctx.fillRect(0, 0, W, TOP);
  button(6, 6, 72, 32, 'Menu', () => { paused = true; }, '');
  let tx = 90;
  if (canFullscreen()) { button(84, 6, 100, 32, 'Full screen', goFullscreen, 'primary'); tx = 194; }
  const cur = S.tanks[S.turn];
  ctx.textAlign = 'left'; ctx.font = 'bold 17px sans-serif';
  if (cur) {
    const s = S.slots[cur.i];
    ctx.fillStyle = PL[cur.i].color; ctx.fillText(s.name + "'s turn", tx, 28);
    const nw = ctx.measureText(s.name + "'s turn").width;
    ctx.font = '12px sans-serif'; ctx.fillStyle = '#a99d90';
    const online = s.online || (s.owner && s.owner !== 'local');
    const timed = NET.role !== 'local' && s.kind === 'human' && !s.idle && S.phase === 'aim' && S.mode === 'play', left = Math.max(0, Math.ceil(TURN_TIME - (S.aimT || 0)));
    const sub = s.kind === 'bot' ? 'bot is aiming' : s.idle ? 'away, a bot plays' : isMine(cur.i) ? (NET.role === 'local' ? '' : 'your turn') : online ? 'playing online' : '';
    if (timed) { ctx.fillStyle = left <= 10 ? '#ff6b5c' : '#a99d90'; ctx.font = (left <= 10 ? 'bold ' : '') + '12px sans-serif'; }
    if (tx + nw + 100 < W / 2 - 40) ctx.fillText(sub + (timed ? (sub ? ' \u00b7 ' : '') + left + ' s' : ''), tx + 8 + nw, 27);
    if (timed && left <= 10) {   // the last 10 seconds: a big countdown everyone can see
      ctx.save(); ctx.textAlign = 'center'; ctx.font = '900 40px Impact, "Arial Black", sans-serif'; ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillText(left, W / 2 + 2, TOP + 152); ctx.fillStyle = '#ff6b5c'; ctx.fillText(left, W / 2, TOP + 150); ctx.restore();
      if (isMine(cur.i) && left !== tickLeft) { tickLeft = left; sfx.beep(left <= 3 ? 990 : 660); }
    }
  }
  // everyone's health, always visible
  if (S.tanks.length) {
    // each player is one group: dot, name, then their health right after the name, with clear space before the next player
    const n = S.tanks.length, rows = n > 6 ? 2 : 1, per = Math.ceil(n / rows), GAP = 22;
    ctx.font = 'bold 12px sans-serif';
    const items = S.tanks.map(t => { const s = S.slots[t.i], hp = Math.max(0, Math.ceil(t.hp)); return { t, hp, name: s ? s.name : '', num: t.alive ? String(hp) : 'out' }; });
    const groupW = it => 16 + ctx.measureText(it.name).width + 5 + ctx.measureText(it.num).width;
    for (let r = 0; r < rows; r++) {
      const row = items.slice(r * per, r * per + per); if (!row.length) continue;
      const total = () => row.reduce((a, it) => a + groupW(it), 0) + GAP * (row.length - 1);
      let guard = 0;
      while (total() > W - 24 && guard++ < 400) {   // too wide: shorten the longest name a letter at a time
        const it = row.reduce((a, b) => ctx.measureText(b.name).width > ctx.measureText(a.name).width ? b : a);
        if (it.name.length <= 3) break;
        it.name = it.name.replace(/\u2026$/, '').slice(0, -1) + '\u2026';
      }
      const tw = total(), yy = TOP + 20 * r; let x = W / 2 - tw / 2;
      ctx.fillStyle = 'rgba(10,8,14,.6)'; ctx.fillRect(x - 8, yy, tw + 16, 22);
      for (const it of row) {
        const t = it.t;
        ctx.fillStyle = PL[t.i].color; ctx.beginPath(); ctx.arc(x + 5, yy + 10, 5, 0, TAU); ctx.fill();
        ctx.textAlign = 'left'; ctx.fillStyle = t.alive ? '#f3ece2' : '#6b6258'; ctx.fillText(it.name, x + 14, yy + 14);
        const nx = x + 14 + ctx.measureText(it.name).width + 5;
        ctx.fillStyle = !t.alive ? '#6b6258' : it.hp > 50 ? '#5fd86f' : it.hp > 25 ? '#f0c23a' : '#e8553f'; ctx.fillText(it.num, nx, yy + 14);
        x += groupW(it) + GAP;
      }
    }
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
  if (LAY.battle) return;   // dropped in the battle view; the side panels show the same numbers
  ctx.fillStyle = '#14110e'; ctx.fillRect(0, FLOOR, W, BAR);
  const mine = myTurnTank(), cur = S.tanks[S.turn];
  const src = mine ? aim : cur || aim;
  if (LAY.side) {
    // the big side or bottom buttons are the controls here, so this strip only shows the numbers (no second FIRE)
    const wpn = WEAPONS[src.wi | 0] || WEAPONS[0], st0 = cur ? myStock(cur.i) : null, n0 = st0 ? st0.ammo[src.wi | 0] : -1;
    ctx.textAlign = 'center'; ctx.font = 'bold 20px sans-serif'; ctx.fillStyle = '#f3ece2';
    ctx.fillText('Angle ' + Math.round(src.ang) + '\u00b0     Power ' + Math.round(src.pow) + (powCap() < 100 ? ' (max ' + powCap() + ')' : '') + '     ', W / 2 - 120, FLOOR + 36);
    ctx.fillStyle = wpn.color; ctx.fillText(wpn.name + (n0 < 0 ? '' : ' (' + n0 + ' left)'), W / 2 + 170, FLOOR + 36);
    return;
  }
  const st = cur ? myStock(cur.i) : null;
  const y = FLOOR + 7, h = 44, sty = mine ? '' : 'off', steer = !mine && myRocket();
  button(8, y, 52, h, '<', null, steer ? '' : sty, mine || steer ? 'angL' : null);
  ctx.fillStyle = '#f3ece2'; ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('Angle ' + Math.round(src.ang) + '\u00b0', 118, y + 28);
  button(176, y, 52, h, '>', null, steer ? '' : sty, mine || steer ? 'angR' : null);
  button(240, y, 52, h, '-', null, sty, mine ? 'powDn' : null);
  ctx.fillStyle = '#f3ece2'; ctx.textAlign = 'center'; ctx.fillText('Power ' + Math.round(src.pow), 350, y + 24);
  powerMeter(304, y + 32, 92, 7, src.pow, powCap());
  button(408, y, 52, h, '+', null, sty, mine ? 'powUp' : null);
  button(472, y, 44, h, '<', mine ? () => cycleWeapon(-1) : null, sty);
  const wi = src.wi | 0, w = WEAPONS[wi] || WEAPONS[0], n = st ? st.ammo[wi] : -1;
  ctx.fillStyle = w.color; ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(w.name, 620, y + 20);
  ctx.fillStyle = '#a99d90'; ctx.font = '12px sans-serif'; ctx.fillText(n < 0 ? 'unlimited' : n + ' left', 620, y + 37);
  infoBadge(706, y + 22); uiButtons.push({ x: 520, y, w: 200, h, act: () => { infoFor = { wi }; } });
  button(724, y, 44, h, '>', mine ? () => cycleWeapon(1) : null, sty);
  if (mine) { fireButton(780, y, 172, h); helpButton(W - 180, FLOOR - 40, 172, 32); }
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
    .concat(Object.keys(OPTS).map(k => [SET_LABEL[k], ['random'].concat(OPTS[k]), S.settings[k], v => setSetting(k, v)]))
    .concat([['Bots', BOT_LEVELS, S.botLevel, v => { S.botLevel = v; saveSettings(); sfx.beep(600); }]]);
  rows.forEach(([label, opts, cur, set], r) => {
    const y = 110 + r * 62;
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
  ctx.fillText('Keys 1 to 6 step through each row. Moon gravity makes long floaty shots; wrap sends shells out one side and in the other.', W / 2, 575);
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
  // the people in an online room: one column of up to four, otherwise two columns of five
  const seats = S.slots.map((s, i) => ({ s, i })).filter(o => o.s.kind === 'human');
  seats.forEach(({ s, i }, k) => {
    const x = seats.length <= 4 ? W / 2 - 150 : (k < 5 ? 170 : 520), y = y0 + (seats.length <= 4 ? k * 44 : (k % 5) * 36);
    ctx.fillStyle = '#28222e'; rr(x, y, 300, 32, 8); ctx.fill();
    ctx.strokeStyle = PL[i].color; ctx.lineWidth = 2; rr(x, y, 300, 32, 8); ctx.stroke();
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
  ctx.fillText('Turn-based tank artillery for 2 to 10 players.', W / 2, 128);
  button(W / 2 - 230, 160, 460, 90, 'Play on this device', () => { menuScreen = 'local'; }, 'primary');
  ctx.font = '13px sans-serif'; ctx.fillStyle = '#a99d90'; ctx.textAlign = 'center';
  ctx.fillText('Take turns on one screen, with bots if you like.', W / 2, 272);
  ctx.font = 'bold 20px sans-serif'; ctx.fillStyle = '#f3ece2'; ctx.fillText('Play online', W / 2, 306);
  ctx.font = '13px sans-serif'; ctx.fillStyle = '#a99d90'; ctx.fillText('Everyone plays on their own phone or laptop. Type your name, then host or join.', W / 2, 326);
  ctx.textAlign = 'right'; ctx.font = 'bold 15px sans-serif'; ctx.fillStyle = '#d8cfc4'; ctx.fillText('Your name', W / 2 - 160, 364);
  nameSpot = [W / 2 - 150, 340, 300, 38];
  const rejoin = NET.joinCode && NET.rejoinCode === NET.joinCode;   // a saved room to go back to; still let them join a different one
  const bh = rejoin ? 58 : 76;
  button(W / 2 - 230, 392, 220, bh, 'Host a game', hostRoom, '');
  if (NET.joinCode && !rejoin) button(W / 2 + 10, 392, 220, bh, 'Join room ' + NET.joinCode, joinRoom, 'primary');
  else button(W / 2 + 10, 392, 220, bh, 'Join a game', askJoin, '');
  if (rejoin) button(W / 2 - 150, 458, 300, 36, 'Rejoin room ' + NET.joinCode, joinRoom, 'primary');
  ctx.font = '12px sans-serif'; ctx.fillStyle = '#8a7f74'; ctx.textAlign = 'center';
  ctx.fillText('Hold your phone sideways to play. Keyboard: Enter plays here, H hosts, J joins, ? for how to play.', W / 2, rejoin ? 514 : 500);
  button(16, 528, 176, 36, 'Help & feedback', openAbout, '');   // opens the About / How to play panel
  button(16, 8, 140, 34, sfx.muted ? 'Sound off' : 'Sound on', () => sfx.toggle(), '');   // top left, easy to spot
  button(W - 192, 528, 176, 36, 'Tip the maker', () => { try { window.open(TIP_URL, '_blank', 'noopener'); } catch (e) { /* ignore */ } }, '');   // start screen only, never in a match
  menuFooter();
}
function drawLocalSetup() {
  menuBackdrop();
  bigText('PLAY ON THIS DEVICE', 52, 40, '#ffd34d');
  ctx.font = '13px sans-serif'; ctx.fillStyle = '#d8cfc4'; ctx.textAlign = 'center';
  ctx.fillText('Tap a seat to switch it between player, bot and off. Players take turns on this screen.', W / 2, 84);
  for (let i = 0; i < PL.length; i++) {
    const c = i % 5, row = (i / 5) | 0, x = 26 + c * 184, y = 100 + row * 112, w = 172, h = 100, s = S.slots[i];
    ctx.fillStyle = s.kind === 'off' ? '#1b1720' : '#28222e'; rr(x, y, w, h, 10); ctx.fill();
    ctx.strokeStyle = s.kind === 'off' ? '#3a332c' : PL[i].color; ctx.lineWidth = 3; rr(x, y, w, h, 10); ctx.stroke();
    ctx.globalAlpha = s.kind === 'off' ? 0.3 : 1;
    ctx.save(); ctx.translate(x + 36, y + 62); ctx.scale(1.8, 1.8); drawTank({ i, x: 0, y: 0, alive: true, hp: 100, shield: 0 }, 50, true); ctx.restore();
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left'; ctx.fillStyle = '#f3ece2';
    fitText((i + 1) + '  ' + s.name, x + 74, y + 34, w - 80, 16, 'bold');
    ctx.font = '900 19px Impact, "Arial Black", sans-serif';
    ctx.fillStyle = s.kind === 'human' ? PL[i].color : s.kind === 'bot' ? '#a99d90' : '#5a524a';
    ctx.fillText(s.kind === 'human' ? 'PLAYER' : s.kind === 'bot' ? 'BOT' : 'OFF', x + 74, y + 62);
    ctx.font = '11px sans-serif'; ctx.fillStyle = '#8a7f74'; ctx.fillText('tap to change', x + 74, y + 84);
    uiButtons.push({ x, y, w, h, act: () => cycleSlot(i) });
  }
  ctx.textAlign = 'center'; ctx.font = '12px sans-serif'; ctx.fillStyle = '#8fe9ff';
  ctx.fillText(S.rounds + ' round' + (S.rounds > 1 ? 's' : '') + ' \u00b7 ' + Object.keys(OPTS).map(k => SET_LABEL[k].toLowerCase() + ': ' + S.settings[k]).join(' \u00b7 ') + ' \u00b7 bots: ' + S.botLevel, W / 2, 335);
  const ok = activeSlots().length >= 2, by = 350;
  button(110, by, 220, 50, 'Back (Esc)', () => { menuScreen = 'home'; }, '');
  button(370, by, 220, 50, 'Settings (S)', () => { showSettings = true; }, '');
  button(630, by, 220, 50, ok ? 'START (Enter)' : 'Need 2 tanks', startMatch, ok ? 'primary' : 'off');
  ctx.font = '12px sans-serif'; ctx.fillStyle = '#cfc6bb'; ctx.textAlign = 'center';
  ctx.fillText('On your turn: Left/Right or A/D aims, Up/Down or W/S sets power (Shift for fine), Q/E changes weapon, Space fires.', W / 2, 440);
  ctx.fillText('On a phone, hold it sideways: drag from your tank to aim or use the big side buttons, then tap FIRE.', W / 2, 460);
  ctx.fillStyle = '#a99d90';
  ctx.fillText('Arsenal: ' + WEAPONS.length + ' weapons, ' + (ITEMS.length - 1) + ' kinds of armor and parachutes. Tap a weapon\'s name, or ? in the shop, for details.', W / 2, 488);
  ctx.fillText('Earn cash from damage, direct hits, knockouts and wins, then restock in the shop. Hurt tanks shoot shorter.', W / 2, 508);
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
  const free = PL.length - n, bots = Math.min(botCount, free), total = n + bots, ok = total >= 2;
  const by = 438;
  button(60, by, 200, 50, 'Bots: ' + bots + ' (B)', cycleBots, '');
  button(280, by, 200, 50, 'Settings (S)', () => { showSettings = true; }, '');
  button(500, by, 200, 50, ok ? 'START (Enter)' : 'Need 2 tanks', startOnline, ok ? 'primary' : 'off');
  button(720, by, 180, 50, 'Close room', () => leaveOnline('Room closed.', true), '');
  ctx.font = '12px sans-serif'; ctx.fillStyle = '#a99d90'; ctx.textAlign = 'center';
  ctx.fillText('Bots fill empty seats when you start. Anyone who joins after the start takes over a bot (or joins next round).', W / 2, 510);
  ctx.fillStyle = '#8fe9ff';
  ctx.fillText(S.rounds + ' round' + (S.rounds > 1 ? 's' : '') + ' \u00b7 ' + Object.keys(OPTS).map(k => SET_LABEL[k].toLowerCase() + ': ' + S.settings[k]).join(' \u00b7 ') + ' \u00b7 bots: ' + S.botLevel, W / 2, 532);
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
  ctx.fillText('Hold your phone sideways. On your turn: aim, set power, pick a weapon and tap FIRE. Tap the weapon name for details.', W / 2, 440);
  ctx.fillStyle = '#8fe9ff';
  ctx.fillText(S.rounds + ' round' + (S.rounds > 1 ? 's' : '') + ' \u00b7 ' + Object.keys(OPTS).map(k => SET_LABEL[k].toLowerCase() + ': ' + S.settings[k]).join(' \u00b7 ') + ' \u00b7 bots: ' + S.botLevel, W / 2, 466);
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

function fitText(t, x, y, maxW, size, weight) {
  let fs = size; ctx.font = (weight ? weight + ' ' : '') + fs + 'px sans-serif';
  while (fs > 9 && ctx.measureText(t).width > maxW) { fs--; ctx.font = (weight ? weight + ' ' : '') + fs + 'px sans-serif'; }
  ctx.fillText(t, x, y);
}
function wrapLines(t, maxW, maxLines) {
  const out = []; let cur = '';
  for (const word of t.split(' ')) { const next = cur ? cur + ' ' + word : word; if (cur && ctx.measureText(next).width > maxW) { out.push(cur); cur = word; } else cur = next; }
  if (cur) out.push(cur);
  if (out.length > maxLines) { out.length = maxLines; out[maxLines - 1] += '...'; }
  return out;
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
  const items = cartItems(s), total = cartTotal(items), left = st.cash - total;
  ctx.textAlign = 'right'; ctx.fillStyle = '#7dffa0'; ctx.fillText('$' + st.cash, W - 30, 52);
  ctx.font = '12px sans-serif'; ctx.fillStyle = '#a99d90'; ctx.textAlign = 'left';
  ctx.fillText('Tap items to add them to your cart, or ? for details. You pay at checkout. Keys: Space adds, - removes, I details, Enter checks out.', 22, 74);
  SHOP.forEach((it, k) => {
    const c = k % SHOP_COLS, row = (k / SHOP_COLS) | 0, x = 16 + c * 124, y = 84 + row * 70, w = 118, h = 66;
    const owned = ownedOf(st, it), afford = left >= it.price, inCart = items[it.id] || 0;
    ctx.fillStyle = afford ? '#2c2531' : '#1d1920'; rr(x, y, w, h, 10); ctx.fill();
    ctx.strokeStyle = inCart ? '#ffb34d' : k === shopSel && !isTouch ? '#ffd34d' : '#463c4c'; ctx.lineWidth = inCart || (k === shopSel && !isTouch) ? 3 : 2; rr(x, y, w, h, 10); ctx.stroke();
    const col = it.type === 'w' ? WEAPONS[it.wi].color : '#8fe9ff';
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x + 13, y + 15, 6, 0, TAU); ctx.fill();
    ctx.textAlign = 'left'; ctx.fillStyle = afford ? '#f3ece2' : '#7a7068'; fitText(it.name, x + 24, y + 20, w - 54, 13, 'bold');
    infoBadge(x + w - 15, y + 14);
    ctx.font = '10px sans-serif'; ctx.fillStyle = '#a99d90'; ctx.textAlign = 'left';
    wrapLines(it.desc, w - 14, 2).forEach((ln, j) => ctx.fillText(ln, x + 7, y + 34 + j * 11));
    ctx.font = 'bold 12px sans-serif'; ctx.fillStyle = afford ? '#7dffa0' : '#6b6258'; ctx.fillText('$' + it.price, x + 7, y + 60);
    ctx.textAlign = 'right'; ctx.fillStyle = '#d8cfc4'; ctx.fillText('have ' + owned, x + w - 7, y + 60);
    if (inCart) { ctx.fillStyle = '#ffb34d'; ctx.beginPath(); ctx.arc(x + 12, y + 15, 10, 0, TAU); ctx.fill(); ctx.fillStyle = '#1b1720'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('+' + inCart, x + 12, y + 19); }
    uiButtons.push({ x: x + w - 34, y, w: 34, h: 32, act: () => { shopSel = k; infoFor = it.type === 'w' ? { wi: it.wi } : { id: it.id }; } });   // the ? opens the details
    uiButtons.push({ x, y, w, h, act: () => { shopSel = k; doBuy(it.id); } });
  });
  // the cart
  const cx = 766, cw = W - cx - 8, ids = Object.keys(items);
  ctx.fillStyle = '#1e1a24'; rr(cx, 84, cw, 450, 10); ctx.fill(); ctx.strokeStyle = '#ffb34d'; ctx.lineWidth = 2; rr(cx, 84, cw, 450, 10); ctx.stroke();
  ctx.textAlign = 'left'; ctx.font = 'bold 16px sans-serif'; ctx.fillStyle = '#ffb34d'; ctx.fillText('Your cart', cx + 12, 106);
  if (!ids.length) { ctx.font = '12px sans-serif'; ctx.fillStyle = '#a99d90'; wrapLines('Empty. Tap items on the left to add them.', cw - 24, 3).forEach((ln, j) => ctx.fillText(ln, cx + 12, 132 + j * 16)); }
  const rowsFit = 6;
  ids.slice(0, rowsFit).forEach((id, j) => {
    const it = SHOP.find(x => x.id === id), y = 116 + j * 46, q = items[id];
    ctx.textAlign = 'left'; ctx.fillStyle = '#f3ece2'; fitText(it.name, cx + 10, y + 14, cw - 70, 13, 'bold');
    ctx.textAlign = 'right'; ctx.font = 'bold 12px sans-serif'; ctx.fillStyle = '#7dffa0'; ctx.fillText('$' + it.price * q, cx + cw - 10, y + 14);
    button(cx + 8, y + 20, 30, 24, '-', () => cartLess(id), '');
    ctx.textAlign = 'center'; ctx.font = 'bold 14px sans-serif'; ctx.fillStyle = '#f3ece2'; ctx.fillText(String(q), cx + 52, y + 37);
    button(cx + 66, y + 20, 30, 24, '+', () => doBuy(id), '');
    button(cx + cw - 70, y + 20, 62, 24, 'Remove', () => cartRemove(id), '');
  });
  if (ids.length > rowsFit) { ctx.textAlign = 'left'; ctx.font = '12px sans-serif'; ctx.fillStyle = '#a99d90'; ctx.fillText('and ' + (ids.length - rowsFit) + ' more', cx + 12, 116 + rowsFit * 46 + 8); }
  ctx.textAlign = 'left'; ctx.font = 'bold 14px sans-serif'; ctx.fillStyle = '#f3ece2';
  ctx.fillText('Total', cx + 12, 418); ctx.fillText('Cash', cx + 12, 438); ctx.fillText('Left after', cx + 12, 458);
  ctx.textAlign = 'right'; ctx.fillStyle = '#ffb34d'; ctx.fillText('$' + total, cx + cw - 12, 418);
  ctx.fillStyle = '#d8cfc4'; ctx.fillText('$' + st.cash, cx + cw - 12, 438);
  ctx.fillStyle = left >= 0 ? '#7dffa0' : '#e8553f'; ctx.fillText('$' + left, cx + cw - 12, 458);
  button(cx + 8, 470, cw - 16, 54, ids.length ? 'Checkout (Enter)' : 'Done, buy nothing', doDone, 'primary');
  if (cartMsg && performance.now() - cartMsgT < 1800) { ctx.textAlign = 'center'; ctx.font = 'bold 13px sans-serif'; ctx.fillStyle = '#e8553f'; ctx.fillText(cartMsg, 388, 450); }
  ctx.font = '12px sans-serif'; ctx.fillStyle = '#a99d90'; ctx.textAlign = 'center';
  ctx.fillText('Light Shells are always unlimited. Armor switches on at the start of the next round;', 388, 470);
  ctx.fillText('parachutes open by themselves. Anything you buy carries into later rounds.', 388, 486);
  const partners = tradePartners(s);
  if (partners.length) button(16, 498, 220, 38, S.trade ? 'Trade waiting...' : 'Trade with a player', S.trade ? null : openTrade, S.trade ? 'off' : '');
  if (S.tradeNote && S.tradeNote.t) { ctx.textAlign = 'left'; ctx.font = 'bold 13px sans-serif'; ctx.fillStyle = '#ffb34d'; fitText(S.tradeNote.t, partners.length ? 250 : 16, 522, partners.length ? 505 : 740, 13, 'bold'); }
  drawTrade();
}

// ---- weapon details
let infoFor = null;   // { wi } for a weapon or { id } for a shop item
function infoBadge(x, y, r) {
  r = r || 9;
  ctx.fillStyle = '#3d5a66'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  ctx.fillStyle = '#e9fbff'; ctx.font = 'bold ' + Math.round(r * 1.45) + 'px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('?', x, y + r * 0.55);
}
function drawInfo() {
  if (!infoFor) return;
  uiButtons = [];
  const w = infoFor.wi !== undefined ? WEAPONS[infoFor.wi] : null, it = w ? SHOP.find(x => x.wi === infoFor.wi) : SHOP.find(x => x.id === infoFor.id);
  const id = w ? w.id : infoFor.id, name = w ? w.name : it.name, color = w ? w.color : '#8fe9ff', inf = INFO[id] || ['', ''];
  ctx.fillStyle = 'rgba(0,0,0,.7)'; ctx.fillRect(-LAY.ox, 0, LAY.cw, LAY.ch);
  const px = W / 2 - 290, py = 120, pw = 580, ph = 330;
  ctx.fillStyle = '#1e1a24'; rr(px, py, pw, ph, 14); ctx.fill(); ctx.strokeStyle = color; ctx.lineWidth = 3; rr(px, py, pw, ph, 14); ctx.stroke();
  ctx.fillStyle = color; ctx.beginPath(); ctx.arc(px + 36, py + 42, 12, 0, TAU); ctx.fill();
  ctx.textAlign = 'left'; ctx.font = '900 30px Impact, "Arial Black", sans-serif'; ctx.fillStyle = color; ctx.fillText(name, px + 60, py + 53);
  ctx.font = '17px sans-serif'; ctx.fillStyle = '#f3ece2';
  wrapLines(inf[0], pw - 60, 4).forEach((ln, j) => ctx.fillText(ln, px + 30, py + 100 + j * 25));
  ctx.font = 'bold 16px sans-serif'; ctx.fillStyle = '#ffd34d'; ctx.fillText(inf[1], px + 30, py + 212);
  const me = S.mode === 'shop' ? myShopSlot() : (myTurnTank() || {}).i, st = me >= 0 && S.stock[me];
  const price = it ? '$' + it.price : 'free', have = !st ? '' : w ? (st.ammo[infoFor.wi] < 0 ? 'unlimited' : st.ammo[infoFor.wi] + '') : (infoFor.id === 'shield' ? st.shields : infoFor.id === 'deflect' ? (st.deflects || 0) : st.chutes) + '';
  ctx.fillStyle = '#7dffa0'; ctx.fillText('Price: ' + price + (have ? '      You have: ' + have : ''), px + 30, py + 242);
  button(W / 2 - 90, py + ph - 66, 180, 48, 'Close', () => { infoFor = null; }, 'primary');
  uiButtons.push({ x: -LAY.ox, y: 0, w: LAY.cw, h: LAY.ch, act: () => { infoFor = null; } });
}
// power meter: the grey part is out of reach because the tank is hurt
function powerMeter(x, y, w, h, pow, cap) {
  ctx.fillStyle = '#2a2520'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#ffb34d'; ctx.fillRect(x, y, w * clamp(pow, 0, 100) / 100, h);
  if (cap < 100) {
    const cx = x + w * cap / 100;
    ctx.fillStyle = '#4a4440'; ctx.fillRect(cx, y, x + w - cx, h);
    ctx.strokeStyle = '#6b6258'; ctx.lineWidth = 1; for (let k = cx + 4; k < x + w; k += 6) { ctx.beginPath(); ctx.moveTo(k, y + h); ctx.lineTo(k + 4, y); ctx.stroke(); }
    ctx.fillStyle = '#e8553f'; ctx.fillRect(cx - 1, y - 2, 2, h + 4);
  }
}
function powCap() { const cur = S.tanks[S.turn]; return cur ? maxPow(cur) : 100; }
// ---- keep the screen from going to sleep while the game is open (where the browser allows it)
let wakeLock = null, wakeAsk = false;
function keepAwake() {
  try {
    if (wakeLock || wakeAsk || !navigator.wakeLock || document.visibilityState !== 'visible') return;
    wakeAsk = true;
    navigator.wakeLock.request('screen').then(l => { wakeLock = l; wakeAsk = false; l.addEventListener('release', () => { wakeLock = null; }); }, () => { wakeAsk = false; });
  } catch (e) { wakeAsk = false; }
}
if (document.addEventListener) {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') keepAwake(); });
  for (const ev of ['pointerdown', 'keydown']) document.addEventListener(ev, keepAwake, { passive: true });
}
keepAwake();
// ---- full screen (phones need a tap to allow it)
// Android browsers only allow full screen while a finger is lifting off the screen, not when it first touches,
// and the game's buttons react to the first touch. So a button only asks for it, and the request is made
// on the "finger up" that follows.
function fsSupported() { const d = document.documentElement; return !!(document.fullscreenEnabled && d && (d.requestFullscreen || d.webkitRequestFullscreen)); }
function canFullscreen() { return !!(isTouch && fsSupported() && !document.fullscreenElement); }
function standalone() { try { return matchMedia('(display-mode: fullscreen)').matches || matchMedia('(display-mode: standalone)').matches; } catch (e) { return false; } }
let wantFull = false, fsAsk = false, fsAt = 0, fsNote = '', fsNoteT = 0;   // wantFull: the player chose full screen; if the phone drops it, the next tap brings it back
const IOS = /iPhone|iPad|iPod/.test((navigator && navigator.userAgent) || '');
function fsHelp(said) {
  fsNote = IOS ? 'iPhones only play full screen from the home screen: tap Share, then Add to Home Screen.'
    : (said ? 'This browser said no to full screen. ' : "This browser can't go full screen. ") + 'Open the game in Chrome, or add it to your home screen from the browser menu.';
  fsNoteT = performance.now();
}
function fsRequest() {
  const d = document.documentElement, req = d && (d.requestFullscreen || d.webkitRequestFullscreen);
  if (!req || document.fullscreenElement || performance.now() - fsAt < 600) return;
  fsAt = performance.now();
  try {
    const pr = req.call(d, { navigationUI: 'hide' });
    if (pr && pr.then) pr.then(() => { fsNote = ''; try { screen.orientation.lock('landscape').catch(() => {}); } catch (e) { /* not supported */ } }, () => fsHelp(true));
  } catch (e) { fsHelp(true); }
}
function enterFullscreen() {   // the Full screen button
  wantFull = true;
  if (!fsSupported()) { fsHelp(false); return; }
  fsAsk = true;
}
function goFullscreen() { if (canFullscreen()) { wantFull = true; fsAsk = true; } }   // starting or joining a game on a phone
if (document.addEventListener) for (const ev of ['pointerup', 'touchend', 'click']) document.addEventListener(ev, () => {
  if (fsAsk) { fsAsk = false; fsRequest(); }
  else if (wantFull && isTouch && S.mode !== 'menu' && canFullscreen()) fsRequest();   // dropped out of full screen: the next tap brings it back
}, { passive: true });
// ---- your name, typed once on the start screen before hosting or joining
const NAME_KEY = 'craterclash.name';
function cleanName(v) { return String(v || '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 12); }
let myName = ''; try { myName = cleanName(localStorage.getItem(NAME_KEY)); } catch (e) { /* storage unavailable */ }
let nameSpot = null;
const nameBox = document.createElement('input');
if (nameBox && nameBox.style && nameBox.addEventListener) {
  nameBox.type = 'text'; nameBox.maxLength = 12; nameBox.placeholder = 'Type your name'; nameBox.value = myName;
  nameBox.autocomplete = 'off'; nameBox.spellcheck = false; if (nameBox.setAttribute) { nameBox.setAttribute('enterkeyhint', 'done'); nameBox.setAttribute('aria-label', 'Your name'); }
  Object.assign(nameBox.style, { position: 'fixed', display: 'none', boxSizing: 'border-box', textAlign: 'center', border: '2px solid #8fe9ff', borderRadius: '8px', background: '#1b1720', color: '#f3ece2', fontWeight: 'bold', fontFamily: 'sans-serif', outline: 'none', padding: '0', margin: '0', zIndex: '5' });
  nameBox.addEventListener('input', () => { myName = cleanName(nameBox.value); try { localStorage.setItem(NAME_KEY, myName); } catch (e) { /* ignore */ } if (NET.status === 'Type your name first.') NET.status = ''; });
  nameBox.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') nameBox.blur(); });
  if (document.body) document.body.appendChild(nameBox);
}
function placeNameBox() {
  if (!nameBox || !nameBox.style) return;
  if (!nameSpot) { if (nameBox.style.display !== 'none') { nameBox.style.display = 'none'; try { nameBox.blur(); } catch (e) { /* ignore */ } } return; }
  const r = cv.getBoundingClientRect(), k = r.width / LAY.cw, [x, y, w, h] = nameSpot;
  Object.assign(nameBox.style, { display: 'block', left: (r.left + (x + LAY.ox) * k) + 'px', top: (r.top + y * k) + 'px', width: (w * k) + 'px', height: (h * k) + 'px', fontSize: Math.max(12, 18 * k) + 'px' });
}
function needName() {
  const n = cleanName(nameBox && nameBox.value !== undefined ? nameBox.value : myName);
  if (!n) { NET.status = 'Type your name first.'; try { nameBox.focus(); } catch (e) { /* ignore */ } sfx.click(); return false; }
  myName = n; try { localStorage.setItem(NAME_KEY, n); nameBox.blur(); } catch (e) { /* ignore */ }
  return true;
}
// ---- About / How to play panel (plain HTML in index.html, shown over the start screen)
const aboutEl = (() => { const el = document.getElementById ? document.getElementById('about') : null; return el && el !== cv && el.classList ? el : null; })();
function aboutOpen() { return !!(aboutEl && aboutEl.classList && aboutEl.classList.contains('open')); }
function openAbout() {
  if (!aboutEl || !aboutEl.classList) return;
  const list = document.getElementById('about-weapons');
  if (list && list.tagName && !list.childElementCount) for (const w of WEAPONS) { const li = document.createElement('li'), b = document.createElement('b'); b.textContent = w.name + ': '; li.appendChild(b); li.appendChild(document.createTextNode(w.desc + '.')); list.appendChild(li); }
  aboutEl.classList.add('open'); held = null; dragging = false; keys.clear();
  const box = aboutEl.querySelector('.box'); if (box) box.scrollTop = 0;
  const c = aboutEl.querySelector('.close'); try { if (c) c.focus(); } catch (e) { /* ignore */ }
  sfx.click();
}
function closeAbout() { if (aboutEl && aboutEl.classList) aboutEl.classList.remove('open'); try { cv.focus(); } catch (e) { /* ignore */ } }
// Suggestion box: the text goes to the online rooms Worker, which files it as a GitHub issue (the token stays there)
const fbText = aboutEl ? document.getElementById('fb-text') : null, fbSend = aboutEl ? document.getElementById('fb-send') : null, fbStatus = aboutEl ? document.getElementById('fb-status') : null;
if (fbSend && fbText && fbStatus) {
  fbText.addEventListener('keydown', e => e.stopPropagation());
  fbSend.addEventListener('click', async () => {
    const text = fbText.value.trim();
    if (text.length < 3) { fbStatus.textContent = 'Type a few words first.'; return; }
    fbSend.disabled = true; fbStatus.textContent = 'Sending...';
    try {
      const r = await fetch(ROOMS_URL.replace(/\/+$/, '') + '/feedback', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ text, name: myName }) });
      if (r.ok) { fbText.value = ''; fbStatus.textContent = 'Thanks! Your note was sent.'; }
      else fbStatus.textContent = r.status === 503 ? "The suggestion box isn't switched on yet." : r.status === 429 ? 'That is a lot of notes for one hour. Try again later.' : "Couldn't send it just now. Try again later.";
    } catch (e) { fbStatus.textContent = "Couldn't send it. Check the connection."; }
    fbSend.disabled = false;
  });
}
if (aboutEl && aboutEl.addEventListener) {
  aboutEl.addEventListener('click', e => { if (e.target === aboutEl || (e.target.classList && e.target.classList.contains('close'))) closeAbout(); });
  for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'touchmove', 'wheel']) aboutEl.addEventListener(ev, e => e.stopPropagation(), { passive: true });
}
function frameT() { ctx.setTransform(view, 0, 0, view, LAY.ox * view, 0); }
function drawPad() {
  if (!LAY.side || S.mode !== 'play') return;
  const mine = myTurnTank(), cur = S.tanks[S.turn], src = mine ? aim : cur || aim;
  const w = WEAPONS[src.wi | 0] || WEAPONS[0], st = cur ? myStock(cur.i) : null, n = st ? st.ammo[src.wi | 0] : -1;
  const sty = mine ? '' : 'off', who = cur && S.slots[cur.i];
  ctx.fillStyle = '#14110e';
  if (LAY.side === 'lr') {
    const pw = LAY.ox, bw = pw - 20, lx = -pw + 10, rx = W + 10, bh = Math.min(120, Math.floor((LAY.ch - 116) / 4)), bot = LAY.ch - 10;
    ctx.fillRect(-pw, 0, pw, H); ctx.fillRect(W, 0, pw, H);
    ctx.textAlign = 'center'; ctx.font = 'bold 18px sans-serif'; ctx.fillStyle = '#f3ece2';
    const cap = powCap();   // the strip that showed "(max N)" isn't drawn in the battle view, so the cap shows here
    fitText('Angle ' + Math.round(src.ang) + '\u00b0', lx + bw / 2, 30, bw - 4, 18, 'bold'); fitText('Power ' + Math.round(src.pow) + (cap < 100 ? ' / ' + cap : ''), lx + bw / 2, 52, bw - 4, 18, 'bold');
    powerMeter(lx + 6, 60, bw - 12, 9, src.pow, powCap());
    const steer = !mine && myRocket();
    button(lx, 76, bw, bh, steer ? 'Steer left' : 'Aim left', null, steer ? '' : sty, mine || steer ? 'angL' : null);
    button(lx, 76 + (bh + 10), bw, bh, steer ? 'Steer right' : 'Aim right', null, steer ? '' : sty, mine || steer ? 'angR' : null);
    button(lx, 76 + 2 * (bh + 10), bw, bh, 'Power +', null, sty, mine ? 'powUp' : null);
    button(lx, 76 + 3 * (bh + 10), bw, bh, 'Power -', null, sty, mine ? 'powDn' : null);
    ctx.textAlign = 'center';
    if (bw >= 150) {
      ctx.fillStyle = w.color; fitText(w.name, rx + 42 + (bw - 46) / 2, 34, bw - 52, 17, 'bold');
      ctx.fillStyle = '#a99d90'; fitText(n < 0 ? 'unlimited' : n + ' left', rx + 42 + (bw - 46) / 2, 58, bw - 52, 14, '');
      infoBadge(rx + 22, 40, 15);
    } else {   // narrow panel: the weapon name gets the whole width, on two lines if it needs them
      const lines = twoLines(w.name, bw - 6, 17, 13);
      ctx.fillStyle = w.color; ctx.font = 'bold ' + lines.fs + 'px sans-serif';
      lines.t.forEach((ln, k) => ctx.fillText(ln, rx + bw / 2, (lines.t.length > 1 ? 24 : 34) + k * (lines.fs + 2)));
      ctx.fillStyle = '#a99d90'; fitText((n < 0 ? 'unlimited' : n + ' left') + '  \u24d8', rx + bw / 2, 64, bw - 6, 13, '');
    } uiButtons.push({ x: rx, y: 6, w: bw, h: 64, act: () => { infoFor = { wi: src.wi | 0 }; } });
    button(rx, 76, bw, 100, 'Prev weapon', mine ? () => cycleWeapon(-1) : null, sty);
    button(rx, 186, bw, 100, 'Next weapon', mine ? () => cycleWeapon(1) : null, sty);
    if (mine && S.slots[cur.i].kind === 'human') { helpButton(rx, 296, bw, 60); fireButton(rx, 366, bw, bot - 366); }
    else if (mine) fireButton(rx, 300, bw, bot - 300);
    else button(rx, 300, bw, bot - 300, 'Wait', null, 'off');
    if (!mine && who) { ctx.font = '15px sans-serif'; ctx.fillStyle = '#a99d90'; ctx.textAlign = 'center'; ctx.fillText(who.name + "'s turn", rx + bw / 2, 490); }
  } else {
    const ph = LAY.ch - H, top = H;
    ctx.fillRect(0, top, W, ph);
    ctx.textAlign = 'center'; ctx.font = 'bold 34px sans-serif'; ctx.fillStyle = '#f3ece2';
    ctx.fillText('Angle ' + Math.round(src.ang) + '\u00b0   Power ' + Math.round(src.pow), W / 2, top + 48);
    powerMeter(W / 2 - 200, top + 60, 400, 10, src.pow, powCap());
    ctx.font = 'bold 30px sans-serif'; ctx.fillStyle = w.color; ctx.fillText(w.name + (n < 0 ? '' : '  (' + n + ' left)'), W / 2, top + 100);
    uiButtons.push({ x: 0, y: top + 72, w: W, h: 40, act: () => { infoFor = { wi: src.wi | 0 }; } });
    const bh = Math.max(90, Math.min(190, (ph - 190) / 3)), gap = 14, bw = (W - 3 * gap) / 2, qw = (W - 4 * gap) / 4;
    let y = top + 116;
    const steer = !mine && myRocket();
    button(gap, y, bw, bh, steer ? 'Steer left' : 'Aim left', null, steer ? '' : sty, mine || steer ? 'angL' : null); button(gap * 2 + bw, y, bw, bh, steer ? 'Steer right' : 'Aim right', null, steer ? '' : sty, mine || steer ? 'angR' : null); y += bh + gap;
    button(gap, y, bw, bh, 'Power -', null, sty, mine ? 'powDn' : null); button(gap * 2 + bw, y, bw, bh, 'Power +', null, sty, mine ? 'powUp' : null); y += bh + gap;
    button(gap, y, qw, bh, 'Prev', mine ? () => cycleWeapon(-1) : null, sty); button(gap * 2 + qw, y, qw, bh, 'Next', mine ? () => cycleWeapon(1) : null, sty);
    if (mine) fireButton(gap * 3 + qw * 2, y, qw * 2, bh); else button(gap * 3 + qw * 2, y, qw * 2, bh, who ? who.name + "'s turn" : 'Wait', null, 'off');
    if (mine) { ctx.save(); frameT(); helpButton(W - 220, FLOOR - 52, 212, 44); ctx.restore(); }
    y += bh + gap;
    if (isTouch && y + 40 < LAY.ch) { ctx.font = '24px sans-serif'; ctx.fillStyle = '#8a7f74'; ctx.textAlign = 'center'; ctx.fillText('Turn your phone sideways for a bigger view.', W / 2, Math.min(LAY.ch - 24, y + 44)); }
  }
}
// ---- emoji reactions: a player taps the smiley, picks one, and it floats up by their tank for everyone to see
const REACTS = ['\u{1F44D}', '\u{1F602}', '\u{1F62E}', '\u{1F62C}', '\u{1F525}', '\u{1F44F}'];   // thumbs up, laughing, wow, yikes, fire, clapping
const reactLast = {};   // host: when each seat last reacted (a light limit so nobody floods the screen)
let reactOpen = false, reactFrom = -1;
function react(slot, e) {   // host
  const s = S.slots[slot]; if (!s || s.kind !== 'human' || !(e >= 0 && e < REACTS.length)) return;
  if (S.mode !== 'play' && S.mode !== 'roundEnd' && S.mode !== 'matchEnd') return;
  const now = performance.now(); if (now - (reactLast[slot] || 0) < 1200) return;
  if ((S.reacts || []).filter(r => r.i === slot).length >= 2) return;
  reactLast[slot] = now; S.reacts = S.reacts || []; S.reacts.push({ id: S.nextId++, i: slot, e, life: 2.6 });
}
function reactHumans() { return S.slots.map((s, i) => s.kind === 'human' && (NET.role !== 'local' || s.owner === 'local') ? i : -1).filter(i => i >= 0 && S.tanks.some(t => t.i === i)); }
function reactor() {   // who is reacting: online, you; on one device, whoever is picked (the player whose turn it is to start with)
  if (NET.role === 'client') return NET.mySlot;
  if (NET.role === 'host') return S.slots.findIndex(s => s.kind === 'human' && s.owner === 'local');
  const hs = reactHumans(); if (hs.includes(reactFrom)) return reactFrom;
  const cur = S.tanks[S.turn]; return cur && hs.includes(cur.i) ? cur.i : hs.length ? hs[0] : -1;
}
function sendReact(e) {
  const me = reactor(); if (me < 0) return;
  if (NET.role === 'client') send({ t: 'react', e }); else react(me, e);
  reactOpen = false; sfx.click();
}
function drawReactions() {
  if (S.mode !== 'play' && S.mode !== 'roundEnd' && S.mode !== 'matchEnd') return;
  ctx.save(); ctx.textAlign = 'center';
  for (const r of S.reacts || []) {
    const t = S.tanks.find(x => x.i === r.i); if (!t) continue;
    const age = 2.6 - r.life, pop = Math.min(1, age / 0.18), a = Math.min(1, r.life / 0.5);
    ctx.globalAlpha = a; ctx.font = Math.round(30 * (0.6 + 0.4 * pop)) + 'px sans-serif';
    ctx.fillText(REACTS[r.e] || '', clamp(t.x, 20, W - 20), Math.max(TOP + 34, t.y - 58 - age * 16));
  }
  ctx.restore();
}
function reactUI() {
  if ((S.mode !== 'play' && S.mode !== 'roundEnd' && S.mode !== 'matchEnd') || paused || infoFor || reactor() < 0) { reactOpen = false; return; }
  const bx = W - 48, by = TOP + 50;
  button(bx, by, 40, 40, '', () => { reactOpen = !reactOpen; sfx.click(); }, reactOpen ? 'primary' : '');
  drawIcon('smile', bx + 20, by + 20, 22, '#fff');
  if (!reactOpen) return;
  const hs = NET.role === 'local' ? reactHumans() : [], rows = hs.length > 1 ? 2 : 1, pw = REACTS.length * 46 + 10, px = bx - pw - 6, ph = rows * 46 + 6;
  ctx.fillStyle = 'rgba(10,8,14,.9)'; rr(px, by - 3, pw, ph, 10); ctx.fill(); ctx.strokeStyle = '#6b6258'; ctx.lineWidth = 1.5; rr(px, by - 3, pw, ph, 10); ctx.stroke();
  REACTS.forEach((em, k) => {
    const x = px + 6 + k * 46; ctx.fillStyle = '#3a322b'; rr(x, by, 42, 40, 8); ctx.fill();
    ctx.font = '26px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.fillText(em, x + 21, by + 30);
    uiButtons.push({ x, y: by, w: 42, h: 40, act: () => sendReact(k) });
  });
  if (rows > 1) {   // one device: pick who is reacting
    const me = reactor(); ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = '#a99d90'; ctx.fillText('From:', px + 8, by + 72);
    hs.forEach((i, k) => {
      const x = px + 52 + k * 30; ctx.fillStyle = PL[i].color; ctx.beginPath(); ctx.arc(x + 11, by + 67, 10, 0, TAU); ctx.fill();
      if (i === me) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(x + 11, by + 67, 13, 0, TAU); ctx.stroke(); }
      uiButtons.push({ x, y: by + 54, w: 24, h: 26, act: () => { reactFrom = i; sfx.click(); } });
    });
  }
}
function drawExtras() {
  const me = NET.role === 'client' && S.slots[NET.mySlot];
  if (me && me.idle && (S.mode === 'play' || S.mode === 'shop') && !paused) {   // this player was skipped twice: one big button brings their turns back
    ctx.fillStyle = 'rgba(0,0,0,.6)'; rr(W / 2 - 200, 200, 400, 150, 14); ctx.fill();
    ctx.textAlign = 'center'; ctx.font = 'bold 16px sans-serif'; ctx.fillStyle = '#f3ece2'; ctx.fillText('Your turns were skipped, so a bot is playing for you.', W / 2, 232);
    button(W / 2 - 130, 252, 260, 72, "I'm back", () => send({ t: 'back' }), 'primary');
  }
  // full screen helps on phones; iPhones don't allow it for web pages, so the button only shows where it works
  if (S.mode === 'menu' && !showSettings && document.fullscreenElement) button(W - 150, 8, 142, 32, 'Exit full screen', exitFullscreen, '');
  else if (isTouch && S.mode === 'menu' && !showSettings && !document.fullscreenElement && !standalone()) button(W - 130, 8, 122, 32, 'Full screen', enterFullscreen, '');   // shown even where the browser can't, so the tap explains what to do
  else if (isTouch && S.mode !== 'menu' && S.mode !== 'play' && !paused && fsSupported() && !document.fullscreenElement) {   // kicked out between rounds (in play the top bar has its own button)
    button(W / 2 - 61, 8, 122, 32, 'Full screen', enterFullscreen, 'primary');
  }
  if (fsNote && performance.now() - fsNoteT < 7000) {   // why full screen didn't happen, and what works instead
    ctx.font = 'bold 15px sans-serif'; const tw = Math.min(W - 40, ctx.measureText(fsNote).width);
    ctx.fillStyle = 'rgba(0,0,0,.85)'; rr(W / 2 - tw / 2 - 16, 48, tw + 32, 40, 8); ctx.fill(); ctx.strokeStyle = '#8fe9ff'; ctx.lineWidth = 1.5; rr(W / 2 - tw / 2 - 16, 48, tw + 32, 40, 8); ctx.stroke();
    ctx.fillStyle = '#f3ece2'; ctx.textAlign = 'center'; fitText(fsNote, W / 2, 74, W - 40, 15, 'bold');
  }
  if (LAY.side === 'bottom' && S.mode !== 'play' && isTouch) {
    const mid = H + Math.min(180, (LAY.ch - H) / 2);
    ctx.textAlign = 'center'; ctx.font = 'bold 32px sans-serif'; ctx.fillStyle = '#ffd34d'; ctx.fillText('Turn your phone sideways', W / 2, mid);
    ctx.font = '22px sans-serif'; ctx.fillStyle = '#a99d90'; ctx.fillText('The game is easier to see and play that way.', W / 2, mid + 40);
  }
}
function draw(dt) {
  // before drawing: redo the layout when a round starts or ends, and when the screen changed size without the browser saying so
  // (some phones do that when they turn); both checks are a comparison, so nothing happens when nothing changed
  const bv = S.mode === 'play' || S.mode === 'roundEnd' || S.mode === 'matchEnd';
  if (bv !== battleView) { battleView = bv; resize(); }
  else if (viewSize() !== sizeSeen) resize();
  nameSpot = null;
  drawScreen(dt);
  frameT(); drawCallout(); clipButton();
  drawInfo();
  placeNameBox();
}
function drawCallout() {
  const c = S.callout;
  if (!c || !(c.life > 0) || (S.mode !== 'play' && S.mode !== 'roundEnd' && S.mode !== 'matchEnd') || paused) return;
  const a = clamp(c.life / 0.4, 0, 1), y = S.mode === 'play' ? TOP + 110 : 76, k = 1 + 0.15 * clamp((c.life - 2.1) / 0.3, 0, 1);
  ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center';
  let fs = Math.round(30 * k); ctx.font = '900 ' + fs + 'px Impact, "Arial Black", sans-serif';
  while (fs > 16 && ctx.measureText(c.t).width > W - 60) { fs -= 2; ctx.font = '900 ' + fs + 'px Impact, "Arial Black", sans-serif'; }
  const tw = ctx.measureText(c.t).width;
  ctx.fillStyle = 'rgba(0,0,0,.55)'; rr(W / 2 - tw / 2 - 18, y - fs - 4, tw + 36, fs + 20, 10); ctx.fill();
  ctx.lineWidth = 5; ctx.strokeStyle = '#000'; ctx.strokeText(c.t, W / 2, y); ctx.fillStyle = c.c || '#ffe14d'; ctx.fillText(c.t, W / 2, y);
  ctx.restore();
}
function drawScreen(dt) {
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
  if (S.mode === 'play' && S.oorLeft > 0) {   // the last turns before an out-of-range draw
    ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(0,0,0,.7)'; rr(W / 2 - 230, FLOOR - 34, 460, 26, 6); ctx.fill();
    ctx.fillStyle = '#8fe9ff'; ctx.fillText('Out of range: ' + S.oorLeft + (S.oorLeft === 1 ? ' last turn' : ' last turns') + ', then the round is a draw', W / 2, FLOOR - 16);
  }
  drawBar();
  drawPad();
  drawExtras();
  if (paused) {
    uiButtons = [];   // only the menu's own buttons work while it is open
    ctx.fillStyle = 'rgba(0,0,0,.72)'; ctx.fillRect(-LAY.ox, 0, LAY.cw, LAY.ch);
    bigText(NET.role === 'local' ? 'PAUSED' : 'MENU', 150, 56, '#ffd34d');
    if (NET.role !== 'local') { ctx.font = '14px sans-serif'; ctx.fillStyle = '#a99d90'; ctx.textAlign = 'center'; ctx.fillText('The online game keeps going while this is open.', W / 2, 186); }
    button(W / 2 - 150, 210, 300, 64, 'Resume', () => { paused = false; }, 'primary');
    const others = NET.role === 'host' && NET.conns.some(c => c.open && c.slot >= 0);
    if (others) {
      button(W / 2 - 150, 284, 300, 56, 'Leave (game keeps going)', () => { paused = false; leaveOnline('You left. The game goes on; tap Rejoin to come back.'); }, '');
      button(W / 2 - 150, 350, 300, 56, 'End match for everyone', leaveMatch, '');
    } else button(W / 2 - 150, 290, 300, 64, NET.role === 'client' ? 'Leave the room' : NET.role === 'host' ? 'End match for everyone' : 'Quit to setup', leaveMatch, '');
    if (document.fullscreenElement) button(W / 2 - 150, others ? 416 : 370, 300, others ? 46 : 64, 'Exit full screen', exitFullscreen, '');
    ctx.font = '13px sans-serif'; ctx.fillStyle = '#8a7f74'; ctx.textAlign = 'center'; ctx.fillText('Keyboard: Esc resumes, Q leaves, M turns sound on or off.', W / 2, 482);
    button(W / 2 - 110, 498, 220, 44, sfx.muted ? 'Sound off' : 'Sound on', () => sfx.toggle(), '');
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
      bigText(w >= 0 ? S.slots[w].name.toUpperCase() + ' TAKES ROUND ' + (S.round + 1) : S.roundDraw ? 'ROUND ' + (S.round + 1) + ' IS A DRAW' : 'NOBODY SURVIVED ROUND ' + (S.round + 1), 130, 44, w >= 0 ? PL[w].color : S.roundDraw ? '#8fe9ff' : '#fff');
      if (S.roundDraw) { ctx.font = 'bold 15px sans-serif'; ctx.fillStyle = '#8fe9ff'; ctx.textAlign = 'center'; ctx.fillText('Out of range: nobody could reach anybody, so the $150 bonus was split.', W / 2, 160); }
      standings(180);
      ctx.font = '14px sans-serif'; ctx.fillStyle = '#a99d90'; ctx.textAlign = 'center';
      ctx.fillText(host ? (isTouch ? 'Tap to go to the shop' : 'Enter to go to the shop') : 'The shop opens in a moment.', W / 2, 440);
    }
  }
  if (!paused) { drawReactions(); reactUI(); }
}

// ------------------------------------------------------------------ loop
if (matchMedia && matchMedia('(pointer: coarse)').matches) isTouch = true;
// Slow motion: when a shell is about to land near a tank (or a nuke is coming down), time slows
// for a moment so everyone sees it coming. Capped per shot so turns don't drag.
function slowMotion(dt) {
  if (NET.role === 'client') return;
  let want = 1;
  if (S.mode === 'play' && S.phase === 'resolve' && S.slowBudget > 0) {
    for (const p of S.proj) {
      if (p.dead || p.delay > 0 || p.drilling || p.rolling || p.vy <= 0 || p.y < TOP) continue;
      const g = S.surf[clamp(p.x | 0, 0, W - 1)];
      const near = S.tanks.some(t => t.alive && Math.abs(t.x - p.x) < 60 && t.y - p.y > 0 && t.y - p.y < 150);
      if (near || (p.w.nuke && g - p.y < 200)) { want = 0.3; break; }
    }
  }
  if (want < 1) S.slowBudget -= dt;
  S.slow += (want - S.slow) * Math.min(1, dt * (want < 1 ? 10 : 4));
  if (S.slow > 0.97) S.slow = 1;
}
let last = performance.now(), acc = 0, slowSeen = false;
// ---- Clip last shot: each device records its own screen from FIRE until the dust settles, and keeps only the latest clip.
// Nothing is uploaded: the clip stays on the device until the player shares or saves it.
const clip = { rec: null, chunks: [], blob: null, type: '', endT: 0, startT: 0, wasShot: false, msg: '', msgT: 0 };
function clipType() {
  try {
    if (!window.MediaRecorder || !cv.captureStream) return '';
    for (const t of ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']) if (MediaRecorder.isTypeSupported(t)) return t;
  } catch (e) { /* not supported */ }
  return '';
}
function clipStart() {
  const type = clipType(); if (!type || clip.rec) return;
  try {
    const rec = new MediaRecorder(cv.captureStream(30), { mimeType: type, videoBitsPerSecond: 1500000 });
    clip.chunks = []; clip.type = type; clip.startT = performance.now();
    rec.ondataavailable = e => { if (e.data && e.data.size) clip.chunks.push(e.data); };
    rec.onstop = () => { if (clip.chunks.length) clip.blob = new Blob(clip.chunks, { type: clip.type.split(';')[0] }); clip.chunks = []; try { rec.stream.getTracks().forEach(t => t.stop()); } catch (e) { /* ignore */ } };
    rec.start(); clip.rec = rec; clip.blob = null;
  } catch (e) { clip.rec = null; }
}
function clipStop() { const r = clip.rec; clip.rec = null; try { if (r && r.state !== 'inactive') r.stop(); } catch (e) { /* ignore */ } }
function clipWatch() {
  const shot = S.mode === 'play' && S.phase === 'resolve';
  if (shot && !clip.wasShot) { clip.endT = 0; clipStart(); }
  if (!shot && clip.wasShot && clip.rec) clip.endT = performance.now() + 1200;   // keep a moment of the aftermath
  if (clip.rec && ((clip.endT && performance.now() > clip.endT) || performance.now() - clip.startT > 14000)) { clip.endT = 0; clipStop(); }
  clip.wasShot = shot;
}
async function shareClip() {
  const b = clip.blob; if (!b) return;
  const ext = b.type.indexOf('mp4') >= 0 ? 'mp4' : 'webm', name = 'crater-clash-shot.' + ext;
  try {
    const file = new File([b], name, { type: b.type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Crater Clash', text: 'Check out this shot in Crater Clash! https://nturaga.github.io/crater-clash/' }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  try {   // laptops: save the file instead
    const url = URL.createObjectURL(b), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    clip.msg = 'Saved ' + name + ' to your downloads'; clip.msgT = performance.now();
  } catch (e) { clip.msg = "Couldn't save the clip on this browser"; clip.msgT = performance.now(); }
}
function clipButton() {
  if (S.mode !== 'play' || S.phase !== 'aim' || !clip.blob || clip.rec || infoFor || paused) return;
  button(8, FLOOR - 40, 150, 32, 'Clip last shot', () => { shareClip(); }, '');
  if (clip.msg && performance.now() - clip.msgT < 2500) { ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = '#8fe9ff'; ctx.fillText(clip.msg, 166, FLOOR - 19); }
}
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  slowMotion(dt);
  acc += dt * (S.mode === 'play' ? S.slow : 1);
  if (S.slow < 0.6 && !slowSeen) { slowSeen = true; sfx.whistle(); } else if (S.slow > 0.9) slowSeen = false;
  while (acc >= STEP) { localInput(STEP); update(STEP); acc -= STEP; }
  broadcast(dt);
  watchHost(dt);
  fxScan(dt);
  draw(dt);
  clipWatch();
  requestAnimationFrame(frame);
}
{ const lr = lastRoom(); if (lr && (!NET.joinCode || NET.joinCode === lr.code)) { NET.joinCode = lr.code; NET.rejoinCode = lr.code; NET.rejoinSlot = lr.slot; } }   // offer Rejoin after an accidental exit
requestAnimationFrame(frame);

// small hook for automated tests
window.CC = { S, NET, get mode() { return S.mode; }, trail: id => trails.get(id), fsNote: () => fsNote, start: startMatch, goShop, shopDone, buy, fire,
  step: n => { for (let i = 0; i < n; i++) { localInput(STEP); update(STEP); } broadcast(1); watchHost(n * STEP); fxScan(STEP); draw(STEP); },
  hostRoom, joinRoom, leaveOnline, startOnline, callout: () => S.callout, simLand, damageArea, fireAt: t => fire(t), cart: () => cart.items, cartLess, cartRemove, setName: n => { myName = cleanName(n); if (nameBox) nameBox.value = myName; }, info: () => infoFor, maxPow, weapon: k => WEAPONS[k], slow: () => S.slow, setBots: n => { botCount = n; }, screen: v => { if (v) menuScreen = v; return menuScreen; }, doFire, doHelp, predictPath, BOT_SKILL, botPlan: (t, level) => { const o = S.botLevel; S.botLevel = level; try { return planBot(t); } finally { S.botLevel = o; } }, doBuy, doDone, aim, layout: () => ({ ...LAY }), buttons: () => uiButtons.slice(), firing: () => firing(), outOfRange: () => allOutOfRange(S.tanks.filter(t => t.alive)) };
})();
