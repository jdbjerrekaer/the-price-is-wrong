// The game as a website, with nothing to install. The host's tab runs the real server.js and import.js; phones open the
// same page with a room code (#code) and talk to that tab directly over WebRTC. The pages in public/ are used as they are.
// Only the first handshake goes through others: PeerJS' public service (room code, IP addresses) and Google's address lookup.
// PeerJS' default relay servers are left out: their names no longer resolve, and this way nothing but the two ends carries the game.
const PEER_OPTIONS = { config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] } };
const BASE = new URL('..', location.href.split('#')[0]).href;
const $ = s => document.querySelector(s), later = (ms, f) => setTimeout(f, ms);
const PEER = 'the-price-is-wrong-', room = location.hash.slice(1).toLowerCase();
const PING_MS = 4000, PHONE_LOST_MS = 12000, HOST_LOST_MS = 30000, TRY_MS = 15000;

// ---------- Shared by both sides: put a game page on top of `net` instead of a real network ----------
// net.request(method, url, headers, body) -> { status, type, body }, net.stream(url, onChunk) -> close()
// Listing photos get a blank picture with their path behind the #; the observer below swaps in the real one, so the path never goes to a web server.
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7#';
const local = text => text.replaceAll('"/quiz/', `"${BLANK}/quiz/`);
function wire(win, net) {
  win.fetch = async (url, o = {}) => {
    const body = o.body?.arrayBuffer ? await o.body.arrayBuffer() : o.body;
    const r = await net.request(o.method || 'GET', url, Object.fromEntries(Object.entries(o.headers || {}).map(([k, v]) => [k.toLowerCase(), v])), body);
    return new win.Response(typeof r.body === 'string' ? local(r.body) : r.body, { status: r.status, headers: { 'Content-Type': r.type || '' } });
  };
  win.EventSource = class {
    readyState = 0; named = {};
    constructor(url) {
      net.stream(url, {
        open: () => { this.readyState = 1; this.onopen?.(); },
        lost: () => { this.readyState = 0; this.onerror?.(); },
        // A moment later, so the answer to a bid is drawn before the new state it caused.
        chunk: m => later(20, () => { const [, name, data] = /^(?:event: (\w+)\n)?data: (.*)/.exec(m) || []; if (data) (name ? this.named[name] : this.onmessage)?.({ data: local(data) }); }),
      });
    }
    addEventListener(name, f) { this.named[name] = f; }
  };
  Object.defineProperty(win.navigator, 'serviceWorker', { configurable: true, value: { register() {} } });
}
const photos = new Map(); // path -> promise of a blob address
function watchPhotos(doc, net) {
  const load = path => {
    if (!photos.has(path)) photos.set(path, net.request('GET', path, {}).then(r => { if (r.status !== 200) throw 0; return URL.createObjectURL(new Blob([r.body], { type: r.type })); }).catch(() => { photos.delete(path); throw 0; }));
    return photos.get(path);
  };
  const fill = (img, tries = 0) => {
    const src = img.getAttribute('src') || '', path = src.startsWith(BLANK) ? src.slice(BLANK.length) : '';
    if (path) load(path).then(url => { if (img.getAttribute('src') === src) img.src = url; }, () => { if (tries < 5) later(2000, () => img.isConnected && fill(img, tries + 1)); });
  };
  new MutationObserver(ms => ms.forEach(m => m.type === 'attributes' ? m.target.tagName === 'IMG' && fill(m.target)
    : m.addedNodes.forEach(n => { if (n.nodeType === 1) (n.tagName === 'IMG' ? [n] : n.querySelectorAll('img')).forEach(i => fill(i)); })))
    .observe(doc, { childList: true, subtree: true, attributeFilter: ['src'] });
}
const page = async file => {
  const r = await fetch(`${BASE}public/${file}`, { cache: 'no-cache' }); if (!r.ok) throw new Error(file);
  return (await r.text()).replace(/(src|href)="\/(?=[\w-]+[./])/g, `$1="${BASE}public/`).replace(/<link rel="manifest"[^>]*>/, '') // the manifest would install the wrong address
    .replace(/<script src="[^"]*shared\.js"><\/script>/, `$&<script>avatar = (draw => (...a) => draw(...a).replace('"/pic/', '"${BLANK}/pic/'))(avatar)<\/script>`); // players' own photos, same trick as the listings
};

// ---------- The big screen: a stand-in for Node, then server.js itself ----------
const utf8 = new TextDecoder();
class Buf extends Uint8Array { // the few Buffer calls server.js and import.js make
  static from(x, enc) {
    if (typeof x !== 'string') return new Buf(x);
    if (enc !== 'base64') return new Buf(new TextEncoder().encode(x).buffer);
    let s; try { s = atob(x); } catch { return new Buf(0); }
    const b = new Buf(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return b;
  }
  static concat(parts) { const b = new Buf(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { b.set(p, at); at += p.length; } return b; }
  toString(enc) {
    if (enc === 'hex') return Array.from(this, x => x.toString(16).padStart(2, '0')).join('');
    if (enc !== 'base64') return utf8.decode(this);
    let s = ''; for (let i = 0; i < this.length; i += 0x8000) s += String.fromCharCode.apply(null, this.subarray(i, i + 0x8000));
    return btoa(s);
  }
}
const KEY = crypto.randomUUID();
let handle;
async function startServer() {
  const [server, imports] = await Promise.all(['server.js', 'import.js'].map(async f => { const r = await fetch(BASE + f, { cache: 'no-cache' }); if (!r.ok) throw new Error(f); return r.text(); }));
  const files = new Map([['/quiz/questions.json', Buf.from('[]')], ['/quiz/.hostkey', Buf.from(KEY)]]); // memory only
  const read = (p, enc) => { if (!files.has(p)) throw new Error('ENOENT ' + p); const b = files.get(p); return enc ? b.toString(enc) : b; };
  const mods = {
    http: { createServer: h => (handle = h, { listen() {} }) },
    fs: { readFileSync: read, existsSync: p => files.has(p), mkdirSync() {}, writeFileSync: (p, d) => files.set(p, Buf.from(d)), readFile: (p, cb) => { let b; try { b = read(p); } catch (e) { return cb(e); } cb(null, b); } },
    path: { join: (...a) => a.join('/').replace(/\/+/g, '/'), normalize: p => new URL(p, 'http://x/').pathname, dirname: p => p.slice(0, p.lastIndexOf('/')), basename: p => p.slice(p.lastIndexOf('/') + 1), extname: p => /\.\w+$/.exec(p)?.[0] || '' },
    os: { networkInterfaces: () => ({}) },
    crypto: { randomUUID: () => crypto.randomUUID(), randomBytes: n => Buf.from(crypto.getRandomValues(new Uint8Array(n))) },
    zlib: { gunzipSync: b => b, gzipSync: s => Buf.from(s) }, // the browser's own gzip is async, so host.request does it around the call
  };
  const run = (code, module = {}) => { new Function('require', 'module', 'process', '__dirname', 'Buffer', 'setInterval', code)(m => mods[m], module, { env: {}, argv: [] }, '', Buf, () => ({ unref() {} })); return module.exports; };
  mods['./import.js'] = run(imports);
  run(server);
}
// One request to server.js. `end` runs at once, so an answer leaves before the broadcast that follows it. Returns what to call when the client goes.
function ask(method, url, headers, body, { write, end }) {
  let status = 200, type = '', gone, over;
  const data = body == null ? null : Buf.from(body);
  const done = b => { if (over) return; over = true; end({ status, type, body: b }); };
  const req = { method, url, headers, destroy() {}, on(ev, f) { if (ev === 'data' && data) f(data); if (ev === 'end') f(); if (ev === 'close') gone = f; } };
  handle(req, { writeHead: (c, h) => { status = c; type = h?.['Content-Type'] || ''; }, write, end: done }).catch(e => { console.error(e); status = 500; done('{}'); });
  return () => gone?.();
}
const pipe = (bytes, stream) => new Response(new Blob([bytes]).stream().pipeThrough(stream));
const UNPACKED_MAX = 400e6; // import.js allows the same
async function gunzip(bytes) {
  const parts = [], reader = pipe(bytes, new DecompressionStream('gzip')).body.getReader(); let n = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) return Buf.concat(parts); parts.push(value); if ((n += value.length) > UNPACKED_MAX) { reader.cancel(); throw new Error('too big'); } }
}
let joinUrl = '', frameStreams = [];
const withUrl = m => m.replace(/"joinUrl":"[^"]*"/, () => `"joinUrl":${JSON.stringify(joinUrl)}`);
const host = {
  async request(method, url, headers, body) {
    if (url.startsWith('/api/host/import')) body = await gunzip(body).catch(() => ''); // not gzip: import.js refuses it in its own words
    const r = await new Promise(end => ask(method, url, headers, body, { end }));
    if (url.startsWith('/api/host/export') && r.status === 200) r.body = await pipe(r.body, new CompressionStream('gzip')).arrayBuffer();
    return r;
  },
  stream(url, { open, chunk }) { later(0, open); frameStreams.push(ask('GET', url, {}, null, { write: m => chunk(withUrl(m)), end() {} })); },
};
// Phones may only use what the phone page uses: no host calls, and from quiz/ only photos, never the list with the prices.
const allowed = (m, u) => m === 'GET' ? /^\/(events|quiz\/[a-z0-9-]+\/[\w-]+\.(jpg|png)|pic\/\d+(\?v=\w+)?)$/.test(u) : m === 'POST' && /^\/api\/(join|guess|avatar|photo|tap|poke|change)$/.test(u);
function servePhone(conn) {
  let heard = Date.now(), leave;
  const send = m => { if (conn.open) conn.send(m); };
  const drop = () => { clearInterval(check); leave?.(); leave = null; conn.close(); };
  const check = setInterval(() => { if (Date.now() - heard > HOST_LOST_MS) drop(); }, 5000);
  conn.on('close', drop); conn.on('error', drop);
  conn.on('data', m => {
    heard = Date.now();
    if (m?.ping) return send({ ping: 1 });
    if (typeof m?.url !== 'string' || !allowed(m.method, m.url)) return send({ id: m?.id, status: 403, body: '{}' });
    if (m.url === '/events') { leave?.(); leave = ask('GET', m.url, {}, null, { write: chunk => send({ chunk: withUrl(chunk) }), end() {} }); return; }
    ask(m.method, m.url, { 'x-player': m.player }, m.body, { end: r => send({ id: m.id, status: r.status, type: r.type, body: typeof r.body === 'string' ? r.body : r.body.slice().buffer }) });
  });
}
// Keeps the room open: phones that join late or come back after a lock need the handshake service again. Games in progress don't.
function openRoom(code) {
  return new Promise((done, fail) => {
    const giveUp = later(TRY_MS, () => { fail(new Error('Der er ikke forbindelse til nettet lige nu. Tjek internettet, og prøv igen.')); peer.destroy(); over = true; });
    let peer, over;
    const start = () => {
      if (over) return;
      const p = peer = new Peer(PEER + code, PEER_OPTIONS); let opened;
      p.on('open', () => { opened = true; clearTimeout(giveUp); done(); });
      p.on('connection', servePhone);
      p.on('disconnected', () => later(2000, () => { if (p !== peer || over) return; if (opened && !p.destroyed) { if (p.disconnected) p.reconnect(); } else { p.destroy(); start(); } }));
      p.on('error', e => console.warn('room:', e.type));
    };
    start();
  });
}
// Fetched once, ahead of the click that needs it. A failed fetch is forgotten, so the next click tries again.
const once = {};
const ahead = (key, get) => once[key] ??= get().catch(e => { delete once[key]; throw e; });
const server = () => ahead('server', startServer), pageOf = file => ahead(file, () => page(file));
const code = Array.from(crypto.getRandomValues(new Uint8Array(6)), x => 'abcdefghjkmnpqrstuvwxyz23456789'[x % 31]).join('');
const roomOpen = () => ahead('room', () => openRoom(code));
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;
// Puts a host page on top. It fades in over what was there, or with `quiet` loads out of sight.
async function show(file, quiet) {
  const html = await pageOf(file);
  if (file === 'host.html') await roomOpen(); // no QR code before phones can use it
  frameStreams.forEach(f => f()); frameStreams = [];
  const old = $('#tv'); old?.removeAttribute('id');
  const f = Object.assign(document.createElement('iframe'), { id: 'tv', className: 'tv', title: 'Storskærm', allow: 'fullscreen; autoplay' });
  window.wireFrame = win => {
    wire(win, host); watchPhotos(win.document, host);
    // The two host pages link to each other by address; here that means swapping the frame.
    win.document.addEventListener('click', e => { const to = /^\/(host|varer)\b/.exec(e.target.closest?.('a')?.getAttribute('href') || ''); if (to) { e.preventDefault(); show(to[1] + '.html').catch(err => { win.toast?.(err.message, false); win.scrollTo(0, 0); }); } });
  };
  f.srcdoc = html.replace("new URLSearchParams(location.search).get('key')", `'${KEY}'`)
    .replace("|\\/$/g, ''))}", "|\\/$/g, '')).replace('/', '/<wbr>')}") // the web address is long: one break, after the site's name
    .replace('</a> fra Marketplace', '</a>').replace('Rigtige annoncer fra Facebook Marketplace. ', '') // the list may be home-made
    .replace('<head>', '<head><script>parent.wireFrame(window)<\/script><style>.add { display: none !important; } .url { font-size: 1.6rem !important; white-space: nowrap; }</style>'); // the Facebook bookmark needs the local server to fetch photos
  if (file === 'varer.html') f.srcdoc = f.srcdoc.replace('</body>', () => $('#byHand').innerHTML + '</body>');
  f.style.opacity = 0; f.hidden = !!quiet;
  const loaded = new Promise(done => { f.onload = done; });
  document.body.append(f); await loaded;
  if (!quiet) { await f.animate({ opacity: [0, 1] }, { duration: CALM ? 0 : 280, easing: 'ease-out' }).finished; f.contentWindow.focus(); }
  f.style.opacity = ''; old?.remove();
}
// The "make a list" card grows into the form on the list page, and shrinks back again. The list page lies on top, see-through meanwhile.
async function morph(opening) {
  const f = $('#tv'), doc = f.contentDocument, start = $('#start'), card = $('#make').parentElement, form = doc.querySelector('#mine');
  start.hidden = f.hidden = false;
  if (!CALM) {
    start.inert = f.inert = true; f.style.opacity = '';
    const spot = (el, edge) => { const b = el.getBoundingClientRect(); return { left: `${b.x}px`, top: `${b.y}px`, width: `${b.width}px`, height: `${b.height}px`, boxShadow: `inset 0 0 0 1px rgb(255 255 255 / ${edge})` }; };
    const path = [spot(card, .08), spot(form, 0)], shape = Object.assign(document.createElement('div'), { className: 'shape' }), ease = 'cubic-bezier(0.32, 0.72, 0, 1)';
    start.before(shape); document.body.classList.add('morph'); doc.documentElement.classList.add('morph');
    const here = [start.firstElementChild, ...card.querySelectorAll(':scope > :not(button)'), $('#drop'), ...start.querySelectorAll('.note')];
    const there = [...form.parentElement.children].flatMap(el => el === form ? [...form.children] : el).concat(doc.querySelector('.go'));
    const out = els => els.map(el => el.animate({ opacity: [1, 0] }, { duration: 140, easing: 'ease-out', fill: 'both' }));
    const into = els => els.map((el, i) => el.animate({ opacity: [0, 1], transform: ['translateY(12px)', 'none'] }, { duration: 360, delay: 60 + Math.min(i, 12) * 13, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'both' }));
    const moves = [shape.animate(opening ? path : path.reverse(), { duration: 480, easing: ease, fill: 'both' }), ...out(opening ? here : there), ...into(opening ? there : here)];
    await Promise.all(moves.map(m => m.finished));
    document.body.classList.remove('morph'); doc.documentElement.classList.remove('morph'); moves.forEach(m => m.cancel()); shape.remove();
    start.inert = f.inert = false;
  }
  f.style.opacity = ''; start.hidden = opening; f.hidden = !opening;
  opening ? f.contentWindow.focus() : $('#make').focus({ focusVisible: false });
}
function hostSide() {
  $('#start').hidden = false;
  const input = $('#file'), drop = $('#drop'), make = $('#make');
  const label = { make: $('#makeLook span'), pick: $('#pick span') }, idle = { make: 'Lav en liste', pick: 'Vælg fil' };
  const busy = (which, text) => { input.disabled = make.disabled = !!which; for (const k in label) label[k].textContent = k === which ? text : idle[k]; };
  if (matchMedia('(hover: none)').matches) $('#hint').textContent = '';
  for (const ev of ['dragenter', 'dragover']) drop.addEventListener(ev, () => drop.classList.add('over'));
  for (const ev of ['dragleave', 'drop']) drop.addEventListener(ev, () => drop.classList.remove('over'));
  joinUrl = `${BASE}play/#${code}`;
  // The list page waits behind the start page, fully loaded, so the click only has to start the motion.
  const list = () => ahead('list', async () => {
    await Promise.all([server(), pageOf('varer.html')]); await show('varer.html', true);
    const f = $('#tv'); f.contentDocument.body.classList.add('fromstart'); await f.contentWindow.ready;
  });
  for (const get of [list, () => pageOf('host.html')]) get().catch(() => {}); // the click reports what still fails
  window.goHome = () => morph(false); // the list page's back button. The page is only hidden, so nothing on it is lost
  // `file`: a saved list. Without one, the Items page opens so the host can make a list.
  async function open(file) {
    const which = file ? 'pick' : 'make';
    $('#err').hidden = true;
    const slow = later(250, () => busy(which, file ? 'Læser listen…' : 'Åbner…')); input.disabled = make.disabled = true;
    const ready = () => { clearTimeout(slow); busy(); };
    try {
      if (!window.Peer || !window.RTCPeerConnection) throw new Error('Siden kunne ikke hente det hele. Tjek internettet, og genindlæs siden.');
      await Promise.all([list(), file && pageOf('host.html')]).catch(() => { throw new Error('Spillet kunne ikke hentes. Tjek internettet, og prøv igen.'); });
      const mine = $('#tv').contentWindow;
      if (file && mine.half()) throw new Error('Du er i gang med en vare på din liste. Føj den til listen først, eller ryd felterne.');
      roomOpen().catch(() => {}); // takes a second or so: under way while the list is made
      if (file) {
        const r = await host.request('POST', `/api/host/import?key=${KEY}`, {}, await file.arrayBuffer()), res = JSON.parse(r.body);
        if (!res.ok) throw new Error(`${res.error}. Vælg en fil, der ender på .quiz.`);
        if (!mine.idle()) { ready(); await mine.load(); mine.toast('Varerne fra filen er lagt til din liste.', true); await morph(true); } // the host already made items: show that they are mixed
        else { await show('host.html'); $('#start').hidden = true; ready(); }
      } else { ready(); await morph(true); }
      if (once.guard) return; once.guard = true;
      // The game lives in this tab, so closing it takes a confirmation (an empty list is no loss), and the computer stays awake.
      addEventListener('beforeunload', e => { if (!$('#tv')?.contentWindow.idle?.()) e.preventDefault(); });
      const awake = () => { if (!document.hidden) navigator.wakeLock?.request('screen').catch(() => {}); };
      awake(); document.addEventListener('visibilitychange', awake);
    } catch (e) { ready(); $('#err').textContent = e.message; $('#err').hidden = false; }
  }
  make.onclick = () => open();
  input.onchange = () => { const file = input.files[0]; input.value = ''; if (file) open(file); };
}

// ---------- The phone ----------
function phoneSide() {
  let conn = null, peer = null, live = false, started = false, heard = 0, nextId = 1, retry, attempt = 0, fails = 0, events = null;
  const waiting = new Map();
  const status = (title, text, button) => { if (started) return; $('#link').hidden = false; $('#linkTitle').textContent = title; $('#linkText').textContent = text; $('#retry').hidden = !button; $('#spin').hidden = !!button; };
  const net = {
    request: (method, url, headers, body) => new Promise((done, fail) => {
      if (!live) return fail(new Error('Ingen forbindelse'));
      const id = nextId++; waiting.set(id, { done, fail });
      conn.send({ id, method, url, player: headers['x-player'], body });
    }),
    stream(url, on) { events = on; if (live) { conn.send({ method: 'GET', url }); on.open(); } },
  };
  function connect() {
    clearTimeout(retry); peer?.destroy();
    const n = ++attempt, mine = f => (...a) => { if (n === attempt) f(...a); };
    const p = peer = new Peer(PEER_OPTIONS);
    const failed = mine(why => { attempt++; lost(); fails++; status(...{
      gone: ['Spillet er ikke åbent', 'Tjek, at storskærmen stadig er åben, og scan QR-koden på den igen.', true],
      offline: ['Ingen forbindelse', 'Telefonen er ikke på nettet lige nu.', true],
      blocked: ['Kan ikke nå storskærmen', 'Brug det samme wi-fi som storskærmen. Er der VPN på computeren eller telefonen, så slå det fra.', true],
    }[why]); retry = later(Math.min(10000, (started ? 1500 : 4000) * fails), connect); });
    const slow = later(TRY_MS, () => failed('blocked'));
    p.on('error', mine(e => { clearTimeout(slow); failed(e.type === 'peer-unavailable' ? 'gone' : ['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type) ? 'offline' : 'blocked'); }));
    p.on('open', mine(() => {
      const c = p.connect(PEER + room, { reliable: true });
      c.on('open', mine(() => { clearTimeout(slow); conn = c; live = true; fails = 0; heard = Date.now(); up(); }));
      c.on('data', mine(m => {
        heard = Date.now();
        if (m.chunk) return events?.chunk(m.chunk);
        const w = waiting.get(m.id); waiting.delete(m.id); w?.done(m);
      }));
      c.on('close', mine(() => failed('gone')));
      c.on('error', mine(() => failed('blocked')));
    }));
  }
  function lost() { live = false; conn = null; for (const w of waiting.values()) w.fail(new Error('Forbindelsen røg')); waiting.clear(); events?.lost(); }
  async function up() {
    if (started) { conn.send({ method: 'GET', url: '/events' }); events?.open(); return; }
    let html; try { html = await page('player.html'); } catch { return status('Ingen forbindelse', 'Telefonen er ikke på nettet lige nu.', true); }
    if (!live || started) return;
    started = true;
    // Written into this page, not a frame: only the top page gets the notch insets and the right height on a phone.
    // "Add to home screen" would open a new player without this game, so that tip goes.
    document.open(); wire(window, net); watchPhotos(document, net);
    document.write(html.replace('</head>', '<style>.install { display: none !important; }</style></head>')); document.close();
    // Set up here because document.open clears what was there before.
    document.addEventListener('visibilitychange', wake);
    addEventListener('hashchange', newCode);
    setInterval(check, PING_MS);
  }
  // A locked phone drops the line without a word, so both ends ping.
  const check = () => { if (!live) return; if (Date.now() - heard > PHONE_LOST_MS) { attempt++; lost(); connect(); } else conn.send({ ping: 1 }); };
  const wake = () => { if (!document.hidden) live ? check() : connect(); };
  $('#retry').onclick = () => { status('Finder storskærmen…', ''); connect(); };
  status('Finder storskærmen…', '');
  if (!window.Peer || !window.RTCPeerConnection) return status('Ingen forbindelse', 'Siden kunne ikke hente det hele. Genindlæs den.', false);
  connect();
}
function newCode() { location.reload(); } // a new QR code opened in the same tab
addEventListener('hashchange', newCode);
// A phone locks itself, and the game lives in this tab, so a phone can't be the big screen. Tablets can.
const ON_PHONE = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600;
function sendToComputer() {
  $('#onPhone').hidden = false;
  const url = BASE + 'play/', b = $('#share');
  b.onclick = async () => {
    if (navigator.share) return navigator.share({ title: 'The Price Is Wrong', url }).catch(() => {}); // closing the share sheet is no error
    const ok = await navigator.clipboard.writeText(url).then(() => true, () => false); b.firstElementChild.textContent = ok ? 'Linket er kopieret' : 'Kopiér linket fra adresselinjen';
  };
}
/^[a-z0-9]{6}$/.test(room) ? phoneSide() : ON_PHONE ? sendToComputer() : hostSide();
