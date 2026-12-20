// Šichta: a tiny plain-text language for work shifts.
// Full description in SICHTA.md. Pure functions, no Zepp APIs: used by the
// phone (side service + settings), the companion web page and the tests.
//
//   # komentář
//   rok 2027                     výchozí rok pro data bez roku
//   R = 6-14 Ranní               zkratka (kód) směny
//   N = 22-6                     konec <= začátek: přes půlnoc
//   V = volno
//   21.12. R                     jeden den
//   22.12. 6:30-15:00 sklad      čas + poznámka
//   23.12.-27.12. N              rozsah
//   29.12., 30.12. 6-10 + 18-22  výčet, dvě směny v jednom dni
//   24.12. volno                 zruší, co pro ten den platilo dřív
//   prosinec: R R O - - N N      řádek: n-tá položka = n-tý den měsíce
//   21.12.: R R O O - - N        řádek od zadaného dne
//
// A shift is { d: 'YYYY-MM-DD', s: start minute, e: end minute (> s, may be
// past 1440 for overnight shifts), n: note }.

import { isoDate, fromIso, addDays, isValidDate, daysInMonth } from './dates.js'

const MONTHS = {
  leden: 1, unor: 2, brezen: 3, duben: 4, kveten: 5, cerven: 6,
  cervenec: 7, srpen: 8, zari: 9, rijen: 10, listopad: 11, prosinec: 12,
  // genitive, as printed on many rosters ("Rozpis směn prosince 2026")
  ledna: 1, unora: 2, brezna: 3, dubna: 4, kvetna: 5, cervna: 6,
  cervence: 7, srpna: 8, rijna: 10, listopadu: 11, prosince: 12,
}

const OFF = ['-', '.', 'volno', 'x']
const MAX_RANGE = 62

const DATE = '(?:\\d{4}-\\d{1,2}-\\d{1,2}|\\d{1,2}\\.\\d{1,2}\\.(?:\\d{4})?)'
const DATE_ITEM = DATE + '(?:\\s*(?:-|\\.\\.)\\s*' + DATE + ')?'
const DATES_RE = new RegExp('^(' + DATE_ITEM + '(?:\\s*,\\s*' + DATE_ITEM + ')*)(?:\\s+|$)')
const TIME_RE = /^(\d{1,2})(?:[:.](\d{2}))?-(\d{1,2})(?:[:.](\d{2}))?$/
const CODE_RE = /^[\p{L}_][\p{L}\p{N}_]{0,11}$/u
const WEEKDAY_RE = /^(?:po|út|ut|st|čt|ct|pá|pa|so|ne)\.?\s+(?=\d)/i

function fold(s) {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}

