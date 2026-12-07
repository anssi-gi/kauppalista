// Viikon ruoat: päivät pysäkkeinä, ainesten poiminta kauppalistalle.
'use strict';

const weekDates = monday => Array.from({ length: 7 }, (_, i) => addDays(monday, i));
const viewedWeek = () => ui.week || (ui.week = mondayOf(today()));
const mealsWanted = d => { const s = state.settings || {}; const n = weekdayIdx(d) >= 5 ? s.weekendMeals : s.weekdayMeals; return n == null ? 1 : n; };

function mealRow(d, m) {
  const rec = recipeOf(m), bits = [];
  if (rec && rec.ingredients.length) {
    if (m.listedAt) bits.push(`<span class="ok">${icon('circle-check', 'sm')}ainekset listalla</span>`);
    else { const h = rec.ingredients.filter(g => atHome(state, g.name)).length; if (h) bits.push(`<span>${icon('house', 'sm')}${h}/${rec.ingredients.length} kotona</span>`); }
  }
  if (rec && rec.time) bits.push(`<span>${icon('clock', 'sm')}${rec.time} min</span>`);
  if (rec && m.servings && m.servings !== rec.servings) bits.push(`<span>${icon('users', 'sm')}${m.servings} annosta</span>`);
  return `<li><button class="meal" data-act="openMeal" data-date="${d}" data-id="${esc(m.id)}">${thumb(rec)}
    <span class="meal-main">${m.slot ? `<span class="meal-slot">${esc(m.slot)}</span>` : ''}<span class="meal-name">${esc(m.name)}</span>${bits.length ? `<span class="meal-sub">${bits.join('')}</span>` : ''}</span>
    ${icon('chevron-right')}</button></li>`;
}

// Ruoat, joiden ainekset voi vielä viedä listalle (tästä päivästä eteenpäin)
function pendingMeals(dates, includeListed) {
  const t = today(), out = [];
  for (const d of dates) {
    if (d < t) continue;
    for (const m of (state.plan[d] || [])) {
      const rec = recipeOf(m);
      if (!rec || !rec.ingredients.length || (m.listedAt && !includeListed)) continue;
      const f = (m.servings || rec.servings || 2) / (rec.servings || 2);
      out.push({ date: d, id: m.id, name: rec.name, ingredients: rec.ingredients.map(g => ({ name: g.name, qty: scaleQty(g.qty, f) })) });
    }
  }
  return out;
}

VIEWS.week = () => {
  const mon = viewedWeek(), t = today(), dates = weekDates(mon);
  const days = dates.map(d => {
    const meals = state.plan[d] || [];
    return `<section class="dept day ${d === t ? 'today' : d < t ? 'past' : ''}">
      <h3 class="stop-h"><span class="node-date"><i>${dayShort(d)}</i><b>${+d.slice(8)}</b></span>
        <span class="name">${DAY_NAMES[weekdayIdx(d)]}${d === t ? '<small>tänään</small>' : ''}</span>
        <button class="icon-btn" data-act="addMeal" data-date="${d}" aria-label="Lisää ruoka: ${dayLabel(d)}">${icon('plus')}</button></h3>
      ${meals.length ? `<ul class="meals">${meals.map(m => mealRow(d, m)).join('')}</ul>`
        : `<button class="add-meal" data-act="addMeal" data-date="${d}">Ei vielä ruokaa</button>`}
    </section>`;
  }).join('');
  const pend = pendingMeals(dates, false);
  const isPast = dates[6] < t;
  return `<header class="top">
      <div class="top-row"><h1>Viikon ruoat</h1>${syncDot()}<button class="icon-btn" data-act="weekMenu" aria-label="Lisää toimintoja">${icon('ellipsis')}</button></div>
      <div class="weeknav">
        <button class="icon-btn" data-act="weekStep" data-d="-7" aria-label="Edellinen viikko">${icon('chevron-left')}</button>
        <button class="weeklabel" data-act="weekNow" aria-label="Viikko ${weekNumber(mon)}, palaa tähän viikkoon"><b>Viikko ${weekNumber(mon)}</b><span>${fmtDay(mon)}–${fmtDay(dates[6])}</span></button>
        <button class="icon-btn" data-act="weekStep" data-d="7" aria-label="Seuraava viikko">${icon('chevron-right')}</button>
      </div>
    </header>
    <div class="route week">${days}</div>
    ${isPast ? '' : `<div class="cta-bar">
      <button class="btn ${pend.length ? '' : 'ghost'}" data-act="reviewWeek">${icon('list-plus')}Ainekset listalle${pend.length ? `<span class="badge">${pend.length}</span>` : ''}</button>
      <button class="btn ghost sq" data-act="autofill" aria-label="Täytä tyhjät päivät reseptikirjasta">${icon('shuffle')}</button>
      ${aiOn ? `<button class="btn ghost sq" data-act="suggest" aria-label="Pyydä Claudelta ruokaehdotuksia">${icon('sparkles')}</button>` : ''}
    </div>`}`;
};

