// Receives a Marketplace listing from the browser and adds it to quiz/questions.json.
// Run: node import.js   (listens on 127.0.0.1:3999 until stopped)
// Facebook sometimes adds the postcode after the city: 'Give, 7323' -> 'Give'.
const city = s => s && s.replace(/,\s*\d{4}$/, '');
const fs = require('fs'), path = require('path'), http = require('http'), zlib = require('zlib');

const QUIZ = path.join(__dirname, 'quiz');

// Facebook shows English labels; Danish sellers type m2 into its "square feet" field.
const DA = [
  [/^Used - like new$/i, 'Brugt - som ny'], [/^Used - good$/i, 'Brugt - god stand'], [/^Used - fair$/i, 'Brugt - rimelig stand'],
  [/^Used$/i, 'Brugt'], [/^New$/i, 'Ny'], [/(\d[\d.,]*) square (feet|meters)/, '$1 m²'],
  [/^(\d+) beds? · (\d+) baths?$/, (_, b, w) => `${b} soveværelse${b === '1' ? '' : 'r'}, ${w} badeværelse${w === '1' ? '' : 'r'}`],
  [/^House$/, 'Hus'], [/^Apartment$/, 'Lejlighed'], [/^Townhouse$/, 'Rækkehus'],
  [/^Electric heating$/, 'Elvarme'], [/^Gas heating$/, 'Gasvarme'], [/^Central heating$/, 'Centralvarme'],
  [/^Laundry in building$/, 'Vaskeri i bygningen'], [/^Laundry in unit$/, 'Vaskemaskine i boligen'],
  [/^Parking available$/, 'Parkering'], [/^Garage parking$/, 'Garage'], [/^Air conditioning$/, 'Aircondition'],
  [/^Cat friendly$/, 'Katte tilladt'], [/^Dog friendly$/, 'Hunde tilladt'], [/^Furnished$/, 'Møbleret'],
  [/^about an hour ago$/, 'for en time siden'], [/^over an? (week|month|year) ago$/, (_, u) => ({ week: 'over en uge', month: 'over en måned', year: 'over et år' })[u] + ' siden'], [/^(an?|\d+) (minute|hour|day|week|month|year)s? ago$/, (_, n, u) => {
    const num = /^an?$/.test(n) ? 1 : +n;
    const word = { minute: ['minut', 'minutter'], hour: ['time', 'timer'], day: ['dag', 'dage'], week: ['uge', 'uger'], month: ['måned', 'måneder'], year: ['år', 'år'] }[u][num === 1 ? 0 : 1];
    return `${num === 1 ? (u === 'hour' || u === 'week' ? 'en' : 'et') : num} ${word} siden`.replace(/^et (minut|dag|måned)/, 'en $1');
  }],
];
const da = s => s && DA.reduce((t, [re, to]) => t.replace(re, to), s);

