// Animated icons vendored from Animate UI (animate-ui.com/docs/icons, Lucide geometry).
// The upstream drives them with Motion in React; here the same keyframes run through WAAPI so the app needs no build step.
// Usage: icon('hammer') -> SVG markup. playIcon(el) plays every icon inside el once. Hover on the whole control plays it (YADL rule).
(() => {
  const EIO = 'cubic-bezier(0.42, 0, 0.58, 1)'; // Motion's easeInOut
  const draw = { strokeDasharray: ['1 1', '1 1'], strokeDashoffset: [1, 0], opacity: [0, 1] };
  // part: [tag, attrs, keyframes?, {duration, delay, origin}?]
  const I = {
    // Drawn with the draw-icons skill (icons/source/hammer.svg). Strike: wind up from the hand, swing into the block, settle.
    hammer: [
      ['g', '', { transform: ['rotate(0)', 'rotate(14deg)', 'rotate(-18deg)', 'rotate(-12deg)', 'rotate(0)'], offset: [0, .38, .56, .7, 1],
        easing: ['cubic-bezier(.23,1,.32,1)', 'cubic-bezier(.55,0,1,.45)', 'cubic-bezier(.23,1,.32,1)', 'cubic-bezier(.77,0,.175,1)'] },
        { duration: 720, origin: '100% 100%', easing: 'linear' }, [
        ['path', 'd="M13 5l1.147 1.147a1.207 1.207 0 0 1 0 1.706l-6.294 6.294a1.207 1.207 0 0 1-1.706 0l-2.294-2.294a1.207 1.207 0 0 1 0-1.706l6.294-6.294a1.207 1.207 0 0 1 1.706 0Z"'],
        ['path', 'd="m11 11 9 9"']]],
      // The block gives a little under the hit.
      ['path', 'd="M3 21h8"', { transform: ['translateY(0) scaleX(1)', 'translateY(0) scaleX(1)', 'translateY(1px) scaleX(1.12)', 'translateY(0) scaleX(1)'], offset: [0, .55, .6, .8] },
        { duration: 720, easing: 'cubic-bezier(.23,1,.32,1)' }]],
    users: [
      ['path', 'd="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"', { transform: ['translateY(0)', 'translateY(2px)', 'translateY(-2px)', 'translateY(0)'] }, { duration: 600, delay: 100 }],
      ['path', 'd="M16 3.128a4 4 0 0 1 0 7.744"', { transform: ['translateY(0)', 'translateY(4px)', 'translateY(-2px)', 'translateY(0)'] }, { duration: 600 }],
      ['path', 'd="M22 21v-2a4 4 0 0 0-3-3.87"', { transform: ['translateY(0)', 'translateY(2px)', 'translateY(-2px)', 'translateY(0)'] }, { duration: 600 }],
      ['circle', 'cx="9" cy="7" r="4"', { transform: ['translateY(0)', 'translateY(4px)', 'translateY(-2px)', 'translateY(0)'] }, { duration: 600, delay: 100 }]],
    timer: [
      ['line', 'x1="10" x2="14" y1="2" y2="2"', { transform: ['translateY(0)', 'translateY(1.5px)', 'translateY(0)'] }, { duration: 300 }],
      ['line', 'x1="12" x2="15" y1="14" y2="11"', { transform: ['rotate(0)', 'rotate(360deg)'] }, { duration: 600, delay: 150, origin: '0% 100%' }],
      ['circle', 'cx="12" cy="14" r="8"']],
    crown: [
      ['g', '', { transform: ['translateY(0) rotate(0)', 'translateY(-1.5px) rotate(-6deg)', 'translateY(0) rotate(0)'] }, { duration: 600 }, [
        ['path', 'd="M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z"'],
        ['path', 'd="M5 21h14"']]]],
    check: [['path', 'd="m4 12 5 5L20 6" pathLength="1"', { ...draw, transform: ['scale(1)', 'scale(1.1)', 'scale(1)'] }, { duration: 600 }]],
    // Lucide info. Hover: the i hops once.
    flame: [['path', 'd="M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4"']], // moves with CSS (.heat in base.css)
    heart: [['path', 'd="M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5"']],
    info: [
      ['circle', 'cx="12" cy="12" r="10"'],
      ['g', '', { transform: ['translateY(0)', 'translateY(-2px)', 'translateY(0.5px)', 'translateY(0)'] }, { duration: 420, easing: 'cubic-bezier(.23,1,.32,1)' }, [
        ['path', 'd="M12 16v-4"'], ['path', 'd="M12 8h.01"']]]],
    // Lucide pencil and eye. The pencil scribbles, the eye blinks.
    pencil: [['g', '', { transform: ['rotate(0)', 'rotate(-10deg)', 'rotate(6deg)', 'rotate(-6deg)', 'rotate(0)'] }, { duration: 560, origin: '0% 100%' }, [
      ['path', 'd="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"'],
      ['path', 'd="m15 5 4 4"']]]],
    eye: [['g', '', { transform: ['scaleY(1)', 'scaleY(.1)', 'scaleY(1)'] }, { duration: 320 }, [
      ['path', 'd="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"'],
      ['circle', 'cx="12" cy="12" r="3"']]]],
    'map-pin': [
      ['g', '', { transform: ['translateY(0) scale(1) rotate(0)', 'translateY(-6px) scale(.75) rotate(30deg)', 'translateY(0) scale(1) rotate(-15deg)', 'translateY(0) scale(1) rotate(0)'] }, { duration: 1000, origin: '50% 100%' }, [
        ['path', 'd="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"'],
        ['circle', 'cx="12" cy="10" r="3"']]]],
    'wifi-off': [
      ['g', '', { transform: ['translateX(0)', 'translateX(-.6px)', 'translateX(.6px)', 'translateX(-.6px)', 'translateX(.6px)', 'translateX(0)'] }, { duration: 600 }, [
        ['path', 'd="M12 20h.01"'], ['path', 'd="M8.5 16.429a5 5 0 0 1 7 0"'], ['path', 'd="M5 12.859a10 10 0 0 1 5.17-2.69"'],
        ['path', 'd="M19 12.859a10 10 0 0 0-2.007-1.523"'], ['path', 'd="M2 8.82a15 15 0 0 1 4.177-2.643"'],
        ['path', 'd="M22 8.82a15 15 0 0 0-11.288-3.764"'], ['path', 'd="m2 2 20 20"']]]],
    'arrow-right': [
      ['g', '', { transform: ['translateX(0)', 'translateX(25%)', 'translateX(0)'] }, { duration: 600 }, [
        ['path', 'd="M5 12h14"'], ['path', 'd="m12 5 7 7-7 7"']]]],
    'party-popper': [
      ['g', '', { transform: ['translate(-1px,1px) scale(1)', 'translate(1px,-1px) scale(.7)', 'translate(0,0) scale(1.1)', 'translate(0,0) scale(1)'] }, { duration: 600, origin: '0% 100%' }, [
        ['path', 'd="M5.8 11.3 2 22l10.7-3.79"'],
        ['path', 'd="M11 13c1.93 1.93 2.83 4.17 2 5-.83.83-3.07-.07-5-2-1.93-1.93-2.83-4.17-2-5 .83-.83 3.07.07 5 2Z"'],
        ...[['M4 3h.01', 5], ['M22 8h.01', 10], ['M15 2h.01', 10], ['M22 20h.01', 10]].map(([d, o]) =>
          ['path', `d="${d}"`, { opacity: [0, 0, 0, 1, 1], transform: [`translate(-${o}px,${o}px) scale(.5)`, 'translate(0,0) scale(1)', 'translate(0,0) scale(1.2)', 'translate(0,0) scale(1)', 'translate(0,0) scale(1)'] }, { duration: 600 }]),
        ['path', 'd="m22 2-2.24.75a2.9 2.9 0 0 0-1.96 3.12c.1.86-.57 1.63-1.45 1.63h-.38c-.86 0-1.6.6-1.76 1.44L14 10"'],
        ['path', 'd="m22 13-.82-.33c-.86-.34-1.82.2-1.98 1.11c-.11.7-.72 1.22-1.43 1.22H17"'],
        ['path', 'd="m11 2 .33.82c.34.86-.2 1.82-1.11 1.98C9.52 4.9 9 5.52 9 6.23V7"']]]],
  };

  const anims = new Map(); // element -> [keyframes, options]
  let uid = 0;
  function part([tag, attrs, kf, opt = {}, kids]) {
    const id = kf ? ` data-a="${uid++}"` : '';
    if (kf) anims.set(String(uid - 1), [kf, { duration: opt.duration || 600, delay: opt.delay || 0, easing: opt.easing || EIO, origin: opt.origin || '50% 50%' }]);
    return `<${tag} ${attrs}${id}>${kids ? kids.map(part).join('') : ''}</${tag}>`;
  }
  const cache = {};
  window.icon = name => (cache[name] ||= `<svg class="ic" data-icon="${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[name].map(part).join('')}</svg>`);

  const still = matchMedia('(prefers-reduced-motion: reduce)');
  window.playIcon = root => {
    if (still.matches || !root) return;
    for (const el of root.querySelectorAll('[data-a]')) {
      const [kf, o] = anims.get(el.dataset.a);
      el.style.transformBox = 'fill-box';
      el.style.transformOrigin = o.origin;
      el.getAnimations().forEach(a => a.cancel());
      el.animate(kf, { duration: o.duration, delay: o.delay, easing: o.easing });
    }
  };
  // Hover plays the icon of the whole control (only where hover is real); press plays it on touch.
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  document.addEventListener('pointerover', e => {
    const c = fine.matches && e.target.closest?.('[data-anim]');
    if (c && !c.contains(e.relatedTarget)) playIcon(c);
  });
  document.addEventListener('pointerdown', e => { if (!fine.matches) playIcon(e.target.closest?.('[data-anim]')); });
})();
