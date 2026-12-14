/* Tjekliste og fælles beregninger.
   Filen bruges både af appen og af service workeren (importScripts),
   så den må ikke røre window eller document.

   Kilde: Styrelsen for Samfundssikkerhed, "Forberedt på kriser" (2026),
   inkl. Fødevarestyrelsens forslag til mad for én person i tre døgn.
   Punkter markeret valgfri: true er ekstra forslag (bl.a. BoGodt #1 2025). */

/* Versionsnummer, vises nederst under Mere. Tæl op ved hver udgivelse, sammen med CACHE i sw.js. */
var APP_VERSION = 10;

var KATEGORIER = [
  { key: 'vand', navn: 'Drikkevand' },
  { key: 'mad', navn: 'Mad' },
  { key: 'medicin', navn: 'Medicin og førstehjælp' },
  { key: 'hygiejne', navn: 'Hygiejne og toilet' },
  { key: 'varme', navn: 'Varme' },
  { key: 'strom', navn: 'Nødstrøm og lys' },
  { key: 'betaling', navn: 'Betaling' },
  { key: 'kommunikation', navn: 'Kommunikation' },
  { key: 'dyr', navn: 'Dyr' },
  { key: 'plan', navn: 'Plan og særlige behov' }
];

/* type:
   pr_person_doegn  maengde × personer × døgn (rundes op)
   pr_person        maengde × personer
   pr_jod           maengde × antal personer, der skal have jodtabletter
   fast             maengde pr. husstand
   opgave           noget, man gør eller har styr på (afkrydses) */
