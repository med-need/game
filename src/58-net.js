// =====================================================================
//  ONLINE ROOM: up to four browsers connected straight to the host's one.
//  room.php only introduces them; after that nothing goes through a server.
//  Transport and the list of players; the race itself is in 59-net-race.js, the screens in 69-net-ui.js
// =====================================================================
const NET_V = 1, NET_SEATS = 4, NET_BOTS = 4;
const NET_ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
// role: null | 'host' | 'guest'. peers: seat -> link; a guest has one, the host (seat 0). off: host's clock minus ours, ms
const NET = { role: null, code: '', key: '', seat: 0, peers: new Map(), players: [], cfg: null, busy: false, race: null, raceNo: 0, off: 0, joining: null };
const isHost = () => NET.role === 'host';
const hostNow = () => performance.now() + NET.off;
const wait = (ms) => new Promise(r => setTimeout(r, ms));
const netNum = (v, a, b) => (Number.isFinite(v) ? clamp(v, a, b) : 0); // everything that comes from another browser is checked

async function roomApi(body) {
  let r, j;
  try { r = await fetch('room.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); } catch (e) { throw new Error(location.protocol === 'file:' ? 'nosite' : 'offline'); }
  try { j = await r.json(); } catch (e) { throw new Error('nosite'); }
  if (!r.ok) throw new Error(j.error || 'nosite');
  return j;
}

// ---------- one connection ----------
// r: ordered and reliable (events, the lobby); u: may lose packets, but never waits for them (positions, clock)
function makeLink(ice) {
  const link = { pc: new RTCPeerConnection({ iceServers: ice || NET_ICE }), r: null, u: null, seat: -1, seen: performance.now(), rtt: 0, clocks: [], closed: false };
  link.pc.addEventListener('connectionstatechange', () => { if (link.pc.connectionState === 'failed') linkLost(link); });
  return link;
}
function useChannel(link, ch) {
  link[ch.label === 'u' ? 'u' : 'r'] = ch; ch.binaryType = 'arraybuffer';
  ch.addEventListener('message', (e) => {
    if (link.closed) return;
    link.seen = performance.now();
    if (typeof e.data !== 'string') return readStates(e.data, link);
    let m; try { m = JSON.parse(e.data); } catch (err) { return; }
    if (m && typeof m === 'object') onMessage(m, link);
  });
  if (ch.label !== 'u') ch.addEventListener('close', () => linkLost(link));
}
function post(ch, data) {
  if (!ch || ch.readyState !== 'open') return;
  const L = window.__zrLag; // test hook: { ms, jitter, loss }
  const go = () => { try { if (ch.readyState === 'open') ch.send(data); } catch (e) {} };
  if (!L) go(); else if (ch.label !== 'u') setTimeout(go, L.ms); else if (Math.random() >= (L.loss || 0)) setTimeout(go, L.ms + Math.random() * (L.jitter || 0));
}
const tell = (link, m) => post(link.r, JSON.stringify(m));
function cast(m, except) { const s = JSON.stringify(m); for (const [seat, link] of NET.peers) if (seat !== except) post(link.r, s); }
const hostLink = () => NET.peers.get(0);
// all the candidates go in one letter, so joining takes one request each way
function gathered(pc) {
  return new Promise(done => {
    if (pc.iceGatheringState === 'complete') return done();
    pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') done(); }); setTimeout(done, 2500);
  });
}
function closeLink(link) { if (link.closed) return; link.closed = true; try { link.pc.close(); } catch (e) {} }

// ---------- host ----------
async function createRoom() {
  leaveRoom();
  const op = NET.joining = {}; let saved = {}; try { saved = JSON.parse(sessionStorage.getItem('zr3d-room') || '{}'); } catch (e) {}
  netStatus('Створюємо кімнату…');
  try {
    const r = await roomApi({ a: 'create', code: saved.code || '', key: saved.key || '' });
    if (NET.joining !== op) return;
    Object.assign(NET, { role: 'host', code: r.code, key: r.key, ice: r.ice, seat: 0, off: 0, joining: null, busy: false });
    try { sessionStorage.setItem('zr3d-room', JSON.stringify({ code: r.code, key: r.key })); } catch (e) {}
    NET.cfg = { track: 'thaw', laps: 3, tod: 'day', bots: 2, difficulty: 'normal', ...SETTINGS.net };
    startBeat(); shareRoom(); pollDoor(r.key);
  } catch (e) { if (NET.joining === op) netFailed(e.message); }
}
async function pollDoor(key) {
  while (NET.role === 'host' && NET.key === key) {
    try { for (const o of (await roomApi({ a: 'poll', code: NET.code, key })).offers) if (NET.key === key) letIn(o, key); }
    catch (e) { if (e.message === 'noroom' && NET.key === key) await roomApi({ a: 'create', code: NET.code, key }).catch(() => {}); } // expired: open the same one again
    await wait(NET.race ? 4000 : 1500);
  }
}
async function letIn(offer, key) {
  const answer = (sdp) => roomApi({ a: 'answer', code: NET.code, key, id: offer.id, sdp });
  try {
    if (NET.peers.size >= NET_SEATS - 1) return await answer('!full');
    const link = makeLink(NET.ice); link.pc.addEventListener('datachannel', (e) => useChannel(link, e.channel));
    await link.pc.setRemoteDescription({ type: 'offer', sdp: offer.sdp });
    await link.pc.setLocalDescription(await link.pc.createAnswer()); await gathered(link.pc);
    await answer(link.pc.localDescription.sdp);
    setTimeout(() => { if (link.seat < 0) closeLink(link); }, 40000);
  } catch (e) {}
}
// tell everybody who is here and what is going to be raced
function shareRoom() {
  if (!isHost()) return;
  NET.players = [{ seat: 0, ...myCard() }, ...[...NET.peers.values()].sort((a, b) => a.seat - b.seat).map(l => ({ seat: l.seat, ...l.card, ping: Math.round(l.rtt) }))];
  const taken = new Set(); // two cars of one colour are hard to tell apart: the later one gets a free colour
  for (const p of NET.players) { for (let k = 0; k < 6 && taken.has(p.color); k++) p.color = (p.color + 1) % 6; taken.add(p.color); }
  NET.busy = !!NET.race && STATE.phase !== 'finished';
  cast({ k: 'room', cfg: NET.cfg, players: NET.players, busy: NET.busy }); renderNet();
}
const cleanCard = (c) => ({ name: String(c && c.name || '').replace(/\s+/g, ' ').trim().slice(0, 14) || 'Гість', cls: netNum(c && c.cls, 0, CAR_CLASSES.length - 1) | 0, color: netNum(c && c.color, 0, 5) | 0 });
const myCard = () => cleanCard({ name: SETTINGS.netName, cls: SETTINGS.carClass, color: SETTINGS.color });

// ---------- guest ----------
async function joinRoom(code, tries) {
  leaveRoom();
  const op = NET.joining = { code }, mine = () => NET.joining === op; let link = null;
  netStatus('Шукаємо кімнату…');
  try {
    const { ice } = await roomApi({ a: 'join', code }); if (!mine()) return;
    link = makeLink(ice);
    useChannel(link, link.pc.createDataChannel('r')); useChannel(link, link.pc.createDataChannel('u', { ordered: false, maxRetransmits: 0 }));
    await link.pc.setLocalDescription(await link.pc.createOffer()); await gathered(link.pc);
    const { id } = await roomApi({ a: 'offer', code, sdp: link.pc.localDescription.sdp });
    let sdp = null;
    for (const t0 = performance.now(); mine() && !sdp;) {
      if (performance.now() - t0 > 200000) throw new Error('nohost');
      await wait(1000); sdp = (await roomApi({ a: 'wait', code, id })).sdp;
      if (performance.now() - t0 > 6000) netStatus('Чекаємо на господаря кімнати. Можливо, він згорнув гру.');
    }
    if (!mine()) return closeLink(link);
    if (sdp === '!full') throw new Error('full');
    netStatus("З'єднуємось із господарем…");
    await link.pc.setRemoteDescription({ type: 'answer', sdp });
    for (const t0 = performance.now(); link.r.readyState !== 'open' || link.u.readyState !== 'open';) {
      if (!mine()) return closeLink(link);
      if (link.closed || performance.now() - t0 > 15000) throw new Error('nat');
      await wait(100);
    }
    Object.assign(NET, { role: 'guest', code, joining: null }); link.seat = 0; NET.peers.set(0, link); link.seen = performance.now();
    startBeat(); tell(link, { k: 'hello', v: NET_V, card: myCard() });
  } catch (e) {
    if (link) closeLink(link);
    if (!mine()) return;
    if (e.message === 'nat' && (tries || 0) < 2) return joinRoom(code, (tries || 0) + 1);
    netFailed(e.message);
  }
}

// ---------- both ----------
function leaveRoom() {
  if (NET.role === 'guest') cast({ k: 'bye' });
  if (isHost()) { cast({ k: 'closed' }); roomApi({ a: 'close', code: NET.code, key: NET.key }).catch(() => {}); try { sessionStorage.removeItem('zr3d-room'); } catch (e) {} }
  const old = [...NET.peers.values()]; NET.peers.clear();
  Object.assign(NET, { role: null, key: '', players: [], race: null, busy: false, joining: null, off: 0 }); stopBeat();
  setTimeout(() => old.forEach(closeLink), 300); // let the goodbye get through
}
function linkLost(link) {
  if (link.closed) return; closeLink(link);
  if (NET.peers.get(link.seat) !== link) return;
  if (isHost()) { NET.peers.delete(link.seat); removeRacer(link.seat); hostStartIfReady(); shareRoom(); showToast(`${link.card.name}: зв'язок обірвався`, ''); return; }
  const code = NET.code; NET.peers.clear(); if (NET.race) { exitNetRace(); showMenu(); }
  openNet(); joinRoom(code); // the room may still be there
}
function onMessage(m, link) {
  if (m.k === 'ping') return post(link.u, JSON.stringify({ k: 'pong', t: m.t, h: performance.now() }));
  if (isHost()) {
    if (m.k === 'hello') {
      if (link.seat >= 0) return;
      let seat = 1; while (NET.peers.has(seat)) seat++;
      if (m.v !== NET_V || seat >= NET_SEATS) { tell(link, { k: 'no', why: m.v !== NET_V ? 'version' : 'full' }); return void setTimeout(() => closeLink(link), 500); }
      link.seat = seat; link.card = cleanCard(m.card); NET.peers.set(seat, link);
      tell(link, { k: 'welcome', seat }); shareRoom(); audio.playBeep(false); return;
    }
    if (link.seat < 0) return;
    if (m.k === 'card') { link.card = cleanCard(m.card); shareRoom(); } else if (m.k === 'rtt') link.rtt = netNum(m.v, 0, 9999);
    else if (m.k === 'bye') { const name = link.card.name; closeLink(link); NET.peers.delete(link.seat); removeRacer(link.seat); hostStartIfReady(); shareRoom(); showToast(`${name}: пішов з кімнати`, ''); }
    else raceMessage(m, link.seat);
    return;
  }
  if (m.k === 'pong') { // the quickest of the last answers tells the host's clock best
    const now = performance.now(), rtt = now - netNum(m.t, 0, now); link.clocks.push({ rtt, off: netNum(m.h, 0, 1e12) + rtt / 2 - now }); if (link.clocks.length > 10) link.clocks.shift();
    const best = link.clocks.reduce((a, b) => (b.rtt < a.rtt ? b : a)); NET.off = best.off; link.rtt = best.rtt;
  } else if (m.k === 'welcome') { NET.seat = netNum(m.seat, 1, NET_SEATS - 1); openNet(); }
  else if (m.k === 'room') { NET.cfg = cleanCfg(m.cfg); NET.players = (Array.isArray(m.players) ? m.players : []).slice(0, NET_SEATS).map(p => ({ ...cleanCard(p), seat: netNum(p.seat, 0, NET_SEATS - 1), ping: netNum(p.ping, 0, 9999) })); NET.busy = !!m.busy; renderNet(); }
  else if (m.k === 'no' || m.k === 'closed') { const racing = !!NET.race; if (racing) exitNetRace(); leaveRoom(); if (racing) showMenu(); openNet(); netFailed(m.k === 'no' ? m.why : 'closed'); }
  else raceMessage(m, 0);
}
const oneOf = (v, list) => (list.includes(v) ? v : list[0]);
const cleanCfg = (c) => ({ track: oneOf(c && c.track, Object.keys(TRACK_DEFS)), laps: oneOf(c && c.laps, [3, 2, 5]), tod: oneOf(c && c.tod, ['day', 'sunset', 'night']), bots: netNum(c && c.bots, 0, NET_BOTS) | 0, difficulty: oneOf(c && c.difficulty, ['normal', 'easy', 'hard']) });

// ---------- heartbeat ----------
// A hidden tab gets no animation frames, and the host's bots must not freeze because of that: a worker keeps the time.
let beat = null, ticker = null, lastBeat = 0;
function startBeat() {
  stopBeat(); lastBeat = performance.now(); beat = setInterval(netBeat, 500);
  try { ticker = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),33)'], { type: 'text/javascript' }))); ticker.onmessage = () => { if (document.hidden) hiddenTick(); }; } catch (e) {}
}
function stopBeat() { clearInterval(beat); beat = null; if (ticker) ticker.terminate(); ticker = null; }
let beats = 0;
function netBeat() {
  const now = performance.now(), slept = now - lastBeat > 3000; lastBeat = now; beats++;
  for (const link of [...NET.peers.values()]) {
    if (slept) link.seen = now; // it was us who were away, not them
    if (now - link.seen > (NET.race ? 9000 : 40000)) { linkLost(link); continue; }
    if (!isHost()) { post(link.u, JSON.stringify({ k: 'ping', t: now })); if (beats % 6 === 0) tell(link, { k: 'rtt', v: link.rtt }); }
  }
  if (isHost()) { hostStartIfReady(); if (beats % 8 === 0 && !NET.race) shareRoom(); }
}
window.addEventListener('pagehide', () => { if (NET.role === 'guest') cast({ k: 'bye' }); });