on('weekStep', el => { ui.week = addDays(viewedWeek(), +el.dataset.d); render(); window.scrollTo(0, 0); });
on('weekNow', () => { ui.week = mondayOf(today()); render(); });
on('addMeal', el => addMealSheet(el.dataset.date));
on('openMeal', el => mealSheet(el.dataset.date, el.dataset.id));
on('reviewWeek', () => reviewWeek(false));
on('autofill', () => autofillSheet());
on('suggest', () => suggestSheet());
on('weekMenu', () => {
  const dates = weekDates(viewedWeek());
  const planned = dates.flatMap(d => (state.plan[d] || []).map(m => ({ date: d, meal: m })));
  sheet({
    render: () => `<h2>Viikko ${weekNumber(dates[0])}</h2><div class="menu">
      ${planned.length ? `<button data-act="shareWeek">${icon('share')}Jaa viikon ruokalista</button>` : ''}
      <button data-act="rhythm">${icon('utensils')}<span>Ruokarytmi<small>Montako ruokaa arkena ja viikonloppuna</small></span></button>
      ${planned.length ? `<button class="danger" data-act="clearWeek">${icon('trash-2')}Tyhjennä tämä viikko</button>` : ''}</div>`,
    actions: {
      shareWeek: (el, e, ov) => { closeOverlay(ov); shareText('Viikon ruoat', weekText(dates)); },
      rhythm: (el, e, ov) => { closeOverlay(ov); setTab('settings'); setTimeout(() => { const n = $('#rhythm'); if (n) n.scrollIntoView({ block: 'start' }); }, 60); },
      clearWeek: (el, e, ov) => {
        closeOverlay(ov);
        actUndo([{ type: 'planClear', dates }], planned.map(p => ({ type: 'planAdd', date: p.date, meal: p.meal })), 'Viikko tyhjennetty');
      }
    }
  });
});
function weekText(dates) {
  return 'Viikon ' + weekNumber(dates[0]) + ' ruoat\n' + dates.map(d => {
    const ms = state.plan[d] || [];
    return ms.length ? cap(dayShort(d)) + ' ' + fmtDay(d) + '  ' + ms.map(m => (m.slot ? m.slot + ': ' : '') + m.name).join(' / ') : null;
  }).filter(Boolean).join('\n');
}

