// Yhteinen logiikka palvelimelle ja selaimelle: tila ja muutosoperaatiot.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Shared = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const DAYS = ['ma', 'ti', 'ke', 'to', 'pe', 'la', 'su'];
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
    const x = Number(String(v).replace(',', '.'));
    return Number.isFinite(x) && x >= 0 ? Math.round(x * 100) / 100 : null;
  };

  function newState() {
    return {
      version: 1,
      items: [],
      favorites: {},
      meals: Object.fromEntries(DAYS.map(d => [d, []])),
      mealHistory: [],
      stores: [{ id: 'oletus', name: 'Oletusjärjestys', order: DEFAULT_CATS.slice() }],
      storeId: 'oletus',
      budget: 150,
      purchases: [],
      pantry: {},
      createdAt: new Date().toISOString()
    };
  }

  function learn(s, it, inc) {
    const k = it.name.toLowerCase();
    const f = s.favorites[k] || { name: it.name, cat: it.cat, count: 0, price: null, pinned: false };
    f.name = it.name; f.cat = it.cat || f.cat;
    if (it.price != null) f.price = it.price;
    f.count += inc;
    s.favorites[k] = f;
  }

  function applyOp(s, op) {
    switch (op.type) {
      case 'add': {
        const name = str(op.item && op.item.name);
        if (!name) return;
        if (s.items.some(i => i.id === op.item.id)) return;
        const it = {
          id: str(op.item.id, 40) || uid(), name,
          qty: str(op.item.qty, 30), cat: str(op.item.cat, 40) || 'Muut',
          done: false, by: str(op.item.by, 30), meal: str(op.item.meal, 60),
          price: num(op.item.price), addedAt: op.item.addedAt || Date.now()
        };
        s.items.push(it);
        learn(s, it, 1);
        break;
      }
      case 'update': {
        const it = s.items.find(i => i.id === op.id);
        if (!it) return;
        const p = op.patch || {};
        if ('name' in p) it.name = str(p.name) || it.name;
        if ('qty' in p) it.qty = str(p.qty, 30);
        if ('cat' in p) it.cat = str(p.cat, 40) || 'Muut';
        if ('done' in p) it.done = !!p.done;
        if ('price' in p) it.price = num(p.price);
        if ('cat' in p || 'price' in p || 'name' in p) learn(s, it, 0);
        break;
      }
      case 'delete': s.items = s.items.filter(i => i.id !== op.id); break;
      case 'clearDone': s.items = s.items.filter(i => !i.done); break;
      case 'fav': {
        const k = str(op.name).toLowerCase();
        if (!s.favorites[k]) return;
        if (op.remove) delete s.favorites[k];
        else if ('pinned' in op) s.favorites[k].pinned = !!op.pinned;
        break;
      }
      case 'setDay': {
        if (!DAYS.includes(op.day) || !Array.isArray(op.meals)) return;
        s.meals[op.day] = op.meals.slice(0, 10).map(m => ({
          id: str(m.id, 40) || uid(), name: str(m.name),
          ingredients: (Array.isArray(m.ingredients) ? m.ingredients : []).slice(0, 40)
            .map(g => ({ name: str(g.name), qty: str(g.qty, 30) })).filter(g => g.name)
        })).filter(m => m.name);
        for (const m of s.meals[op.day]) {
          s.mealHistory = [m.name, ...s.mealHistory.filter(n => n.toLowerCase() !== m.name.toLowerCase())].slice(0, 60);
        }
        break;
      }
      case 'clearWeek': s.meals = Object.fromEntries(DAYS.map(d => [d, []])); break;
      case 'stores': {
        if (!Array.isArray(op.stores) || !op.stores.length) return;
        s.stores = op.stores.slice(0, 20).map(st => ({
          id: str(st.id, 40) || uid(), name: str(st.name, 50) || 'Kauppa',
          order: (Array.isArray(st.order) ? st.order : DEFAULT_CATS).map(c => str(c, 40)).filter(Boolean)
        }));
        if (!s.stores.some(st => st.id === s.storeId)) s.storeId = s.stores[0].id;
        break;
      }
      case 'store': if (s.stores.some(st => st.id === op.id)) s.storeId = op.id; break;
      case 'budget': { const b = num(op.value); if (b != null) s.budget = b; break; }
      case 'purchase': {
        const a = num(op.amount);
        if (a == null) return;
        const date = str(op.date, 40) || new Date().toISOString();
        if (s.purchases.some(p => p.date === date)) return;
        s.purchases.push({ date, amount: a, by: str(op.by, 30) });
        s.purchases = s.purchases.slice(-200);
        break;
      }
      case 'pantryAdd': {
        const name = str(op.name, 60); if (!name) return;
        s.pantry = s.pantry || {};
        const k = name.toLowerCase();
        if (!s.pantry[k]) s.pantry[k] = { name: name.charAt(0).toUpperCase() + name.slice(1), addedAt: op.at || Date.now() };
        break;
      }
      case 'pantryRemove': { if (s.pantry) delete s.pantry[str(op.name, 60).toLowerCase()]; break; }
      case 'deletePurchase': s.purchases = s.purchases.filter(p => p.date !== op.date); break;
      default: return;
    }
  }

  function atHome(s, name) {
    const p = s.pantry || {}; const n = String(name || '').trim().toLowerCase();
    if (!n) return null;
    if (p[n]) return p[n];
    const words = ' ' + n.replace(/[^a-zåäö0-9-]+/g, ' ') + ' ';
    for (const k of Object.keys(p)) if (words.includes(' ' + k + ' ')) return p[k];
    return null;
  }

  return { atHome, DAYS, DEFAULT_CATS, newState, applyOp, uid, num, str };
});
