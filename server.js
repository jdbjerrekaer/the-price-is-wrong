// The Price Is Wrong price quiz. No dependencies: node server.js
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');

const PORT = +process.env.PORT || 3000;
// Round length. Defaults to 2 minutes; the host changes it on the Varer page, and it is kept in quiz/settings.json.
const SETTINGS = path.join(__dirname, 'quiz', 'settings.json');
let SECONDS = (() => { try { return JSON.parse(fs.readFileSync(SETTINGS, 'utf8')).seconds; } catch { return 0; } })() || +process.env.SECONDS || 120;
const CLOSEST_BONUS = 250;
const TIME_BONUS = 100; // a bid that scores gets up to this much extra, in proportion to the time left when it was placed
const STREAK_BONUS = 50, STREAK_MAX = 150; // closest or "Ramt plet" several items in a row: +50 for the 2nd, +100 for the 3rd, +150 from the 4th
const GOLD_AT = 5, GOLD_STEP = 10, GOLD_MAX = 150; // golden hammer: 5 Hammerslag hits in a row give +50 on the next bid that scores, +10 per extra hit; a miss loses it
const HIT_RANGE = 0.05; // a bid this close to the price counts as "Ramt plet"
const AVATARS = 12; // drawn avatars d:0 .. d:11, drawn in public/shared.js
const PHOTO_MAX = 150 * 1024; // the phone sends a 256 px JPEG, far below this
const ALL_IN_MS = 5000; // everyone has bid: the price shows this long after the last bid
const CHANGE_MS = 10000; // a placed bid can be changed for 10 s, against mis-taps
const QUIZ_DIR = path.join(__dirname, 'quiz');
const PUBLIC_DIR = path.join(__dirname, 'public');

// 1000 points for spot on, falling steeply so closeness counts: 10% off = 810, 25% off = 563, 50% off = 250, 100% off = 0.
function score(guess, price) {
  return Math.round(1000 * Math.max(0, 1 - Math.abs(guess - price) / price) ** 2);
}
// Speed only tops up a bid that already scores: bidding with half the time left gives half of TIME_BONUS.
const timeBonus = (base, leftMs, totalMs) => base > 0 ? Math.round(TIME_BONUS * Math.min(1, Math.max(0, leftMs / totalMs))) : 0;
const goldBonus = run => run < GOLD_AT ? 0 : Math.min(GOLD_MAX, GOLD_STEP * run); // run: hits in a row since the last payout
const streakBonus = n => Math.min(STREAK_MAX, STREAK_BONUS * Math.max(0, n - 1));

// Sellers often write the price in the description ("Pris: 375.000"): hide any number equal to it until the reveal.
// shortcut: catches written-out digits only, not "1,6 mio"; check new items by eye.
// Hide the price wherever the seller wrote it until the reveal: the exact number ("40.000kr,-"),
// a near number next to kr/DKK/pris ("Pris: 39.500 kr"), or shorthand ("40k", "40 t.kr.", "1,4 mio").
function maskPrice(text, price) {
  const HIDE = '\u2588\u2588\u2588', near = v => Math.abs(v - price) <= price * 0.1;
  return text
    .replace(/(\d+(?:[.,]\d+)?)\s*(mio\.?|millioner|million|t\.?\s?kr\.?|tusind|k)(?![a-zæøå])/gi, (m, n, u) =>
      near(parseFloat(n.replace(',', '.')) * (/^m/i.test(u) ? 1e6 : 1e3)) ? HIDE : m)
    .replace(/\d[\d.,\s]*\d|\d/g, (m, at, s) => {
      const v = +m.replace(/\D/g, '');
      const money = /^\s*(kr|dkk|,-)/i.test(s.slice(at + m.length)) || /(kr\.?|dkk|pris\w*)\s*:?\s*$/i.test(s.slice(Math.max(0, at - 14), at));
      return v === price || (money && near(v)) ? HIDE : m;
    });
}