// ---------- Ainesten tarkistus ennen listalle vientiä ----------
function reviewWeek(includeListed) {
  const dates = weekDates(viewedWeek());
  const entries = pendingMeals(dates, includeListed);
  if (!entries.length) {
    const any = pendingMeals(dates, true).length;
    return sheet({
      render: () => `<h2>${any ? 'Ainekset on jo viety listalle' : 'Ei aineksia vietäväksi'}</h2>
        <p>${any ? 'Tämän viikon ruokien ainekset on jo lisätty kauppalistalle.' : 'Lisää viikolle ruokia, joilla on resepti, niin niiden ainekset voi poimia kauppalistalle.'}</p>
        <div class="btn-row">${any ? `<button class="btn ghost" data-act="again">Käy läpi uudelleen</button>` : ''}<button class="btn" data-act="close">Selvä</button></div>`,
      actions: { again: () => openReview(pendingMeals(dates, true), { title: 'Ainekset listalle', swap: true }) }
    });
  }
  openReview(entries, { title: 'Ainekset listalle' });
}
function openReview(entries, opt = {}) {
  const rows = [];
  for (const e of entries) for (const g of e.ingredients) {
    let row = rows.find(r => sameProduct(r.name, g.name));
    if (!row) rows.push(row = { name: cap(g.name), qtys: [], meals: [] });
    row.qtys.push(g.qty);
    if (!row.meals.includes(e.name)) row.meals.push(e.name);
  }
  for (const r of rows) {
    r.qty = sumQtys(r.qtys);
    r.home = !!atHome(state, r.name);
    r.onList = state.items.some(i => !i.done && sameProduct(i.name, r.name));
    r.on = !r.home && !r.onList;
  }
  const single = entries.length === 1;
  (opt.swap ? o => swapOverlay('sheet', o) : sheet)({
    tall: rows.length > 6,
    render: () => {
      const n = rows.filter(r => r.on).length;
      const row = r => `<button class="check-row ${r.on ? 'on' : ''}" data-act="rv" data-i="${rows.indexOf(r)}" aria-pressed="${r.on}" ${r.onList ? 'disabled' : ''}>
        <span class="box">${icon('check')}</span><span class="txt"><b>${esc(r.name)}</b>${single ? '' : `<small>${esc(r.meals.join(', '))}</small>`}</span><span class="q">${esc(r.qty)}</span></button>`;
      const buy = rows.filter(r => !r.home && !r.onList), home = rows.filter(r => r.home && !r.onList), listed = rows.filter(r => r.onList);
      return `<h2>${esc(opt.title || 'Ainekset listalle')}</h2>
        <p>${single ? esc(entries[0].name) + '. ' : entries.length + ' ruokaa. '}Kotoa löytyvät on jätetty valitsematta.</p>
        ${buy.length ? `<div class="group-h">${icon('shopping-cart')}Ostettavat</div>${buy.map(row).join('')}` : ''}
        ${home.length ? `<div class="group-h">${icon('house')}Löytyy kotoa</div>${home.map(row).join('')}` : ''}
        ${listed.length ? `<div class="group-h">${icon('list-checks')}Jo listalla</div>${listed.map(row).join('')}` : ''}
        <div class="sticky-foot"><button class="btn wide" data-act="rvAdd">${n ? 'Lisää ' + n + (n === 1 ? ' tuote' : ' tuotetta') + ' listalle' : 'Kaikki löytyy jo'}</button></div>`;
    },
    actions: {
      rv: (el, e, ov) => { const r = rows[+el.dataset.i]; if (r && !r.onList) { r.on = !r.on; ov.update(); } },
      rvAdd: (el, e, ov) => {
        const picked = rows.filter(r => r.on && !r.onList);
        const ops = picked.map(r => {
          const f = state.favorites[r.name.toLowerCase()];
          return { type: 'add', noCount: true, item: { id: uid(), name: f ? f.name : r.name, qty: r.qty, cat: guessCat(r.name, state.favorites), by: me, meal: r.meals.length > 1 ? r.meals.length + ' ruokaa' : r.meals[0], addedAt: Date.now() } };
        });
        const marks = entries.filter(x => x.date && x.id).map(x => ({ date: x.date, id: x.id }));
        if (marks.length) ops.push({ type: 'planListed', entries: marks });
        closeOverlay(ov);
        if (ops.length) act(...ops);
        if (picked.length) toast(picked.length + (picked.length === 1 ? ' tuote' : ' tuotetta') + ' lisätty listalle', ui.tab === 'list' ? {} : { action: 'Näytä lista', fn: () => { while (overlays.length) closeTop(); setTab('list'); } });
      }
    }
  });
}

