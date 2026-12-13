/* ============================================================
   BabaRoma • Tomsk — app logic (vanilla JS, no dependencies)
   State lives in memory + localStorage.
   ============================================================ */

'use strict';

/* ---------------- State ---------------- */
const state = {
  lang: localStorage.getItem('br_lang') || null, // set from Telegram on boot if null
  branchId: localStorage.getItem('br_branch') || 'len63',
  cups: parseInt(localStorage.getItem('br_cups') || '5', 10),
  cart: {},            // {itemId: qty}
  category: 'all',
  kcalFilter: false,
  today: { cups: 14, checks: 32, gifts: 2 },
  scanned: false,
  guest: null,         // Telegram user, when available
};

const save = () => {
  localStorage.setItem('br_lang', state.lang);
  localStorage.setItem('br_branch', state.branchId);
  localStorage.setItem('br_cups', String(state.cups));
  // mirror into Telegram CloudStorage (async, fire-and-forget)
  Store.set('br_lang', state.lang);
  Store.set('br_branch', state.branchId);
  Store.set('br_cups', String(state.cups));
};

const $ = (id) => document.getElementById(id);
const t = (key) => (I18N[state.lang] && I18N[state.lang][key]) ?? I18N.ru[key] ?? key;
// t() is used by telegram.js's tgAlert fallback before app.js defines it in
// some load orders — expose it safely.
if (typeof window !== 'undefined') { window.__brToast = (m) => toast(m); }
const fmt = (s, vars) => s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
const rub = (n) => n.toLocaleString(state.lang === 'ru' ? 'ru-RU' : 'en-US') + ' ₽';
const branch = () => BRANCHES.find(b => b.id === state.branchId);
const esc = (s) => s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/* ---------------- i18n apply ---------------- */
function applyLang() {
  document.documentElement.lang = state.lang === 'zh' ? 'zh-CN' : state.lang;
  document.querySelectorAll('[data-i18n]').forEach(el => {
    el.textContent = t(el.dataset.i18n);
  });
  document.querySelectorAll('.lang-btn').forEach(b =>
    b.classList.toggle('active', b.dataset.lang === state.lang));
  renderAll();
}

/* ---------------- QR (fake but deterministic, drawn as SVG) ---------------- */
function drawQR() {
  const svg = $('qrSvg');
  const N = 25, cell = 29 / N;
  // deterministic pseudo-random matrix seeded from guest id
  let seed = 4829;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const M = Array.from({ length: N }, () => Array.from({ length: N }, () => rnd() > 0.52));
  const isFinder = (r, c) =>
    (r < 7 && c < 7) || (r < 7 && c >= N - 7) || (r >= N - 7 && c < 7);
  const inFinderCore = (r, c) => {
    const zones = [[0,0],[0,N-7],[N-7,0]];
    return zones.some(([zr, zc]) => r >= zr && r < zr + 7 && c >= zc && c < zc + 7);
  };
  let path = '';
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      if (isFinder(r, c)) continue;
      if (M[r][c]) path += `M${(c * cell).toFixed(2)} ${(r * cell).toFixed(2)}h${cell.toFixed(2)}v${cell.toFixed(2)}h${(-cell).toFixed(2)}z`;
    }
  }
  // finder patterns (7x7 outer + 3x3 core)
  const fin = (zr, zc) => {
    let p = '';
    for (let r = 0; r < 7; r++) for (let c = 0; c < 7; c++) {
      const ring = r === 0 || r === 6 || c === 0 || c === 6;
      const core = r >= 2 && r <= 4 && c >= 2 && c <= 4;
      if (ring || core) p += `M${((zc + c) * cell).toFixed(2)} ${((zr + r) * cell).toFixed(2)}h${cell.toFixed(2)}v${cell.toFixed(2)}h${(-cell).toFixed(2)}z`;
    }
    return p;
  };
  const d = path + fin(0, 0) + fin(0, N - 7) + fin(N - 7, 0);
  svg.innerHTML = `<rect width="29" height="29" fill="#fff"/><path d="${d}" fill="#2C1E16"/>`;
}

