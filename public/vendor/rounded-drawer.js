// Plain-JS port of the geometry in Rounded Drawer (https://github.com/Skywt2003/rounded-drawer, MIT, by Skywt2003):
// on iPhone Safari (iOS 26+) the sheet draws under the toolbar and its bottom corners follow the screen's corners.
// shortcut: the iPhone Duo layouts are left out (the sheet falls back to the floating look there); port duo-layout.ts if needed.
(() => {
  // [width, height, dpr, radius] of iPhone screens as Safari reports them (iphone-corners.ts).
  const PROFILES = [[420,912,3,62],[402,874,3,62],[440,956,3,62],[393,852,3,55],[430,932,3,55],[428,926,3,53.33],[390,844,3,47.33],
    [375,812,3,39],[375,812,3,44],[414,896,3,39],[414,896,2,41.5],[414,736,3,0],[375,667,2,0],[320,568,2,0],[320,480,2,0],[320,480,1,0]];
  // Fitted screen-corner curves [extent, control, diagonal, tangent] (screen-corner-profiles.ts).
  const CORNERS = { '420:912:3:62': [77.976,41.447,19.028,8.195], '402:874:3:62': [74.896,39.583,18.225,7.832], '440:956:3:62': [75.324,39.862,18.326,7.844],
    '393:852:3:55': [66.384,35.319,16.166,7.017], '430:932:3:55': [66.414,35.369,16.166,7.057], '428:926:3:53.33': [64.606,33.942,15.616,6.746],
    '390:844:3:47.33': [57.654,30.214,13.878,5.991], '375:812:3:39': [45.099,25.117,11.525,5.192], '375:812:3:44': [53.886,28.111,12.882,5.622],
    '414:896:3:39': [45.436,25.127,11.411,5.054], '414:896:2:41.5': [48.509,26.622,12.168,5.358] };
  // Where the document starts below the top of the screen in Safari's Compact/Bottom layouts (safari-layout.ts).
  const TOP = { '375:667:2': 20, '375:812:3': 50, '390:844:3': 47, '393:852:3': 59, '402:874:3': 62, '414:896:2': 48, '414:896:3': 44, '420:912:3': 68, '428:926:3': 47, '430:932:3': 59, '440:956:3': 62 };
  const TALL = new Set(['393:852:3', '402:874:3', '420:912:3', '430:932:3', '440:956:3']);

  const isSafari = ua => /\bSafari\//.test(ua) && /\bVersion\//.test(ua) && !/\b(?:CriOS|FxiOS|EdgiOS|OPiOS|Chrome|Chromium|Edg|OPR|DuckDuckGo|GSA|YaBrowser)\//i.test(ua);
  const near = (a, b) => Math.abs(a - b) <= 2;

  function measure() {
    const probe = document.createElement('div'), small = document.createElement('div'), large = document.createElement('div');
    probe.style.cssText = 'position:absolute;top:0;left:0;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none';
    small.style.cssText = 'all:initial;display:block;height:100svh'; large.style.cssText = 'all:initial;display:block;height:100lvh';
    probe.append(small, large); document.documentElement.append(probe);
    const sv = parseFloat(getComputedStyle(small).height), lv = parseFloat(getComputedStyle(large).height);
    probe.remove();
    return { sv, lv };
  }

  // Returns null unless the sheet can be screen-aligned; otherwise the screen bottom, visible bottom and corner curve in CSS px.
  function detect() {
    const ua = navigator.userAgent;
    if (!/\biPhone\b/.test(ua) || !isSafari(ua) || !(+(/\bVersion\/(\d+)[\d.]* Mobile\/\S+ Safari\//.exec(ua)?.[1]) >= 26)) return null;
    const w = Math.min(screen.width, screen.height), h = Math.max(screen.width, screen.height), dpr = devicePixelRatio;
    if (screen.width > screen.height || !matchMedia('(orientation: portrait)').matches) return null;
    const radii = PROFILES.filter(p => p[0] === w && p[1] === h && p[2] === dpr).map(p => p[3]);
    if (!radii.length) return null;
    const radius = Math.max(...radii), key = `${w}:${h}:${dpr}`, curve = radius === 0 ? [0, 0, 0, 0] : CORNERS[`${key}:${radius}`];
    if (!curve) return null;
    const standalone = navigator.standalone === true || !matchMedia('(display-mode: browser)').matches;
    const { sv, lv } = measure();
    if (standalone || visualViewport?.scale !== 1 || Math.abs(innerWidth - w) > 1 || !(sv > 0)) return null;
    // Which toolbar layout is showing decides where the document starts (inferSafariToolbarMode).
    let top = TOP[key]; if (top == null) return null;
    if (key === '375:812:3' && near(lv, 710)) top = 44;
    const modes = new Set();
    for (const o of key === '375:812:3' ? [44, 50] : [top]) {
      const bottomLarge = h - o - 58;
      if (near(lv, bottomLarge)) { if (near(sv, bottomLarge - 40)) modes.add('compact'); if (near(sv, bottomLarge - (TALL.has(key) ? 100 : 94))) modes.add('bottom'); }
      if (near(lv, h) && near(sv, h - o - 152)) modes.add('top');
    }
    if (modes.size !== 1) return null;
    const mode = [...modes][0];
    if (mode === 'top') { // the document origin moves with the upper bar
      const expanded = h - top - 152, progress = Math.max(0, Math.min(1, ((visualViewport?.height ?? expanded) - expanded) / 108));
      top = top + 60 - 16 * progress;
    }
    return { mode, curve, screenBottom: h - top, visibleBottom: visualViewport ? visualViewport.height + visualViewport.offsetTop : innerHeight,
      sideInset: mode === 'compact' ? 34 : mode === 'top' ? 28 : TALL.has(key) ? 14 : 8 };
  }

  // ---------- Sheet outline (drawer-geometry.ts) ----------
  const ax = f => [f(0), f(1)];
  const bez = (P, t) => { const u = 1 - t; return ax(a => u*u*u*P[0][a] + 3*u*u*t*P[1][a] + 3*u*t*t*P[2][a] + t*t*t*P[3][a]); };
  const tan = (P, t) => { const u = 1 - t; return ax(a => 3*u*u*(P[1][a]-P[0][a]) + 6*u*t*(P[2][a]-P[1][a]) + 3*t*t*(P[3][a]-P[2][a])); };
  const acc = (P, t) => ax(a => 6*(1-t)*(P[2][a]-2*P[1][a]+P[0][a]) + 6*t*(P[3][a]-2*P[2][a]+P[1][a]));
  function insetSample(P, t, inset) {
    const p = bez(P, t), v = tan(P, t), a = acc(P, t), len = Math.hypot(...v), n = [-v[1]/len, v[0]/len];
    const ds = (v[0]*a[0] + v[1]*a[1]) / (len*len), dn = [-a[1]/len - n[0]*ds, a[0]/len - n[1]*ds];
    return { p: ax(i => p[i] + inset*n[i] - inset), v: ax(i => v[i] + inset*dn[i]) };
  }
  function insetCorner([R, A, D, B], inset) {
    if (R <= inset || !R) return { extent: 0, segments: [] };
    const P = [[0,R],[0,A],[D-B,D+B],[D,D]], half = [], steps = 12;
    for (let i = 0; i < steps; i++) {
      const a = insetSample(P, i/steps, inset), b = insetSample(P, (i+1)/steps, inset);
      if ([...a.p, ...b.p].some(x => x < -0.001) || a.v[0] < -0.001 || a.v[1] > 0.001 || b.v[0] < -0.001 || b.v[1] > 0.001) return { extent: 0, segments: [] };
      half.push([a.p, ax(j => a.p[j] + a.v[j]/(3*steps)), ax(j => b.p[j] - b.v[j]/(3*steps)), b.p]);
    }
    const mirror = ([x, y]) => [y, x];
    return { extent: R - inset, segments: [...half, ...half.slice().reverse().map(([p0,p1,p2,p3]) => [mirror(p3),mirror(p2),mirror(p1),mirror(p0)])] };
  }
  // The native iOS 26 sheet's top corner, as a fitted shape rather than a border-radius.
  const TOPC = { extent: 43, segments: [[[0,43],[0,13.25],[13.25,0],[43,0]]] };

  function path(width, height, curve, inset = 8) {
    const bottom = curve ? insetCorner(curve, inset) : TOPC;
    if (!(width > 0 && height > 0)) return '';
    const k = Math.min(1, width/(TOPC.extent*2), width/(bottom.extent*2), height/(TOPC.extent + bottom.extent));
    const num = x => +x.toFixed(3), pt = ([x, y]) => `${num(x)} ${num(y)}`, out = [];
    const corner = (shape, map, reverse) => {
      const segs = reverse ? shape.segments.slice().reverse().map(s => s.slice().reverse()) : shape.segments;
      for (const s of segs) out.push('C' + s.slice(1).map(p => pt(map(p[0]*k, p[1]*k))).join(' '));
    };
    out.push('M' + pt([TOPC.extent*k, 0]), 'L' + pt([width - TOPC.extent*k, 0]));
    corner(TOPC, (x, y) => [width - x, y], true);
    out.push('L' + pt([width, height - bottom.extent*k]));
    corner(bottom, (x, y) => [width - x, height - y]);
    out.push('L' + pt([bottom.extent*k, height]));
    corner(bottom, (x, y) => [x, height - y], true);
    out.push('L' + pt([0, TOPC.extent*k]));
    corner(TOPC, (x, y) => [x, y]);
    return out.join(' ') + 'Z';
  }

  // Keeps CSS variables on <html> current and redraws the outline of every [data-rd] sheet.
  function mount(sheets) {
    const root = document.documentElement;
    let env = null;
    // The outline is applied as a clip-path, so the sheet's own background and its scrolling content both follow it.
    const draw = el => { const d = path(el.offsetWidth, el.offsetHeight, env?.curve); el.style.clipPath = d ? `path("${d}")` : ''; };
    const refresh = () => {
      env = detect();
      root.classList.toggle('rd-aligned', !!env);
      root.style.setProperty('--rd-screen-bottom', env ? env.screenBottom + 'px' : '100dvh');
      root.style.setProperty('--rd-visible-bottom', env ? env.visibleBottom + 'px' : '100dvh');
      root.style.setProperty('--rd-side-inset', (env ? env.sideInset : 16) + 'px');
      sheets.forEach(draw);
    };
    const ro = new ResizeObserver(entries => entries.forEach(e => draw(e.target)));
    sheets.forEach(el => ro.observe(el));
    refresh();
    for (const [t, ev] of [[window, 'resize'], [window, 'pageshow'], [screen.orientation, 'change'], [visualViewport, 'resize'], [visualViewport, 'scroll']]) t?.addEventListener(ev, refresh);
    return { refresh, get aligned() { return !!env; } };
  }

  window.RoundedDrawer = { detect, path, mount };
})();
