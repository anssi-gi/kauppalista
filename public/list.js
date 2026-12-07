// Kauppalista: reitti kaupan läpi osasto kerrallaan, kassa lopussa.
'use strict';

// Yleisiä tuotteita kirjoitusehdotuksiin (omien ostosten lisäksi)
const COMMON = ('Maito,Kevytmaito,Rasvaton maito,Kaurajuoma,Kahvimaito,Ruokakerma,Kuohukerma,Jogurtti,Maustamaton jogurtti,Rahka,Viili,Piimä,Voi,Margariini,Juusto,Juustoraaste,Raejuusto,Tuorejuusto,Feta,Mozzarella,Halloumi,Kananmunat,' +
  'Ruisleipä,Paahtoleipä,Sämpylät,Näkkileipä,Karjalanpiirakat,Tortillat,Jauheliha,Broilerin fileesuikaleet,Kanan rintafilee,Lohifilee,Kirjolohi,Tonnikala,Kinkkuleike,Pekoni,Makkara,Nakit,' +
  'Banaani,Omena,Appelsiini,Mandariini,Sitruuna,Tomaatti,Kirsikkatomaatti,Kurkku,Paprika,Salaatti,Peruna,Sipuli,Punasipuli,Valkosipuli,Porkkana,Parsakaali,Kukkakaali,Kesäkurpitsa,Herkkusieni,Pinaatti,Avokado,Inkivääri,Bataatti,Tilli,Basilika,Persilja,Mustikka,Mansikka,' +
  'Pasta,Spagetti,Makaroni,Riisi,Nuudelit,Vehnäjauho,Sokeri,Suola,Mustapippuri,Rypsiöljy,Oliiviöljy,Kahvi,Tee,Kaurahiutaleet,Mysli,Murot,Tomaattimurska,Kookosmaito,Kikherneet,Pavut,Linssit,Soijakastike,Ketsuppi,Sinappi,Majoneesi,Kasvisliemikuutio,Hunaja,Hillo,Pähkinät,' +
  'Pakastemarjat,Pakastevihannekset,Jäätelö,Pakastepizza,Ranskalaiset,Appelsiinimehu,Kivennäisvesi,Limsa,Olut,Suklaa,Karkit,Keksit,Sipsit,Popcorn,' +
  'WC-paperi,Talouspaperi,Astianpesuaine,Konetiskitabletit,Pyykinpesuaine,Shampoo,Saippua,Hammastahna,Roskapussit,Leivinpaperi,Folio,Kissanruoka,Koiranruoka').split(',');

const TRAIL_QTY = /^(.*\D)\s+(\d+(?:[.,]\d+)?\s*(?:kpl|kg|g|l|dl|cl|ml|rkl|tl|pkt|prk|pss|ps|tlk|rs|plo|ruukku|nippu|pala)?)$/i;
// "maito 2 l", "2 l maitoa", "maito, 2 l" tai monta kerralla: "maito, leipä, kahvi"
function parseItemInput(text) {
  const one = t => {
    t = t.trim();
    if (!t) return null;
    if (/^[\d½¼¾⅓⅔]/.test(t)) return parseIngredientLine(t);
    const m = t.match(TRAIL_QTY);
    return m ? { name: m[1].trim(), qty: m[2].trim() } : { name: t, qty: '' };
  };
  const parts = String(text || '').split(/\s*,\s+|\s*,(?=\D)/).map(s => s.trim()).filter(Boolean);
  if (parts.length === 2 && /^(\d|[½¼¾]|pala|pussi|nippu|ripaus|ruukku)/i.test(parts[1]) && !/^\d/.test(parts[0])) return [{ name: parts[0], qty: parts[1] }];
  return parts.map(one).filter(Boolean);
}