/* ---------------- Cups ---------------- */
function cupSvg(filled, gift) {
  // gift cup = 6th, drawn with a little ribbon/heart
  const cup = `
    <path d="M8 8h16l-2.2 15a4 4 0 0 1-4 3.4h-3.6a4 4 0 0 1-4-3.4L8 8z"
      fill="${filled ? '#D97008' : 'none'}" stroke="${filled ? '#D97008' : '#D8CBBF'}" stroke-width="2"/>
    <ellipse cx="16" cy="8" rx="8.5" ry="2.6" fill="${filled ? '#B85E06' : '#EDE3D8'}" stroke="${filled ? '#B85E06' : '#D8CBBF'}" stroke-width="2"/>
    ${filled ? '<path d="M11 20c0-3 2.2-5 5-5s5 2 5 5" stroke="#FAF7F2" stroke-width="1.8" fill="none" stroke-linecap="round"/>' : ''}
    ${gift ? '<path d="M16 30.5c-2-1.6-4-3.2-4-5a2 2 0 0 1 4-.8 2 2 0 0 1 4 .8c0 1.8-2 3.4-4 5z" fill="#7A5C8E" transform="translate(0,2) scale(0.62) translate(10,18)"/>' : ''}`;
  return `<svg viewBox="0 0 32 36" aria-hidden="true">${cup}</svg>`;
}

function renderCups() {
  const n = state.cups;
  $('cupsCount').textContent = `${n} ${t('cupsOf')}`;
  const track = $('cupsTrack');
  track.innerHTML = Array.from({ length: 6 }, (_, i) =>
    `<span class="cup${i < n ? ' earned' : ''}">${cupSvg(i < n, i === 5)}</span>`).join('');
  track.setAttribute('aria-valuenow', String(n));
  $('cupsNote').textContent = n >= 6 ? t('cupsReady') : fmt(t('cupsGoOn'), { n: 6 - n });
  $('baristaCups').innerHTML = cupSvg(Math.min(n, 6), false) +
    `<span style="align-self:center;font-size:12px;font-weight:800;margin-left:6px">${n}/6</span>`;
  $('addCupSub').textContent = fmt(t('cupsNow'), { n });
  $('redeemBtn').disabled = n < 6;
}

/* ---------------- Promo (depends on branch) ---------------- */
function renderPromo() {
  const b = branch();
  const promo = PROMOS[b.tag];
  $('promoEmoji').textContent = promo.emoji;
  $('promoTag').textContent = promo.tag[state.lang] ?? promo.tag.ru;
  $('promoTitle').textContent = promo.title[state.lang] ?? promo.title.ru;
  $('promoText').textContent = promo.text[state.lang] ?? promo.text.ru;
  const wl = $('promoWelcome');
  if (b.tag === 'university') {
    wl.hidden = false;
    $('promoWelcomeText').textContent = promo.welcome[state.lang] ?? promo.welcome.ru;
  } else wl.hidden = true;
  const st = $('promoStock');
  if (b.tag === 'residential') {
    st.hidden = false;
    $('promoStockText').textContent = promo.stock[state.lang] ?? promo.stock.ru;
  } else st.hidden = true;
}

/* ---------------- Push ---------------- */
function showPush() {
  const b = branch();
  const texts = t('pushTexts');
  const text = (texts[b.tag] && (texts[b.tag][state.lang] ?? texts[b.tag].ru)) || '';
  $('pushText').textContent = text;
  $('pushTime').textContent = t('pushNow');
  const push = $('push');
  push.hidden = false;
  void push.offsetWidth; // force reflow so the slide-in transition plays
  push.classList.add('show');
  setTimeout(() => {
    push.classList.remove('show');
    setTimeout(() => { push.hidden = true; }, 500);
  }, 4200);
}