var KRAV = [
  { key: 'vand', kat: 'vand', navn: 'Drikkevand', enhed: 'L', type: 'pr_person_doegn', maengde: 3,
    hint: '3 liter pr. person pr. døgn. Postevand kan opbevares i en lukket dunk i flere måneder. Flaskevand opbevares køligt og mørkt.' },
  { key: 'vanddunk', kat: 'vand', navn: 'Vanddunk til fødevarer', enhed: 'stk', type: 'fast', maengde: 1, valgfri: true },

  { key: 'knaekbroed', kat: 'mad', navn: 'Knækbrød', enhed: 'g', type: 'pr_person_doegn', maengde: 500 / 3, hint: 'Ca. 500 g pr. person til tre døgn (2 pakker).' },
  { key: 'fisk', kat: 'mad', navn: 'Konserves med kød eller fisk', enhed: 'g', type: 'pr_person_doegn', maengde: 300 / 3, hint: 'Ca. 300 g pr. person til tre døgn, fx 3 dåser makrel i tomat.' },
  { key: 'baelg', kat: 'mad', navn: 'Konserves med bælgfrugter', enhed: 'g', type: 'pr_person_doegn', maengde: 300 / 3, hint: 'Ca. 300 g pr. person til tre døgn, fx kikærter eller kidneybønner.' },
  { key: 'groent', kat: 'mad', navn: 'Konserves med grøntsager', enhed: 'g', type: 'pr_person_doegn', maengde: 1500 / 3, hint: 'Ca. 1,5 kg pr. person til tre døgn (3-4 dåser).' },
  { key: 'pasta', kat: 'mad', navn: 'Pasta eller couscous', enhed: 'g', type: 'pr_person_doegn', maengde: 500 / 3, hint: 'Ca. 500 g pr. person til tre døgn.' },
  { key: 'gryn', kat: 'mad', navn: 'Gryn', enhed: 'g', type: 'pr_person_doegn', maengde: 500 / 3, hint: 'Ca. 500 g pr. person til tre døgn, fx havregryn.' },
  { key: 'noedder', kat: 'mad', navn: 'Nødder eller peanutbutter', enhed: 'g', type: 'pr_person_doegn', maengde: 100 / 3, hint: 'Ca. 100 g pr. person til tre døgn.' },
  { key: 'olie', kat: 'mad', navn: 'Planteolie eller pesto', enhed: 'stk', type: 'fast', maengde: 1 },
  { key: 'soedt', kat: 'mad', navn: 'Tørret frugt, syltetøj eller honning', enhed: 'stk', type: 'fast', maengde: 1 },
  { key: 'maelk', kat: 'mad', navn: 'Mælkepulver, holdbar mælk eller plantedrik', enhed: 'stk', type: 'fast', maengde: 1, valgfri: true },
  { key: 'toerkost', kat: 'mad', navn: 'Tørkost eller frysetørrede måltider', enhed: 'stk', type: 'fast', maengde: 1, valgfri: true },
  { key: 'koger', kat: 'mad', navn: 'Stormkøkken, gasblus eller grill', enhed: 'stk', type: 'fast', maengde: 1,
    hint: 'Så du kan lave mad uden strøm og bygas. Brug det aldrig indendørs: risiko for kulilteforgiftning.' },
  { key: 'braendstof', kat: 'mad', navn: 'Brændstof til kogeren', enhed: 'stk', type: 'fast', maengde: 1, hint: 'Fx gaspatron eller sprit.' },

  { key: 'fastmedicin', kat: 'medicin', navn: 'Fast medicin til 7 døgn', enhed: 'pakke', type: 'fast', maengde: 1, valgfri: true,
    hint: 'Hvis nogen i husstanden tager medicin fast, skal der være til syv døgn.' },
  { key: 'smertestillende', kat: 'medicin', navn: 'Smertestillende i håndkøb', enhed: 'pakke', type: 'fast', maengde: 1 },
  { key: 'foerstehjaelp', kat: 'medicin', navn: 'Førstehjælpskasse', enhed: 'stk', type: 'fast', maengde: 1,
    hint: 'Plastre, kompresser og forbindinger, termometer, sårrens og desinfektion.' },
  { key: 'pleje', kat: 'medicin', navn: 'Nødvendige plejeartikler', enhed: 'stk', type: 'fast', maengde: 1, valgfri: true },
  { key: 'jod', kat: 'medicin', navn: 'Jodtabletter', enhed: 'pakke', type: 'pr_jod', maengde: 1,
    hint: 'Til personer under 40 år samt gravide og ammende. Fås i håndkøb på apoteket.' },

  { key: 'toiletpapir', kat: 'hygiejne', navn: 'Toiletpapir', enhed: 'pakke', type: 'fast', maengde: 1 },
  { key: 'haandsprit', kat: 'hygiejne', navn: 'Hånddesinfektion', enhed: 'stk', type: 'fast', maengde: 1 },
  { key: 'vaadservietter', kat: 'hygiejne', navn: 'Vådservietter', enhed: 'pakke', type: 'fast', maengde: 1 },
  { key: 'affaldsposer', kat: 'hygiejne', navn: 'Solide affaldsposer til afføring', enhed: 'pakke', type: 'fast', maengde: 1,
    hint: 'Hvis toilettet ikke kan skylle: spænd posen ud over kummen, brug den, luk den og smid den ud som restaffald.' },
  { key: 'tandboerste', kat: 'hygiejne', navn: 'Tandbørste, tandpasta mv.', enhed: 'stk', type: 'fast', maengde: 1 },
  { key: 'bind', kat: 'hygiejne', navn: 'Bleer, bind og tamponer', enhed: 'pakke', type: 'fast', maengde: 1, valgfri: true },

  { key: 'taepper', kat: 'varme', navn: 'Tæpper og dyner', enhed: 'stk', type: 'pr_person', maengde: 1 },
  { key: 'toej', kat: 'varme', navn: 'Varmt tøj klar til alle', type: 'opgave' },

  { key: 'powerbank', kat: 'strom', navn: 'Powerbank eller batteripakke', enhed: 'stk', type: 'fast', maengde: 1, eftersyn: 3,
    hint: 'Oplad den løbende, så den er klar.' },
  { key: 'lommelygte', kat: 'strom', navn: 'Lommelygte', enhed: 'stk', type: 'fast', maengde: 1 },
  { key: 'batterier', kat: 'strom', navn: 'Ekstra batterier', enhed: 'pakke', type: 'fast', maengde: 1, hint: 'Passer de til lygten og radioen?' },
  { key: 'pandelampe', kat: 'strom', navn: 'Pandelampe', enhed: 'stk', type: 'fast', maengde: 1, valgfri: true },
  { key: 'stearinlys', kat: 'strom', navn: 'Stearinlys', enhed: 'pakke', type: 'fast', maengde: 1, valgfri: true },
  { key: 'taendstikker', kat: 'strom', navn: 'Tændstikker eller stormtændstikker', enhed: 'pakke', type: 'fast', maengde: 1, valgfri: true },

  { key: 'kort', kat: 'betaling', navn: 'To betalingskort af forskellige mærker, og du kan pinkoderne', type: 'opgave',
    hint: 'Offline-kortbetaling virker de fleste steder kun med pinkode.' },
  { key: 'kontanter', kat: 'betaling', navn: 'Kontanter i mønter og små sedler', enhed: 'kr', type: 'pr_person', maengde: 250 },
  { key: 'mobilbank', kat: 'betaling', navn: 'Mobilbank på telefonen', type: 'opgave' },

  { key: 'radio', kat: 'kommunikation', navn: 'FM-radio på batteri, håndsving eller solceller', enhed: 'stk', type: 'fast', maengde: 1,
    hint: 'DR sender beredskabsmeddelelser på P4. En bilradio kan også bruges.' },
  { key: 'p4', kat: 'kommunikation', navn: 'Kend din lokale P4-frekvens', type: 'opgave', hint: 'Find den på kriseinformation.dk.' },
  { key: 'telefonliste', kat: 'kommunikation', navn: 'Liste med vigtige telefonnumre på papir', type: 'opgave' },
  { key: 'aftaler', kat: 'kommunikation', navn: 'Aftaler med dine nærmeste om, hvad I gør', type: 'opgave' },

  { key: 'dyrmad', kat: 'dyr', navn: 'Mad og vand til dyr', enhed: 'stk', type: 'fast', maengde: 1 },
  { key: 'dyrmedicin', kat: 'dyr', navn: 'Medicin til dyr', enhed: 'pakke', type: 'fast', maengde: 1, valgfri: true },
  { key: 'dyrandet', kat: 'dyr', navn: 'Andre nødvendige produkter til dyr', enhed: 'stk', type: 'fast', maengde: 1, valgfri: true },

  { key: 'hjaelp', kat: 'plan', navn: 'Ved, hvem du kan hjælpe, og hvem der kan hjælpe dig', type: 'opgave' },
  { key: 'saarbare', kat: 'plan', navn: 'Tjekket børn, ældre og andre, der kan få brug for hjælp', type: 'opgave' },
  { key: 'information', kat: 'plan', navn: 'Tænkt over, hvem der har svært ved at modtage information', type: 'opgave' },
  { key: 'udsat', kat: 'plan', navn: 'Tjekket, om du bor i et udsat område, fx for oversvømmelse', type: 'opgave' },
  { key: 'transport', kat: 'plan', navn: 'Plan, hvis den normale transport stopper', type: 'opgave' }
];

