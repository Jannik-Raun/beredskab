/* Beredskab: lager, tjekliste og påmindelser. Alle data bliver på enheden. */
(function () {
  'use strict';

  var STANDARD_INDSTILLINGER = {
    personer: 1, doegn: 3, jod: 1, dyr: 0,
    varselDage: 60, mail: '',
    sidsteBackup: null, eksporteret: {}, notifikation: false
  };

  var state = { v: 1, settings: Object.assign({}, STANDARD_INDSTILLINGER), kravTilpas: {}, egneKrav: [], egneKategorier: [], varer: [], opgaver: {} };
  var krav = byggKrav(state); // { liste, map }: myndighedernes punkter + dine ændringer og egne punkter
  function opdaterKrav() { krav = byggKrav(state); }
  // Myndighedernes kategorier efterfulgt af dine egne
  var KAT_MAP = {};
  function katListe() { return KATEGORIER.concat(state.egneKategorier); }
  function opdaterKategorier() { KAT_MAP = katListe().reduce(function (m, k) { m[k.key] = k; return m; }, {}); }
  opdaterKategorier();
  var ui = { view: 'overblik', filter: 'alle', soeg: '' };
  var view = document.getElementById('view');
  var erIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var erMobil = window.matchMedia('(pointer: coarse)').matches;

  /* ---------- Hjælpere ---------- */
  var talFmt = new Intl.NumberFormat('da-DK', { maximumFractionDigits: 1 });
  var datoFmt = new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short', year: 'numeric' });

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function idag() { return isoDato(new Date()); }
  function fmtDato(iso) { return datoFmt.format(fraIso(iso)); }
  function fmtMaengde(n, enhed) {
    if (enhed === 'g' && n >= 1000) return talFmt.format(n / 1000) + ' kg';
    return talFmt.format(n) + ' ' + (ENHEDER[enhed] || enhed || '');
  }
  function nytId() {
    return (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  }
  function enhedFor(v) { return v.krav && krav.map[v.krav] ? krav.map[v.krav].enhed || 'stk' : (v.enhed || 'stk'); }
  function personTekst(n) { return n + (n === 1 ? ' person' : ' personer'); }

  var toastTimer;
  function toast(tekst) {
    var t = document.getElementById('toast');
    t.textContent = tekst;
    t.classList.add('vis');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('vis'); }, 2600);
  }

  /* ---------- Gem og hent ---------- */
  function gem() {
    return idbGem('state', state).catch(function () {
      try { localStorage.setItem('beredskab', JSON.stringify(state)); } catch (e) { toast('Kunne ikke gemme. Er lageret fuldt?'); }
    });
  }

  function normaliserVare(v) {
    return {
      id: String(v.id || nytId()),
      navn: String(v.navn || '').slice(0, 80),
      krav: krav.map[v.krav] ? v.krav : '',
      antal: Math.max(0, +v.antal || 0),
      stoerrelse: Math.max(0, +v.stoerrelse || 1),
      enhed: ENHEDER[v.enhed] ? v.enhed : 'stk',
      udloeb: /^\d{4}-\d{2}-\d{2}$/.test(v.udloeb || '') ? v.udloeb : '',
      hverdag: !!v.hverdag,
      eftersynMdr: [0, 1, 3, 6, 12].indexOf(+v.eftersynMdr) >= 0 ? +v.eftersynMdr : 0,
      sidstTjekket: /^\d{4}-\d{2}-\d{2}$/.test(v.sidstTjekket || '') ? v.sidstTjekket : '',
      oprettet: /^\d{4}-\d{2}-\d{2}$/.test(v.oprettet || '') ? v.oprettet : idag(),
      minimum: v.krav && krav.map[v.krav] ? 0 : Math.min(1e6, Math.max(0, +v.minimum || 0)),
      kat: !(v.krav && krav.map[v.krav]) && KAT_MAP[v.kat] ? v.kat : '',
      placering: String(v.placering || '').slice(0, 60),
      note: String(v.note || '').slice(0, 140)
    };
  }

  /* Tilpasninger valideres felt for felt, så en ødelagt backup ikke kan vælte tjeklisten */
  function rensKravFelter(t) {
    var ud = {};
    if (typeof t.navn === 'string' && t.navn.trim()) ud.navn = t.navn.trim().slice(0, 80);
    if (KAT_MAP[t.kat]) ud.kat = t.kat;
    if (KRAV_TYPER[t.type]) ud.type = t.type;
    if (+t.maengde > 0) ud.maengde = Math.min(1e6, +t.maengde);
    if (ENHEDER[t.enhed]) ud.enhed = t.enhed;
    if (typeof t.valgfri === 'boolean') ud.valgfri = t.valgfri;
    if (typeof t.hint === 'string') ud.hint = t.hint.slice(0, 200);
    if (t.skjult === true) ud.skjult = true;
    return ud;
  }
  function normaliserTilpas(raa) {
    var ud = {};
    if (!raa || typeof raa !== 'object') return ud;
    Object.keys(raa).forEach(function (key) {
      if (!KRAV_MAP[key] || !raa[key] || typeof raa[key] !== 'object') return;
      var t = rensKravFelter(raa[key]);
      if (Object.keys(t).length) ud[key] = t;
    });
    return ud;
  }
  function normaliserEgetKrav(k) {
    if (!k || typeof k.key !== 'string' || k.key.indexOf('egen-') !== 0) return null;
    var t = rensKravFelter(k);
    if (!t.navn) return null;
    return { key: k.key.slice(0, 60), kat: t.kat || 'plan', navn: t.navn, type: t.type || 'fast',
      maengde: t.maengde || 1, enhed: t.enhed || 'stk', valgfri: !!t.valgfri, hint: t.hint || '' };
  }

  function indlaesData(raa) {
    if (!raa || !Array.isArray(raa.varer)) return false;
    var s = Object.assign({}, STANDARD_INDSTILLINGER, raa.settings || {});
    s.personer = Math.min(20, Math.max(1, Math.round(+s.personer) || 1));
    s.doegn = Math.min(30, Math.max(1, Math.round(+s.doegn) || 3));
    s.jod = Math.min(20, Math.max(0, Math.round(+s.jod) || 0));
    s.dyr = Math.min(20, Math.max(0, Math.round(+s.dyr) || 0));
    s.varselDage = Math.min(365, Math.max(1, Math.round(+s.varselDage) || 60));
    if (typeof s.eksporteret !== 'object' || !s.eksporteret) s.eksporteret = {};
    var sete = {};
    var egneKat = (Array.isArray(raa.egneKategorier) ? raa.egneKategorier : []).filter(function (k) {
      var ok = k && typeof k.key === 'string' && k.key.indexOf('kat-') === 0 && typeof k.navn === 'string' && k.navn.trim() && !sete[k.key];
      if (ok) sete[k.key] = true;
      return ok;
    }).map(function (k) { return { key: k.key.slice(0, 60), navn: k.navn.trim().slice(0, 40), egen: true }; });
    state = { v: 1, settings: s, egneKategorier: egneKat };
    opdaterKategorier();
    state = {
      v: 1, settings: s, egneKategorier: egneKat,
      kravTilpas: normaliserTilpas(raa.kravTilpas),
      egneKrav: Array.isArray(raa.egneKrav) ? raa.egneKrav.map(normaliserEgetKrav).filter(Boolean) : [],
      varer: [], opgaver: Object.assign({}, raa.opgaver || {})
    };
    opdaterKrav(); // varerne valideres mod den tjekliste, der lige er indlæst
    state.varer = raa.varer.map(normaliserVare);
    return true;
  }

  function hent() {
    return idbHent('state').then(function (d) {
      if (d) return d;
      var ls = localStorage.getItem('beredskab');
      return ls ? JSON.parse(ls) : null;
    }).catch(function () {
      var ls = localStorage.getItem('beredskab');
      return ls ? JSON.parse(ls) : null;
    }).then(function (d) { if (d) indlaesData(d); });
  }

  /* ---------- Beregninger til en visning (én gang pr. render) ---------- */
  function kontekst() {
    var d = idag(), varsel = state.settings.varselDage;
    var frister = {}, handling = [], minima = {}, underMin = [];
    for (var i = 0; i < state.varer.length; i++) {
      var v = state.varer[i];
      var f = varensFrist(v, d, varsel);
      frister[v.id] = f;
      if (f && f.niveau !== 'ok') handling.push(v);
      var m = varensMinimum(v, d);
      minima[v.id] = m;
      if (m && m.under) underMin.push(v);
    }
    handling.sort(function (a, b) { return frister[a.id].dato < frister[b.id].dato ? -1 : 1; });
    var daekning = beregnDaekning(state, d, krav.liste);
    var mangler = daekning.linjer.filter(function (l) { return !l.krav.valgfri && l.andel < 1; });
    return { idag: d, frister: frister, handling: handling, daekning: daekning, mangler: mangler, minima: minima, underMin: underMin };
  }

  function statusChip(f) {
    if (!f) return '<span class="status neutral">Ingen dato</span>';
    if (f.niveau === 'kritisk') return '<span class="status kritisk">' + (f.grund === 'udloeb' ? '! Udløbet' : '! Eftersyn') + '</span>';
    if (f.niveau === 'advarsel') return '<span class="status advarsel">Snart</span>';
    return '<span class="status ok">✓ Ok</span>';
  }

  function fristTekst(f) {
    if (!f) return '';
    var d = f.dage;
    if (f.grund === 'eftersyn') {
      if (d <= 0) return 'Eftersyn nu';
      return d <= 60 ? 'Eftersyn om ' + d + ' dage' : 'Eftersyn ' + fmtDato(f.dato);
    }
    if (d < 0) return 'Udløb ' + fmtDato(f.dato);
    if (d === 0) return 'Sidste dag i dag';
    if (d === 1) return 'Udløber i morgen';
    return d <= 60 ? 'Udløber om ' + d + ' dage' : 'Holdbar til ' + fmtDato(f.dato);
  }

  function handlingsTip(v, f) {
    if (!f) return '';
    if (f.grund === 'eftersyn') return 'Oplad eller efterse den, og tryk Tjekket.';
    if (v.hverdag) return 'Brug den i køkkenet, og køb en ny til lageret.';
    return 'Giv den væk eller donér den, før datoen er nået, og køb en ny.';
  }

  /* ---------- Visninger ---------- */
  function vareLinje(v, ctx, medTip) {
    var f = ctx.frister[v.id];
    var enhed = enhedFor(v);
    var maengde = (+v.stoerrelse !== 1 && +v.antal !== 1 && enhed !== 'stk')
      ? talFmt.format(v.antal) + ' × ' + fmtMaengde(v.stoerrelse, enhed)
      : fmtMaengde(v.antal * (+v.stoerrelse || 1), enhed);
    var m = ctx.minima[v.id];
    var meta = [maengde + (m ? ' (min. ' + fmtMaengde(m.min, enhed) + ')' : '')];
    if (v.placering) meta.push(esc(v.placering));
    meta.push(v.hverdag ? 'Hverdag' : 'Kun beredskab');

    var knapper = '';
    if (f && f.grund === 'eftersyn' && f.niveau !== 'ok') {
      knapper += '<button class="btn btn-secondary btn-small" data-action="tjekket" data-id="' + esc(v.id) + '">Tjekket</button>';
    }
    if (v.udloeb) {
      knapper += '<button class="btn btn-secondary btn-small" data-action="udskiftet" data-id="' + esc(v.id) + '">Udskiftet</button>';
    }
    if (f) {
      knapper += '<button class="btn btn-text btn-small" data-action="kal-vare" data-id="' + esc(v.id) + '" aria-label="Læg ' + esc(v.navn) + ' i kalenderen">Kalender</button>';
    }
    if (v.antal > 0) {
      knapper += '<button class="btn btn-text btn-small" data-action="brugt" data-id="' + esc(v.id) + '">Brugt 1</button>';
    }

    return '<li><div class="item">' +
      '<button class="item-btn" data-action="rediger" data-id="' + esc(v.id) + '">' +
        '<div class="item-navn">' + esc(v.navn) + '</div>' +
        '<div class="item-meta num">' + meta.join(' · ') + '</div>' +
        (medTip && f && f.niveau !== 'ok' ? '<div class="item-tip">' + esc(handlingsTip(v, f)) + '</div>' : '') +
      '</button>' +
      '<div class="item-side">' + (m && m.under ? '<span class="status kritisk">Under minimum</span><br>' : '') + statusChip(f) +
        '<div class="item-meta num">' + esc(fristTekst(f)) + '</div></div>' +
      '</div>' +
      (knapper ? '<div class="item-actions">' + knapper + '</div>' : '') +
      '</li>';
  }

  function visOverblik(ctx) {
    var s = state.settings, h = '';
    var kritisk = 0, advarsel = 0;
    ctx.handling.forEach(function (v) { if (ctx.frister[v.id].niveau === 'kritisk') kritisk++; else advarsel++; });

    if (state.varer.length && (!s.sidsteBackup || dageMellem(s.sidsteBackup.slice(0, 10), ctx.idag) > 30)) {
      h += '<div class="banner"><p>' + (s.sidsteBackup
        ? 'Din sidste backup er fra ' + fmtDato(s.sidsteBackup.slice(0, 10)) + '.'
        : 'Du har ikke taget en backup endnu.') +
        ' Dine data ligger kun på denne enhed.</p>' +
        '<button class="btn btn-primary btn-small" data-action="backup">Gem backup</button></div>';
    }

    h += '<section class="section card">' +
      '<div class="label">Dit hjemmeberedskab</div>' +
      '<div class="svar"><div class="svar-tal">' + ctx.daekning.procent + ' %</div>' +
      '<div class="svar-tekst"><h1>Klar til ' + s.doegn + ' døgn</h1>' +
      '<p class="lead">for ' + personTekst(s.personer) + (antalAendringer() ? ' efter din tjekliste.' : ' efter myndighedernes tjekliste.') + '</p></div></div>' +
      '<div class="bar" role="progressbar" aria-valuenow="' + ctx.daekning.procent + '" aria-valuemin="0" aria-valuemax="100"><span style="width:' + ctx.daekning.procent + '%"></span></div>' +
      '</section>';

    h += '<div class="noegletal">' +
      '<button class="noegle kritisk" data-action="filter-lager" data-filter="handling"><b>' + kritisk + '</b><span>Udløbet</span></button>' +
      '<button class="noegle advarsel" data-action="filter-lager" data-filter="handling"><b>' + advarsel + '</b><span>Snart</span></button>' +
      '<button class="noegle mangler" data-action="vis" data-view="tjekliste"><b>' + (ctx.mangler.length + ctx.underMin.length) + '</b><span>Mangler</span></button>' +
      '</div>';

    if (!state.varer.length) {
      h += '<section class="section card tom" style="margin-top:20px">' +
        '<div class="label">Kom i gang</div><h2>Tre trin til overblik</h2><div class="streg"></div>' +
        '<p>1. Gå tjeklisten igennem, og tryk <b>+ Tilføj</b> ud for det, du allerede har.</p>' +
        '<p>2. Skriv holdbarhedsdatoen på madvarer, vand og batterier.</p>' +
        '<p>3. Læg påmindelser i din kalender under <b>Mere</b>, og tag en backup.</p>' +
        '<div class="btn-row"><button class="btn btn-primary" data-action="vis" data-view="tjekliste">Åbn tjeklisten</button>' +
        '<button class="btn btn-secondary" data-action="vis" data-view="vejledning">Læs vejledningen</button></div>' +
        '</section>';
      return h;
    }

    h += '<section class="section" style="margin-top:24px"><div class="label">Kræver handling</div>';
    if (ctx.handling.length) {
      h += '<h2>Skal udskiftes eller efterses</h2><div class="streg"></div><ul class="liste">' +
        ctx.handling.map(function (v) { return vareLinje(v, ctx, true); }).join('') + '</ul>';
    } else {
      h += '<h2>Intet skal udskiftes</h2><div class="streg"></div><p class="muted">Ingen varer udløber inden for ' + s.varselDage + ' dage.</p>';
    }
    h += '</section>';

    if (ctx.underMin.length) {
      h += '<section class="section"><div class="label">Under minimum</div><h2>Fyld op</h2><div class="streg"></div><ul class="liste">' +
        ctx.underMin.map(function (v) { return vareLinje(v, ctx, false); }).join('') + '</ul></section>';
    }

    if (ctx.mangler.length) {
      var top = ctx.mangler.slice().sort(function (a, b) { return a.andel - b.andel; }).slice(0, 5);
      h += '<section class="section"><div class="label">Mangler</div><h2>Det vigtigste, du mangler</h2><div class="streg"></div><ul class="liste">' +
        top.map(manglerLinje).join('') + '</ul>' +
        (ctx.mangler.length > 5 ? '<div class="btn-row"><button class="btn btn-text" data-action="vis" data-view="tjekliste">Se alle ' + ctx.mangler.length + ' på tjeklisten</button></div>' : '') +
        '</section>';
    }
    return h;
  }

  function manglerLinje(l) {
    var k = l.krav;
    if (k.type === 'opgave') {
      return '<li><label class="opgave"><input type="checkbox" data-action="opgave" data-key="' + k.key + '"' + (l.har ? ' checked' : '') + '>' +
        '<span class="krav-main"><span class="item-navn">' + esc(k.navn) + '</span></span></label></li>';
    }
    return '<li><div class="krav"><div class="krav-main"><div class="item-navn">' + esc(k.navn) + '</div>' +
      '<div class="krav-maengde">Har ' + fmtMaengde(l.har, k.enhed) + ' · minimum ' + fmtMaengde(l.maal, k.enhed) + '</div></div>' +
      '<button class="btn btn-secondary btn-small" data-action="ny-vare" data-krav="' + k.key + '">+ Tilføj</button></div></li>';
  }

  function visLager(ctx) {
    var q = ui.soeg.trim().toLowerCase();
    var filtre = [['alle', 'Alle'], ['handling', 'Kræver handling'], ['minimum', 'Under minimum'], ['beredskab', 'Kun beredskab'], ['hverdag', 'Hverdag']];
    var h = '<div class="label">Lager</div><h1>Det har du</h1><div class="streg" style="margin-top:10px"></div>' +
      '<input class="soeg" type="search" placeholder="Søg i lageret" value="' + esc(ui.soeg) + '" data-action="soeg" aria-label="Søg i lageret">' +
      '<div class="filtre" role="group" aria-label="Filter">' +
      filtre.map(function (f) { return '<button class="chip" data-action="filter" data-filter="' + f[0] + '" aria-pressed="' + (ui.filter === f[0]) + '">' + f[1] + '</button>'; }).join('') +
      '</div>';

    var varer = state.varer.filter(function (v) {
      if (q && (v.navn + ' ' + v.placering + ' ' + v.note).toLowerCase().indexOf(q) < 0) return false;
      if (ui.filter === 'handling') { var f = ctx.frister[v.id]; return f && f.niveau !== 'ok'; }
      if (ui.filter === 'minimum') { var m = ctx.minima[v.id]; return m && m.under; }
      if (ui.filter === 'beredskab') return !v.hverdag;
      if (ui.filter === 'hverdag') return v.hverdag;
      return true;
    });

    if (!state.varer.length) {
      return h + '<div class="card tom"><h3>Lageret er tomt</h3><p>Tryk <b>+ Tilføj</b>, eller start fra tjeklisten.</p></div>';
    }
    if (!varer.length) return h + '<div class="card tom"><h3>Ingen varer matcher</h3></div>';

    // Gruppér efter kategori i fast rækkefølge; sortér på frist inden for gruppen
    var grupper = {};
    varer.forEach(function (v) {
      var kat = v.krav && krav.map[v.krav] ? krav.map[v.krav].kat : (KAT_MAP[v.kat] ? v.kat : 'andet');
      (grupper[kat] = grupper[kat] || []).push(v);
    });
    var raekke = katListe().concat([{ key: 'andet', navn: 'Andet' }]);
    raekke.forEach(function (kat) {
      var g = grupper[kat.key];
      if (!g) return;
      g.sort(function (a, b) {
        var fa = ctx.frister[a.id], fb = ctx.frister[b.id];
        var da = fa ? fa.dato : '9999', db = fb ? fb.dato : '9999';
        return da < db ? -1 : da > db ? 1 : a.navn.localeCompare(b.navn, 'da');
      });
      h += '<div class="gruppe-titel"><h3>' + esc(kat.navn) + '</h3><span class="muted num">' + g.length + '</span></div>' +
        '<ul class="liste">' + g.map(function (v) { return vareLinje(v, ctx, false); }).join('') + '</ul>';
    });
    return h;
  }

  function antalAendringer() { return Object.keys(state.kravTilpas).length + state.egneKrav.length; }

  var TYPE_KORT = { pr_person_doegn: 'pr. person pr. døgn', pr_person: 'pr. person', fast: 'for husstanden', pr_jod: 'pr. person med jodtabletter' };
  function kravBeskrivelse(k) {
    if (k.type === 'opgave') return k.navn + ' (afkrydses)';
    return k.navn + ', ' + fmtMaengde(k.maengde, k.enhed || 'stk') + ' ' + TYPE_KORT[k.type];
  }

  function kravTag(k) {
    if (k.eget) return '<span class="valgfri-tag">Eget</span>';
    if (k.tilpasset) return '<span class="valgfri-tag">Tilpasset</span>';
    return '';
  }
  function kravOpr(k) {
    // Ved tilpassede punkter vises myndighedernes oprindelige anbefaling, så ændringen er synlig
    return k.tilpasset ? '<span class="hint" style="display:block">Myndighederne: ' + esc(kravBeskrivelse(k.standard)) + '</span>' : '';
  }
  function retKnap(k) {
    var tekst = k.type === 'opgave' ? 'Ret' : 'Ret minimum';
    return '<button class="btn btn-text btn-small" data-action="ret-krav" data-key="' + esc(k.key) + '" aria-label="' + tekst + ': ' + esc(k.navn) + '">' + tekst + '</button>';
  }

  function visTjekliste(ctx) {
    var s = state.settings, n = antalAendringer();
    var h = '<div class="label">Tjekliste</div><h1>' + (n ? 'Din tjekliste' : 'Det anbefaler myndighederne') + '</h1><div class="streg" style="margin-top:10px"></div>' +
      '<p class="lead">Klar til ' + s.doegn + ' døgn for ' + personTekst(s.personer) + '. Mængderne følger din husstand, som du kan ændre under <button class="btn btn-text" style="padding:0;min-height:0" data-action="vis" data-view="mere">Mere</button>. Udløbne varer tæller ikke med.</p>' +
      '<p class="hint" style="margin-top:8px">' + (n ? 'Bygget på myndighedernes anbefalinger med ' + n + (n === 1 ? ' ændring' : ' ændringer') + '. ' : '') +
      'Tryk <b>Ret minimum</b> for at ændre, hvor meget du vil have, erstatte punktet med noget tilsvarende eller skjule det.</p>' +
      '<div class="btn-row"><button class="btn btn-secondary" data-action="nyt-krav">+ Eget punkt</button>' +
      '<button class="btn btn-secondary" data-action="kat-ny">+ Ny kategori</button></div>';

    var pr = {};
    ctx.daekning.linjer.forEach(function (l) { (pr[l.krav.kat] = pr[l.krav.kat] || []).push(l); });

    katListe().forEach(function (kat) {
      var linjer = pr[kat.key];
      // Dine egne kategorier vises også, når de er tomme, så du kan fylde dem
      var katKnapper = kat.egen ? '<span class="kat-knapper"><button class="btn btn-text btn-small" data-action="kat-omdoeb" data-key="' + esc(kat.key) + '">Omdøb</button>' +
        '<button class="btn btn-text btn-small danger" data-action="kat-slet" data-key="' + esc(kat.key) + '">Slet</button></span>' : '';
      if (!linjer) {
        if (kat.egen) {
          h += '<div class="gruppe-titel"><h3>' + esc(kat.navn) + '</h3>' + katKnapper + '</div>' +
            '<div class="card tom-kat"><p class="hint">Ingen punkter endnu.</p>' +
            '<button class="btn btn-secondary btn-small" data-action="nyt-krav" data-kat="' + esc(kat.key) + '">+ Eget punkt</button></div>';
        }
        return;
      }
      var paakraevet = linjer.filter(function (l) { return !l.krav.valgfri; });
      var opfyldt = paakraevet.filter(function (l) { return l.andel >= 1; }).length;
      h += '<div class="gruppe-titel"><h3>' + esc(kat.navn) + '</h3>' + katKnapper + '<span class="muted num">' + opfyldt + ' af ' + paakraevet.length + '</span></div><ul class="liste">';
      linjer.forEach(function (l) {
        var k = l.krav;
        var tags = (k.valgfri ? '<span class="valgfri-tag">Valgfri</span>' : '') + kravTag(k);
        if (k.type === 'opgave') {
          h += '<li><div class="krav"><label class="opgave krav-main"><input type="checkbox" data-action="opgave" data-key="' + esc(k.key) + '"' + (l.har ? ' checked' : '') + '>' +
            '<span class="krav-main"><span class="item-navn">' + esc(k.navn) + '</span>' + tags +
            (k.hint ? '<span class="hint" style="display:block">' + esc(k.hint) + '</span>' : '') + kravOpr(k) + '</span></label>' +
            '<div class="item-side">' + retKnap(k) + '</div></div></li>';
          return;
        }
        var niveau = l.andel >= 1 ? 'ok' : l.har > 0 ? 'delvis' : 'mangler';
        var chip = l.andel >= 1 ? '<span class="status ok">✓ Ok</span>'
          : l.har > 0 ? '<span class="status advarsel">Delvist</span>'
          : (k.valgfri ? '<span class="status neutral">Ikke tilføjet</span>' : '<span class="status kritisk">Mangler</span>');
        h += '<li><div class="krav stak"><div class="krav-main">' +
          '<div class="item-navn">' + esc(k.navn) + tags + '</div>' +
          '<div class="krav-maengde">Har ' + fmtMaengde(l.har, k.enhed) + ' · minimum ' + fmtMaengde(l.maal, k.enhed) + '</div>' +
          '<div class="bar lille"><span class="' + niveau + '" style="width:' + Math.round(l.andel * 100) + '%"></span></div>' +
          (k.hint && l.andel < 1 ? '<p class="hint" style="margin-top:6px">' + esc(k.hint) + '</p>' : '') + kravOpr(k) +
          '</div><div class="item-side">' + chip +
          '<div class="krav-knapper"><button class="btn btn-secondary btn-small" data-action="ny-vare" data-krav="' + esc(k.key) + '">+ Tilføj</button>' + retKnap(k) + '</div></div></div></li>';
      });
      h += '</ul>';
    });

    // Egne varer uden for tjeklisten, som har et minimum. Tæller ikke med i procenten.
    var medMin = state.varer.filter(function (v) { return ctx.minima[v.id]; });
    if (medMin.length) {
      var underAntal = medMin.filter(function (v) { return ctx.minima[v.id].under; }).length;
      h += '<div class="gruppe-titel"><h3>Dine egne varer</h3><span class="muted num">' + (medMin.length - underAntal) + ' af ' + medMin.length + '</span></div><ul class="liste">' +
        medMin.map(function (v) {
          var m = ctx.minima[v.id], enhed = enhedFor(v), andel = Math.min(1, m.har / m.min);
          var niveau = andel >= 1 ? 'ok' : m.har > 0 ? 'delvis' : 'mangler';
          var chip = andel >= 1 ? '<span class="status ok">✓ Ok</span>' : m.har > 0 ? '<span class="status advarsel">Delvist</span>' : '<span class="status kritisk">Mangler</span>';
          return '<li><div class="krav stak"><div class="krav-main"><div class="item-navn">' + esc(v.navn) + '</div>' +
            '<div class="krav-maengde">Har ' + fmtMaengde(m.har, enhed) + ' · minimum ' + fmtMaengde(m.min, enhed) + '</div>' +
            '<div class="bar lille"><span class="' + niveau + '" style="width:' + Math.round(andel * 100) + '%"></span></div></div>' +
            '<div class="item-side">' + chip + '<div class="krav-knapper"><button class="btn btn-text btn-small" data-action="rediger" data-id="' + esc(v.id) + '">Ret minimum</button></div></div></div></li>';
        }).join('') + '</ul>';
    }

    var skjulte = krav.liste.filter(function (k) { return k.skjult; });
    if (skjulte.length) {
      h += '<div class="gruppe-titel"><h3>Skjulte punkter</h3><span class="muted num">' + skjulte.length + '</span></div><ul class="liste">' +
        skjulte.map(function (k) {
          return '<li><div class="krav stak"><div class="krav-main"><div class="item-navn">' + esc(k.navn) + '</div>' +
            '<div class="krav-maengde">' + esc(KAT_MAP[k.kat] ? KAT_MAP[k.kat].navn : '') + '</div></div>' +
            '<div class="item-side"><button class="btn btn-secondary btn-small" data-action="krav-vis" data-key="' + esc(k.key) + '">Vis igen</button></div></div></li>';
        }).join('') + '</ul>';
    }
    h += '<p class="hint" style="margin-top:20px">Kilde: Styrelsen for Samfundssikkerhed, "Forberedt på kriser" (2026), og Fødevarestyrelsens forslag til mad til tre døgn. Valgfrie punkter er ekstra forslag. Dine egne varer tæller ikke med i procenten. Mere på kriseinformation.dk.</p>';
    return h;
  }

  function visMere(ctx) {
    var s = state.settings;
    var nye = lavPaamindelser(false, ctx).length;
    var kanPeriodisk = 'serviceWorker' in navigator && 'periodicSync' in (window.ServiceWorkerRegistration ? ServiceWorkerRegistration.prototype : {});
    var h = '<div class="label">Mere</div><h1>Indstillinger</h1><div class="streg" style="margin-top:10px"></div>' +
      '<div class="banner"><p><b>Ny her?</b> Kom i gang på fem minutter.</p>' +
      '<button class="btn btn-primary btn-small" data-action="vis" data-view="vejledning">Læs vejledningen</button></div><div class="grid-2">';

    h += '<section class="card"><div class="label">Husstand</div><h2>Hvem skal klare sig?</h2><div class="streg"></div><div class="indst">' +
      '<label for="s-personer">Personer i husstanden</label><input id="s-personer" type="number" inputmode="numeric" min="1" max="20" data-setting="personer" value="' + s.personer + '">' +
      '<label for="s-doegn">Antal døgn<small>Myndighederne anbefaler 3</small></label><input id="s-doegn" type="number" inputmode="numeric" min="1" max="30" data-setting="doegn" value="' + s.doegn + '">' +
      '<label for="s-jod">Skal have jodtabletter<small>Under 40 år, gravide og ammende</small></label><input id="s-jod" type="number" inputmode="numeric" min="0" max="20" data-setting="jod" value="' + s.jod + '">' +
      '<label for="s-dyr">Husdyr</label><input id="s-dyr" type="number" inputmode="numeric" min="0" max="20" data-setting="dyr" value="' + s.dyr + '">' +
      '</div></section>';

    h += '<section class="card"><div class="label">Påmindelser</div><h2>Få besked i god tid</h2><div class="streg"></div><div class="indst">' +
      '<label for="s-varsel">Varsel før udløb<small>Antal dage</small></label><input id="s-varsel" type="number" inputmode="numeric" min="1" max="365" data-setting="varselDage" value="' + s.varselDage + '">' +
      '</div>' +
      '<p class="hint" style="margin-top:14px">Kalenderen på din telefon minder dig om udskiftning, også når appen er lukket. Tilføj nye påmindelser, hver gang du har lagt varer ind.</p>' +
      '<div class="btn-row"><button class="btn btn-primary" data-action="kalender"' + (nye ? '' : ' disabled') + '>' + (nye ? 'Læg ' + nye + ' påmindelse' + (nye === 1 ? '' : 'r') + ' i kalenderen' : 'Kalenderen er opdateret') + '</button>' +
      '<button class="btn btn-text" data-action="kalender-alle">Alle igen</button></div>' +
      '<div class="indst" style="margin-top:18px"><label for="s-mail">Din mail<small>Bruges til knappen herunder. Gemmes kun på enheden.</small></label>' +
      '<input id="s-mail" type="email" autocomplete="email" placeholder="navn@eksempel.dk" data-setting="mail" value="' + esc(s.mail) + '"></div>' +
      '<div class="btn-row"><button class="btn btn-secondary" data-action="mail">Send status på mail</button></div>' +
      (kanPeriodisk ? '<div class="btn-row"><button class="btn btn-secondary" data-action="notifikation">' + (s.notifikation ? 'Daglig notifikation er slået til' : 'Slå daglig notifikation til') + '</button></div><p class="hint" style="margin-top:6px">Kun Android, når appen er installeret. Telefonen bestemmer selv tidspunktet.</p>' : '') +
      '</section>';

    h += '<section class="card"><div class="label">Backup</div><h2>Gem en kopi</h2><div class="streg"></div>' +
      '<p class="hint">Dine data ligger kun på denne enhed. Gem en backupfil, og læg den fx i OneDrive eller send den til din PC. Filen kan også indlæses på en ny telefon.</p>' +
      '<p class="item-meta" style="margin-top:8px">' + (s.sidsteBackup ? 'Sidste backup: ' + fmtDato(s.sidsteBackup.slice(0, 10)) : 'Ingen backup endnu') + ' · ' + state.varer.length + ' varer</p>' +
      '<div class="btn-row"><button class="btn btn-primary" data-action="backup">Gem backup</button>' +
      '<button class="btn btn-secondary" data-action="import">Indlæs backup</button></div></section>';

    h += '<section class="card"><div class="label">Del</div><h2>Giv appen videre</h2><div class="streg"></div>' +
      '<p class="hint">Send linket til dem, der skal have appen. Hver person får sit eget lager på sin egen telefon.</p>' +
      '<div class="btn-row"><button class="btn btn-secondary" data-action="del-app">Del linket</button></div>' +
      '<p class="hint" style="margin-top:14px"><b>Installér på iPhone:</b> Åbn linket i Safari, tryk Del og vælg "Føj til hjemmeskærm".<br><b>Android:</b> Åbn i Chrome, tryk ⋮ og vælg "Installér app".</p>' +
      '</section></div>' +
      '<p class="version num">Version ' + APP_VERSION + '</p>';
    return h;
  }

  /* Vejledning: kort og i den rækkefølge, man gør tingene */
  var VEJLEDNING = [
    ['Fortæl, hvem I er', 'Under <b>Mere</b>: antal personer, døgn, jodtabletter og dyr. Tjeklisten regner selv mængderne ud.'],
    ['Læg det ind, du har', 'På <b>Tjeklisten</b>: tryk <b>+ Tilføj</b> ud for punktet. Skriv antal og holdbarhedsdato.<br>Noget, der ikke er på listen? Tryk den grønne <b>+ Tilføj</b>, og vælg <b>Andet</b>.<br>Egen kategori, fx Bil? Tryk <b>+ Ny kategori</b> på tjeklisten.'],
    ['Sæt dit minimum', 'Synes du, myndighederne anbefaler for lidt? Tryk <b>Ret minimum</b> på tjeklisten.<br>Egne varer: skriv minimum i varen.'],
    ['Hold lageret frisk', '<b>Udskiftet</b>: ny dato. <b>Brugt 1</b>: én mindre. <b>Tjekket</b>: efter fx opladning.<br><b>Hverdag</b>-varer bruger du i køkkenet før datoen. <b>Kun beredskab</b> giver du væk i tide.'],
    ['Få besked i god tid', 'Under <b>Mere</b>: tryk <b>Læg påmindelser i kalenderen</b>. Gør det igen, når du har lagt nye varer ind.'],
    ['Tag backup', 'Dine data ligger kun på telefonen. Under <b>Mere</b>: tryk <b>Gem backup</b>, og læg filen i fx OneDrive. Én gang om måneden.']
  ];

  function visVejledning() {
    var h = '<div class="label">Vejledning</div><h1>Sådan bruger du appen</h1><div class="streg" style="margin-top:10px"></div>' +
      '<p class="lead">Seks trin. Fem minutter. Så har du overblikket.</p><ol class="trin">';
    VEJLEDNING.forEach(function (t, i) {
      h += '<li class="card"><span class="trin-nr num">' + (i + 1) + '</span><div><h3>' + t[0] + '</h3><p>' + t[1] + '</p></div></li>';
    });
    h += '</ol><section class="card" style="margin-top:16px;max-width:720px"><div class="label">Farverne</div>' +
      '<ul class="farver"><li><span class="status kritisk">Mangler</span> Gør noget nu</li>' +
      '<li><span class="status advarsel">Snart</span> Gør noget snart</li>' +
      '<li><span class="status ok">✓ Ok</span> Alt er godt</li></ul></section>' +
      '<div class="btn-row"><button class="btn btn-primary" data-action="vis" data-view="tjekliste">Åbn tjeklisten</button>' +
      '<button class="btn btn-secondary" data-action="vis" data-view="mere">Til Mere</button></div>';
    return h;
  }

  function antalIKategori(key) {
    return state.egneKrav.filter(function (k) { return k.kat === key; }).length +
      Object.keys(state.kravTilpas).filter(function (k) { return state.kravTilpas[k].kat === key; }).length +
      state.varer.filter(function (v) { return !v.krav && v.kat === key; }).length;
  }
  function omdoebKategori(key) {
    var k = state.egneKategorier.find(function (x) { return x.key === key; });
    if (!k) return;
    var navn = (prompt('Nyt navn', k.navn) || '').trim().slice(0, 40);
    if (!navn || navn === k.navn) return;
    k.navn = navn;
    opdaterKategorier(); gem(); render();
    toast('Kategorien hedder nu "' + navn + '"');
  }
  function sletKategori(key) {
    var k = state.egneKategorier.find(function (x) { return x.key === key; });
    if (!k) return;
    var n = antalIKategori(key);
    if (n) { toast('Flyt de ' + n + ' ting i "' + k.navn + '" til en anden kategori først'); return; }
    if (!confirm('Slet kategorien "' + k.navn + '"?')) return;
    state.egneKategorier = state.egneKategorier.filter(function (x) { return x.key !== key; });
    opdaterKategorier(); gem(); render();
    toast('Kategorien er slettet');
  }

  function render() {
    var ctx = kontekst();
    var fn = { overblik: visOverblik, lager: visLager, tjekliste: visTjekliste, mere: visMere, vejledning: visVejledning }[ui.view];
    view.innerHTML = fn(ctx);
    document.querySelectorAll('.tab').forEach(function (t) {
      if (t.dataset.view === ui.view) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
    });
    if (navigator.setAppBadge) {
      var n = ctx.handling.length;
      (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(function () {});
    }
  }

  function skiftVisning(v) {
    ui.view = v;
    render();
    window.scrollTo(0, 0);
    history.replaceState(null, '', '#' + v);
  }

  /* ---------- Vare-dialog ---------- */
  var vareDialog = document.getElementById('vareDialog');
  var vareForm = document.getElementById('vareForm');
  var kravSelect = document.getElementById('kravSelect');

  // Bygges ved hver åbning, så rettede og egne punkter er med. Et skjult punkt vises kun, hvis varen allerede hører til det.
  function byggKravSelect(aktuel) {
    var h = '<option value="">Andet (ikke på tjeklisten)</option>';
    katListe().forEach(function (kat) {
      var linjer = krav.liste.filter(function (k) {
        return k.kat === kat.key && k.type !== 'opgave' && (!k.skjult || k.key === aktuel);
      });
      if (!linjer.length) return;
      h += '<optgroup label="' + esc(kat.navn) + '">' + linjer.map(function (k) {
        return '<option value="' + esc(k.key) + '">' + esc(k.navn) + '</option>';
      }).join('') + '</optgroup>';
    });
    kravSelect.innerHTML = h;
  }

  function opdaterKravFelter() {
    var k = krav.map[kravSelect.value];
    var enhed = k ? k.enhed || 'stk' : vareForm.enhed.value;
    document.getElementById('enhedFelt').hidden = !!k;
    document.getElementById('stoerrelseFelt').hidden = !!k && (enhed === 'stk');
    document.getElementById('enhedTekst').textContent = '(' + ({ L: 'liter', g: 'gram', kr: 'kr.', pakke: 'pakker', stk: 'stk.' }[enhed] || enhed) + ')';
    document.getElementById('kravHint').textContent = k && k.hint ? k.hint : '';
    document.getElementById('minimumFelt').hidden = !!k;
    document.getElementById('vareKatFelt').hidden = !!k;
    document.getElementById('kravMinimum').hidden = !k || k.type === 'opgave';
    document.getElementById('minimumEnhed').textContent = '(' + (ENHEDER[enhed] || enhed) + ' i alt)';
    if (k && k.type !== 'opgave') {
      document.getElementById('kravMinimumTekst').textContent = fmtMaengde(kravMaal(k, state.settings), k.enhed || 'stk') +
        ' til din husstand' + (k.tilpasset ? ' (tilpasset)' : k.eget ? ' (eget punkt)' : ' (myndighederne)');
    }
  }
  kravSelect.addEventListener('change', function () {
    var k = krav.map[kravSelect.value];
    if (k && !vareForm.id.value) {
      if (!vareForm.navn.value) vareForm.navn.value = k.navn;
      vareForm.eftersynMdr.value = String(k.eftersyn || 0);
    }
    opdaterKravFelter();
  });
  vareForm.enhed.addEventListener('change', opdaterKravFelter);

  function aabnVare(id, kravKey) {
    var v = id ? state.varer.find(function (x) { return x.id === id; }) : null;
    var k = krav.map[kravKey];
    vareForm.reset();
    byggKravSelect(v ? v.krav : kravKey);
    vareForm.id.value = v ? v.id : '';
    vareForm.navn.value = v ? v.navn : (k ? k.navn : '');
    kravSelect.value = v ? v.krav : (kravKey || '');
    vareForm.antal.value = v ? v.antal : 1;
    vareForm.stoerrelse.value = v ? v.stoerrelse : 1;
    vareForm.enhed.value = v ? v.enhed : 'stk';
    vareForm.udloeb.value = v ? v.udloeb : '';
    vareForm.hverdag.checked = v ? v.hverdag : false;
    vareForm.eftersynMdr.value = String(v ? v.eftersynMdr : (k && k.eftersyn) || 0);
    vareForm.minimum.value = v && v.minimum ? v.minimum : '';
    vareKat.innerHTML = katOptions('<option value="">Andet</option>');
    vareKat.value = v && v.kat ? v.kat : '';
    vareForm.placering.value = v ? v.placering : '';
    vareForm.note.value = v ? v.note : '';
    document.getElementById('vareDialogLabel').textContent = v ? 'REDIGÉR' : 'NY VARE';
    document.getElementById('vareDialogTitel').textContent = v ? v.navn : 'Tilføj vare';
    document.getElementById('sletKnap').hidden = !v;
    document.getElementById('placeringer').innerHTML = Array.from(new Set(state.varer.map(function (x) { return x.placering; }).filter(Boolean)))
      .map(function (p) { return '<option value="' + esc(p) + '">'; }).join('');
    opdaterKravFelter();
    vareDialog.showModal();
    if (!v && !erMobil) vareForm.navn.focus();
  }

  vareForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var navn = vareForm.navn.value.trim();
    if (!navn) { vareForm.navn.focus(); toast('Skriv et navn'); return; }
    var id = vareForm.id.value;
    var eksisterende = id && state.varer.find(function (x) { return x.id === id; });
    var data = normaliserVare({
      id: id || nytId(),
      navn: navn,
      krav: kravSelect.value,
      antal: vareForm.antal.value,
      stoerrelse: document.getElementById('stoerrelseFelt').hidden ? 1 : vareForm.stoerrelse.value,
      enhed: vareForm.enhed.value,
      udloeb: vareForm.udloeb.value,
      hverdag: vareForm.hverdag.checked,
      eftersynMdr: vareForm.eftersynMdr.value,
      minimum: vareForm.minimum.value,
      kat: vareKat.value === NY_KAT ? '' : vareKat.value,
      sidstTjekket: eksisterende ? eksisterende.sidstTjekket : '',
      oprettet: eksisterende ? eksisterende.oprettet : idag(),
      placering: vareForm.placering.value.trim(),
      note: vareForm.note.value.trim()
    });
    if (eksisterende) Object.assign(eksisterende, data); else state.varer.push(data);
    vareDialog.close();
    gem(); render();
    toast(eksisterende ? 'Gemt' : 'Tilføjet til lageret');
  });

  /* ---------- Udskiftet-dialog ---------- */
  var udskiftDialog = document.getElementById('udskiftDialog');
  var udskiftForm = document.getElementById('udskiftForm');
  function aabnUdskift(id) {
    var v = state.varer.find(function (x) { return x.id === id; });
    if (!v) return;
    udskiftForm.id.value = v.id;
    udskiftForm.udloeb.value = '';
    udskiftForm.udloeb.min = plusDage(idag(), 1);
    udskiftForm.antal.value = v.antal || 1;
    document.getElementById('udskiftTitel').textContent = v.navn;
    udskiftDialog.showModal();
  }
  udskiftForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var v = state.varer.find(function (x) { return x.id === udskiftForm.id.value; });
    if (!udskiftForm.udloeb.value) { toast('Vælg den nye dato'); return; }
    if (!v) return;
    v.udloeb = udskiftForm.udloeb.value;
    v.antal = Math.max(0, +udskiftForm.antal.value || 0);
    v.sidstTjekket = idag();
    udskiftDialog.close();
    gem(); render();
    toast('Ny dato gemt. Husk at lægge påmindelsen i kalenderen.');
  });

  /* ---------- Ret / tilføj punkt på tjeklisten ---------- */
  var kravDialog = document.getElementById('kravDialog');
  var kravForm = document.getElementById('kravForm');
  var NY_KAT = '__ny';
  function katOptions(foerst) {
    return (foerst || '') + katListe().map(function (k) { return '<option value="' + esc(k.key) + '">' + esc(k.navn) + '</option>'; }).join('') +
      '<option value="' + NY_KAT + '">+ Ny kategori …</option>';
  }
  function nyKategori() {
    var navn = (prompt('Navn på den nye kategori, fx Bil eller Sommerhus') || '').trim().slice(0, 40);
    if (!navn) return null;
    var findes = katListe().find(function (k) { return k.navn.toLowerCase() === navn.toLowerCase(); });
    if (findes) return findes.key;
    var key = 'kat-' + nytId();
    state.egneKategorier.push({ key: key, navn: navn, egen: true });
    opdaterKategorier(); gem();
    toast('Kategorien "' + navn + '" er oprettet');
    return key;
  }
  // Vælges "+ Ny kategori", oprettes den og vælges. Fortryder man, vælges det forrige igen.
  function kobl(select) {
    select.addEventListener('focus', function () { select.dataset.forrige = select.value; });
    select.addEventListener('change', function () {
      if (select.value !== NY_KAT) { select.dataset.forrige = select.value; return; }
      var key = nyKategori();
      var foerst = select.id === 'vareKat' ? '<option value="">Andet</option>' : '';
      select.innerHTML = katOptions(foerst);
      select.value = key || select.dataset.forrige || select.options[0].value;
      select.dataset.forrige = select.value;
    });
  }
  var kravKat = document.getElementById('kravKat'), vareKat = document.getElementById('vareKat');
  kobl(kravKat); kobl(vareKat);
  document.getElementById('kravType').innerHTML = Object.keys(KRAV_TYPER).map(function (t) { return '<option value="' + t + '">' + KRAV_TYPER[t] + '</option>'; }).join('');

  // Viser, hvad mængden betyder for netop din husstand
  function opdaterKravBeregning() {
    var type = kravForm.type.value, s = state.settings;
    document.getElementById('kravMaengdeFelter').hidden = type === 'opgave';
    var m = +kravForm.maengde.value, tekst = '';
    if (type !== 'opgave' && m > 0) {
      var maal = kravMaal({ type: type, maengde: m }, s);
      var hvem = { pr_person_doegn: personTekst(s.personer) + ' i ' + s.doegn + ' døgn', pr_person: personTekst(s.personer),
        fast: 'hele husstanden', pr_jod: personTekst(s.jod) + ' med jodtabletter' }[type];
      tekst = 'Til din husstand: ' + fmtMaengde(maal, kravForm.enhed.value) + ' (' + hvem + ').';
    }
    document.getElementById('kravBeregning').textContent = tekst;
  }
  ['type', 'maengde', 'enhed'].forEach(function (f) {
    kravForm[f].addEventListener('input', opdaterKravBeregning);
    kravForm[f].addEventListener('change', opdaterKravBeregning);
  });

  function aabnKrav(key, katKey) {
    var k = key ? krav.map[key] : null;
    var std = k ? (k.eget ? null : KRAV_MAP[k.key]) : null;
    kravForm.reset();
    kravForm.key.value = k ? k.key : '';
    kravForm.navn.value = k ? k.navn : '';
    kravKat.innerHTML = katOptions();
    kravForm.kat.value = k ? k.kat : (KAT_MAP[katKey] ? katKey : 'mad');
    kravForm.type.value = k ? k.type : 'fast';
    // Myndighedernes mad-mængder er delt med 3 døgn. Vis én decimal i stedet for 166,666…
    kravForm.maengde.value = k && k.type !== 'opgave' ? Math.round(k.maengde * 10) / 10 : 1;
    kravForm.enhed.value = k ? k.enhed || 'stk' : 'stk';
    kravForm.valgfri.checked = k ? !!k.valgfri : false;
    kravForm.hint.value = k ? k.hint || '' : '';

    var antalVarer = k ? state.varer.filter(function (v) { return v.krav === k.key; }).length : 0;
    var original = std ? 'Myndighederne anbefaler: ' + kravBeskrivelse(std) + '.' : (k ? 'Dit eget punkt.' : 'Et punkt, som myndighederne ikke nævner, men som du vil have med.');
    if (antalVarer) original += ' ' + antalVarer + (antalVarer === 1 ? ' vare' : ' varer') + ' i lageret hører til punktet. Ændrer du enheden, skal du rette varerne.';
    document.getElementById('kravOriginal').textContent = original;

    document.getElementById('kravDialogLabel').textContent = k ? 'RET PUNKT' : 'EGET PUNKT';
    document.getElementById('kravDialogTitel').textContent = k ? k.navn : 'Nyt punkt på tjeklisten';
    var skjul = document.getElementById('kravSkjulKnap');
    skjul.hidden = !k;
    skjul.textContent = k && k.eget ? 'Slet' : 'Skjul';
    document.getElementById('kravGendanKnap').hidden = !(k && k.tilpasset);
    opdaterKravBeregning();
    kravDialog.showModal();
    if (!k && !erMobil) kravForm.navn.focus();
  }

  kravForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var navn = kravForm.navn.value.trim();
    if (!navn) { kravForm.navn.focus(); toast('Skriv et navn'); return; }
    var type = kravForm.type.value;
    var maengde = +kravForm.maengde.value;
    if (type !== 'opgave' && !(maengde > 0)) { kravForm.maengde.focus(); toast('Skriv en mængde'); return; }
    var ny = { navn: navn, kat: kravForm.kat.value, type: type, maengde: maengde || 1, enhed: kravForm.enhed.value,
      valgfri: kravForm.valgfri.checked, hint: kravForm.hint.value.trim() };
    var key = kravForm.key.value;
    var std = KRAV_MAP[key];

    if (std) {
      // Gem kun det, der afviger fra myndighederne, så "Gendan" og kildeteksten altid passer
      var diff = {};
      if (ny.navn !== std.navn) diff.navn = ny.navn;
      if (ny.kat !== std.kat) diff.kat = ny.kat;
      if (ny.type !== std.type) diff.type = ny.type;
      if (ny.type !== 'opgave') {
        if (Math.abs(ny.maengde - (std.maengde || 0)) >= 0.05) diff.maengde = ny.maengde;
        if (ny.enhed !== (std.enhed || 'stk')) diff.enhed = ny.enhed;
      }
      if (ny.valgfri !== !!std.valgfri) diff.valgfri = ny.valgfri;
      if (ny.hint !== (std.hint || '')) diff.hint = ny.hint;
      if (Object.keys(diff).length) state.kravTilpas[key] = diff; else delete state.kravTilpas[key];
    } else if (key) {
      var eget = state.egneKrav.find(function (k) { return k.key === key; });
      if (eget) Object.assign(eget, ny);
    } else {
      state.egneKrav.push(Object.assign({ key: 'egen-' + nytId() }, ny));
    }
    opdaterKrav();
    kravDialog.close();
    gem(); render();
    opfriskVareDialog();
    toast(key ? 'Punktet er rettet' : 'Punktet er tilføjet');
  });

  // Rettes et punkt fra vare-dialogen, skal dialogen vise det nye minimum
  function opfriskVareDialog() {
    if (!vareDialog.open) return;
    var valgt = kravSelect.value;
    byggKravSelect(valgt);
    kravSelect.value = krav.map[valgt] ? valgt : '';
    opdaterKravFelter();
  }

  function skjulKrav() {
    var key = kravForm.key.value, k = krav.map[key];
    if (!k) return;
    if (k.eget) {
      if (!confirm('Slet "' + k.navn + '" fra tjeklisten? Varerne bliver i lageret under Andet.')) return;
      state.egneKrav = state.egneKrav.filter(function (x) { return x.key !== key; });
      state.varer.forEach(function (v) { if (v.krav === key) v.krav = ''; });
      delete state.opgaver[key];
      toast('Punktet er slettet');
    } else {
      state.kravTilpas[key] = Object.assign({}, state.kravTilpas[key], { skjult: true });
      toast('Punktet er skjult. Du finder det nederst på tjeklisten.');
    }
    opdaterKrav();
    kravDialog.close();
    gem(); render(); opfriskVareDialog();
  }

  function visKrav(key) {
    var t = state.kravTilpas[key];
    if (!t) return;
    delete t.skjult;
    if (!Object.keys(t).length) delete state.kravTilpas[key];
    opdaterKrav(); gem(); render();
    toast('Punktet er tilbage på tjeklisten');
  }

  function gendanKrav() {
    var key = kravForm.key.value;
    if (!KRAV_MAP[key]) return;
    delete state.kravTilpas[key];
    opdaterKrav();
    kravDialog.close();
    gem(); render(); opfriskVareDialog();
    toast('Myndighedernes anbefaling er gendannet');
  }

  /* ---------- Kalender (.ics) ---------- */
  function vareEvent(v, ctx) {
    var f = ctx.frister[v.id];
    if (!f) return null;
    var imorgen = plusDage(ctx.idag, 1);
    var dato = f.grund === 'udloeb' ? plusDage(f.dato, -state.settings.varselDage) : f.dato;
    if (dato < imorgen) dato = imorgen;
    return {
      uid: v.id + '-' + f.grund + '-' + f.dato + '@beredskab', dato: dato,
      titel: 'Beredskab: ' + (f.grund === 'udloeb' ? 'Udskift ' : 'Efterse ') + v.navn,
      tekst: (f.grund === 'udloeb' ? 'Holdbar til ' + fmtDato(f.dato) + '. ' : 'Eftersyn ' + fmtDato(f.dato) + '. ') +
        handlingsTip(v, f) + (v.placering ? ' Placering: ' + v.placering + '.' : '')
    };
  }

  function lavPaamindelser(alle, ctx) {
    var s = state.settings, ud = [];
    state.varer.forEach(function (v) {
      var e = vareEvent(v, ctx);
      if (e && (alle || !s.eksporteret[e.uid])) ud.push(e);
    });
    var maanedlig = 'maanedligt-tjek@beredskab';
    if (alle || !s.eksporteret[maanedlig]) {
      var d = fraIso(ctx.idag); d.setDate(1); d.setMonth(d.getMonth() + 1);
      ud.push({ uid: maanedlig, dato: isoDato(d), titel: 'Beredskab: Tjek dit lager', tekst: 'Åbn appen Beredskab, og se om noget skal udskiftes eller oplades.', rrule: 'FREQ=MONTHLY' });
    }
    return ud;
  }

  function icsTekst(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }
  // RFC 5545: linjer foldes ved 75 oktetter. Byte-baseret, så æ/ø/å ikke sprænger grænsen.
  function icsFold(linje) {
    var enc = new TextEncoder(), ud = '', bytes = 0, grense = 73;
    for (var i = 0; i < linje.length; i++) {
      var ch = linje[i];
      var n = enc.encode(ch).length;
      if (bytes + n > grense) { ud += '\r\n '; bytes = 1; grense = 74; }
      ud += ch; bytes += n;
    }
    return ud;
  }
  function byggIcs(events) {
    var stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    var l = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Beredskab//Hjemmeberedskab//DA', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Beredskab'];
    events.forEach(function (e) {
      var d = e.dato.replace(/-/g, '');
      l.push('BEGIN:VEVENT', 'UID:' + e.uid, 'DTSTAMP:' + stamp,
        'DTSTART:' + d + 'T090000', 'DTEND:' + d + 'T091500',
        'SUMMARY:' + icsTekst(e.titel), 'DESCRIPTION:' + icsTekst(e.tekst));
      if (e.rrule) l.push('RRULE:' + e.rrule);
      l.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsTekst(e.titel), 'TRIGGER:PT0S', 'END:VALARM', 'END:VEVENT');
    });
    l.push('END:VCALENDAR');
    return l.map(icsFold).join('\r\n') + '\r\n';
  }

  function eksporterKalender(alle) {
    var ctx = kontekst();
    var events = lavPaamindelser(alle, ctx);
    if (!events.length) { toast('Ingen nye påmindelser'); return; }
    // iPhone: delingsmenuen kan ikke vælge Kalender. Hjælpesiden i Safari viser i stedet "Tilføj alle".
    if (erIOS) {
      kalVenter = events;
      document.getElementById('kalAntal').textContent = events.length + (events.length === 1 ? ' påmindelse' : ' påmindelser') + ' bliver lagt ind kl. 9.00:';
      document.getElementById('kalListe').innerHTML = events.slice().sort(function (a, b) { return a.dato < b.dato ? -1 : 1; }).map(function (e) {
        return '<li><span class="num">' + esc(fmtDato(e.dato)) + '</span><b>' + esc(e.titel) + '</b>' + (e.rrule ? '<small>Hver måned</small>' : '') + '</li>';
      }).join('');
      kalenderDialog.showModal();
      return;
    }
    leverFil('beredskab-paamindelser.ics', 'text/calendar', byggIcs(events), true).then(function (ok) {
      if (!ok) return;
      events.forEach(function (e) { state.settings.eksporteret[e.uid] = true; });
      gem(); render();
      toast(erIOS ? 'Åbn filen fra Filer eller Mail, og tryk "Tilføj alle"' : 'Åbn filen i din kalender');
    });
  }

  var kalenderDialog = document.getElementById('kalenderDialog');
  var kalVenter = null;
  function markerEksporteret(events) {
    events.forEach(function (e) { state.settings.eksporteret[e.uid] = true; });
    return gem();
  }
  // Gem først: navigationen kan ellers afbryde skrivningen til lageret
  /* En app på iPhones hjemmeskærm må ikke åbne en kalenderfil. Hjælpesiden ligger uden for appens adresse,
     så iPhone åbner den i et Safari-vindue, hvor det er tilladt. Påmindelserne står efter #, som aldrig sendes til serveren. */
  var KAL_HJAELPER = 'https://jannik-raun.github.io/beredskab-kalender/';
  function aabnIKalender(events) {
    var url = KAL_HJAELPER + '#ics=' + encodeURIComponent(byggIcs(events));
    markerEksporteret(events).then(render);
    // window.open skal kaldes direkte i trykket, ellers blokeres vinduet
    if (!window.open(url, '_blank')) location.href = url;
  }
  function kalAabn() {
    if (!kalVenter) return;
    var ev = kalVenter; kalVenter = null;
    kalenderDialog.close();
    aabnIKalender(ev);
  }
  function kalVare(id) {
    var v = state.varer.find(function (x) { return x.id === id; });
    var e = v && vareEvent(v, kontekst());
    if (!e) return;
    if (erIOS) { aabnIKalender([e]); return; }
    leverFil('beredskab-' + v.navn.replace(/[^\wæøåÆØÅ-]+/g, '-').slice(0, 40) + '.ics', 'text/calendar', byggIcs([e]), true).then(function (ok) {
      if (!ok) return;
      markerEksporteret([e]).then(render);
      toast('Åbn filen i din kalender');
    });
  }
  function kalMail() {
    if (!kalVenter) return;
    var ev = kalVenter;
    leverFil('beredskab-paamindelser.ics', 'text/calendar', byggIcs(ev), true).then(function (ok) {
      if (!ok) return;
      kalVenter = null;
      kalenderDialog.close();
      markerEksporteret(ev).then(render);
      toast('Åbn mailen, tryk på filen, og tryk "Tilføj alle"');
    });
  }

  /* Del-ark på mobil (Filer, OneDrive, mail), ellers almindelig download. Returnerer true, hvis filen blev leveret. */
  function leverFil(navn, mime, indhold, delPaaMobil) {
    var fil = new File([indhold], navn, { type: mime });
    if (delPaaMobil && erMobil && navigator.canShare && navigator.canShare({ files: [fil] })) {
      return navigator.share({ files: [fil], title: navn }).then(function () { return true; }, function (e) {
        if (e && e.name === 'AbortError') return false;
        return download(fil);
      });
    }
    return Promise.resolve(download(fil));
  }
  function download(fil) {
    var url = URL.createObjectURL(fil);
    var a = document.createElement('a');
    a.href = url; a.download = fil.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
    return true;
  }

  /* ---------- Mail ---------- */
  function sendMail() {
    var s = state.settings, ctx = kontekst();
    var udl = [], snart = [];
    ctx.handling.forEach(function (v) {
      var f = ctx.frister[v.id];
      (f.niveau === 'kritisk' ? udl : snart).push('- ' + v.navn + ': ' + fristTekst(f).toLowerCase() + (v.placering ? ' (' + v.placering + ')' : ''));
    });
    var mangler = ctx.mangler.map(function (l) {
      return '- ' + l.krav.navn + (l.krav.type === 'opgave' ? '' : ': har ' + fmtMaengde(l.har, l.krav.enhed) + ', minimum ' + fmtMaengde(l.maal, l.krav.enhed));
    });
    var underMin = ctx.underMin.map(function (v) {
      var m = ctx.minima[v.id], e = enhedFor(v);
      return '- ' + v.navn + ': har ' + fmtMaengde(m.har, e) + ', minimum ' + fmtMaengde(m.min, e);
    });
    var body = 'Status for dit beredskab ' + fmtDato(ctx.idag) + '\n' +
      'Klar: ' + ctx.daekning.procent + ' % til ' + s.doegn + ' døgn for ' + personTekst(s.personer) + '\n\n' +
      (udl.length ? 'Udløbet eller eftersyn nu:\n' + udl.join('\n') + '\n\n' : '') +
      (snart.length ? 'Udløber inden for ' + s.varselDage + ' dage:\n' + snart.join('\n') + '\n\n' : '') +
      (underMin.length ? 'Under minimum:\n' + underMin.join('\n') + '\n\n' : '') +
      (mangler.length ? 'Mangler:\n' + mangler.join('\n') + '\n' : 'Du mangler intet på tjeklisten.\n');
    if (body.length > 1800) body = body.slice(0, 1780) + '\n... (se resten i appen)';
    var emne = 'Beredskab: ' + (udl.length + snart.length) + ' varer skal udskiftes';
    location.href = 'mailto:' + encodeURIComponent(s.mail || '') + '?subject=' + encodeURIComponent(emne) + '&body=' + encodeURIComponent(body);
  }

  /* ---------- Backup ---------- */
  function lavBackup() {
    var nu = new Date();
    var data = { app: 'beredskab', version: 1, eksporteret: nu.toISOString(), settings: state.settings, kravTilpas: state.kravTilpas, egneKrav: state.egneKrav, egneKategorier: state.egneKategorier, varer: state.varer, opgaver: state.opgaver };
    leverFil('beredskab-backup-' + isoDato(nu) + '.json', 'application/json', JSON.stringify(data, null, 2), true).then(function (ok) {
      if (!ok) return;
      state.settings.sidsteBackup = nu.toISOString();
      gem(); render();
      toast('Backup gemt');
    });
  }

  var importFil = document.getElementById('importFil');
  importFil.addEventListener('change', function () {
    var f = importFil.files[0];
    importFil.value = '';
    if (!f) return;
    f.text().then(function (tekst) {
      var d;
      try { d = JSON.parse(tekst); } catch (e) { toast('Filen kan ikke læses'); return; }
      if (!d || d.app !== 'beredskab' || !Array.isArray(d.varer)) { toast('Det er ikke en backup fra Beredskab'); return; }
      if (state.varer.length && !confirm('Backuppen har ' + d.varer.length + ' varer og erstatter de ' + state.varer.length + ' varer, der ligger her nu. Fortsæt?')) return;
      indlaesData(d);
      gem(); render();
      toast('Backup indlæst: ' + state.varer.length + ' varer');
    });
  });

  /* ---------- Del og notifikation ---------- */
  function delApp() {
    // Åbnet direkte fra en mappe (file:) er der intet link at dele. Edge lukker siden, hvis man deler en file:-adresse.
    if (!/^https?:$/.test(location.protocol)) {
      toast('Appen skal ligge online, før linket kan deles. Se README.');
      return;
    }
    var url = location.origin + location.pathname;
    var data = { title: 'Beredskab', text: 'Overblik over dit hjemmeberedskab. Dine data bliver på din egen telefon.', url: url };
    // Delingsmenu på telefonen; på PC kopieres linket, som er nemmere at sætte ind i en mail eller besked
    if (erMobil && navigator.share && (!navigator.canShare || navigator.canShare(data))) {
      navigator.share(data).catch(function () {});
      return;
    }
    navigator.clipboard.writeText(url).then(function () { toast('Linket er kopieret'); }, function () { prompt('Kopiér linket', url); });
  }

  function slaaNotifikationTil() {
    if (!('Notification' in window)) { toast('Notifikationer understøttes ikke her'); return; }
    Notification.requestPermission().then(function (p) {
      if (p !== 'granted') { toast('Notifikationer er ikke tilladt'); return; }
      return navigator.serviceWorker.ready.then(function (reg) {
        return reg.periodicSync.register('beredskab-tjek', { minInterval: 24 * 60 * 60 * 1000 });
      }).then(function () {
        state.settings.notifikation = true;
        gem(); render();
        toast('Du får en notifikation, når noget skal udskiftes');
      }, function () { toast('Installér appen på hjemmeskærmen først'); });
    });
  }

  /* ---------- Hændelser (delegering) ---------- */
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-action]');
    if (!el || el.dataset.action === 'opgave' || el.dataset.action === 'soeg') return;
    var id = el.dataset.id;
    switch (el.dataset.action) {
      case 'vis': skiftVisning(el.dataset.view); break;
      case 'ny-vare': aabnVare(null, el.dataset.krav); break;
      case 'rediger': aabnVare(id); break;
      case 'udskiftet': aabnUdskift(id); break;
      case 'tjekket': {
        var v = state.varer.find(function (x) { return x.id === id; });
        if (v) { v.sidstTjekket = idag(); gem(); render(); toast('Markeret som tjekket'); }
        break;
      }
      case 'brugt': {
        var b = state.varer.find(function (x) { return x.id === id; });
        if (b && b.antal > 0) {
          b.antal = Math.max(0, b.antal - 1); gem(); render();
          var bm = varensMinimum(b, idag());
          toast(b.navn + ': ' + talFmt.format(b.antal) + ' tilbage' + (bm && bm.under ? '. Under minimum, køb flere.' : ''));
        }
        break;
      }
      case 'slet-vare': {
        var sid = vareForm.id.value;
        var sv = state.varer.find(function (x) { return x.id === sid; });
        if (sv && confirm('Slet "' + sv.navn + '"?')) {
          state.varer = state.varer.filter(function (x) { return x.id !== sid; });
          vareDialog.close(); gem(); render(); toast('Slettet');
        }
        break;
      }
      case 'luk-dialog': el.closest('dialog').close(); break;
      case 'filter': ui.filter = el.dataset.filter; render(); break;
      case 'filter-lager': ui.filter = el.dataset.filter; skiftVisning('lager'); break;
      case 'kalender': eksporterKalender(false); break;
      case 'kalender-alle': eksporterKalender(true); break;
      case 'kal-aabn': kalAabn(); break;
      case 'kal-vare': kalVare(id); break;
      case 'kal-mail': kalMail(); break;
      case 'mail': sendMail(); break;
      case 'backup': lavBackup(); break;
      case 'import': importFil.click(); break;
      case 'del-app': delApp(); break;
      case 'notifikation': slaaNotifikationTil(); break;
      case 'ret-krav': aabnKrav(el.dataset.key); break;
      case 'ret-krav-fra-vare': if (krav.map[kravSelect.value]) aabnKrav(kravSelect.value); break;
      case 'nyt-krav': aabnKrav(null, el.dataset.kat); break;
      case 'krav-skjul': skjulKrav(); break;
      case 'krav-gendan': gendanKrav(); break;
      case 'krav-vis': visKrav(el.dataset.key); break;
      case 'kat-ny': if (nyKategori()) { render(); if (ui.view === 'tjekliste') window.scrollTo(0, document.body.scrollHeight); } break;
      case 'kat-omdoeb': omdoebKategori(el.dataset.key); break;
      case 'kat-slet': sletKategori(el.dataset.key); break;
    }
  });

  document.addEventListener('change', function (e) {
    var el = e.target;
    if (el.dataset.action === 'opgave') {
      if (el.checked) state.opgaver[el.dataset.key] = true; else delete state.opgaver[el.dataset.key];
      gem(); render();
      return;
    }
    if (el.dataset.setting) {
      var k = el.dataset.setting;
      if (k === 'mail') state.settings.mail = el.value.trim();
      else {
        var raa = Object.assign({}, state, { settings: Object.assign({}, state.settings) });
        raa.settings[k] = el.value;
        indlaesData(raa); // genbruger grænseværdierne
      }
      gem(); render();
    }
  });

  // Søgning: opdatér kun listen, og behold fokus i feltet
  document.addEventListener('input', function (e) {
    if (e.target.dataset.action !== 'soeg') return;
    ui.soeg = e.target.value;
    var pos = e.target.selectionStart;
    render();
    var f = view.querySelector('.soeg');
    f.focus(); f.setSelectionRange(pos, pos);
  });

  // Luk dialog ved klik på baggrunden
  [vareDialog, udskiftDialog, kravDialog, kalenderDialog].forEach(function (d) {
    d.addEventListener('click', function (e) { if (e.target === d) d.close(); });
  });

  // Ny dag, mens appen er åben i baggrunden: tegn status igen
  document.addEventListener('visibilitychange', function () { if (!document.hidden) render(); });

  /* ---------- Start ---------- */
  var VISNINGER = ['overblik', 'lager', 'tjekliste', 'mere', 'vejledning'];
  var startView = location.hash.slice(1);
  if (VISNINGER.indexOf(startView) >= 0) ui.view = startView;

  // Links og manuelle ændringer af #-delen skifter visning
  window.addEventListener('hashchange', function () {
    var v = location.hash.slice(1);
    if (VISNINGER.indexOf(v) >= 0 && v !== ui.view) { ui.view = v; render(); window.scrollTo(0, 0); }
  });

  hent().then(render, render);

  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }
})();
