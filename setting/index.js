// Settings App, shown in the Zepp phone app (Profil › hodinky › Nastavení aplikací › Šichta).
// UI is Czech. Everything lives in settingsStorage as strings:
//   shifts     JSON [{ id, d, s, e, n }]  manual shifts
//   draft      JSON { id?, date, start, end, note, error }  add/edit form
//   script     Šichta text (SICHTA.md)
//   icsUrl     iCal URL, icsFilter: optional text filter, icsReload: timestamp to force a fetch
//   icsCache   JSON written by the Side Service (fetch result)
//   status     JSON { ok, text, time } written by the Side Service (last watch sync)
// Writing to settingsStorage re-renders the page.
import { parse, parseDate, parseTime, restoreLines } from '../shared/sichta.js'
import { isoDate, span } from '../shared/dates.js'
import { WEEKDAYS, dm, hoursText, minutesOf, countText } from '../shared/shifts.js'

const C = {
  ink: '#1c1b1f',
  muted: '#67646d',
  line: '#e4e1e8',
  bg: '#f6f5f8',
  card: '#ffffff',
  accent: '#e8590c',
  soft: '#f1eff4',
  ok: '#2b8a3e',
  err: '#c92a2a',
}

function getJson(storage, key, fallback) {
  try {
    const v = JSON.parse(storage.getItem(key) || 'null')
    return v == null ? fallback : v
  } catch (e) {
    return fallback
  }
}

function setJson(storage, key, value) {
  storage.setItem(key, JSON.stringify(value))
}

// Text renders inline, so every line gets its own View.
function line(text, style) {
  return View({ style: { marginTop: '4px' } }, [Text({ paragraph: true, style: { fontSize: '14px', lineHeight: '20px', color: C.muted, ...style } }, [text])])
}

function h(text) {
  return Text({ style: { fontSize: '17px', fontWeight: 'bold', color: C.ink } }, [text])
}

function card(children, extra) {
  return View(
    {
      style: {
        background: C.card,
        border: '1px solid ' + C.line,
        borderRadius: '12px',
        padding: '16px',
        margin: '0 16px 16px',
        ...extra,
      },
    },
    children.filter(Boolean),
  )
}

function btn(label, onClick, primary) {
  return Button({
    label,
    style: {
      fontSize: '13px',
      borderRadius: '8px',
      padding: '0 12px',
      marginRight: '8px',
      color: primary ? '#ffffff' : C.ink,
      background: primary ? C.accent : C.soft,
    },
    onClick,
  })
}

function buttons(list) {
  return View({ style: { display: 'flex', flexDirection: 'row', flexWrap: 'wrap', marginTop: '12px' } }, list.filter(Boolean))
}

function input(label, value, placeholder, onChange, maxLength) {
  return View({ style: { marginTop: '10px' } }, [
    TextInput({
      label,
      placeholder,
      value: value || '',
      maxLength: maxLength || 60,
      labelStyle: { fontSize: '13px', color: C.muted },
      subStyle: { fontSize: '16px', color: C.ink, border: '1px solid ' + C.line, borderRadius: '8px', padding: '10px' },
      onChange,
    }),
  ])
}

function row(left, right) {
  return View(
    {
      style: {
        display: 'flex',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '10px 0',
        borderBottom: '1px solid ' + C.line,
      },
    },
    [View({ style: { flex: 1, minWidth: 0 } }, left), View({ style: { display: 'flex', flexDirection: 'row' } }, right)],
  )
}

function dayLabel(iso) {
  const d = new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)))
  return WEEKDAYS[d.getDay()] + ' ' + dm(iso) + iso.slice(0, 4)
}

const pad = (n) => (n < 10 ? '0' + n : '' + n)
const hmText = (m) => Math.floor((m % 1440) / 60) + ':' + pad(m % 60)