// ---------- Yksittäinen ruoka viikolla ----------
function mealSheet(date, id) {
  let cur = date;
  const find = () => (state.plan[cur] || []).find(x => x.id === id);
  sheet({
    live: true,
    render: () => {
      const m = find();
      if (!m) return `<h2>Ruoka on poistettu viikolta</h2><div class="btn-row"><button class="btn" data-act="close">Sulje</button></div>`;
      const rec = recipeOf(m), serv = m.servings || (rec && rec.servings) || 2;
      return `<h2>${esc(m.name)}</h2><p>${DAY_NAMES[weekdayIdx(cur)]} ${fmtDay(cur)}</p>
        ${rec ? `<div class="btn-row"><button class="btn" data-act="mOpen">${icon('book-open')}Avaa resepti</button></div>`
          : `<label class="lbl" for="m_name">Merkintä</label><input class="field" id="m_name" value="${esc(m.name)}" data-change="mRename" maxlength="80" autocomplete="off">`}
        <span class="lbl">Ateria</span>
        <div class="chips wrap" style="padding:0">${SLOTS.map(s => `<button class="chip ${m.slot === s ? 'on' : ''}" data-act="mSlot" data-v="${s}" aria-pressed="${m.slot === s}">${s}</button>`).join('')}</div>
        ${rec ? `<div class="kv" style="margin-top:14px;border-top:0"><span>Annoksia</span><span class="stepper"><button data-act="mServ" data-d="-1" aria-label="Vähemmän annoksia">${icon('minus')}</button><span>${serv}</span><button data-act="mServ" data-d="1" aria-label="Enemmän annoksia">${icon('plus')}</button></span></div>` : ''}
        <span class="lbl">Siirrä toiselle päivälle</span>
        <div class="chips wrap" style="padding:0">${weekDates(mondayOf(cur)).map(d => `<button class="chip ${d === cur ? 'on' : ''}" data-act="mMove" data-v="${d}" aria-pressed="${d === cur}">${dayLabel(d)}</button>`).join('')}<button class="chip" data-act="mMove" data-v="${addDays(cur, 7)}">Viikon päähän</button></div>
        ${rec && rec.ingredients.length ? `<button class="btn ghost wide" data-act="mList" style="margin-top:18px">${icon('list-plus')}${m.listedAt ? 'Vie ainekset listalle uudelleen' : 'Ainekset listalle'}</button>` : ''}
        <button class="btn danger wide" data-act="mDel" style="margin-top:6px">${icon('trash-2')}Poista viikolta</button>`;
    },
    actions: {
      mOpen: () => { const m = find(), rec = recipeOf(m); if (rec) openRecipe(rec.id, true); },
      mRename: el => { const v = el.value.trim(); if (v) act({ type: 'planUpdate', date: cur, id, patch: { name: v } }); },
      mSlot: el => { const m = find(); if (m) act({ type: 'planUpdate', date: cur, id, patch: { slot: m.slot === el.dataset.v ? '' : el.dataset.v } }); },
      mServ: el => {
        const m = find(), rec = recipeOf(m); if (!m) return;
        const n = Math.max(1, Math.min(20, (m.servings || (rec && rec.servings) || 2) + (+el.dataset.d)));
        act({ type: 'planUpdate', date: cur, id, patch: { servings: n } });
      },
      mMove: el => {
        const to = el.dataset.v; if (to === cur) return;
        const from = cur; cur = to;
        act({ type: 'planMove', date: from, id, to });
        toast('Siirretty: ' + dayLabel(to));
      },
      mList: () => {
        const m = find(), rec = recipeOf(m); if (!rec) return;
        const f = (m.servings || rec.servings || 2) / (rec.servings || 2);
        openReview([{ date: cur, id, name: rec.name, ingredients: rec.ingredients.map(g => ({ name: g.name, qty: scaleQty(g.qty, f) })) }]);
      },
      mDel: (el, e, ov) => {
        const m = find(); closeOverlay(ov); if (!m) return;
        actUndo([{ type: 'planDelete', date: cur, id }], [{ type: 'planAdd', date: cur, meal: m }], 'Poistettu viikolta');
      }
    }
  });
}

