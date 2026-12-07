'use strict';
const { DAYS, DEFAULT_CATS, applyOp, uid, num, atHome } = Shared;
const DAY_NAMES = { ma: 'Maanantai', ti: 'Tiistai', ke: 'Keskiviikko', to: 'Torstai', pe: 'Perjantai', la: 'Lauantai', su: 'Sunnuntai' };

// ---------- Avain linkistä: /k/<avain> ----------
const m = location.pathname.match(/^\/k\/([a-z0-9]{20,40})/);
let KEY = m ? m[1] : (localStorage.getItem('kl_key') || '');
if (m) localStorage.setItem('kl_key', KEY);
else if (KEY) history.replaceState(null, '', '/k/' + KEY);

const LS = k => 'kl_' + KEY + '_' + k;
let me = localStorage.getItem('kl_name') || '';
let server = null;          // viimeisin palvelimen tila
let version = 0;
let pending = JSON.parse(localStorage.getItem(LS('pending')) || '[]');
let state = null;           // palvelin + odottavat muutokset
let aiOn = false;
let online = true;
let tab = localStorage.getItem('kl_tab') || 'list';
let showDone = false;
let suggestions = null;

try { server = JSON.parse(localStorage.getItem(LS('state')) || 'null'); if (server) version = server.version; } catch {}

// ---------- Apurit ----------
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const eur = x => (Math.round(x * 100) / 100).toLocaleString('fi-FI', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
function toast(t) {
  const d = document.createElement('div'); d.className = 'toast'; d.textContent = t;
  document.body.appendChild(d); setTimeout(() => d.remove(), 2600);
}
function todayKey() { return DAYS[(new Date().getDay() + 6) % 7]; }
function weekStart() { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d; }

// Tuoteryhmän arvaus avainsanoilla
const CAT_WORDS = {
  'Hedelmät ja vihannekset': 'omena banaani appelsiini sitruuna lime päärynä viinirypä mansikka mustikka vadelma melon ananas avokado kiivi tomaatti kurkku paprika salaatti peruna sipuli valkosipuli porkkana kaali parsakaali kukkakaali kesäkurpitsa sieni herkkusieni pinaatti rucola yrtti basilika persilja tilli korianteri inkivääri chili purjo lanttu bataatti punajuuri maissi herne pavunverso hedelm vihann marja',
  'Leipä': 'leipä ruisleipä paahtoleipä sämpylä patonki tortilla pita näkkileipä korppu croissant pulla rieska hapankorppu',
  'Liha ja kala': 'liha jauheliha kana broiler kanan filee possu sika nauta härkä kinkku makkara nakki pekoni lohi kala tonnikala katkarapu silli muikku seiti kirjolohi leikkele salami kebab suikale',
  'Maito, juusto ja munat': 'maito kerma jogurtti rahka viili piimä voi margariini levi juusto feta mozzarella parmesan raejuusto tuorejuusto kananmuna muna kaurajuoma kauramaito ruokakerma smetana ranskankerma creme',
  'Valmisruoat': 'valmis lasagne pizza laatikko keitto salaatti-ateria eines hummus pesto',
  'Kuivatuotteet': 'pasta spagetti makaroni riisi nuudeli jauho vehnäjauho sokeri suola pippuri mauste öljy oliiviöljy etikka kahvi tee kaurahiutale hiutale mysli murot pavut linssi kikherne tomaattimurska säilyke soija ketsuppi sinappi majoneesi liemi fondi kastike leivinjauhe hunaja hillo maapähkinävoi pähkinä siemen',
  'Pakasteet': 'pakaste jäätelö pakastevihannes pakastemarja ranskalaiset',
  'Juomat': 'mehu limsa vesi kivennäisvesi olut siideri viini kokis cola energiajuoma smoothie',
  'Herkut': 'suklaa karkki keksi sipsi popcorn leivos kakku pipari',
  'Koti ja hygienia': 'wc-paperi wc paperi talouspaperi pesuaine astianpesu tiskiaine pyykki shampoo hoitoaine saippua hammastahna deodorantti roskapussi foliot folio leivinpaperi kertakäyttö pattereita paristo kynttilä vaippa'
};
function guessCat(name) {
  const n = name.toLowerCase();
  const f = state && state.favorites[n];
  if (f && f.cat) return f.cat;
  let best = 'Muut', bestLen = 0;
  for (const [cat, words] of Object.entries(CAT_WORDS)) {
    for (const w of words.split(' ')) if (w.length > bestLen && n.includes(w)) { best = cat; bestLen = w.length; }
  }
  return best;
}
function allCats() {
  const st = currentStore();
  const set = new Set([...(st ? st.order : []), ...DEFAULT_CATS]);
  return [...set];
}
function currentStore() { return state && (state.stores.find(s => s.id === state.storeId) || state.stores[0]); }
function itemPrice(it) {
  if (it.price != null) return it.price;
  const f = state.favorites[it.name.toLowerCase()];
  return f && f.price != null ? f.price : null;
}

// ---------- Synkronointi ----------
function rebuild() {
  if (!server) { state = null; return; }
  state = JSON.parse(JSON.stringify(server));
  for (const op of pending) applyOp(state, op);
}
function persist() {
  localStorage.setItem(LS('pending'), JSON.stringify(pending));
  if (server) localStorage.setItem(LS('state'), JSON.stringify(server));
}
function act(op) {
  pending.push(op);
  rebuild(); persist(); render();
  clearTimeout(act.t); act.t = setTimeout(sync, 150);
}
let syncing = false;
async function sync() {
  if (syncing || !KEY) return;
  syncing = true;
  try {
    let r;
    const sent = pending.slice();
    if (sent.length) {
      r = await fetch('/api/ops', { method: 'POST', headers: { 'content-type': 'application/json', 'x-key': KEY }, body: JSON.stringify({ ops: sent }) });
    } else {
      r = await fetch('/api/state?since=' + version, { headers: { 'x-key': KEY } });
    }
    if (r.status === 404 || r.status === 401) { setOnline(true); return showMissing(); }
    if (!r.ok) throw new Error(r.status);
    const d = await r.json();
    if (sent.length) pending = pending.slice(sent.length);
    if (!d.unchanged) { server = d.state; version = d.version; aiOn = !!d.ai; }
    rebuild(); persist();
    setOnline(true);
    if (!d.unchanged || sent.length) render();
  } catch (e) {
    setOnline(false);
  } finally { syncing = false; }
  if (pending.length && online) setTimeout(sync, 300);
}
function setOnline(v) {
  if (online !== v) { online = v; const dot = $('.dot'); if (dot) dot.classList.toggle('off', !v); }
}
setInterval(() => { if (document.visibilityState === 'visible') sync(); }, 3000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sync(); });
window.addEventListener('online', sync);

