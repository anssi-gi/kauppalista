// Yksikkötestit: node test/shared.test.js
'use strict';
const assert = require('assert');
const S = require('../public/shared.js');
let n = 0; const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error('✗ ' + name + '\n  ' + e.message); process.exitCode = 1; } };
const eq = (a, b, msg) => assert.deepStrictEqual(a, b, msg);

t('päivämäärät', () => {
  eq(S.mondayOf('2026-12-07'), '2026-12-07');
  eq(S.mondayOf('2026-12-13'), '2026-12-07');
  eq(S.addDays('2026-12-31', 1), '2027-01-01');
  eq(S.weekdayIdx('2026-12-12'), 5);
  eq(S.weekNumber('2026-12-07'), 50);
  eq(S.weekNumber('2027-01-03'), 53);
  eq(S.weekNumber('2027-01-04'), 1);
  eq(S.weekNumber('2026-01-01'), 1);
  eq(S.fmtDay('2026-12-07'), '7.12.');
  eq(S.daysBetween('2026-12-01', '2026-12-07'), 6);
  assert(S.isISODate('2026-02-28')); assert(!S.isISODate('2026-2-28')); assert(!S.isISODate('ma'));
});

t('num', () => {
  eq(S.num('1,29'), 1.29); eq(S.num('1,29 €'), 1.29); eq(S.num(''), null); eq(S.num('abc'), null); eq(S.num(null), null); eq(S.num(0), 0); eq(S.num('-3'), null);
});

t('parseQty', () => {
  eq(S.parseQty('400 g'), { n: 400, unit: 'g' });
  eq(S.parseQty('2 x 200 g'), { n: 400, unit: 'g' });
  eq(S.parseQty('1,5 dl'), { n: 1.5, unit: 'dl' });
  eq(S.parseQty('1/2 tl'), { n: 0.5, unit: 'tl' });
  eq(S.parseQty('1 1/2 dl'), { n: 1.5, unit: 'dl' });
  eq(S.parseQty('2 tölkkiä'), { n: 2, unit: 'tlk' });
  eq(S.parseQty('3'), { n: 3, unit: 'kpl' });
  eq(S.parseQty('2-3 kpl'), { n: 3, unit: 'kpl' });
  eq(S.parseQty('pala'), null); eq(S.parseQty(''), null); eq(S.parseQty('2 varsi'), null);
  eq(S.parseQty('2 kynttä'), { n: 2, unit: 'kynttä' });
  eq(S.parseQty('2 dl (1 prk)'), { n: 2, unit: 'dl' }); eq(S.parseQty('1 (120 g)'), { n: 1, unit: 'kpl' });
  eq(S.sumQtys(['2 dl (1 prk)', '3 dl']), '5 dl'); eq(S.scaleQty('2 dl (1 prk)', 2), '4 dl (1 prk)');
});

t('sumQtys', () => {
  eq(S.sumQtys(['2 tlk', '1 tlk', '1 tlk', '1 tlk']), '5 tlk');
  eq(S.sumQtys(['600 g', '500 g', '800 g']), '1,9 kg');
  eq(S.sumQtys(['400 g']), '400 g');
  eq(S.sumQtys(['2 x 200 g']), '2 x 200 g');
  eq(S.sumQtys(['pala', 'pala']), '2 × pala');
  eq(S.sumQtys(['1 rkl', '50 g', '3 rkl']), '4 rkl + 50 g');
  eq(S.sumQtys(['5 dl', '2 dl']), '7 dl');
  eq(S.sumQtys(['5 dl', '1 l']), '1,5 l');
  eq(S.sumQtys(['1 kpl', '2', '1 kpl']), '4 kpl');
  eq(S.sumQtys(['', null, '2 kynttä', '2 kynttä', '2 kynttä']), '6 kynttä');
  eq(S.sumQtys([]), '');
  eq(S.sumQtys(['1 ruukku', '']), '1 ruukku');
  eq(S.sumQtys(['2 dl', '1 prk']), '1 prk + 2 dl');
});

t('scaleQty', () => {
  eq(S.scaleQty('400 g', 2), '800 g');
  eq(S.scaleQty('2 x 200 g', 2), '4 x 200 g');
  eq(S.scaleQty('1/2 tl', 2), '1 tl');
  eq(S.scaleQty('1 tlk', 1.5), '1,5 tlk');
  eq(S.scaleQty('pala', 2), 'pala');
  eq(S.scaleQty('3 rkl', 0.5), '1,5 rkl');
  eq(S.scaleQty('', 3), '');
  eq(S.scaleQty('250 g', 1), '250 g');
  eq(S.scaleQty('2dl', 2), '4 dl');
});

