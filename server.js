// Kauppalista – jaettu kauppalista, viikon ruoat ja reseptit kahdelle. Ei ulkoisia riippuvuuksia.
'use strict';
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const dns = require('dns');
const net = require('net');
const S = require('./public/shared.js');
const { str, num } = S;

const PORT = process.env.PORT || 8080;
// Azure App Service (Linux): /home on pysyvä levy.
const DATA_DIR = process.env.DATA_DIR || (process.env.WEBSITE_SITE_NAME ? '/home/data/kauppalista' : path.join(__dirname, 'data'));
const BACKUP_DIR = path.join(DATA_DIR, 'backup');
const PUBLIC_DIR = path.join(__dirname, 'public');
const API_KEY = process.env.ANTHROPIC_API_KEY || '';
const MODEL = process.env.CLAUDE_MODEL || 'claude-haiku-5-5';
const AI_URL = (process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/+$/, '') + '/v1/messages';
const MAX_HOUSEHOLDS = Number(process.env.MAX_HOUSEHOLDS || 10);
const AI_DAILY_CAP = Number(process.env.AI_DAILY_CAP || 300);
const LONG_POLL_MS = 25000;
const KEY_RE = /^[a-z0-9]{20,40}$/;

fs.mkdirSync(BACKUP_DIR, { recursive: true });

// ---------- Staattiset tiedostot (muistissa, gzipattuna, versioituna) ----------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8'
};
function listFiles(dir, prefix = '') {
  let out = [];
  for (const f of fs.readdirSync(dir).sort()) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) out = out.concat(listFiles(p, prefix + '/' + f));
    else out.push([prefix + '/' + f, p]);
  }
  return out;
}
const FILES = listFiles(PUBLIC_DIR);
const BUILD = (() => {
  const h = crypto.createHash('sha1');
  for (const [url, p] of FILES) { h.update(url); h.update(fs.readFileSync(p)); }
  return h.digest('hex').slice(0, 10);
})();
const STATIC = new Map();
for (const [url, p] of FILES) {
  const ext = path.extname(p);
  let raw = fs.readFileSync(p);
  const text = ['.html', '.js', '.css', '.json', '.webmanifest', '.svg', '.txt'].includes(ext);
  if (text) raw = Buffer.from(raw.toString('utf8').replace(/__BUILD__/g, BUILD));
  STATIC.set(url, {
    type: MIME[ext] || 'application/octet-stream', raw,
    gz: text ? zlib.gzipSync(raw, { level: 9 }) : null,
    etag: '"' + crypto.createHash('sha1').update(raw).digest('hex').slice(0, 16) + '"'
  });
}
const SEC = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',       // kotitalouden avain on osoitteessa – ei vuodeta sitä ulkopuolisille sivuille
  'x-frame-options': 'DENY',
  'x-robots-tag': 'noindex, nofollow'
};
const CSP = "default-src 'self'; img-src 'self' https: data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; font-src 'self'; manifest-src 'self'; worker-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

function serveStatic(req, res, url) {
  let p = url.pathname;
  let f = STATIC.get(p);
  const isPage = !f && !path.extname(p);       // "/" ja "/k/<avain>" → sovellus
  if (isPage) { p = '/index.html'; f = STATIC.get(p); }
  if (!f) { res.writeHead(404, Object.assign({ 'content-type': 'text/plain; charset=utf-8' }, SEC)); return res.end('Ei löydy'); }
  const headers = Object.assign({ 'content-type': f.type, etag: f.etag }, SEC);
  if (p === '/index.html') { headers['cache-control'] = 'no-cache'; headers['content-security-policy'] = CSP; }
  else if (p === '/sw.js') headers['cache-control'] = 'no-cache';
  else headers['cache-control'] = url.searchParams.get('v') === BUILD ? 'public, max-age=31536000, immutable' : 'public, max-age=300';
  if (req.headers['if-none-match'] === f.etag) { res.writeHead(304, headers); return res.end(); }
  if (f.gz && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
    headers['content-encoding'] = 'gzip'; headers.vary = 'accept-encoding';
    res.writeHead(200, headers); return res.end(req.method === 'HEAD' ? undefined : f.gz);
  }
  res.writeHead(200, headers); res.end(req.method === 'HEAD' ? undefined : f.raw);
}