const chipAdd = n => `<button class="chip" data-act="quickAdd" data-v="${esc(n)}">${icon('plus')}<span>${esc(n)}</span></button>`;
function addChips(q) {
  q = (q || '').trim().toLowerCase();
  const onList = n => state.items.some(i => !i.done && sameProduct(i.name, n));
  if (!q) {
    const favs = Object.values(state.favorites).filter(f => (f.pinned || f.count >= 2) && !onList(f.name))
      .sort((a, b) => (b.pinned - a.pinned) || (b.count - a.count)).slice(0, 14);
    return `<button class="chip strong" data-act="openFavs">${icon('star')}<span>Vakiot</span></button>` + favs.map(f => chipAdd(f.name)).join('');
  }
  const seen = new Set(), out = [];
  const cand = Object.values(state.favorites).map(f => [f.name, 1000 + f.count + (f.pinned ? 500 : 0)]).concat(COMMON.map(n => [n, 0]));
  for (const [n, score] of cand) {
    const l = n.toLowerCase();
    // Oma "Kahvia" ja yleinen "Kahvi" ovat sama tuote: näytetään vain ensimmäinen (oma)
    if (seen.has(l) || !l.includes(q) || onList(n) || out.some(o => sameProduct(o[0], n))) continue;
    seen.add(l); out.push([n, score + (l.startsWith(q) ? 5000 : 0)]);
  }
  out.sort((a, b) => b[1] - a[1]);
  return out.slice(0, 8).map(([n]) => chipAdd(n)).join('');
}

function stopRow(it) {
  const bits = [];
  if (it.note) bits.push(`<span>${esc(it.note)}</span>`);
  if (it.meal) bits.push(`<span>${icon('utensils', 'sm')}${esc(it.meal)}</span>`);
  if (it.by && it.by !== me) bits.push(`<span>${icon('user', 'sm')}${esc(it.by)}</span>`);
  if (!it.done && atHome(state, it.name)) bits.push(`<span class="home-hint">${icon('house', 'sm')}löytyy kotoa?</span>`);
  // Kaupassa koko rivi on rasti: isompi osuma-alue yhdellä kädellä. Muokkaus onnistuu kauppatilan ulkopuolella.
  const rowAct = ui.shop ? 'toggle' : 'editItem';
  return `<li class="stop ${it.done ? 'done' : ''} ${ui.pop === it.id ? 'pop' : ''}">
    <button class="node" data-act="toggle" data-id="${esc(it.id)}" aria-pressed="${it.done}" aria-label="${it.done ? 'Palauta listalle' : 'Merkitse ostetuksi'}: ${esc(it.name)}"><span class="ring">${icon('check')}</span></button>
    <div class="stop-main" data-act="${rowAct}" data-id="${esc(it.id)}"><span class="stop-name">${esc(it.name)}</span>${bits.length ? `<span class="stop-sub">${bits.join('')}</span>` : ''}</div>
    ${it.qty ? `<span class="stop-qty" data-act="${rowAct}" data-id="${esc(it.id)}">${esc(it.qty)}</span>` : ''}</li>`;
}

function kassa(doneN) {
  const prices = state.items.map(itemPrice);
  const sum = prices.reduce((a, p) => a + (p || 0), 0);
  const missing = prices.filter(p => p == null).length;
  const spent = weekSpent(), b = state.budget || 0;
  const w1 = b ? Math.min(100, spent / b * 100) : 0, w2 = b ? Math.min(100 - w1, sum / b * 100) : 0;
  return `<section class="dept end kassa">
    <h3 class="stop-h"><span class="node-tile">${icon('receipt')}</span><span class="name">Kassa</span>${sum ? `<span class="tag"><small>noin</small>${eur0(sum)}</span>` : ''}</h3>
    <div class="kassa-body">
      ${missing ? `<p>${missing === 1 ? 'Yhdeltä tuotteelta' : missing + ' tuotteelta'} puuttuu hinta-arvio.${aiOn ? ` <button class="link" data-act="estimate">Arvioi Claudella</button>` : ''}</p>` : ''}
      ${b ? `<div class="bar ${spent + sum > b ? 'over' : ''}"><i style="width:${w1}%"></i><i style="width:${w2}%"></i></div>
        <p>Viikon budjetista ${eur0(b)} on käytetty ${eur0(spent)}${sum ? `. Tämä lista vie arviolta ${eur0(sum)}` : ''}.</p>` : ''}
      ${doneN ? `<button class="btn wide" data-act="finishTrip" style="margin-top:14px">${icon('check')}Kauppareissu valmis</button>` : ''}
    </div></section>`;
}

