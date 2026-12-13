/* ============================================================
   BabaRoma • Tomsk — Telegram Mini App adapter
   Wraps window.Telegram.WebApp so the app also runs in a plain
   browser (demo mode) without any errors.
   ============================================================ */

'use strict';

/* Detect real Telegram environment; every call degrades gracefully. */
const TG = (() => {
  const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
  return {
    available: !!tg,
    raw: tg,
    // real Telegram env has initData; a bare object (e.g. our demo mock) may not
    isReal: !!(tg && typeof tg.initData === 'string' && tg.initData.length > 0) ||
            !!(tg && tg.platform && tg.platform !== 'unknown'),
  };
})();

/* Storage: CloudStorage inside Telegram, localStorage in the browser. */
const Store = (() => {
  const cs = TG.available && TG.raw.CloudStorage ? TG.raw.CloudStorage : null;
  return {
    async get(key) {
      if (cs) {
        try { return await new Promise((res, rej) => cs.getItem(key, (e, v) => e ? rej(e) : res(v))); }
        catch (_) { /* fall through */ }
      }
      return localStorage.getItem(key);
    },
    async set(key, val) {
      if (cs) {
        try { await new Promise((res, rej) => cs.setItem(key, val, (e) => e ? rej(e) : res())); return; }
        catch (_) { /* fall through */ }
      }
      localStorage.setItem(key, val);
    },
  };
})();

/* Haptic feedback (no-op when unsupported). */
function haptic(style) {
  const hf = TG.available && TG.raw.HapticFeedback;
  if (!hf) return;
  try {
    if (style === 'success' || style === 'error') hf.notificationOccurred(style);
    else hf.impactOccurred(style || 'light');
  } catch (_) { /* ignore */ }
}

/* Popup via Telegram dialog, falls back to our in-app toast. */
function tgAlert(message) {
  const ver = TG.available ? (parseFloat(TG.raw.version || '0') || 0) : 0;
  if (TG.available && ver >= 6.2 && TG.raw.showPopup) {
    TG.raw.showPopup({ title: 'BabaRoma', message, buttons: [{ type: 'ok' }] }, () => {});
  } else if (window.__brToast) {
    window.__brToast(message);
  }
}

/* Confirm dialog: Telegram popup with OK/Cancel, else window.confirm. */
function tgConfirm(message) {
  const ver = TG.available ? (parseFloat(TG.raw.version || '0') || 0) : 0;
  if (TG.available && ver >= 6.2 && TG.raw.showPopup) {
    return new Promise((resolve) => {
      TG.raw.showPopup({
        title: 'BabaRoma',
        message,
        buttons: [{ type: 'destructive', text: 'OK', id: 'ok' }, { type: 'cancel', id: 'cancel' }],
      }, (id) => resolve(id === 'ok'));
    });
  }
  return Promise.resolve(window.confirm(message));
}

/* MainButton helpers (the big button under the keyboard in Telegram). */
const MainBtn = {
  show(text, onPress, opts = {}) {
    if (!TG.available || !TG.raw.MainButton) return false;
    const mb = TG.raw.MainButton;
    mb.setText(text)
      .setTextColor(opts.color || '#FFFFFF')
      .setBgColor(opts.bg || '#D97008')
      .show();
    if (opts.active !== false) mb.enable(); else mb.disable();
    mb.onClick(onPress);
    return true;
  },
  hide() {
    if (TG.available && TG.raw.MainButton) TG.raw.MainButton.hide();
  },
};

/* BackButton (shown inside Telegram on nav into sheets). */
const BackBtn = {
  show(onClick) {
    if (!TG.available || !TG.raw.BackButton) return false;
    TG.raw.BackButton.onClick(onClick);
    TG.raw.BackButton.show();
    return true;
  },
  hide() {
    if (!TG.available || !TG.raw.BackButton) return;
    try { TG.raw.BackButton.offClick(() => {}); } catch (_) {}
    TG.raw.BackButton.hide();
  },
};

/* Guest identity from initDataUnsafe (name, photo, language). */
function tgGuest() {
  if (!TG.available) return null;
  const u = TG.raw.initDataUnsafe && TG.raw.initDataUnsafe.user;
  if (!u) return null;
  const names = { ru: 'ru', en: 'en', zh: 'zh' };
  return {
    id: u.id,
    firstName: u.first_name || '',
    fullName: [u.first_name, u.last_name].filter(Boolean).join(' '),
    photoUrl: u.photo_url || null,
    langCode: u.language_code || '',
    isPremium: !!u.is_premium,
  };
}

/* Map Telegram language_code to one of our app languages. */
function tgLang() {
  const g = tgGuest();
  const lc = (g && g.langCode || '').toLowerCase();
  if (lc.startsWith('ru') || lc.startsWith('be') || lc.startsWith('uk') || lc.startsWith('kk')) return 'ru';
  if (lc.startsWith('zh')) return 'zh';
  return 'en';
}

/* Init: expand, theme, viewport listeners. Call once on startup. */
function tgInit() {
  if (!TG.available) return;
  try { TG.raw.ready(); TG.raw.expand(); } catch (_) {}
  try { TG.raw.setHeaderColor('#4A3421'); TG.raw.setBackgroundColor('#382517'); } catch (_) {}
  try {
    if (TG.raw.disableVerticalSwipes) TG.raw.disableVerticalSwipes(); // 7.7+
  } catch (_) {}
  try {
    TG.raw.onEvent('viewportChanged', () => {
      document.documentElement.style.setProperty('--tg-vh', TG.raw.viewportStableHeight + 'px');
    });
  } catch (_) {}
}

/* Share button → Telegram share link. */
function tgShare(text) {
  const url = 'https://t.me/share/url?url=' + encodeURIComponent('https://t.me/') + '&text=' + encodeURIComponent(text);
  if (TG.available && TG.raw.openTelegramLink) TG.raw.openTelegramLink(url);
  else window.open(url, '_blank');
}
