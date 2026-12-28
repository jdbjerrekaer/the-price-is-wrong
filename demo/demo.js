// The demo for GitHub Pages: runs the real server.js in the browser, with mock players on fixed bids.
// server.js, host.html and player.html are used as they are; this file only stands in for Node, the network and the other players.
const BASE = new URL('.', location.href).href, HOSTKEY = 'demo';
const $ = s => document.querySelector(s), later = (ms, f) => setTimeout(f, ms), sleep = ms => new Promise(f => later(ms, f));

// ---------- Node stand-in ----------
let handle;
function runServer(code, items) {
  const files = { 'questions.json': JSON.stringify(items), 'settings.json': '{"seconds":120}', '.hostkey': HOSTKEY };
  const mods = {
    http: { createServer: h => (handle = h, { listen() {} }) },
    fs: { readFileSync: p => { const f = p.split('/').pop(); if (!(f in files)) throw new Error('ENOENT ' + f); return files[f]; }, existsSync: () => true, mkdirSync() {}, writeFileSync() {} },
    path: { join: (...a) => a.join('/') },
    os: { networkInterfaces: () => ({}) },
    crypto: { randomUUID: () => Math.random().toString(36).slice(2), randomBytes: () => ({ toString: () => 'demo' }) },
    './import.js': {},
  };
  new Function('require', 'process', '__dirname', 'setInterval', code)(m => mods[m], { env: {}, argv: [] }, '', () => ({ unref() {} }));
}
// One request to server.js. onWrite gets each server-sent event and keeps the request open; onClose gets the function that ends it.
const request = (method, url, body, onWrite, onClose) => new Promise(done => {
  let status = 200;
  const req = { method, url, headers: {}, on: (ev, f) => { if (ev === 'data' && body) f(body); if (ev === 'end') f(); if (ev === 'close') onClose?.(f); }, destroy() {} };
  handle(req, { writeHead: c => { status = c; }, write: onWrite, end: text => done({ status, text }) });
});
const post = async (url, body) => { const r = await request('POST', url, JSON.stringify(body || {})); return { status: r.status, ...JSON.parse(r.text) }; };
// Photos live in demo/items/, and the QR code opens the website version's phone page (play/), which joins this tab by its room code.
const code = Array.from(crypto.getRandomValues(new Uint8Array(6)), x => 'abcdefghjkmnpqrstuvwxyz23456789'[x % 31]).join('');
const withUrl = msg => msg.replace(/"joinUrl":"[^"]*"/, `"joinUrl":"${BASE}play/#${code}"`);
const local = msg => withUrl(msg).replaceAll('"/quiz/', `"${BASE}demo/items/`);
const NO_PHOTO = '{"error":"Fotos virker kun i det rigtige spil"}'; // the server would have to serve the photo back

