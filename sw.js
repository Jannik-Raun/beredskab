/* Service worker: offline-cache og daglig tjek (Periodic Background Sync, kun Android/Chromium). */
importScripts('data.js');

var CACHE = 'beredskab-v10'; // Skal matche APP_VERSION i data.js
var FILER = ['./', 'index.html', 'styles.css', 'app.js', 'data.js', 'manifest.webmanifest',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    // cache: 'reload' springer browserens egen cache over, så en ny version ikke får gamle filer med
    return c.addAll(FILER.map(function (f) { return new Request(f, { cache: 'reload' }); }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (navne) {
    return Promise.all(navne.filter(function (n) { return n !== CACHE; }).map(function (n) { return caches.delete(n); }));
  }).then(function () { return self.clients.claim(); }));
});

/* Stale-while-revalidate: svar straks fra cache (virker offline), hent ny version i baggrunden.
   En opdatering på serveren slår derfor igennem ved næste åbning. */
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  var noegle = req.mode === 'navigate' ? 'index.html' : req;
  e.respondWith(caches.open(CACHE).then(function (c) {
    return c.match(noegle, { ignoreSearch: true }).then(function (cached) {
      var net = fetch(req, { cache: 'no-cache' }).then(function (res) {
        if (res && res.ok) c.put(noegle, res.clone());
        return res;
      }).catch(function () { return cached; });
      return cached || net;
    });
  }));
});

/* Dagligt tjek: højst én notifikation pr. dag, og kun hvis noget kræver handling. */
self.addEventListener('periodicsync', function (e) {
  if (e.tag !== 'beredskab-tjek') return;
  e.waitUntil(tjekOgNotificer());
});

function tjekOgNotificer() {
  var idag = isoDato(new Date());
  return Promise.all([idbHent('state'), idbHent('sidstNotificeret')]).then(function (r) {
    var state = r[0], sidst = r[1];
    if (!state || !state.varer || sidst === idag) return;
    var varsel = (state.settings && state.settings.varselDage) || 60;
    var udl = 0, snart = 0, under = 0;
    state.varer.forEach(function (v) {
      var m = varensMinimum(v, idag);
      if (m && m.under) under++;
      var f = varensFrist(v, idag, varsel);
      if (!f) return;
      if (f.niveau === 'kritisk') udl++; else if (f.niveau === 'advarsel') snart++;
    });
    if (!udl && !snart && !under) return;
    var dele = [];
    if (udl) dele.push(udl + (udl === 1 ? ' vare er udløbet' : ' varer er udløbet') );
    if (snart) dele.push(snart + (snart === 1 ? ' vare udløber snart' : ' varer udløber snart'));
    if (under) dele.push(under + (under === 1 ? ' vare er under minimum' : ' varer er under minimum'));
    return self.registration.showNotification('Beredskab', {
      body: dele.join(', ') + '.',
      icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'beredskab'
    }).then(function () { return idbGem('sidstNotificeret', idag); });
  });
}

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(function (vinduer) {
    for (var i = 0; i < vinduer.length; i++) { if ('focus' in vinduer[i]) return vinduer[i].focus(); }
    return self.clients.openWindow('./#overblik');
  }));
});
