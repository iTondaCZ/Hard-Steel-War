/* One optional, coarse entry record per tab and 30-minute window. */
window.HSWVisitTracker = (() => {
  const HOSTS = ['hswar.cz', 'news.hswar.cz'];
  const KEY = 'hsw-visit-v2', WINDOW_MS = 30 * 60 * 1000;
  let cancel, expiry;
  const privacySignal = () => navigator.doNotTrack === '1' || window.doNotTrack === '1' || navigator.globalPrivacyControl === true;

  function source() {
    let host;
    try { host = new URL(document.referrer).hostname; } catch { return ['direct', 'none']; }
    if (host === location.hostname || HOSTS.includes(host)) return ['internal', 'none'];
    const search = host.match(/(?:^|\.)(google|bing|seznam|duckduckgo|yahoo)\.(?:cz|sk|com|de|pl|co\.uk|fr|at|it|es)$/);
    if (search) return ['search', search[1]];
    const social = host.match(/(?:^|\.)(facebook|instagram|tiktok|youtube|discord|reddit|x|twitter)\.com$/);
    if (social) return ['social', social[1] === 'twitter' ? 'x' : social[1]];
    if (host === 't.co') return ['social', 'x'];
    return ['other', 'none'];
  }

  function details() {
    const ua = navigator.userAgent || '';
    const browser = /Edg(e|A|iOS)?\//.test(ua) ? 'edge' : /Firefox|FxiOS/.test(ua) ? 'firefox'
      : /OPR\//.test(ua) ? 'opera' : /Chrome|CriOS/.test(ua) ? 'chrome' : /Safari/.test(ua) ? 'safari' : 'other';
    const os = /Android/.test(ua) ? 'android' : /iPhone|iPad|iPod/.test(ua) ? 'ios' : /Windows/.test(ua) ? 'windows'
      : /Macintosh/.test(ua) ? 'macos' : /CrOS/.test(ua) ? 'chromeos' : /Linux/.test(ua) ? 'linux' : 'other';
    const [visit_source, visit_provider] = source();
    const lang = (navigator.language || '').toLowerCase().split('-')[0];
    const news = location.hostname === 'news.hswar.cz' || location.pathname.endsWith('/news.html');
    const page = news ? (['#videos','#roadmap','#community'].includes(location.hash) ? location.hash.slice(1)
      : location.hash.startsWith('#post=') ? 'article' : 'news') : location.hash === '#top5' ? 'scores' : 'game';
    const width = window.innerWidth;
    return {
      visit_source, visit_provider, visit_page: page, visit_browser: browser, visit_os: os,
      visit_device: /Mobi|Android|iPhone|iPad|iPod/.test(ua) ? 'mobile' : 'desktop',
      visit_language: ['cs','sk','en','de','pl'].includes(lang) ? lang : 'other',
      visit_ui: document.documentElement.lang === 'en' ? 'en' : 'cs',
      visit_width: width < 600 ? 'xs' : width < 1024 ? 'sm' : width < 1440 ? 'md' : 'lg',
      visit_mode: matchMedia('(display-mode: standalone)').matches ? 'app' : 'web'
    };
  }

  function stop() {
    cancel?.();
    clearTimeout(expiry);
    try { sessionStorage.removeItem(KEY); } catch {}
  }

  function start(config, consent) {
    if (!consent?.allowed() || privacySignal() || !HOSTS.includes(location.hostname) || location.protocol !== 'https:') return stop();
    if (typeof globalThis.crypto?.randomUUID !== 'function' || typeof matchMedia !== 'function') return stop();
    cancel?.();
    clearTimeout(expiry);
    const now = Date.now();
    let visit;
    try { visit = JSON.parse(sessionStorage.getItem(KEY)); } catch {}
    if (!visit || !/^[0-9a-f-]{36}$/i.test(visit.id) || !Number.isFinite(visit.at) ||
        visit.at < consent.at || now < visit.at || now - visit.at >= WINDOW_MS) {
      visit = { id: crypto.randomUUID(), at: now, sent: false };
    }
    const persist = () => { try { sessionStorage.setItem(KEY, JSON.stringify(visit)); } catch {} };
    expiry = setTimeout(stop, Math.min(visit.at + WINDOW_MS, consent.until) - now);
    if (visit.sent) return;
    persist();
    const payload = {
      visit_id: visit.id, consent_version: 1, consent_day: new Date(consent.at).toISOString().slice(0, 10), ...details()
    };
    let controller, retry, attempts = 0, cancelled = false;
    function cleanup() {
      cancelled = true;
      controller?.abort();
      clearTimeout(retry);
      removeEventListener('online', send);
      document.removeEventListener('visibilitychange', send);
      cancel = null;
    }
    cancel = cleanup;
    async function send() {
      if (cancelled || controller || attempts >= 3) return;
      if (!consent.allowed() || privacySignal() || Date.now() >= visit.at + WINDOW_MS) return stop();
      if (navigator.onLine === false || document.visibilityState === 'hidden') return;
      clearTimeout(retry);
      attempts++;
      controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6000);
      try {
        const response = await fetch(config.url + '/rest/v1/rpc/record_hsw_visit_v2', {
          method: 'POST', headers: { apikey: config.publishableKey, 'Content-Type': 'application/json' },
          body: JSON.stringify(payload), signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer'
        });
        if (cancelled) return;
        if (!consent.allowed() || privacySignal()) return stop();
        if (response.ok) { visit.sent = true; persist(); }
        else if (response.status >= 400 && response.status < 500 && response.status !== 429) attempts = 3;
      } catch {} finally {
        clearTimeout(timeout);
        controller = null;
        if (!cancelled) {
          if (visit.sent || attempts >= 3) cleanup();
          else retry = setTimeout(send, attempts * 15000);
        }
      }
    }
    addEventListener('online', send);
    document.addEventListener('visibilitychange', send);
    void send();
  }
  return { start, stop, privacySignal };
})();