const QUESTIONS = path.join(QUIZ_DIR, 'questions.json');
// A fresh clone has no quiz/ (it is not in git): start with an empty item list and add listings on the Varer page.
fs.mkdirSync(QUIZ_DIR, { recursive: true });
if (!fs.existsSync(QUESTIONS)) fs.writeFileSync(QUESTIONS, '[]\n');
const questions = JSON.parse(fs.readFileSync(QUESTIONS, 'utf8'));
const saveQuestions = () => fs.writeFileSync(QUESTIONS, JSON.stringify(questions, null, 2) + '\n');
const { add: importListing, pack, unpack, savePhotos, LIST_MAX } = require('./import.js');
// The host key survives restarts, so an open big screen and the "Tilføj til quiz" bookmark keep working.
const KEY_FILE = path.join(QUIZ_DIR, '.hostkey');
const HOST_KEY = (() => { try { return fs.readFileSync(KEY_FILE, 'utf8').trim(); } catch { const k = crypto.randomBytes(4).toString('hex'); fs.writeFileSync(KEY_FILE, k); return k; } })();
// Items already shown in this game keep their place; only the ones still to come can move or go.
const played = () => phase === 'lobby' ? 0 : phase === 'final' ? qi : qi + 1; // at the end qi is already past the last item
// The server downloads the photos itself, so it only fetches from Facebook's image hosts.
const fbImage = u => { try { const h = new URL(u); return h.protocol === 'https:' && /(^|\.)fbcdn\.net$/.test(h.hostname); } catch { return false; } };
const lanIp = Object.values(os.networkInterfaces()).flat().find(i => i.family === 'IPv4' && !i.internal)?.address || 'localhost';
const joinUrl = `http://${lanIp}:${PORT}/`;

const players = new Map(); // secret id -> { pid, name, score, guess, points }
let roundSecs = SECONDS, nextPid = 1, phase = 'lobby', qi = -1, deadline = 0, roundEnd = 0, timer = null, results = [], soon = null, pausedAt = 0;
const clients = new Set();

function state() {
  const q = phase === 'final' ? undefined : questions[qi]; // a listing added after the end must not go out with its price
  const showPrice = phase === 'reveal' || phase === 'final';
  return {
    phase, qi, total: questions.length, joinUrl, seconds: phase === 'question' ? roundSecs : SECONDS, // a change mid-round waits for the next item
    question: q && {
      title: showPrice ? q.title : maskPrice(q.title, q.price), condition: q.condition, reduced: !!q.reduced, details: q.details || [], location: q.location, listed: q.listed,
      images: (q.images || []).map(f => '/quiz/' + f),
      seller: q.seller && { ...q.seller, image: q.seller.image && '/quiz/' + q.seller.image },
      description: showPrice ? q.description : maskPrice(q.description || '', q.price),
      price: showPrice ? q.price : undefined,
    },
    endsIn: phase === 'question' ? Math.max(0, deadline - (pausedAt || Date.now())) : 0,
    paused: phase === 'question' && !!pausedAt,
    allIn: phase === 'question' && deadline < roundEnd,
    players: [...players.values()].map(p => ({ pid: p.pid, name: p.name, score: p.score, av: p.av || null, best: p.best || 0, ever: p.ever || 0, lost: p.lost || 0, streak: p.streak || 0, run: p.run || 0, gold: goldBonus(p.run || 0), broke: p.broke || 0 })).sort((a, b) => b.score - a.score),
    answered: [...players.values()].filter(p => p.guess != null && !p.changing).map(p => p.pid), // a bid being changed is not in yet
    results,
  };
}

function broadcast() {
  const msg = `data: ${JSON.stringify(state())}\n\n`;
  for (const res of clients) res.write(msg);
}