var KRAV_MAP = KRAV.reduce(function (m, k) { m[k.key] = k; return m; }, {});

var KRAV_TYPER = {
  pr_person_doegn: 'Pr. person pr. døgn',
  pr_person: 'Pr. person',
  fast: 'Fast mængde for husstanden',
  pr_jod: 'Pr. person, der skal have jodtabletter',
  opgave: 'Opgave, der krydses af'
};

/* Din tjekliste: myndighedernes punkter med dine tilpasninger, plus dine egne punkter.
   state.kravTilpas = { key: { navn?, kat?, type?, maengde?, enhed?, valgfri?, hint?, skjult? } }
   state.egneKrav   = [ { key: 'egen-…', kat, navn, type, maengde, enhed, valgfri, hint } ]
   Returnerer { liste, map }. Skjulte punkter er med i map (så varer kan slå dem op), men markeret skjult. */
function byggKrav(state) {
  var tilpas = (state && state.kravTilpas) || {}, egne = (state && state.egneKrav) || [];
  var liste = [], map = {};
  for (var i = 0; i < KRAV.length; i++) {
    var k = KRAV[i], t = tilpas[k.key];
    var n = t ? Object.assign({}, k, t, { standard: k, tilpasset: true }) : k;
    liste.push(n); map[n.key] = n;
  }
  for (var j = 0; j < egne.length; j++) {
    var e = Object.assign({}, egne[j], { eget: true });
    liste.push(e); map[e.key] = e;
  }
  return { liste: liste, map: map };
}

var ENHEDER = { L: 'L', g: 'g', stk: 'stk.', pakke: 'pk.', kr: 'kr.' };

/* ---------- Lager på enheden (IndexedDB, én nøgle pr. post) ---------- */
var DB_NAVN = 'beredskab';
var _dbLoefte = null;
function aabnDb() {
  if (!_dbLoefte) {
    _dbLoefte = new Promise(function (ok, fejl) {
      var r = indexedDB.open(DB_NAVN, 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('kv'); };
      r.onsuccess = function () { ok(r.result); };
      r.onerror = function () { _dbLoefte = null; fejl(r.error); };
    });
  }
  return _dbLoefte;
}
function idbHent(noegle) {
  return aabnDb().then(function (db) {
    return new Promise(function (ok, fejl) {
      var r = db.transaction('kv', 'readonly').objectStore('kv').get(noegle);
      r.onsuccess = function () { ok(r.result); };
      r.onerror = function () { fejl(r.error); };
    });
  });
}
function idbGem(noegle, vaerdi) {
  return aabnDb().then(function (db) {
    return new Promise(function (ok, fejl) {
      var tx = db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(vaerdi, noegle);
      tx.oncomplete = function () { ok(); };
      tx.onerror = function () { fejl(tx.error); };
    });
  });
}

