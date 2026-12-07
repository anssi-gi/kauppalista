// Reseptikirja: haku, reseptin näkymä, muokkaus, tuonti verkkosivulta ja kokkaustila.
'use strict';

const RFILTERS = [['all', 'Kaikki'], ['fav', 'Suosikit'], ['quick', 'Alle 30 min'], ['Kala', 'Kala'], ['Kana', 'Kana'], ['Liha', 'Liha'], ['Kasvis', 'Kasvis']];
const KIND_ICON = { Kala: 'fish', Kana: 'drumstick', Liha: 'beef', Kasvis: 'carrot' };
const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return 'verkkosivu'; } };
const recipeImg = r => r.image ? `<img src="${esc(r.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '';
// Tuoduissa ohjeissa voi olla väliotsikoita ("Kastike:") – niitä ei numeroida
const isHeading = t => /:$/.test(t) && t.length <= 40;
const cookSteps = r => stepsOf(r.instructions).filter(t => !isHeading(t));

const rcard = r => `<button class="rcard" data-act="openRecipe" data-id="${esc(r.id)}">
  <span class="rcard-img" style="--k:${KIND_COLOR[recipeKind(r)]}">${icon(recipeIcon(r))}${recipeImg(r)}</span>
  ${r.fav ? `<span class="fav-dot" role="img" aria-label="Suosikki">${icon('star')}</span>` : ''}
  <span class="rcard-name">${esc(r.name)}</span>
  <span class="rcard-meta">${r.time ? `<span>${r.time} min</span>` : ''}<span>${recipeKind(r)}</span></span></button>`;

VIEWS.recipes = () => {
  const all = Object.values(state.recipes);
  const q = ui.rq.trim().toLowerCase(), f = ui.rfilter;
  const list = all.filter(r => {
    if (q && !(r.name.toLowerCase().includes(q) || r.ingredients.some(g => g.name.toLowerCase().includes(q)))) return false;
    if (f === 'fav') return !!r.fav;
    if (f === 'quick') return !!r.time && r.time <= 30;
    if (KIND_COLOR[f]) return recipeKind(r) === f;
    return true;
  }).sort((a, b) => (!!b.fav - !!a.fav) || a.name.localeCompare(b.name, 'fi'));     // suosikit ensin
  if (!all.length) {
    return `<header class="top"><div class="top-row"><h1>Reseptit</h1>${syncDot()}</div></header>
      <div class="empty"><h2>Reseptikirja on tyhjä</h2><p>Tallenna ruoat, joita teette usein. Niistä saa viikon ruokalistan ja kauppalistan muutamalla napautuksella.</p>
      <button class="btn" data-act="newRecipeWrite">${icon('notebook-pen')}Kirjoita resepti</button><br><button class="btn ghost" data-act="newRecipeImport">${icon('link')}Tuo verkkosivulta</button> <button class="btn ghost" data-act="newRecipePaste">${icon('clipboard-paste')}Liitä teksti</button></div>`;
  }
  return `<header class="top"><div class="top-row"><h1>Reseptit</h1>${syncDot()}</div></header>
    <div class="addbar"><div class="wrap">${icon('search', 'lead-ic')}
      <input id="rq" data-in="rq" value="${esc(ui.rq)}" placeholder="Hae nimellä tai ainesosalla" autocomplete="off" enterkeyhint="search" aria-label="Hae reseptejä"></div></div>
    <div class="chips">${RFILTERS.map(([k, l]) => `<button class="chip ${f === k ? 'on' : ''}" data-act="rFilter" data-v="${k}" aria-pressed="${f === k}">${l}</button>`).join('')}</div>
    ${list.length ? `<div class="grid">${list.map(rcard).join('')}</div>` : `<div class="empty"><p>Ei reseptejä näillä ehdoilla.</p><button class="btn ghost" data-act="rReset">Näytä kaikki</button></div>`}
    <button class="fab" data-act="newRecipe" aria-label="Uusi resepti">${icon('plus')}</button>`;
};
on('in:rq', el => { ui.rq = el.value; render(); });
on('rFilter', el => { ui.rfilter = el.dataset.v; render(); });
on('rReset', () => { ui.rq = ''; ui.rfilter = 'all'; render(); });
on('openRecipe', el => openRecipe(el.dataset.id));
on('newRecipeWrite', () => recipeEditor({}));
on('newRecipeImport', () => importSheet());
on('newRecipePaste', () => pasteSheet());
on('newRecipe', () => sheet({
  render: () => `<h2>Uusi resepti</h2><div class="menu">
    <button data-act="nrWrite">${icon('notebook-pen')}<span>Kirjoita itse<small>Nimi, ainekset ja ohje</small></span></button>
    <button data-act="nrImport">${icon('link')}<span>Tuo verkkosivulta<small>Liitä reseptisivun osoite</small></span></button>
    <button data-act="nrPaste">${icon('clipboard-paste')}<span>Liitä teksti<small>Kopioi resepti mistä tahansa, ainekset ja ohje poimitaan siitä</small></span></button></div>`,
  actions: { nrWrite: () => recipeEditor({}, { swap: true }), nrImport: () => importSheet(true), nrPaste: () => pasteSheet(true) }
}));

// ---------- Reseptin näkymä ----------
function recipeText(r) {
  const steps = stepsOf(r.instructions); let n = 0;
  return r.name + '\n' + (r.servings || 2) + ' annosta' + (r.time ? ', ' + r.time + ' min' : '') + '\n\nAinekset\n' +
    r.ingredients.map(g => '• ' + (g.qty ? g.qty + ' ' : '') + g.name).join('\n') +
    (steps.length ? '\n\nOhje\n' + steps.map(t => isHeading(t) ? '\n' + t : (++n) + '. ' + t).join('\n') : '') + (r.source ? '\n\n' + r.source : '');
}
function openRecipe(id, swap) {
  let serv = null;
  const o = {
    live: true,
    render: () => {
      const r = state.recipes[id];
      const bar = extra => `<div class="screen-bar"><button class="icon-btn" data-act="close" aria-label="Takaisin">${icon('chevron-left')}</button><span class="grow"></span>${extra}</div>`;
      if (!r) return bar('') + `<div class="empty"><h2>Resepti on poistettu</h2></div>`;
      const s = serv || r.servings || 2, f = s / (r.servings || 2);
      const st = recipeStats(state, id, today()), kind = recipeKind(r), steps = stepsOf(r.instructions);
      let n = 0;
      // fmtDay päättyy pisteeseen ("8.12."), joten virkkeen loppuun ei lisätä toista
      const history = [st.count ? 'Ollut viikolla ' + (st.count === 1 ? 'kerran' : st.count + ' kertaa') + ', viimeksi ' + fmtDay(st.last) : '', st.next ? 'Seuraavaksi ' + dayLabel(st.next) : ''].filter(Boolean).join(' ');
      return bar(`<button class="icon-btn ${r.fav ? 'on' : ''}" data-act="rFav" aria-pressed="${!!r.fav}" aria-label="Suosikki">${icon('star')}</button>
          <button class="icon-btn" data-act="rMenu" aria-label="Lisää toimintoja">${icon('ellipsis')}</button>`) +
        `<div class="hero" style="--k:${KIND_COLOR[kind]}">${icon(recipeIcon(r))}${recipeImg(r)}</div>
        <div class="screen-body">
          <h2 class="rtitle">${esc(r.name)}</h2>
          <div class="facts">${r.time ? `<span>${icon('clock')}${r.time} min</span>` : ''}<span>${icon('users')}${r.servings || 2} annosta</span><span>${icon(KIND_ICON[kind])}${kind}</span></div>
          ${history ? `<p class="muted small" style="margin-top:8px">${history}</p>` : ''}
          <div class="btn-row"><button class="btn" data-act="rPlan">${icon('calendar-plus')}Lisää viikolle</button>${cookSteps(r).length ? `<button class="btn ghost" data-act="rCook">${icon('chef-hat')}Kokkaa</button>` : ''}</div>
          <div class="sec-h"><h3>Ainekset</h3><span class="stepper"><button data-act="rServ" data-d="-1" aria-label="Vähemmän annoksia">${icon('minus')}</button><span>${s} ${s === 1 ? 'annos' : 'annosta'}</span><button data-act="rServ" data-d="1" aria-label="Enemmän annoksia">${icon('plus')}</button></span></div>
          ${r.ingredients.length ? `<ul class="ings">${r.ingredients.map(g => `<li><span class="ing-q">${esc(scaleQty(g.qty, f))}</span><span class="ing-n">${esc(g.name)}</span>${atHome(state, g.name) ? `<span class="at-home">${icon('house', 'sm')}kotona</span>` : ''}</li>`).join('')}</ul>
            <button class="btn ghost wide" data-act="rList" style="margin-top:12px">${icon('list-plus')}Ainekset listalle</button>`
            : `<p class="muted">Ainekset puuttuvat. Lisää ne muokkaamalla reseptiä.</p>`}
          <div class="sec-h"><h3>Ohje</h3></div>
          ${steps.length ? `<ol class="steps">${steps.map(t => isHeading(t) ? `<li class="step-head"><p>${esc(t.replace(/:$/, ''))}</p></li>` : `<li><span class="step-n">${++n}</span><p>${esc(t)}</p></li>`).join('')}</ol>`
            : `<p class="muted">Ohjetta ei ole vielä kirjoitettu.</p><div class="btn-row"><button class="btn ghost" data-act="rEdit">${icon('pencil')}Kirjoita ohje</button>${aiOn ? `<button class="btn ghost" data-act="rAi">${icon('sparkles')}Pyydä Claudelta</button>` : ''}</div>`}
          ${r.source ? `<a class="source" href="${esc(r.source)}" target="_blank" rel="noopener noreferrer">${icon('external-link')}Lähde: ${esc(hostOf(r.source))}</a>` : ''}
        </div>`;
    },
    actions: {
      rFav: () => { const r = state.recipes[id]; if (r) act({ type: 'recipeFav', id, fav: !r.fav }); },
      rServ: (el, e, ov) => { const r = state.recipes[id]; if (!r) return; serv = Math.max(1, Math.min(20, (serv || r.servings || 2) + (+el.dataset.d))); ov.update(); },
      rPlan: () => planSheet(id),
      rCook: () => cookScreen(id, serv),
      rEdit: () => recipeEditor({ id }),
      rList: () => {
        const r = state.recipes[id]; if (!r) return;
        const f = (serv || r.servings || 2) / (r.servings || 2);
        openReview([{ name: r.name, ingredients: r.ingredients.map(g => ({ name: g.name, qty: scaleQty(g.qty, f) })) }]);
      },
      rAi: async el => {
        const r = state.recipes[id]; if (!r) return;
        el.disabled = true; toast('Claude kirjoittaa ohjetta…');
        try {
          const d = await api('/api/recipe-ai', { name: r.name, ingredients: r.ingredients, servings: r.servings });
          if (!d.instructions) throw new Error('Ohjetta ei saatu. Yritä uudelleen.');
          act({ type: 'recipeSave', recipe: Object.assign({ id, instructions: d.instructions }, !r.time && d.time ? { time: d.time } : {}) });
          toast('Ohje lisätty. Tarkista se ennen kokkaamista.');
        } catch (err) { el.disabled = false; toast(err.message); }
      },
      rMenu: (el, e, ov) => sheet({
        render: () => `<h2>${esc((state.recipes[id] || {}).name || 'Resepti')}</h2><div class="menu">
          <button data-act="mEdit">${icon('pencil')}Muokkaa</button>
          <button data-act="mShare">${icon('share')}Jaa resepti</button>
          <button class="danger" data-act="mDelete">${icon('trash-2')}Poista resepti</button></div>`,
        actions: {
          mEdit: () => recipeEditor({ id }, { swap: true }),
          mShare: (b, ev, m) => { const r = state.recipes[id]; closeOverlay(m); if (r) shareText(r.name, recipeText(r)); },
          mDelete: () => {
            const r = state.recipes[id]; if (!r) return;
            closeOverlay(ov);     // sulkee myös valikon
            actUndo([{ type: 'recipeDelete', id }], [{ type: 'recipeSave', recipe: r, by: r.by }], r.name + ' poistettu');
          }
        }
      })
    }
  };
  return swap ? swapOverlay('screen', o) : screen(o);
}

function planSheet(rid) {
  const t = today(), mon = mondayOf(t);
  let slot = '';
  sheet({
    live: true,
    render: () => {
      const r = state.recipes[rid]; if (!r) return `<h2>Resepti on poistettu</h2>`;
      const days = Array.from({ length: 14 }, (_, i) => addDays(mon, i)).filter(d => d >= t);
      const group = (label, list) => list.length ? `<span class="lbl">${label}</span><div class="chips wrap" style="padding:0">${list.map(d => {
        const n = (state.plan[d] || []).length;
        return `<button class="chip" data-act="plPick" data-v="${d}">${dayLabel(d)}${n ? `<span class="muted">(${n})</span>` : ''}</button>`;
      }).join('')}</div>` : '';
      return `<h2>Lisää viikolle</h2><p>${esc(r.name)}. Suluissa päivälle jo suunniteltujen ruokien määrä.</p>
        <span class="lbl">Ateria</span><div class="chips wrap" style="padding:0">${SLOTS.map(s => `<button class="chip ${slot === s ? 'on' : ''}" data-act="plSlot" data-v="${s}" aria-pressed="${slot === s}">${s}</button>`).join('')}</div>
        ${group('Tämä viikko', days.filter(d => d < addDays(mon, 7)))}${group('Ensi viikko', days.filter(d => d >= addDays(mon, 7)))}`;
    },
    actions: {
      plSlot: (el, e, ov) => { slot = slot === el.dataset.v ? '' : el.dataset.v; ov.update(); },
      plPick: (el, e, ov) => {
        const d = el.dataset.v, mid = uid();
        closeOverlay(ov);
        actUndo([{ type: 'planAdd', date: d, meal: { id: mid, recipeId: rid, slot: slot || defaultSlot(d) } }], [{ type: 'planDelete', date: d, id: mid }], 'Lisätty: ' + dayLabel(d));
      }
    }
  });
}

// ---------- Muokkaus ----------
function recipeEditor(draft, opt = {}) {
  const cur = draft.id ? state.recipes[draft.id] : null;
  const r = Object.assign({ name: '', servings: 2, time: null, ingredients: [], instructions: '', image: '', source: '' }, cur || {}, draft);
  let image = r.image || '';
  const o = {
    tall: true, modal: true,
    render: () => `<h2>${cur ? 'Muokkaa reseptiä' : 'Uusi resepti'}</h2>
      ${opt.note ? `<p>${esc(opt.note)}</p>` : ''}
      <label class="lbl" for="r_name">Nimi</label><input class="field" id="r_name" value="${esc(r.name)}" maxlength="80" autocomplete="off" placeholder="esim. Lohikeitto">
      <div class="field-row">
        <div><label class="lbl" for="r_serv">Annoksia</label><input class="field" id="r_serv" inputmode="numeric" value="${r.servings || 2}" autocomplete="off"></div>
        <div><label class="lbl" for="r_time">Aika (min)</label><input class="field" id="r_time" inputmode="numeric" value="${r.time || ''}" placeholder="esim. 30" autocomplete="off"></div>
      </div>
      <label class="lbl" for="r_ing">Ainekset, yksi rivilleen</label>
      <textarea class="field" id="r_ing" autocapitalize="off" placeholder="400 g lohifileetä&#10;6 perunaa&#10;2 dl ruokakermaa">${esc(r.ingredients.map(ingredientLine).join('\n'))}</textarea>
      <p class="hint">Määrä ensin tai nimen perään pilkulla: ”2 dl kermaa” tai ”kerma, 2 dl”.</p>
      <label class="lbl" for="r_ins">Ohje, yksi vaihe rivilleen</label>
      <textarea class="field" id="r_ins" style="min-height:190px" placeholder="Kuori ja kuutioi perunat.&#10;Keitä kypsiksi.">${esc(r.instructions)}</textarea>
      ${aiOn ? `<button class="btn ghost sm" data-act="reAi" style="margin-top:8px">${icon('sparkles')}Kirjoita ohje Claudella</button>` : ''}
      ${image ? `<div class="kv" style="margin-top:12px;border:0"><span class="muted small">Kuva tulee verkkosivulta ${esc(hostOf(image))}</span><button class="btn quiet sm" data-act="reNoImg">Poista kuva</button></div>` : ''}
      <div class="sticky-foot"><div class="btn-row" style="margin:0"><button class="btn ghost" data-act="close">Peruuta</button><button class="btn" data-act="reSave">Tallenna</button></div></div>`,
    actions: {
      reSave: (el, e, ov) => {
        const name = $('#r_name').value.trim();
        if (!name) { $('#r_name').focus(); return toast('Anna reseptille nimi'); }
        const id = r.id || uid();
        act({ type: 'recipeSave', by: me, recipe: {
          id, name, ingredients: $('#r_ing').value.split('\n').map(parseIngredientLine).filter(Boolean), instructions: $('#r_ins').value,
          servings: parseInt($('#r_serv').value, 10) || 2, time: parseInt($('#r_time').value, 10) || null, image, source: r.source || ''
        } });
        closeOverlay(ov);
        if (opt.onSaved) opt.onSaved(id); else toast('Resepti tallennettu');
      },
      reNoImg: el => { image = ''; el.closest('.kv').remove(); },
      reAi: async el => {
        const name = $('#r_name').value.trim();
        if (!name) { $('#r_name').focus(); return toast('Anna ensin reseptille nimi'); }
        el.disabled = true; const label = el.innerHTML; el.textContent = 'Claude kirjoittaa…';
        try {
          const d = await api('/api/recipe-ai', { name, servings: parseInt($('#r_serv').value, 10) || 2, ingredients: $('#r_ing').value.split('\n').map(parseIngredientLine).filter(Boolean) });
          if (!$('#r_ins')) return;
          if (d.instructions) $('#r_ins').value = d.instructions;
          if (d.time && !$('#r_time').value) $('#r_time').value = d.time;
        } catch (err) { toast(err.message); }
        if (el.isConnected) { el.disabled = false; el.innerHTML = label; }
      }
    }
  };
  return opt.swap ? swapOverlay('sheet', o) : sheet(o);
}

function importSheet(swap) {
  const o = {
    data: { busy: false, err: '', url: '' },
    render: ov => `<h2>Tuo resepti verkkosivulta</h2>
      <p>Liitä reseptisivun osoite. Saat reseptin tarkistettavaksi ennen tallennusta. Jos sivu ei tue tuontia, voit kirjoittaa reseptin itse.</p>
      <label class="lbl" for="imp_url">Sivun osoite</label>
      <input class="field" id="imp_url" type="url" inputmode="url" value="${esc(ov.data.url)}" placeholder="https://" autocomplete="off" autocapitalize="off" data-enter="impGo">
      ${ov.data.err ? `<p class="err">${esc(ov.data.err)}</p><button class="btn ghost sm" data-act="impPaste" style="margin-top:10px">${icon('clipboard-paste')}Liitä reseptin teksti sen sijaan</button>` : ''}
      <div class="btn-row"><button class="btn ghost" data-act="close">Peruuta</button><button class="btn" data-act="impGo" ${ov.data.busy ? 'disabled' : ''}>${ov.data.busy ? 'Haetaan…' : 'Hae resepti'}</button></div>`,
    actions: {
      impPaste: () => pasteSheet(true),
      impGo: async (el, e, ov) => {
        const url = ($('#imp_url').value || '').trim();
        if (!url || ov.data.busy) return;
        ov.data.url = url; ov.data.busy = true; ov.data.err = ''; ov.update();
        try {
          const d = await api('/api/import', { url: /^https?:\/\//i.test(url) ? url : 'https://' + url });
          if (overlays[overlays.length - 1] === ov) recipeEditor(d.recipe, { swap: true, note: 'Tarkista ainekset ja ohje ennen tallennusta.' });
        } catch (err) {
          ov.data.busy = false; ov.data.err = err.message;
          if (overlays.includes(ov)) ov.update();
        }
      }
    }
  };
  return swap ? swapOverlay('sheet', o) : sheet(o);
}

function pasteSheet(swap) {
  const o = {
    tall: true, modal: true, data: { busy: false },
    render: () => `<h2>Liitä reseptin teksti</h2>
      <p>Kopioi resepti verkkosivulta, viestistä tai muistiinpanoista. ${aiOn ? 'Claude poimii siitä nimen, ainekset ja ohjeen.' : 'Nimi, ainekset ja ohje poimitaan tekstistä.'} Saat tuloksen tarkistettavaksi ennen tallennusta.</p>
      <textarea class="field" id="paste_t" style="min-height:240px;margin-top:12px" placeholder="Liitä teksti tähän" aria-label="Reseptin teksti"></textarea>
      <div class="btn-row"><button class="btn ghost" data-act="close">Peruuta</button><button class="btn" data-act="pasteGo">Poimi resepti</button></div>`,
    actions: {
      pasteGo: async (el, e, ov) => {
        const text = ($('#paste_t').value || '').trim();
        if (text.length < 20) return toast('Liitä ensin reseptin teksti');
        if (ov.data.busy) return;
        let rec = null;
        if (aiOn) {
          ov.data.busy = true; el.disabled = true; el.textContent = 'Claude lukee…';
          try { rec = (await api('/api/recipe-ai', { mode: 'parse', text })).recipe; } catch (err) { /* jatketaan ilman tekoälyä */ }
          ov.data.busy = false;
          if (el.isConnected) { el.disabled = false; el.textContent = 'Poimi resepti'; }
        }
        if (!rec || !rec.name) rec = parseRecipeText(text);
        if (overlays[overlays.length - 1] !== ov) return;
        if (!rec) return toast('Tekstistä ei löytynyt aineksia tai ohjetta');
        recipeEditor(rec, { swap: true, note: 'Tarkista ainekset ja ohje ennen tallennusta.' });
      }
    }
  };
  return swap ? swapOverlay('sheet', o) : sheet(o);
}

// ---------- Kokkaustila: yksi vaihe kerrallaan, näyttö pysyy päällä ----------
function cookScreen(id, serv) {
  let i = 0;
  screen({
    live: true, awake: true, cls: 'cook',
    render: () => {
      const r = state.recipes[id];
      const steps = r ? cookSteps(r) : [];
      if (!steps.length) return `<div class="screen-bar"><button class="icon-btn" data-act="close" aria-label="Sulje">${icon('x')}</button></div><div class="empty"><h2>Ohje puuttuu</h2></div>`;
      i = Math.max(0, Math.min(i, steps.length - 1));
      return `<div class="screen-bar"><button class="icon-btn" data-act="close" aria-label="Lopeta kokkaus">${icon('x')}</button><span class="title">${esc(r.name)}</span>
          <button class="icon-btn" data-act="ckIngs" aria-label="Näytä ainekset">${icon('list-checks')}</button></div>
        <div class="cook-body"><div class="cook-step"><span class="n">Vaihe ${i + 1}/${steps.length}</span><p>${esc(steps[i])}</p></div>
          <div class="dots" aria-hidden="true">${steps.map((_, j) => `<i class="${j <= i ? 'on' : ''}"></i>`).join('')}</div></div>
        <div class="cook-nav"><button class="btn ghost" data-act="ckPrev" ${i ? '' : 'disabled'}>${icon('chevron-left')}Edellinen</button>
          ${i < steps.length - 1 ? `<button class="btn" data-act="ckNext">Seuraava${icon('chevron-right')}</button>` : `<button class="btn" data-act="close">${icon('check')}Valmis</button>`}</div>`;
    },
    actions: {
      ckPrev: (el, e, ov) => { i--; ov.update(); },
      ckNext: (el, e, ov) => { i++; ov.update(); },
      ckIngs: () => sheet({
        render: () => {
          const r = state.recipes[id]; if (!r) return '<h2>Ainekset</h2>';
          const s = serv || r.servings || 2, f = s / (r.servings || 2);
          return `<h2>Ainekset</h2><p>${s} ${s === 1 ? 'annos' : 'annosta'}</p><ul class="ings" style="margin-top:8px">${r.ingredients.map(g => `<li><span class="ing-q">${esc(scaleQty(g.qty, f))}</span><span class="ing-n">${esc(g.name)}</span></li>`).join('')}</ul>`;
        }
      })
    }
  });
}