VIEWS.list = () => {
  const order = storeOrder(), now = Date.now();
  const idx = c => { const i = order.indexOf(c); return i < 0 ? 999 : i; };
  const held = it => (ui.hold[it.id] || 0) > now;
  const groups = new Map();
  for (const it of state.items) { const c = it.cat || 'Muut'; if (!groups.has(c)) groups.set(c, []); groups.get(c).push(it); }
  const cats = [...groups.keys()].sort((a, b) => idx(a) - idx(b) || a.localeCompare(b, 'fi'));
  const total = state.items.length, doneN = state.items.filter(i => i.done).length;
  const st = currentStore();

  const sections = cats.map(c => {
    const list = groups.get(c);
    const rank = it => (it.done && !held(it)) ? 1 : 0;
    list.sort((a, b) => rank(a) - rank(b) || (rank(a) ? (a.doneAt || 0) - (b.doneAt || 0) : (a.addedAt || 0) - (b.addedAt || 0)));
    const cleared = list.every(i => i.done && !held(i));
    const open = !cleared || ui.expanded[c];
    const left = list.filter(i => !i.done).length;
    return `<section class="dept ${cleared ? 'cleared' : ''}" style="--c:${dept(c)[0]}">
      <h3 class="stop-h" ${cleared ? `data-act="toggleDept" data-v="${esc(c)}" role="button" aria-expanded="${!!open}"` : ''}>
        <span class="node-tile">${icon(cleared ? 'check' : dept(c)[1])}</span><span class="name">${esc(c)}</span>
        <span class="count">${cleared ? 'kerätty' : left}</span>${cleared ? icon(open ? 'chevron-up' : 'chevron-down') : ''}</h3>
      ${open ? `<ul class="stops">${list.map(stopRow).join('')}</ul>` : ''}</section>`;
  }).join('');
  ui.pop = '';

  return `<header class="top">
      <div class="top-row"><h1>Kauppalista</h1>${syncDot()}<button class="icon-btn" data-act="listMenu" aria-label="Lisää toimintoja">${icon('ellipsis')}</button></div>
      <div class="top-sub">
        <button class="chip" data-act="pickStore" aria-label="Vaihda kauppa: ${esc(st.name)}">${icon('store')}<span>${esc(st.name)}</span>${icon('chevron-down')}</button>
        <button class="chip ${ui.shop ? 'on' : ''}" data-act="shopMode" aria-pressed="${ui.shop}">${icon('shopping-cart')}<span>${ui.shop ? 'Kaupassa' : 'Lähde kauppaan'}</span></button>
      </div>
      ${total && (ui.shop || doneN) ? `<p class="lead num">${doneN}/${total} kerätty</p>` : ''}
    </header>
    ${total && (ui.shop || doneN) ? `<div class="progress"><i style="width:${total ? doneN / total * 100 : 0}%"></i></div>` : ''}
    ${ui.shop ? '' : `<div class="addbar"><div class="wrap">${icon('plus', 'lead-ic')}
        <input id="add" data-in="add" data-enter="add" value="${esc(ui.addDraft)}" placeholder="Lisää tuote, esim. maito 2 l" autocomplete="off" autocapitalize="sentences" enterkeyhint="done" aria-label="Lisää tuote">
        <button class="go" data-act="add" aria-label="Lisää listalle">${icon('arrow-up')}</button></div></div>
      <div class="chips" id="addChips">${addChips(ui.addDraft)}</div>`}
    ${total ? `<div class="route">${sections}${kassa(doneN)}</div>` : `<div class="empty"><h2>Lista on tyhjä</h2>
      <p>Kirjoita tuote yllä olevaan kenttään, poimi vakio-ostoksia tai tuo ainekset viikon ruoista.</p>
      <button class="btn ghost" data-act="openFavs">${icon('star')}Vakio-ostokset</button> <button class="btn ghost" data-act="tab" data-v="week">${icon('calendar-days')}Viikon ruoat</button></div>`}`;
};