// Code definitions from the script (R = 6-14) so quick-add understands them too.
function codeLines(script) {
  return String(script || '')
    .split(/\r?\n|;/)
    .filter((l) => /^\s*[^\s=#:]+\s*=/.test(l))
    .join('\n')
}

let idSeq = 0
function newId() {
  idSeq += 1
  return Date.now().toString(36) + idSeq
}

AppSettingsPage({
  build({ settingsStorage: storage }) {
    const today = isoDate(new Date())
    const shifts = getJson(storage, 'shifts', []).slice().sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.s - b.s))
    const draft = getJson(storage, 'draft', {})
    const script = storage.getItem('script') || ''
    const icsUrl = storage.getItem('icsUrl') || ''
    const icsFilter = storage.getItem('icsFilter') || ''
    const ics = getJson(storage, 'icsCache', null)
    const status = getJson(storage, 'status', null)
    const parsed = parse(script)
    const upcoming = shifts.filter((s) => s.d >= today)
    const past = shifts.length - upcoming.length

    const setDraft = (patch) => setJson(storage, 'draft', { ...draft, ...patch, error: '' })

    const saveDraft = () => {
      const d = parseDate(draft.date)
      const s = parseTime(draft.start)
      let e = parseTime(draft.end)
      let error = ''
      if (!d) error = 'Zadejte datum, např. 21.12. nebo 21.12.2026.'
      else if (s == null || s >= 1440) error = 'Zadejte začátek, např. 6:00.'
      else if (e == null) error = 'Zadejte konec, např. 14:00.'
      else if (e === s) error = 'Začátek a konec jsou stejné.'
      if (error) return setJson(storage, 'draft', { ...draft, error })
      if (e < s) e += 1440 // overnight
      const item = { id: draft.id || newId(), d, s, e, n: String(draft.note || '').trim() }
      const next = draft.id ? shifts.map((x) => (x.id === draft.id ? item : x)) : shifts.concat([item])
      setJson(storage, 'shifts', next)
      storage.removeItem('draft')
    }

    const quickAdd = (val) => {
      const text = String(val || '').trim()
      if (!text) return
      const res = parse(codeLines(script) + '\n' + text)
      if (res.errors.length) return setJson(storage, 'draft', { ...draft, error: 'Rychlé přidání: ' + res.errors[0].msg })
      if (!res.shifts.length) return
      setJson(storage, 'shifts', shifts.concat(res.shifts.map((s) => ({ ...s, id: newId() }))))
    }

    // ---------- status ----------
    const statusCard = card([
      h('Stav'),
      line(status ? status.time + ' · ' + status.text : 'Otevřete Šichtu na hodinkách, data se synchronizují samy.', {
        color: status ? (status.ok ? C.ok : C.err) : C.muted,
      }),
      line('Ručně: ' + upcoming.length + ' nadcházejících · Rozpis: ' + parsed.shifts.length + ' · Kalendář: ' + (ics && ics.shifts ? ics.shifts.length : 0)),
    ])

    // ---------- add / edit ----------
    const editing = !!draft.id
    const formCard = card(
      [
        h(editing ? 'Upravit směnu' : 'Přidat směnu'),
        input('Datum', draft.date, '21.12. nebo 21.12.2026', (v) => setDraft({ date: String(v || '').trim() }), 20),
        View({ style: { display: 'flex', flexDirection: 'row' } }, [
          View({ style: { flex: 1, marginRight: '8px' } }, [input('Začátek', draft.start, '6:00', (v) => setDraft({ start: String(v || '').trim() }), 5)]),
          View({ style: { flex: 1 } }, [input('Konec', draft.end, '14:00', (v) => setDraft({ end: String(v || '').trim() }), 5)]),
        ]),
        input('Poznámka (nepovinné)', draft.note, 'např. sklad, zástup', (v) => setDraft({ note: String(v || '') }), 40),
        draft.error ? line(draft.error, { color: C.err }) : null,
        buttons([
          btn(editing ? 'Uložit změny' : 'Přidat', saveDraft, true),
          draft.date || draft.start || draft.end || draft.note || editing ? btn('Zrušit', () => storage.removeItem('draft')) : null,
        ]),
        line('Konec dřív než začátek = noční směna přes půlnoc (22:00 – 6:00).', { fontSize: '12px' }),
        input('Rychlé přidání (jazyk Šichta)', '', '22.12. 6-14 sklad   nebo   23.12.-27.12. N', quickAdd, 200),
      ],
      editing ? { borderLeft: '4px solid ' + C.accent } : null,
    )

    // ---------- manual list ----------
    const listCard = card([
      h('Moje směny (' + upcoming.length + ')'),
      upcoming.length
        ? View(
            { style: { marginTop: '4px' } },
            upcoming.map((s) =>
              row(
                [
                  Text({ style: { fontSize: '15px', color: C.ink } }, [dayLabel(s.d) + '  ' + hmText(s.s) + '-' + hmText(s.e)]),
                  s.n ? line(s.n, { fontSize: '13px', marginTop: '0' }) : null,
                ].filter(Boolean),
                [
                  btn('Upravit', () =>
                    setJson(storage, 'draft', {
                      id: s.id,
                      date: dm(s.d) + s.d.slice(0, 4),
                      start: hmText(s.s),
                      end: hmText(s.e),
                      note: s.n || '',
                    }),
                  ),
                  btn('Smazat', () => {
                    setJson(storage, 'shifts', shifts.filter((x) => x.id !== s.id))
                    if (draft.id === s.id) storage.removeItem('draft')
                  }),
                ],
              ),
            ),
          )
        : line('Zatím žádné. Přidejte směnu nahoře, vložte rozpis nebo připojte kalendář.'),
      past ? buttons([btn('Smazat minulé (' + past + ')', () => setJson(storage, 'shifts', shifts.filter((s) => s.d >= today)))]) : null,
    ])

    // ---------- Šichta script ----------
    const preview = parsed.shifts.filter((s) => s.d >= today).slice(0, 8)
    const scriptLines = script.split(/\r?\n|;/).map((l) => l.trim()).filter(Boolean)
    const scriptCard = card([
      h('Rozpis v jazyce Šichta'),
      line('Celý rozpis jako text, např. přepsaný z papíru pomocí AI nebo z webu Šichta (odkaz v README). Syntaxe je dole.'),
      input(script ? 'Nahradit celý rozpis' : 'Vložit rozpis', '', 'R = 6-14; prosinec: R R O - - N', (v) => {
        // the input is one line: put back line breaks lost when pasting
        const t = restoreLines(String(v || '').trim())
        if (t) storage.setItem('script', t)
      }, 20000),
      script ? input('Přidat řádek na konec', '', '24.12. volno', (v) => {
        const t = String(v || '').trim()
        if (t) storage.setItem('script', script + '\n' + t)
      }, 2000) : null,
      script
        ? View({ style: { marginTop: '12px', background: C.soft, borderRadius: '8px', padding: '10px' } },
            scriptLines.slice(0, 40).map((l) => View({}, [Text({ style: { fontSize: '12px', lineHeight: '18px', fontFamily: 'monospace', color: C.ink } }, [l])]))
              .concat(scriptLines.length > 40 ? [line('… a dalších ' + (scriptLines.length - 40) + ' řádků', { fontSize: '12px' })] : []))
        : null,
      script && !parsed.shifts.length && !parsed.errors.length
        ? line('Rozpis neobsahuje žádnou směnu (vše je komentář nebo volno). Pokud se při vkládání ztratily konce řádků, oddělte řádky středníkem „;“.', { color: C.err, marginTop: '8px' })
        : null,
      script && parsed.shifts.length ? line('Rozpoznáno: ' + countText(parsed.shifts.length, 'směna', 'směny', 'směn') + ', ' + hoursText(parsed.shifts.reduce((a, s) => a + minutesOf(s), 0)) + '.', { color: C.ok, marginTop: '8px' }) : null,
      ...parsed.errors.slice(0, 10).map((e) => line('Řádek ' + e.line + ': ' + e.msg + '  [' + e.text + ']', { color: C.err, fontSize: '13px' })),
      preview.length
        ? View({ style: { marginTop: '8px' } }, preview.map((s) => line(dayLabel(s.d) + '  ' + span(s) + (s.n ? ' · ' + s.n : ''), { color: C.ink, fontSize: '13px', marginTop: '0' })))
        : null,
      script ? buttons([btn('Smazat rozpis', () => storage.removeItem('script'))]) : null,
    ])

    // ---------- iCal ----------
    const icsCard = card([
      h('Kalendář (iCal)'),
      line('Události z kalendáře se přidají ke směnám. Google Kalendář: nastavení kalendáře › Integrace kalendáře › Tajná adresa ve formátu iCal.'),
      input(icsUrl ? 'Změnit adresu' : 'Adresa .ics', '', 'https://calendar.google.com/…/basic.ics', (v) => {
        const t = String(v || '').trim()
        if (t) storage.setItem('icsUrl', t)
      }, 1000),
      icsUrl ? line(icsUrl.length > 60 ? icsUrl.slice(0, 57) + '…' : icsUrl, { fontFamily: 'monospace', fontSize: '12px', color: C.ink }) : null,
      icsUrl ? input('Jen události obsahující (nepovinné)', icsFilter, 'např. směna', (v) => storage.setItem('icsFilter', String(v || '').trim()), 40) : null,
      ics ? line(ics.time + ' · ' + ics.text, { color: ics.ok ? C.ok : C.err }) : icsUrl ? line('Načítám… (nechte aplikaci Zepp otevřenou)') : null,
      icsUrl
        ? buttons([
            btn('Načíst znovu', () => storage.setItem('icsReload', String(Date.now()))),
            btn('Odebrat kalendář', () => {
              storage.removeItem('icsUrl')
              storage.removeItem('icsFilter')
              storage.removeItem('icsCache')
            }),
          ])
        : null,
    ])

    // ---------- syntax help ----------
    const code = (t) => View({}, [Text({ style: { fontSize: '12px', lineHeight: '18px', fontFamily: 'monospace', color: C.ink } }, [t])])
    const helpCard = card([
      h('Jazyk Šichta – tahák'),
      View({ style: { marginTop: '8px', background: C.soft, borderRadius: '8px', padding: '10px' } }, [
        code('# komentář'),
        code('R = 6-14 Ranní      zkratka směny'),
        code('N = 22-6            přes půlnoc'),
        code('21.12. R'),
        code('22.12. 6:30-15:00 sklad'),
        code('23.12.-27.12. N     rozsah'),
        code('29.12., 30.12. 6-10 + 18-22'),
        code('24.12. volno        zruší den'),
        code('prosinec: R R O - - N N'),
        code('21.12.: R O - N     od daného dne'),
      ]),
      line('Řádky lze oddělit i středníkem „;“, pokud se při vkládání ztratí konce řádků. Pozdější řádek pro stejný den nahradí dřívější.', { fontSize: '12px' }),
    ])

    return View({ style: { background: C.bg, minHeight: '100vh', paddingTop: '16px', paddingBottom: '24px' } }, [
      View({ style: { margin: '0 16px 16px' } }, [
        Text({ style: { fontSize: '24px', fontWeight: 'bold', color: C.ink } }, ['Šichta']),
        line('Vaše směny na hodinkách. Hodinky si data stáhnou při otevření aplikace a fungují pak i offline.'),
      ]),
      statusCard,
      formCard,
      listCard,
      scriptCard,
      icsCard,
      helpCard,
    ])
  },
})
