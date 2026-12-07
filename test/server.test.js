// Palvelintestit: node test/server.test.js  (käynnistää palvelimen väliaikaiseen kansioon)
'use strict';
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib');
const { spawn } = require('child_process');

const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kl-test-'));
const PORT = 18000 + Math.floor(Math.random() * 1000);
const BASE = 'http://127.0.0.1:' + PORT;
process.env.DATA_DIR = DATA;
const srv = require('../server.js');   // vain apufunktiot; palvelin käynnistetään erikseen

const V1_KEY = 'aaaaaaaaaaaaaaaaaaaaaaaa';
fs.writeFileSync(path.join(DATA, V1_KEY + '.json'), JSON.stringify({
  version: 12, items: [{ id: 'i1', name: 'Maito', qty: '1 l', cat: 'Maito, juusto ja munat', done: false, by: 'Anssi' }],
  favorites: { maito: { name: 'Maito', cat: 'Maito, juusto ja munat', count: 3, price: 1.15, pinned: true } },
  meals: { ma: [{ id: 'm1', name: 'Lohikeitto ja ruisleipä', ingredients: [{ name: 'lohifilee', qty: '400 g' }, { name: 'peruna', qty: '600 g' }] }], ti: [], ke: [], to: [], pe: [],
    la: [{ id: 'm2', name: 'Lounas: halloumi-bataattisalaatti', ingredients: [{ name: 'halloumi', qty: '1 pkt' }] }], su: [] },
  mealHistory: ['Lohikeitto ja ruisleipä'], stores: [{ id: 'oletus', name: 'Oletusjärjestys', order: ['Leipä', 'Muut'] }], storeId: 'oletus',
  budget: 120, purchases: [{ date: '2026-12-01T10:00:00Z', amount: 40, by: 'Anssi' }], pantry: { suola: { name: 'Suola', addedAt: 1 } }
}));

