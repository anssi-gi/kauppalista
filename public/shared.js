// Yhteinen logiikka palvelimelle ja selaimelle: tila, muutosoperaatiot, päivämäärät, määrät.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Shared = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SCHEMA = 2;
  const DAYS = ['ma', 'ti', 'ke', 'to', 'pe', 'la', 'su'];
  const DAY_NAMES = ['Maanantai', 'Tiistai', 'Keskiviikko', 'Torstai', 'Perjantai', 'Lauantai', 'Sunnuntai'];
  const SLOTS = ['Aamiainen', 'Brunssi', 'Lounas', 'Päivällinen', 'Iltapala'];
  const SLOT_RANK = { Aamiainen: 0, Brunssi: 1, Lounas: 2, '': 3, 'Päivällinen': 3, Iltapala: 4 };
  const DEFAULT_CATS = [
    'Hedelmät ja vihannekset', 'Leipä', 'Liha ja kala', 'Maito, juusto ja munat',
    'Valmisruoat', 'Kuivatuotteet', 'Pakasteet', 'Juomat', 'Herkut',
    'Koti ja hygienia', 'Muut'
  ];

  const uid = () => (globalThis.crypto && crypto.randomUUID) ? crypto.randomUUID()
    : Date.now().toString(36) + Math.random().toString(36).slice(2);
  const str = (v, n = 80) => String(v ?? '').trim().slice(0, n);
  const num = v => {
    if (v === null || v === undefined || v === '') return null;
    const t = String(v).replace(',', '.').replace(/[^\d.\-]/g, '');
    if (!t) return null;
    const x = Number(t);
    return Number.isFinite(x) && x >= 0 ? Math.round(x * 100) / 100 : null;
  };
  const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  // Tunnisteet päätyvät HTML-attribuutteihin: vain turvalliset merkit
  const cleanId = v => str(v, 40).replace(/[^A-Za-z0-9_-]/g, '');

  // ---------- Päivämäärät (ISO-merkkijonot VVVV-KK-PP, laskenta UTC:ssä) ----------
  const pad = n => String(n).padStart(2, '0');
  const parseISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
  const fmtISO = dt => dt.getUTCFullYear() + '-' + pad(dt.getUTCMonth() + 1) + '-' + pad(dt.getUTCDate());
  const isISODate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(parseISO(s));
  const localISO = (d = new Date()) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  // Palvelimella (UTC) käytetään Suomen aikaa
  function helsinkiISO(d = new Date()) {
    try {
      const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Helsinki', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
      if (isISODate(p)) return p;
    } catch (e) { /* ei aikavyöhyketietoa */ }
    return localISO(d);
  }
  const addDays = (iso, n) => { const d = parseISO(iso); d.setUTCDate(d.getUTCDate() + n); return fmtISO(d); };
  const weekdayIdx = iso => (parseISO(iso).getUTCDay() + 6) % 7; // 0 = ma
  const mondayOf = iso => addDays(iso, -weekdayIdx(iso));
  const daysBetween = (a, b) => Math.round((parseISO(b) - parseISO(a)) / 864e5);
  function weekNumber(iso) {
    const d = parseISO(iso); d.setUTCDate(d.getUTCDate() - weekdayIdx(iso) + 3);
    const first = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
    first.setUTCDate(first.getUTCDate() - ((first.getUTCDay() + 6) % 7) + 3);
    return 1 + Math.round((d - first) / (7 * 864e5));
  }
  const fmtDay = iso => { const d = parseISO(iso); return d.getUTCDate() + '.' + (d.getUTCMonth() + 1) + '.'; };

  // ---------- Määrät ----------
  const UNIT_ALIASES = {
    kpl: 'kpl', kappale: 'kpl', kappaletta: 'kpl',
    g: 'g', gramma: 'g', grammaa: 'g', kg: 'kg', kilo: 'kg', kiloa: 'kg',
    l: 'l', litra: 'l', litraa: 'l', dl: 'dl', cl: 'cl', ml: 'ml',
    rkl: 'rkl', tl: 'tl', mm: 'mm',
    tlk: 'tlk', 'tölkki': 'tlk', 'tölkkiä': 'tlk',
    prk: 'prk', purkki: 'prk', purkkia: 'prk',
    pkt: 'pkt', pak: 'pkt', paketti: 'pkt', pakettia: 'pkt',
    pss: 'pss', ps: 'pss', pussi: 'pss', pussia: 'pss',
    rs: 'rs', rasia: 'rs', rasiaa: 'rs',
    plo: 'plo', pullo: 'plo', pulloa: 'plo',
    ruukku: 'ruukku', ruukkua: 'ruukku',
    nippu: 'nippu', nippua: 'nippu',
    kynsi: 'kynttä', 'kynttä': 'kynttä',
    pala: 'pala', palaa: 'pala',
    viipale: 'viipaletta', viipaletta: 'viipaletta',
    levy: 'levyä', 'levyä': 'levyä',
    oksa: 'oksaa', oksaa: 'oksaa',
    annos: 'annosta', annosta: 'annosta'
  };
  const UNIT_RE = Object.keys(UNIT_ALIASES).sort((a, b) => b.length - a.length).join('|');
  const MASS = { g: 1, kg: 1000 };
  const VOL = { ml: 1, cl: 10, dl: 100, l: 1000 };
  const FRACS = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 };
  const toN = t => Number(String(t).replace(',', '.'));

  // Lukee merkkijonon alusta luvun: "1 1/2", "1/2", "½", "1,5", "2–3" (väli → yläraja). Palauttaa [luku, loppuosa] tai null.
  function leadNum(s) {
    s = String(s || '').trim();
    let m;
    if ((m = s.match(/^(\d+)\s+(\d+)\/(\d+)(.*)$/)) && +m[3]) return [(+m[1]) + (+m[2]) / (+m[3]), m[4]];
    if ((m = s.match(/^(\d+)\/(\d+)(.*)$/)) && +m[2]) return [(+m[1]) / (+m[2]), m[3]];
    if ((m = s.match(/^(\d+)?\s*([½¼¾⅓⅔])(.*)$/))) return [(+(m[1] || 0)) + FRACS[m[2]], m[3]];
    if ((m = s.match(/^(\d+(?:[.,]\d+)?)\s*[-–]\s*(\d+(?:[.,]\d+)?)(.*)$/))) return [toN(m[2]), m[3]];
    if ((m = s.match(/^(\d+(?:[.,]\d+)?)(.*)$/))) return [toN(m[1]), m[2]];
    return null;
  }
  function fmtNum(n) {
    const r = n >= 100 ? Math.round(n) : n >= 10 ? Math.round(n * 10) / 10 : Math.round(n * 100) / 100;
    return String(r).replace('.', ',');
  }
  // "2 x 200 g" → {n: 400, unit: 'g'}; tuntematon muoto → null
  function parseQty(q) {
    const s = String(q || '').trim().toLowerCase();
    if (!s) return null;
    const r = leadNum(s); if (!r) return null;
    let n = r[0], rest = r[1].trim();
    const mul = rest.match(/^[x×*]\s*(.*)$/);
    if (mul) { const r2 = leadNum(mul[1]); if (!r2) return null; n *= r2[0]; rest = r2[1].trim(); }
    rest = rest.replace(/\s*\([^)]*\)\s*$/, '');     // "2 dl (1 prk)" lasketaan desilitroina
    if (!rest) return { n, unit: 'kpl' };
    const um = rest.match(new RegExp('^(' + UNIT_RE + ')\\.?$'));
    return um ? { n, unit: UNIT_ALIASES[um[1]] } : null;
  }
  // Summaa määrät: sama yksikkö yhteen, g+kg ja ml+dl+l yhteen, muut tekstinä peräkkäin.
  function sumQtys(list) {
    const src = (list || []).map(q => String(q || '').trim()).filter(Boolean);
    if (src.length <= 1) return src[0] || '';
    let g = 0, ml = 0, hasG = false, hasMl = false;
    const units = new Map(), texts = new Map();
    for (const s of src) {
      const p = parseQty(s);
      if (!p) { const k = s.toLowerCase(); const t = texts.get(k) || { s, c: 0 }; t.c++; texts.set(k, t); continue; }
      if (p.unit in MASS) { g += p.n * MASS[p.unit]; hasG = true; }
      else if (p.unit in VOL) { ml += p.n * VOL[p.unit]; hasMl = true; }
      else units.set(p.unit, (units.get(p.unit) || 0) + p.n);
    }
    const parts = [];
    for (const [u, n] of units) parts.push(fmtNum(n) + ' ' + u);
    if (hasG) parts.push(g >= 1000 ? fmtNum(g / 1000) + ' kg' : fmtNum(g) + ' g');
    if (hasMl) parts.push(ml >= 1000 ? fmtNum(ml / 1000) + ' l' : ml >= 100 ? fmtNum(ml / 100) + ' dl' : fmtNum(ml) + ' ml');
    for (const t of texts.values()) parts.push(t.c > 1 ? t.c + ' × ' + t.s : t.s);
    return parts.join(' + ');
  }
  // Skaalaa määrän ensimmäisen luvun: ("400 g", 2) → "800 g"; ("2 x 200 g", 2) → "4 x 200 g"
  function scaleQty(q, f) {
    const s = String(q || '').trim();
    if (!s || !f || f === 1) return s;
    const r = leadNum(s); if (!r) return s;
    const rest = r[1];
    return fmtNum(r[0] * f) + (rest && !/^\s/.test(rest) ? ' ' : '') + rest;
  }

  // Ainesosarivi → {name, qty}. Hyväksyy "400 g lohta", "2 sipulia" ja "lohi, 400 g".
  const ING_RE = new RegExp('^((?:\\d+\\s+\\d+/\\d+|\\d+/\\d+|\\d*\\s*[½¼¾⅓⅔]|\\d+(?:[.,]\\d+)?(?:\\s*[-–]\\s*\\d+(?:[.,]\\d+)?)?)(?:\\s*[x×]\\s*\\d+(?:[.,]\\d+)?)?(?:\\s*(?:' + UNIT_RE + ')\\.?(?![a-zåäö]))?)\\s+(.+)$', 'i');
  function parseIngredientLine(line) {
    const s = String(line || '').replace(/^[\s\-–•*·]+/, '').replace(/\s+/g, ' ').trim();
    if (!s) return null;
    if (/^[\d½¼¾⅓⅔]/.test(s)) {
      const m = s.match(ING_RE);
      if (m) {
        // Reseptisivujen "1 pussi (400 g) makaronia": sulkutarkenne kuuluu määrään, ei tuotteen nimeen
        const p = m[2].match(/^(\([^)]{1,24}\))\s+(.+)$/);
        const qty = p ? m[1].trim() + ' ' + p[1] : m[1].trim();
        return { name: (p ? p[2] : m[2]).trim().slice(0, 80), qty: qty.slice(0, 40) };
      }
    }
    const i = s.indexOf(',');
    if (i > 0) return { name: s.slice(0, i).trim().slice(0, 80), qty: s.slice(i + 1).trim().slice(0, 40) };
    return { name: s.slice(0, 80), qty: '' };
  }
  // {name, qty} → muokkausrivi, joka jäsentyy takaisin samaksi
  function ingredientLine(g) {
    if (!g.qty) return g.name;
    const natural = g.qty + ' ' + g.name;
    const p = parseIngredientLine(natural);
    return p && p.name === g.name && p.qty === g.qty ? natural : g.name + ', ' + g.qty;
  }

  // ---------- Tuotteiden tunnistus ----------
  // Sama tuote taivutusmuodosta riippumatta: "voita" ~ "voi", "perunoita" ~ "peruna", mutta "kookosmaito" ≠ "maito".
  function sameWord(word, key) {
    if (word === key) return true;
    let cp = 0; const max = Math.min(word.length, key.length);
    while (cp < max && word[cp] === key[cp]) cp++;
    return cp >= Math.max(3, key.length - 1) && word.length - cp <= 4 && key.length - cp <= 1;
  }
  const words = s => String(s || '').toLowerCase().replace(/[^a-zåäöéü0-9-]+/g, ' ').trim().split(' ').filter(Boolean);
  function sameProduct(a, b) {
    a = String(a || '').trim().toLowerCase(); b = String(b || '').trim().toLowerCase();
    if (!a || !b) return false;
    if (a === b) return true;
    const wa = words(a), wb = words(b);
    if (wa.length === 1 && wb.length === 1) return sameWord(wa[0], wb[0]) || sameWord(wb[0], wa[0]);
    return false;
  }
  // Löytyykö ainesosa kotoa: sama nimi, tai kotona-nimi yhtenä sanana ainesosan nimessä ("jauhoinen peruna" ~ "peruna")
  function atHome(s, name) {
    const p = s.pantry || {}; const n = String(name || '').trim().toLowerCase();
    if (!n) return null;
    if (p[n]) return p[n];
    const ws = words(n); const joined = ' ' + ws.join(' ') + ' ';
    for (const k of Object.keys(p)) {
      if (k.includes(' ')) { if (joined.includes(' ' + k + ' ')) return p[k]; continue; }
      for (const w of ws) if (sameWord(w, k) || (ws.length === 1 && sameWord(k, w))) return p[k];
    }
    return null;
  }

  const CAT_WORDS = {
    'Hedelmät ja vihannekset': 'omena banaani appelsiini mandariini sitruuna lime päärynä viinirypä mansikka mustikka vadelma puolukka melon ananas avokado kiivi mango granaattiomena tomaatti kurkku paprika salaatti peruna sipuli valkosipuli porkkana kaali parsakaali kukkakaali kesäkurpitsa munakoiso sieni herkkusieni pinaatti rucola yrtti basilika persilja tilli korianteri timjami rosmariini minttu ruohosipuli inkivääri chili purjo lanttu nauris bataatti punajuuri palsternakka selleri maissi herne verso hedelm vihann marja kurpitsa retiisi fenkoli parsa',
    'Leipä': 'leipä ruisleipä paahtoleipä sämpylä patonki tortilla pita näkkileipä korppu croissant pulla rieska hapankorppu karjalanpiirak naan ciabatta bagel',
    'Liha ja kala': 'liha jauheliha kana broiler kalkkuna kanan filee possu porsa sika nauta naudan härkä härän ulkofilee sisäfilee kinkku makkara nakki pekoni lohi kala tonnikala katkarapu silli muikku seiti kuha kirjolohi leikkele salami kebab suikale karitsa poro chorizo meetvursti',
    'Maito, juusto ja munat': 'maito kerma jogurtti rahka viili piimä voi margariini levite juusto feta mozzarella parmesan halloumi raejuusto tuorejuusto kananmuna muna kaurajuoma kauramaito ruokakerma kuohukerma smetana ranskankerma creme mascarpone ricotta',
    'Valmisruoat': 'valmis lasagne pizza laatikko keitto eines hummus sushi pinaattiletu lihapyöryk nugget',
    'Kuivatuotteet': 'pasta spagetti makaroni riisi nuudeli jauho vehnäjauho sokeri suola pippuri mauste öljy oliiviöljy etikka kahvi tee kaurahiutale hiutale mysli murot papu pavut linssi kikherne tomaattimurska tomaattipyree säilyke soija ketsuppi sinappi majoneesi liemi fondi kastike leivinjauhe sooda hiiva hunaja hillo survos maapähkinävoi pähkinä siemen kookosmaito lasagnelevy tahna curry kumina oregano paprikajauhe kaneli vanilja rusina korppujauho perunajauho bulgur couscous kvinoa ananaspala ananasrengas jalopeño jalopeno oliivi kapris aurinkokuivat tortillalastu siirappi kaakao laakerinlehti maustepippuri remoulade tacomauste chilijauhe',
    'Pakasteet': 'pakaste jäätelö ranskalaiset kalapuik',
    'Juomat': 'mehu limsa limonadi vesi kivennäisvesi olut siideri viini kokis cola energiajuoma smoothie lonkero',
    'Herkut': 'suklaa karkki keksi sipsi lastu naksu popcorn leivos kakku pipari lakritsi salmiakki donitsi',
    'Koti ja hygienia': 'wc-paperi wc paperi talouspaperi pesuaine astianpesu tiskiaine konetiski pyykki huuhteluaine shampoo hoitoaine saippua hammastahna hammasharja deodorantti roskapussi folio leivinpaperi kertakäyttö paristo kynttilä vaippa kissanruoka koiranruoka kissanhiekka sieni-liina pumpuli partaterä'
  };
  const CAT_OF = {};
  for (const [cat, ws] of Object.entries(CAT_WORDS)) for (const w of ws.split(' ')) CAT_OF[w] = cat;
  const CAT_KEYS = Object.keys(CAT_OF);
  // Paras avainsana nimelle. Suomen yhdyssanassa pääsana on lopussa ("appelsiinimehu" on mehua, ei appelsiini),
  // joten sanan loppuun osuva avainsana voittaa; muuten pisin mihin tahansa kohtaan osuva.
  function bestKey(name, keys) {
    const n = String(name || '').toLowerCase();
    let end = '', any = '';
    for (const w of n.split(/\s+/)) {
      for (const k of keys) {
        const i = w.lastIndexOf(k);
        if (i < 0) continue;
        if (w.length - i - k.length <= 3 && k.length >= end.length) end = k;
        if (k.length > any.length) any = k;
      }
    }
    if (!any) for (const k of keys) if (k.length > any.length && n.includes(k)) any = k;   // monisanaiset avainsanat
    return end || any || null;
  }
  function guessCat(name, favorites) {
    const n = String(name || '').toLowerCase();
    const f = favorites && favorites[n];
    if (f && f.cat) return f.cat;
    if (/^pakaste/.test(n)) return 'Pakasteet';
    const k = bestKey(n, CAT_KEYS);
    return k ? CAT_OF[k] : 'Muut';
  }

  // Karkea hinta-arvio tavalliselle pakkaukselle (€). Käyttäjän korjaama hinta ohittaa nämä.
  const PRICES = {
    maito: 1.15, kaurajuoma: 1.89, kauramaito: 1.89, ruokakerma: 0.99, kuohukerma: 1.49, kerma: 1.19, jogurtti: 1.99, rahka: 0.89, viili: 0.59, piimä: 1.19,
    voi: 3.99, margariini: 2.49, levite: 2.49, juusto: 5.49, juustoraaste: 1.99, mozzarellaraaste: 2.29, mozzarella: 1.29, feta: 1.99, halloumi: 2.99, raejuusto: 1.59, tuorejuusto: 1.89, parmesan: 3.99, smetana: 0.99, ranskankerma: 1.19, kananmuna: 2.69,
    'leipä': 2.29, 'ruisleipä': 2.29, 'paahtoleipä': 1.59, 'sämpylä': 1.99, tortilla: 1.79, 'näkkileipä': 1.89, naan: 1.99, patonki: 1.49, karjalanpiirak: 2.49,
    jauheliha: 4.49, broiler: 4.99, kana: 4.99, rintafilee: 6.99, porsaanfilee: 5.99, possu: 5.49, kinkku: 2.29, pekoni: 1.99, makkara: 2.99, nakki: 2.49, lohi: 9.99, lohifilee: 9.99, kirjolohi: 7.99, tonnikala: 1.79, katkarapu: 3.99, ulkofilee: 15.99, 'sisäfilee': 19.99, nauta: 8.99, salami: 1.99, leikkele: 2.29, kala: 6.99,
    banaani: 1.49, omena: 2.29, appelsiini: 1.99, sitruuna: 0.59, lime: 0.45, tomaatti: 1.99, kirsikkatomaatti: 1.79, kurkku: 0.99, paprika: 1.29, salaatti: 1.49, salaattisekoitus: 1.99, peruna: 1.19, sipuli: 0.79, punasipuli: 0.99, valkosipuli: 0.79, porkkana: 0.99, kaali: 1.49, parsakaali: 1.79, kukkakaali: 2.49, 'kesäkurpitsa': 1.29, sieni: 1.99, herkkusieni: 1.99, pinaatti: 1.69, rucola: 1.49, basilika: 1.59, persilja: 1.59, tilli: 1.59, korianteri: 1.59, timjami: 1.59, 'inkivääri': 0.69, chili: 0.99, bataatti: 1.49, punajuuri: 1.29, palsternakka: 1.49, avokado: 1.29, granaattiomena: 1.69, mustikka: 2.99, mansikka: 3.99,
    pasta: 0.99, spagetti: 0.99, makaroni: 0.89, riisi: 1.99, nuudeli: 0.79, jauho: 1.49, sokeri: 1.29, suola: 0.79, pippuri: 1.99, mauste: 1.79, 'öljy': 2.99, 'oliiviöljy': 6.99, etikka: 1.49, kahvi: 6.99, tee: 2.49, kaurahiutale: 1.29, mysli: 2.99, murot: 3.29, papu: 0.89, pavut: 0.89, kikherne: 0.89, linssi: 1.49, tomaattimurska: 0.79, kookosmaito: 1.49, soijakastike: 2.29, ketsuppi: 2.29, sinappi: 1.79, majoneesi: 2.29, liemi: 1.49, fondi: 2.99, kastike: 1.99, bearnaise: 2.49, tahna: 2.79, leivinjauhe: 0.99, hiiva: 0.39, hunaja: 3.99, hillo: 2.49, survos: 2.49, 'pähkinä': 2.99, lasagnelevy: 1.49, pizzakastike: 1.49, ananas: 1.29, 'jalopeño': 1.69, jalopeno: 1.69, pesto: 2.29, oregano: 1.29, kumina: 1.79, juustokumina: 1.79,
    pakastepizza: 2.99, 'jäätelö': 3.49, pakaste: 1.79, wokkivihannekset: 1.99, ranskalaiset: 1.99, pakastepinaatti: 1.19,
    mehu: 1.49, limsa: 2.19, vesi: 0.99, olut: 1.39, siideri: 2.29, energiajuoma: 1.49,
    suklaa: 2.29, karkki: 2.49, keksi: 1.79, sipsi: 2.29, popcorn: 1.29,
    'wc-paperi': 4.99, talouspaperi: 3.49, pesuaine: 4.99, tiskiaine: 1.99, shampoo: 2.99, saippua: 1.99, hammastahna: 2.29, roskapussi: 1.99, leivinpaperi: 1.99, folio: 1.99, deodorantti: 2.99, vaippa: 9.99
  };
  const PRICE_KEYS = Object.keys(PRICES);
  const COUNT_UNITS = new Set(['kpl', 'tlk', 'prk', 'pkt', 'pss', 'rs', 'plo', 'ruukku']);
  const SINGLE_PIECE = /sitruuna|lime|avokado|paprika|kurkku|granaattiomena|bataatti|kesäkurpitsa|chili/;
  function priceGuess(name, qty) {
    const n = String(name || '').toLowerCase();
    const key = bestKey(n, PRICE_KEYS);
    if (!key) return null;
    const unit = PRICES[key];
    const p = parseQty(qty);
    let mult = 1;
    if (p && COUNT_UNITS.has(p.unit) && p.n > 1 && p.n <= 24 && (p.unit !== 'kpl' || SINGLE_PIECE.test(n))) mult = p.n;
    return Math.round(unit * mult * 100) / 100;
  }

  // ---------- Reseptit ----------
  // Pääraaka-aine sanan alun (tai yhdyssanan lopun) perusteella – "porkkana" ei ole kanaa.
  const KIND_STARTS = {
    Kala: ['lohi', 'lohta', 'lohen', 'kirjolohi', 'savulohi', 'graavilohi', 'kala', 'tonnikala', 'katkarapu', 'silli', 'silakka', 'muikku', 'seiti', 'kuha', 'ahven', 'siika', 'turska', 'äyriäi', 'rapu', 'simpuk', 'sushi', 'anjovis', 'sardiini'],
    Kana: ['broiler', 'kana', 'kalkkuna'],
    Liha: ['jauheliha', 'nauta', 'naudan', 'härkä', 'härän', 'possu', 'porsa', 'sian', 'sika', 'kinkku', 'pekoni', 'makkara', 'nakki', 'nakit', 'karitsa', 'lammas', 'lampaan', 'poro', 'hirvi', 'hirven', 'riista', 'liha', 'salami', 'kebab', 'chorizo', 'meetvursti', 'kassler', 'kyljys', 'pihvi']
  };
  const KIND_ENDS = { Kala: ['kala', 'kalaa', 'lohi', 'lohta'], Kana: [], Liha: ['liha', 'lihaa', 'makkara', 'makkaraa', 'kinkku', 'kinkkua'] };
  function recipeKind(r) {
    const ws = words(((r.name || '') + ' ' + (r.ingredients || []).map(g => g.name).join(' ')).toLowerCase()
      .replace(/kananmun\S*/g, ' ').replace(/(kala|kana|liha)(liem|fondi)\S*/g, ' ').replace(/kala(kastike|puikko|mata)\S*/g, ' '))
      .flatMap(w => w.split('-'));
    for (const kind of ['Kala', 'Kana', 'Liha']) {
      if (ws.some(w => KIND_STARTS[kind].some(k => w.startsWith(k)) || KIND_ENDS[kind].some(k => w.endsWith(k)))) return kind;
    }
    return 'Kasvis';
  }
  const ICON_WORDS = [
    ['soup', /keitto|soppa|ramen|pho/], ['pizza', /pizza|pitsa/], ['salad', /salaatti|bowl|kulho/],
    ['egg-fried', /shakshuka|munakas|muna|omelet|frittata/], ['sandwich', /leipä|burger|hampurilai|toast|wrap|tortilla|taco/],
    ['cake-slice', /kakku|piirakka|leivos|^pulla|korvapuusti|jälkiruo|letut|lettu|vohvel/],
    ['cooking-pot', /pata|curry|risotto|puuro|wok|pasta|lasagne|spagetti|makaroni|nuudel|laatikko|gratiini|kiusaus/]
  ];
  // Kuvake nimen ensimmäisen tunnistetun ruokalajin mukaan ("lasagne ja salaatti" → pata), muuten pääraaka-aineen
  function recipeIcon(r) {
    const n = String(r.name || '').toLowerCase();
    let best = null, at = Infinity;
    for (const [ic, re] of ICON_WORDS) { const m = n.match(re); if (m && m.index < at) { best = ic; at = m.index; } }
    return best || { Kala: 'fish', Kana: 'drumstick', Liha: 'beef', Kasvis: 'carrot' }[recipeKind(r)];
  }
  function stepsOf(instructions) {
    return String(instructions || '').split(/\n+/).map(l => l.replace(/^\s*(?:\d+[.)]|[-–•*])\s*/, '').trim()).filter(Boolean);
  }
  // Poimii liitetystä tekstistä reseptin ilman tekoälyä: otsikot "Ainekset" ja "Valmistus/Ohje" jakavat tekstin,
  // muuten numerolla alkavat lyhyet rivit ovat aineksia ja pidemmät rivit ohjetta. Tulos tarkistetaan muokkaimessa.
  const SEC_ING = /^(ainekset|ainesosat|raaka-aineet|tarvitset)\b/i;
  const SEC_STEPS = /^(valmistus|valmistusohje|ohje|ohjeet|työvaiheet|näin teet)\b/i;
  const SEC_END = /^(vinkki|vinkit|ravintosisältö|ravintoarvot|arvostelut|kommentit|erikoisruokavaliot|lisää reseptejä|jaa resepti)\b/i;
  function parseRecipeText(text) {
    const lines = String(text || '').replace(/\r/g, '').split('\n').map(l => l.replace(/^[#>\s]+/, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
    if (!lines.length) return null;
    const all = lines.join('\n');
    const sm = all.match(/(\d{1,2})\s*(?:annosta|annos\b|hengelle|henkilölle|hlö)/i) || all.match(/annos(?:määrä|ta)?:?\s*(\d{1,2})/i);
    const hm = all.match(/(\d{1,2})\s*h(?:\s*(\d{1,2})\s*min)?/i), mm = all.match(/(\d{1,3})\s*min/i);
    const time = hm && (!mm || all.indexOf(hm[0]) <= all.indexOf(mm[0])) ? (+hm[1]) * 60 + (+hm[2] || 0) : mm ? +mm[1] : null;
    const iIng = lines.findIndex(l => SEC_ING.test(l));
    const iSteps = lines.findIndex((l, i) => i > iIng && SEC_STEPS.test(l));
    let ing = [], steps = [];
    if (iIng >= 0 && iSteps > iIng) {
      ing = lines.slice(iIng + 1, iSteps);
      const rest = lines.slice(iSteps + 1); const end = rest.findIndex(l => SEC_END.test(l));
      steps = end >= 0 ? rest.slice(0, end) : rest;
    } else {
      for (const l of lines.slice(1)) {
        if (/^[\d½¼¾⅓⅔]/.test(l) && l.length <= 70 && !/^\d+[.)]\s/.test(l)) ing.push(l);
        else if (l.length >= 25 || /^\d+[.)]\s/.test(l)) steps.push(l);
      }
    }
    const meta = /^(\d+\s*(annosta|annos)\b|annosmäärä|valmistusaika|n\.\s*[\d,]+\s*€|[\d,]+\s*€\s*per)/i;
    const ingredients = ing.filter(l => !meta.test(l) && l.length <= 90)
      .map(l => l.replace(/^(.{2,30}?)\s+\1(?=\s)/, '$1'))          // "600 g 600 g lohta" → "600 g lohta"
      .map(parseIngredientLine).filter(Boolean).slice(0, 60);
    const instructions = steps.filter(l => !meta.test(l) && !/^(muistiinpanot|ajastimet)$/i.test(l))
      .map(l => l.replace(/^(?:vaihe\s*)?\d+[.):]?\s+(?:vaihe\s*\d+\s*)?/i, '')).filter(l => l.length > 1).join('\n').slice(0, 8000);
    const name = cap(lines[0].replace(/[.:]+$/, '')).slice(0, 80);
    if (!ingredients.length && !instructions) return null;
    return { name, servings: sm ? Math.max(1, Math.min(50, +sm[1])) : 2, time: time && time <= 2880 ? time : null, ingredients, instructions };
  }

  // Montako kertaa resepti on ollut viikkosuunnitelmassa tähän päivään mennessä, ja milloin viimeksi
  function recipeStats(s, id, today) {
    let count = 0, last = null, next = null;
    for (const d of Object.keys(s.plan || {})) {
      if (!s.plan[d].some(m => m.recipeId === id)) continue;
      if (d <= today) { count++; if (!last || d > last) last = d; } else if (!next || d < next) next = d;
    }
    return { count, last, next };
  }

  // ---------- Tila ----------
  function newState() {
    return {
      schema: SCHEMA, version: 1,
      items: [],            // {id,name,qty,cat,done,by,meal,price,note,addedAt,doneAt,doneBy}
      favorites: {},        // nimi(lower) -> {name,cat,count,price,pinned}
      recipes: {},          // id -> {id,name,ingredients:[{name,qty}],instructions,servings,time,image,source,fav,createdAt,updatedAt,by}
      plan: {},             // 'VVVV-KK-PP' -> [{id,recipeId,name,slot,servings,listedAt}]
      stores: [{ id: 'oletus', name: 'Oletusjärjestys', order: DEFAULT_CATS.slice() }],
      storeId: 'oletus',
      budget: 150,
      purchases: [],        // {date, amount, by, store, n}
      pantry: {},           // nimi(lower) -> {name, addedAt}
      settings: { weekdayMeals: 1, weekendMeals: 2, people: 2 },
      createdAt: new Date().toISOString()
    };
  }

  const SLOT_PREFIX = /^(aamiainen|aamupala|brunssi|lounas|päivällinen|illallinen|iltapala)\s*:\s*(.+)$/i;
  // Päivittää vanhan tallennuksen nykyiseen muotoon. Palauttaa true, jos jotain muuttui.
  function migrate(s, today) {
    let changed = false;
    today = isISODate(today) ? today : helsinkiISO();
    if (!s.schema || s.schema < 2) {
      s.recipes = s.recipes || {}; s.plan = s.plan || {};
      const byName = {};
      for (const r of Object.values(s.recipes)) byName[r.name.toLowerCase()] = r;
      if (s.meals) {
        const monday = mondayOf(today);
        DAYS.forEach((day, i) => {
          for (const m of (s.meals[day] || [])) {
            let name = str(m.name), slot = '';
            const pm = name.match(SLOT_PREFIX);
            if (pm) {
              const sl = cap(pm[1].toLowerCase());
              slot = sl === 'Aamupala' ? 'Aamiainen' : sl === 'Illallinen' ? 'Päivällinen' : sl;
              name = cap(pm[2].trim());
            }
            if (!name) continue;
            let rec = byName[name.toLowerCase()];
            if (!rec) {
              rec = { id: uid(), name, ingredients: sanitizeIngredients(m.ingredients), instructions: '', servings: 2, time: null, image: '', source: '', fav: false, createdAt: Date.now(), updatedAt: Date.now(), by: '' };
              s.recipes[rec.id] = rec; byName[name.toLowerCase()] = rec;
            }
            const date = addDays(monday, i);
            (s.plan[date] = s.plan[date] || []).push({ id: cleanId(m.id) || uid(), recipeId: rec.id, name: rec.name, slot, servings: null, listedAt: null });
            s.plan[date] = sortDay(s.plan[date]);
          }
        });
      }
      delete s.meals; delete s.mealHistory;
      // Vanha versio kasvatti ostolaskuria myös resepteistä tuoduille aineksille. Nollataan ne,
      // etteivät kerran reseptin kautta listalla käyneet tuotteet täytä vakio-ostoksia.
      const ingNames = Object.values(s.recipes).flatMap(r => r.ingredients.map(g => g.name));
      for (const f of Object.values(s.favorites || {})) {
        if (f.count === 1 && !f.pinned && ingNames.some(n => sameProduct(n, f.name))) f.count = 0;
      }
      s.schema = 2; changed = true;
    }
    // Puuttuvat kentät
    const def = newState();
    for (const k of ['items', 'favorites', 'recipes', 'plan', 'stores', 'storeId', 'budget', 'purchases', 'pantry', 'settings', 'createdAt']) {
      if (s[k] === undefined || s[k] === null) { s[k] = def[k]; changed = true; }
    }
    if (s.settings && s.settings.people == null) { s.settings.people = 2; changed = true; }
    if (!Array.isArray(s.stores) || !s.stores.length) { s.stores = def.stores; s.storeId = def.storeId; changed = true; }
    if (typeof s.version !== 'number') { s.version = 1; changed = true; }
    // Yli 400 päivää vanhat viikkosuunnitelman päivät pois
    const limit = addDays(today, -400);
    for (const d of Object.keys(s.plan)) if (!isISODate(d) || d < limit || !Array.isArray(s.plan[d]) || !s.plan[d].length) { delete s.plan[d]; changed = true; }
    return changed;
  }

  // ---------- Muutosoperaatiot ----------
  function sanitizeIngredients(arr) {
    return (Array.isArray(arr) ? arr : []).slice(0, 60)
      .map(g => ({ name: str(g && g.name, 80), qty: str(g && g.qty, 40) })).filter(g => g.name);
  }
  const httpsUrl = v => { const s = str(v, 600); return /^https:\/\/[^\s"'<>\\]+$/i.test(s) ? s : ''; };
  const httpUrl = v => { const s = str(v, 600); return /^https?:\/\/[^\s"'<>\\]+$/i.test(s) ? s : ''; };
  const servingsOrNull = v => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 1 && n <= 50 ? n : null; };
  const sortDay = list => list.map((m, i) => [m, i]).sort((a, b) => (SLOT_RANK[a[0].slot] ?? 3) - (SLOT_RANK[b[0].slot] ?? 3) || a[1] - b[1]).map(x => x[0]);

  function learn(s, it, inc) {
    const k = it.name.toLowerCase();
    const f = s.favorites[k] || { name: it.name, cat: it.cat, count: 0, price: null, pinned: false };
    f.name = it.name; f.cat = it.cat || f.cat;
    if (it.price != null) f.price = it.price;
    f.count += inc;
    s.favorites[k] = f;
  }
  function cleanItem(raw, now) {
    const name = str(raw && raw.name);
    if (!name) return null;
    const done = !!raw.done;
    return {
      id: cleanId(raw.id) || uid(), name,
      qty: str(raw.qty, 40), cat: str(raw.cat, 40) || 'Muut',
      done, by: str(raw.by, 30), meal: str(raw.meal, 60),
      price: num(raw.price), note: str(raw.note, 120),
      addedAt: Number(raw.addedAt) || now,
      doneAt: done ? (Number(raw.doneAt) || now) : null, doneBy: done ? str(raw.doneBy, 30) : ''
    };
  }

  function applyOp(s, op) {
    if (!op || typeof op !== 'object') return;
    const now = Number(op.at) || Date.now();
    switch (op.type) {
      // --- Kauppalista ---
      case 'add': {
        if (!op.item || s.items.length >= 500 || s.items.some(i => i.id === op.item.id)) return;
        const it = cleanItem(Object.assign({}, op.item, { done: false }), now);
        if (!it) return;
        s.items.push(it);
        learn(s, it, op.noCount ? 0 : 1);
        break;
      }
      case 'update': {
        const it = s.items.find(i => i.id === op.id);
        if (!it) return;
        const p = op.patch || {};
        if ('name' in p) it.name = str(p.name) || it.name;
        if ('qty' in p) it.qty = str(p.qty, 40);
        if ('cat' in p) it.cat = str(p.cat, 40) || 'Muut';
        if ('note' in p) it.note = str(p.note, 120);
        if ('price' in p) it.price = num(p.price);
        if ('done' in p) { it.done = !!p.done; it.doneAt = it.done ? now : null; it.doneBy = it.done ? str(op.by, 30) : ''; }
        if ('cat' in p || 'price' in p || 'name' in p) learn(s, it, 0);
        break;
      }
      case 'delete': s.items = s.items.filter(i => i.id !== op.id); break;
      case 'clearDone': {
        const ids = Array.isArray(op.ids) ? new Set(op.ids) : null;
        s.items = s.items.filter(i => !(i.done && (!ids || ids.has(i.id))));
        break;
      }
      case 'clearAll': s.items = []; break;
      case 'restoreItems': {
        for (const raw of (Array.isArray(op.items) ? op.items.slice(0, 500) : [])) {
          if (!raw || s.items.length >= 500 || s.items.some(i => i.id === raw.id)) continue;
          const it = cleanItem(raw, now);
          if (it) s.items.push(it);
        }
        break;
      }
      case 'fav': {
        const k = str(op.name).toLowerCase();
        if (!s.favorites[k]) return;
        if (op.remove) delete s.favorites[k];
        else if ('pinned' in op) s.favorites[k].pinned = !!op.pinned;
        break;
      }
      // --- Reseptit ---
      case 'recipeSave': {
        const r = op.recipe || {}; const id = cleanId(r.id); const name = str(r.name, 80);
        if (!id) return;
        let cur = s.recipes[id];
        if (!cur) {
          if (!name || Object.keys(s.recipes).length >= 1000) return;
          cur = s.recipes[id] = { id, name, ingredients: [], instructions: '', servings: 2, time: null, image: '', source: '', fav: false, createdAt: now, updatedAt: now, by: str(op.by, 30) };
        }
        if ('name' in r && name) cur.name = name;
        if ('ingredients' in r) cur.ingredients = sanitizeIngredients(r.ingredients);
        if ('instructions' in r) cur.instructions = String(r.instructions ?? '').replace(/\r/g, '').trim().slice(0, 8000);
        if ('servings' in r) cur.servings = servingsOrNull(r.servings) || cur.servings || 2;
        if ('time' in r) { const t = Math.round(Number(r.time)); cur.time = Number.isFinite(t) && t > 0 ? Math.min(t, 2880) : null; }
        if ('image' in r) cur.image = httpsUrl(r.image);
        if ('source' in r) cur.source = httpUrl(r.source);
        if ('fav' in r) cur.fav = !!r.fav;
        cur.updatedAt = now;
        for (const d of Object.keys(s.plan)) for (const m of s.plan[d]) if (m.recipeId === id) m.name = cur.name;
        break;
      }
      case 'recipeFav': { const r = s.recipes[op.id]; if (r) r.fav = !!op.fav; break; }
      case 'recipeDelete': {
        if (!s.recipes[op.id]) return;
        delete s.recipes[op.id];     // viikon merkinnät jäävät nimellä; viittaus säilyy, jotta poiston voi kumota
        break;
      }
      // --- Viikkosuunnitelma ---
      case 'planAdd': {
        const m = op.meal || {};
        if (!isISODate(op.date)) return;
        const list = s.plan[op.date] || [];
        const id = cleanId(m.id) || uid();
        if (list.length >= 8 || list.some(x => x.id === id)) return;
        const rec = m.recipeId && s.recipes[m.recipeId];
        const name = rec ? rec.name : str(m.name, 80);
        if (!name) return;
        list.push({ id, recipeId: rec ? rec.id : null, name, slot: SLOTS.includes(m.slot) ? m.slot : '', servings: servingsOrNull(m.servings), listedAt: Number(m.listedAt) || null });
        s.plan[op.date] = sortDay(list);
        break;
      }
      case 'planUpdate': {
        const list = s.plan[op.date]; const m = list && list.find(x => x.id === op.id);
        if (!m) return;
        const p = op.patch || {};
        if ('slot' in p) m.slot = SLOTS.includes(p.slot) ? p.slot : '';
        if ('servings' in p) m.servings = servingsOrNull(p.servings);
        if ('name' in p && !m.recipeId) m.name = str(p.name, 80) || m.name;
        if ('listedAt' in p) m.listedAt = Number(p.listedAt) || null;
        s.plan[op.date] = sortDay(list);
        break;
      }
      case 'planMove': {
        const list = s.plan[op.date]; const m = list && list.find(x => x.id === op.id);
        if (!m || !isISODate(op.to) || op.to === op.date) return;
        const dest = s.plan[op.to] || [];
        if (dest.length >= 8) return;
        s.plan[op.date] = list.filter(x => x !== m);
        if (!s.plan[op.date].length) delete s.plan[op.date];
        dest.push(m); s.plan[op.to] = sortDay(dest);
        break;
      }
      case 'planDelete': {
        const list = s.plan[op.date]; if (!list) return;
        s.plan[op.date] = list.filter(x => x.id !== op.id);
        if (!s.plan[op.date].length) delete s.plan[op.date];
        break;
      }
      case 'planListed': {
        for (const e of (Array.isArray(op.entries) ? op.entries.slice(0, 100) : [])) {
          const m = e && s.plan[e.date] && s.plan[e.date].find(x => x.id === e.id);
          if (m) m.listedAt = op.clear ? null : now;
        }
        break;
      }
      case 'planClear': {
        for (const d of (Array.isArray(op.dates) ? op.dates.slice(0, 31) : [])) delete s.plan[d];
        break;
      }
      // --- Kaupat, budjetti, asetukset ---
      case 'stores': {
        if (!Array.isArray(op.stores) || !op.stores.length) return;
        s.stores = op.stores.slice(0, 20).map(st => ({
          id: cleanId(st.id) || uid(), name: str(st.name, 50) || 'Kauppa',
          order: (Array.isArray(st.order) ? st.order : DEFAULT_CATS).map(c => str(c, 40)).filter(Boolean).slice(0, 30)
        }));
        if (!s.stores.some(st => st.id === s.storeId)) s.storeId = s.stores[0].id;
        break;
      }
      case 'store': if (s.stores.some(st => st.id === op.id)) s.storeId = op.id; break;
      case 'budget': { const b = num(op.value); if (b != null) s.budget = b; break; }
      case 'settings': {
        const p = op.patch || {};
        s.settings = s.settings || {};
        for (const k of ['weekdayMeals', 'weekendMeals']) if (k in p) { const n = Math.round(Number(p[k])); if (n >= 0 && n <= 4) s.settings[k] = n; }
        if ('people' in p) { const n = Math.round(Number(p.people)); if (n >= 1 && n <= 20) s.settings.people = n; }
        break;
      }
      case 'purchase': {
        const a = num(op.amount);
        if (a == null) return;
        const date = str(op.date, 40) || new Date(now).toISOString();
        if (s.purchases.some(p => p.date === date)) return;
        s.purchases.push({ date, amount: a, by: str(op.by, 30), store: str(op.store, 50), n: Math.max(0, Math.round(Number(op.n)) || 0) });
        s.purchases = s.purchases.slice(-400);
        break;
      }
      case 'deletePurchase': s.purchases = s.purchases.filter(p => p.date !== op.date); break;
      // --- Kotona ---
      case 'pantryAdd': {
        const name = str(op.name, 60); if (!name) return;
        s.pantry = s.pantry || {};
        const k = name.toLowerCase();
        if (!s.pantry[k] && Object.keys(s.pantry).length < 600) s.pantry[k] = { name: cap(name), addedAt: now };
        break;
      }
      case 'pantryRemove': { if (s.pantry) delete s.pantry[str(op.name, 60).toLowerCase()]; break; }
      default: return;
    }
  }

  return {
    SCHEMA, DAYS, DAY_NAMES, SLOTS, DEFAULT_CATS,
    uid, str, num, cap,
    parseISO, isISODate, localISO, helsinkiISO, addDays, weekdayIdx, mondayOf, daysBetween, weekNumber, fmtDay,
    leadNum, fmtNum, parseQty, sumQtys, scaleQty, parseIngredientLine, ingredientLine,
    sameProduct, atHome, guessCat, priceGuess,
    recipeKind, recipeIcon, stepsOf, recipeStats, parseRecipeText,
    newState, migrate, applyOp
  };
});
