// Ydin: apurit, tila ja synkronointi, paneelit, toimintojen reititys ja sovelluksen runko.
'use strict';
const {
  DAYS, DAY_NAMES, SLOTS, DEFAULT_CATS, applyOp, uid, num, cap, atHome, sameProduct, guessCat, priceGuess,
  localISO, addDays, mondayOf, weekNumber, weekdayIdx, fmtDay, daysBetween, leadNum, fmtNum,
  sumQtys, scaleQty, parseIngredientLine, ingredientLine, recipeKind, recipeIcon, stepsOf, recipeStats, parseRecipeText
} = Shared;

const BUILD = (document.querySelector('meta[name=build]') || {}).content || '';
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const eur = x => (Math.round(x * 100) / 100).toLocaleString('fi-FI', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
const eur0 = x => Math.round(x).toLocaleString('fi-FI') + ' €';
const icon = (name, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name] || ''}</svg>`;
const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* täynnä tai estetty */ } };
const today = () => localISO();
const dayShort = iso => DAYS[weekdayIdx(iso)];
const dayLabel = iso => dayShort(iso) + ' ' + fmtDay(iso);

// Osastojen reittivärit ja kuvakkeet
const DEPT = {
  'Hedelmät ja vihannekset': ['#2f8f5b', 'apple'], 'Leipä': ['#b0732e', 'croissant'], 'Liha ja kala': ['#c7304b', 'beef'],
  'Maito, juusto ja munat': ['#3d7fd9', 'milk'], 'Valmisruoat': ['#e0832a', 'microwave'], 'Kuivatuotteet': ['#a88a3d', 'wheat'],
  'Pakasteet': ['#27a7bd', 'snowflake'], 'Juomat': ['#7a5bc4', 'cup-soda'], 'Herkut': ['#d4559a', 'candy'],
  'Koti ja hygienia': ['#64748b', 'spray-can'], 'Muut': ['#8d95b3', 'shopping-basket']
};
const dept = cat => DEPT[cat] || DEPT.Muut;
const KIND_COLOR = { Kala: '#3d7fd9', Kana: '#d9932b', Liha: '#c7304b', Kasvis: '#2f8f5b' };

// ---------- Avain osoitteesta: /k/<avain> ----------
const keyMatch = location.pathname.match(/^\/k\/([a-z0-9]{20,40})/);
let KEY = keyMatch ? keyMatch[1] : (lsGet('kl_key') || '');
if (keyMatch) lsSet('kl_key', KEY);
else if (KEY) history.replaceState(null, '', '/k/' + KEY);
const LS = k => 'kl_' + KEY + '_' + k;

let me = lsGet('kl_name') || '';
let server = null;        // viimeisin palvelimelta saatu tila
let version = 0;
let pending = [];         // lähettämättömät muutokset
let state = null;         // palvelimen tila + omat lähettämättömät muutokset
let aiOn = false;
let online = true;
let newBuild = '';

const ui = {
  tab: lsGet('kl_tab') || 'list',
  shop: (() => { try { return sessionStorage.getItem('kl_shop') === '1'; } catch (e) { return false; } })(), week: null, addDraft: '', homeDraft: '', expanded: {}, hold: {}, pop: '',
  rq: '', rfilter: 'all', suggestions: null
};
if (!['list', 'week', 'recipes', 'home', 'settings'].includes(ui.tab)) ui.tab = 'list';

function loadLocal() {
  try { pending = JSON.parse(lsGet(LS('pending')) || '[]'); } catch (e) { pending = []; }
  try {
    server = JSON.parse(lsGet(LS('state')) || 'null');
    if (server) { Shared.migrate(server, today()); version = server.version || 0; }
  } catch (e) { server = null; version = 0; }
}

// ---------- Ilmoitukset ----------
let toastEl = null, toastT = 0;
function toast(msg, opt = {}) {
  if (toastEl) toastEl.remove();
  const d = toastEl = document.createElement('div');
  d.className = 'toast'; d.setAttribute('role', 'status');
  const s = document.createElement('span'); s.textContent = msg; d.appendChild(s);
  if (opt.action) {
    const b = document.createElement('button'); b.textContent = opt.action;
    b.addEventListener('click', () => { d.remove(); opt.fn(); });
    d.appendChild(b);
  }
  document.body.appendChild(d);
  clearTimeout(toastT);
  toastT = setTimeout(() => d.remove(), opt.ms || (opt.action ? 6500 : 2600));
}

// ---------- Synkronointi: muutokset heti, pitkä kysely tuo toisen muutokset ----------
function rebuild() {
  if (!server) { state = null; return; }
  state = JSON.parse(JSON.stringify(server));
  for (const op of pending) { try { applyOp(state, op); } catch (e) { /* ohitetaan rikkinäinen muutos */ } }
}
function persist() {
  lsSet(LS('pending'), JSON.stringify(pending));
  if (server) lsSet(LS('state'), JSON.stringify(server));
}
let flushT = 0, flushing = false, pollCtl = null, backoff = 0, pollT = 0;
function act(...ops) {
  for (const op of ops) { if (!op) continue; op.at = op.at || Date.now(); pending.push(op); }
  rebuild(); persist(); render();
  clearTimeout(flushT); flushT = setTimeout(flush, 120);
}
// Muutos, jonka voi perua ilmoituksesta
function actUndo(ops, inverse, msg) {
  act(...ops);
  toast(msg, { action: 'Kumoa', fn: () => act(...inverse) });
}
function accept(d) {
  aiOn = !!d.ai;
  if (d.build && BUILD && d.build !== BUILD) newBuild = d.build;
  if (!d.unchanged && d.state) { server = d.state; version = d.version; rebuild(); persist(); render(); }
  maybeReload();
}
async function flush() {
  if (flushing || !pending.length || !KEY) return;
  flushing = true; stopPoll();
  const sent = pending.slice();
  let retry = 0;
  try {
    const r = await fetch('/api/ops', { method: 'POST', headers: { 'content-type': 'application/json', 'x-key': KEY }, body: JSON.stringify({ ops: sent }) });
    if (r.status === 401 || r.status === 404) { flushing = false; return gone(); }
    if (r.status === 400 || r.status === 413) {
      // Palvelin ei hyväksy tätä erää: pudotetaan se, ettei jono jää jumiin
      pending = pending.slice(sent.length); persist(); rebuild(); render();
      toast('Muutosta ei voitu tallentaa.');
    } else {
      if (!r.ok) throw new Error(r.status);
      const d = await r.json();
      pending = pending.slice(sent.length);
      setOnline(true); backoff = 0;
      accept(d);
    }
  } catch (e) { setOnline(false); retry = 4000; }
  flushing = false;
  if (pending.length) { clearTimeout(flushT); flushT = setTimeout(flush, retry || 150); }
  if (!retry) startPoll();
}
async function poll() {
  if (pollCtl || flushing || !KEY || document.visibilityState !== 'visible') return;
  const ctl = pollCtl = new AbortController();
  let wait = 0;
  try {
    const r = await fetch('/api/state?since=' + version + '&wait=1', { headers: { 'x-key': KEY }, signal: ctl.signal });
    if (pollCtl !== ctl) return;
    if (r.status === 401 || r.status === 404) { pollCtl = null; return gone(); }
    if (!r.ok) throw new Error(r.status);
    const d = await r.json();
    if (pollCtl !== ctl) return;
    setOnline(true); backoff = 0;
    accept(d);
    if (pending.length && !flushing) { clearTimeout(flushT); flushT = setTimeout(flush, 0); }
  } catch (e) {
    if (ctl.signal.aborted) { if (pollCtl === ctl) pollCtl = null; return; }
    setOnline(false);
    backoff = Math.min((backoff || 1000) * 2, 15000); wait = backoff;
  }
  if (pollCtl === ctl) pollCtl = null;
  clearTimeout(pollT); pollT = setTimeout(poll, wait);
}
function stopPoll() { if (pollCtl) { const c = pollCtl; pollCtl = null; c.abort(); } clearTimeout(pollT); }
function startPoll() { clearTimeout(pollT); pollT = setTimeout(poll, 0); }
// Ensimmäinen haku ilman odotusta, sen jälkeen pitkä kysely
async function firstSync() {
  if (!KEY) return;
  try {
    const r = await fetch('/api/state?since=' + version, { headers: { 'x-key': KEY } });
    if (r.status === 401 || r.status === 404) return gone();
    if (!r.ok) throw new Error(r.status);
    setOnline(true);
    accept(await r.json());
  } catch (e) { setOnline(false); }
  if (pending.length) flush(); else startPoll();
}
function setOnline(v) {
  if (online === v) return;
  online = v;
  const dot = $('.sync');
  if (dot) { dot.classList.toggle('off', !v); dot.title = v ? 'Ajan tasalla' : 'Ei yhteyttä – muutokset lähtevät, kun yhteys palaa'; }
  if (!state) render();
}
function resume() {
  if (document.visibilityState !== 'visible') return stopPoll();
  if (pending.length) flush(); else { stopPoll(); startPoll(); }
  if (wantAwake()) setAwake(true);
}
document.addEventListener('visibilitychange', resume);
window.addEventListener('online', resume);
window.addEventListener('pageshow', e => { if (e.persisted) resume(); });

// Uusi versio palvelimella: ladataan sivu uudelleen, kun mikään ei ole kesken
function maybeReload() {
  if (!newBuild || pending.length || overlays.length || document.visibilityState !== 'visible') return;
  const a = document.activeElement;
  if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA') && a.value) return;
  let last = '';
  try { last = sessionStorage.getItem('kl_reload') || ''; } catch (e) { return; }
  if (last === newBuild) return;
  try { sessionStorage.setItem('kl_reload', newBuild); } catch (e) { return; }
  location.reload();
}

// ---------- Näyttö päällä kaupassa ja kokatessa ----------
let wakeLock = null;
const wantAwake = () => ui.shop || overlays.some(o => o.awake);
async function setAwake(on) {
  try {
    if (on && 'wakeLock' in navigator) {
      if (!wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); }
    } else if (!on && wakeLock) { const w = wakeLock; wakeLock = null; await w.release(); }
  } catch (e) { /* ei tuettu tai estetty – ei haittaa */ }
}

// ---------- Paneelit: alhaalta nouseva (sheet) ja koko ruudun näkymä (screen) ----------
const overlays = [];
function openOverlay(kind, o) {
  const wrap = document.createElement('div');
  wrap.className = kind === 'screen' ? 'screen-wrap' : 'sheet-bg';
  const body = document.createElement('div');
  body.className = (kind === 'screen' ? 'screen' : 'sheet' + (o.tall ? ' tall' : '')) + (o.cls ? ' ' + o.cls : '');
  body.setAttribute('role', 'dialog');
  wrap.appendChild(body); document.body.appendChild(wrap);
  const ov = { el: wrap, body, kind, actions: o.actions || {}, onClose: o.onClose, render: o.render, live: !!o.live, awake: !!o.awake, modal: !!o.modal, data: o.data || {} };
  ov.update = () => {
    const top = body.scrollTop, a = document.activeElement;
    const keep = a && a.id && body.contains(a) ? { id: a.id, v: a.value, s: a.selectionStart, e: a.selectionEnd } : null;
    body.innerHTML = (kind === 'screen' ? '' : '<div class="grab"></div>') + ov.render(ov);
    body.scrollTop = top;
    if (keep) {
      const n = document.getElementById(keep.id);
      if (n) { n.value = keep.v; n.focus({ preventScroll: true }); try { n.setSelectionRange(keep.s, keep.e); } catch (e) { /* ei tekstikenttä */ } }
    }
  };
  ov.update();
  overlays.push(ov);
  if (!o.reuseHistory) history.pushState({ ov: overlays.length }, '');
  document.body.classList.add('has-overlay');
  requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.add('in')));
  if (o.focus) setTimeout(() => { const f = body.querySelector(o.focus); if (f) f.focus(); }, 300);
  if (ov.awake) setAwake(true);
  return ov;
}
const sheet = o => openOverlay('sheet', o);
const screen = o => openOverlay('screen', o);
function closeOverlay(ov, opt = {}) {
  const i = overlays.indexOf(ov);
  if (i < 0) return;
  let closed = 0;
  while (overlays.length > i) {
    const o = overlays.pop(); closed++;
    o.el.classList.remove('in');
    setTimeout(() => o.el.remove(), 260);
    if (o.onClose) { try { o.onClose(o); } catch (e) { console.error(e); } }
  }
  if (!overlays.length) document.body.classList.remove('has-overlay');
  if (!wantAwake()) setAwake(false);
  if (!opt.fromHistory && !opt.keepHistory && history.state && history.state.ov > overlays.length) history.go(-closed);
  if (!overlays.length) setTimeout(maybeReload, 400);
}
const closeTop = () => { if (overlays.length) closeOverlay(overlays[overlays.length - 1]); };
// Vaihtaa päällimmäisen paneelin toiseen ilman, että selaushistoria kasvaa
function swapOverlay(kind, o) {
  const had = overlays.length > 0;
  if (had) closeOverlay(overlays[overlays.length - 1], { keepHistory: true });
  return openOverlay(kind, Object.assign({}, o, { reuseHistory: had }));
}
window.addEventListener('popstate', e => {
  const depth = (e.state && e.state.ov) || 0;
  while (overlays.length > depth) closeOverlay(overlays[overlays.length - 1], { fromHistory: true });
});
function confirmSheet(title, text, okLabel) {
  return new Promise(resolve => {
    let ok = false;
    sheet({
      render: () => `<h2>${esc(title)}</h2>${text ? `<p>${esc(text)}</p>` : ''}
        <div class="btn-row"><button class="btn ghost" data-act="close">Peruuta</button><button class="btn danger-fill" data-act="ok">${esc(okLabel)}</button></div>`,
      actions: { ok: (el, e, ov) => { ok = true; closeOverlay(ov); } },
      onClose: () => resolve(ok)
    });
  });
}

// ---------- Toimintojen reititys ----------
const ACTIONS = {};
const on = (name, fn) => { ACTIONS[name] = fn; };
function dispatch(name, el, e) {
  const top = overlays[overlays.length - 1];
  if (top && !top.el.contains(el)) return;
  if (name === 'close' && top) return closeOverlay(top);
  const fn = (top && top.actions[name]) || ACTIONS[name];
  if (!fn) return;
  try { fn(el, e, top); } catch (err) { console.error(err); toast('Jokin meni vikaan. Yritä uudelleen.'); }
}
document.addEventListener('click', e => {
  const top = overlays[overlays.length - 1];
  if (top && e.target === top.el) { if (top.kind === 'sheet' && !top.modal) closeOverlay(top); return; }
  const el = e.target.closest('[data-act]');
  if (el) dispatch(el.dataset.act, el, e);
});
document.addEventListener('input', e => { const n = e.target.dataset && e.target.dataset.in; if (n) dispatch('in:' + n, e.target, e); });
document.addEventListener('change', e => { const n = e.target.dataset && e.target.dataset.change; if (n) dispatch(n, e.target, e); });
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.isComposing) return;
  const n = e.target.dataset && e.target.dataset.enter;
  if (n) { e.preventDefault(); dispatch(n, e.target, e); }
});
// Rikkinäinen reseptikuva pois näkyvistä (CSP estää inline-käsittelijät)
document.addEventListener('error', e => { if (e.target && e.target.tagName === 'IMG') e.target.remove(); }, true);

// ---------- Palvelinkutsut (Claude-toiminnot, reseptin tuonti) ----------
async function api(path, body) {
  let r;
  try { r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-key': KEY }, body: JSON.stringify(body || {}) }); }
  catch (e) { throw new Error('Ei yhteyttä palvelimeen.'); }
  let d = null;
  try { d = await r.json(); } catch (e) { /* tyhjä vastaus */ }
  if (!r.ok) throw new Error((d && d.error) || 'Pyyntö epäonnistui.');
  return d || {};
}

// ---------- Jakaminen ----------
async function shareText(title, text) {
  try {
    if (navigator.share) { await navigator.share({ title, text }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  copyText(text, 'Kopioitu leikepöydälle');
}
function copyText(text, msg) {
  const done = () => toast(msg || 'Kopioitu');
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, () => fallbackCopy(text, done));
  else fallbackCopy(text, done);
}
function fallbackCopy(text, done) {
  const t = document.createElement('textarea');
  t.value = text; t.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
  document.body.appendChild(t); t.select();
  try { document.execCommand('copy'); done(); } catch (e) { toast('Kopiointi ei onnistunut'); }
  t.remove();
}

// ---------- Yhteiset tilakyselyt ----------
const currentStore = () => state.stores.find(s => s.id === state.storeId) || state.stores[0];
function storeOrder() {
  const st = currentStore();
  return [...st.order, ...DEFAULT_CATS.filter(c => !st.order.includes(c))];
}
function itemPrice(it) {
  if (it.price != null) return it.price;
  const f = state.favorites[it.name.toLowerCase()];
  if (f && f.price != null) return f.price;
  return priceGuess(it.name, it.qty);
}
function weekSpent(monday = mondayOf(today())) {
  const end = addDays(monday, 7);
  return state.purchases.reduce((a, p) => { const d = localISO(new Date(p.date)); return d >= monday && d < end ? a + p.amount : a; }, 0);
}
const recipeOf = m => (m && m.recipeId && state.recipes[m.recipeId]) || null;
// Kuinka monelle ruoka tehdään: ruoan oma määrä, muuten kotitalouden oletus
const people = () => (state.settings && state.settings.people) || 2;
const mealServings = m => (m && m.servings) || people();
const scaleOf = (serv, rec) => serv / ((rec && rec.servings) || 2);
function thumb(rec, cls = 'thumb') {
  if (!rec) return `<span class="${cls} plain">${icon('utensils')}</span>`;
  const img = rec.image ? `<img src="${esc(rec.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '';
  return `<span class="${cls}" style="--k:${KIND_COLOR[recipeKind(rec)]}">${icon(recipeIcon(rec))}${img}</span>`;
}
// Lisää tuotteen kauppalistalle. Palauttaa false, jos se on siellä jo.
function addItem(name, qty = '', opt = {}) {
  name = cap(String(name || '').trim());
  if (!name) return false;
  const f = state.favorites[name.toLowerCase()];
  if (f) name = f.name;
  if (state.items.some(i => !i.done && sameProduct(i.name, name))) { if (!opt.quiet) toast(name + ' on jo listalla'); return false; }
  act({ type: 'add', noCount: !!opt.noCount, item: { id: uid(), name, qty: String(qty || '').trim(), cat: guessCat(name, state.favorites), by: me, meal: opt.meal || '', note: opt.note || '', addedAt: Date.now() } });
  return true;
}
function setTab(t) {
  ui.tab = t; lsSet('kl_tab', t);
  render(); window.scrollTo(0, 0);
}