/* ---------------- Menu ---------------- */
function illo(kind, tone) {
  const tones = {
    coffee: ['#EDE3D8', '#B98A63', '#8A5A3B'],
    food: ['#E4EDDE', '#9DBB84', '#5A725A'],
    bakery: ['#F5E9D6', '#DBA85C', '#B07A2E'],
    cakes: ['#F0E4EF', '#B98BC4', '#7A5C8E'],
  };
  const [bg, mid, dark] = tones[tone] || tones.coffee;
  const shapes = {
    coffee: `<path d="M10 12h20l-2.5 22a4 4 0 0 1-4 3.6h-7a4 4 0 0 1-4-3.6L10 12z" fill="${mid}"/><path d="M30 15h4a5 5 0 0 1 0 10h-3" fill="none" stroke="${mid}" stroke-width="3"/><path d="M15 18c3-2 7-2 10 0" stroke="${bg}" stroke-width="2.4" fill="none" stroke-linecap="round"/><ellipse cx="20" cy="12" rx="10.5" ry="3" fill="${dark}"/>`,
    bowl: `<path d="M8 22h24c0 8-5 13-12 13S8 30 8 22z" fill="${mid}"/><path d="M11 22c2-5 6-8 9-8s7 3 9 8" fill="${bg}"/><circle cx="16" cy="19" r="1.6" fill="${dark}"/><circle cx="21" cy="17.5" r="1.6" fill="${dark}"/><circle cx="25" cy="19.5" r="1.6" fill="${dark}"/>`,
    plate: `<ellipse cx="20" cy="30" rx="15" ry="4.5" fill="${mid}"/><ellipse cx="20" cy="26" rx="12" ry="3.6" fill="${bg}"/><ellipse cx="15" cy="24.5" rx="4.5" ry="2.6" fill="${mid}"/><ellipse cx="23" cy="23.5" rx="4.5" ry="2.6" fill="${dark}"/><path d="M20 20c-1.5-3 1-6 2.5-8" stroke="${mid}" stroke-width="2" fill="none" stroke-linecap="round"/>`,
    croissant: `<path d="M6 26c0-6 6-12 14-12s14 6 14 12c0 3-3 5-7 5l-2-5-2.5 6h-5L15 26l-2 5c-4 0-7-2-7-5z" fill="${mid}"/><path d="M13 21l3 9M20 19v11M27 21l-3 9" stroke="${dark}" stroke-width="2" stroke-linecap="round"/>`,
    bread: `<path d="M8 26c0-7 5-12 12-12s12 5 12 12v4a3 3 0 0 1-3 3H11a3 3 0 0 1-3-3v-4z" fill="${mid}"/><path d="M14 20c1.5 2 1.5 5 0 7M20 18c1.8 2.4 1.8 6.6 0 9M26 20c1.5 2 1.5 5 0 7" stroke="${bg}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`,
    cake: `<path d="M9 30h22l-2 5H11l-2-5z" fill="${dark}"/><path d="M11 22h18l-1.8 8H12.8L11 22z" fill="${mid}"/><path d="M13 15h14l-1.6 7H14.6L13 15z" fill="${bg}"/><circle cx="20" cy="12" r="2.2" fill="${mid}"/>`,
  };
  return `<svg viewBox="0 0 40 40" aria-hidden="true">${shapes[kind] || shapes.coffee}</svg>`;
}

