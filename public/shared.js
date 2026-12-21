// Helpers shared by host and phone.
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// Danish amounts, thousands grouped with a no-break space (YADL): 1 599 999 kr.
const num = n => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const kr = n => num(n) + ' kr.';
const hue = name => [...name].reduce((h, c) => (h * 31 + c.codePointAt(0)) % 360, 7);
const initials = name => name.trim().split(/\s+/).slice(0, 2).map(w => [...w][0]).join('').toUpperCase();
// Drawn avatars: a bust in the player's hue with one party prop. The server accepts d:0 .. d:11.
const GOLD = '#ffc53d', WHITE = '#f2f2f3', RED = '#ff6369', INK = '#111214';
const PROPS = [
  ['Nisse', `<path d="M19 24C21 11 35 4 49 11L45 24Z" fill="${RED}"/><rect x="16" y="21" width="32" height="7" rx="3.5" fill="${WHITE}"/><circle cx="49" cy="11" r="4" fill="${WHITE}"/>`],
  ['Rensdyr', `<path d="M25 21 21 9M22 13l-6-2M39 21l4-12M42 13l6-2" stroke="${GOLD}" stroke-width="3" stroke-linecap="round" fill="none"/>`],
  ['Festhat', `<path d="M32 4 41 22H23Z" fill="${GOLD}"/><path d="M27.5 13h9M25.5 18h13" stroke="${INK}" stroke-width="1.6" opacity=".35"/><circle cx="32" cy="4" r="2.6" fill="${WHITE}"/>`],
  ['Krone', `<path d="M21 23V12l5.5 5L32 9l5.5 8 5.5-5v11Z" fill="${GOLD}" stroke-linejoin="round"/>`],
  ['Briller', `<g stroke="INKC" stroke-width="2" fill="none"><circle cx="26.5" cy="33" r="4.6"/><circle cx="37.5" cy="33" r="4.6"/><path d="M31.1 33h1.8"/></g>`],
  ['Solbriller', `<rect x="20.5" y="29.5" width="10.5" height="6.5" rx="2.5" fill="${INK}"/><rect x="33" y="29.5" width="10.5" height="6.5" rx="2.5" fill="${INK}"/><path d="M31 31.5h2" stroke="${INK}" stroke-width="1.6"/>`],
  ['Julemand', `<path d="M18 34c0 13 6 20 14 20s14-7 14-20c-3 6-8 8-14 8s-11-2-14-8Z" fill="${WHITE}"/><path d="M26 39.5c3-3 6-1 6 0 0-1 3-3 6 0-3 1.5-6 .5-6 0 0 .5-3 1.5-6 0Z" fill="${WHITE}" stroke="#d6d6da" stroke-width=".6"/>`],
  ['Hue', `<path d="M18 29c0-9 6-14 14-14s14 5 14 14Z" fill="${WHITE}"/><rect x="17" y="25" width="30" height="6" rx="3" fill="${RED}"/><circle cx="32" cy="13" r="4" fill="${RED}"/>`],
  ['Høretelefoner', `<path d="M18 33c0-11 6-17 14-17s14 6 14 17" stroke="${INK}" stroke-width="3" fill="none"/><rect x="14.5" y="28" width="6.5" height="11" rx="3.2" fill="${INK}"/><rect x="43" y="28" width="6.5" height="11" rx="3.2" fill="${INK}"/>`],
  ['Overskæg', `<path d="M25 39.5c3.5-4 6.5-2 7-.5.5-1.5 3.5-3.5 7 .5-3.5 2-6 1-7-.5-1 1.5-3.5 2.5-7 .5Z" fill="INKC"/>`],
  ['Glorie', `<ellipse cx="32" cy="13" rx="11" ry="3.6" stroke="${GOLD}" stroke-width="2.6" fill="none"/>`],
  ['Gavesløjfe', `<path d="M32 20 23.5 14v11ZM32 20l8.5-6v11Z" fill="${RED}"/><circle cx="32" cy="20" r="2.8" fill="${RED}"/>`],
];
function drawn(i, name) {
  const h = hue(name), ink = `hsl(${h} 30% 14%)`;
  return `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="32" fill="hsl(${h} 25% 24%)"/>
    <path d="M10 66c0-11 10-16 22-16s22 5 22 16Z" fill="hsl(${h} 32% 42%)"/><g class="hd"><circle cx="32" cy="33" r="14" fill="hsl(${h} 60% 80%)"/>
    <g class="ey"><circle cx="26.5" cy="33" r="1.9" fill="${ink}"/><circle cx="37.5" cy="33" r="1.9" fill="${ink}"/></g><path class="mo" d="M28 38.5q4 3 8 0" stroke="${ink}" stroke-width="1.8" stroke-linecap="round" fill="none"/><ellipse class="oh" cx="32" cy="39.5" rx="2.2" ry="2.6" fill="${ink}"/>
    ${PROPS[i][1].replaceAll("INKC", ink)}</g></svg>`;
}
// who: a player { pid, name, av } or a plain name. av: 'd:3' drawn, 'p:<v>' photo, null letters.
// state: 'wait' | 'done' | '' ; size in px
function avatar(who, { size = 40, state = '', lead = false, ring } = {}) {
  const name = typeof who === 'string' ? who : who.name, av = typeof who === 'string' ? null : who.av;
  const face = /^d:\d+$/.test(av || '') && PROPS[+av.slice(2)] ? drawn(+av.slice(2), name)
    : /^p:\w+$/.test(av || '') ? `<img src="/pic/${who.pid}?v=${av.slice(2)}" alt="" draggable="false">`
    : `<span>${esc(initials(name))}</span>`;
  const tick = state === 'done' ? `<i class="tick">${icon('check')}</i>` : '';
  return `<span class="av ${state === 'wait' ? 'wait' : ''} ${lead ? 'lead' : ''}" style="--h:${hue(name)};--s:${typeof size === 'number' ? size + 'px' : size}${ring ? ';--ring:' + ring : ''}" role="img" aria-label="${esc(name)}${state === 'done' ? ', har budt' : state === 'wait' ? ', venter' : ''}">${face}${tick}</span>`;
}
// NumberFlow (vendored, /vendor/number-flow): roll a number from `from` to `value`.
// sv-SE groups with a no-break space, the same as num().
function flowTo(el, value, from = 0, delay = 0) {
  if (!el) return;
  customElements.whenDefined('number-flow').then(() => {
    el.locales = 'sv-SE'; el.format = { maximumFractionDigits: 0 };
    if (el.dataset.kr != null) el.numberSuffix = '\u00a0kr.'; // inside the flow, so it slides with the width
    el.update(from);
    setTimeout(() => el.update(value), 80 + delay);
  });
}
// The reveal counts from the worst bid (farthest from the price) down or up to the real price; 0 when nobody bid.
const worstBid = (results, price) => (results || []).reduce((w, r) => w == null || Math.abs(r.guess - price) > Math.abs(w - price) ? r.guess : w, null) ?? 0;
// Set a NumberFlow to a value (animates from whatever it shows now).
function flowSet(el, value) {
  if (!el) return;
  customElements.whenDefined('number-flow').then(() => {
    if (!el.locales) { el.locales = 'sv-SE'; el.format = { maximumFractionDigits: 0 }; if (el.dataset.kr != null) el.numberSuffix = '\u00a0kr.'; }
    if (el.value !== value) el.update(value);
  });
}
const flow = (id, cls = '') => `<number-flow id="${id}" class="${cls}"></number-flow>`;
// An amount whose "kr." is part of the flow (style it with ::part(suffix)).
const flowKr = (id, cls = '') => `<number-flow id="${id}" class="${cls}" data-kr></number-flow>`;
// Several closest bids in a row: a burning badge that slams in with a burst of embers, and flames to put behind it. Both grow with the row.
const heat = r => r?.row ? `<span class="heat">${icon('flame')}<b>${r.wins} i træk</b><em>+${r.row}</em>${Array.from({ length: Math.min(r.wins, 6) * 6 }, () =>
  `<i style="left:${Math.random() * 100}%;--x:${(Math.random() - .5) * 8}em;--y:${-2.5 - Math.random() * 5}em;--d:${Math.random() * 900 | 0}ms;--s:${.2 + Math.random() * .3}em"></i>`).join('')}</span>` : '';
