// Side Service: runs inside the Zepp app on the phone.
// Collects shifts from three sources in settingsStorage and sends them to the watch:
//   shifts     manual shifts from the Settings App   [{ id, d, s, e, n }]
//   script     Šichta text (see SICHTA.md)
//   icsUrl     optional iCal URL; fetched here (the Settings App has no network)
// Writes back for the Settings App:
//   icsCache   { ok, text, time, fetchedAt, url, filter, shifts }
//   status     { ok, text, time } last watch sync
import { BaseSideService } from '@zeppos/zml/base-side'
import { parse } from '../shared/sichta.js'
import { parseIcs } from '../shared/ics.js'
import { mergeShifts, inRange, countText } from '../shared/shifts.js'
import { isoDate, addDays } from '../shared/dates.js'

const ICS_MAX_AGE = 15 * 60 * 1000
const PAST_DAYS = 7 // before the 1st of the current month (week totals)
const FUTURE_DAYS = 120

function getJson(settings, key, fallback) {
  try {
    const v = JSON.parse(settings.getItem(key) || 'null')
    return v == null ? fallback : v
  } catch (e) {
    return fallback
  }
}

function timeLabel() {
  const d = new Date()
  const m = d.getMinutes()
  return d.getHours() + ':' + (m < 10 ? '0' : '') + m
}

function windowDates() {
  const today = isoDate(new Date())
  return { from: addDays(today.slice(0, 8) + '01', -PAST_DAYS), to: addDays(today, FUTURE_DAYS) }
}

function normalizeUrl(url) {
  const u = String(url || '').trim().replace(/^webcals?:\/\//i, 'https://')
  return /^https?:\/\/\S+$/i.test(u) ? u : ''
}

function errText(e) {
  return (e && e.message) || String(e)
}

AppSideService(
  BaseSideService({
    onInit() {
      this.icsJob = null
    },

    onRequest(req, reply) {
      if (req.method !== 'shifts.get') return
      this.collect().then(
        (data) => reply(null, { ok: true, ...data }),
        (err) => reply(null, { ok: false, error: errText(err) }),
      )
    },

    onSettingsChange({ key }) {
      if (key === 'icsUrl' || key === 'icsFilter' || key === 'icsReload') {
        this.refreshIcs(true).catch(() => {})
      }
    },

    setJson(key, value) {
      this.settings.setItem(key, JSON.stringify(value))
    },

    /** Fetches the calendar unless the cached copy is fresh. Never throws for a bad URL. */
    refreshIcs(force) {
      const url = normalizeUrl(this.settings.getItem('icsUrl'))
      const filter = String(this.settings.getItem('icsFilter') || '').trim()
      const cache = getJson(this.settings, 'icsCache', null)
      if (!url) {
        if (cache) this.settings.removeItem('icsCache')
        return Promise.resolve([])
      }
      const fresh = cache && cache.ok && cache.url === url && cache.filter === filter && Date.now() - cache.fetchedAt < ICS_MAX_AGE
      if (fresh && !force) return Promise.resolve(cache.shifts || [])
      if (this.icsJob) return this.icsJob

      this.icsJob = this.fetch({ url, method: 'GET', headers: { Accept: 'text/calendar, */*' }, timeout: 20000 })
        .then((res) => {
          const status = res && res.status
          if (status && (status < 200 || status >= 300)) throw new Error('Server vrátil chybu ' + status)
          const body = typeof res.body === 'string' ? res.body : ''
          if (body.indexOf('BEGIN:VCALENDAR') < 0) throw new Error('Na adrese není kalendář iCal (.ics)')
          const { from, to } = windowDates()
          const shifts = parseIcs(body, { from, to, filter })
          this.setJson('icsCache', {
            ok: true, url, filter, fetchedAt: Date.now(), time: timeLabel(), shifts,
            text: 'Načteno: ' + countText(shifts.length, 'událost', 'události', 'událostí'),
          })
          return shifts
        })
        .catch((e) => {
          const old = cache && cache.url === url ? cache.shifts || [] : []
          this.setJson('icsCache', {
            ok: false, url, filter, fetchedAt: 0, time: timeLabel(), shifts: old,
            text: 'Kalendář se nepodařilo načíst: ' + errText(e) + (old.length ? ' (používám uloženou kopii)' : ''),
          })
          return old
        })
        .finally(() => {
          this.icsJob = null
        })
      return this.icsJob
    },

    async collect() {
      const { from, to } = windowDates()
      const manual = getJson(this.settings, 'shifts', []).map((s) => ({ d: s.d, s: s.s, e: s.e, n: s.n || '' }))
      const script = parse(this.settings.getItem('script') || '')
      const ics = await this.refreshIcs(false)
      const all = inRange(mergeShifts(manual, script.shifts, ics), from, to)
      // Compact for Bluetooth: [date, start, end, note, allDay]
      const shifts = all.map((s) => (s.a ? [s.d, s.s, s.e, s.n || '', 1] : [s.d, s.s, s.e, s.n || '']))
      this.setJson('status', {
        ok: true,
        time: timeLabel(),
        text: 'Hodinky synchronizovány: ' + countText(shifts.length, 'směna', 'směny', 'směn'),
      })
      return { shifts, from, to, syncedAt: Date.now() }
    },
  }),
)
