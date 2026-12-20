// Minimal iCalendar (.ics) reader for shift calendars (e.g. a shared Google
// Calendar's "secret address in iCal format"). Pure: runs on the phone.
//
// Supported: VEVENT with DTSTART/DTEND (UTC "Z", TZID=…, floating, all-day
// VALUE=DATE), DURATION, SUMMARY, STATUS:CANCELLED, RRULE with
// FREQ=DAILY/WEEKLY (+INTERVAL, COUNT, UNTIL, BYDAY), EXDATE, and
// RECURRENCE-ID overrides. Everything else is ignored.
//
// Output uses the same shape as Šichta: { d, s, e, n } in the local time of
// the device running it, plus a: 1 for all-day events (no hours counted).

import { isoDate, addDays, fromIso, DAY_MS } from './dates.js'

const BYDAY = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 }

function unfold(text) {
  return String(text || '').replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n')
}

function unescape(v) {
  return v.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim()
}

// "DTSTART;TZID=Europe/Prague:20261221T060000" -> { name, params, value }
function parseLine(line) {
  const i = line.indexOf(':')
  if (i < 0) return null
  const [name, ...rest] = line.slice(0, i).split(';')
  const params = {}
  for (const p of rest) {
    const [k, v] = p.split('=')
    params[k.toUpperCase()] = (v || '').replace(/^"|"$/g, '')
  }
  return { name: name.toUpperCase(), params, value: line.slice(i + 1) }
}

// Offset (ms) of a named zone at a UTC instant, via Intl when available.
function zoneOffset(tz, utcMs) {
  try {
    const f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23',
      year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
    })
    const p = {}
    for (const part of f.formatToParts(new Date(utcMs))) p[part.type] = Number(part.value)
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - utcMs
  } catch (e) {
    return null
  }
}

/** ICS date value -> { ms } (instant) or { date } (all-day 'YYYY-MM-DD'). */
export function parseIcsDate(value, params) {
  const m = String(value).match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/)
  if (!m) return null
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  if (!m[4] || (params && params.VALUE === 'DATE')) return { date: isoDate(new Date(y, mo - 1, d)) }
  const h = Number(m[4])
  const mi = Number(m[5])
  const s = Number(m[6] || 0)
  if (m[7]) return { ms: Date.UTC(y, mo - 1, d, h, mi, s) }
  const tz = params && params.TZID
  if (tz) {
    // Wall time in tz -> instant (two passes handle DST edges).
    const guess = Date.UTC(y, mo - 1, d, h, mi, s)
    const off1 = zoneOffset(tz, guess)
    if (off1 != null) {
      const off2 = zoneOffset(tz, guess - off1)
      return { ms: guess - (off2 != null ? off2 : off1) }
    }
  }
  // Floating time (or unknown zone): device local time.
  return { ms: new Date(y, mo - 1, d, h, mi, s).getTime() }
}

// "PT8H30M", "P1D" -> ms
function parseDuration(v) {
  const m = String(v).match(/^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/)
  if (!m) return null
  const ms = ((Number(m[2] || 0) * 7 + Number(m[3] || 0)) * 24 * 3600 + Number(m[4] || 0) * 3600 + Number(m[5] || 0) * 60 + Number(m[6] || 0)) * 1000
  return m[1] === '-' ? -ms : ms
}

function readEvents(text) {
  const events = []
  let ev = null
  for (const raw of unfold(text)) {
    const line = raw.trim()
    if (line === 'BEGIN:VEVENT') ev = { exdates: [] }
    else if (line === 'END:VEVENT') {
      if (ev) events.push(ev)
      ev = null
    } else if (ev) {
      const p = parseLine(line)
      if (!p) continue
      if (p.name === 'DTSTART') ev.start = parseIcsDate(p.value, p.params)
      else if (p.name === 'DTEND') ev.end = parseIcsDate(p.value, p.params)
      else if (p.name === 'DURATION') ev.duration = parseDuration(p.value)
      else if (p.name === 'SUMMARY') ev.summary = unescape(p.value)
      else if (p.name === 'STATUS') ev.status = p.value.toUpperCase()
      else if (p.name === 'UID') ev.uid = p.value
      else if (p.name === 'RRULE') ev.rrule = p.value
      else if (p.name === 'RECURRENCE-ID') ev.recurrenceId = parseIcsDate(p.value, p.params)
      else if (p.name === 'EXDATE') {
        for (const v of p.value.split(',')) {
          const d = parseIcsDate(v, p.params)
          if (d) ev.exdates.push(d)
        }
      }
    }
  }
  return events
}

function key(t) {
  return t.date ? 'd' + t.date : 'm' + t.ms
}

function parseRule(rule) {
  const r = {}
  for (const part of rule.split(';')) {
    const [k, v] = part.split('=')
    r[k.toUpperCase()] = v
  }
  return r
}