// Called by each frame before its own scripts run.
window.wire = win => {
  win.fetch = async (url, o = {}) => {
    if (url === '/api/photo') return new win.Response(NO_PHOTO, { status: 400 });
    if (url === '/api/tap' && !JSON.parse(o.body).hit) later(1500, party); // a miss ends the try-out, once its message has been read
    const r = await request(o.method || 'GET', url, o.body);
    if (url === '/api/join' && r.status === 200) mine = JSON.parse(r.text).pid;
    return new win.Response(r.text, { status: r.status });
  };
  win.EventSource = class {
    readyState = 1; named = {};
    constructor(url) { later(0, () => { this.onopen?.(); request('GET', url, null, m => later(0, () => this.take(local(m)))); }); }
    addEventListener(name, f) { this.named[name] = f; }
    take(m) { const [, name, data] = /^(?:event: (\w+)\n)?data: (.*)/.exec(m); (name ? this.named[name] : this.onmessage)?.({ data }); }
  };
  Object.defineProperty(win.navigator, 'serviceWorker', { value: { register() {} } });
};
async function frame(id, file) {
  let html = await (await fetch('public/' + file, { cache: 'no-cache' })).text();
  html = html.replace(/(src|href)="\/(?=[\w-]+[./])/g, `$1="${BASE}public/`)
    .replace("new URLSearchParams(location.search).get('key')", `'${HOSTKEY}'`)
    .replace("|\\/$/g, ''))}", "|\\/$/g, '')).replace('/', '/<wbr>')}").replace('</head>', '<style>.url { font-size: 1.6rem !important; white-space: nowrap; }</style></head>') // the web address is long: one break, after the site's name, as in play.js
    .replace('<head>', '<head><script>parent.wire(window)<\/script>');
  $(id).srcdoc = html;
}

// ---------- Real phones that scan the QR code ----------
// The other end is phoneSide() in play/play.js: keep the messages the same.
function openRoom() {
  const lib = Object.assign(document.createElement('script'), { src: 'https://unpkg.com/peerjs@1.5.5/dist/peerjs.min.js', integrity: 'sha384-x0YgkOr/3UOZP2CRDxGW9e0Q+2Qjyr3uJrm4xU32Y7ZCNAo7Cc7bjhrZMi/dwczu', crossOrigin: 'anonymous' });
  lib.onload = () => {
    const peer = new Peer('the-price-is-wrong-' + code, { config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] } });
    peer.on('connection', servePhone);
    peer.on('disconnected', () => later(2000, () => { if (peer.disconnected && !peer.destroyed) peer.reconnect(); })); // phones that join later need the handshake service again
    peer.on('error', e => console.warn('room:', e.type));
  };
  document.head.append(lib);
}
function servePhone(conn) {
  let heard = Date.now(), leave;
  const send = m => { if (conn.open) conn.send(m); };
  const drop = () => { clearInterval(check); leave?.(); leave = null; conn.close(); };
  const check = setInterval(() => { if (Date.now() - heard > 30000) drop(); }, 5000); // a locked phone goes silent
  conn.on('close', drop); conn.on('error', drop);
  conn.on('data', async m => {
    heard = Date.now();
    if (m?.ping) return send({ ping: 1 });
    const { id, method, url, body } = m || {}, answer = (status, type, b) => send({ id, status, type, body: b });
    if (method === 'GET' && url === '/events') { leave?.(); request('GET', url, null, chunk => send({ chunk: withUrl(chunk) }), f => { leave = f; }); return; }
    const photo = method === 'GET' && /^\/quiz\/([\w-]+\.jpg)$/.exec(url);
    if (photo) { const r = await fetch(`${BASE}demo/items/${photo[1]}`).catch(() => null); return r?.ok ? answer(200, 'image/jpeg', await r.arrayBuffer()) : answer(404, '', ''); }
    if (method === 'POST' && url === '/api/photo') return answer(400, 'application/json', NO_PHOTO);
    if (method !== 'POST' || !/^\/api\/(join|guess|avatar|tap|poke|change)$/.test(url)) return answer(403, '', '{}'); // only what the phone page uses, never the host's calls
    const r = await request(method, url, body); answer(r.status, 'application/json', r.text);
  });
}

// ---------- Mock players ----------
// bids: one per item in items.json. at: seconds into the round. Freja waits for the visitor, so there is time for the mini game.
const BOTS = [
  { name: 'Mads', av: 'd:3', bids: [1200, 19000, 155000], at: 4 },
  { name: 'Sofie', av: 'd:5', bids: [700, 12000, 95000], at: 7, hits: 7 },
  { name: 'Anna', av: 'd:1', bids: [1000, 15500, 120000], at: 10 },
  { name: 'Jonas', av: 'd:7', bids: [1800, 26000, 210000], at: 14 },
  { name: 'Freja', av: 'd:9', bids: [400, 8000, 60000], after: 12 },
];
let S, mine, qi = -1, visitorBid = false; // mine: the player on this page's own phone
async function bid(b, item) {
  if (S.phase !== 'question' || S.qi !== item) return;
  const r = await post('/api/guess', { id: b.id, guess: b.bids[item] });
  if (r.status === 409) later(1000, () => bid(b, item)); // paused
}
async function hammer(b, left) {
  if (!left || S.phase === 'final') return;
  await post('/api/tap', { id: b.id, hit: true, streak: b.hits - left + 1 });
  later(1700, () => hammer(b, left - 1));
}
const visitor = () => S.players.find(p => p.pid === mine);
const humanBid = () => S.answered.some(pid => !BOTS.some(b => b.pid === pid));
function onState() {
  const v = visitor();
  if (S.phase === 'question' && S.qi !== qi) {
    qi = S.qi; visitorBid = false;
    for (const b of BOTS) { if (b.at) later(b.at * 1000, () => bid(b, S.qi)); if (b.hits) later(3000, () => hammer(b, b.hits)); }
  }
  if (S.phase === 'question' && !visitorBid && (!v || humanBid())) { visitorBid = true; for (const b of BOTS) if (b.after) later(b.after * 1000, () => bid(b, S.qi)); }
  guide(v);
}

// ---------- The page around the two screens ----------
const LABEL = { 'Start spillet': 'Start the game', 'Vis prisen': 'Show the price now', 'Se stillingen': 'See the standings', 'Næste vare': 'Next item', 'Se vinderen': 'See the winner' };
const action = () => $('#tv').contentDocument?.querySelector('#action');
function guide(v = visitor()) {
  // No start before the visitor and all the friends are in. Space obeys the button too.
  const act = action(), lock = !friends;
  if (act && S.phase === 'lobby' && act.disabled !== lock) act.disabled = lock; // only on change, or the observer below loops
  const done = v && S.answered.includes(v.pid), here = BOTS.filter(b => b.pid).length;
  say(...!v ? ['What is your name?', 'Type it on the phone, then press Deltag (join).']
    : !v.av ? [`Hi ${v.name}! Pick a face`, 'Choose one or keep yours, then press Fortsæt (continue).']
    : solo() ? ['Now try the hammer game', 'Hit it when the needle is in the gold. You play it while the others bid.']
    : S.phase === 'lobby' ? (friends ? ['Everyone is here', 'You bid on the phone here. Or scan the code and join with your own.'] : ['Okay, now we add some friends to play with', here ? `${BOTS[here - 1].name} joined` : 'They join on the big screen'])
    : S.phase === 'question' ? (S.allIn ? ['Everyone has bid', 'The price shows in 5 seconds.'] : done ? ['Your bid is in', 'Play the hammer game while the others think.'] : ['What does it cost?', 'Type your bid on the phone, then press Byd (bid).'])
    : S.phase === 'reveal' ? (act?.textContent.trim() === 'Se stillingen' ? ['That is the price', 'The closest bids score most.'] : ['The score so far', 'Ready for the next step?']) : ['That was the game', 'Want another go?']);
  // Same button as the big screen's own, in English and large enough to tap.
  const label = solo() ? (v?.av ? 'Next' : '') : S.phase === 'final' ? 'Play again' : S.phase === 'lobby' && !friends ? '' : LABEL[act?.textContent.trim()];
  $('#go').textContent = label || ''; $('#go').hidden = !label; $('#go').classList.toggle('quiet', S.phase === 'question');
}
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, OUT = 'cubic-bezier(0.23, 1, 0.32, 1)', INOUT = 'cubic-bezier(0.77, 0, 0.175, 1)';
const rise = (el, from, o) => el.animate([{ opacity: 0, transform: calm ? 'none' : from }, { opacity: 1, transform: 'none' }], { duration: 300, easing: OUT, fill: 'backwards', ...o });
function say(step, sub) {
  $('#sub').textContent = sub;
  if ($('#step').textContent !== step) { $('#step').textContent = step; rise($('.say'), 'translateY(8px)'); }
}

// ---------- Onboarding: the phone alone in the middle, then the big screen, then the friends ----------
const solo = () => document.body.classList.contains('solo');
let friends = false;
async function party() {
  if (!solo()) return; // Next and a miss can both ask for it, and misses later in the game too
  const phone = $('.phone'), a = phone.getBoundingClientRect();
  document.body.classList.remove('solo'); openRoom(); scrollTo(0, 0); guide();
  const b = phone.getBoundingClientRect();
  if (!calm) phone.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width})` }, { transform: 'none' }], { duration: 900, easing: INOUT });
  rise($('.tv'), 'translateY(24px) scale(.96)', { duration: 700, delay: 500 });
  rise($('.guide'), 'translateY(12px)', { duration: 500, delay: 700 });
  rise($('header p'), 'none', { duration: 500, delay: 700 });
  await sleep(1700);
  for (const b of BOTS) { Object.assign(b, await post('/api/join', { name: b.name })); await post('/api/avatar', { id: b.id, av: b.av }); await sleep(950); }
  friends = true; guide();
}
// Each new player bursts up big, lands in the row and throws confetti in their own colour, while the others slide aside.
function popIn(box) {
  const at = new Map(), d = box.ownerDocument;
  new MutationObserver(ms => {
    const chips = [...box.querySelectorAll('.chip')], fresh = new Set(ms.flatMap(m => [...m.addedNodes]));
    for (const el of chips) {
      const old = at.get(el.dataset.pid), x = el.offsetLeft, y = el.offsetTop; at.set(el.dataset.pid, [x, y]);
      if (calm || solo()) continue;
      if (fresh.has(el)) {
        el.style.zIndex = 1;
        el.animate([{ opacity: 0, transform: 'translateY(36px) scale(.2) rotate(-14deg)' }, { opacity: 1, transform: 'translateY(-12px) scale(1.8) rotate(5deg)', offset: .35 }, { transform: 'scale(.88) rotate(-2deg)', offset: .62 }, { transform: 'scale(1.07)', offset: .82 }, { transform: 'none' }], { duration: 800, easing: 'ease-out' }).onfinish = () => { el.style.zIndex = ''; };
        later(280, () => el.isConnected && burst(el));
      } else if (old && (old[0] !== x || old[1] !== y)) el.animate([{ transform: `translate(${old[0] - x}px, ${old[1] - y}px)` }, { transform: 'none' }], { duration: 450, easing: OUT });
    }
    if (!calm && !solo()) d.querySelector('#count b')?.animate([{ transform: 'scale(1.7)' }, { transform: 'none' }], { duration: 450, easing: OUT });
  }).observe(box, { childList: true });
}
function burst(el) {
  const d = el.ownerDocument, r = el.getBoundingClientRect(), h = getComputedStyle(el.querySelector('.av')).getPropertyValue('--h');
  for (let i = 0; i < 16; i++) {
    const p = d.createElement('i'), a = (i + Math.random() * .6) / 16 * Math.PI * 2, far = 1 + Math.random() * .5, size = 6 + i % 3 * 3;
    p.style.cssText = `position:fixed;left:${r.left + r.width / 2}px;top:${r.top + r.height / 2}px;width:${size}px;height:${size}px;border-radius:${i % 2 ? '50%' : '2px'};background:hsl(${h} 75% ${60 + i % 3 * 10}%);pointer-events:none`;
    d.body.append(p);
    p.animate([{ transform: 'translate(-50%, -50%) scale(.4)' }, { opacity: 1, offset: .5 }, { opacity: 0, transform: `translate(${Math.cos(a) * 130 * far}px, ${Math.sin(a) * 75 * far}px) rotate(${i * 50}deg)` }], { duration: 700, easing: OUT }).onfinish = () => p.remove();
  }
}
$('#go').onclick = () => { if (solo()) return party(); if (S.phase === 'final') return location.reload(); action().click(); later(50, guide); };
// Both screens keep their real size and are scaled to fit.
new ResizeObserver(es => es.forEach(({ target: t, contentRect: r }) => { t.firstElementChild.style.scale = r.width / t.firstElementChild.offsetWidth; })).observe($('.tv'));
new ResizeObserver(es => es.forEach(({ target: t, contentRect: r }) => { t.firstElementChild.style.scale = r.width / t.firstElementChild.offsetWidth; })).observe($('.phone'));