/* ---------- Datoer (lokal tid, ISO yyyy-mm-dd) ---------- */
function isoDato(d) {
  var m = d.getMonth() + 1, dag = d.getDate();
  return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (dag < 10 ? '0' : '') + dag;
}
function fraIso(s) {
  var p = s.split('-');
  return new Date(+p[0], +p[1] - 1, +p[2]);
}
function plusDage(iso, n) {
  var d = fraIso(iso); d.setDate(d.getDate() + n); return isoDato(d);
}
function plusMaaneder(iso, n) {
  var d = fraIso(iso), dag = d.getDate();
  d.setDate(1); d.setMonth(d.getMonth() + n);
  // Undgå at 31. januar + 1 måned bliver til 3. marts
  var sidste = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(dag, sidste));
  return isoDato(d);
}
function dageMellem(fraIsoDato, tilIsoDato) {
  // Math.round udligner sommertidsskift (23/25-timers døgn)
  return Math.round((fraIso(tilIsoDato) - fraIso(fraIsoDato)) / 86400000);
}

/* ---------- Status pr. vare ---------- */
/* Returnerer { dato, grund: 'udloeb'|'eftersyn', niveau: 'kritisk'|'advarsel'|'ok', dage } eller null */
function varensFrist(v, idag, varselDage) {
  var kandidater = [];
  if (v.udloeb) kandidater.push({ dato: v.udloeb, grund: 'udloeb' });
  if (+v.eftersynMdr > 0) {
    var basis = v.sidstTjekket || v.oprettet || idag;
    kandidater.push({ dato: plusMaaneder(basis, +v.eftersynMdr), grund: 'eftersyn' });
  }
  if (!kandidater.length) return null;
  kandidater.sort(function (a, b) { return a.dato < b.dato ? -1 : a.dato > b.dato ? 1 : 0; });
  var f = kandidater[0];
  f.dage = dageMellem(idag, f.dato);
  // Holdbarhedsdatoen er sidste gode dag; eftersyn er forfaldent på selve dagen.
  var overskredet = f.grund === 'udloeb' ? f.dage < 0 : f.dage <= 0;
  f.niveau = overskredet ? 'kritisk' : (f.dage <= varselDage ? 'advarsel' : 'ok');
  return f;
}

function erUdloebet(v, idag) { return !!v.udloeb && v.udloeb < idag; }

/* Minimum for varer, der ikke hører til et tjeklistepunkt (punkter har deres eget mål).
   Udløbne varer tæller som 0. Returnerer { har, min, under } eller null. */
function varensMinimum(v, idag) {
  if (v.krav || !(+v.minimum > 0)) return null;
  var har = erUdloebet(v, idag) ? 0 : (+v.antal || 0) * (+v.stoerrelse || 1);
  return { har: har, min: +v.minimum, under: har < +v.minimum };
}

/* ---------- Mål og dækning pr. tjeklistepunkt ---------- */
function kravMaal(k, s) {
  switch (k.type) {
    case 'pr_person_doegn': return Math.ceil(Math.round(k.maengde * s.personer * s.doegn * 100) / 100);
    case 'pr_person': return k.maengde * s.personer;
    case 'pr_jod': return k.maengde * s.jod;
    case 'fast': return k.maengde;
    default: return 1;
  }
}

function kravGaelder(k, s) {
  if (k.kat === 'dyr' && !(s.dyr > 0)) return false;
  if (k.type === 'pr_jod' && !(s.jod > 0)) return false;
  return true;
}

/* Én gennemløb af varerne: summerer mængde pr. krav (udløbne tæller ikke med). */
function beregnDaekning(state, idag, kravListe) {
  var alle = kravListe || byggKrav(state).liste;
  var har = {};
  for (var i = 0; i < state.varer.length; i++) {
    var v = state.varer[i];
    if (!v.krav || erUdloebet(v, idag)) continue;
    har[v.krav] = (har[v.krav] || 0) + (+v.antal || 0) * (+v.stoerrelse || 1);
  }
  var linjer = [], sum = 0, antalKrav = 0;
  for (var j = 0; j < alle.length; j++) {
    var k = alle[j];
    if (k.skjult || !kravGaelder(k, state.settings)) continue;
    var maal = kravMaal(k, state.settings);
    var h = k.type === 'opgave' ? (state.opgaver[k.key] ? 1 : 0) : (har[k.key] || 0);
    var andel = maal > 0 ? Math.min(1, h / maal) : 1;
    linjer.push({ krav: k, maal: maal, har: h, andel: andel });
    if (!k.valgfri) { sum += andel; antalKrav++; }
  }
  return { linjer: linjer, procent: antalKrav ? Math.floor(sum / antalKrav * 100) : 0 };
}