// ---------- Näkymät ----------
function render() {
  const app = $('#app');
  if (!KEY) return renderWelcome();
  if (!state) { app.innerHTML = '<div class="empty">Ladataan…</div>'; return; }
  if (!me) { if (!$('#nm')) askName(); return; }

  const fid = document.activeElement && ['add', 'homeAdd'].includes(document.activeElement.id) ? document.activeElement.id : null;
  const focused = fid ? document.activeElement.value : null;
  const st = currentStore();
  app.innerHTML = `
    <header><h1>${{ list: 'Kauppalista', week: 'Viikon ruoat', home: 'Kotona', favs: 'Vakio-ostokset', settings: 'Asetukset' }[tab]}</h1>
      ${tab === 'list' ? `<button class="chip" data-act="pickStore">🏪 ${esc(st.name)}</button>` : ''}
      <span class="dot ${online ? '' : 'off'}" title="${online ? 'Synkronoitu' : 'Ei yhteyttä – muutokset lähtevät kun yhteys palaa'}"></span></header>
    <main>${({ list: viewList, week: viewWeek, home: viewHome, favs: viewFavs, settings: viewSettings }[tab] || viewList)()}</main>
    <nav>
      ${[['list', '☑︎', 'Lista'], ['week', '🗓', 'Viikko'], ['home', '🏠', 'Kotona'], ['favs', '★', 'Vakiot'], ['settings', '⚙︎', 'Asetukset']]
        .map(([k, i, t]) => `<button class="${tab === k ? 'on' : ''}" data-act="tab" data-v="${k}"><b>${i}</b>${t}</button>`).join('')}
    </nav>`;
  if (fid) { const a = $('#' + fid); if (a) { a.value = focused; a.focus(); } }
}

