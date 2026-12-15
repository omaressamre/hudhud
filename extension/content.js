// بيدوّر على عناصر <video>/<audio> في الصفحة، وبيدّي عنوان الصفحة للتسمية الذكية.
(() => {
  if (window.__hudhudLoaded) return;
  window.__hudhudLoaded = true;

  const seen = new Set();

  function send(msg) {
    try { chrome.runtime.sendMessage(msg).catch(() => {}); } catch {}
  }

  // light/dark toolbar icon: tell the extension what the system prefers (top frame only, once + on change)
  if (window === window.top) {
    try {
      const mq = matchMedia('(prefers-color-scheme: dark)');
      send({ type: 'scheme', dark: mq.matches });
      mq.addEventListener('change', () => send({ type: 'scheme', dark: mq.matches }));
    } catch {}
  }

  function scan() {
    const urls = [];
    document.querySelectorAll('video, audio, video source, audio source').forEach((el) => {
      const s = el.currentSrc || el.src;
      if (s && /^https?:/i.test(s) && !seen.has(s)) { seen.add(s); urls.push(s); }
    });
    if (urls.length) send({ type: 'elements', urls, pageUrl: location.href });
  }

  let timer = null;
  const schedule = () => { if (!timer) timer = setTimeout(() => { timer = null; scan(); }, 800); };

  scan();
  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
  document.addEventListener('play', schedule, true);
  document.addEventListener('loadedmetadata', schedule, true);

  function bestTitle() {
    const pick = (sel) => document.querySelector(sel)?.getAttribute('content')?.trim();
    return pick('meta[property="og:title"]') || pick('meta[name="twitter:title"]') || document.title || '';
  }

  // صورة احتياطية للفيديو: og:image أو poster بتاع أكبر <video>
  function bestImage() {
    const abs = (u) => { try { return u ? new URL(u, location.href).href : ''; } catch { return ''; } };
    const pick = (sel) => abs(document.querySelector(sel)?.getAttribute('content')?.trim());
    let poster = '';
    let best = 0;
    document.querySelectorAll('video[poster]').forEach((v) => {
      const area = (v.clientWidth || 1) * (v.clientHeight || 1);
      if (area > best) { best = area; poster = abs(v.getAttribute('poster')); }
    });
    const img = poster || pick('meta[property="og:image"]') || pick('meta[name="twitter:image"]');
    return /^https?:/i.test(img) ? img : '';
  }

  if (window.top === window) {
    // the page's main video (the biggest one that has a length), for the clip preview in the popup
    const mainVideo = () => {
      let best = null, area = 0;
      for (const v of document.querySelectorAll('video')) {
        const r = v.getBoundingClientRect(), a = r.width * r.height;
        if (v.duration > 0 && a > area) { best = v; area = a; }
      }
      return best;
    };
    // preview: play [from, to] once, then pause. Our own seeks are marked; a seek by the user
    // (or the page) cancels the stop, so the video is theirs again.
    let stopAt = null, ourSeek = false, watched = null;
    const onTime = (e) => { if (stopAt != null && e.target.currentTime >= stopAt) { stopAt = null; e.target.pause(); } };
    const onSeek = () => { if (ourSeek) ourSeek = false; else stopAt = null; };
    const watch = (v) => {
      if (watched === v) return;
      watched?.removeEventListener('timeupdate', onTime); watched?.removeEventListener('seeking', onSeek);
      v.addEventListener('timeupdate', onTime); v.addEventListener('seeking', onSeek);
      watched = v;
    };
    const jump = (v, t) => { if (Math.abs(v.currentTime - t) > 0.05) { ourSeek = true; v.currentTime = Math.max(0, t); } };
    // While the clip panel is open the popup holds a connection; when it goes (the popup closed, or
    // the panel closed) the video goes back to where the person left it, if Hudhud moved it.
    let back = null, touched = false, armed = false;
    chrome.runtime.onConnect.addListener((port) => {
      if (port.name !== 'hh-trim') return;
      port.onMessage.addListener((m) => {
        const v = mainVideo();
        if (m.arm) { armed = true; back = v ? { v, t: v.currentTime, paused: v.paused } : null; touched = false; }
        if (m.restore) restore();
      });
      port.onDisconnect.addListener(restore);
    });
    function restore() {
      if (back && touched) {
        stopAt = null;
        jump(back.v, back.t);
        if (back.paused) back.v.pause(); else back.v.play()?.catch?.(() => {});
      }
      back = null; touched = false; armed = false;
    }
    const videoCmd = async (m) => {
      const v = mainVideo();
      if (!v) return { ok: false, href: location.href };
      watch(v);
      if (m.op === 'seek' || m.op === 'play') {
        // the panel opened before this video was there (or another one played): remember where this
        // one was the first time Hudhud moves it
        if (armed && back?.v !== v) back = { v, t: v.currentTime, paused: v.paused };
        touched = true;
      }
      let blocked = false;
      if (m.op === 'seek') { stopAt = null; jump(v, m.t); if (m.pause) v.pause(); else if (m.play) await v.play().catch(() => { blocked = true; }); }
      if (m.op === 'play') {
        stopAt = m.to;
        jump(v, m.from);
        await v.play().catch(() => { blocked = true; stopAt = null; });
      }
      return { ok: true, t: v.currentTime, d: v.duration, paused: v.paused, blocked, href: location.href };
    };
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (msg?.type === 'video') { videoCmd(msg).then(sendResponse, () => sendResponse(null)); return true; }
      if (msg?.type === 'meta') {
        let selector = '';
        if (msg.selector) {
          try { selector = document.querySelector(msg.selector)?.textContent?.trim() || ''; } catch {}
        }
        sendResponse({ title: bestTitle(), pageUrl: location.href, selector, image: bestImage() });
      }
    });
  }
})();