// ---------- Toiminnot ----------
on('in:add', el => { ui.addDraft = el.value; const c = $('#addChips'); if (c) c.innerHTML = addChips(ui.addDraft); });
on('add', () => {
  const inp = $('#add'); if (!inp) return;
  const items = parseItemInput(inp.value);
  inp.value = ''; ui.addDraft = '';
  let added = 0;
  for (const it of items) if (addItem(it.name, it.qty)) added++;
  if (!items.length || !added) render();
  const n = $('#add'); if (n) n.focus();
  if (added > 1) toast(added + ' tuotetta lisätty');
});
on('quickAdd', el => {
  const typing = !!ui.addDraft;
  ui.addDraft = ''; const inp = $('#add'); if (inp) inp.value = '';
  if (!addItem(el.dataset.v)) render();
  if (typing) { const n = $('#add'); if (n) n.focus(); }
});
on('toggle', el => {
  const it = state.items.find(i => i.id === el.dataset.id); if (!it) return;
  const done = !it.done;
  // Rastitetut rivit pysyvät paikallaan, kunnes rastittamisessa tulee tauko – muuten seuraava rivi hyppäisi sormen alta
  const until = Date.now() + 2600;
  for (const k of Object.keys(ui.hold)) { if (ui.hold[k] > Date.now()) ui.hold[k] = until; else delete ui.hold[k]; }
  if (done) ui.hold[it.id] = until; else delete ui.hold[it.id];
  clearTimeout(ui.holdT); ui.holdT = setTimeout(render, 2700);
  ui.pop = done ? it.id : '';
  act({ type: 'update', id: it.id, patch: { done }, by: me });
});
on('toggleDept', el => { ui.expanded[el.dataset.v] = !ui.expanded[el.dataset.v]; render(); });
on('editItem', el => itemSheet(el.dataset.id));
on('openFavs', () => favSheet());
on('pickStore', () => storeSheet());
on('finishTrip', () => finishSheet());
on('listMenu', () => listMenu());
on('shopMode', () => {
  ui.shop = !ui.shop;
  try { sessionStorage.setItem('kl_shop', ui.shop ? '1' : '0'); } catch (e) { /* ei haittaa */ }
  setAwake(ui.shop); render(); window.scrollTo(0, 0);
  if (ui.shop) toast('Kauppatila päällä: näyttö pysyy hereillä');
});
on('estimate', async el => {
  const names = [...new Set(state.items.filter(i => itemPrice(i) == null).map(i => i.name))];
  if (!names.length) return;
  el.disabled = true; toast('Arvioidaan hintoja…');
  try {
    const d = await api('/api/prices', { names });
    const lower = Object.fromEntries(Object.entries(d.prices || {}).map(([k, v]) => [k.toLowerCase(), v]));
    const ops = state.items.filter(i => itemPrice(i) == null && lower[i.name.toLowerCase()] != null)
      .map(i => ({ type: 'update', id: i.id, patch: { price: lower[i.name.toLowerCase()] } }));
    if (ops.length) act(...ops);
    toast(ops.length ? 'Hinnat arvioitu. Voit korjata niitä napauttamalla tuotetta.' : 'Arvioita ei saatu.');
  } catch (e) { toast(e.message); }
});