function startQuestion() {
  qi++;
  if (qi >= questions.length) { phase = 'final'; return broadcast(); }
  for (const p of players.values()) { p.guess = null; p.points = 0; p.lockAt = 0; p.changing = false; p.lost = p.broke = 0; }
  results = [];
  phase = 'question';
  roundSecs = SECONDS; pausedAt = 0;
  deadline = roundEnd = Date.now() + roundSecs * 1000;
  clearTimeout(timer);
  timer = setTimeout(reveal, roundSecs * 1000);
  broadcast();
}

// Everyone has bid: the round ends ALL_IN_MS later (the big screen counts it down). Someone changing a bid or a
// new player joining puts the round back on its own clock.
function settle() {
  if (phase !== 'question' || pausedAt) return; // resume() settles again
  clearTimeout(soon);
  const ps = [...players.values()];
  if (!ps.length || ps.some(p => p.guess == null || p.changing)) { deadline = roundEnd; return; }
  deadline = Math.min(roundEnd, Date.now() + ALL_IN_MS);
  soon = setTimeout(reveal, deadline - Date.now());
}

// The host stops the clock. On resume every round time moves on by the pause, so the speed bonus ignores it.
function pause() {
  if (phase !== 'question' || pausedAt) return;
  pausedAt = Date.now(); clearTimeout(timer); clearTimeout(soon);
  broadcast();
}
function resume() {
  if (phase !== 'question' || !pausedAt) return;
  const gap = Date.now() - pausedAt; pausedAt = 0;
  deadline += gap; roundEnd += gap;
  for (const p of players.values()) { if (p.bidAt) p.bidAt += gap; if (p.lockAt) p.lockAt += gap; }
  timer = setTimeout(reveal, roundEnd - Date.now());
  settle(); broadcast();
}

function reveal() {
  if (phase !== 'question') return;
  clearTimeout(timer); clearTimeout(soon); pausedAt = 0;
  const price = questions[qi].price;
  const guessed = [...players.values()].filter(p => p.guess != null);
  const best = Math.min(...guessed.map(p => Math.abs(p.guess - price)));
  // Within 5% counts as spot on: exact prices like 1 599 999 kr. can't be guessed, so a hit gets the bonus and the gold too.
  const hit = g => Math.abs(g - price) <= price * HIT_RANGE, top = g => Math.abs(g - price) === best || hit(g);
  for (const p of players.values()) p.wins = p.guess != null && top(p.guess) ? (p.wins || 0) + 1 : 0; // no bid ends the row too
  for (const p of guessed) {
    const base = score(p.guess, price);
    p.fast = timeBonus(base, roundEnd - p.bidAt, roundSecs * 1000);
    p.points = base + (top(p.guess) ? CLOSEST_BONUS : 0) + p.fast + streakBonus(p.wins);
    p.paid = p.points ? goldBonus(p.run || 0) : 0;
    if (p.paid) { p.points += p.paid; p.run = 0; } // a golden hammer pays once, then it takes 5 new hits
    p.score += p.points;
  }
  // A round without points, no bid included, clears that player's own Hammerslag record (lost: what it was). ever stays.
  for (const p of players.values()) if (!p.points) { p.lost = p.best || 0; p.broke = goldBonus(p.run || 0); p.streak = p.best = p.run = 0; }
  results = guessed
    .map(p => ({ pid: p.pid, name: p.name, guess: p.guess, points: p.points, fast: p.fast, closest: top(p.guess), hit: hit(p.guess), wins: p.wins, row: streakBonus(p.wins), gold: p.paid }))
    .sort((a, b) => Math.abs(a.guess - price) - Math.abs(b.guess - price));
  phase = 'reveal';
  broadcast();
}

// Raw upload with a hard size cap; resolves null when it is too big.
function readRaw(req, max) {
  return new Promise(resolve => {
    const parts = []; let n = 0;
    req.on('data', c => { n += c.length; if (n > max) { resolve(null); req.destroy(); } else parts.push(c); });
    req.on('end', () => resolve(Buffer.concat(parts)));
  });
}
// Only a real JPEG is kept (magic bytes FF D8 FF ... FF D9); anything else, SVG and HTML included, is refused.
const isJpeg = b => b && b.length > 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff && b[b.length - 2] === 0xff && b[b.length - 1] === 0xd9;