(async () => {
  // A reload is a new game, so forget the last visitor.
  for (const k of ['quizMe', 'quizPicked']) localStorage.removeItem(k);
  for (const k of Object.keys(sessionStorage)) if (/^(bid|chg)\d/.test(k)) sessionStorage.removeItem(k);
  const [code, items] = await Promise.all([fetch('server.js', { cache: 'no-cache' }).then(r => r.text()), fetch('demo/items/items.json', { cache: 'no-cache' }).then(r => r.json())]);
  runServer(code, items);
  request('GET', '/events', null, m => { if (m.startsWith('data:')) { S = JSON.parse(m.slice(6)); later(60, onState); } }); // after the big screen has drawn its button
  // Put the caret in the name field. Not on touch screens: the keyboard would cover the guide.
  $('#phone').onload = () => { document.body.classList.add('ready'); if (matchMedia('(hover: hover)').matches) $('#phone').contentDocument.querySelector('#name')?.focus({ preventScroll: true }); };
  $('#tv').onload = () => {
    const d = $('#tv').contentDocument; d.head.insertAdjacentHTML('beforeend', '<style>a[href*="varer"] { pointer-events: none; text-decoration: none !important; } .chips { overflow: visible; } #count b { display: inline-block; }</style>'); // the item list needs the real server; a popping name must not be cut off
    popIn(d.querySelector('#chips'));
    new MutationObserver(() => guide()).observe(d.querySelector('#action'), { childList: true, subtree: true, characterData: true, attributeFilter: ['disabled'] }); guide();
  };
  await Promise.all([frame('#tv', 'host.html'), frame('#phone', 'player.html')]);
})();