function stepQty(q, d) {
  q = String(q || '').trim();
  const r = leadNum(q);
  if (!r) return d > 0 && !q ? '2' : q;
  const unit = r[1].trim().toLowerCase();
  const step = unit === 'g' ? (r[0] >= 1000 ? 500 : 100) : unit === 'ml' ? 100 : (unit === 'kg' || unit === 'l') ? 0.5 : 1;
  return fmtNum(Math.max(step, r[0] + d * step)) + r[1];
}

function itemSheet(id) {
  const it = state.items.find(i => i.id === id); if (!it) return;
  let cat = it.cat;
  const cats = [...new Set([...storeOrder(), it.cat])];
  const f = state.favorites[it.name.toLowerCase()];
  const guess = (f && f.price != null) ? f.price : priceGuess(it.name, it.qty);
  sheet({
    render: () => `<h2>${esc(it.name)}</h2>
      <label class="lbl" for="e_name">Tuote</label><input class="field" id="e_name" value="${esc(it.name)}" maxlength="80" autocomplete="off">
      <label class="lbl" for="e_qty">Määrä</label>
      <div class="qty-row"><button class="icon-btn" data-act="qtyStep" data-d="-1" aria-label="Vähemmän">${icon('minus')}</button>
        <input class="field" id="e_qty" value="${esc(it.qty)}" placeholder="esim. 2 kpl tai 500 g" maxlength="40" autocomplete="off">
        <button class="icon-btn" data-act="qtyStep" data-d="1" aria-label="Enemmän">${icon('plus')}</button></div>
      <label class="lbl" for="e_note">Lisätieto</label><input class="field" id="e_note" value="${esc(it.note || '')}" placeholder="esim. laktoositon tai tietty merkki" maxlength="120" autocomplete="off">
      <span class="lbl">Osasto</span>
      <div class="catgrid">${cats.map(c => `<button class="${c === cat ? 'on' : ''}" style="--c:${dept(c)[0]}" data-act="setCat" data-v="${esc(c)}" aria-pressed="${c === cat}"><i></i>${esc(c)}</button>`).join('')}</div>
      <label class="lbl" for="e_price">Hinta-arvio (€)</label><input class="field" id="e_price" inputmode="decimal" value="${it.price != null ? String(it.price).replace('.', ',') : ''}" placeholder="${guess != null ? 'noin ' + String(guess.toFixed(2)).replace('.', ',') : 'ei arviota'}" autocomplete="off">
      <div class="btn-row"><button class="btn ghost" data-act="itemHome">${icon('house')}Löytyy kotoa</button><button class="btn" data-act="saveItem">Tallenna</button></div>
      <button class="btn danger wide" data-act="delItem" style="margin-top:6px">${icon('trash-2')}Poista listalta</button>`,
    actions: {
      setCat: (el, e, ov) => { cat = el.dataset.v; ov.body.querySelectorAll('.catgrid button').forEach(b => { b.classList.toggle('on', b === el); b.setAttribute('aria-pressed', b === el); }); },
      qtyStep: el => { const q = $('#e_qty'); q.value = stepQty(q.value, +el.dataset.d); },
      saveItem: (el, e, ov) => {
        const name = $('#e_name').value.trim() || it.name;
        act({ type: 'update', id, patch: { name, qty: $('#e_qty').value, note: $('#e_note').value, cat, price: num($('#e_price').value) } });
        closeOverlay(ov);
      },
      delItem: (el, e, ov) => { closeOverlay(ov); actUndo([{ type: 'delete', id }], [{ type: 'restoreItems', items: [it] }], it.name + ' poistettu'); },
      itemHome: (el, e, ov) => {
        closeOverlay(ov);
        actUndo([{ type: 'pantryAdd', name: it.name }, { type: 'delete', id }], [{ type: 'pantryRemove', name: it.name }, { type: 'restoreItems', items: [it] }], it.name + ' merkitty kotona olevaksi');
      }
    }
  });
}