// ---------- Runko ----------
const VIEWS = {};
const TABS = [['list', 'list-checks', 'Lista'], ['week', 'calendar-days', 'Viikko'], ['recipes', 'book-open', 'Reseptit'], ['home', 'house', 'Kotona'], ['settings', 'settings', 'Asetukset']];
const syncDot = () => `<span class="sync ${online ? '' : 'off'}" role="img" aria-label="${online ? 'Ajan tasalla' : 'Ei yhteyttä'}" title="${online ? 'Ajan tasalla' : 'Ei yhteyttä – muutokset lähtevät, kun yhteys palaa'}"></span>`;

function render() {
  const app = $('#app');
  if (!KEY) return renderWelcome();
  if (!state) { app.innerHTML = `<div class="welcome"><p>${online ? 'Ladataan…' : 'Ei yhteyttä palvelimeen. Yritetään uudelleen…'}</p></div>`; return; }
  if (!me) { if (!$('#nm')) askName(); return; }
  const a = document.activeElement;
  const keep = a && a.id && app.contains(a) ? { id: a.id, v: a.value, s: a.selectionStart, e: a.selectionEnd } : null;
  let html;
  try { html = VIEWS[ui.tab](); } catch (e) {
    console.error(e);
    html = `<div class="empty"><h2>Näkymää ei voitu näyttää</h2><p>Lataa sovellus uudelleen. Tietosi ovat tallessa.</p><button class="btn" data-act="reload">Lataa uudelleen</button></div>`;
  }
  document.body.classList.toggle('shopping', ui.shop && ui.tab === 'list');
  app.innerHTML = html + `<nav class="tabs">${TABS.map(([k, ic, label]) =>
    `<button class="${ui.tab === k ? 'on' : ''}" data-act="tab" data-v="${k}" aria-current="${ui.tab === k ? 'page' : 'false'}">${icon(ic)}${label}</button>`).join('')}</nav>`;
  if (keep) {
    const n = document.getElementById(keep.id);
    if (n) { n.value = keep.v; n.focus({ preventScroll: true }); try { n.setSelectionRange(keep.s, keep.e); } catch (e) { /* ei tekstikenttä */ } }
  }
  for (const ov of overlays) if (ov.live) { try { ov.update(); } catch (e) { console.error(e); } }
}
on('tab', el => setTab(el.dataset.v));
on('reload', () => location.reload());