t('parseIngredientLine', () => {
  eq(S.parseIngredientLine('400 g lohifileetä'), { name: 'lohifileetä', qty: '400 g' });
  eq(S.parseIngredientLine('lohi, 400 g'), { name: 'lohi', qty: '400 g' });
  eq(S.parseIngredientLine('2 sipulia'), { name: 'sipulia', qty: '2' });
  eq(S.parseIngredientLine('2 granaattiomenaa'), { name: 'granaattiomenaa', qty: '2' });
  eq(S.parseIngredientLine('2 x 200 g härän ulkofilee'), { name: 'härän ulkofilee', qty: '2 x 200 g' });
  eq(S.parseIngredientLine('- 1 rkl voita'), { name: 'voita', qty: '1 rkl' });
  eq(S.parseIngredientLine('• suolaa ja pippuria'), { name: 'suolaa ja pippuria', qty: '' });
  eq(S.parseIngredientLine('1/2 tl suolaa'), { name: 'suolaa', qty: '1/2 tl' });
  eq(S.parseIngredientLine('1 1/2 dl kermaa'), { name: 'kermaa', qty: '1 1/2 dl' });
  eq(S.parseIngredientLine('2–3 valkosipulinkynttä'), { name: 'valkosipulinkynttä', qty: '2–3' });
  eq(S.parseIngredientLine('1 tlk (400 g) tomaattimurskaa'), { name: 'tomaattimurskaa', qty: '1 tlk (400 g)' });
  eq(S.parseIngredientLine('1 pussi (400 g/7 dl) sarvimakaronia'), { name: 'sarvimakaronia', qty: '1 pussi (400 g/7 dl)' });
  eq(S.parseIngredientLine('2 dl (1 prk) ruokakermaa'), { name: 'ruokakermaa', qty: '2 dl (1 prk)' });
  eq(S.parseIngredientLine('1 (120 g) tomaatti'), { name: 'tomaatti', qty: '1 (120 g)' });
  eq(S.parseIngredientLine(S.ingredientLine({ name: 'ruokakermaa', qty: '2 dl (1 prk)' })), { name: 'ruokakermaa', qty: '2 dl (1 prk)' });
  eq(S.parseIngredientLine('inkivääri, pala'), { name: 'inkivääri', qty: 'pala' });
  eq(S.parseIngredientLine('   '), null);
  eq(S.parseIngredientLine('2 dl vettä'), { name: 'vettä', qty: '2 dl' });
  eq(S.parseIngredientLine('3 kananmunaa'), { name: 'kananmunaa', qty: '3' });
});

t('ingredientLine round trip', () => {
  for (const g of [{ name: 'lohifilee', qty: '400 g' }, { name: 'inkivääri', qty: 'pala' }, { name: 'härän ulkofilee', qty: '2 x 200 g' }, { name: 'tilli', qty: '1 ruukku' }, { name: 'sipuli', qty: '1 kpl' }, { name: 'oregano', qty: '' }, { name: 'selleri', qty: '2 varsi' }, { name: 'valkosipuli', qty: '2 kynttä' }]) {
    eq(S.parseIngredientLine(S.ingredientLine(g)), g, JSON.stringify(g));
  }
  eq(S.ingredientLine({ name: 'lohifilee', qty: '400 g' }), '400 g lohifilee');
  eq(S.ingredientLine({ name: 'inkivääri', qty: 'pala' }), 'inkivääri, pala');
});