function favSheet(swap) {
  (swap ? o => swapOverlay('sheet', o) : sheet)({
    live: true, tall: true, data: { q: '' },
    render: ov => {
      const q = ov.data.q.trim().toLowerCase();
      const favs = Object.values(state.favorites).filter(f => (f.count > 0 || f.pinned) && (!q || f.name.toLowerCase().includes(q)))
        .sort((a, b) => (b.pinned - a.pinned) || (b.count - a.count) || a.name.localeCompare(b.name, 'fi'));
      return `<h2>Vakio-ostokset</h2><p>Napauta tuotetta lisätäksesi sen listalle. Tähdellä merkityt näkyvät aina pikavalinnoissa.</p>
        <input class="field" id="favq" data-in="favq" value="${esc(ov.data.q)}" placeholder="Hae" autocomplete="off" style="margin-top:12px" aria-label="Hae vakio-ostoksista">
        ${favs.length ? `<ul class="rows">${favs.map(f => {
          const onL = state.items.some(i => !i.done && sameProduct(i.name, f.name));
          return `<li><button class="icon-btn" data-act="favAdd" data-v="${esc(f.name)}" aria-label="Lisää listalle: ${esc(f.name)}" ${onL ? 'disabled' : ''}>${icon(onL ? 'check' : 'plus')}</button>
            <span class="name" data-act="favAdd" data-v="${esc(f.name)}">${esc(f.name)}<small>${onL ? 'Listalla' : f.count ? 'Ostettu ' + (f.count === 1 ? 'kerran' : f.count + ' kertaa') : 'Vakio-ostos'}</small></span>
            <button class="icon-btn ${f.pinned ? 'on' : ''}" data-act="favPin" data-v="${esc(f.name)}" aria-pressed="${!!f.pinned}" aria-label="Näytä pikavalinnoissa: ${esc(f.name)}">${icon('star')}</button>
            <button class="icon-btn" data-act="favDel" data-v="${esc(f.name)}" aria-label="Poista vakioista: ${esc(f.name)}">${icon('x')}</button></li>`;
        }).join('')}</ul>` : `<div class="empty"><p>${q ? 'Ei osumia.' : 'Tänne kertyvät tuotteet, joita ostatte usein.'}</p></div>`}`;
    },
    actions: {
      'in:favq': (el, e, ov) => { ov.data.q = el.value; ov.update(); },
      favAdd: el => { if (!el.disabled && addItem(el.dataset.v, '', { quiet: true })) toast(el.dataset.v + ' lisätty listalle'); },
      favPin: el => { const f = state.favorites[el.dataset.v.toLowerCase()]; act({ type: 'fav', name: el.dataset.v, pinned: !(f && f.pinned) }); },
      favDel: el => act({ type: 'fav', name: el.dataset.v, remove: true })
    }
  });
}

function storeSheet() {
  sheet({
    live: true,
    render: () => `<h2>Missä kaupassa?</h2><p>Lista järjestyy valitun kaupan osastojen mukaan.</p>
      <div class="menu">${state.stores.map(st => `<button data-act="chooseStore" data-id="${esc(st.id)}" aria-pressed="${st.id === state.storeId}">${icon(st.id === state.storeId ? 'circle-check' : 'store')}<span class="grow">${esc(st.name)}</span></button>`).join('')}</div>
      <div class="btn-row"><button class="btn ghost" data-act="editStore">Muokkaa järjestystä</button><button class="btn ghost" data-act="newStore">${icon('plus')}Uusi kauppa</button></div>`,
    actions: {
      chooseStore: (el, e, ov) => { act({ type: 'store', id: el.dataset.id }); closeOverlay(ov); },
      editStore: () => storeEditor(state.storeId, true),
      newStore: () => storeEditor(null, true)
    }
  });
}