function readJson(req) {
  return new Promise(resolve => {
    let body = '';
    req.on('data', c => { body += c; if (body.length > 1e4) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(body || '{}')); } catch { resolve({}); } });
  });
}

function send(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
function serveFile(res, dir, rel) {
  const file = path.join(dir, path.normalize(rel).replace(/^([/\\]|\.\.)+/, ''));
  if (!file.startsWith(dir)) return send(res, 403, {});
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, {});
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream' });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;

  if (p === '/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.write(`data: ${JSON.stringify(state())}\n\n`);
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }

  if (req.method === 'POST' && p === '/api/join') {
    const { id, name } = await readJson(req);
    if (id && players.has(id)) { const pl = players.get(id); return send(res, 200, { id, pid: pl.pid, name: pl.name }); }
    const clean = String(name || '').trim().slice(0, 20);
    if (!clean) return send(res, 400, { error: 'Skriv dit navn' });
    const newId = crypto.randomUUID();
    const pl = { pid: nextPid++, name: clean, score: 0, guess: null, points: 0 };
    players.set(newId, pl);
    settle(); broadcast();
    return send(res, 200, { id: newId, pid: pl.pid, name: clean });
  }

  if (req.method === 'POST' && p === '/api/guess') {
    const { id, guess } = await readJson(req);
    const pl = players.get(id);
    const g = Math.round(Number(guess));
    if (!pl) return send(res, 404, { error: 'Ukendt spiller' });
    if (pausedAt) return send(res, 409, { error: 'Spillet er sat på pause' });
    if (phase !== 'question' || (pl.guess != null && !pl.changing)) return send(res, 409, { error: 'Ikke muligt nu' });
    if (!Number.isFinite(g) || g < 0 || g > 1e9) return send(res, 400, { error: 'Ugyldigt beløb' });
    pl.guess = g; pl.changing = false; pl.bidAt = Date.now(); pl.lockAt = pl.bidAt + CHANGE_MS; // a changed bid counts from when it was changed
    send(res, 200, { ok: true, changeFor: CHANGE_MS }); // before the broadcast: the phone needs the answer to draw its bid card
    settle(); broadcast();
    return;
  }

  // Profile picture: a drawn avatar, or a photo the phone has already shrunk and re-encoded.
  if (req.method === 'POST' && p === '/api/avatar') {
    const { id, av } = await readJson(req);
    const pl = players.get(id);
    if (!pl) return send(res, 404, { error: 'Ukendt spiller' });
    const m = /^d:(\d{1,2})$/.exec(av || '');
    if (!m || +m[1] >= AVATARS) return send(res, 400, { error: 'Ukendt billede' });
    pl.av = av; pl.photo = null; broadcast();
    return send(res, 200, { ok: true });
  }
  if (req.method === 'POST' && p === '/api/photo') {
    const pl = players.get(req.headers['x-player']);
    if (!pl) return send(res, 404, { error: 'Ukendt spiller' });
    const buf = await readRaw(req, PHOTO_MAX);
    if (!isJpeg(buf)) return send(res, 400, { error: 'Billedet kunne ikke bruges' });
    pl.photo = buf; pl.av = 'p:' + crypto.randomBytes(3).toString('hex'); broadcast();
    return send(res, 200, { ok: true, av: pl.av });
  }
  // Photos live in memory only and go when the server stops.
  if (req.method === 'GET' && p.startsWith('/pic/')) {
    const pl = [...players.values()].find(x => String(x.pid) === p.slice(5));
    if (!pl?.photo) return send(res, 404, {});
    res.writeHead(200, { 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=86400' });
    return res.end(pl.photo);
  }

  // Hammerslag mini game: the phone reports each slam; the server keeps the streak and the record.
  // shortcut: the phone says whether it hit, so a player could cheat; the rate limit stops scripted streaks, fine for a party.
  if (req.method === 'POST' && p === '/api/tap') {
    const { id, hit, streak } = await readJson(req);
    const pl = players.get(id);
    if (!pl) return send(res, 404, { error: 'Ukendt spiller' });
    const now = Date.now();
    // Slams come at least 1150 ms apart; the old 900 ms limit dropped taps on slow Wi-Fi and the counts drifted.
    if (now - (pl.tapAt || 0) < 400) return send(res, 429, { streak: pl.streak || 0, best: pl.best || 0 });
    pl.tapAt = now;
    // The phone's own count wins when it is lower: it starts at 0 on every new screen, the server's count used to run on.
    pl.streak = hit === true ? Math.min((pl.streak || 0) + 1, Number.isInteger(streak) ? streak : Infinity) : 0;
    const gold = goldBonus(pl.run || 0), record = pl.streak > (pl.best || 0);
    pl.run = hit === true ? (pl.run || 0) + 1 : 0;
    if (record) { pl.best = pl.streak; pl.ever = Math.max(pl.ever || 0, pl.best); } // ever: the best of the whole game, never reset
    if (record || goldBonus(pl.run) !== gold) broadcast();
    return send(res, 200, { streak: pl.streak, best: pl.best || 0 });
  }

  // Poke another player from the waiting screen. Sent to every phone as a named event; only the target's phone reacts.
  if (req.method === 'POST' && p === '/api/poke') {
    const { id, to } = await readJson(req);
    const pl = players.get(id);
    if (!pl) return send(res, 404, { error: 'Ukendt spiller' });
    if (!Number.isInteger(to) || to === pl.pid || ![...players.values()].some(x => x.pid === to)) return send(res, 400, { error: 'Ukendt spiller' });
    const now = Date.now();
    if (now - (pl.pokeAt || 0) < 1500) return send(res, 429, { error: 'Vent lidt' });
    pl.pokeAt = now;
    const msg = `event: poke\ndata: ${JSON.stringify({ from: pl.pid, to })}\n\n`;
    for (const c of clients) c.write(msg);
    return send(res, 200, { ok: true });
  }

  // Open a placed bid for changing. The old bid stands until a new one is sent, also if time runs out.
  if (req.method === 'POST' && p === '/api/change') {
    const { id } = await readJson(req);
    const pl = players.get(id);
    if (!pl) return send(res, 404, { error: 'Ukendt spiller' });
    if (phase !== 'question' || pl.guess == null || Date.now() > pl.lockAt) return send(res, 409, { error: 'For sent at rette buddet' });
    pl.changing = true; settle(); broadcast();
    return send(res, 200, { ok: true });
  }

  if (p.startsWith('/api/host/') && url.searchParams.get('key') !== HOST_KEY) return send(res, 403, { error: 'Forkert nøgle' });

  // ---------- Varer: the host's list of listings ----------
  if (req.method === 'GET' && p === '/api/host/listings') {
    return send(res, 200, { played: played(), items: questions.map(q => ({ id: q.id, title: q.title, image: q.images?.[0] ? '/quiz/' + q.images[0] : null, photos: q.images?.length || 0 })) });
  }
  if (req.method === 'GET' && p === '/api/host/settings') return send(res, 200, { seconds: SECONDS });
  if (req.method === 'POST' && p === '/api/host/settings') {
    const { seconds } = await readJson(req);
    if (!Number.isInteger(seconds) || seconds < 15 || seconds > 1800) return send(res, 400, { error: 'Tiden skal være mellem 15 sekunder og 30 minutter' });
    SECONDS = seconds; fs.writeFileSync(SETTINGS, JSON.stringify({ seconds }) + '\n'); broadcast(); // applies from the next item
    return send(res, 200, { ok: true, seconds });
  }
  if (req.method === 'POST' && p === '/api/host/order') {
    const { ids } = await readJson(req), n = played();
    const byId = new Map(questions.map(q => [q.id, q]));
    if (!Array.isArray(ids) || ids.length !== questions.length || new Set(ids).size !== ids.length || !ids.every(id => byId.has(id))
      || questions.slice(0, n).some((q, i) => ids[i] !== q.id)) return send(res, 409, { error: 'Rækkefølgen passer ikke længere. Genindlæs siden.' });
    questions.splice(0, questions.length, ...ids.map(id => byId.get(id)));
    saveQuestions(); broadcast();
    return send(res, 200, { ok: true });
  }
  if (req.method === 'POST' && p === '/api/host/remove') {
    const { id } = await readJson(req), i = questions.findIndex(q => q.id === id);
    if (i < played()) return send(res, 409, { error: 'Den er allerede vist' });
    questions.splice(i, 1); // the photo folder stays in quiz/, so nothing is lost
    saveQuestions(); broadcast();
    return send(res, 200, { ok: true });
  }
  if (req.method === 'POST' && p === '/api/host/add') {
    let l; try { l = JSON.parse((await readRaw(req, 1e6)) || ''); } catch { l = null; }
    if (!l || !/^\d{5,20}$/.test(l.id) || typeof l.title !== 'string' || !l.title.trim() || !(l.price > 0)
      || !Array.isArray(l.images) || !l.images.length || !l.images.every(fbImage) || (l.seller?.image && !fbImage(l.seller.image)))
      return send(res, 400, { error: 'Annoncen kunne ikke læses. Er det en Marketplace-annonce med billeder og pris?' });
    if (questions.findIndex(q => q.id === l.id) > -1 && questions.findIndex(q => q.id === l.id) < played()) return send(res, 409, { error: 'Den er allerede vist i spillet' });
    try {
      const msg = await importListing(l);
      // import.js wrote the file; take its entry and keep the in-memory order (a new one goes last).
      const saved = JSON.parse(fs.readFileSync(QUESTIONS, 'utf8')).find(q => q.id === l.id);
      const at = questions.findIndex(q => q.id === l.id);
      if (at > -1) questions[at] = saved; else questions.push(saved);
      saveQuestions(); broadcast();
      return send(res, 200, { ok: true, message: msg, total: questions.length });
    } catch (e) { return send(res, 502, { error: 'Billederne kunne ikke hentes: ' + e.message }); }
  }

  // The whole list as one file, photos included. Import adds to the list, or with replace=1 swaps out the items not shown yet.
  if (req.method === 'GET' && p === '/api/host/export') {
    let file; try { file = pack(questions); } catch { return send(res, 500, { error: 'Et billede mangler i quiz-mappen, så listen kan ikke eksporteres' }); }
    res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
    return res.end(file);
  }
  if (req.method === 'POST' && p === '/api/host/import') {
    const file = await readRaw(req, LIST_MAX);
    try {
      const list = unpack(file), keep = url.searchParams.get('replace') ? questions.slice(0, played()) : questions, have = new Set(keep.map(q => q.id));
      const fresh = list.filter(({ item }) => !have.has(item.id) && have.add(item.id));
      fresh.forEach(x => savePhotos(x.files)); // photos first: if one fails, the list is untouched
      questions.splice(0, questions.length, ...keep, ...fresh.map(x => x.item));
      saveQuestions(); broadcast();
      return send(res, 200, { ok: true, added: fresh.length, skipped: list.length - fresh.length });
    } catch (e) { return send(res, 400, { error: e.message }); }
  }

  if (req.method === 'POST' && p.startsWith('/api/host/')) {
    const action = p.slice('/api/host/'.length);
    if (action === 'next' && (phase === 'lobby' || phase === 'reveal')) startQuestion();
    else if (action === 'reveal') reveal();
    else if (action === 'pause') pausedAt ? resume() : pause();
    else if (action === 'unpic') { // the host takes down a photo; the player falls back to letters
      const pl = [...players.values()].find(x => String(x.pid) === url.searchParams.get('pid'));
      if (pl && pl.photo) { pl.photo = null; pl.av = null; broadcast(); }
    } else if (action === 'kick') { // the host removes a player; their phone goes back to the name screen
      const id = [...players].find(([, x]) => String(x.pid) === url.searchParams.get('pid'))?.[0];
      if (id) { players.delete(id); results = results.filter(r => String(r.pid) !== url.searchParams.get('pid')); settle(); broadcast(); }
    }
    return send(res, 200, { ok: true });
  }

  if (p === '/' ) return serveFile(res, PUBLIC_DIR, 'player.html');
  if (p === '/host') return serveFile(res, PUBLIC_DIR, 'host.html');
  if (p === '/varer') return serveFile(res, PUBLIC_DIR, 'varer.html');
  if (p.startsWith('/quiz/')) return serveFile(res, QUIZ_DIR, decodeURIComponent(p.slice(6)));
  serveFile(res, PUBLIC_DIR, decodeURIComponent(p)); // base.css, icons.js, fonts, manifest, sw.js, app icons
});

setInterval(() => { for (const res of clients) res.write(': ping\n\n'); }, 15000).unref();

if (process.argv[2] === '--test') {
  const assert = require('assert');
  assert.equal(score(500, 500), 1000);
  assert.ok(isJpeg(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0xff, 0xd9])) && !isJpeg(Buffer.from('<svg onload=alert(1)>')));
  assert.equal(score(250, 500), 250);
  assert.equal(score(750, 500), 250);
  assert.equal(score(550, 500), 810);
  assert.equal(score(2000, 500), 0);
  assert.equal(timeBonus(810, 60000, 120000), 50);
  assert.equal(timeBonus(810, 120000, 120000), 100);
  assert.equal(timeBonus(0, 120000, 120000), 0); // a wild guess gets nothing for being fast
  assert.equal(timeBonus(810, -5, 120000), 0);
  assert.deepEqual([0, 1, 2, 3, 4, 9].map(streakBonus), [0, 0, 50, 100, 150, 150]);
  assert.deepEqual([0, 4, 5, 6, 8, 15, 40].map(goldBonus), [0, 0, 50, 60, 80, 150, 150]);
  assert.equal(maskPrice('Pris: 375.000 kr', 375000), 'Pris: \u2588\u2588\u2588 kr');
  assert.equal(maskPrice('Pris ex moms 1.599.999 DKK\n52.500 km', 1599999), 'Pris ex moms \u2588\u2588\u2588 DKK\n52.500 km');
  const H = '\u2588\u2588\u2588';
  assert.equal(maskPrice('Pris ide: 40.000kr,- ', 40000), `Pris ide: ${H}kr,- `);
  assert.equal(maskPrice('Sælges for 40k, fast pris', 40000), `Sælges for ${H}, fast pris`);
  assert.equal(maskPrice('Pris 40 t.kr. eller bud', 40000), `Pris ${H} eller bud`);
  assert.equal(maskPrice('Hus til 1,4 mio', 1395000), `Hus til ${H}`);
  assert.equal(maskPrice('Pris: 39.500 kr', 40000), `Pris: ${H} kr`);
  assert.equal(maskPrice('Fra 2002, service 5.500 kr. ekstra', 149500), 'Fra 2002, service 5.500 kr. ekstra');
  assert.equal(maskPrice('Fra 50kr.', 50), `Fra ${H}kr.`);
  assert.equal(maskPrice('Hus på 177 km2', 1395000), 'Hus på 177 km2');
  console.log('score ok');
} else {
  server.listen(PORT, () => {
    console.log(`\n  ${questions.length} spørgsmål indlæst`);
    console.log(`  Storskærm (åbn på din computer):  http://localhost:${PORT}/host?key=${HOST_KEY}`);
    console.log(`  Deltagere joiner på:              ${joinUrl}\n`);
  });
}