t('sameProduct & atHome', () => {
  assert(S.sameProduct('voita', 'voi')); assert(S.sameProduct('Maito', 'maitoa')); assert(S.sameProduct('perunoita', 'peruna'));
  assert(S.sameProduct('kananmunat', 'kananmuna')); assert(S.sameProduct('lohta', 'lohi'));
  assert(!S.sameProduct('kookosmaito', 'maito')); assert(!S.sameProduct('jauheliha', 'jauho')); assert(!S.sameProduct('maito', 'maissi'));
  assert(!S.sameProduct('juustoraaste', 'juusto')); assert(!S.sameProduct('punasipuli', 'sipuli'));
  const s = S.newState();
  for (const nm of ['peruna', 'maito', 'voi', 'kananmunat', 'vehnäjauho', 'suola']) S.applyOp(s, { type: 'pantryAdd', name: nm });
  assert(S.atHome(s, 'Jauhoinen peruna')); assert(S.atHome(s, 'perunoita')); assert(S.atHome(s, 'Maito')); assert(S.atHome(s, 'voita'));
  assert(S.atHome(s, 'kananmuna')); assert(S.atHome(s, 'Vehnäjauho')); assert(S.atHome(s, 'suolaa'));
  assert(!S.atHome(s, 'kookosmaito')); assert(!S.atHome(s, 'jauheliha')); assert(!S.atHome(s, 'voileipäkeksi')); assert(!S.atHome(s, 'bataatti')); assert(!S.atHome(s, ''));
});

t('guessCat', () => {
  const c = n => S.guessCat(n, {});
  eq(c('Kookosmaito'), 'Kuivatuotteet'); eq(c('Maito'), 'Maito, juusto ja munat'); eq(c('Tomaattimurska'), 'Kuivatuotteet');
  eq(c('Kirsikkatomaatti'), 'Hedelmät ja vihannekset'); eq(c('Pakastepinaatti'), 'Pakasteet'); eq(c('Kalaliemikuutio'), 'Kuivatuotteet');
  eq(c('Lasagnelevyt'), 'Kuivatuotteet'); eq(c('Härän ulkofilee'), 'Liha ja kala'); eq(c('Porsaanfilee'), 'Liha ja kala');
  eq(c('Jauhoinen peruna'), 'Hedelmät ja vihannekset'); eq(c('Naan-leipä'), 'Leipä'); eq(c('Halloumi'), 'Maito, juusto ja munat');
  eq(c('WC-paperi'), 'Koti ja hygienia'); eq(c('Jotain outoa'), 'Muut'); eq(c('Kananmuna'), 'Maito, juusto ja munat');
  eq(c('Pizzakastike'), 'Kuivatuotteet'); eq(c('Makea chilikastike'), 'Kuivatuotteet'); eq(c('Lohifilee'), 'Liha ja kala');
  eq(S.guessCat('Maito', { maito: { cat: 'Juomat' } }), 'Juomat');
  eq(c('Appelsiinimehua'), 'Juomat'); eq(c('Mansikkahillo'), 'Kuivatuotteet'); eq(c('Suklaajäätelö'), 'Pakasteet'); eq(c('Maitosuklaa'), 'Herkut');
  eq(c('Broilerin fileesuikale'), 'Liha ja kala'); eq(c('Mozzarellaraaste'), 'Maito, juusto ja munat'); eq(c('Salaattisekoitus'), 'Hedelmät ja vihannekset');
  eq(c('Hammastahna'), 'Koti ja hygienia'); eq(c('Kahvimaito'), 'Maito, juusto ja munat'); eq(c('Ananaspala'), 'Kuivatuotteet'); eq(c('Wokkivihannekset'), 'Hedelmät ja vihannekset');
  eq(c('Kalapuikot'), 'Pakasteet'); eq(c('Perunalastut'), 'Herkut'); eq(c('Puolukkasurvos'), 'Kuivatuotteet'); eq(c('Granaattiomena'), 'Hedelmät ja vihannekset');
});

t('priceGuess', () => {
  eq(S.priceGuess('Tomaattimurska', '5 tlk'), 3.95); eq(S.priceGuess('Kookosmaito', '1 tlk'), 1.49); eq(S.priceGuess('Maito', ''), 1.15);
  eq(S.priceGuess('Kananmuna', '6 kpl'), 2.69); eq(S.priceGuess('Paprika', '2 kpl'), 2.58); eq(S.priceGuess('Härän ulkofilee', '2 x 200 g'), 15.99);
  eq(S.priceGuess('Ihmevempain', ''), null); eq(S.priceGuess('Juustokumina', ''), 1.79);
  eq(S.priceGuess('Appelsiinimehua', '2 l'), 1.49); eq(S.priceGuess('Lohifilee', '400 g'), 9.99); eq(S.priceGuess('Jauhoinen peruna', '800 g'), 1.19);
  eq(S.priceGuess('Kalaliemikuutio', '1 kpl'), 1.49); eq(S.priceGuess('Naudan jauheliha', '400 g'), 4.49);
});

