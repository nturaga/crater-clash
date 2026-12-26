// Crater Clash online rooms (Cloudflare Worker + Durable Object)
// Copyright (c) 2026 Nitesh Turaga. All rights reserved.
//
// Every room code gets its own small Durable Object. The host's page runs the
// game; this only passes messages between the host and up to 9 players.
// It runs on the Workers Free plan: if a daily free limit is ever reached,
// rooms stop working until the next day. Nothing here can charge money.
//
// It also takes feedback from the game's Suggestion box (POST /feedback) and files it as a
// GitHub issue on the game's repo. That needs a Worker secret named GITHUB_TOKEN: a fine-grained
// GitHub token for this one repo with Issues set to Read and write. Without it, feedback is turned away.
//
// It also keeps a match counter (POST /count from the game, totals at GET /stats). The game sends only
// whether a match started or finished, one device or online, and how many people and bots played.
// No names or ids are kept; the totals live in one Durable Object named "stats".
//
// Messages (plain text, kept short to save traffic):
//   room -> anyone : "!ok" joined, "!taken" code in use, "!none" no such room,
//                    "!full" 10 already in, "!closed" host ended the room
//   room -> player : "!away" host's connection dropped (players stay), "!back" host returned
//   room -> host   : "=id,id" players in the room (right after "!ok"), "+id" player arrived,
//                    "-id" player left, "id:{json}" from player
//   host -> room   : "id:{json}" to one player, "*:{json}" to every player, "bye" end the room
// A host whose phone drops the connection (for example while sharing the link)
// can come back to the same code with the same key and carry on.
//   player -> room : "{json}" (passed to the host as "id:{json}")
//   "ping" gets "pong" without waking the room.

import { DurableObject } from 'cloudflare:workers';

const ALLOWED_ORIGINS = ['https://nturaga.github.io'];
const MAX_IN_ROOM = 10;           // host + 9 players
const MAX_MESSAGE = 96 * 1024;    // a full snapshot with terrain is about 10 KB
const PLAYER_PER_SEC = 40;        // aiming sends at most 20 a second
const HOST_PER_SEC = 120;

const REPO = 'nturaga/crater-clash';
const recent = new Map();   // IP -> times of recent feedback, to keep the issue list free of spam (best effort)
function cors(body, status) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': ALLOWED_ORIGINS[0], 'Vary': 'Origin' } });
}
async function feedback(request, env) {
  if (!ALLOWED_ORIGINS.includes(request.headers.get('Origin') || '')) return new Response('Not allowed', { status: 403 });
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': ALLOWED_ORIGINS[0], 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type' } });
  if (request.method !== 'POST') return cors({ error: 'post only' }, 405);
  if (!env.GITHUB_TOKEN) return cors({ error: 'not set up' }, 503);
  const ip = request.headers.get('CF-Connecting-IP') || 'x', now = Date.now();
  const times = (recent.get(ip) || []).filter(t => now - t < 3600000);
  if (times.length >= 5) return cors({ error: 'too many' }, 429);
  let d = null; try { d = JSON.parse((await request.text()).slice(0, 4000)); } catch (e) { return cors({ error: 'bad request' }, 400); }
  const clean = v => String(v || '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim();
  const text = clean(d && d.text).slice(0, 1500), name = clean(d && d.name).replace(/\s+/g, ' ').slice(0, 24);
  if (text.length < 3) return cors({ error: 'empty' }, 400);
  times.push(now); recent.set(ip, times);
  const title = 'Feedback: ' + text.replace(/\s+/g, ' ').slice(0, 60) + (text.length > 60 ? '...' : '');
  const body = text + '\n\n---\nSent from the Suggestion box in the game' + (name ? ' by ' + name : '') + '.';
  const r = await fetch('https://api.github.com/repos/' + REPO + '/issues', {
    method: 'POST',
    headers: { 'Authorization': 'Bearer ' + env.GITHUB_TOKEN, 'Accept': 'application/vnd.github+json', 'User-Agent': 'crater-clash-feedback', 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, body }),
  });
  return r.ok ? cors({ ok: true }, 200) : cors({ error: 'github ' + r.status }, 502);
}