// Occurrence starts of one event: [{ ms } | { date }], limited to [fromMs, toMs).
function occurrences(ev, fromMs, toMs) {
  const first = ev.start
  if (!ev.rrule) return [first]
  const r = parseRule(ev.rrule)
  if (r.FREQ !== 'DAILY' && r.FREQ !== 'WEEKLY') return [first]
  const interval = Math.max(1, Number(r.INTERVAL || 1))
  const count = r.COUNT ? Number(r.COUNT) : Infinity
  const until = r.UNTIL ? parseIcsDate(r.UNTIL, {}) : null
  const untilMs = until ? (until.ms != null ? until.ms : fromIso(until.date).getTime() + DAY_MS - 1) : Infinity
  const firstDay = first.date || isoDate(new Date(first.ms))
  const firstDate = first.date ? null : new Date(first.ms)
  const days = r.FREQ === 'WEEKLY' && r.BYDAY
    ? r.BYDAY.split(',').map((b) => BYDAY[b.replace(/^[+-]?\d+/, '')]).filter((n) => n != null)
    : null

  const at = (day) => {
    if (first.date) return { date: day }
    const d = fromIso(day)
    d.setHours(firstDate.getHours(), firstDate.getMinutes(), firstDate.getSeconds())
    return { ms: d.getTime() }
  }
  const ms = (t) => (t.ms != null ? t.ms : fromIso(t.date).getTime())

  const out = []
  let n = 0
  // Walk day by day (bounded): fine for shift calendars spanning months.
  const firstDow = fromIso(firstDay).getDay()
  const monday = addDays(firstDay, -((firstDow + 6) % 7))
  const since = (a, b) => Math.round((fromIso(b).getTime() - fromIso(a).getTime()) / DAY_MS)
  for (let i = 0, day = firstDay; i < 3700; i++, day = addDays(day, 1)) {
    let hit
    if (r.FREQ === 'DAILY') hit = since(firstDay, day) % interval === 0
    else {
      const dow = fromIso(day).getDay()
      hit = Math.floor(since(monday, day) / 7) % interval === 0 && (days ? days.includes(dow) : dow === firstDow)
    }
    if (!hit) continue
    const t = at(day)
    if (ms(t) < ms(first)) continue
    if (ms(t) > untilMs || n >= count) break
    n++
    if (ms(t) >= toMs) break
    if (ms(t) >= fromMs - 2 * DAY_MS) out.push(t)
  }
  return out
}

/**
 * ICS text -> shifts within [fromIso, toIso] (inclusive dates).
 * opts.filter: only events whose summary contains this text (case-insensitive).
 */
export function parseIcs(text, opts) {
  const o = opts || {}
  const from = o.from || '1970-01-01'
  const to = o.to || '2100-01-01'
  const fromMs = fromIso(from).getTime()
  const toMs = fromIso(addDays(to, 1)).getTime()
  const filter = (o.filter || '').trim().toLowerCase()

  const events = readEvents(text).filter((e) => e.start)
  // RECURRENCE-ID overrides replace a single generated occurrence.
  const overridden = {}
  for (const e of events) if (e.recurrenceId && e.uid) overridden[e.uid + key(e.recurrenceId)] = true

  const shifts = []
  for (const ev of events) {
    if (ev.status === 'CANCELLED') continue
    const summary = ev.summary || ''
    if (filter && summary.toLowerCase().indexOf(filter) < 0) continue
    const ex = {}
    for (const x of ev.exdates) ex[key(x)] = true

    let length
    if (ev.end) length = ev.start.date ? null : ev.end.ms - ev.start.ms
    else if (ev.duration != null) length = ev.duration
    else length = ev.start.date ? null : 0
    const allDayCount = ev.start.date
      ? Math.max(1, ev.end && ev.end.date ? Math.round((fromIso(ev.end.date) - fromIso(ev.start.date)) / DAY_MS) : ev.duration ? Math.round(ev.duration / DAY_MS) : 1)
      : 0

    const list = ev.recurrenceId ? [ev.start] : occurrences(ev, fromMs, toMs)
    for (const occ of list) {
      if (ex[key(occ)]) continue
      if (!ev.recurrenceId && ev.rrule && ev.uid && overridden[ev.uid + key(occ)]) continue
      if (occ.date) {
        for (let i = 0; i < allDayCount; i++) {
          const d = addDays(occ.date, i)
          if (d >= from && d <= to) shifts.push({ d, s: 0, e: 1440, n: summary, a: 1 })
        }
        continue
      }
      if (!(length > 0)) continue
      const start = new Date(occ.ms)
      const d = isoDate(start)
      if (d < from || d > to) continue
      const s = start.getHours() * 60 + start.getMinutes()
      shifts.push({ d, s, e: s + Math.round(length / 60000), n: summary })
    }
  }
  shifts.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.s - b.s))
  return shifts
}

const pad2 = (n) => (n < 10 ? '0' + n : '' + n)

function icsLocal(iso, minutes) {
  const d = fromIso(iso)
  d.setMinutes(minutes)
  return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + 'T' + pad2(d.getHours()) + pad2(d.getMinutes()) + '00'
}

function icsText(s) {
  return String(s).replace(/([\\,;])/g, '\\$1').replace(/\n/g, '\\n')
}

/** Shifts -> .ics text (floating local times, so it imports at the same wall-clock time). */
export function toIcs(shifts, name) {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')
  const out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Sichta//CS', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:' + icsText(name || 'Směny')]
  shifts.forEach((s, i) => {
    out.push('BEGIN:VEVENT', 'UID:' + s.d + '-' + s.s + '-' + i + '@sichta', 'DTSTAMP:' + stamp)
    if (s.a) out.push('DTSTART;VALUE=DATE:' + s.d.replace(/-/g, ''), 'DTEND;VALUE=DATE:' + addDays(s.d, 1).replace(/-/g, ''))
    else out.push('DTSTART:' + icsLocal(s.d, s.s), 'DTEND:' + icsLocal(s.d, s.e))
    out.push('SUMMARY:' + icsText(s.n || 'Směna'), 'END:VEVENT')
  })
  out.push('END:VCALENDAR')
  return out.join('\r\n') + '\r\n'
}