function defaultSlot(date, extra = []) {
  if (mealsWanted(date) < 2) return '';
  const slots = (state.plan[date] || []).map(m => m.slot).concat(extra);
  if (!slots.includes('Lounas') && !slots.includes('Brunssi')) return 'Lounas';
  return slots.includes('Päivällinen') ? '' : 'Päivällinen';
}
function addMealSheet(date) {
  sheet({
    tall: true, data: { q: '', slot: defaultSlot(date) },
    render: ov => {
      const raw = ov.data.q.trim(), q = raw.toLowerCase(), t = today();
      const planned = new Set(weekDates(mondayOf(date)).flatMap(d => (state.plan[d] || []).map(m => m.recipeId)));
      const recs = Object.values(state.recipes)
        .filter(r => !q || r.name.toLowerCase().includes(q) || r.ingredients.some(g => g.name.toLowerCase().includes(q)))
        .map(r => [r, recipeStats(state, r.id, t)])
        .sort((a, b) => (b[0].fav - a[0].fav) || (a[1].last || '').localeCompare(b[1].last || '') || a[0].name.localeCompare(b[0].name, 'fi'));
      const exact = Object.values(state.recipes).some(r => r.name.toLowerCase() === q);
      return `<h2>Lisää ruoka</h2><p>${DAY_NAMES[weekdayIdx(date)]} ${fmtDay(date)}</p>
        <div class="chips wrap" style="padding:12px 0 0">${SLOTS.map(s => `<button class="chip ${ov.data.slot === s ? 'on' : ''}" data-act="amSlot" data-v="${s}" aria-pressed="${ov.data.slot === s}">${s}</button>`).join('')}</div>
        <input class="field" id="amq" data-in="amq" value="${esc(ov.data.q)}" placeholder="Hae reseptiä tai kirjoita uusi ruoka" autocomplete="off" style="margin-top:12px" aria-label="Hae reseptiä tai kirjoita uusi ruoka">
        ${recs.length ? `<div style="margin-top:6px">${recs.map(([r, st]) => `<button class="pick" data-act="amPick" data-id="${esc(r.id)}">${thumb(r)}
            <span class="txt"><b>${esc(r.name)}</b><small>${planned.has(r.id) ? 'Jo tällä viikolla' : st.last ? 'Viimeksi ' + fmtDay(st.last) : 'Ei vielä tehty'}</small></span>${icon('plus')}</button>`).join('')}</div>`
          : q ? `<p class="muted small" style="margin:14px 0 2px">Ei reseptejä tällä haulla.</p>` : `<div class="empty"><p>Reseptikirja on vielä tyhjä. Kirjoita ruoan nimi yllä olevaan kenttään.</p></div>`}
        ${raw && !exact ? `<div class="menu">
          <button data-act="amNew">${icon('notebook-pen')}<span>Uusi resepti: ${esc(cap(raw))}<small>Lisää ainekset ja ohje</small></span></button>
          <button data-act="amNote">${icon('utensils')}<span>Pelkkä merkintä: ${esc(cap(raw))}<small>Esimerkiksi ravintola tai tähteet</small></span></button></div>` : ''}`;
    },
    actions: {
      'in:amq': (el, e, ov) => { ov.data.q = el.value; ov.update(); },
      amSlot: (el, e, ov) => { ov.data.slot = ov.data.slot === el.dataset.v ? '' : el.dataset.v; ov.update(); },
      amPick: (el, e, ov) => { act({ type: 'planAdd', date, meal: { id: uid(), recipeId: el.dataset.id, slot: ov.data.slot } }); closeOverlay(ov); toast('Lisätty: ' + dayLabel(date)); },
      amNote: (el, e, ov) => { act({ type: 'planAdd', date, meal: { id: uid(), name: cap(ov.data.q.trim()), slot: ov.data.slot } }); closeOverlay(ov); },
      amNew: (el, e, ov) => {
        const slot = ov.data.slot;
        recipeEditor({ name: cap(ov.data.q.trim()) }, { swap: true, onSaved: rid => { act({ type: 'planAdd', date, meal: { id: uid(), recipeId: rid, slot } }); toast('Lisätty: ' + dayLabel(date)); } });
      }
    }
  });
}