const flames = wins => { const n = 22 + Math.min(wins, 6) * 4; return `<span class="flames" aria-hidden="true">${Array.from({ length: n }, (_, k) =>
  `<i style="left:${(k + Math.random()) / n * 100}%;--s:${1 + Math.random() * .7}em;--h:${1.5 + Math.random() * (.8 + Math.min(wins, 6) * .22)}em;--t:${260 + Math.random() * 320 | 0}ms;--d:${-Math.random() * 600 | 0}ms"></i>`).join('')}</span>`; };
// The golden hammer from Hammerslag and what it is worth.
const goldPill = (v, cls = '') => v ? `<span class="gh ${cls}">${icon('hammer')}<b>+${v}</b></span>` : '';
// Still control glyph for photo prev/next.
const chev = dir => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${dir < 0 ? 'm15 18-6-6 6-6' : 'm9 18 6-6-6-6'}"/></svg>`;
// Swap the screen with a View Transition where the browser has one.
function swap(fn) {
  if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(fn);
  else fn();
}
if (location.search.includes('selftest')) {
  console.assert(kr(1599999) === '1 599 999 kr.', 'kr');
  console.assert(num(999) === '999' && num(1000) === '1 000', 'num');
  console.assert(initials('Rick Au') === 'RA' && initials('Boris') === 'B', 'initials');
}