const countRecent = new Map();   // IP -> times of recent counts (best effort, keeps the totals honest)
async function count(request, env) {
  if (!ALLOWED_ORIGINS.includes(request.headers.get('Origin') || '')) return new Response('Not allowed', { status: 403 });
  if (request.method !== 'POST') return cors({ error: 'post only' }, 405);
  const ip = request.headers.get('CF-Connecting-IP') || 'x', now = Date.now();
  const times = (countRecent.get(ip) || []).filter(t => now - t < 3600000);
  if (times.length >= 60) return cors({ error: 'too many' }, 429);
  times.push(now); countRecent.set(ip, times);
  if (countRecent.size > 5000) countRecent.clear();
  let d = null; try { d = JSON.parse((await request.text()).slice(0, 500)); } catch (e) { return cors({ error: 'bad request' }, 400); }
  if (!d || (d.kind !== 'start' && d.kind !== 'end')) return cors({ error: 'bad request' }, 400);
  const n = v => Math.max(0, Math.min(10, v | 0));
  const rec = { kind: d.kind, online: !!d.online, humans: n(d.humans), bots: n(d.bots), rounds: Math.max(1, Math.min(10, d.rounds | 0)) };
  const stats = env.ROOMS.get(env.ROOMS.idFromName('stats'));
  await stats.fetch('https://stats/add', { method: 'POST', body: JSON.stringify(rec) });
  return cors({ ok: true }, 200);
}
async function showStats(env) {
  const stats = env.ROOMS.get(env.ROOMS.idFromName('stats'));
  const t = await (await stats.fetch('https://stats/get')).json();
  const days = Object.keys(t.byDay || {}).sort().reverse().slice(0, 30);
  const row = (a, b) => '<tr><td>' + a + '</td><td>' + b + '</td></tr>';
  const html = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Crater Clash stats</title>' +
    '<style>body{font:16px sans-serif;background:#14101c;color:#eee;padding:20px;max-width:560px;margin:auto}td{padding:4px 14px 4px 0}h2{color:#ffd34d}</style>' +
    '<h1>Crater Clash stats</h1><p>Counted since ' + (t.since ? new Date(t.since).toUTCString().slice(5, 16) : 'now') + ' (UTC).</p>' +
    '<table>' + row('Matches started', t.started || 0) + row('Matches played to the end', t.finished || 0) +
    row('On one device', t.local || 0) + row('Online', t.online || 0) + row('Player seats (people)', t.humans || 0) + row('Bot seats', t.bots || 0) + '</table>' +
    '<h2>By day (UTC)</h2><table>' + row('<b>Day</b>', '<b>Started / finished</b>') + days.map(k => row(k, t.byDay[k].s + ' / ' + t.byDay[k].f)).join('') + '</table>';
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/feedback') return feedback(request, env);
    if (url.pathname === '/count') return count(request, env);
    if (url.pathname === '/stats' || url.pathname === '/stats.json') {
      if (url.pathname === '/stats') return showStats(env);
      const stats = env.ROOMS.get(env.ROOMS.idFromName('stats'));
      return new Response((await stats.fetch('https://stats/get')).body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    }
    const m = url.pathname.match(/^\/room\/([A-Z0-9]{4,8})$/);
    if (!m) return new Response('Crater Clash rooms are running. (hosts can be replaced)', { status: 200, headers: { 'Content-Type': 'text/plain' } });
    const origin = request.headers.get('Origin') || '';
    if (!ALLOWED_ORIGINS.includes(origin)) return new Response('Not allowed', { status: 403 });
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a game connection', { status: 426 });
    const room = env.ROOMS.get(env.ROOMS.idFromName(m[1]));
    return room.fetch(request);
  },
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.counts = new Map();   // messages per socket per second (resets if the room sleeps, which is fine)
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  live(except) { return this.ctx.getWebSockets().filter(ws => ws !== except && ws.readyState === 1 && !this.ctx.getTags(ws).includes('gone') && !this.retired(ws)); }
  players(except) { return this.live(except).filter(ws => !this.ctx.getTags(ws).includes('host')); }
  host(except) { return this.ctx.getWebSockets('host').find(ws => ws !== except && ws.readyState === 1 && !this.retired(ws)) || null; }
  // A host whose phone locked or whose app was switched away can keep its socket open without sending anything.
  // The players notice the silence, and one of them, who has the room key, takes over with a new key (next).
  // The old socket is retired: it is told it was replaced, nothing it sends is passed on, and its closing
  // doesn't tell the players the host left. With the key changed, the old host comes back as a player.
  retired(ws) { try { const a = ws.deserializeAttachment(); return !!(a && a.retired); } catch (e) { return false; } }
  retire(ws) {
    try { ws.serializeAttachment({ retired: true }); } catch (e) { /* ignore */ }
    try { ws.send('!replaced'); ws.close(4001, 'replaced'); } catch (e) { /* already gone */ }
  }
  idOf(ws) { const t = this.ctx.getTags(ws).find(t => t.startsWith('p:')); return t ? t.slice(2) : ''; }

  refuse(server, why) {
    this.ctx.acceptWebSocket(server, ['gone']);
    server.send('!' + why);
    server.close(4000, why);
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.hostname === 'stats') return this.stats(url.pathname, request);   // the match counter, only reachable from this Worker
    const wantHost = url.searchParams.get('host') === '1';
    const key = (url.searchParams.get('key') || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 32);
    const next = (url.searchParams.get('next') || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 32);
    const [client, server] = Object.values(new WebSocketPair());
    let host = this.host();
    if (wantHost) {
      const players = this.players();
      const saved = players.length ? await this.ctx.storage.get('key') : null;
      if (host && players.length && next && key && saved === key && next !== key) { this.retire(host); host = null; }   // taking over from a silent host
      if (host || (players.length && saved && saved !== key)) this.refuse(server, 'taken');
      else {
        const k = next || key;
        if (!players.length || saved !== k) await this.ctx.storage.put('key', k);
        this.ctx.acceptWebSocket(server, ['host']);
        server.send('!ok');
        server.send('=' + players.map(p => this.idOf(p)).join(','));
        for (const p of players) { try { p.send('!back'); } catch (e) { /* gone */ } }
      }
    }
    else if (!host) this.refuse(server, 'none');
    else if (this.live().length >= MAX_IN_ROOM) this.refuse(server, 'full');
    else {
      const id = Array.from(crypto.getRandomValues(new Uint8Array(6)), b => (b % 36).toString(36)).join('');
      this.ctx.acceptWebSocket(server, ['p:' + id]);
      server.send('!ok');
      host.send('+' + id);
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async stats(path, request) {
    const t = (await this.ctx.storage.get('totals')) || { since: Date.now(), started: 0, finished: 0, local: 0, online: 0, humans: 0, bots: 0, byDay: {} };
    if (path === '/add') {
      const r = await request.json(), day = new Date().toISOString().slice(0, 10);
      const d = t.byDay[day] || (t.byDay[day] = { s: 0, f: 0 });
      if (r.kind === 'start') { t.started++; d.s++; t[r.online ? 'online' : 'local']++; t.humans += r.humans; t.bots += r.bots; }
      else { t.finished++; d.f++; }
      const keep = Object.keys(t.byDay).sort().slice(-120); t.byDay = Object.fromEntries(keep.map(k => [k, t.byDay[k]]));
      await this.ctx.storage.put('totals', t);
      return new Response('ok');
    }
    return new Response(JSON.stringify(t), { headers: { 'Content-Type': 'application/json' } });
  }

  tooFast(ws, isHost) {
    const now = Math.floor(Date.now() / 1000);
    let c = this.counts.get(ws);
    if (!c || c.sec !== now) { c = { sec: now, n: 0 }; this.counts.set(ws, c); }
    return ++c.n > (isHost ? HOST_PER_SEC : PLAYER_PER_SEC);
  }

  async webSocketMessage(ws, msg) {
    if (typeof msg !== 'string' || msg.length > MAX_MESSAGE) return;
    const tags = this.ctx.getTags(ws);
    if (tags.includes('gone') || this.retired(ws)) return;
    const isHost = tags.includes('host');
    if (this.tooFast(ws, isHost)) return;
    if (isHost) {
      if (msg === 'bye') { this.endRoom(ws); return; }
      const k = msg.indexOf(':');
      if (k < 1) return;
      const to = msg.slice(0, k), body = msg.slice(k + 1);
      const targets = to === '*' ? this.players(ws) : this.ctx.getWebSockets('p:' + to);
      for (const p of targets) { try { if (p.readyState === 1) p.send(body); } catch (e) { /* gone */ } }
    } else {
      const h = this.host();
      if (h) { try { h.send(this.idOf(ws) + ':' + msg); } catch (e) { /* gone */ } }
    }
  }

  async webSocketClose(ws, code) { this.left(ws, code); }
  async webSocketError(ws) { this.left(ws, 1011); }

  left(ws, code) {
    this.counts.delete(ws);
    const tags = this.ctx.getTags(ws);
    try { ws.close(code >= 3000 && code < 5000 ? code : 1000, 'bye'); } catch (e) { /* already closed */ }
    if (tags.includes('gone') || this.retired(ws)) return;
    if (tags.includes('host')) {
      // keep the players: the host may be back in a moment
      for (const p of this.players(ws)) { try { p.send('!away'); } catch (e) { /* gone */ } }
    } else {
      const h = this.host(ws);
      if (h) { try { h.send('-' + this.idOf(ws)); } catch (e) { /* gone */ } }
    }
    if (!this.live(ws).length) this.ctx.storage.delete('key');
  }

  endRoom(hostWs) {
    for (const p of this.players(hostWs)) { try { p.send('!closed'); p.close(1000, 'room closed'); } catch (e) { /* gone */ } }
    this.ctx.storage.delete('key');
    try { hostWs.close(1000, 'room closed'); } catch (e) { /* gone */ }
  }
}