// ---------- Tallennus: JSON-tiedosto / kotitalous, muistivälimuisti, varmuuskopiot ----------
const cache = new Map();          // key -> {s, mtime}
const lastBackupDay = new Map();
const fileOf = key => path.join(DATA_DIR, key + '.json');

function backupFile(key, tag) {
  try { fs.copyFileSync(fileOf(key), path.join(BACKUP_DIR, key + '.' + tag + '.json')); }
  catch (e) { console.error('Varmuuskopio epäonnistui:', e.message); }
}
// Päivän ensimmäinen muutos: talteen edellisen päivän lopputila (7 kiertävää kopiota / kotitalous)
function dailyBackup(key) {
  const day = S.helsinkiISO();
  if (lastBackupDay.get(key) === day) return;
  lastBackupDay.set(key, day);
  const tag = 'd' + S.weekdayIdx(day);
  try { if (S.helsinkiISO(fs.statSync(path.join(BACKUP_DIR, key + '.' + tag + '.json')).mtime) === day) return; } catch (e) { /* ei vielä kopiota */ }
  if (fs.existsSync(fileOf(key))) backupFile(key, tag);
}
function save(key, s) {
  dailyBackup(key);
  const f = fileOf(key), tmp = f + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(s));
  fs.renameSync(tmp, f);
  cache.set(key, { s, mtime: fs.statSync(f).mtimeMs });
}
// Palauttaa tilan, null jos kotitaloutta ei ole, tai heittää virheen jos tiedostoa ei saada luettua.
function load(key) {
  const f = fileOf(key);
  let st;
  try { st = fs.statSync(f); } catch (e) {
    if (e.code === 'ENOENT') { cache.delete(key); return null; }
    throw Object.assign(new Error('Tallennustila ei vastaa'), { status: 503 });
  }
  const c = cache.get(key);
  if (c && c.mtime === st.mtimeMs) return c.s;
  let s;
  try { s = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) {
    console.error('Lukuvirhe', key.slice(0, 6), e.message);
    if (c) return c.s;
    throw Object.assign(new Error('Tietojen luku epäonnistui'), { status: 503 });
  }
  if (!s.schema || s.schema < S.SCHEMA) backupFile(key, 'v' + (s.schema || 1));
  const changed = S.migrate(s);
  cache.set(key, { s, mtime: st.mtimeMs });
  if (changed) { s.version = (s.version || 1) + 1; save(key, s); }
  return s;
}
const householdCount = () => fs.readdirSync(DATA_DIR).filter(f => /^[a-z0-9]{20,40}\.json$/.test(f)).length;

// ---------- Välitön synkka: pitkä kysely ----------
const waiters = new Map();        // key -> Set<fn>
function notify(key) {
  const set = waiters.get(key);
  if (!set) return;
  waiters.delete(key);
  for (const fn of set) fn();
}

