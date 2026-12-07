// Asetukset: jakaminen, budjetti ja kulutus, ruokarytmi, kaupat ja osastojärjestys.
'use strict';

function spendChart() {
  const thisMon = mondayOf(today());
  const weeks = Array.from({ length: 8 }, (_, i) => addDays(thisMon, -7 * (7 - i)));
  const sums = weeks.map(w => weekSpent(w));
  const used = sums.filter(x => x > 0);
  if (!used.length) return `<p class="hint">Kun kirjaat kauppareissun summan, viikkojen kulutus näkyy tässä.</p>`;
  const b = state.budget || 0, max = Math.max(b, ...sums) * 1.1 || 1;
  const avg = used.reduce((a, x) => a + x, 0) / used.length;
  return `<div class="chart" role="img" aria-label="Kulutus kahdeksalta viikolta. Tällä viikolla ${eur0(sums[7])}.">
      <div class="plot">${b ? `<div class="limit" style="bottom:${b / max * 100}%"><em>budjetti</em></div>` : ''}
        ${sums.map((x, i) => `<div class="col ${b && x > b ? 'over' : ''} ${i === 7 ? 'now' : ''}"><i style="height:${x / max * 100}%"></i></div>`).join('')}</div>
      <div class="labels">${weeks.map((w, i) => `<span>${i === 7 ? 'nyt' : 'vk ' + weekNumber(w)}</span>`).join('')}</div></div>
    <p class="hint">Tällä viikolla <span class="tag sm">${eur0(sums[7])}</span> Keskimäärin ${eur0(avg)} viikossa.</p>`;
}

VIEWS.settings = () => {
  const theme = lsGet('kl_theme') || 'auto', s = state.settings || {};
  const recent = state.purchases.slice().reverse().slice(0, 8);
  const step = (k, v) => `<span class="stepper"><button data-act="rhythmStep" data-k="${k}" data-d="-1" aria-label="Vähemmän">${icon('minus')}</button><span>${v} ${v === 1 ? 'ruoka' : 'ruokaa'}</span><button data-act="rhythmStep" data-k="${k}" data-d="1" aria-label="Enemmän">${icon('plus')}</button></span>`;
  return `<header class="top"><div class="top-row"><h1>Asetukset</h1>${syncDot()}</div></header>
    <section class="block" style="margin-top:8px"><h2>Jaa kumppanille</h2>
      <p>Kuka tahansa, jolla on linkki, voi muokata listaa. Avaa linkki iPhonen Safarissa ja valitse Jaa ja sitten Lisää Koti-valikkoon.</p>
      <div class="btn-row"><button class="btn" data-act="shareLink">${icon('share')}Jaa linkki</button><button class="btn ghost" data-act="copyLink">${icon('copy')}Kopioi</button></div></section>
    <section class="block"><h2>Sinä</h2>
      <label class="lbl" for="setName">Nimi</label><input class="field" id="setName" value="${esc(me)}" data-change="setName" maxlength="30" autocomplete="given-name">
      <span class="lbl">Ulkoasu</span>
      <div class="seg" role="group" aria-label="Ulkoasu">${[['auto', 'Laitteen mukaan'], ['light', 'Vaalea'], ['dark', 'Tumma']].map(([k, l]) => `<button class="${theme === k ? 'on' : ''}" data-act="theme" data-v="${k}" aria-pressed="${theme === k}">${l}</button>`).join('')}</div></section>
    <section class="block"><h2>Budjetti</h2>
      <label class="lbl" for="setBudget">Ruokabudjetti viikossa (€)</label>
      <input class="field" id="setBudget" inputmode="decimal" value="${String(state.budget).replace('.', ',')}" data-change="setBudget" autocomplete="off">
      ${spendChart()}
      ${recent.length ? `<span class="lbl">Viimeisimmät kauppareissut</span><ul class="rows">${recent.map(p => {
        const d = localISO(new Date(p.date));
        return `<li><span class="name">${dayLabel(d)}<small>${esc([p.store, p.by].filter(Boolean).join(', '))}</small></span><span class="tag sm">${eur(p.amount)}</span>
          <button class="icon-btn" data-act="delPurchase" data-v="${esc(p.date)}" aria-label="Poista kirjaus ${eur(p.amount)}">${icon('x')}</button></li>`;
      }).join('')}</ul>` : ''}</section>
    <section class="block" id="rhythm"><h2>Ruokailijat ja ruokarytmi</h2>
      <p>Kuinka monelle ruoka tehdään ja montako ruokaa päivälle suunnitellaan. Reseptien määrät ja kauppalista lasketaan tämän mukaan. Yksittäisen ruoan määrää voi muuttaa viikolla esimerkiksi vieraita varten.</p>
      <div class="kv" style="margin-top:6px"><span>Ruokailijoita</span><span class="stepper"><button data-act="peopleStep" data-d="-1" aria-label="Vähemmän">${icon('minus')}</button><span>${people()} ${people() === 1 ? 'henkilö' : 'henkeä'}</span><button data-act="peopleStep" data-d="1" aria-label="Enemmän">${icon('plus')}</button></span></div>
      <div class="kv"><span>Arkipäivänä</span>${step('weekdayMeals', s.weekdayMeals == null ? 1 : s.weekdayMeals)}</div>
      <div class="kv"><span>Viikonloppuna</span>${step('weekendMeals', s.weekendMeals == null ? 2 : s.weekendMeals)}</div></section>
    <section class="block"><h2>Kaupat</h2><p>Järjestä osastot siihen järjestykseen, jossa kuljet kaupassa. Lista seuraa valittua kauppaa.</p>
      <div class="menu">${state.stores.map(st => `<button data-act="editStoreS" data-id="${esc(st.id)}">${icon('store')}<span class="grow">${esc(st.name)}</span>${icon('chevron-right')}</button>`).join('')}</div>
      <button class="btn ghost wide" data-act="newStoreS" style="margin-top:10px">${icon('plus')}Lisää kauppa</button></section>
    <section class="block"><h2>Tiedot</h2>
      <div class="kv"><span>Claude-toiminnot</span><span class="muted">${aiOn ? 'Käytössä' : 'Ei käytössä'}</span></div>
      ${aiOn ? '' : `<p class="hint" style="margin:0 0 10px">Ruokaehdotukset, ohjeiden kirjoitus ja hintojen arviointi Claudella vaativat palvelimelle ANTHROPIC_API_KEY-avaimen. Kaikki muu toimii ilman sitä.</p>`}
      <div class="kv"><span>Versio</span><span class="muted num">${esc(BUILD)}</span></div>
      <div class="btn-row"><button class="btn ghost" data-act="backup">${icon('download')}Varmuuskopio</button><button class="btn ghost" data-act="reload">${icon('refresh-cw')}Päivitä</button></div></section>`;
};