function renderMenu() {
  // category chips
  $('catFilters').innerHTML = CATEGORIES.map(c =>
    `<button class="chip${state.category === c.id ? ' active' : ''}" data-cat="${c.id}">${t(c.key)}</button>`).join('');
  $('kcalChip').classList.toggle('active', state.kcalFilter);
  $('kcalChip').setAttribute('aria-pressed', String(state.kcalFilter));

  let items = MENU.filter(m => state.category === 'all' || m.cat === state.category);
  if (state.kcalFilter) items = items.filter(m => m.kcal <= 300);

  $('menuList').innerHTML = items.map(m => `
    <article class="menu-item">
      <div class="menu-illustration" style="background:${{coffee:'#F1E9DE',food:'#EAF1E2',bakery:'#F7EEDD',cakes:'#F3EAF4'}[m.tone]}">
        ${illo(m.illo, m.tone)}
      </div>
      <div class="menu-body">
        <span class="menu-name">${esc(m.name[state.lang] ?? m.name.ru)}</span>
        <span class="menu-meta">${esc(m.weight[state.lang] ?? m.weight.ru)}</span>
        ${m.cat === 'cakes' ? `<span class="preorder-badge">${t('preorder')}</span>` : ''}
        <span class="menu-kbju">${m.kcal} ${t('kcalUnit')} • ${t('nutP')} ${m.b} / ${t('nutF')} ${m.f} / ${t('nutC')} ${m.c}</span>
        <div class="menu-foot">
          <span class="menu-price">${rub(m.price)}</span>
          <button class="add-btn" data-add="${m.id}" aria-label="${t('addToCart')}: ${esc(m.name[state.lang] ?? m.name.ru)}">+</button>
        </div>
      </div>
    </article>`).join('');

  renderCartFab();
}

function cartCount() { return Object.values(state.cart).reduce((a, b) => a + b, 0); }
function cartSum() {
  return Object.entries(state.cart).reduce((s, [id, q]) => {
    const m = MENU.find(x => x.id === id); return s + (m ? m.price * q : 0);
  }, 0);
}

function renderCartFab() {
  const fab = $('cartFab');
  const n = cartCount();
  fab.hidden = n === 0;
  $('cartFabText').textContent = fmt(t('cartFab'), { n, s: rub(cartSum()) });
}

/* ---------------- Cart sheet ---------------- */
const PICKUP_TIMES = ['10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00'];

function openSheet() {
  $('sheetBackdrop').hidden = false;
  const sheet = $('cartSheet');
  sheet.hidden = false;
  void sheet.offsetWidth; // force reflow so the slide-up transition plays
  sheet.classList.add('open');
  renderSheet();
  haptic('light');
  // Telegram BackButton closes the sheet; MainButton mirrors "place order"
  BackBtn.show(closeSheet);
  MainBtn.show(t('submitOrder'), submitOrder);
}

function closeSheet() {
  const sheet = $('cartSheet');
  sheet.classList.remove('open');
  BackBtn.hide();
  MainBtn.hide();
  setTimeout(() => {
    sheet.hidden = true;
    $('sheetBackdrop').hidden = true;
    // reset confirm state for next open
    $('orderConfirm').hidden = true;
    document.querySelector('.sheet-title').hidden = false;
    $('cartItems').hidden = false;
    $('cartForm').hidden = false;
  }, 320);
}

function renderSheet() {
  const entries = Object.entries(state.cart).filter(([, q]) => q > 0);
  const hasCake = entries.some(([id]) => MENU.find(m => m.id === id)?.cat === 'cakes');
  $('cartEmpty').hidden = entries.length > 0;
  $('cartForm').hidden = entries.length === 0;
  $('cakeDateField').hidden = !hasCake;
  $('cartItems').innerHTML = entries.map(([id, q]) => {
    const m = MENU.find(x => x.id === id);
    const name = esc(m.name[state.lang] ?? m.name.ru);
    return `
      <div class="cart-item">
        <span class="cart-item-name">${name}</span>
        <span class="cart-item-qty">
          <button class="qty-btn" data-qty="-1" data-id="${id}" aria-label="−">−</button>
          <strong>${q}</strong>
          <button class="qty-btn" data-qty="1" data-id="${id}" aria-label="+">+</button>
        </span>
        <span class="cart-item-sum">${rub(m.price * q)}</span>
      </div>`;
  }).join('');
  $('cartTotal').textContent = rub(cartSum());
}

