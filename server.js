// Kauppalista – jaettu kauppalista kahdelle. Ei ulkoisia riippuvuuksia.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 8080;
// Azure App Service (Linux): /home on pysyvä levy.
const DATA_DIR = process.env.DATA_DIR || (process.env.WEBSITE_SITE_NAME ? '/home/data/kauppalista' : path.join(__dirname, 'data'));
const PUBLIC_DIR = path.join(__dirname, 'public');
const API_KEY = process.env.ANTHROPIC_API_KEY || '';
const MODEL = process.env.CLAUDE_MODEL || 'claude-haiku-5-5';

fs.mkdirSync(DATA_DIR, { recursive: true });

const KEY_RE = /^[a-z0-9]{20,40}$/;
const { DAYS, newState, applyOp, num, str } = require('./public/shared.js');

// --- Tallennus (muisti + levy) ---
const cache = new Map();
const timers = new Map();
function file(key) { return path.join(DATA_DIR, key + '.json'); }
function load(key) {
  if (cache.has(key)) return cache.get(key);
  try {
    const s = JSON.parse(fs.readFileSync(file(key), 'utf8'));
    cache.set(key, s);
    return s;
  } catch { return null; }
}
function save(key, s) {
  cache.set(key, s);
  clearTimeout(timers.get(key));
  timers.set(key, setTimeout(() => {
    const tmp = file(key) + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(s));
    fs.renameSync(tmp, file(key));
  }, 300));
}

// --- Claude ---
async function askClaude(system, user, maxTokens = 1500) {
  if (!API_KEY) { const e = new Error('Claude-avainta ei ole asetettu palvelimelle.'); e.status = 503; throw e; }
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: MODEL, max_tokens: maxTokens, system, messages: [{ role: 'user', content: user }] })
  });
  if (!r.ok) { const e = new Error('Claude-kutsu epäonnistui (' + r.status + ')'); e.status = 502; throw e; }
  const data = await r.json();
  const text = (data.content || []).map(c => c.text || '').join('');
  const m = text.match(/[\[{][\s\S]*[\]}]/);
  return JSON.parse(m ? m[0] : text);
}

async function suggest(s, wish) {
  const recent = s.mealHistory.slice(0, 25).join(', ') || '(ei vielä)';
  const favs = Object.values(s.favorites).sort((a, b) => b.count - a.count).slice(0, 30).map(f => f.name).join(', ');
  const planned = DAYS.flatMap(d => s.meals[d].map(m => m.name)).join(', ') || '(tyhjä)';
  const out = await askClaude(
    'Olet suomalaisen kahden aikuisen kotitalouden ruokasuunnittelija. Ehdota arkeen sopivia, suomalaisista kaupoista saatavilla olevista aineksista tehtäviä ruokia. Vastaa VAIN JSON-taulukolla: [{"name":"Ruoan nimi","ingredients":[{"name":"ainesosa","qty":"määrä"}]}]. Ainesosien nimet kaupan tuotteina (esim. "kanan rintafilee", "kerma"), määrät kahdelle hengelle. Jätä pois suola, pippuri ja öljy.',
    `Ehdota 5 ruokaa tälle viikolle.\nToive: ${str(wish, 300) || '(ei erityistä)'}\nAiemmin syötyjä ruokia (vaihtelua, mutta samaa makua): ${recent}\nUsein ostettuja tuotteita: ${favs}\nJo suunniteltu tälle viikolle: ${planned}`
  );
  return (Array.isArray(out) ? out : []).slice(0, 8);
}

async function estimatePrices(names) {
  const out = await askClaude(
    'Arvioi suomalaisen ruokakaupan (Prisma/K-Citymarket/Lidl, Helsinki) tyypillinen hinta euroina tavalliselle pakkauskoolle. Vastaa VAIN JSON-oliolla {"tuotenimi": hinta_numerona}.',
    'Tuotteet:\n' + names.map(n => '- ' + n).join('\n'), 1000
  );
  const res = {};
  for (const [k, v] of Object.entries(out || {})) { const x = num(v); if (x != null && x < 500) res[k] = x; }
  return res;
}