// ---------- Tyhjien päivien täyttö reseptikirjasta ----------
function autofillPlan(dates) {
  const t = today();
  const used = new Set(dates.flatMap(d => (state.plan[d] || []).map(m => m.recipeId)).filter(Boolean));
  const pool = Object.values(state.recipes).filter(r => !used.has(r.id))
    .map(r => ({ r, last: recipeStats(state, r.id, t).last || '', k: Math.random() }))
    .sort((a, b) => a.last.localeCompare(b.last) || a.k - b.k);
  const out = []; let prev = '';
  for (const d of dates) {
    if (d < t) continue;
    const need = Math.max(0, mealsWanted(d) - (state.plan[d] || []).length);
    for (let i = 0; i < need && pool.length; i++) {
      let j = pool.slice(0, 4).findIndex(p => recipeKind(p.r) !== prev); if (j < 0) j = 0;
      const p = pool.splice(j, 1)[0]; prev = recipeKind(p.r);
      out.push({ date: d, rec: p.r, slot: defaultSlot(d, out.filter(o => o.date === d).map(o => o.slot)) });
    }
  }
  return out;
}
function autofillSheet() {
  const dates = weekDates(viewedWeek());
  let plan = autofillPlan(dates);
  const missing = () => dates.filter(d => d >= today()).reduce((a, d) => a + Math.max(0, mealsWanted(d) - (state.plan[d] || []).length), 0);
  sheet({
    render: () => {
      const need = missing();
      if (!plan.length) return `<h2>${need ? 'Reseptit eivät riitä' : 'Viikko on jo täynnä'}</h2>
        <p>${need ? 'Reseptikirjassa ei ole reseptejä, joita ei olisi jo tällä viikolla. Lisää reseptejä Reseptit-välilehdellä.' : 'Jokaisella päivällä on jo ruokarytmin mukainen määrä ruokia.'}</p>
        <div class="btn-row"><button class="btn" data-act="close">Selvä</button></div>`;
      return `<h2>Täytä tyhjät päivät</h2><p>Ehdotus reseptikirjasta: ensin ruoat, joita ei ole tehty hetkeen.${plan.length < need ? ' Reseptejä ei riitä kaikille päiville.' : ''}</p>
        <div style="margin-top:8px">${plan.map(p => `<div class="pick">${thumb(p.rec)}<span class="txt"><b>${esc(p.rec.name)}</b><small>${dayLabel(p.date)}${p.slot ? ', ' + p.slot.toLowerCase() : ''}</small></span></div>`).join('')}</div>
        <div class="btn-row"><button class="btn ghost" data-act="again">${icon('shuffle')}Arvo uudelleen</button><button class="btn" data-act="apply">Lisää viikolle</button></div>`;
    },
    actions: {
      again: (el, e, ov) => { plan = autofillPlan(dates); ov.update(); },
      apply: (el, e, ov) => {
        const adds = plan.map(p => ({ type: 'planAdd', date: p.date, meal: { id: uid(), recipeId: p.rec.id, slot: p.slot } }));
        closeOverlay(ov);
        actUndo(adds, adds.map(a => ({ type: 'planDelete', date: a.date, id: a.meal.id })), plan.length + (plan.length === 1 ? ' ruoka' : ' ruokaa') + ' lisätty viikolle');
      }
    }
  });
}

