// Käynnistys.
'use strict';
loadLocal();
rebuild();
render();
firstSync();
if (ui.shop) setAwake(true);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => { /* toimii ilmankin */ });
// Päivän vaihtuessa "tänään" siirtyy oikealle päivälle
let shownDay = today();
setInterval(() => { if (today() !== shownDay && document.visibilityState === 'visible') { shownDay = today(); render(); } }, 60000);
