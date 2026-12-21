// The demo for GitHub Pages: runs the real server.js in the browser, with mock players on fixed bids.
// server.js, host.html and player.html are used as they are; this file only stands in for Node, the network and the other players.
const BASE = new URL('.', location.href).href, HOSTKEY = 'demo';
const $ = s => document.querySelector(s), later = (ms, f) => setTimeout(f, ms);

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
// One request to server.js. onWrite gets each server-sent event and keeps the request open.
const request = (method, url, body, onWrite) => new Promise(done => {
  let status = 200;
  const req = { method, url, headers: {}, on: (ev, f) => { if (ev === 'data' && body) f(body); if (ev === 'end') f(); }, destroy() {} };
  handle(req, { writeHead: c => { status = c; }, write: onWrite, end: text => done({ status, text }) });
});
const post = async (url, body) => { const r = await request('POST', url, JSON.stringify(body || {})); return { status: r.status, ...JSON.parse(r.text) }; };
// Photos live in demo/items/, and the QR code opens this page.
const local = msg => msg.replaceAll('"/quiz/', `"${BASE}demo/items/`).replace(/"joinUrl":"[^"]*"/, `"joinUrl":"${BASE}"`);

// Called by each frame before its own scripts run.
window.wire = win => {
  win.fetch = async (url, o = {}) => {
    if (url === '/api/photo') return new win.Response('{"error":"Fotos virker kun i det rigtige spil"}', { status: 400 }); // the server would have to serve the photo back
    const r = await request(o.method || 'GET', url, o.body);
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
  let html = await (await fetch('public/' + file)).text();
  html = html.replace(/(src|href)="\/(?=[\w-]+[./])/g, `$1="${BASE}public/`)
    .replace("new URLSearchParams(location.search).get('key')", `'${HOSTKEY}'`)
    .replace('<head>', '<head><script>parent.wire(window)<\/script>');
  $(id).srcdoc = html;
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
let S, qi = -1, visitorBid = false;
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
const visitor = () => S.players.find(p => !BOTS.some(b => b.pid === p.pid));
function onState() {
  const v = visitor();
  if (S.phase === 'question' && S.qi !== qi) {
    qi = S.qi; visitorBid = false;
    for (const b of BOTS) { if (b.at) later(b.at * 1000, () => bid(b, S.qi)); if (b.hits) later(3000, () => hammer(b, b.hits)); }
  }
  if (S.phase === 'question' && !visitorBid && (!v || S.answered.includes(v.pid))) { visitorBid = true; for (const b of BOTS) if (b.after) later(b.after * 1000, () => bid(b, S.qi)); }
  guide(v);
}

// ---------- The page around the two screens ----------
const LABEL = { 'Start spillet': 'Start the game', 'Vis prisen': 'Show the price now', 'Se stillingen': 'See the standings', 'Næste vare': 'Next item', 'Se vinderen': 'See the winner' };
const action = () => $('#tv').contentDocument?.querySelector('#action');
function guide(v = visitor()) {
  document.body.classList.toggle('playing', !!v?.av);
  // No start before the visitor has a name and a face: the phone would have nothing to show. Space obeys the button too.
  const act = action(), lock = S.phase === 'lobby' && !v?.av;
  if (act && S.phase === 'lobby' && act.disabled !== lock) act.disabled = lock; // only on change, or the observer below loops
  const done = v && S.answered.includes(v.pid);
  $('#step').textContent = !v ? 'Type a name on the phone and press Deltag.'
    : !v.av ? 'Pick a face and press Fortsæt.'
    : S.phase === 'lobby' ? 'You are in. Try the hammer game on the phone, then start.'
    : S.phase === 'question' ? (S.allIn ? 'Everyone has bid. The price shows in 5 seconds.' : done ? 'Your bid is in. Play the hammer game while the others think.' : 'What does it cost? Type your bid on the phone.')
    : S.phase === 'reveal' ? (action()?.textContent.trim() === 'Se stillingen' ? 'That is the price. The closest bids score most.' : 'The score so far.') : 'That was the game. Want another go?';
  // Same button as the big screen's own, in English and large enough to tap.
  const label = S.phase === 'final' ? 'Play again' : LABEL[action()?.textContent.trim()];
  $('#go').textContent = label || ''; $('#go').hidden = !label || !v?.av; $('#go').classList.toggle('quiet', S.phase === 'question');
}
$('#go').onclick = () => { if (S.phase === 'final') return location.reload(); action().click(); later(50, guide); };
// Both screens keep their real size and are scaled to fit.
new ResizeObserver(es => es.forEach(({ target: t, contentRect: r }) => { t.firstElementChild.style.scale = r.width / t.firstElementChild.offsetWidth; })).observe($('.tv'));
new ResizeObserver(es => es.forEach(({ target: t, contentRect: r }) => { t.firstElementChild.style.scale = r.width / t.firstElementChild.offsetWidth; })).observe($('.phone'));

(async () => {
  // A reload is a new game, so forget the last visitor.
  for (const k of ['quizMe', 'quizPicked']) localStorage.removeItem(k);
  for (const k of Object.keys(sessionStorage)) if (/^(bid|chg)\d/.test(k)) sessionStorage.removeItem(k);
  const [code, items] = await Promise.all([fetch('server.js').then(r => r.text()), fetch('demo/items/items.json').then(r => r.json())]);
  runServer(code, items);
  for (const b of BOTS) { Object.assign(b, await post('/api/join', { name: b.name })); await post('/api/avatar', { id: b.id, av: b.av }); }
  request('GET', '/events', null, m => { if (m.startsWith('data:')) { S = JSON.parse(m.slice(6)); later(60, onState); } }); // after the big screen has drawn its button
  await Promise.all([frame('#tv', 'host.html'), frame('#phone', 'player.html')]);
  $('#tv').onload = () => {
    const d = $('#tv').contentDocument; d.head.insertAdjacentHTML('beforeend', '<style>a[href*="varer"] { pointer-events: none; text-decoration: none !important; }</style>'); // the item list needs the real server
    new MutationObserver(() => guide()).observe(d.querySelector('#action'), { childList: true, subtree: true, characterData: true, attributeFilter: ['disabled'] }); guide();
  };
})();
