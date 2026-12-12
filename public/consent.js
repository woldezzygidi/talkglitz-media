/*
 * TalkGlitz: Google Analytics, only with consent.
 *
 * Nothing from Google loads, and no analytics cookie is set, until the reader
 * presses "Accept". The choice is kept in this browser (localStorage, which is
 * strictly necessary to remember it) for 12 months. Anyone can change their
 * mind from the "Cookie settings" link in the footer, which calls
 * window.tgConsent.open().
 *
 * Shared by talkglitz.media and archive.talkglitz.media.
 */
(function () {
  var GA_ID = 'G-XSXWYJPL6J';
  var KEY = 'tg-consent';
  var MAX_AGE = 365 * 24 * 60 * 60 * 1000;
  var loaded = false;

  function read() {
    try {
      var v = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (v && (v.choice === 'yes' || v.choice === 'no') && Date.now() - v.at < MAX_AGE) return v.choice;
    } catch (e) {}
    return null;
  }
  function write(choice) {
    try {
      localStorage.setItem(KEY, JSON.stringify({ choice: choice, at: Date.now() }));
    } catch (e) {}
  }

  window.dataLayer = window.dataLayer || [];
  function gtag() {
    window.dataLayer.push(arguments);
  }
  window.gtag = window.gtag || gtag;

  function load() {
    if (loaded) return;
    loaded = true;
    gtag('consent', 'default', {
      analytics_storage: 'granted',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    });
    gtag('js', new Date());
    // Audience measurement only: no Google signals, no ad personalisation.
    gtag('config', GA_ID, { allow_google_signals: false, allow_ad_personalization_signals: false });
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
    document.head.appendChild(s);
  }

  function clearGaCookies() {
    var host = location.hostname.split('.').slice(-2).join('.');
    document.cookie.split(';').forEach(function (c) {
      var name = c.split('=')[0].trim();
      if (name === '_ga' || name.indexOf('_ga_') === 0) {
        ['', '.' + host, location.hostname].forEach(function (d) {
          document.cookie = name + '=; Max-Age=0; path=/' + (d ? '; domain=' + d : '');
        });
      }
    });
  }

  var CSS =
    '.tgc{position:fixed;z-index:2147483000;left:16px;right:16px;bottom:16px;max-width:560px;margin:0 auto;' +
    'background:#131313;color:#f4f4f4;border-radius:14px;padding:18px 20px;box-shadow:0 10px 40px rgba(0,0,0,.35);' +
    'font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;border-top:4px solid #efc41c}' +
    '.tgc p{margin:0 0 12px}.tgc a{color:#efc41c;text-decoration:underline}' +
    '.tgc__row{display:flex;gap:10px;flex-wrap:wrap}' +
    '.tgc button{flex:1 1 140px;min-height:44px;border-radius:999px;font:600 15px/1 inherit;font-family:inherit;cursor:pointer;padding:0 18px}' +
    '.tgc__yes{background:#efc41c;color:#131313;border:0}.tgc__no{background:transparent;color:#f4f4f4;border:2px solid #f4f4f4}' +
    '.tgc button:focus-visible{outline:3px solid #08b0d0;outline-offset:2px}';

  function banner() {
    if (document.getElementById('tg-consent')) return;
    if (!document.getElementById('tg-consent-css')) {
      var st = document.createElement('style');
      st.id = 'tg-consent-css';
      st.textContent = CSS;
      document.head.appendChild(st);
    }
    var policy = location.hostname.indexOf('archive.') === 0 ? 'https://talkglitz.media/cookies' : '/cookies';
    var box = document.createElement('div');
    box.id = 'tg-consent';
    box.className = 'tgc';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-live', 'polite');
    box.setAttribute('aria-label', 'Cookie choice');
    box.innerHTML =
      '<p>Can we use Google Analytics cookies to count visits and see which stories people read? ' +
      'Ads here are served by MGID, which may set its own cookies. We never sell your data. <a href="' + policy + '">Cookie policy</a></p>' +
      '<div class="tgc__row"><button type="button" class="tgc__no">Decline</button>' +
      '<button type="button" class="tgc__yes">Accept</button></div>';
    box.querySelector('.tgc__yes').onclick = function () {
      write('yes');
      box.remove();
      load();
    };
    box.querySelector('.tgc__no').onclick = function () {
      var wasOn = loaded;
      write('no');
      box.remove();
      clearGaCookies();
      if (wasOn) location.reload();
    };
    document.body.appendChild(box);
  }

  window.tgConsent = { open: banner };

  var choice = read();
  if (choice === 'yes') load();
  else if (choice === null) {
    if (document.body) banner();
    else document.addEventListener('DOMContentLoaded', banner);
  }

  // Footer link: <a href="#cookie-settings" data-cookie-settings>
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest && e.target.closest('[data-cookie-settings]');
    if (a) {
      e.preventDefault();
      banner();
    }
  });
})();
