/* Shared between the game and News. Only an explicit, saved choice can enable analytics. */
window.HSWCookies = (() => {
  const KEY = 'hsw-consent-v1';
  const DAY = 86400000;
  let config, dialog, blocked = false;

  function read() {
    try {
      const choice = JSON.parse(localStorage.getItem(KEY));
      if (typeof choice?.analytics !== 'boolean' || !Number.isSafeInteger(choice.at) || choice.at > Date.now()) return null;
      const until = choice.at + (choice.analytics ? 365 : 184) * DAY;
      if (Date.now() >= until) return null;
      return { ...choice, until };
    } catch { return null; }
  }

  function sync() {
    const choice = read();
    const tracker = window.HSWVisitTracker;
    if (!tracker?.stop) return; // A cached legacy tracker must never run.
    if (blocked || !choice?.analytics) return tracker.stop();
    const allowed = () => {
      const current = read();
      return !blocked && current?.analytics === true && current.at === choice.at;
    };
    try { tracker.start(config, { ...choice, allowed }); }
    catch { tracker.stop(); } // Optional analytics must never block game startup.
  }

  function choose(analytics) {
    if (!blocked && read()?.analytics === analytics) {
      dialog?.close();
      return;
    }
    blocked = true;
    const value = JSON.stringify({ analytics, at: Date.now() });
    try {
      localStorage.setItem(KEY, value);
      blocked = localStorage.getItem(KEY) !== value;
    } catch {
      try { localStorage.removeItem(KEY); } catch {}
    }
    sync();
    if (blocked && dialog?.open) {
      dialog.querySelector('[role=status]').textContent = document.documentElement.lang === 'en'
        ? 'Could not save your choice. Analytics is off for this page.'
        : 'Volbu se nepodařilo uložit. Měření na této stránce je vypnuté.';
      dialog.querySelector('[data-dismiss]').hidden = false;
    } else dialog?.close();
  }

  function open() {
    if (dialog?.open) return;
    const en = document.documentElement.lang === 'en';
    const t = (cs, english) => en ? english : cs;
    const choice = read();
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.id = 'hsw-cookies';
      dialog.setAttribute('translate', 'no');
      dialog.setAttribute('aria-labelledby', 'hsw-cookie-title');
      dialog.setAttribute('aria-describedby', 'hsw-cookie-info');
      dialog.addEventListener('keydown', e => e.stopPropagation());
      dialog.addEventListener('click', e => {
        e.stopPropagation();
        const button = e.target.closest('button');
        if (button?.hasAttribute('data-dismiss')) dialog.close();
        else if (button) choose(button.value === 'yes');
      });
      dialog.addEventListener('cancel', e => {
        if (!read() && !blocked) { e.preventDefault(); choose(false); }
      });
      document.body.append(dialog);
    }
    const signal = window.HSWVisitTracker?.privacySignal?.();
    dialog.innerHTML = `
      <div class="hsw-cookie-brand">Hard Steel War</div>
      <h2 id="hsw-cookie-title">${t('Cookies a soukromí','Cookies and privacy')}</h2>
      <div id="hsw-cookie-info">
        <p>${t('Pro přihlášení, ukládání hry a zapamatování tvé volby potřebujeme úložiště prohlížeče.','We need browser storage for sign-in, game saves and your privacy choice.')}</p>
        <p>${t('Pomůžeš nám zlepšit hru a novinky? S tvým souhlasem uložíme na 30 minut náhodné ID návštěvy. Do Supabase pošleme ID, čas, zdroj, vstupní stránku, jazyky a základní údaje o zařízení, systému, prohlížeči a zobrazení.','Help us improve the game and News. With your permission we store a random visit ID for 30 minutes and send it to Supabase with the time, source, entry page, languages and basic device, system, browser and display categories.')}</p>
        <p>${t('Statistiky uchováváme 90 dní. I bez nich můžeš hrát a založit si účet. Souhlas platí rok. Po odmítnutí se při každém načtení stránky zeptáme znovu. Volbu kdykoli změníš v nastavení nebo v patičce.','We keep statistics for 90 days. You can play and register either way. Consent lasts a year. If you decline, we’ll ask again each time the page loads. Change your choice anytime in settings or the footer.')}</p>
      </div>
      <a href="https://hswar.cz/#cookies" target="_blank" rel="noopener">${t('Zásady ochrany soukromí ↗','Privacy policy ↗')}</a>
      <p role="status">${signal ? t('Prohlížeč žádá o nesledování. Měření zůstane vypnuté.','Your browser requests no tracking. Analytics will stay off.') : choice ? (choice.analytics ? t('Statistika je povolená.','Analytics allowed.') : t('Statistika je odmítnutá.','Analytics declined.')) : ''}</p>
      <div class="hsw-cookie-actions">
        <button type="button" value="no">${choice?.analytics ? t('Odvolat souhlas','Withdraw consent') : t('Odmítnout','Decline')}</button>
        <button type="button" value="yes">${t('Přijmout','Accept')}</button>
      </div>
      <button type="button" data-dismiss ${choice ? '' : 'hidden'}>${t('Zavřít','Close')}</button>`;
    dialog.showModal();
  }

  function start(settings) {
    if (config) return;
    config = settings;
    try { sessionStorage.removeItem('hsw-visit-v1'); } catch {}
    document.addEventListener('click', event => {
      if (event.target.closest('[data-cookie-settings]')) open();
    });
    addEventListener('storage', event => {
      if (event.key !== KEY && event.key !== null) return;
      blocked = false;
      dialog?.close();
      sync();
    });
    addEventListener('pageshow', event => { if (event.persisted) sync(); });
    sync();
    if (!read()?.analytics && location.hash !== '#cookies') open();
  }

  return { start, open };
})();
