# Jazyk Šichta

Šichta je jednoduchý textový zápis pracovních směn. Soubor má příponu `.sichta`, je to obyčejný
text (UTF-8) a jeden řádek = jeden údaj. Je navržený tak, aby ho uměl napsat člověk na mobilu
i AI z fotky papírového rozpisu.

```sichta
# Rozpis směn – sklad Brno, prosinec
rok 2026

R = 6-14 Ranní
O = 14-22 Odpolední
N = 22-6 Noční
V = volno

prosinec: R R O O V V N N N V V R R R O O V V N N N V V R R - - O O O N
24.12. volno
31.12. 6-12 zkrácená
5.1.-9.1. R
12.1., 14.1. 7:30-16:00 školení
```

## Řádky

| Zápis | Význam |
| --- | --- |
| `# text` | Komentář (může být i na konci řádku). |
| `rok 2027` | Výchozí rok pro data bez roku na **dalších** řádcích. Bez něj se rok odhadne: použije se ten, se kterým je datum nejblíž dnešku (v prosinci je tedy `3.1.` lednem příštího roku). |
| `R = 6-14 Ranní` | **Zkratka** (kód) směny: písmena/číslice, max. 12 znaků, nezáleží na velikosti písmen ani diakritice. Za časem může být poznámka. |
| `V = volno` | Zkratka, která znamená volno (např. když je na papíře „V“ nebo „D“ jako dovolená). |
| `21.12. R` | Jeden den se směnou podle zkratky. |
| `22.12. 6:30-15:00 sklad` | Jeden den s časem a poznámkou. Poznámka může být i v uvozovkách. |
| `23.12.-27.12. N` | Rozsah dní (nejvýš 62 dní). `28.12.-3.1.` správně přejde do nového roku. |
| `29.12., 30.12. O` | Výčet dní (lze kombinovat s rozsahy). |
| `29.12. 6-10 + 18-22` | Víc směn v jednom dni, spojené `+` (funguje i `R+N`). |
| `24.12. volno` | Ten den není směna (zruší, co pro něj platilo dřív). |
| `prosinec: R R O - - N` | **Řádek měsíce**: n-tá položka je n-tý den měsíce. Měsíc: `prosinec`, `prosince`, `prosinec 2026`, `12/2026`, `2026-12`. |
| `21.12.: R O - N` | **Řádek od dne**: položky jdou po sobě od zadaného data (hodí se na týdenní rozpisy). |

V řádcích měsíce a od dne je položka zkratka, čas (`6-14`), víc směn (`R+N`, `6-10+18-22`)
nebo volno: `-`, `.`, `x`, `volno` (a vlastní zkratky typu `V = volno`).

## Data a časy

- **Datum:** `21.12.`, `21.12.2026`, `21. 12. 2026`, `2026-12-21`. Den v týdnu na začátku se ignoruje
  (`Po 21.12. R`), takže nevadí, když ho AI opíše z papíru.
- **Čas:** `6`, `6:00`, `06:00`, `6.30`, rozsah `6-14`, `6:00-14:30`. Pomlčka může být i `–`.
  Konec `24` znamená půlnoc.
- **Přes půlnoc:** když je konec dřív nebo stejně jako začátek, končí směna další den (`22-6`).
  Směna se počítá ke dni, kdy začíná (i do hodin týdne a měsíce).

## Pravidla

1. Řádky se čtou shora dolů. **Pozdější řádek pro stejný den nahradí dřívější**, takže lze napsat
   celý měsíc jedním řádkem a pak opravit jednotlivé dny.
2. Zkratka musí být nadefinovaná **před** prvním použitím.
3. Řádky lze oddělit i středníkem `;` (pro vkládání do jednořádkového pole v aplikaci Zepp):
   `R = 6-14; O = 14-22; prosinec: R R O`. Když text nemá žádný konec řádku (ztratil se při vkládání),
   Šichta je doplní sama před `#`, `rok 2026`, `R =`, `prosinec:` a před každé datum, které není
   druhou částí rozsahu nebo výčtu.
4. Chybný řádek se přeskočí a nahlásí se jeho číslo a důvod česky. Ostatní řádky platí dál.

## Kontrola souboru

```sh
npm run sichta -- examples/rozpis.sichta          # tabulka směn + chyby
npm run sichta -- examples/rozpis.sichta --json   # JSON pro další zpracování
npm run sichta -- examples/rozpis.sichta --ics > smeny.ics   # export do kalendáře
```

Totéž umí webová stránka `docs/rozpis.html` (náhled, sken papíru, export).

## Prompt pro AI

Vyfoťte papírový rozpis, pošlete fotku AI (Claude, ChatGPT, Gemini…) a připojte tento text.
Výsledek vložte do nastavení aplikace Šichta (nebo na webovou stránku pro kontrolu).

<!-- prompt:start -->
```text
Na fotce je rozpis pracovních směn. Přepiš MOJE směny do jazyka Šichta.
Moje jméno / řádek v rozpisu: [DOPLŇTE JMÉNO]

Pravidla jazyka Šichta:
- Jeden údaj na řádek. Komentář začíná znakem #.
- "rok 2026" nastaví rok pro data bez roku.
- Zkratky směn: "R = 6-14 Ranní" (kód = začátek-konec a nepovinná poznámka). "V = volno" znamená volno.
  Když konec je dřív než začátek, směna končí další den (N = 22-6).
- Jeden den: "21.12. R" nebo "21.12. 6:30-15:00 poznámka".
- Rozsah: "23.12.-27.12. N". Výčet: "29.12., 30.12. R". Dvě směny v jednom dni: "29.12. 6-10 + 18-22".
- Celý měsíc jedním řádkem: "prosinec 2026: R R O - - N N" (n-tá položka = n-tý den, - = volno).
- Od konkrétního dne: "21.12.: R R O - - N" (položky jdou po sobě od toho dne).

Postup:
1. Nejdřív nadefinuj zkratky přesně podle legendy na papíře (časy směn). Když legenda chybí,
   použij časy z papíru, a pokud nejsou, napiš # POZOR: neznámý čas u ... a odhad.
2. Pak zapiš směny, ideálně řádkem měsíce nebo řádkem od dne. Dny bez směny označ "-".
3. Odpověz jen kódem Šichta v bloku ```, bez dalšího vysvětlování. Co nejde přečíst, označ komentářem # NEČITELNÉ.
```
<!-- prompt:end -->