t('recipeKind & icon', () => {
  const r = (name, ...ings) => ({ name, ingredients: ings.map(n => ({ name: n, qty: '' })) });
  eq(S.recipeKind(r('Lohikeitto', 'lohifilee', 'peruna')), 'Kala');
  eq(S.recipeKind(r('Shakshuka', 'kananmuna', 'tomaattimurska')), 'Kasvis');
  eq(S.recipeKind(r('Wokki', 'broilerin fileesuikale')), 'Kana');
  eq(S.recipeKind(r('Lasagne', 'naudan jauheliha')), 'Liha');
  eq(S.recipeKind(r('Kasviskeitto', 'kanaliemikuutio', 'porkkana')), 'Kasvis');
  eq(S.recipeKind(r('Curry', 'kikherne', 'kookosmaito')), 'Kasvis');
  eq(S.recipeIcon(r('Lohikeitto', 'lohi')), 'soup'); eq(S.recipeIcon(r('Kotipizza')), 'pizza'); eq(S.recipeIcon(r('Uunilohi', 'lohi')), 'fish');
  eq(S.stepsOf('1. Kuori perunat.\n2) Keitä.\n\n- Tarjoa'), ['Kuori perunat.', 'Keitä.', 'Tarjoa']);
});

t('parseRecipeText', () => {
  const a = S.parseRecipeText(`Helppo uunilohi
Annosmäärä 4 annosta
Valmistusaika 30–60 min
Ainekset
4 annosta
n. 4,23 € per annos
600 g 600 g kirjolohifileetä
¾ tl ¾ tl suolaa
1 tlk (2 dl) 1 tlk (2 dl) ruokakermaa
tilliä
Valmistus
Valmistusaika: 30–60 min
1. Pyyhi kala talouspaperilla ja nosta uunivuokaan.
2. Kaada kerma vuokaan kalan päälle.
3. Paista 175-asteisen uunin keskitasolla noin 30 minuuttia.
Vinkki
Kokeile myös siikaa.`);
  eq(a.name, 'Helppo uunilohi'); eq(a.servings, 4); eq(a.time, 60);   // aikaväli 30–60 min → yläraja
  eq(a.ingredients, [{ name: 'kirjolohifileetä', qty: '600 g' }, { name: 'suolaa', qty: '¾ tl' }, { name: 'ruokakermaa', qty: '1 tlk (2 dl)' }, { name: 'tilliä', qty: '' }]);
  eq(a.instructions, 'Pyyhi kala talouspaperilla ja nosta uunivuokaan.\nKaada kerma vuokaan kalan päälle.\nPaista 175-asteisen uunin keskitasolla noin 30 minuuttia.');
  const b = S.parseRecipeText('Mummon lihapullat\n400 g jauhelihaa\n1 dl korppujauhoja\n1 kananmuna\nSekoita ainekset taikinaksi ja anna turvota hetki.\nPyöritä pulliksi ja paista uunissa 225 asteessa 15 min.');
  eq(b.name, 'Mummon lihapullat'); eq(b.ingredients.length, 3); eq(b.instructions.split('\n').length, 2); eq(b.servings, 2); eq(b.time, 15);
  const c = S.parseRecipeText('Makaronilaatikko\n1 h 15 min\nAinesosat\n400 g makaronia\nOhjeet\nVaihe 1 Keitä makaronit.\n2. Vaihe 2 Ruskista jauheliha.');
  eq(c.time, 75); eq(c.instructions, 'Keitä makaronit.\nRuskista jauheliha.');
  eq(S.parseRecipeText('   '), null); eq(S.parseRecipeText('Pelkkä otsikko'), null);
});

