# Šichta

Mini-aplikace pro Zepp OS (API 3.0, Zeus CLI) na pracovní směny. Na hodinkách ukáže další směnu
velkým písmem, odpočet do ní, odpracované hodiny za týden a měsíc a příštích 7 dní. Směny zadáte
v telefonu ručně, z kalendáře iCal (třeba sdíleného Google Kalendáře) nebo jako text ve vlastním
jednoduchém **jazyce Šichta**, do kterého jde přepsat i papírový rozpis (ručně, přes AI nebo
skenem na přiložené webové stránce).

Aplikace (hodinky i nastavení v telefonu) je česky a funguje na kulatých i čtvercových displejích.
Interaktivní ukázka a návod: `docs/index.html` (GitHub Pages ze složky `/docs`).

| Kulatý displej | Čtvercový displej |
| --- | --- |
| ![Kulatý displej](docs/img/watch-round.png) | ![Čtvercový displej](docs/img/watch-square.png) |

```
app.js              Vstupní bod aplikace (zml BaseApp)
page/index.js       Domů: další směna, hodiny týden/měsíc, příštích 7 dní (data uložená v hodinkách)
utils/ui.js         Layout pro kulaté i čtvercové displeje (návrh pro 480 px, škáluje se), stažení dolů
app-side/index.js   Side Service (telefon): sloučí ruční směny, rozpis Šichta a iCal, pošle do hodinek
setting/index.js    Settings App (telefon): přidat/upravit/smazat směnu, rozpis Šichta, adresa iCal
shared/sichta.js    Parser jazyka Šichta (čisté funkce, testované)
shared/ics.js       Čtení a export iCal (.ics)
shared/shifts.js    Výpočty: další směna, hodiny, české popisky („Zítra“, „Za 2 h 15 min“)
shared/dates.js     Práce s daty bez časových pásem (YYYY-MM-DD + minuty od půlnoci)
docs/index.html     Web pro GitHub Pages: interaktivní ukázka hodinek, jak to funguje, instalace
docs/rozpis.html    Webový pomocník: sken/AI prompt › editor s kontrolou a kalendářem › export
SICHTA.md           Popis jazyka Šichta + prompt pro AI
examples/           Ukázkový rozpis
tools/              sichta.mjs (kontrola souboru), make-icon.mjs, sync-docs.mjs
tests/              Unit testy (node --test)
```

## Na hodinkách

- **Nahoře:** další směna velkým písmem: „Zítra“ / „6:00-14:00“ a pod tím „Za 2 h 15 min“
  (u vzdálenějších „Za 1 den 3 h“, „Za 5 dní“). Během směny je den zeleně a místo odpočtu
  „Končí za 3 h 10 min“. Pod tím poznámka ke směně.
- **Hodiny:** odpracované hodiny **tento týden** (po–ne) a **tento měsíc**. Směna se počítá ke dni,
  kdy začíná; celodenní události z kalendáře (např. dovolená) se do hodin nepočítají.
- **Příštích 7 dní:** každý den s časem směny a poznámkou, dny bez směny jako **Volno**.
- **Offline:** poslední data jsou uložená v hodinkách (`LocalStorage`), takže se zobrazí hned
  i bez telefonu. Při otevření aplikace se hodinky samy synchronizují s telefonem. Znovu
  synchronizujete stažením dolů na začátku stránky nebo tlačítkem **Obnovit**.
- Odpočet se přepočítává každých 30 s, o půlnoci se přepne „Dnes“ a seznam dní.

## Jak to funguje

```
Settings App (telefon)  ──settingsStorage──▶  Side Service (telefon)  ──BLE──▶  hodinky
 ruční směny, rozpis Šichta,                   sloučí 3 zdroje, stáhne .ics,      uloží a zobrazí
 adresa iCal                                   pošle -1 měsíc…+120 dní
```

1. Settings App ukládá do `settingsStorage`: `shifts` (ruční směny), `script` (text Šichta),
   `icsUrl` a `icsFilter`. Nemá přístup k internetu.
2. Když změníte adresu kalendáře, Side Service ho stáhne a výsledek zapíše zpět (`icsCache`), takže
   nastavení ukáže „Načteno: 23 událostí“ nebo chybu. Kalendář se znovu stahuje nejvýš jednou za 15 min.
3. Hodinky při otevření pošlou `shifts.get`. Side Service sloučí všechny zdroje (stejné směny
   ze dvou zdrojů se nezdvojí), vezme směny od týdne před 1. dnem aktuálního měsíce do +120 dní a pošle
   je zhuštěně jako `[datum, začátek, konec, poznámka]` (minuty od půlnoci). Stav poslední
   synchronizace se ukáže v nastavení.
4. Hodinky data uloží a všechno ostatní (odpočet, hodiny, seznam) počítají samy podle svých hodin.

## Jazyk Šichta

Plný popis je v [SICHTA.md](SICHTA.md). Krátce:

```sichta
R = 6-14 Ranní
O = 14-22
N = 22-6 Noční              # konec dřív než začátek = přes půlnoc
V = volno

prosinec: R R O O V V N N N V V R R R O O V V N N N V V R R - - O O O N
24.12. volno                # pozdější řádek pro stejný den nahradí dřívější
31.12. 6-12 zkrácená
5.1.-9.1. R
12.1., 14.1. 7:30-16:00 školení
```