function finishSheet() {
  const done = state.items.filter(i => i.done);
  if (!done.length) return;
  const est = done.reduce((a, it) => a + (itemPrice(it) || 0), 0);
  const finish = (sum, ov) => {
    const date = new Date().toISOString();
    const ops = [{ type: 'clearDone', ids: done.map(i => i.id) }], inv = [{ type: 'restoreItems', items: done }];
    if (sum != null) { ops.unshift({ type: 'purchase', amount: sum, by: me, date, store: currentStore().name, n: done.length }); inv.push({ type: 'deletePurchase', date }); }
    closeOverlay(ov);
    if (ui.shop && !state.items.some(i => !i.done)) { ui.shop = false; try { sessionStorage.setItem('kl_shop', '0'); } catch (e) { /* ei haittaa */ } setAwake(false); }
    actUndo(ops, inv, sum != null ? 'Kirjattu ' + eur(sum) : 'Ostetut poistettu listalta');
  };
  sheet({
    render: () => `<h2>Kauppareissu valmis</h2>
      <p>${done.length === 1 ? 'Yksi ostettu tuote' : done.length + ' ostettua tuotetta'} poistuu listalta. Kirjaa kuitin loppusumma, niin viikon budjetti pysyy ajan tasalla.</p>
      <label class="lbl" for="t_sum">Kuitin summa (€)</label>
      <input class="field" id="t_sum" inputmode="decimal" value="${est ? est.toFixed(2).replace('.', ',') : ''}" autocomplete="off" data-enter="tripSave">
      <div class="btn-row"><button class="btn ghost" data-act="tripSkip">Ohita summa</button><button class="btn" data-act="tripSave">Kirjaa</button></div>`,
    actions: {
      tripSave: (el, e, ov) => { const v = num($('#t_sum').value); if (v == null) return $('#t_sum').focus(); finish(v, ov); },
      tripSkip: (el, e, ov) => finish(null, ov)
    }
  });
}

function listText() {
  const order = storeOrder();
  const idx = c => { const i = order.indexOf(c); return i < 0 ? 999 : i; };
  const open = state.items.filter(i => !i.done);
  const cats = [...new Set(open.map(i => i.cat))].sort((a, b) => idx(a) - idx(b));
  return 'Kauppalista\n' + cats.map(c => '\n' + c + '\n' + open.filter(i => i.cat === c).map(i => '• ' + i.name + (i.qty ? ' ' + i.qty : '') + (i.note ? ' (' + i.note + ')' : '')).join('\n')).join('\n');
}
function listMenu() {
  const doneItems = state.items.filter(i => i.done);
  sheet({
    render: () => `<h2>Kauppalista</h2><div class="menu">
      <button data-act="openFavsM">${icon('star')}Vakio-ostokset</button>
      ${state.items.some(i => !i.done) ? `<button data-act="shareList">${icon('share')}Jaa lista tekstinä</button>` : ''}
      ${doneItems.length ? `<button data-act="clearDone">${icon('check')}Poista ostetut listalta</button>` : ''}
      ${state.items.length ? `<button class="danger" data-act="clearAll">${icon('trash-2')}Tyhjennä koko lista</button>` : ''}</div>`,
    actions: {
      openFavsM: () => favSheet(true),
      shareList: (el, e, ov) => { closeOverlay(ov); shareText('Kauppalista', listText()); },
      clearDone: (el, e, ov) => { closeOverlay(ov); actUndo([{ type: 'clearDone', ids: doneItems.map(i => i.id) }], [{ type: 'restoreItems', items: doneItems }], 'Ostetut poistettu listalta'); },
      clearAll: (el, e, ov) => { const all = state.items.slice(); closeOverlay(ov); actUndo([{ type: 'clearAll' }], [{ type: 'restoreItems', items: all }], 'Lista tyhjennetty'); }
    }
  });
}