function viewList() {
  const st = currentStore();
  const order = [...st.order, ...DEFAULT_CATS.filter(c => !st.order.includes(c))];
  const open = state.items.filter(i => !i.done);
  const done = state.items.filter(i => i.done);
  const groups = {};
  for (const it of open) (groups[it.cat] = groups[it.cat] || []).push(it);
  const cats = Object.keys(groups).sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
  const onList = new Set(open.map(i => i.name.toLowerCase()));
  const quick = Object.values(state.favorites).filter(f => !onList.has(f.name.toLowerCase()) && (f.pinned || f.count >= 2))
    .sort((a, b) => (b.pinned - a.pinned) || (b.count - a.count)).slice(0, 14);

  const all = [...open, ...done];
  const priced = all.map(itemPrice);
  const total = priced.reduce((a, p) => a + (p || 0), 0);
  const missing = priced.filter(p => p == null).length;
  const spent = weekSpent();
  const pct = state.budget ? Math.min(100, (spent + total) / state.budget * 100) : 0;

  return `
    <div class="addrow"><input id="add" placeholder="Lisää tuote, esim. maito 2 l" autocomplete="off" enterkeyhint="done" list="favlist">
      <button class="btn" data-act="add">Lisää</button></div>
    <datalist id="favlist">${Object.values(state.favorites).map(f => `<option value="${esc(f.name)}">`).join('')}</datalist>
    ${quick.length ? `<div class="quick">${quick.map(f => `<button data-act="quickAdd" data-v="${esc(f.name)}">+ ${esc(f.name)}</button>`).join('')}</div>` : ''}
    ${open.length ? cats.map(c => `<div class="cat">${esc(c)}</div><div class="card">${groups[c].map(itemRow).join('')}</div>`).join('')
      : `<div class="empty">Lista on tyhjä.<br>Lisää tuotteita yllä tai tuo ainekset viikon ruoista.</div>`}
    ${done.length ? `<div class="row" style="margin:16px 4px 6px">
        <button class="btn ghost small" data-act="toggleDone">${showDone ? 'Piilota' : 'Näytä'} ostetut (${done.length})</button>
        <button class="btn ghost small" data-act="finishTrip">Kauppareissu valmis</button></div>
      ${showDone ? `<div class="card">${done.map(itemRow).join('')}</div>` : ''}` : ''}
    ${all.length ? `<div class="summary card" style="padding:14px">
      <div class="row"><b>Arvio yhteensä</b><b>${missing === all.length ? '–' : eur(total)}</b></div>
      ${missing ? `<div class="row"><span class="muted">${missing} tuotteelta puuttuu hinta</span>
        ${aiOn ? `<button class="btn ghost small" data-act="estimate">Arvioi hinnat</button>` : ''}</div>` : ''}
      <div class="bar ${spent + total > state.budget ? 'over' : ''}"><i style="width:${pct}%"></i></div>
      <div class="muted">Viikolla ostettu ${eur(spent)} + tämä lista ${eur(total)} / budjetti ${eur(state.budget)}</div>
    </div>` : ''}`;
}
function itemRow(it) {
  const p = itemPrice(it);
  const meta = [!it.done && atHome(state, it.name) ? '🏠 löytyy kotoa?' : '', it.by && it.by !== me ? it.by : '', it.meal ? '🍽 ' + it.meal : '', p != null ? '~' + eur(p) : ''].filter(Boolean).join(' · ');
  return `<div class="item ${it.done ? 'done' : ''}">
    <button class="check" data-act="toggle" data-id="${it.id}" aria-label="Ostettu"><span>${it.done ? '✓' : ''}</span></button>
    <div class="txt" data-act="editItem" data-id="${it.id}"><div class="name">${esc(it.name)}</div>${meta ? `<div class="meta">${esc(meta)}</div>` : ''}</div>
    ${it.qty ? `<div class="qty" data-act="editItem" data-id="${it.id}">${esc(it.qty)}</div>` : ''}</div>`;
}
function weekSpent() {
  const ws = weekStart().getTime();
  return state.purchases.filter(p => new Date(p.date).getTime() >= ws).reduce((a, p) => a + p.amount, 0);
}

