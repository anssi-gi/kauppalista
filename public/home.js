// Kotona: mitä kaapeista jo löytyy. Näitä ei viedä kauppalistalle viikon ruoista.
'use strict';

const STAPLES = ['Suola', 'Mustapippuri', 'Rypsiöljy', 'Oliiviöljy', 'Voi', 'Vehnäjauho', 'Sokeri', 'Riisi', 'Pasta', 'Kaurahiutaleet', 'Kahvi', 'Tee', 'Maito', 'Kananmunat',
  'Sipuli', 'Valkosipuli', 'Peruna', 'Soijakastike', 'Tomaattimurska', 'Kuivahiiva', 'Oregano', 'Ketsuppi', 'Sinappi', 'Majoneesi', 'Juustoraaste', 'Hunaja', 'Kasvisliemikuutio'];

// Ehdotukset: lähipäivien ruokien ainekset, joita ei ole vielä viety listalle, ja tavalliset perustarvikkeet
function homeSuggestions() {
  const t = today(), end = addDays(t, 13), upcoming = [];
  for (const d of Object.keys(state.plan).sort()) {
    if (d < t || d > end) continue;
    for (const m of state.plan[d]) { const rec = recipeOf(m); if (rec && !m.listedAt) for (const g of rec.ingredients) upcoming.push(cap(g.name)); }
  }
  const seen = new Set(), out = [];
  for (const n of upcoming.concat(STAPLES)) {
    const k = n.toLowerCase();
    if (seen.has(k) || atHome(state, n)) continue;
    seen.add(k); out.push(n);
  }
  return out.slice(0, 16);
}

VIEWS.home = () => {
  const items = Object.values(state.pantry || {});
  const groups = new Map();
  for (const p of items) { const c = guessCat(p.name, state.favorites); if (!groups.has(c)) groups.set(c, []); groups.get(c).push(p); }
  const cats = [...groups.keys()].sort((a, b) => DEFAULT_CATS.indexOf(a) - DEFAULT_CATS.indexOf(b));
  const sugg = homeSuggestions();
  return `<header class="top"><div class="top-row"><h1>Kotona</h1>${syncDot()}</div>
      <p class="lead">Kotoa löytyviä aineksia ei viedä kauppalistalle viikon ruoista.</p></header>
    <div class="addbar"><div class="wrap">${icon('plus', 'lead-ic')}
      <input id="homeAdd" data-in="homeAdd" data-enter="homeAdd" value="${esc(ui.homeDraft)}" placeholder="Mitä kotoa löytyy? esim. riisi, pasta" autocomplete="off" enterkeyhint="done" aria-label="Lisää kotona oleva tuote">
      <button class="go" data-act="homeAdd" aria-label="Lisää">${icon('arrow-up')}</button></div></div>
    ${sugg.length ? `<p class="small muted" style="padding:0 16px 8px">Löytyykö näitä? Napauta ne, jotka ovat jo kotona.</p>
      <div class="chips">${sugg.map(n => `<button class="chip" data-act="homeQuick" data-v="${esc(n)}">${icon('plus')}<span>${esc(n)}</span></button>`).join('')}</div>` : ''}
    ${items.length ? cats.map(c => {
      const list = groups.get(c).sort((a, b) => a.name.localeCompare(b.name, 'fi'));
      return `<section class="dept plain" style="--c:${dept(c)[0]}">
        <h3 class="stop-h"><span class="node-tile">${icon(dept(c)[1])}</span><span class="name">${esc(c)}</span><span class="count">${list.length}</span></h3>
        <ul class="rows">${list.map(p => `<li><span class="name">${esc(p.name)}</span>
          <button class="btn ghost sm" data-act="homeOut" data-v="${esc(p.name)}">Loppui</button>
          <button class="icon-btn" data-act="homeDel" data-v="${esc(p.name)}" aria-label="Poista: ${esc(p.name)}">${icon('x')}</button></li>`).join('')}</ul></section>`;
    }).join('') : `<div class="empty"><h2>Mitä kaapeista löytyy?</h2><p>Merkitse perustarvikkeet ja muut kotona olevat ainekset. Kun jokin loppuu, Loppui-painike siirtää sen kauppalistalle.</p></div>`}`;
};

on('in:homeAdd', el => { ui.homeDraft = el.value; });
on('homeAdd', () => {
  const inp = $('#homeAdd'); if (!inp) return;
  const names = inp.value.split(/[,;\n]+/).map(s => s.trim()).filter(Boolean);
  inp.value = ''; ui.homeDraft = '';
  if (names.length) act(...names.map(n => ({ type: 'pantryAdd', name: n })));
  const n = $('#homeAdd'); if (n) n.focus();
});
on('homeQuick', el => act({ type: 'pantryAdd', name: el.dataset.v }));
on('homeDel', el => actUndo([{ type: 'pantryRemove', name: el.dataset.v }], [{ type: 'pantryAdd', name: el.dataset.v }], el.dataset.v + ' poistettu'));
on('homeOut', el => {
  const name = el.dataset.v;
  act({ type: 'pantryRemove', name });
  toast(addItem(name, '', { quiet: true }) ? name + ' siirretty kauppalistalle' : name + ' on jo kauppalistalla');
});