function stripQuotes(s) {
  const t = s.trim()
  const m = t.match(/^["„“'](.*)["“”']$/)
  return m ? m[1].trim() : t
}

/** '6', '6:30', '6.30', '14:00' -> minutes; 24 allowed (end of day). */
export function parseTime(str) {
  const m = String(str || '').trim().match(/^(\d{1,2})(?:[:.](\d{2}))?$/)
  if (!m) return null
  const h = Number(m[1])
  const min = m[2] ? Number(m[2]) : 0
  if (h > 24 || min > 59 || (h === 24 && min > 0)) return null
  return h * 60 + min
}

/** '6-14', '22:00-6:00' -> { s, e } with e > s, or null. */
export function parseTimeRange(token) {
  const m = token.match(TIME_RE)
  if (!m) return null
  const s = parseTime(m[1] + (m[2] ? ':' + m[2] : ''))
  let e = parseTime(m[3] + (m[4] ? ':' + m[4] : ''))
  if (s == null || e == null || s >= 1440) return null
  if (e === s) return null
  if (e < s) e += 1440
  return { s, e }
}

/** Year closest to today for a day/month without a year. */
function nearestYear(m, d, today) {
  const t = fromIso(today).getTime()
  let best = null
  for (const y of [Number(today.slice(0, 4)) - 1, Number(today.slice(0, 4)), Number(today.slice(0, 4)) + 1]) {
    if (!isValidDate(y, m, d)) continue
    const diff = Math.abs(new Date(y, m - 1, d).getTime() - t)
    if (!best || diff < best.diff) best = { y, diff }
  }
  return best ? best.y : Number(today.slice(0, 4))
}

/** One date token -> 'YYYY-MM-DD' or null. year: explicit default year or null (= nearest). */
export function parseDate(str, opts) {
  const o = opts || {}
  const today = o.today || isoDate(new Date())
  const t = String(str || '').trim().replace(/(\d{1,2})\.\s+(\d{1,2})\./, '$1.$2.')
  let y, m, d
  let mm = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (mm) {
    y = Number(mm[1])
    m = Number(mm[2])
    d = Number(mm[3])
  } else {
    mm = t.match(/^(\d{1,2})\.(\d{1,2})\.?(?:\s*(\d{4}))?$/)
    if (!mm) return null
    d = Number(mm[1])
    m = Number(mm[2])
    y = mm[3] ? Number(mm[3]) : o.year || nearestYear(m, d, today)
  }
  if (!isValidDate(y, m, d)) return null
  return isoDate(new Date(y, m - 1, d))
}

// "21. 12. 2026" -> "21.12.2026" so dates are single tokens.
function normalizeLine(line) {
  return line
    .replace(/[–—]/g, '-')
    .replace(/\u00a0/g, ' ')
    .replace(/(\d{1,2})\.\s+(\d{1,2})\./g, '$1.$2.')
    .replace(/(\d{1,2}\.\d{1,2}\.)\s+(\d{4})(?![\d:.-])/g, '$1$2')
    .trim()
    .replace(WEEKDAY_RE, '')
}

function parseDateList(text, ctx) {
  const out = []
  for (const part of text.split(/\s*,\s*/)) {
    const r = part.match(new RegExp('^(' + DATE + ')(?:\\s*(?:-|\\.\\.)\\s*(' + DATE + '))?$'))
    const a = r && parseDate(r[1], ctx)
    if (!a) throw new Error('Neplatné datum „' + part + '“')
    if (!r[2]) {
      out.push(a)
      continue
    }
    let b = parseDate(r[2], ctx)
    if (!b) throw new Error('Neplatné datum „' + r[2] + '“')
    // 28.12.-3.1. without years: the end is in the next year.
    if (b < a && !/\d{4}/.test(r[2])) b = isoDate(new Date(Number(b.slice(0, 4)) + 1, Number(b.slice(5, 7)) - 1, Number(b.slice(8))))
    if (b < a) throw new Error('Rozsah „' + part + '“ končí dřív, než začíná')
    let n = 0
    for (let d = a; d <= b; d = addDays(d, 1)) {
      if (++n > MAX_RANGE) throw new Error('Rozsah „' + part + '“ je delší než ' + MAX_RANGE + ' dní')
      out.push(d)
    }
  }
  return out
}

/**
 * One cell: 'R', '6-14', 'R+N', '-' -> list of { s, e, n } ([] = volno),
 * or null when it is not a shift at all.
 */
function parseCell(token, codes) {
  const t = token.trim()
  if (OFF.includes(t.toLowerCase())) return []
  const items = []
  for (const piece of t.split('+')) {
    if (!piece) return null
    const time = parseTimeRange(piece)
    if (time) {
      items.push({ s: time.s, e: time.e, n: '' })
      continue
    }
    const code = codes[fold(piece)]
    if (!code) return null
    items.push(...code.map((c) => ({ ...c })))
  }
  return items
}

function parseCodeDef(def, codes) {
  const tokens = def.trim().replace(/\s*\+\s*/g, '+').split(/\s+/).filter(Boolean)
  if (!tokens.length) throw new Error('Chybí čas směny')
  const items = parseCell(tokens[0], codes)
  if (!items) throw new Error('Neplatný čas „' + tokens[0] + '“ (např. 6-14 nebo 6:00-14:00)')
  const note = stripQuotes(tokens.slice(1).join(' '))
  return items.map((i) => ({ ...i, n: i.n || note }))
}

function rowStart(head, ctx) {
  const h = head.trim()
  const asDate = parseDate(h, ctx)
  if (asDate) return asDate
  let m = h.match(/^(\p{L}+)(?:\s+(\d{4}))?$/u)
  if (m && MONTHS[fold(m[1])]) {
    const mon = MONTHS[fold(m[1])]
    const y = m[2] ? Number(m[2]) : ctx.year || nearestYear(mon, 15, ctx.today)
    return isoDate(new Date(y, mon - 1, 1))
  }
  m = h.match(/^(\d{1,2})\s*[/.]\s*(\d{4})$/) || h.match(/^(\d{4})-(\d{1,2})$/)
  if (m) {
    const [y, mon] = m[1].length === 4 ? [Number(m[1]), Number(m[2])] : [Number(m[2]), Number(m[1])]
    if (mon >= 1 && mon <= 12) return isoDate(new Date(y, mon - 1, 1))
  }
  return null
}

const WEEKDAY_TOKEN = /^(?:po|út|ut|st|čt|ct|pá|pa|so|ne)\.?$/i
const DATE_TOKEN = /^(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\.\d{1,2}\.(?:\d{4})?)/
const isDateToken = (t) => DATE_TOKEN.test(t || '')
const isMonthWord = (t) => !!MONTHS[fold(String(t || '').replace(/:$/, ''))]

/**
 * Text pasted into a one-line field (the Zepp app's settings input) loses its
 * line breaks, so "# nadpis rok 2026 R = 6-14 prosinec: R R" would be one
 * comment. With no newline in the text, this puts a line break back before
 * every token that can only start a line: "#", "rok 2026", "R =", "prosinec:"
 * and dates that are not the second half of a range or list.
 */
export function restoreLines(text) {
  const src = String(text || '')
  if (/\n/.test(src)) return src
  const tokens = src
    .replace(/(\d{1,2})\.\s+(\d{1,2})\./g, '$1.$2.')
    .split(/\s+/)
    .filter(Boolean)
  const starts = new Set()
  tokens.forEach((t, i) => {
    const next = tokens[i + 1] || ''
    const prev = tokens[i - 1] || ''
    if (/^#/.test(t)) starts.add(i)
    else if (/^rok$/i.test(t) && /^\d{4};?$/.test(next)) starts.add(i)
    else if (/^[^\s=#:;]+$/.test(t) && /^=/.test(next)) starts.add(i)
    else if (/^[^\s=#:;]+=/.test(t) && !isDateToken(t)) starts.add(i)
    else if (/^\p{L}+:$/u.test(t) && isMonthWord(t)) starts.add(i)
    else if (isMonthWord(t) && /^\d{4}:$/.test(next)) starts.add(i)
    else if (/^(?:\d{1,2}\/\d{4}|\d{4}-\d{1,2}):$/.test(t)) starts.add(i)
    else if (isDateToken(t)) {
      // second half of "23.12. - 27.12." or "29.12., 30.12." stays on its line
      if (/[,–-]$/.test(prev) && prev.length > 1) return
      if (/^[–-]$/.test(prev) && isDateToken(tokens[i - 2])) return
      if (prev === ',') return
      starts.add(WEEKDAY_TOKEN.test(prev) ? i - 1 : i)
    }
  })
  return tokens.map((t, i) => (i && starts.has(i) ? '\n' : i ? ' ' : '') + t).join('')
}

/**
 * Parses Šichta text. Never throws: bad lines are reported in `errors`
 * (Czech messages) and skipped.
 * opts.today: 'YYYY-MM-DD' used to guess years (default: today).
 */
export function parse(text, opts) {
  const ctx = { today: (opts && opts.today) || isoDate(new Date()), year: null }
  const codes = {}
  const days = {} // date -> [{ s, e, n }]
  const errors = []

  const lines = restoreLines(text).split(/\r?\n|;/)
  lines.forEach((raw, i) => {
    const line = normalizeLine(raw.replace(/#.*$/, ''))
    if (!line) return
    const fail = (msg) => errors.push({ line: i + 1, text: raw.trim(), msg })
    try {
      // rok 2027
      let m = line.match(/^rok\s+(\d{4})$/i)
      if (m) {
        ctx.year = Number(m[1])
        return
      }
      // R = 6-14 Ranní
      m = line.match(/^([^\s=]+)\s*=\s*(.*)$/)
      if (m) {
        if (!CODE_RE.test(m[1])) return fail('Neplatná zkratka „' + m[1] + '“ (písmena a číslice, max. 12 znaků)')
        codes[fold(m[1])] = parseCodeDef(m[2], codes)
        return
      }
      // prosinec 2026: R R O   /   21.12.: R R O
      m = line.match(/^(.+?):(?:\s+(.*))?$/)
      const start = m && !/\d:\d/.test(m[1]) ? rowStart(m[1], ctx) : null
      if (m && start) {
        const cells = (m[2] || '').replace(/\s*\+\s*/g, '+').split(/\s+/).filter(Boolean)
        const fromDay1 = !parseDate(m[1], ctx)
        if (fromDay1) {
          const [y, mon] = start.split('-').map(Number)
          if (cells.length > daysInMonth(y, mon)) return fail('Řádek má ' + cells.length + ' položek, ale měsíc má jen ' + daysInMonth(y, mon) + ' dní')
        } else if (cells.length > MAX_RANGE) return fail('Řádek je delší než ' + MAX_RANGE + ' dní')
        const bad = []
        cells.forEach((cell, k) => {
          const items = parseCell(cell, codes)
          if (!items) bad.push(cell)
          else days[addDays(start, k)] = items
        })
        if (bad.length) fail('Neznámá směna: ' + bad.join(', ') + ' (nadefinujte ji, např. ' + bad[0] + ' = 6-14)')
        return
      }
      // 22.12. 6-14 sklad   /   1.12.-5.12., 8.12. R
      m = line.match(DATES_RE)
      if (!m) return fail('Nerozumím řádku. Začněte datem (21.12.), měsícem (prosinec:) nebo zkratkou (R = 6-14).')
      const dates = parseDateList(m[1], ctx)
      const tokens = line.slice(m[0].length).replace(/\s*\+\s*/g, '+').split(/\s+/).filter(Boolean)
      if (!tokens.length) return fail('Chybí směna: doplňte čas (6-14), zkratku nebo „volno“')
      const items = parseCell(tokens[0], codes)
      if (!items) return fail('Neznámá směna „' + tokens[0] + '“ (čas jako 6-14, nebo zkratka nadefinovaná přes R = 6-14)')
      const note = stripQuotes(tokens.slice(1).join(' '))
      for (const d of dates) days[d] = items.map((it) => ({ ...it, n: note || it.n }))
    } catch (e) {
      fail(e.message)
    }
  })

  const shifts = []
  Object.keys(days)
    .sort()
    .forEach((d) => days[d].forEach((it) => shifts.push({ d, s: it.s, e: it.e, n: it.n || '' })))
  shifts.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.s - b.s))
  return { shifts, errors }
}

const pad = (n) => (n < 10 ? '0' + n : '' + n)
function hmm(min) {
  const m = min % 1440
  return Math.floor(m / 60) + ':' + pad(m % 60)
}

/** Shifts -> Šichta text, one line per day (the inverse of parse for plain lines). */
export function format(shifts) {
  const byDay = {}
  for (const sh of shifts) (byDay[sh.d] = byDay[sh.d] || []).push(sh)
  return Object.keys(byDay)
    .sort()
    .map((d) => {
      const list = byDay[d]
      const [y, m, day] = d.split('-').map(Number)
      const times = list.map((s) => hmm(s.s) + '-' + hmm(s.e)).join(' + ')
      const note = list.map((s) => s.n).filter(Boolean)[0] || ''
      return day + '.' + m + '.' + y + ' ' + times + (note ? ' ' + note : '')
    })
    .join('\n')
}