function viewWeek() {
  const t = todayKey();
  const count = DAYS.reduce((a, d) => a + state.meals[d].length, 0);
  return `
    <div class="btns" style="margin-top:4px">
      ${aiOn ? `<button class="btn" data-act="suggest">✨ Ehdota ruokia</button>` : ''}
      <button class="btn ${aiOn ? 'ghost' : ''}" data-act="mealsToList" ${count ? '' : 'disabled'}>Ainekset listalle</button>
    </div>
    ${suggestions ? viewSuggestions() : ''}
    <div style="height:12px"></div>
    ${DAYS.map(d => `<div class="card day ${d === t ? 'today' : ''}">
      <h3>${DAY_NAMES[d]}${d === t ? ' · tänään' : ''}<button class="btn ghost small" data-act="newMeal" data-day="${d}">+ Ruoka</button></h3>
      ${state.meals[d].map(ml => `<div class="meal" data-act="editMeal" data-day="${d}" data-id="${ml.id}">
        <div>${esc(ml.name)}</div><div class="muted">${ml.ingredients.length ? ml.ingredients.map(g => atHome(state, g.name) ? '<span style="color:var(--accent)">' + esc(g.name) + ' ✓</span>' : esc(g.name)).join(', ') : 'Ei aineksia – napauta lisätäksesi'}</div>${homeCount(ml)}</div>`).join('')}
    </div>`).join('')}
    ${count ? `<button class="btn ghost wide" data-act="clearWeek" style="margin:8px 0 20px">Tyhjennä viikko</button>` : ''}`;
}
function viewSuggestions() {
  if (suggestions === 'loading') return `<div class="card" style="margin-top:12px;padding:16px" class="muted">✨ Claude miettii ruokia…</div>`;
  return `<div class="card" style="margin-top:12px">
    <div class="row" style="padding:12px"><b>Ehdotukset</b><button class="btn ghost small" data-act="closeSugg">Sulje</button></div>
    ${suggestions.map((s, i) => `<div class="sugg"><div><b>${esc(s.name)}</b></div>
      <div class="muted">${esc((s.ingredients || []).map(g => g.name).join(', '))}</div>
      <div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap">${DAYS.map(d => `<button class="btn ghost small" data-act="useSugg" data-i="${i}" data-day="${d}">${d}</button>`).join('')}</div></div>`).join('')}
  </div>`;
}

function homeCount(ml) {
  const h = ml.ingredients.filter(g => atHome(state, g.name)).length;
  return h ? `<div class="muted" style="font-size:13px">🏠 ${h}/${ml.ingredients.length} kotona</div>` : '';
}
const STAPLES = ['Suola', 'Pippuri', 'Öljy', 'Oliiviöljy', 'Voi', 'Vehnäjauho', 'Sokeri', 'Riisi', 'Pasta', 'Kaurahiutale', 'Kahvi', 'Tee', 'Maito', 'Kananmuna', 'Sipuli', 'Valkosipuli', 'Peruna', 'Soijakastike', 'Tomaattimurska', 'Kuivahiiva', 'Oregano', 'Currytahna', 'Ketsuppi', 'Sinappi', 'Majoneesi', 'Juustoraaste'];
function viewHome() {
  const p = Object.values(state.pantry || {}).sort((a, b) => a.name.localeCompare(b.name, 'fi'));
  const have = new Set(p.map(x => x.name.toLowerCase()));
  // ehdotukset: viikon ruokien ainekset + peruskaappi, joita ei vielä ole merkitty
  const weekIng = [...new Set(DAYS.flatMap(d => state.meals[d].flatMap(m => m.ingredients.map(g => g.name.charAt(0).toUpperCase() + g.name.slice(1)))))];
  const sugg = [...weekIng, ...STAPLES].filter((n, i, a) => a.findIndex(x => x.toLowerCase() === n.toLowerCase()) === i && !have.has(n.toLowerCase()) && !atHome(state, n)).slice(0, 30);
  return `
    <div class="addrow"><input id="homeAdd" placeholder="Mitä kotoa löytyy? esim. riisi" autocomplete="off" enterkeyhint="done">
      <button class="btn" data-act="homeAdd">Lisää</button></div>
    <p class="muted" style="margin:0 4px 10px">Kotona olevia ei lisätä kauppalistalle viikon ruoista. Kun jokin loppuu, napauta → listalle.</p>
    ${sugg.length ? `<div class="cat">Napauta mitä kotoa löytyy</div><div class="quick" style="flex-wrap:wrap">${sugg.map(n => `<button data-act="homeQuick" data-v="${esc(n)}">+ ${esc(n)}</button>`).join('')}</div>` : ''}
    ${p.length ? `<div class="cat">Kotona (${p.length})</div><div class="card">${p.map(x => `<div class="fav">
        <span class="name">${esc(x.name)}</span>
        <button class="btn ghost small" data-act="homeOut" data-v="${esc(x.name)}">Loppui → listalle</button>
        <button class="icon" data-act="homeDel" data-v="${esc(x.name)}" aria-label="Poista">✕</button></div>`).join('')}</div>
      <button class="btn ghost wide" data-act="homeClear" style="margin:12px 0 20px">Tyhjennä Kotona-lista</button>`
      : `<div class="empty">Ei vielä mitään merkitty.<br>Lisää yllä tai napauta ehdotuksia.</div>`}`;
}

function viewFavs() {
  const favs = Object.values(state.favorites).sort((a, b) => (b.pinned - a.pinned) || (b.count - a.count) || a.name.localeCompare(b.name, 'fi'));
  const onList = new Set(state.items.filter(i => !i.done).map(i => i.name.toLowerCase()));
  if (!favs.length) return `<div class="empty">Täällä näkyvät usein ostetut tuotteet. Ne kertyvät automaattisesti listalta – merkitse tähdellä vakio-ostokset.</div>`;
  return `<p class="muted" style="margin:4px 4px 10px">Napauta lisätäksesi listalle. ★ = vakio-ostos, näkyy aina pikavalinnoissa.</p>
    <div class="card">${favs.map(f => `<div class="fav">
      <span class="name" data-act="quickAdd" data-v="${esc(f.name)}">${onList.has(f.name.toLowerCase()) ? '✓ ' : ''}${esc(f.name)}
        <span class="muted"> ${f.count}×${f.price != null ? ' · ~' + eur(f.price) : ''}</span></span>
      <button class="icon ${f.pinned ? 'on' : ''}" data-act="pin" data-v="${esc(f.name)}">${f.pinned ? '★' : '☆'}</button>
      <button class="icon" data-act="unfav" data-v="${esc(f.name)}">✕</button></div>`).join('')}</div>`;
}

function viewSettings() {
  const link = location.origin + '/k/' + KEY;
  const ws = weekStart().getTime();
  const recent = state.purchases.slice().reverse().slice(0, 12);
  return `
    <section><h2>Jaa kumppanille</h2>
      <div class="card" style="padding:14px">
        <p class="muted" style="margin-top:0">Kuka tahansa linkin saanut voi muokata listaa. Avaa linkki iPhonen Safarissa ja valitse Jaa → Lisää Koti-valikkoon.</p>
        <div class="btns"><button class="btn" data-act="share">Jaa linkki</button><button class="btn ghost" data-act="copy">Kopioi</button></div>
        <div class="muted" style="margin-top:10px;word-break:break-all;font-size:13px">${esc(link)}</div>
      </div></section>
    <section><h2>Sinä</h2><div class="card" style="padding:14px">
      <label style="margin-top:0">Nimesi (näkyy toiselle lisäämissäsi tuotteissa)</label>
      <input class="field" id="setName" value="${esc(me)}"></div></section>
    <section><h2>Budjetti</h2><div class="card" style="padding:14px">
      <label style="margin-top:0">Ruokabudjetti viikossa (€)</label>
      <input class="field" id="setBudget" inputmode="decimal" value="${state.budget}">
      <div class="muted" style="margin-top:10px">Tällä viikolla ostettu: <b>${eur(weekSpent())}</b></div>
      ${recent.length ? `<div style="margin-top:10px">${recent.map(p => `<div class="row" style="padding:4px 0">
        <span class="muted">${new Date(p.date).toLocaleDateString('fi-FI', { weekday: 'short', day: 'numeric', month: 'numeric' })} ${esc(p.by || '')}${new Date(p.date).getTime() >= ws ? '' : ''}</span>
        <span>${eur(p.amount)} <button class="icon" style="width:32px;height:32px;font-size:15px" data-act="delPurchase" data-v="${esc(p.date)}">✕</button></span></div>`).join('')}</div>` : ''}
    </div></section>
    <section><h2>Kaupat ja osastojärjestys</h2>
      <p class="muted" style="margin:0 4px 8px">Järjestä osastot siihen järjestykseen, jossa kuljet kaupassa. Lista järjestyy valitun kaupan mukaan.</p>
      ${state.stores.map(st => `<div class="card" style="padding:12px 14px;margin-bottom:8px">
        <div class="row"><b>${esc(st.name)}</b><span>
          <button class="btn ghost small" data-act="editStore" data-id="${st.id}">Muokkaa</button></span></div></div>`).join('')}
      <button class="btn ghost wide" data-act="newStore">+ Lisää kauppa</button></section>
    <section><h2>Tietoa</h2><p class="muted" style="margin:0 4px 30px">Claude-ominaisuudet: ${aiOn ? 'käytössä' : 'ei käytössä (palvelimelta puuttuu ANTHROPIC_API_KEY)'}.</p></section>`;
}

// ---------- Alhaalta nouseva paneeli ----------
function sheet(html, onSave) {
  const bg = document.createElement('div'); bg.className = 'sheet-bg';
  bg.innerHTML = `<div class="sheet">${html}</div>`;
  document.body.appendChild(bg);
  const close = () => bg.remove();
  bg.addEventListener('click', e => {
    if (e.target === bg || e.target.dataset.close !== undefined) return close();
    const b = e.target.closest('[data-s]');
    if (b) { const r = onSave(b.dataset.s, bg, b); if (r !== false) close(); }
  });
  const first = bg.querySelector('input,textarea');
  if (first && !first.dataset.nofocus) setTimeout(() => first.focus(), 50);
  return bg;
}

function editItemSheet(id) {
  const it = state.items.find(i => i.id === id); if (!it) return;
  sheet(`<h2>Muokkaa tuotetta</h2>
    <label>Tuote</label><input class="field" id="e_name" value="${esc(it.name)}" data-nofocus>
    <label>Määrä</label><input class="field" id="e_qty" value="${esc(it.qty)}" placeholder="esim. 2 kpl, 1 kg">
    <label>Osasto</label><select class="field" id="e_cat">${allCats().map(c => `<option ${c === it.cat ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
    <label>Hinta (€, arvio)</label><input class="field" id="e_price" inputmode="decimal" value="${itemPrice(it) ?? ''}">
    <div class="btns"><button class="btn ghost" data-s="del">Poista</button><button class="btn" data-s="save">Tallenna</button></div>`,
    (a, bg) => {
      if (a === 'del') return act({ type: 'delete', id });
      act({ type: 'update', id, patch: { name: bg.querySelector('#e_name').value, qty: bg.querySelector('#e_qty').value, cat: bg.querySelector('#e_cat').value, price: num(bg.querySelector('#e_price').value) } });
    });
}

function mealSheet(day, id, preset) {
  const ml = id ? state.meals[day].find(x => x.id === id) : preset || { name: '', ingredients: [] };
  const lines = ml.ingredients.map(g => g.qty ? `${g.name}, ${g.qty}` : g.name).join('\n');
  sheet(`<h2>${DAY_NAMES[day]}</h2>
    <label>Ruoka</label><input class="field" id="m_name" value="${esc(ml.name)}" placeholder="esim. Lohikeitto">
    <label>Ainekset – yksi per rivi, määrä pilkun jälkeen</label>
    <textarea class="field" id="m_ing" placeholder="lohi, 400 g&#10;peruna, 1 kg&#10;kerma, 2 dl">${esc(lines)}</textarea>
    <div class="btns">${id ? '<button class="btn ghost" data-s="del">Poista</button>' : '<button class="btn ghost" data-close>Peru</button>'}<button class="btn" data-s="save">Tallenna</button></div>`,
    (a, bg) => {
      let meals = state.meals[day].slice();
      if (a === 'del') meals = meals.filter(x => x.id !== id);
      else {
        const name = bg.querySelector('#m_name').value.trim();
        if (!name) { toast('Anna ruoalle nimi'); return false; }
        const ingredients = bg.querySelector('#m_ing').value.split('\n').map(l => l.trim()).filter(Boolean)
          .map(l => { const i = l.indexOf(','); return i < 0 ? { name: l, qty: '' } : { name: l.slice(0, i).trim(), qty: l.slice(i + 1).trim() }; });
        const obj = { id: id || uid(), name, ingredients };
        meals = id ? meals.map(x => x.id === id ? obj : x) : [...meals, obj];
      }
      act({ type: 'setDay', day, meals });
    });
}

function storeSheet(id) {
  const st = id ? JSON.parse(JSON.stringify(state.stores.find(s => s.id === id))) : { id: uid(), name: '', order: DEFAULT_CATS.slice() };
  const listHtml = () => st.order.map((c, i) => `<li><span>${esc(c)}</span>
    <button class="icon" data-s="up" data-i="${i}">↑</button><button class="icon" data-s="down" data-i="${i}">↓</button></li>`).join('');
  const bg = sheet(`<h2>${id ? 'Muokkaa kauppaa' : 'Uusi kauppa'}</h2>
    <label>Kaupan nimi</label><input class="field" id="s_name" value="${esc(st.name)}" placeholder="esim. Lidl Lauttasaari" ${id ? 'data-nofocus' : ''}>
    <label>Osastojen järjestys kulkureitin mukaan</label><ul class="order" id="s_order">${listHtml()}</ul>
    <div class="btns">${id && state.stores.length > 1 ? '<button class="btn ghost" data-s="del">Poista</button>' : '<button class="btn ghost" data-close>Peru</button>'}<button class="btn" data-s="save">Tallenna</button></div>`,
    (a, bg, b) => {
      if (a === 'up' || a === 'down') {
        const i = +b.dataset.i, j = a === 'up' ? i - 1 : i + 1;
        if (j >= 0 && j < st.order.length) [st.order[i], st.order[j]] = [st.order[j], st.order[i]];
        bg.querySelector('#s_order').innerHTML = listHtml();
        return false;
      }
      let stores = state.stores.slice();
      if (a === 'del') stores = stores.filter(s => s.id !== id);
      else {
        st.name = bg.querySelector('#s_name').value.trim() || 'Kauppa';
        stores = id ? stores.map(s => s.id === id ? st : s) : [...stores, st];
      }
      act({ type: 'stores', stores });
      if (a === 'save' && !id) act({ type: 'store', id: st.id });
    });
}

function pickStoreSheet() {
  sheet(`<h2>Missä kaupassa olet?</h2>
    <div class="card">${state.stores.map(st => `<div class="fav" data-s="${st.id}" style="padding:14px"><span class="name">${st.id === state.storeId ? '✓ ' : ''}${esc(st.name)}</span></div>`).join('')}</div>
    <div class="btns"><button class="btn ghost" data-s="__new">+ Uusi kauppa</button></div>`,
    a => { if (a === '__new') return setTimeout(() => storeSheet(null), 50); act({ type: 'store', id: a }); });
}

function finishTripSheet() {
  const done = state.items.filter(i => i.done);
  const est = done.reduce((a, it) => a + (itemPrice(it) || 0), 0);
  sheet(`<h2>Kauppareissu valmis</h2>
    <p class="muted">${done.length} tuotetta poistetaan listalta. Kirjaa kuitin summa budjettiseurantaan.</p>
    <label>Kuitin summa (€)</label><input class="field" id="t_sum" inputmode="decimal" value="${est ? est.toFixed(2) : ''}">
    <div class="btns"><button class="btn ghost" data-s="skip">Ohita summa</button><button class="btn" data-s="save">Kirjaa</button></div>`,
    (a, bg) => {
      if (a === 'save') {
        const v = num(bg.querySelector('#t_sum').value);
        if (v != null) act({ type: 'purchase', amount: v, by: me, date: new Date().toISOString() });
      }
      act({ type: 'clearDone' });
      showDone = false;
      toast('Hyvä! Lista siivottu.');
    });
}

// ---------- Toiminnot ----------
function parseInput(t) {
  // "maito 2 l" / "2 kpl banaani" / "kerma, 2 dl"
  t = t.trim(); let qty = '';
  let mm = t.match(/^(.*?),\s*(.+)$/);
  if (mm) return { name: mm[1].trim(), qty: mm[2].trim() };
  mm = t.match(/^(.*?)\s+(\d+[\d.,]*\s*(?:kpl|kg|g|l|dl|pkt|prk|pss|tlk|rs)?)$/i);
  if (mm) return { name: mm[1].trim(), qty: mm[2].trim() };
  mm = t.match(/^(\d+[\d.,]*\s*(?:kpl|kg|g|l|dl|pkt|prk|pss|tlk|rs)?)\s+(.+)$/i);
  if (mm) return { name: mm[2].trim(), qty: mm[1].trim() };
  return { name: t, qty };
}
function capitalize(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
function addItem(name, qty = '', meal = '') {
  name = capitalize(name.trim()); if (!name) return;
  const f = state.favorites[name.toLowerCase()];
  if (f) name = f.name;
  const exists = state.items.find(i => !i.done && i.name.toLowerCase() === name.toLowerCase());
  if (exists) { if (!meal) toast(name + ' on jo listalla'); return false; }
  act({ type: 'add', item: { id: uid(), name, qty, cat: guessCat(name), by: me, meal, addedAt: Date.now() } });
  return true;
}

async function estimatePrices() {
  const names = [...new Set(state.items.filter(i => itemPrice(i) == null).map(i => i.name))];
  if (!names.length) return;
  toast('Arvioidaan hintoja…');
  try {
    const r = await fetch('/api/prices', { method: 'POST', headers: { 'content-type': 'application/json', 'x-key': KEY }, body: JSON.stringify({ names }) });
    const d = await r.json(); if (!r.ok) throw new Error(d.error);
    const lower = Object.fromEntries(Object.entries(d.prices).map(([k, v]) => [k.toLowerCase(), v]));
    for (const it of state.items) if (itemPrice(it) == null && lower[it.name.toLowerCase()] != null) act({ type: 'update', id: it.id, patch: { price: lower[it.name.toLowerCase()] } });
    toast('Hinnat arvioitu – voit korjata napauttamalla tuotetta');
  } catch (e) { toast(e.message || 'Arviointi epäonnistui'); }
}

function suggestSheet() {
  sheet(`<h2>✨ Ruokaehdotukset</h2>
    <label>Toive (vapaaehtoinen)</label>
    <input class="field" id="w" placeholder="esim. nopeita arkiruokia, kalaa kerran, ei sieniä">
    <div class="btns"><button class="btn ghost" data-close>Peru</button><button class="btn" data-s="go">Ehdota</button></div>`,
    async (a, bg) => {
      const wish = bg.querySelector('#w').value;
      suggestions = 'loading'; render();
      try {
        const r = await fetch('/api/suggest', { method: 'POST', headers: { 'content-type': 'application/json', 'x-key': KEY }, body: JSON.stringify({ wish }) });
        const d = await r.json(); if (!r.ok) throw new Error(d.error);
        suggestions = d.meals;
      } catch (e) { suggestions = null; toast(e.message || 'Ehdotus epäonnistui'); }
      render();
    });
}

function mealsToList() {
  // Yhdistä sama tuote eri ruoista yhdeksi riviksi, määrät peräkkäin (esim. "2 tlk + 1 tlk")
  const merged = new Map();
  for (const d of DAYS) for (const ml of state.meals[d]) for (const g of ml.ingredients) {
    const k = g.name.trim().toLowerCase(); if (!k) continue;
    const e = merged.get(k) || { name: g.name.trim(), qtys: [], meals: [] };
    if (g.qty) e.qtys.push(g.qty);
    if (!e.meals.includes(ml.name)) e.meals.push(ml.name);
    merged.set(k, e);
  }
  let n = 0, home = 0;
  for (const e of merged.values()) {
    if (atHome(state, e.name)) { home++; continue; }
    const meal = e.meals.length > 1 ? e.meals.length + ' ruokaan' : e.meals[0];
    if (addItem(e.name, e.qtys.join(' + ').slice(0, 30), meal)) n++;
  }
  toast((n ? `${n} ainesta lisätty listalle` : 'Ei lisättävää – kaikki on jo listalla') + (home ? ` · ${home} löytyi kotoa` : ''));
  if (n) { tab = 'list'; localStorage.setItem('kl_tab', tab); render(); }
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el || el.closest('.sheet')) return;
  const a = el.dataset.act;
  switch (a) {
    case 'tab': tab = el.dataset.v; localStorage.setItem('kl_tab', tab); render(); scrollTo(0, 0); break;
    case 'add': { const inp = $('#add'); const p = parseInput(inp.value); inp.value = ''; if (p.name) addItem(p.name, p.qty); const n = $('#add'); if (n) { n.value = ''; n.focus(); } break; }
    case 'quickAdd': if (addItem(el.dataset.v)) toast(el.dataset.v + ' lisätty'); break;
    case 'toggle': { const it = state.items.find(i => i.id === el.dataset.id); if (it) act({ type: 'update', id: it.id, patch: { done: !it.done } }); break; }
    case 'editItem': editItemSheet(el.dataset.id); break;
    case 'toggleDone': showDone = !showDone; render(); break;
    case 'finishTrip': finishTripSheet(); break;
    case 'estimate': estimatePrices(); break;
    case 'pickStore': pickStoreSheet(); break;
    case 'newMeal': mealSheet(el.dataset.day, null); break;
    case 'editMeal': mealSheet(el.dataset.day, el.dataset.id); break;
    case 'clearWeek': if (confirm('Tyhjennetäänkö koko viikon ruokalista?')) act({ type: 'clearWeek' }); break;
    case 'mealsToList': mealsToList(); break;
    case 'suggest': suggestSheet(); break;
    case 'closeSugg': suggestions = null; render(); break;
    case 'useSugg': {
      const s = suggestions[+el.dataset.i]; const day = el.dataset.day;
      act({ type: 'setDay', day, meals: [...state.meals[day], { id: uid(), name: s.name, ingredients: s.ingredients || [] }] });
      suggestions = suggestions.filter((_, i) => i !== +el.dataset.i); if (!suggestions.length) suggestions = null;
      render(); toast(s.name + ' → ' + DAY_NAMES[day].toLowerCase()); break;
    }
    case 'pin': { const f = state.favorites[el.dataset.v.toLowerCase()]; act({ type: 'fav', name: el.dataset.v, pinned: !(f && f.pinned) }); break; }
    case 'unfav': act({ type: 'fav', name: el.dataset.v, remove: true }); break;
    case 'share': {
      const url = location.origin + '/k/' + KEY;
      if (navigator.share) navigator.share({ title: 'Meidän kauppalista', text: 'Yhteinen kauppalistamme:', url }).catch(() => {});
      else copy(url); break;
    }
    case 'copy': copy(location.origin + '/k/' + KEY); break;
    case 'editStore': storeSheet(el.dataset.id); break;
    case 'newStore': storeSheet(null); break;
    case 'delPurchase': if (confirm('Poistetaanko kirjaus?')) act({ type: 'deletePurchase', date: el.dataset.v }); break;
    case 'create': createHousehold(); break;
    case 'homeAdd': { const inp = $('#homeAdd'); const v = inp.value.trim(); inp.value = '';
      v.split(/[,;]+/).map(x => x.trim()).filter(Boolean).forEach(x => act({ type: 'pantryAdd', name: x, at: Date.now() }));
      const n = $('#homeAdd'); if (n) { n.value = ''; n.focus(); } break; }
    case 'homeQuick': act({ type: 'pantryAdd', name: el.dataset.v, at: Date.now() }); break;
    case 'homeDel': act({ type: 'pantryRemove', name: el.dataset.v }); break;
    case 'homeOut': act({ type: 'pantryRemove', name: el.dataset.v }); if (addItem(el.dataset.v)) toast(el.dataset.v + ' lisätty kauppalistalle'); break;
    case 'homeClear': if (confirm('Tyhjennetäänkö Kotona-lista?')) Object.values(state.pantry || {}).forEach(x => act({ type: 'pantryRemove', name: x.name })); break;
  }
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && ['add', 'homeAdd'].includes(e.target.id)) { e.preventDefault(); $(`[data-act="${e.target.id}"]`).click(); } });
document.addEventListener('change', e => {
  if (e.target.id === 'setName') { me = e.target.value.trim() || me; localStorage.setItem('kl_name', me); toast('Tallennettu'); }
  if (e.target.id === 'setBudget') { const v = num(e.target.value); if (v != null) { act({ type: 'budget', value: v }); toast('Budjetti tallennettu'); } }
});
function copy(t) { navigator.clipboard.writeText(t).then(() => toast('Linkki kopioitu'), () => prompt('Kopioi linkki:', t)); }

