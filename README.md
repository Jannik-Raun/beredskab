# Beredskab

En lille app til telefonen, der giver overblik over hjemmeberedskabet: hvad du har, hvad du mangler efter myndighedernes tjekliste, og hvad der snart skal udskiftes.

Alt ligger på din egen telefon. Der er ingen server, ingen konto og ingen udgifter.

## Det kan appen

| Skærm | Indhold |
|---|---|
| **Overblik** | Hvor mange procent af tjeklisten du opfylder, hvad der er udløbet eller udløber snart, og hvad du mangler mest |
| **Lager** | Alle varer med antal, placering og holdbarhed. Knapper til "Udskiftet", "Tjekket" og "Brugt 1" |
| **Tjekliste** | Myndighedernes anbefalinger (Styrelsen for Samfundssikkerhed 2026), regnet om til din husstand. Udløbne varer tæller ikke med |
| **Mere** | Husstand, påmindelser, backup og deling |

Varer markeres som **Hverdag** (du bruger dem selv, så du roterer dem gennem køkkenet) eller **Kun beredskab** (appen foreslår at give dem væk eller donere dem, før datoen er nået).

**Minimum på lager:**

- **Varer på tjeklisten:** Tryk **Ret minimum** ud for punktet på Tjeklisten, eller i varen. Minimummet gælder for alle varer under punktet samlet.
- **Dine egne varer (Andet):** Skriv et **Minimum på lager** i varen. Har du mindre, vises varen som **Under minimum** på Overblik, under Lager og nederst på Tjeklisten. Egne varer tæller ikke med i procenten.
- Har du flere partier af samme vare, så opret et eget punkt på tjeklisten, så de tæller sammen.

**Din egen tjekliste:** Tryk **Ret minimum** ud for et punkt for at erstatte det med noget tilsvarende, ændre mængden eller skjule det. Med **+ Eget punkt** tilføjer du ting, myndighederne ikke nævner. Rettede punkter viser myndighedernes oprindelige anbefaling, og **Gendan** sætter dem tilbage. Ændringerne kommer med i backuppen.

Ting uden holdbarhedsdato, fx powerbanks, kan få et **eftersyn** hver 1., 3., 6. eller 12. måned.

## Påmindelser uden server

SMS og automatisk mail kræver en server, der kører hver dag. Appen bruger i stedet:

1. **Kalenderen på telefonen** (primær). Under Mere trykker du "Læg påmindelser i kalenderen". Appen laver en kalenderfil med én påmindelse pr. vare, X dage før udløb (standard 60), plus et månedligt tjek. Alle påmindelser ligger kl. 9.00, og titlen starter med **Beredskab:**, fx "Beredskab: Udskift Makrel i tomat". Søg efter "Beredskab" i kalenderen for at finde dem. Kalenderen giver en notifikation, også når appen er lukket. Appen husker, hvilke påmindelser der allerede er lagt ind, så du kun får de nye næste gang.
   **iPhone:** Tryk **Tilføj til kalender**. Et Safari-vindue med hjælpesiden [beredskab-kalender](https://github.com/Jannik-Raun/beredskab-kalender) åbner. Tryk **Tilføj til kalender** og **Tilføj alle**. En app på hjemmeskærmen må ikke selv åbne en kalenderfil, men Safari må. Påmindelserne står efter `#` i adressen og sendes aldrig til serveren. Virker det ikke, kan filen sendes på mail.
   **Én vare:** Tryk **Kalender** ved varen i lageret.
2. **Send status på mail**. Åbner din mailapp med en færdig oversigt til din egen adresse.
3. **Daglig notifikation på Android**. Kun når appen er installeret via Chrome. Telefonen bestemmer selv tidspunktet. Virker ikke på iPhone.

Vil du have påmindelserne som rigtig mail: importér kalenderfilen i en separat kalender i Google Kalender på PC'en, og sæt kalenderens standardunderretning til "E-mail".

## Link til appen

**https://jannik-raun.github.io/beredskab/**

Appen ligger gratis på GitHub Pages. Pages udgiver altid det, der ligger på branchen `main`.

## Installér på telefonen

1. **iPhone:** Åbn adressen i Safari, tryk Del og vælg "Føj til hjemmeskærm". Åbn altid appen fra ikonet.
2. **Android:** Åbn adressen i Chrome, tryk ⋮ og vælg "Installér app".

Hver person, du sender linket til, får sit eget tomme lager på sin egen telefon.

## Backup til PC

1. Under Mere trykker du "Gem backup". På telefonen åbner delingsmenuen: gem filen i OneDrive, Filer eller send den til dig selv.
2. Gem filen på PC'en.
3. Ny telefon eller tabt data: åbn appen, tryk "Indlæs backup" og vælg filen.

Appen kan også åbnes i browseren på PC'en, og backuppen kan indlæses der.

## Udvikling og udgivelse

Koden ligger i git-repository'et [Jannik-Raun/beredskab](https://github.com/Jannik-Raun/beredskab).

| Branch | Formål |
|---|---|
| `main` | Det, der ligger live. Rør den ikke direkte. |
| Arbejdsbranch, fx `minimum-paa-varer` | Én ændring ad gangen. Testes lokalt, før den kommer på `main`. |

1. Lav en ny branch fra `main` til ændringen.
2. Test lokalt (se herunder).
3. Push branchen, og opret en pull request på GitHub.
4. Se ændringerne igennem, og merge pull requesten. Pages udgiver den nye version på ca. et minut.
5. Telefonerne henter den nye version i baggrunden og bruger den ved næste åbning. Ingen data bliver rørt.

Ændrer du i `app.js`, `data.js`, `index.html` eller `styles.css`, så tæl versionen én op begge steder: `APP_VERSION` i `data.js` og `CACHE` i `sw.js` (fx `8` og `beredskab-v8` → `9` og `beredskab-v9`). Så rydder telefonerne den gamle cache, og nederst under Mere kan du se, hvilken version telefonen kører.

**Repository'et er offentligt.** Læg aldrig personlige data, backupfiler eller kildematerialet fra mappen `Input` i det.

## Test lokalt på PC'en

```powershell
python -m http.server 8000
```

Kør kommandoen i denne mappe, og åbn http://localhost:8000.

## Ting at være opmærksom på

- **Data ligger kun på telefonen.** Sletter du appen eller browserdata, forsvinder lageret. Appen minder dig om backup, hvis der er gået mere end 30 dage.
- **iPhone rydder data for websider, der ikke er brugt i 7 dage**, men ikke for apps, der er lagt på hjemmeskærmen. Brug derfor altid ikonet.
- **Kalenderfilen er ikke synkroniseret.** Ændrer du en dato, laver appen en ny påmindelse, men den gamle bliver i kalenderen. Slet den gamle manuelt.
- **Google Kalender-appen på Android kan ikke importere kalenderfiler.** Brug Samsung Kalender, eller importér filen i Google Kalender på PC'en.
- Kalenderimport og deling er testet i Chrome på PC, ikke på en fysisk iPhone. Prøv det første gang med én vare.

## Filer

| Fil | Indhold |
|---|---|
| `index.html` | Skærmopbygning og dialoger |
| `app.js` | Logik: visninger, lager, kalenderfil, mail, backup |
| `data.js` | Tjeklisten, beregninger og lager på enheden (deles med service workeren) |
| `sw.js` | Offline-cache og daglig tjek på Android |
| `styles.css` | Design (skovgrønt med høj kontrast, lyst og mørkt tema) |