// ---------- Clauden ehdotukset ----------
function suggestSheet() {
  const dates = weekDates(viewedWeek()).filter(d => d >= today());
  const need = dates.reduce((a, d) => a + Math.max(0, mealsWanted(d) - (state.plan[d] || []).length), 0);
  sheet({
    tall: true, data: { wish: '', busy: false, err: '' },
    render: ov => {
      const list = ui.suggestions;
      return `<h2>Ruokaehdotuksia Claudelta</h2><p>Ehdotukset huomioivat reseptikirjan, viime viikkojen ruoat ja kotoa löytyvät ainekset.</p>
        <label class="lbl" for="sg_w">Toive</label>
        <input class="field" id="sg_w" data-in="sgw" value="${esc(ov.data.wish)}" placeholder="esim. nopeita arkiruokia, kalaa kerran" maxlength="300" autocomplete="off">
        <div class="btn-row"><button class="btn" data-act="sgGo" ${ov.data.busy ? 'disabled' : ''}>${icon('sparkles')}${ov.data.busy ? 'Claude miettii…' : list ? 'Ehdota uudet' : 'Ehdota ruokia'}</button></div>
        ${ov.data.err ? `<p class="err">${esc(ov.data.err)}</p>` : ''}
        ${list && list.length ? list.map((r, i) => `<div class="sugg">
            <div class="pick" style="border:0">${thumb(r)}<span class="txt"><b>${esc(r.name)}</b><small>${r.time ? r.time + ' min, ' : ''}${esc(r.ingredients.map(g => g.name).join(', '))}</small></span></div>
            <div class="chips wrap" style="padding:0 0 4px">${dates.map(d => `<button class="chip" data-act="sgUse" data-i="${i}" data-v="${d}">${dayLabel(d)}</button>`).join('')}
              <button class="chip" data-act="sgUse" data-i="${i}" data-v="">Vain reseptikirjaan</button></div></div>`).join('') : ''}
        ${list && !list.length ? '<p class="muted" style="margin-top:14px">Kaikki ehdotukset käytetty.</p>' : ''}`;
    },
    actions: {
      'in:sgw': (el, e, ov) => { ov.data.wish = el.value; },
      sgGo: async (el, e, ov) => {
        ov.data.busy = true; ov.data.err = ''; ov.update();
        try {
          const d = await api('/api/suggest', { wish: ov.data.wish, count: Math.max(3, Math.min(9, need || 5)) });
          ui.suggestions = d.recipes || [];
          if (!ui.suggestions.length) ov.data.err = 'Ehdotuksia ei saatu. Yritä uudelleen.';
        } catch (err) { ov.data.err = err.message; }
        ov.data.busy = false; ov.update();
      },
      sgUse: (el, e, ov) => {
        const i = +el.dataset.i, r = ui.suggestions[i], date = el.dataset.v; if (!r) return;
        const id = uid();
        const ops = [{ type: 'recipeSave', by: me, recipe: { id, name: r.name, ingredients: r.ingredients, instructions: r.instructions, servings: r.servings, time: r.time } }];
        if (date) ops.push({ type: 'planAdd', date, meal: { id: uid(), recipeId: id, slot: defaultSlot(date) } });
        ui.suggestions = ui.suggestions.filter((_, j) => j !== i);
        act(...ops); ov.update();
        toast(date ? r.name + ': ' + dayLabel(date) : r.name + ' tallennettu reseptikirjaan');
      }
    }
  });
}