t('migraatio v1 → v2', () => {
  const fav = (name, count, pinned) => ({ name, cat: 'Muut', count, price: null, pinned: !!pinned });
  const v1 = { version: 7, items: [{ id: 'a', name: 'Maito', qty: '', cat: 'Muut', done: false }], mealHistory: ['Lohikeitto'],
    favorites: { kahvia: fav('Kahvia', 1), lohifilee: fav('Lohifilee', 1), halloumi: fav('Halloumi', 3), maito: fav('Maito', 1, true) },
    meals: { ma: [{ id: 'm1', name: 'Lohikeitto ja ruisleipä', ingredients: [{ name: 'lohifilee', qty: '400 g' }] }], ti: [], ke: [], to: [], pe: [],
      la: [{ id: 'm2', name: 'Lounas: halloumi-bataattisalaatti', ingredients: [{ name: 'halloumi', qty: '1 pkt' }] }, { id: 'm3', name: 'Härän ulkofileepihvit', ingredients: [] }],
      su: [{ id: 'm4', name: 'Brunssi: shakshuka ja paahtoleipä', ingredients: [] }, { id: 'm5', name: 'Lohikeitto ja ruisleipä', ingredients: [] }] },
    stores: [{ id: 'oletus', name: 'Oletusjärjestys', order: S.DEFAULT_CATS.slice() }], storeId: 'oletus', budget: 150, purchases: [], pantry: { suola: { name: 'Suola' } } };
  assert(S.migrate(v1, '2026-12-09'));
  eq(v1.schema, 2); eq(v1.meals, undefined); eq(v1.version, 7);
  eq(Object.keys(v1.plan).sort(), ['2026-12-07', '2026-12-12', '2026-12-13']);
  eq(Object.keys(v1.recipes).length, 4);
  const sat = v1.plan['2026-12-12'];
  eq(sat.map(m => [m.slot, m.name]), [['Lounas', 'Halloumi-bataattisalaatti'], ['', 'Härän ulkofileepihvit']]);
  eq(v1.plan['2026-12-13'].map(m => m.slot), ['Brunssi', '']);
  eq(v1.plan['2026-12-07'][0].recipeId, v1.plan['2026-12-13'][1].recipeId);
  eq(v1.recipes[v1.plan['2026-12-07'][0].recipeId].ingredients, [{ name: 'lohifilee', qty: '400 g' }]);
  eq(v1.pantry.suola.name, 'Suola'); eq(v1.items.length, 1); eq(v1.settings.weekendMeals, 2); eq(v1.settings.people, 2);
  eq([v1.favorites.kahvia.count, v1.favorites.lohifilee.count, v1.favorites.halloumi.count, v1.favorites.maito.count], [1, 0, 3, 1], 'resepteistä kertyneet kertaostokset nollattu');
  assert(!S.migrate(v1, '2026-12-09'), 'toinen ajo ei muuta mitään');
  const old = S.newState(); old.plan['2025-01-01'] = [{ id: 'x', name: 'Vanha' }]; old.plan['2026-12-01'] = [{ id: 'y', name: 'Uusi' }];
  assert(S.migrate(old, '2026-12-09')); eq(Object.keys(old.plan), ['2026-12-01']);
});

t('operaatiot: lista', () => {
  const s = S.newState();
  S.applyOp(s, { type: 'add', item: { id: 'a', name: 'Maito', qty: '2 l', cat: 'Maito, juusto ja munat', by: 'A' }, at: 1000 });
  S.applyOp(s, { type: 'add', item: { id: 'a', name: 'Maito' } });
  S.applyOp(s, { type: 'add', item: { id: 'b', name: 'Lohi', cat: 'Liha ja kala' }, noCount: true });
  eq(s.items.length, 2); eq(s.favorites.maito.count, 1); eq(s.favorites.lohi.count, 0);
  S.applyOp(s, { type: 'update', id: 'a', patch: { done: true, price: '1,29', note: 'laktoositon' }, by: 'B', at: 2000 });
  eq([s.items[0].done, s.items[0].doneAt, s.items[0].doneBy, s.items[0].price, s.items[0].note], [true, 2000, 'B', 1.29, 'laktoositon']);
  eq(s.favorites.maito.price, 1.29);
  const snapshot = JSON.parse(JSON.stringify(s.items));
  S.applyOp(s, { type: 'clearDone', ids: ['a'] }); eq(s.items.map(i => i.id), ['b']);
  S.applyOp(s, { type: 'restoreItems', items: snapshot }); eq(s.items.map(i => i.id).sort(), ['a', 'b']); eq(s.items.find(i => i.id === 'a').done, true);
  S.applyOp(s, { type: 'delete', id: 'b' }); S.applyOp(s, { type: 'clearAll' }); eq(s.items.length, 0);
  S.applyOp(s, { type: 'nonsense' }); S.applyOp(s, null); S.applyOp(s, { type: 'setDay', day: 'ma', meals: [] });
});