function submitOrder() {
  const sum = rub(cartSum());
  state.cart = {};
  renderCartFab();
  $('cartForm').hidden = true;
  document.querySelector('.sheet-title').hidden = true;
  $('cartItems').hidden = true;
  $('cartEmpty').hidden = true;
  $('orderConfirm').hidden = false;
  $('confirmText').textContent = fmt(t('confirmText'), { s: sum });
  haptic('success');
  MainBtn.hide();
}

/* ---------------- Barista ---------------- */
function renderBarista() {
  $('baristaGuestId').textContent = '#4829';
  renderCups();
  renderToday();
}

function renderToday() {
  $('todayRows').innerHTML = `
    <div class="today-row"><span>${t('todayCups')}</span><span class="today-row-num">${state.today.cups}</span></div>
    <div class="today-row"><span>${t('todayChecks')}</span><span class="today-row-num">${state.today.checks}</span></div>
    <div class="today-row"><span>${t('todayGifts')}</span><span class="today-row-num">${state.today.gifts}</span></div>`;
}

function addCup() {
  if (state.cups >= 6) { toast(t('cupsReady')); return; }
  state.cups++;
  state.today.cups++;
  save(); Store.set('br_cups', String(state.cups));
  renderCups(); renderToday();
  haptic(state.cups >= 6 ? 'success' : 'light');
  toast(fmt(t('cupAdded'), { n: state.cups }));
  if (state.cups >= 6) {
    // celebrate the free coffee right in Telegram
    const ver = TG.available ? (parseFloat(TG.raw.version || '0') || 0) : 0;
    if (TG.available && ver >= 6.1 && TG.raw.showAlert) TG.raw.showAlert('🎉 ' + t('cupsReady'));
  }
}

function redeemGift() {
  if (state.cups < 6) { toast(t('giftNotReady')); return; }
  state.cups = 0;
  state.today.gifts++;
  save(); Store.set('br_cups', String(state.cups));
  renderCups(); renderToday();
  haptic('success');
  toast(t('giftDone'));
}

/* ---------------- Owner charts ---------------- */
function renderOwner() {
  // KPI cards
  const kpis = [
    { label: 'kpiSpeed', value: fmt(t('kpiSpeedVal'), { n: 2 }), sub: 'kpiSpeedSub' },
    { label: 'kpiRetention', value: '+24%', sub: 'kpiRetentionSub' },
    { label: 'kpiWaste', value: '−65%', sub: 'kpiWasteSub' },
    { label: 'kpiStudents', value: '+180', sub: 'kpiStudentsSub' },
  ];
  $('kpiGrid').innerHTML = kpis.map(k => `
    <div class="kpi-card">
      <span class="kpi-label">${t(k.label)}</span>
      <span class="kpi-value">${k.value}</span>
      <span class="kpi-sub">${t(k.sub)}</span>
    </div>`).join('');

  // Tall segmented bar — one whole, parts with 2px surface gaps.
  // Colors: validated order honey->violet->terracotta->dark sage (see SEGMENTS).
  // In-block % labels only when the block is wide enough to fit them.
  const total = SEGMENTS.reduce((s, x) => s + x.value, 0);
  const bar = $('segBar');
  bar.innerHTML = SEGMENTS.map(s => {
    const pct = Math.round(s.value / total * 100);
    const wide = pct >= 14;
    return `<div class="seg" style="width:${pct}%;background:${s.color}" data-tip="${t(s.key)} — ${pct}%">
      ${wide ? `<span style="color:${s.text}">${pct}%</span>` : ''}</div>`;
  }).join('');
  $('segLegend').innerHTML = SEGMENTS.map(s => `
    <div class="seg-legend-row">
      <span class="seg-swatch" style="background:${s.color}"></span>
      <span class="seg-legend-name">${t(s.key)}</span>
      <span class="seg-legend-val">${s.value}%</span>
    </div>`).join('');

  // Forecast: paired bars (now vs after launch), one hue + muted for "now"
  const rows = [
    { key: 'forecastGuests', now: 120, after: 320 },
    { key: 'forecastChecks', now: 400, after: 1450 },
  ];
  $('forecastSub').textContent = t('forecastSub');
  $('forecastChart').innerHTML = rows.map(r => {
    const max = Math.max(r.now, r.after);
    return `
      <div class="fc-row-group" style="display:flex;flex-direction:column;gap:4px">
        <div class="fc-row">
          <span class="fc-label">${t(r.key)}</span>
          <span class="fc-track">
            <span class="fc-bar muted" style="width:${(r.now / max * 72).toFixed(1)}%" data-tip="${t('forecastNow')}: ${r.now}"></span>
            <span class="fc-val">${r.now}</span>
          </span>
        </div>
        <div class="fc-row">
          <span class="fc-label" style="visibility:hidden">${t(r.key)}</span>
          <span class="fc-track">
            <span class="fc-bar" style="width:${(r.after / max * 72).toFixed(1)}%" data-tip="${t('forecastAfter')}: ${r.after}"></span>
            <span class="fc-val">${r.after}</span>
          </span>
        </div>
      </div>`;
  }).join('');
}