function renderWelcome(msg) {
  $('#app').innerHTML = `<div class="welcome">
    <div class="mark">${icon('shopping-basket')}</div>
    <h1>Kauppalista kahdelle</h1>
    <p>Yhteinen kauppalista, viikon ruoat ja reseptit. Luo kotitalous ja jaa linkki kumppanillesi.</p>
    ${msg ? `<p class="err">${esc(msg)}</p>` : ''}
    <button class="btn wide" data-act="create">Luo kotitalous</button>
    <p class="small">Saitko linkin kumppaniltasi? Avaa se suoraan, niin pääset samaan listaan.</p></div>`;
}
on('create', async el => {
  el.disabled = true;
  try {
    const r = await fetch('/api/household', { method: 'POST' });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || 'Luonti ei onnistunut');
    KEY = d.key; lsSet('kl_key', KEY); history.replaceState(null, '', '/k/' + KEY);
    pending = []; server = null; version = 0; ui.tab = 'settings';
    await firstSync(); render();
  } catch (e) { renderWelcome(e.message === 'Failed to fetch' ? 'Ei yhteyttä palvelimeen.' : e.message); }
});
function askName() {
  $('#app').innerHTML = `<div class="welcome">
    <div class="mark">${icon('user')}</div>
    <h1>Kuka sinä olet?</h1>
    <p>Nimesi näkyy kumppanillesi tuotteissa, jotka lisäät listalle.</p>
    <input class="field" id="nm" placeholder="Etunimi" autocomplete="given-name" maxlength="30" data-enter="saveName">
    <button class="btn wide" data-act="saveName">Jatka</button></div>`;
}
on('saveName', () => {
  const v = ($('#nm').value || '').trim().slice(0, 30);
  if (!v) return $('#nm').focus();
  me = v; lsSet('kl_name', me); render();
});
// Palvelin ei tunne avainta. Avainta ei poisteta laitteelta – vika voi olla hetkellinen.
function gone() {
  stopPoll();
  $('#app').innerHTML = `<div class="welcome">
    <div class="mark">${icon('cloud-off')}</div>
    <h1>Listaa ei löytynyt</h1>
    <p>Linkki voi olla väärä, tai palvelin ei juuri nyt löydä tietoja. Yritä hetken päästä uudelleen.</p>
    <button class="btn wide" data-act="reload">Yritä uudelleen</button>
    <button class="btn quiet wide" data-act="forgetKey">Aloita uusi kotitalous</button></div>`;
}
on('forgetKey', async () => {
  if (!await confirmSheet('Aloitetaanko alusta?', 'Tämä laite unohtaa nykyisen linkin. Pääset takaisin avaamalla alkuperäisen linkin uudelleen.', 'Aloita alusta')) return;
  try { localStorage.removeItem('kl_key'); } catch (e) { /* ei haittaa */ }
  KEY = ''; server = null; state = null; history.replaceState(null, '', '/'); render();
});