t('operaatiot: reseptit ja viikko', () => {
  const s = S.newState();
  S.applyOp(s, { type: 'recipeSave', recipe: { id: 'r1', name: 'Lohikeitto', ingredients: [{ name: 'lohi', qty: '400 g' }, { name: '', qty: 'x' }], instructions: ' Keitä.\r\nTarjoa. ', servings: 4, time: '35', image: 'http://x/y.jpg', source: 'https://esimerkki.fi/r' }, by: 'A', at: 5 });
  const r = s.recipes.r1;
  eq([r.name, r.ingredients.length, r.instructions, r.servings, r.time, r.image, r.source, r.createdAt], ['Lohikeitto', 1, 'Keitä.\nTarjoa.', 4, 35, '', 'https://esimerkki.fi/r', 5]);
  S.applyOp(s, { type: 'recipeSave', recipe: { id: 'r1', image: 'https://kuva.fi/a.jpg"onerror="x', time: '' } }); eq(s.recipes.r1.image, ''); eq(s.recipes.r1.time, null);
  S.applyOp(s, { type: 'recipeSave', recipe: { id: 'r1', image: 'https://kuva.fi/a.jpg' } }); eq(s.recipes.r1.image, 'https://kuva.fi/a.jpg');
  S.applyOp(s, { type: 'planAdd', date: '2026-12-12', meal: { id: 'p1', recipeId: 'r1', slot: 'Päivällinen' } });
  S.applyOp(s, { type: 'planAdd', date: '2026-12-12', meal: { id: 'p2', name: 'Ravintola', slot: 'Lounas' } });
  S.applyOp(s, { type: 'planAdd', date: '2026-12-12', meal: { id: 'p2', name: 'Tupla' } });
  S.applyOp(s, { type: 'planAdd', date: 'ma', meal: { id: 'p3', name: 'Huono päivä' } });
  eq(s.plan['2026-12-12'].map(m => m.id), ['p2', 'p1']);
  S.applyOp(s, { type: 'recipeSave', recipe: { id: 'r1', name: 'Kermainen lohikeitto' } }); eq(s.plan['2026-12-12'][1].name, 'Kermainen lohikeitto');
  S.applyOp(s, { type: 'planUpdate', date: '2026-12-12', id: 'p1', patch: { slot: 'Aamiainen', servings: 4 } });
  eq(s.plan['2026-12-12'].map(m => m.id), ['p1', 'p2']); eq(s.plan['2026-12-12'][0].servings, 4);
  S.applyOp(s, { type: 'planListed', entries: [{ date: '2026-12-12', id: 'p1' }], at: 99 }); eq(s.plan['2026-12-12'][0].listedAt, 99);
  S.applyOp(s, { type: 'planMove', date: '2026-12-12', id: 'p1', to: '2026-12-13' });
  eq([s.plan['2026-12-12'].length, s.plan['2026-12-13'].length], [1, 1]);
  eq(S.recipeStats(s, 'r1', '2026-12-13'), { count: 1, last: '2026-12-13', next: null });
  eq(S.recipeStats(s, 'r1', '2026-12-10'), { count: 0, last: null, next: '2026-12-13' });
  S.applyOp(s, { type: 'planDelete', date: '2026-12-12', id: 'p2' }); eq(s.plan['2026-12-12'], undefined);
  const saved = JSON.parse(JSON.stringify(s.recipes.r1));
  S.applyOp(s, { type: 'recipeDelete', id: 'r1' }); eq(s.recipes.r1, undefined); eq(s.plan['2026-12-13'][0].name, 'Kermainen lohikeitto');
  S.applyOp(s, { type: 'recipeSave', recipe: saved }); eq(s.recipes.r1.ingredients, saved.ingredients); eq(s.plan['2026-12-13'][0].recipeId, 'r1');
  S.applyOp(s, { type: 'recipeDelete', id: 'r1' });
  S.applyOp(s, { type: 'planClear', dates: ['2026-12-13'] }); eq(s.plan, {});
  S.applyOp(s, { type: 'settings', patch: { weekdayMeals: 2, weekendMeals: 9, people: 4 } }); eq(s.settings, { weekdayMeals: 2, weekendMeals: 2, people: 4 });
  S.applyOp(s, { type: 'settings', patch: { people: 0 } }); eq(s.settings.people, 4);
  S.applyOp(s, { type: 'purchase', amount: '42,50', by: 'A', date: 'd1', store: 'Lidl', n: 12 }); S.applyOp(s, { type: 'purchase', amount: 1, date: 'd1' });
  eq(s.purchases, [{ date: 'd1', amount: 42.5, by: 'A', store: 'Lidl', n: 12 }]);
});

console.log(process.exitCode ? 'VIRHEITÄ' : `OK – ${n} testiryhmää läpi`);