// ---------- Aloitus ----------
function renderWelcome() {
  $('#app').innerHTML = `<div class="welcome"><h1>🛒 Kauppalista</h1>
    <p class="muted">Yhteinen kauppalista ja viikon ruokasuunnitelma kahdelle. Luo kotitalous ja jaa linkki kumppanillesi.</p>
    <button class="btn wide" data-act="create" style="margin-top:20px">Luo uusi kotitalous</button>
    <p class="muted" style="margin-top:24px;font-size:14px">Sait linkin kumppaniltasi? Avaa se suoraan – se vie oikeaan listaan.</p></div>`;
}
function showMissing() {
  localStorage.removeItem('kl_key'); KEY = '';
  history.replaceState(null, '', '/');
  $('#app').innerHTML = `<div class="welcome"><h1>Listaa ei löydy</h1><p class="muted">Linkki on virheellinen tai lista on poistettu.</p>
    <button class="btn wide" data-act="create">Luo uusi kotitalous</button></div>`;
}
async function createHousehold() {
  try {
    const r = await fetch('/api/household', { method: 'POST' }); const d = await r.json();
    KEY = d.key; localStorage.setItem('kl_key', KEY); history.replaceState(null, '', '/k/' + KEY);
    pending = []; server = null; version = 0;
    await sync(); tab = 'settings'; render();
  } catch { toast('Ei yhteyttä palvelimeen'); }
}
function askName() {
  $('#app').innerHTML = `<div class="welcome"><h1>Hei! 👋</h1><p class="muted">Kerro nimesi, niin kumppanisi näkee mitä sinä lisäsit.</p>
    <input class="field" id="nm" placeholder="Nimesi" style="margin-top:16px" autofocus>
    <button class="btn wide" id="nmok" style="margin-top:12px">Jatka</button></div>`;
  const go = () => { const v = $('#nm').value.trim(); if (!v) return; me = v; localStorage.setItem('kl_name', me); render(); };
  $('#nmok').onclick = go; $('#nm').onkeydown = e => { if (e.key === 'Enter') go(); };
}

rebuild();
render();
sync();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