// --- HTTP ---
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };

function send(res, code, obj) {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(obj));
}
function body(req) {
  return new Promise((resolve, reject) => {
    let d = '';
    req.on('data', c => { d += c; if (d.length > 200000) { reject(new Error('liian suuri')); req.destroy(); } });
    req.on('end', () => { try { resolve(d ? JSON.parse(d) : {}); } catch (e) { reject(e); } });
  });
}
const aiCalls = new Map(); // key -> [ajat]
function aiAllowed(key) {
  const now = Date.now();
  const list = (aiCalls.get(key) || []).filter(t => now - t < 3600e3);
  if (list.length >= 30) return false;
  list.push(now); aiCalls.set(key, list); return true;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  try {
    if (p === '/healthz') return send(res, 200, { ok: true });

    if (p === '/api/household' && req.method === 'POST') {
      const key = crypto.randomBytes(16).toString('hex').replace(/[^a-z0-9]/g, '').slice(0, 24);
      save(key, newState());
      return send(res, 200, { key });
    }

    if (p.startsWith('/api/')) {
      const key = String(req.headers['x-key'] || '');
      if (!KEY_RE.test(key)) return send(res, 401, { error: 'Virheellinen linkki' });
      const s = load(key);
      if (!s) return send(res, 404, { error: 'Kotitaloutta ei löydy' });

      if (p === '/api/state' && req.method === 'GET') {
        const since = Number(url.searchParams.get('since') || 0);
        if (since === s.version) return send(res, 200, { version: s.version, unchanged: true });
        return send(res, 200, { version: s.version, state: s, ai: !!API_KEY });
      }
      if (p === '/api/ops' && req.method === 'POST') {
        const b = await body(req);
        const ops = Array.isArray(b.ops) ? b.ops.slice(0, 200) : [];
        for (const op of ops) applyOp(s, op || {});
        if (ops.length) { s.version++; save(key, s); }
        return send(res, 200, { version: s.version, state: s, ai: !!API_KEY });
      }
      if (p === '/api/suggest' && req.method === 'POST') {
        if (!aiAllowed(key)) return send(res, 429, { error: 'Liikaa pyyntöjä, yritä myöhemmin.' });
        const b = await body(req);
        return send(res, 200, { meals: await suggest(s, b.wish) });
      }
      if (p === '/api/prices' && req.method === 'POST') {
        if (!aiAllowed(key)) return send(res, 429, { error: 'Liikaa pyyntöjä, yritä myöhemmin.' });
        const b = await body(req);
        const names = (Array.isArray(b.names) ? b.names : []).map(n => str(n)).filter(Boolean).slice(0, 60);
        return send(res, 200, { prices: names.length ? await estimatePrices(names) : {} });
      }
      return send(res, 404, { error: 'Tuntematon' });
    }

    // Staattiset tiedostot
    let f = p === '/' ? '/index.html' : p;
    const full = path.normalize(path.join(PUBLIC_DIR, f));
    if (!full.startsWith(PUBLIC_DIR)) return send(res, 403, { error: 'Kielletty' });
    fs.readFile(full, (err, data) => {
      if (err) {
        // SPA-reitit -> index.html
        return fs.readFile(path.join(PUBLIC_DIR, 'index.html'), (e2, d2) => {
          res.writeHead(e2 ? 404 : 200, { 'content-type': MIME['.html'] }); res.end(d2 || 'Ei löydy');
        });
      }
      res.writeHead(200, {
        'content-type': MIME[path.extname(full)] || 'application/octet-stream',
        'cache-control': f === '/sw.js' || f === '/index.html' ? 'no-cache' : 'public, max-age=3600'
      });
      res.end(data);
    });
  } catch (e) {
    send(res, e.status || 500, { error: e.message || 'Virhe' });
  }
});

server.listen(PORT, () => console.log('Kauppalista kuuntelee portissa ' + PORT + ', data: ' + DATA_DIR));