const api = async (p, { key, method = 'GET', body, headers = {} } = {}) => {
  const r = await fetch(BASE + p, { method, headers: Object.assign(key ? { 'x-key': key } : {}, body ? { 'content-type': 'application/json' } : {}, headers), body: body ? JSON.stringify(body) : undefined });
  let j = null; try { j = await r.json(); } catch (e) { /* ei JSONia */ }
  return { status: r.status, j, headers: r.headers };
};
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: Object.assign({}, process.env, { PORT: String(PORT), DATA_DIR: DATA, MAX_HOUSEHOLDS: '3', ANTHROPIC_API_KEY: '' }), stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(r => child.stdout.once('data', r));
  let n = 0;
  const t = async (name, fn) => { try { await fn(); n++; } catch (e) { console.error('✗ ' + name + '\n  ' + (e.stack || e.message)); process.exitCode = 1; } };
  let key;

  await t('staattiset tiedostot, versiointi ja otsakkeet', async () => {
    const r = await fetch(BASE + '/');
    const html = await r.text();
    assert.strictEqual(r.status, 200);
    assert(/content-security-policy/i.test([...r.headers.keys()].join(',')));
    assert.strictEqual(r.headers.get('referrer-policy'), 'no-referrer');
    assert(!html.includes('__BUILD__'), 'build-tunniste korvattu');
    const build = html.match(/name="build" content="([0-9a-f]{10})"/)[1];
    const page = await fetch(BASE + '/k/' + V1_KEY); assert.strictEqual(page.status, 200); assert((await page.text()).includes('<div id="app">'));
    const js = await fetch(BASE + '/shared.js?v=' + build); assert(/immutable/.test(js.headers.get('cache-control')));
    const etag = js.headers.get('etag');
    const again = await fetch(BASE + '/shared.js?v=' + build, { headers: { 'if-none-match': etag } }); assert.strictEqual(again.status, 304);
    assert.strictEqual((await fetch(BASE + '/puuttuu.png')).status, 404);
    assert.strictEqual((await fetch(BASE + '/../server.js')).status, 404);
    const robots = await fetch(BASE + '/robots.txt'); assert(/Disallow: \//.test(await robots.text()));
    const h = await api('/healthz'); assert.strictEqual(h.j.build, build);
  });

  await t('kotitalouden luonti ja raja', async () => {
    const r = await api('/api/household', { method: 'POST' });
    assert.strictEqual(r.status, 200); key = r.j.key; assert(/^[a-z0-9]{24}$/.test(key));
    const st = await api('/api/state', { key }); assert.strictEqual(st.j.state.schema, 2); assert.strictEqual(st.j.ai, false);
    assert.strictEqual((await api('/api/state', { key: 'x' })).status, 401);
    assert.strictEqual((await api('/api/state', { key: 'b'.repeat(24) })).status, 404);
    assert.strictEqual((await api('/api/household', { method: 'POST' })).status, 200);   // 3. kotitalous (v1 + 2)
    assert.strictEqual((await api('/api/household', { method: 'POST' })).status, 403);   // raja täynnä
  });

  await t('operaatiot ja muuttumaton tila', async () => {
    const r = await api('/api/ops', { key, method: 'POST', body: { ops: [
      { type: 'add', item: { id: 'a', name: 'Kahvi', cat: 'Kuivatuotteet', by: 'T' } },
      { type: 'recipeSave', recipe: { id: 'r1', name: 'Puuro', ingredients: [{ name: 'kaurahiutale', qty: '2 dl' }], instructions: 'Keitä.' } },
      { type: 'planAdd', date: '2026-12-08', meal: { id: 'p1', recipeId: 'r1', slot: 'Aamiainen' } },
      { type: 'tuntematon' }, null
    ] } });
    assert.strictEqual(r.status, 200); assert.strictEqual(r.j.state.items.length, 1); assert.strictEqual(r.j.state.plan['2026-12-08'][0].name, 'Puuro');
    const u = await api('/api/state?since=' + r.j.version, { key }); assert.strictEqual(u.j.unchanged, true);
    const onDisk = JSON.parse(fs.readFileSync(path.join(DATA, key + '.json'), 'utf8')); assert.strictEqual(onDisk.version, r.j.version, 'tallennettu heti levylle');
  });

  await t('pitkä kysely herää toisen muutokseen', async () => {
    const v = (await api('/api/state', { key })).j.version;
    const t0 = Date.now();
    const waiting = api('/api/state?since=' + v + '&wait=1', { key });
    await sleep(300);
    await api('/api/ops', { key, method: 'POST', body: { ops: [{ type: 'add', item: { id: 'b', name: 'Tee' } }] } });
    const got = await waiting;
    assert(Date.now() - t0 < 3000, 'heräsi nopeasti'); assert.strictEqual(got.j.version, v + 1); assert.strictEqual(got.j.state.items.length, 2);
    // keskeytetty odotus ei kaada palvelinta
    const ac = new AbortController();
    const p = fetch(BASE + '/api/state?since=' + (v + 1) + '&wait=1', { headers: { 'x-key': key }, signal: ac.signal }).catch(() => 'aborted');
    await sleep(150); ac.abort(); assert.strictEqual(await p, 'aborted');
    await api('/api/ops', { key, method: 'POST', body: { ops: [{ type: 'delete', id: 'b' }] } });
    assert.strictEqual((await api('/healthz')).status, 200);
  });

  await t('gzip isoille vastauksille', async () => {
    const big = Array.from({ length: 40 }, (_, i) => ({ type: 'add', item: { id: 'g' + i, name: 'Tuote ' + i, note: 'x'.repeat(60) } }));
    await api('/api/ops', { key, method: 'POST', body: { ops: big } });
    const raw = await new Promise((resolve, reject) => {
      require('http').get(BASE + '/api/state', { headers: { 'x-key': key, 'accept-encoding': 'gzip' } }, res => {
        const ch = []; res.on('data', c => ch.push(c)); res.on('end', () => resolve({ enc: res.headers['content-encoding'], buf: Buffer.concat(ch) }));
      }).on('error', reject);
    });
    assert.strictEqual(raw.enc, 'gzip'); assert.strictEqual(JSON.parse(zlib.gunzipSync(raw.buf)).state.items.length, 41);
    await api('/api/ops', { key, method: 'POST', body: { ops: [{ type: 'clearAll' }] } });
  });

  await t('v1-tallennus päivittyy ja varmuuskopioituu', async () => {
    const r = await api('/api/state', { key: V1_KEY });
    const s = r.j.state;
    assert.strictEqual(s.schema, 2); assert.strictEqual(s.version, 13); assert.strictEqual(s.meals, undefined);
    assert.strictEqual(Object.keys(s.recipes).length, 2); assert.strictEqual(s.items[0].name, 'Maito'); assert.strictEqual(s.budget, 120);
    assert.strictEqual(s.favorites.maito.pinned, true); assert.strictEqual(s.pantry.suola.name, 'Suola'); assert.strictEqual(s.purchases.length, 1);
    const dates = Object.keys(s.plan).sort(); assert.strictEqual(dates.length, 2);
    assert.deepStrictEqual(s.plan[dates[1]].map(m => [m.slot, m.name]), [['Lounas', 'Halloumi-bataattisalaatti']]);
    const bak = JSON.parse(fs.readFileSync(path.join(DATA, 'backup', V1_KEY + '.v1.json'), 'utf8')); assert(bak.meals && !bak.schema, 'alkuperäinen tallessa');
    assert.strictEqual(JSON.parse(fs.readFileSync(path.join(DATA, V1_KEY + '.json'), 'utf8')).schema, 2);
  });

  await t('Claude-päätepisteet ilman avainta', async () => {
    for (const p of ['/api/suggest', '/api/recipe-ai']) assert.strictEqual((await api(p, { key, method: 'POST', body: {} })).status, 503);
    assert.strictEqual((await api('/api/prices', { key, method: 'POST', body: { names: ['Maito'] } })).status, 503);
    assert.strictEqual((await api('/api/nope', { key, method: 'POST', body: {} })).status, 404);
  });

  await t('tuonti: vain julkiset https-osoitteet', async () => {
    for (const u of ['http://example.com/r', 'https://127.0.0.1/x', 'https://localhost/x', 'https://2130706433/', 'https://[::1]/', 'https://intra.local/x', 'https://user:pw@example.com/', 'https://example.com:8443/', 'ftp://example.com', 'roskaa', 'https://169.254.169.254/latest/meta-data']) {
      assert.throws(() => srv.checkPublicUrl(u), /tuonti|kelpaa/, u);
    }
    assert.strictEqual(srv.checkPublicUrl('https://www.k-ruoka.fi/reseptit/lohikeitto').hostname, 'www.k-ruoka.fi');
    for (const ip of ['10.0.0.1', '127.0.0.1', '169.254.169.254', '172.16.5.5', '192.168.1.1', '100.64.0.1', '0.0.0.0', '224.0.0.1', 'abc']) assert(srv.isBlockedIPv4(ip), ip);
    for (const ip of ['8.8.8.8', '104.18.1.1', '172.32.0.1', '193.166.3.2']) assert(!srv.isBlockedIPv4(ip), ip);
    const r = await api('/api/import', { key, method: 'POST', body: { url: 'https://127.0.0.1/x' } }); assert.strictEqual(r.status, 400);
  });

  await t('reseptin poiminta JSON-LD:stä', async () => {
    const html = `<html><head><script type="application/ld+json">{"@context":"https://schema.org","@type":"WebSite","name":"Sivu"}</script>
      <script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"BreadcrumbList"},{"@type":["Recipe","Thing"],"name":"Kermainen lohikeitto &amp; tilli",
      "recipeYield":["4","4 annosta"],"totalTime":"PT1H15M","image":{"@type":"ImageObject","url":"/kuvat/lohikeitto.jpg"},
      "recipeIngredient":["400 g lohifileetä","1 l vettä","2 dl ruokakermaa","<b>1 rkl</b> voita","tilliä","1 1/2 tl suolaa"],
      "recipeInstructions":[{"@type":"HowToSection","name":"Keitto","itemListElement":[{"@type":"HowToStep","text":"Kuori ja kuutioi perunat."},{"@type":"HowToStep","text":"<p>Keitä 15 min.</p><p>Lisää lohi.</p>"}]},{"@type":"HowToStep","text":"Tarjoa ruisleiv&auml;n kanssa."}]}]}</script></head></html>`;
    const r = srv.extractRecipe(html, 'https://esimerkki.fi/reseptit/lohikeitto');
    assert.strictEqual(r.name, 'Kermainen lohikeitto & tilli'); assert.strictEqual(r.servings, 4); assert.strictEqual(r.time, 75);
    assert.strictEqual(r.image, 'https://esimerkki.fi/kuvat/lohikeitto.jpg'); assert.strictEqual(r.source, 'https://esimerkki.fi/reseptit/lohikeitto');
    assert.deepStrictEqual(r.ingredients, [{ name: 'lohifileetä', qty: '400 g' }, { name: 'vettä', qty: '1 l' }, { name: 'ruokakermaa', qty: '2 dl' }, { name: 'voita', qty: '1 rkl' }, { name: 'tilliä', qty: '' }, { name: 'suolaa', qty: '1 1/2 tl' }]);
    assert.strictEqual(r.instructions, 'Keitto:\nKuori ja kuutioi perunat.\nKeitä 15 min.\nLisää lohi.\nTarjoa ruisleivän kanssa.');
    const plain = srv.extractRecipe('<script type="application/ld+json">{"@type":"Recipe","name":"Puuro","recipeYield":2,"cookTime":"PT10M","prepTime":"PT5M","image":"http://x.fi/a.jpg","recipeIngredient":["2 dl kaurahiutaleita"],"recipeInstructions":"Keitä.\\nNauti."}</script>', 'https://x.fi/p');
    assert.deepStrictEqual([plain.servings, plain.time, plain.image, plain.instructions], [2, 15, '', 'Keitä.\nNauti.']);
    assert.strictEqual(srv.extractRecipe('<html><script type="application/ld+json">{rikki</script></html>', 'https://x.fi'), null);
    assert.strictEqual(srv.isoMinutes('P1DT2H'), 1560); assert.strictEqual(srv.isoMinutes('höpö'), 0);
  });

  child.kill();
  fs.rmSync(DATA, { recursive: true, force: true });
  console.log(process.exitCode ? 'VIRHEITÄ' : `OK – ${n} testiryhmää läpi`);
  process.exit(process.exitCode || 0);
})();
