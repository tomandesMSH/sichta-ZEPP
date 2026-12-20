// Shift math and Czech labels for the watch (pure, unit tested).
// Shift: { d: 'YYYY-MM-DD', s, e: minutes after midnight of d (e may exceed
// 1440), n: note, a: 1 for all-day events }.

import { isoDate, addDays, toMs, weekStart, span, hm } from './dates.js'

export const WEEKDAYS = ['Ne', 'Po', 'Út', 'St', 'Čt', 'Pá', 'So']
export const WEEKDAYS_LONG = ['Neděle', 'Pondělí', 'Úterý', 'Středa', 'Čtvrtek', 'Pátek', 'Sobota']

export function sortShifts(list) {
  return list.slice().sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.s - b.s || a.e - b.e))
}

/** Merges sources and drops exact duplicates (same day, start, end). */
export function mergeShifts(...lists) {
  const seen = {}
  const out = []
  for (const list of lists) {
    for (const sh of list || []) {
      const k = sh.d + '|' + sh.s + '|' + sh.e
      if (seen[k]) continue
      seen[k] = true
      out.push(sh)
    }
  }
  return sortShifts(out)
}

export function inRange(list, from, to) {
  return list.filter((s) => s.d >= from && s.d <= to)
}

/** First shift that has not ended yet (an ongoing one counts). All-day events are skipped. */
export function nextShift(list, nowMs) {
  let best = null
  for (const sh of list) {
    if (sh.a) continue
    const end = toMs(sh.d, sh.e)
    if (end <= nowMs) continue
    const start = toMs(sh.d, sh.s)
    if (!best || start < best.start) best = { shift: sh, start, end }
  }
  return best ? { ...best, ongoing: best.start <= nowMs } : null
}

export function minutesOf(sh) {
  return sh.a ? 0 : sh.e - sh.s
}

/** Total minutes of shifts starting on days in [from, to]. */
export function totalMinutes(list, from, to) {
  return inRange(list, from, to).reduce((sum, sh) => sum + minutesOf(sh), 0)
}

/** Hours this week (Mon–Sun) and this calendar month, in minutes. */
export function totals(list, today) {
  const ws = weekStart(today)
  const ms = today.slice(0, 8) + '01'
  const next = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 1)
  return {
    week: totalMinutes(list, ws, addDays(ws, 6)),
    month: totalMinutes(list, ms, addDays(isoDate(next), -1)),
  }
}

/** 450 -> '7,5 h', 480 -> '8 h' (Czech decimal comma). */
export function hoursText(minutes) {
  const h = Math.round((minutes / 60) * 10) / 10
  return String(h).replace('.', ',') + ' h'
}

export function plural(n, one, few, many) {
  return n === 1 ? one : n >= 2 && n <= 4 ? few : many
}

/** 1 směna, 3 směny, 5 směn */
export function countText(n, one, few, many) {
  return n + ' ' + plural(n, one, few, many)
}

/** Countdown text: 'Za 45 min', 'Za 2 h 15 min', 'Za 1 den 3 h', 'Za 5 dní'. */
export function untilText(ms) {
  const mins = Math.max(0, Math.ceil(ms / 60000))
  if (mins < 1) return 'Teď'
  if (mins < 60) return 'Za ' + mins + ' min'
  const h = Math.floor(mins / 60)
  const m = mins % 60
  if (h < 24) return 'Za ' + h + ' h' + (m ? ' ' + m + ' min' : '')
  const d = Math.floor(h / 24)
  const rh = h % 24
  const days = d + ' ' + plural(d, 'den', 'dny', 'dní')
  return 'Za ' + days + (d < 3 && rh ? ' ' + rh + ' h' : '')
}

export function leftText(ms) {
  const mins = Math.max(0, Math.ceil(ms / 60000))
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return 'Končí za ' + (h ? h + ' h' + (m ? ' ' + m + ' min' : '') : m + ' min')
}

/** '21.12.' */
export function dm(iso) {
  return Number(iso.slice(8, 10)) + '.' + Number(iso.slice(5, 7)) + '.'
}

/** 'Dnes', 'Zítra', 'Pozítří', 'Pátek', or 'Po 4.1.' when further away. */
export function dayWord(iso, today) {
  if (iso === today) return 'Dnes'
  if (iso === addDays(today, 1)) return 'Zítra'
  if (iso === addDays(today, 2)) return 'Pozítří'
  const dow = new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))).getDay()
  if (iso < addDays(today, 7)) return WEEKDAYS_LONG[dow]
  return WEEKDAYS[dow] + ' ' + dm(iso)
}

/** Header for the home screen. */
export function headline(list, nowMs) {
  const today = isoDate(new Date(nowMs))
  const next = nextShift(list, nowMs)
  if (!next) return { day: 'Žádná směna', time: '', rel: 'V plánu nic není', note: '' }
  const sh = next.shift
  return {
    day: dayWord(sh.d, today),
    time: span(sh),
    rel: next.ongoing ? leftText(next.end - nowMs) : untilText(next.start - nowMs),
    note: sh.n || '',
    ongoing: next.ongoing,
  }
}

/** Next `n` days from today: [{ d, label, shifts }]. */
export function upcomingDays(list, today, n) {
  const out = []
  for (let i = 0; i < n; i++) {
    const d = addDays(today, i)
    const dow = new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))).getDay()
    out.push({
      d,
      label: WEEKDAYS[dow] + ' ' + dm(d),
      weekend: dow === 0 || dow === 6,
      shifts: list.filter((s) => s.d === d),
    })
  }
  return out
}

export { span, hm }