// ---------- HTTP-apurit ----------
function send(req, res, code, obj) {
  if (res.writableEnded || res.destroyed) return;
  const out = JSON.stringify(obj);
  const headers = Object.assign({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }, SEC);
  if (out.length > 1024 && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
    return zlib.gzip(out, (err, buf) => {
      if (res.writableEnded || res.destroyed) return;
      if (!err) { headers['content-encoding'] = 'gzip'; headers.vary = 'accept-encoding'; }
      res.writeHead(code, headers); res.end(err ? out : buf);
    });
  }
  res.writeHead(code, headers); res.end(out);
}
function body(req, limit = 600000) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', c => {
      size += c.length;
      if (size > limit) { reject(Object.assign(new Error('Pyyntö on liian suuri'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); }
      catch (e) { reject(Object.assign(new Error('Virheellinen pyyntö'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}
const fail = (status, message) => Object.assign(new Error(message), { status });

// Käyttörajat: avainkohtainen tuntiraja ja koko palvelimen päiväraja Claude-kutsuille
const hourly = new Map();
function withinHourly(bucket, key, max) {
  const now = Date.now(), k = bucket + ':' + key;
  const list = (hourly.get(k) || []).filter(t => now - t < 3600e3);
  if (list.length >= max) { hourly.set(k, list); return false; }
  list.push(now); hourly.set(k, list); return true;
}
let aiDay = '', aiCount = 0;
function aiGate(key) {
  if (!API_KEY) throw fail(503, 'Claude-avainta ei ole asetettu palvelimelle.');
  const day = S.helsinkiISO();
  if (day !== aiDay) { aiDay = day; aiCount = 0; }
  if (aiCount >= AI_DAILY_CAP) throw fail(429, 'Päivän Claude-kiintiö on käytetty. Yritä huomenna.');
  if (!withinHourly('ai', key, 40)) throw fail(429, 'Liikaa pyyntöjä. Yritä hetken päästä uudelleen.');
  aiCount++;
}

// ---------- Claude ----------
async function askClaude(system, user, maxTokens = 1500) {
  let r;
  try {
    r = await fetch(AI_URL, {
      method: 'POST', signal: AbortSignal.timeout(60000),
      headers: { 'content-type': 'application/json', 'x-api-key': API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: MODEL, max_tokens: maxTokens, system, messages: [{ role: 'user', content: user }] })
    });
  } catch (e) { throw fail(502, 'Claude ei vastannut ajoissa. Yritä uudelleen.'); }
  if (!r.ok) throw fail(502, 'Claude-kutsu epäonnistui (' + r.status + ').');
  const data = await r.json();
  const text = (data.content || []).map(c => c.text || '').join('');
  const m = text.match(/[\[{][\s\S]*[\]}]/);
  try { return JSON.parse(m ? m[0] : text); } catch (e) { throw fail(502, 'Claude vastasi odottamattomassa muodossa. Yritä uudelleen.'); }
}
function cleanRecipeDraft(r) {
  r = r && typeof r === 'object' ? r : {};
  const ings = (Array.isArray(r.ingredients) ? r.ingredients : []).slice(0, 60).map(g => {
    if (typeof g === 'string') return S.parseIngredientLine(g);
    return g && g.name ? { name: str(g.name, 80), qty: str(g.qty, 40) } : null;
  }).filter(Boolean);
  const instr = Array.isArray(r.instructions) ? r.instructions.map(x => str(x, 1000)).filter(Boolean).join('\n') : String(r.instructions || '');
  const servings = Math.round(Number(r.servings)), time = Math.round(Number(r.time));
  return {
    name: str(r.name, 80), ingredients: ings,
    instructions: instr.replace(/\r/g, '').trim().slice(0, 8000),
    servings: servings >= 1 && servings <= 50 ? servings : 2,
    time: time > 0 && time <= 2880 ? time : null
  };
}
const RECIPE_JSON = '{"name":"Ruoan nimi","servings":2,"time":30,"ingredients":[{"name":"ainesosa perusmuodossa kaupan tuotteena","qty":"määrä yksikköineen"}],"instructions":"Vaihe 1.\\nVaihe 2."}';

async function suggest(s, wish, count) {
  const today = S.helsinkiISO();
  const book = Object.values(s.recipes).map(r => r.name).slice(0, 80).join(', ') || '(tyhjä)';
  const recent = Object.keys(s.plan).filter(d => d >= S.addDays(today, -21)).sort().flatMap(d => s.plan[d].map(m => m.name)).join(', ') || '(ei vielä)';
  const pantry = Object.values(s.pantry || {}).map(p => p.name).slice(0, 60).join(', ') || '(ei merkitty)';
  const out = await askClaude(
    'Olet suomalaisen kahden aikuisen kotitalouden ruokasuunnittelija. Ehdota arkeen sopivia ruokia, joiden ainekset saa tavallisesta suomalaisesta ruokakaupasta. ' +
    'Vastaa VAIN JSON-taulukolla, jonka alkiot ovat muotoa ' + RECIPE_JSON + '. ' +
    'Ainesosien nimet perusmuodossa kaupan tuotteina (esim. "lohifilee", "ruokakerma"), määrät kahdelle hengelle. Jätä ainesosista pois suola, pippuri ja paistoöljy. ' +
    'Ohje on 4–8 lyhyttä vaihetta rivinvaihdolla eroteltuna, ilman numerointia. time on kokonaisaika minuutteina.',
    `Ehdota ${count} erilaista ruokaa.\nToive: ${str(wish, 300) || '(ei erityistä)'}\nReseptikirjassa jo: ${book}\nViime viikkoina syöty: ${recent}\nKotona on jo: ${pantry}\nÄlä ehdota ruokia, jotka ovat jo reseptikirjassa.`,
    Math.min(8000, 700 * count + 500)
  );
  return (Array.isArray(out) ? out : []).slice(0, 12).map(cleanRecipeDraft).filter(r => r.name);
}
async function estimatePrices(names) {
  const out = await askClaude(
    'Arvioi suomalaisen ruokakaupan (Prisma, K-Citymarket, Lidl; Helsinki) tyypillinen hinta euroina tavalliselle pakkauskoolle. Vastaa VAIN JSON-oliolla {"tuotenimi": hinta_numerona}. Käytä täsmälleen annettuja tuotenimiä avaimina.',
    'Tuotteet:\n' + names.map(n => '- ' + n).join('\n'), 1500
  );
  const res = {};
  for (const [k, v] of Object.entries(out && typeof out === 'object' ? out : {})) { const x = num(v); if (x != null && x < 500) res[k] = x; }
  return res;
}
async function writeInstructions(b) {
  const ings = (Array.isArray(b.ingredients) ? b.ingredients : []).slice(0, 60).map(g => `- ${str(g && g.qty, 40)} ${str(g && g.name, 80)}`.trim()).join('\n');
  const out = await askClaude(
    'Olet kotikokki, joka kirjoittaa selkeitä suomenkielisiä valmistusohjeita. Vastaa VAIN JSON-oliolla {"time": kokonaisaika_minuutteina, "instructions": "Vaihe 1.\\nVaihe 2."}. ' +
    'Ohje on 4–9 lyhyttä vaihetta rivinvaihdolla eroteltuna, ilman numerointia. Käytä vain annettuja aineksia sekä suolaa, pippuria ja öljyä.',
    `Ruoka: ${str(b.name, 80)}\nAnnoksia: ${Math.round(Number(b.servings)) || 2}\nAinekset:\n${ings || '(ei annettu – päättele nimestä)'}`, 1500
  );
  const d = cleanRecipeDraft({ name: 'x', instructions: out && out.instructions, time: out && out.time });
  return { instructions: d.instructions, time: d.time };
}
async function parseRecipeText(text) {
  const out = await askClaude(
    'Poimi annetusta tekstistä yksi ruokaresepti. Vastaa VAIN JSON-oliolla muodossa ' + RECIPE_JSON + '. ' +
    'Säilytä ainekset ja määrät sellaisina kuin ne tekstissä ovat. Ohjeen vaiheet rivinvaihdolla eroteltuna, ilman numerointia. Jos tekstissä ei ole reseptiä, vastaa {"name":""}.',
    String(text || '').slice(0, 15000), 3000
  );
  return cleanRecipeDraft(out);
}

// ---------- Reseptin tuonti verkkosivulta (schema.org/Recipe) ----------
function isBlockedIPv4(ip) {
  const p = ip.split('.').map(Number);
  if (p.length !== 4 || p.some(x => !(x >= 0 && x <= 255))) return true;
  const [a, b] = p;
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 168 || b === 0)) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
}
// Nimenselvitys, joka hylkää sisäverkon ja palvelimen omat osoitteet (myös uudelleenohjausten jälkeen)
function safeLookup(hostname, options, cb) {
  if (typeof options === 'function') { cb = options; options = {}; }
  dns.lookup(hostname, { family: 4, all: true }, (err, addrs) => {
    if (err) return cb(err);
    const ok = (addrs || []).filter(a => a.family === 4 && !isBlockedIPv4(a.address));
    if (!ok.length) return cb(new Error('Osoite ei ole sallittu'));
    if (options && options.all) return cb(null, ok);
    cb(null, ok[0].address, 4);
  });
}
function checkPublicUrl(urlStr) {
  let u;
  try { u = new URL(urlStr); } catch (e) { throw fail(400, 'Osoite ei kelpaa. Liitä reseptisivun koko osoite.'); }
  const h = u.hostname.toLowerCase();
  if (u.protocol !== 'https:' || (u.port && u.port !== '443') || u.username || u.password || net.isIP(h) || h.startsWith('[') ||
    !h.includes('.') || /(^|\.)(localhost|local|internal|lan|home|corp|test|invalid)$/.test(h)) {
    throw fail(400, 'Vain julkisten https-sivujen tuonti onnistuu.');
  }
  return u;
}
function fetchPage(urlStr, redirects = 0) {
  return new Promise((resolve, reject) => {
    let u;
    try { u = checkPublicUrl(urlStr); } catch (e) { return reject(e); }
    const req = https.request({
      hostname: u.hostname, path: u.pathname + u.search, method: 'GET', agent: false, lookup: safeLookup, timeout: 10000,
      headers: {
        'user-agent': 'Kauppalista/2 (yksityinen reseptikirja; kayttajan pyytama yksittainen sivuhaku)',
        accept: 'text/html,application/xhtml+xml', 'accept-encoding': 'gzip, br', 'accept-language': 'fi,en;q=0.8'
      }
    }, res => {
      const code = res.statusCode;
      if ([301, 302, 303, 307, 308].includes(code) && res.headers.location) {
        res.resume();
        if (redirects >= 3) return reject(fail(502, 'Sivu ohjaa liian monta kertaa eteenpäin.'));
        let next;
        try { next = new URL(res.headers.location, u).toString(); } catch (e) { return reject(fail(502, 'Sivun uudelleenohjaus ei kelpaa.')); }
        return fetchPage(next, redirects + 1).then(resolve, reject);
      }
      if (code !== 200) { res.resume(); return reject(fail(502, code === 403 || code === 429 ? 'Sivusto ei salli automaattista hakua. Kopioi resepti käsin.' : 'Sivua ei saatu haettua (' + code + ').')); }
      if (!/html|json/i.test(res.headers['content-type'] || '')) { res.resume(); return reject(fail(422, 'Osoite ei ole verkkosivu.')); }
      const chunks = []; let size = 0;
      res.on('data', c => { size += c.length; if (size > 3e6) { req.destroy(); reject(fail(422, 'Sivu on liian suuri.')); } else chunks.push(c); });
      res.on('end', () => {
        let buf = Buffer.concat(chunks);
        try {
          const enc = (res.headers['content-encoding'] || '').toLowerCase();
          if (enc.includes('br')) buf = zlib.brotliDecompressSync(buf);
          else if (enc.includes('gzip')) buf = zlib.gunzipSync(buf);
          else if (enc.includes('deflate')) buf = zlib.inflateSync(buf);
        } catch (e) { return reject(fail(502, 'Sivun purku epäonnistui.')); }
        const latin = /charset=(iso-8859-1|latin1|windows-1252)/i.test(res.headers['content-type'] || '');
        resolve({ html: buf.toString(latin ? 'latin1' : 'utf8'), url: u.toString() });
      });
      res.on('error', () => reject(fail(502, 'Yhteys sivuun katkesi.')));
    });
    req.on('timeout', () => { req.destroy(); reject(fail(504, 'Sivu ei vastannut ajoissa.')); });
    req.on('error', e => reject(e.status ? e : fail(502, e.message === 'Osoite ei ole sallittu' ? 'Vain julkisten https-sivujen tuonti onnistuu.' : 'Sivua ei saatu haettua.')));
    req.end();
  });
}
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', auml: 'ä', ouml: 'ö', aring: 'å', Auml: 'Ä', Ouml: 'Ö', Aring: 'Å', eacute: 'é', deg: '°', frac12: '½', frac14: '¼', frac34: '¾', ndash: '–', mdash: '—', times: '×', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };
function decodeEntities(s) {
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (m, e) => {
    if (e[0] === '#') { const c = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : ' '; }
    return ENT[e] !== undefined ? ENT[e] : m;
  });
}
function plainText(s) {
  return decodeEntities(String(s == null ? '' : s).replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|li|div|h\d|tr)>/gi, '\n').replace(/<[^>]+>/g, ''))
    .replace(/[ \t ]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
}
function findRecipe(node, depth = 0) {
  if (!node || depth > 8) return null;
  if (Array.isArray(node)) { for (const x of node) { const r = findRecipe(x, depth + 1); if (r) return r; } return null; }
  if (typeof node !== 'object') return null;
  const t = node['@type'];
  if (t === 'Recipe' || (Array.isArray(t) && t.includes('Recipe'))) return node;
  for (const k of ['@graph', 'mainEntity', 'mainEntityOfPage', 'itemListElement', 'item']) { const r = findRecipe(node[k], depth + 1); if (r) return r; }
  return null;
}
function flatSteps(x, out = []) {
  if (!x) return out;
  if (typeof x === 'string') { for (const l of plainText(x).split('\n')) if (l.trim()) out.push(l.trim()); }
  else if (Array.isArray(x)) x.forEach(y => flatSteps(y, out));
  else if (typeof x === 'object') {
    if (x.itemListElement) { if (x.name && typeof x.name === 'string') out.push(plainText(x.name).replace(/:?$/, ':')); flatSteps(x.itemListElement, out); }
    else flatSteps(x.text || x.name || '', out);
  }
  return out;
}
function isoMinutes(v) {
  const m = String(v || '').match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:\d+S)?)?$/i);
  if (!m) return 0;
  return (+m[1] || 0) * 1440 + (+m[2] || 0) * 60 + (+m[3] || 0);
}
function extractRecipe(html, pageUrl) {
  const re = /<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
  let m, rec = null;
  while (!rec && (m = re.exec(html))) {
    let j;
    try { j = JSON.parse(m[1].trim()); } catch (e) {
      try { j = JSON.parse(m[1].replace(/[\u0000-\u001f]+/g, ' ')); } catch (e2) { continue; }
    }
    rec = findRecipe(j);
  }
  if (!rec) return null;
  const ings = (Array.isArray(rec.recipeIngredient) ? rec.recipeIngredient : Array.isArray(rec.ingredients) ? rec.ingredients : [])
    .map(x => S.parseIngredientLine(plainText(x).replace(/\n/g, ' '))).filter(Boolean).slice(0, 60);
  const y = Array.isArray(rec.recipeYield) ? rec.recipeYield[0] : rec.recipeYield;
  const servings = Math.round(Number(String(y == null ? '' : y).match(/\d+/)));
  let image = rec.image;
  if (Array.isArray(image)) image = image[0];
  if (image && typeof image === 'object') image = image.url || image['@id'];
  try { image = image ? new URL(String(image), pageUrl).toString() : ''; } catch (e) { image = ''; }
  const time = isoMinutes(rec.totalTime) || (isoMinutes(rec.prepTime) + isoMinutes(rec.cookTime));
  return {
    name: S.cap(plainText(rec.name).replace(/\n/g, ' ')).slice(0, 80), ingredients: ings,
    instructions: flatSteps(rec.recipeInstructions).join('\n').slice(0, 8000),
    servings: servings >= 1 && servings <= 50 ? servings : 4,
    time: time > 0 && time <= 2880 ? time : null,
    image: /^https:\/\/[^\s"'<>\\]+$/i.test(image) ? image.slice(0, 600) : '',
    source: pageUrl
  };
}
async function importRecipe(key, urlStr) {
  const page = await fetchPage(String(urlStr || '').trim());
  let rec = extractRecipe(page.html, page.url);
  if ((!rec || !rec.name || !rec.ingredients.length) && API_KEY) {
    aiGate(key);
    const text = plainText(page.html.replace(/<(script|style|noscript|svg|header|footer|nav)[\s\S]*?<\/\1>/gi, ' '));
    const ai = await parseRecipeText(text);
    if (ai.name && ai.ingredients.length) rec = Object.assign(ai, { image: rec ? rec.image : '', source: page.url });
  }
  if (!rec || !rec.name || !rec.ingredients.length) throw fail(422, 'Sivulta ei löytynyt reseptiä. Kopioi ainekset ja ohje käsin.');
  return rec;
}

// ---------- Reititys ----------
const server = http.createServer(async (req, res) => {
  let url;
  try { url = new URL(req.url, 'http://x'); } catch (e) { res.writeHead(400); return res.end(); }
  const p = url.pathname;
  try {
    if (p === '/healthz') return send(req, res, 200, { ok: true, build: BUILD });

    if (!p.startsWith('/api/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, SEC); return res.end(); }
      return serveStatic(req, res, url);
    }

    if (p === '/api/household' && req.method === 'POST') {
      // Azure antaa osoitteen muodossa "ip:portti" – portti pois, jotta raja koskee samaa lähettäjää
      const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim()
        .replace(/^\[(.+)\]:\d+$/, '$1').replace(/^(\d+\.\d+\.\d+\.\d+):\d+$/, '$1');
      if (!withinHourly('new', ip, 5)) throw fail(429, 'Liikaa yrityksiä. Yritä myöhemmin uudelleen.');
      if (householdCount() >= MAX_HOUSEHOLDS) throw fail(403, 'Uusien kotitalouksien luonti on suljettu tällä palvelimella.');
      const key = crypto.randomBytes(12).toString('hex');
      save(key, S.newState());
      return send(req, res, 200, { key });
    }

    const key = String(req.headers['x-key'] || '');
    if (!KEY_RE.test(key)) return send(req, res, 401, { error: 'Virheellinen linkki' });
    const s = load(key);
    if (!s) return send(req, res, 404, { error: 'Kotitaloutta ei löydy' });
    const meta = { ai: !!API_KEY, build: BUILD };

    if (p === '/api/state' && req.method === 'GET') {
      const since = Number(url.searchParams.get('since') || 0);
      const reply = () => {
        let cur;
        try { cur = load(key); } catch (e) { return send(req, res, 503, { error: e.message }); }
        if (!cur) return send(req, res, 404, { error: 'Kotitaloutta ei löydy' });
        if (cur.version === since) return send(req, res, 200, Object.assign({ version: cur.version, unchanged: true }, meta));
        send(req, res, 200, Object.assign({ version: cur.version, state: cur }, meta));
      };
      if (s.version !== since || url.searchParams.get('wait') !== '1') return reply();
      // Ei uutta: pidetään pyyntö auki, kunnes joku muuttaa tilaa tai aika täyttyy
      let done = false;
      const set = waiters.get(key) || new Set();
      waiters.set(key, set);
      const finish = answer => {
        if (done) return;
        done = true; clearTimeout(timer);
        const cur = waiters.get(key);
        if (cur) { cur.delete(wake); if (!cur.size) waiters.delete(key); }
        if (answer) reply();
      };
      const wake = () => finish(true);
      const timer = setTimeout(wake, LONG_POLL_MS);
      set.add(wake);
      res.on('close', () => finish(false));
      return;
    }

    if (req.method !== 'POST') return send(req, res, 405, { error: 'Väärä metodi' });
    const b = await body(req);

    if (p === '/api/ops') {
      const ops = Array.isArray(b.ops) ? b.ops.slice(0, 500) : [];
      for (const op of ops) { try { S.applyOp(s, op); } catch (e) { console.error('Operaatio epäonnistui:', op && op.type, e.message); } }
      if (ops.length) { s.version++; save(key, s); notify(key); }
      return send(req, res, 200, Object.assign({ version: s.version, state: s }, meta));
    }
    if (p === '/api/suggest') {
      aiGate(key);
      const count = Math.max(1, Math.min(9, Math.round(Number(b.count)) || 5));
      return send(req, res, 200, { recipes: await suggest(s, b.wish, count) });
    }
    if (p === '/api/prices') {
      const names = (Array.isArray(b.names) ? b.names : []).map(n => str(n)).filter(Boolean).slice(0, 80);
      if (!names.length) return send(req, res, 200, { prices: {} });
      aiGate(key);
      return send(req, res, 200, { prices: await estimatePrices(names) });
    }
    if (p === '/api/recipe-ai') {
      aiGate(key);
      if (b.mode === 'parse') {
        const rec = await parseRecipeText(b.text);
        if (!rec.name) throw fail(422, 'Tekstistä ei löytynyt reseptiä.');
        return send(req, res, 200, { recipe: rec });
      }
      return send(req, res, 200, await writeInstructions(b));
    }
    if (p === '/api/import') {
      if (!withinHourly('import', key, 30)) throw fail(429, 'Liikaa tuonteja. Yritä hetken päästä uudelleen.');
      return send(req, res, 200, { recipe: await importRecipe(key, b.url) });
    }
    return send(req, res, 404, { error: 'Tuntematon osoite' });
  } catch (e) {
    if (!e.status) console.error(e);
    send(req, res, e.status || 500, { error: e.status ? e.message : 'Palvelinvirhe' });
  }
});

if (require.main === module) {
  server.listen(PORT, () => console.log(`Kauppalista ${BUILD} kuuntelee portissa ${PORT}, data: ${DATA_DIR}, Claude: ${API_KEY ? MODEL : 'ei käytössä'}`));
  setInterval(() => { for (const [k, list] of hourly) if (!list.some(t => Date.now() - t < 3600e3)) hourly.delete(k); }, 3600e3).unref();
  process.on('SIGTERM', () => {
    for (const key of [...waiters.keys()]) notify(key);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  });
}

module.exports = { extractRecipe, isBlockedIPv4, checkPublicUrl, plainText, isoMinutes };