Kontrola souboru v terminálu (vypíše směny po měsících s hodinami a chyby s čísly řádků):

```sh
npm run sichta -- examples/rozpis.sichta
npm run sichta -- examples/rozpis.sichta --ics > smeny.ics
```

### Z papíru do hodinek

Webový pomocník je v `docs/rozpis.html` (běží jen v prohlížeči, nic neodesílá). Spustíte ho
přes GitHub Pages (Settings › Pages › složka `/docs`, odkaz je i na úvodní stránce) nebo lokálně:
`npx serve docs` (otevřením souboru přímo z disku nefungují ES moduly).

1. **Sken:**
   - **AI (doporučeno):** vyfoťte rozpis, napište své jméno, klikněte na *Zkopírovat prompt*
     a pošlete fotku + prompt do Claude, ChatGPT nebo Gemini. AI zvládne i tabulky se jmény
     a legendou zkratek. Prompt je i v [SICHTA.md](SICHTA.md#prompt-pro-ai).
   - **Přímo na stránce:** *Vybrat / vyfotit* rozpozná text pomocí Tesseract.js (čeština)
     a řádky ve tvaru „datum čas“ převede do Šichty. Nejisté řádky označí `#?`.
2. **Kontrola:** editor ukazuje chyby česky s číslem řádku a vedle kalendář rozpoznaných směn
   s hodinami za měsíc, takže ho snadno porovnáte s papírem.
3. **Do hodinek:** *Kopírovat pro Zepp* zkopíruje rozpis jako jeden řádek (řádky spojené `;`).
   V aplikaci Zepp ho vložte do **Rozpis v jazyce Šichta**. Dále jde rozpis stáhnout jako
   `.sichta`, exportovat do `.ics` nebo poslat do telefonu odkazem.

## Instalace

Požadavky: Node.js 18+, Zeus CLI a účet Zepp v režimu vývojáře.

```sh
npm i -g @zeppos/zeus-cli
npm install
npm test
```

1. **App ID:** `app.json` používá `1093307` jen jako zástupnou hodnotu. Vytvořte aplikaci
   v [Zepp developer console](https://console.zepp.com/) a její App ID zapište do `app.json`
   (`app.appId`), jinak instalace na skutečné hodinky selže.
2. **Simulátor:** spusťte Zepp OS Simulator, pak `zeus dev` a vyzkoušejte kulaté i čtvercové
   zařízení.
3. **Skutečné hodinky:** v aplikaci Zepp zapněte režim vývojáře (Profil › Nastavení › O aplikaci,
   7× klepněte na logo Zepp). Spusťte `zeus preview`, vyberte hodinky a naskenujte QR kód
   v aplikaci Zepp (Profil › Režim vývojáře › Skenovat).
4. **Směny:** aplikace Zepp › Profil › vaše hodinky › Nastavení aplikací › **Šichta**:
   - **Přidat směnu:** datum (`21.12.` nebo `21.12.2026`), začátek, konec, poznámka › *Přidat*.
     U každé směny v seznamu je *Upravit* a *Smazat*; *Smazat minulé* uklidí staré.
   - **Rychlé přidání:** jeden řádek Šichty, např. `23.12.-27.12. 22-6`.
   - **Rozpis v jazyce Šichta:** vložte celý rozpis. Nastavení ukáže počet rozpoznaných směn,
     náhled a chyby s čísly řádků. *Přidat řádek na konec* se hodí na opravy (`24.12. volno`).
   - **Kalendář (iCal):** vložte adresu `.ics`. Pro Google Kalendář: v nastavení kalendáře
     › *Integrace kalendáře* › **Tajná adresa ve formátu iCal**. Volitelně vyplňte *Jen události
     obsahující* (např. `směna`), pokud jsou v kalendáři i jiné věci. Při načítání nechte aplikaci
     Zepp otevřenou.
5. Otevřete Šichtu na hodinkách.

`zeus build` vytvoří balíček `.zab` ve složce `dist/`. Po změně `shared/*.js` spusťte
`npm run docs` (zkopíruje sdílený kód do `docs/lib/`; test hlídá, že kopie sedí). Ikonu
aplikace i favicony webu vygeneruje `npm run icon`.

## Poznámky a omezení

- **iCal:** podporované jsou běžné události, celodenní události, časy v UTC, s `TZID` (převod přes
  `Intl` v telefonu) i bez pásma, `RRULE` s `FREQ=DAILY/WEEKLY` (`INTERVAL`, `COUNT`, `UNTIL`,
  `BYDAY`), `EXDATE`, přesunuté výskyty (`RECURRENCE-ID`) a zrušené události. Měsíční a roční
  opakování se bere jen jako první výskyt. Tajnou adresu Google Kalendáře nikomu neposílejte, je
  uložená jen v aplikaci Zepp a stahuje ji jen telefon.
- **Pole v aplikaci Zepp** může při vložení ztratit konce řádků, proto Šichta bere `;` jako konec
  řádku a web kopíruje rozpis rovnou se středníky.
- **Časy** jsou v místním čase. Telefon i hodinky by měly mít stejné časové pásmo.
- **Hodiny** se počítají podle začátku směny: noční z neděle na pondělí patří do týdne, kdy začala.