/* ---------------- Chart tooltip ---------------- */
function bindChartTips() {
  const tip = $('vizTip');
  document.addEventListener('pointermove', (e) => {
    const el = e.target.closest?.('[data-tip]');
    if (!el) { tip.hidden = true; return; }
    tip.hidden = false;
    tip.textContent = el.dataset.tip;
    const phone = $('phone').getBoundingClientRect();
    const x = e.clientX - phone.left, y = e.clientY - phone.top;
    tip.style.left = Math.max(8, Math.min(x - tip.offsetWidth / 2, phone.width - tip.offsetWidth - 8)) + 'px';
    tip.style.top = (y - tip.offsetHeight - 12) + 'px';
  });
  document.addEventListener('pointerleave', () => { tip.hidden = true; });
}

/* ---------------- Toast ---------------- */
let toastTimer;
function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.hidden = false;
  void el.offsetWidth; // force reflow so the transition plays
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => { el.hidden = true; }, 300);
  }, 2200);
}

/* ---------------- Branch select ---------------- */
function renderBranches() {
  const sel = $('branchSelect');
  sel.innerHTML = BRANCHES.map(b =>
    `<option value="${b.id}"${b.id === state.branchId ? ' selected' : ''}>${esc(b.name[state.lang] ?? b.name.ru)}</option>`).join('');
}

/* ---------------- Render all ---------------- */
function renderAll() {
  renderBranches();
  renderPromo();
  renderCups();
  renderMenu();
  renderBarista();
  renderOwner();
}