const shareUrl = () => location.origin + '/k/' + KEY;
on('shareLink', async () => {
  try { if (navigator.share) { await navigator.share({ title: 'Meidän kauppalista', url: shareUrl() }); return; } }
  catch (e) { if (e && e.name === 'AbortError') return; }
  copyText(shareUrl(), 'Linkki kopioitu');
});
on('copyLink', () => copyText(shareUrl(), 'Linkki kopioitu'));
on('setName', el => { const v = el.value.trim().slice(0, 30); if (!v) { el.value = me; return; } me = v; lsSet('kl_name', me); toast('Nimi tallennettu'); });
on('theme', el => { window.applyTheme(el.dataset.v); render(); });
on('setBudget', el => { const v = num(el.value); if (v == null) { el.value = String(state.budget).replace('.', ','); return; } act({ type: 'budget', value: v }); toast('Budjetti tallennettu'); });
on('rhythmStep', el => {
  const k = el.dataset.k, s = state.settings || {};
  const cur = s[k] == null ? (k === 'weekendMeals' ? 2 : 1) : s[k];
  const n = Math.max(0, Math.min(4, cur + (+el.dataset.d)));
  if (n !== cur) act({ type: 'settings', patch: { [k]: n } });
});
on('peopleStep', el => { const n = Math.max(1, Math.min(20, people() + (+el.dataset.d))); if (n !== people()) act({ type: 'settings', patch: { people: n } }); });
on('delPurchase', el => {
  const p = state.purchases.find(x => x.date === el.dataset.v); if (!p) return;
  actUndo([{ type: 'deletePurchase', date: p.date }], [{ type: 'purchase', amount: p.amount, by: p.by, date: p.date, store: p.store, n: p.n }], 'Kirjaus poistettu');
});
on('editStoreS', el => storeEditor(el.dataset.id));
on('newStoreS', () => storeEditor(null));
on('backup', async () => {
  const name = 'kauppalista-' + today() + '.json';
  const blob = new Blob([JSON.stringify(server, null, 1)], { type: 'application/json' });
  try {
    const file = new File([blob], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Kauppalistan varmuuskopio' }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
});

// ---------- Kaupan osastojärjestys: vedä kahvasta tai käytä nuolia ----------
function storeEditor(id, swap) {
  const src = id ? state.stores.find(s => s.id === id) : null;
  const st = src ? JSON.parse(JSON.stringify(src)) : { id: uid(), name: '', order: DEFAULT_CATS.slice() };
  for (const c of DEFAULT_CATS) if (!st.order.includes(c)) st.order.push(c);
  const rows = () => st.order.map((c, i) => `<li style="--c:${dept(c)[0]}"><span class="grip" data-grip aria-hidden="true">${icon('grip-vertical')}</span><span class="dot"></span><span class="name">${esc(c)}</span>
    <button class="icon-btn" data-act="ordMove" data-i="${i}" data-d="-1" aria-label="Siirrä ylemmäs: ${esc(c)}" ${i ? '' : 'disabled'}>${icon('arrow-up')}</button>
    <button class="icon-btn" data-act="ordMove" data-i="${i}" data-d="1" aria-label="Siirrä alemmas: ${esc(c)}" ${i < st.order.length - 1 ? '' : 'disabled'}>${icon('arrow-down')}</button></li>`).join('');
  const refresh = () => { const ul = $('#s_order'); if (ul) ul.innerHTML = rows(); };
  const o = {
    tall: true, modal: true,
    render: () => `<h2>${src ? 'Muokkaa kauppaa' : 'Uusi kauppa'}</h2>
      <label class="lbl" for="s_name">Kaupan nimi</label>
      <input class="field" id="s_name" value="${esc(st.name)}" placeholder="esim. Lidl Lauttasaari" maxlength="50" autocomplete="off">
      <span class="lbl">Osastot kulkujärjestyksessä</span><p class="hint" style="margin:0 0 6px">Vedä kahvasta tai siirrä nuolilla.</p>
      <ul class="order" id="s_order">${rows()}</ul>
      <div class="sticky-foot"><div class="btn-row" style="margin:0">${src && state.stores.length > 1 ? `<button class="btn danger" data-act="stDel">Poista kauppa</button>` : `<button class="btn ghost" data-act="close">Peruuta</button>`}<button class="btn" data-act="stSave">Tallenna</button></div></div>`,
    actions: {
      ordMove: el => {
        const i = +el.dataset.i, j = i + (+el.dataset.d);
        if (j < 0 || j >= st.order.length) return;
        [st.order[i], st.order[j]] = [st.order[j], st.order[i]]; refresh();
      },
      stSave: (el, e, ov) => {
        st.name = ($('#s_name').value || '').trim() || 'Kauppa';
        const stores = src ? state.stores.map(s => s.id === st.id ? st : s) : state.stores.concat([st]);
        closeOverlay(ov);
        act({ type: 'stores', stores }, src ? null : { type: 'store', id: st.id });
        toast(src ? 'Kauppa tallennettu' : st.name + ' lisätty ja valittu');
      },
      stDel: (el, e, ov) => {
        const before = state.stores.slice(), sel = state.storeId;
        closeOverlay(ov);
        actUndo([{ type: 'stores', stores: before.filter(s => s.id !== st.id) }], [{ type: 'stores', stores: before }, { type: 'store', id: sel }], st.name + ' poistettu');
      }
    }
  };
  const ov = swap ? swapOverlay('sheet', o) : sheet(o);
  // Veto kahvasta: rivi seuraa sormea, ja paneeli vierii, kun sormi on lähellä ylä- tai alareunaa
  ov.body.addEventListener('pointerdown', e => {
    const grip = e.target.closest('[data-grip]'); if (!grip) return;
    const ul = grip.closest('ul'), li = grip.closest('li');
    e.preventDefault();
    let idx = [...ul.children].indexOf(li), y = e.clientY, raf = 0;
    li.classList.add('drag');
    const place = () => {
      const first = ul.firstElementChild.getBoundingClientRect();
      const to = Math.max(0, Math.min(ul.children.length - 1, Math.floor((y - first.top) / first.height)));
      if (to === idx) return;
      ul.insertBefore(li, to > idx ? ul.children[to].nextSibling : ul.children[to]);
      st.order.splice(to, 0, st.order.splice(idx, 1)[0]);
      idx = to;
    };
    const tick = () => {
      // Alareunan painikepalkki peittää rivejä, joten vieritysalue alkaa sen yläpuolelta
      const r = ov.body.getBoundingClientRect(), foot = ov.body.querySelector('.sticky-foot'), edge = 64;
      const bottom = foot ? foot.getBoundingClientRect().top : r.bottom;
      const dy = y < r.top + edge ? -Math.ceil((r.top + edge - y) / 5) : y > bottom - edge ? Math.ceil((y - (bottom - edge)) / 5) : 0;
      if (dy) { ov.body.scrollTop += dy; place(); }
      raf = requestAnimationFrame(tick);
    };
    const move = ev => { y = ev.clientY; place(); };
    const up = () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      refresh();
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    raf = requestAnimationFrame(tick);
  });
  return ov;
}
