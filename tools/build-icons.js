// Kokoaa käytetyt Lucide-kuvakkeet (ISC-lisenssi) tiedostoon public/icons.js.
// Aja: npm i --no-save lucide-static && node tools/build-icons.js [polku/node_modules]
'use strict';
const fs = require('fs'), path = require('path');
const root = process.argv[2] || path.join(__dirname, '..', 'node_modules');
const dir = path.join(root, 'lucide-static', 'icons');
const NAMES = [
  // välilehdet ja yleiset
  'list-checks', 'calendar-days', 'book-open', 'house', 'settings', 'plus', 'x', 'check', 'chevron-left', 'chevron-right', 'chevron-down', 'chevron-up',
  'search', 'star', 'trash-2', 'pencil', 'share', 'copy', 'clock', 'users', 'shopping-cart', 'sparkles', 'link', 'minus', 'ellipsis', 'store',
  'grip-vertical', 'undo-2', 'sun', 'moon', 'download', 'refresh-cw', 'cloud-off', 'timer', 'play', 'calendar-plus', 'receipt', 'external-link',
  'info', 'shuffle', 'list-plus', 'utensils', 'chef-hat', 'arrow-up', 'arrow-down', 'circle-check', 'maximize-2', 'user', 'heart', 'tag', 'wallet', 'notebook-pen', 'clipboard-paste', 'log-out', 'smartphone',
  // osastot
  'apple', 'croissant', 'beef', 'milk', 'microwave', 'wheat', 'snowflake', 'cup-soda', 'candy', 'spray-can', 'shopping-basket',
  // reseptit
  'fish', 'drumstick', 'carrot', 'soup', 'pizza', 'salad', 'egg-fried', 'sandwich', 'cake-slice', 'cooking-pot'
];
const out = {};
for (const n of NAMES) {
  const f = path.join(dir, n + '.svg');
  if (!fs.existsSync(f)) { console.error('PUUTTUU: ' + n); process.exitCode = 1; continue; }
  const svg = fs.readFileSync(f, 'utf8');
  out[n] = svg.replace(/<!--[\s\S]*?-->/g, '').replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').replace(/\s*\n\s*/g, '').trim();
}
const js = '// Lucide-kuvakkeet (https://lucide.dev, ISC-lisenssi). Luotu tools/build-icons.js:llä – älä muokkaa käsin.\n' +
  "'use strict';\nconst ICON = " + JSON.stringify(out, null, 0).replace(/","/g, '",\n"') + ';\n';
fs.writeFileSync(path.join(__dirname, '..', 'public', 'icons.js'), js);
console.log(Object.keys(out).length + ' kuvaketta, ' + js.length + ' tavua');