async function save(dir, url, name) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} for ${name}`);
  if (/png/.test(res.headers.get('content-type'))) name = name.replace(/\.jpg$/, '.png');
  fs.writeFileSync(path.join(dir, name), Buffer.from(await res.arrayBuffer()));
  return `${path.basename(dir)}/${name}`;
}

// Sellers put their phone number in the text; it must never reach the big screen.
const hidePhones = s => s.replace(/(?:\+45\s?)?(?<![\d.,])(?:\d{2}[ -]?){3}\d{2}(?![\d.,])/g, '[nummer skjult]');

async function add(listing) {
  const slug = listing.title.toLowerCase().replace(/æ/g, 'ae').replace(/ø/g, 'oe').replace(/å/g, 'aa')
    .normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'vare';
  const dir = path.join(QUIZ, `${slug}-${listing.id}`);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const images = [];
  for (const [i, url] of listing.images.entries()) images.push(await save(dir, url, `${i + 1}.jpg`));
  const sellerImage = listing.seller?.image ? await save(dir, listing.seller.image, 'saelger.jpg') : null;

  const file = path.join(QUIZ, 'questions.json');
  const questions = JSON.parse(fs.readFileSync(file, 'utf8')).filter(q => q.id !== listing.id);
  questions.push({
    id: listing.id,
    title: listing.title,
    price: listing.price,
    condition: da(listing.condition),
    ...(listing.reduced && { reduced: true }), // shown as "Sat ned i pris", never the old price
    details: (listing.details || []).map(da),
    description: hidePhones(listing.description || ''),
    location: city(listing.location),
    listed: da(listing.listed),
    seller: listing.seller?.name ? { name: listing.seller.name, joined: listing.seller.joined, site: listing.seller.site || 'Facebook', image: sellerImage } : null,
    images,
  });
  fs.writeFileSync(file, JSON.stringify(questions, null, 2) + '\n');
  return `${listing.title}: ${images.length} billeder, ${listing.price} kr. (${questions.length} varer i alt)`;
}

// ---------- The whole list as one file: gzipped JSON with the photos inside ----------
// Compressed also means nobody reads the prices by opening the file.
const MB = 1e6, LIST_MAX = 200 * MB, APP = 'the-price-is-wrong';
const photosOf = q => [...q.images, ...(q.seller?.image ? [q.seller.image] : [])];
const FIELDS = ['id', 'title', 'price', 'condition', 'reduced', 'details', 'description', 'location', 'listed', 'seller', 'images'];

function pack(items) {
  return zlib.gzipSync(JSON.stringify({ app: APP, version: 1, items: items.map(q => ({ ...q,
    files: Object.fromEntries(photosOf(q).map(p => [p, fs.readFileSync(path.join(QUIZ, p), 'base64')])) })) }), { level: 1 });
}

const text = s => s == null || typeof s === 'string';
const isPhoto = b => ['ffd8ff', '89504e'].includes(b.subarray(0, 3).toString('hex'));
// The file may come from someone else, so everything is checked before anything is written. A photo may only land in its own item's folder.
function unpack(buf) {
  let list; try { list = JSON.parse(zlib.gunzipSync(buf, { maxOutputLength: 2 * LIST_MAX })); } catch { }
  if (list?.app !== APP || list.version !== 1 || !Array.isArray(list.items) || !list.items.length) throw new Error('Filen er ikke en liste fra The Price Is Wrong');
  return list.items.map((q, i) => {
    const own = p => typeof p === 'string' && /^[a-z0-9-]+\/[\w-]+\.(jpg|png)$/.test(p) && p.split('/')[0].endsWith('-' + q.id);
    const ok = q && /^\d{5,20}$/.test(q.id) && typeof q.id === 'string' && typeof q.title === 'string' && q.title.trim() && Number.isFinite(q.price) && q.price > 0
      && [q.condition, q.description, q.location, q.listed].every(text) && Array.isArray(q.details) && q.details.every(d => typeof d === 'string')
      && (q.seller == null || (typeof q.seller.name === 'string' && [q.seller.joined, q.seller.site, q.seller.image].every(text)))
      && Array.isArray(q.images) && q.images.length && photosOf(q).every(own);
    if (!ok) throw new Error(`Vare ${i + 1} i filen kunne ikke læses`);
    const files = photosOf(q).map(p => [p, Buffer.from(String(q.files?.[p] ?? ''), 'base64')]);
    if (!files.every(([, b]) => isPhoto(b))) throw new Error(`Vare ${i + 1} i filen mangler et billede`);
    return { item: Object.fromEntries(FIELDS.filter(k => k in q).map(k => [k, q[k]])), files };
  });
}
function savePhotos(files) {
  for (const [p, b] of files) { fs.mkdirSync(path.dirname(path.join(QUIZ, p)), { recursive: true }); fs.writeFileSync(path.join(QUIZ, p), b); }
}

const cors = {
  'Access-Control-Allow-Origin': 'https://www.facebook.com',
  'Access-Control-Allow-Methods': 'POST',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Private-Network': 'true',
};

if (require.main !== module) module.exports = { add, pack, unpack, savePhotos, LIST_MAX };
else if (process.argv[2] === '--test') {
  const assert = require('assert');
  assert.equal(city('Give, 7323'), 'Give');
  assert.equal(city('Tølløse, Holbæk'), 'Tølløse, Holbæk');
  assert.equal(da('117 square feet'), '117 m²');
  assert.equal(da('2 beds · 1 bath'), '2 soveværelser, 1 badeværelse');
  assert.equal(da('5 weeks ago'), '5 uger siden');
  assert.equal(da('a week ago'), 'en uge siden');
  assert.equal(da('3 days ago'), '3 dage siden');
  assert.equal(da('over a week ago'), 'over en uge siden');
  assert.equal(da('Used - like new'), 'Brugt - som ny');
  assert.equal(da('Used - Good'), 'Brugt - god stand');
  assert.equal(da('Used'), 'Brugt');
  assert.equal(hidePhones('Ring på \ntlf. 30281609 eller +45 30 28 16 09'), 'Ring på \ntlf. [nummer skjult] eller [nummer skjult]');
  assert.equal(hidePhones('52.500 km, 1.599.999 DKK, år 2013'), '52.500 km, 1.599.999 DKK, år 2013');
  const gz = (item, app = APP) => zlib.gzipSync(JSON.stringify({ app, version: 1, items: [item] }));
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]).toString('base64'), q = { id: '12345', title: 'Stol', price: 100, details: [], images: ['stol-12345/1.jpg'] };
  const good = { ...q, evil: 1, files: { 'stol-12345/1.jpg': jpg } };
  assert.deepEqual(unpack(gz(good))[0].item, q); // unknown fields are dropped
  for (const bad of [{ ...good, price: 0 }, { ...good, id: 12345 }, { ...good, files: {} }, null,
    ...['../stol-12345/1.jpg', 'stol-99999/1.jpg', 'stol-12345/1.html', 'stol-12345/../../server.js'].map(p => ({ ...good, images: [p], files: { [p]: jpg } }))]) assert.throws(() => unpack(gz(bad)));
  assert.throws(() => unpack(gz(good, 'x'))); assert.throws(() => unpack(Buffer.from('nope'))); assert.throws(() => unpack(null));
  console.log('da ok');
} else {
  http.createServer((req, res) => {
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
    // Facebook's CSP blocks fetch() to here, so the listing arrives by navigation in the #hash (never sent over the network).
    if (req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(`<!DOCTYPE html><meta charset="utf-8"><title>Import</title><pre id="o">Importerer...</pre><script>
        fetch('/', { method: 'POST', body: decodeURIComponent(location.hash.slice(1)) })
          .then(r => r.text()).then(t => { document.getElementById('o').textContent = t; document.title = 'Import: ' + t; });
      </script>`);
    }
    let body = '';
    req.on('data', c => { body += c; if (body.length > 1e6) req.destroy(); });
    req.on('end', async () => {
      try {
        const msg = await add(JSON.parse(body));
        console.log(msg);
        res.writeHead(200, cors); res.end(msg);
      } catch (e) {
        console.error(e.message);
        res.writeHead(500, cors); res.end(e.message);
      }
    });
  }).listen(3999, '127.0.0.1', () => console.log('Klar til at modtage annoncer på 127.0.0.1:3999'));
}
