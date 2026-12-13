// Keep the phone screen on while the quiz is open. The Wake Lock API needs https, and players join over plain http on
// the LAN, so where it is missing a silent 16 px looping video does the job (the trick NoSleep.js uses). The first play
// has to come from a tap; after that it resumes on its own when the page comes back.
(() => {
  const MP4 = 'AAAAJGZ0eXBpc29tAAACAGlzb21pc282aXNvMmF2YzFtcDQxAAACyW1vb3YAAAB4bXZoZAEAAAAAAAAA50MEXgAAAADnQwReAAAD6AAAAAAAAAcpAAEAAAEAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIAAAIhdHJhawAAAGh0a2hkAQAAAwAAAADnQwReAAAAAOdDBF4AAAABAAAAAAAAAAAAAAcpAAAAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAQAAAAAAQAAAAEAAAAAABsW1kaWEAAAAsbWRoZAEAAAAAAAAA50MEXgAAAADnQwReAAB1MAAAAAAAAAcpVcQAAAAAAC1oZGxyAAAAAAAAAAB2aWRlAAAAAAAAAAAAAAAAVmlkZW9IYW5kbGVyAAAAAVBtaW5mAAAAFHZtaGQAAAABAAAAAAAAAAAAAAAlZGluZgAAAB1kcmVmAAAAAAAAAAEAAAANdXJsIAAAAAEAAAABD3N0YmwAAAAQc3RzYwAAAAAAAAAAAAAAEHN0dHMAAAAAAAAAAAAAABRzdHN6AAAAAAAAAAAAAAAAAAAAEHN0Y28AAAAAAAAAAAAAAMNzdHNkAAAAAAAAAAEAAACzYXZjMQAAAAAAAAABAAAAAQAAAAAAAAAAAAAAAAAQABAASAAAAEgAAAAAAAAAAQtBVkMxIENvZGluZwAAAAAAAAAAAAAAAAAAAAAAAAAAABj//wAAABBwYXNwAAAAAQAAAAEAAAAUYnRydAAAAAAAAAAAAAAAAAAAACZhdmNDAULACv/hAA9nQsAKjGnJuAhoCDwiEagBAARozjyAAAAAE2NvbHJuY2x4AAEADQABgAAAAChtdmV4AAAAIHRyZXgAAAAAAAAAAQAAAAEAAAAAAAAAAAAAAAAAAAD4bW9vZgAAABBtZmhkAAAAAAAAAAEAAADgdHJhZgAAABR0ZmhkAAIAIAAAAAEBAQAAAAAAFHRmZHQBAAAAAAAAAAAAAAAAAACwdHJ1bgEAAwUAAAATAAABAAIAAAAAAAuoAAAAEgAAC7wAAAAUAAALtwAAAAsAAAu9AAAACwAAC5gAAAAUAAAL2gAAABQAAAudAAAAFAAAC7oAAAAUAAALzAAAABQAAAunAAAAFAAAC8IAAAAUAAALtQAAABQAAAu7AAAAFAAAC70AAAAUAAALtQAAABQAAAujAAAAFAAAC8QAAAAUAAALwwAAABQAAAPnAAAAFAAAAXBtZGF0AAAADmW4AAQJ///4eigACC78AAAAEGHgAH5An+Mu7u7u7u7u7vAAAAAHYeAAvkD+oAAAAAdh4AD+QFeoAAAAEGHgAT5Ab/jKqqqqqqqqqqwAAAAQYeABfkB3+Mu7u7u7u7u7vAAAABBh4AG+QHf4yqqqqqqqqqqsAAAAEGHgAf5Ad/jLu7u7u7u7u7wAAAAQYeACPkB3+MqqqqqqqqqqrAAAABBh4AJ+QHf4y7u7u7u7u7u8AAAAEGHgAr5Ad/jKqqqqqqqqqqwAAAAQYeAC/kB3+Mu7u7u7u7u7vAAAABBh4AM+QHf4yqqqqqqqqqqsAAAAEGHgA35Ad/jLu7u7u7u7u7wAAAAQYeADvkB3+MqqqqqqqqqqrAAAABBh4AP+QHf4y7u7u7u7u7u8AAAAEGHgBD5Ad/jKqqqqqqqqqqwAAAAQYeAEfkB3+Mu7u7u7u7u7vAAAABBh4AS+QHf4yqqqqqqqqqqsAAAATG1mcmEAAAA0dGZyYQEAAAAAAAABAAAAPwAAAAEAAAAAAAAAAAAAAAAAAALtAAAAAQAAAAEAAAABAAAAEG1mcm8AAAAAAAAATA==';
  let lock = null, video = null;
  async function on() {
    if (document.visibilityState !== 'visible') return;
    if ('wakeLock' in navigator) {
      if (lock && !lock.released) return;
      try { lock = await navigator.wakeLock.request('screen'); return; } catch { /* fall through to the video */ }
    }
    if (!video) {
      video = document.createElement('video');
      video.muted = true; video.loop = true; video.playsInline = true;
      video.setAttribute('muted', ''); video.setAttribute('playsinline', ''); video.setAttribute('aria-hidden', 'true');
      video.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:.01;pointer-events:none';
      video.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(MP4), c => c.charCodeAt(0))], { type: 'video/mp4' }));
      document.body.append(video);
    }
    if (video.paused) video.play().catch(() => {});
  }
  addEventListener('pointerdown', on, { capture: true, passive: true });
  document.addEventListener('visibilitychange', on);
})();