/* ---------------- Events ---------------- */
function bindEvents() {
  // language
  document.querySelectorAll('.lang-btn').forEach(b =>
    b.addEventListener('click', () => {
      state.lang = b.dataset.lang;
      save(); applyLang();
    }));

  // branch
  $('branchSelect').addEventListener('change', (e) => {
    state.branchId = e.target.value;
    save();
    renderPromo();
  });

  // tabs
  document.querySelectorAll('.nav-btn').forEach(btn =>
    btn.addEventListener('click', () => {
      document.querySelectorAll('.nav-btn').forEach(b => {
        b.classList.toggle('active', b === btn);
        b.setAttribute('aria-selected', String(b === btn));
      });
      document.querySelectorAll('.tab').forEach(tab => { tab.hidden = true; });
      const tab = $('tab-' + btn.dataset.tab);
      tab.hidden = false;
      $('main').scrollTop = 0;
      if (btn.dataset.tab === 'barista') renderBarista();
    }));

  // push
  $('pushBtn').addEventListener('click', showPush);

  // cups simulator on the card tab
  $('simAddBtn').addEventListener('click', addCup);
  $('simRedeemBtn').addEventListener('click', redeemGift);

  // menu filters
  $('catFilters').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-cat]');
    if (!chip) return;
    state.category = chip.dataset.cat;
    renderMenu();
  });
  $('kcalChip').addEventListener('click', () => {
    state.kcalFilter = !state.kcalFilter;
    renderMenu();
  });

  // add to cart
  $('menuList').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-add]');
    if (!btn) return;
    const id = btn.dataset.add;
    state.cart[id] = (state.cart[id] || 0) + 1;
    renderCartFab();
    haptic('light');
    const m = MENU.find(x => x.id === id);
    toast(`+ ${m.name[state.lang] ?? m.name.ru} · ${t('inCart')}`);
  });
  $('cartFab').addEventListener('click', openSheet);

  // sheet
  $('sheetBackdrop').addEventListener('click', closeSheet);
  $('cartItems').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-qty]');
    if (!btn) return;
    const id = btn.dataset.id;
    state.cart[id] = Math.max(0, (state.cart[id] || 0) + parseInt(btn.dataset.qty, 10));
    if (!state.cart[id]) delete state.cart[id];
    renderSheet(); renderCartFab();
  });
  $('submitOrder').addEventListener('click', submitOrder);
  $('confirmClose').addEventListener('click', closeSheet);

  // barista
  $('scanBtn').addEventListener('click', () => {
    state.scanned = true;
    $('scanResult').hidden = false;
    $('scanResultText').textContent = t('scanned');
    haptic('success');
  });
  $('addCupBtn').addEventListener('click', addCup);
  $('redeemBtn').addEventListener('click', redeemGift);
  document.querySelectorAll('.check-btn').forEach(b =>
    b.addEventListener('click', () => {
      state.today.checks++;
      renderToday();
      toast(fmt(t('checkLogged'), { t: t('check' + { coffee: 'Coffee', coffeePastry: 'CoffeePastry', food: 'Food' }[b.dataset.check]) }));
    }));
}

/* ---------------- Init ---------------- */
async function boot() {
  // Telegram environment first
  tgInit();
  const guest = tgGuest();
  if (guest) {
    state.guest = guest;
    if (!localStorage.getItem('br_lang')) state.lang = tgLang();
  }
  if (!state.lang) state.lang = 'ru';

  // CloudStorage values override the localStorage defaults
  try {
    const [lang, branchId, cups] = await Promise.all([
      Store.get('br_lang'), Store.get('br_branch'), Store.get('br_cups'),
    ]);
    if (lang) state.lang = lang;
    if (branchId) state.branchId = branchId;
    if (cups !== null && !isNaN(parseInt(cups, 10))) state.cups = parseInt(cups, 10);
  } catch (_) { /* keep defaults */ }

  // populate pickup times once
  $('pickupTime').innerHTML = PICKUP_TIMES.map(x => `<option>${x}</option>`).join('');
  bindEvents();
  bindChartTips();
  applyLang();
  drawQR();
  renderGuest();
  // default tab
  document.querySelector('.nav-btn[data-tab="map"]').classList.add('active');
  document.querySelector('.nav-btn[data-tab="map"]').setAttribute('aria-selected', 'true');
  $('tab-map').hidden = false;
}

/* Personalize the card with the Telegram guest identity. */
function renderGuest() {
  const g = state.guest;
  if (!g) return;
  const idEl = $('guestId');
  // show Telegram name next to the demo card id
  idEl.textContent = `#${(g.id % 10000).toString().padStart(4, '0')}`;
  const hint = $('guestName');
  if (hint) hint.hidden = false;
  hint.textContent = g.fullName;
  if (g.photoUrl) {
    const av = document.createElement('img');
    av.className = 'guest-avatar';
    av.src = g.photoUrl;
    av.alt = '';
    av.width = 44; av.height = 44;
    idEl.before(av);
  }
}

document.addEventListener('DOMContentLoaded', boot);
