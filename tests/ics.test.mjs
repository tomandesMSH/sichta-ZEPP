import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseIcs, parseIcsDate } from '../shared/ics.js'

process.env.TZ = 'Europe/Prague'

const cal = (body) => 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\n' + body.trim().split('\n').join('\r\n') + '\r\nEND:VCALENDAR\r\n'
const range = { from: '2026-12-01', to: '2027-02-28' }

test('UTC, TZID and folded summary', () => {
  const s = parseIcs(cal(`
BEGIN:VEVENT
UID:1
DTSTART;TZID=Europe/Prague:20261221T060000
DTEND;TZID=Europe/Prague:20261221T140000
SUMMARY:Ranní\\, sklad
 A
END:VEVENT
BEGIN:VEVENT
UID:2
DTSTART:20261222T210000Z
DTEND:20261223T050000Z
SUMMARY:Noční
END:VEVENT`), range)
  assert.deepEqual(s, [
    { d: '2026-12-21', s: 360, e: 840, n: 'Ranní, skladA' },
    { d: '2026-12-22', s: 1320, e: 1800, n: 'Noční' },
  ])
})

test('all-day events span days and are flagged', () => {
  const s = parseIcs(cal(`
BEGIN:VEVENT
DTSTART;VALUE=DATE:20261224
DTEND;VALUE=DATE:20261226
SUMMARY:Dovolená
END:VEVENT`), range)
  assert.deepEqual(s.map((x) => [x.d, x.a]), [['2026-12-24', 1], ['2026-12-25', 1]])
})

test('weekly RRULE with BYDAY, COUNT, EXDATE, override and cancel', () => {
  const s = parseIcs(cal(`
BEGIN:VEVENT
UID:r
DTSTART:20261228T070000
DURATION:PT8H
RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=4
EXDATE:20261230T070000
SUMMARY:Opak
END:VEVENT
BEGIN:VEVENT
UID:r
RECURRENCE-ID:20270104T070000
DTSTART:20270104T090000
DTEND:20270104T120000
SUMMARY:Posunutá
END:VEVENT
BEGIN:VEVENT
STATUS:CANCELLED
DTSTART:20261229T070000
DTEND:20261229T080000
END:VEVENT`), range)
  assert.deepEqual(s.map((x) => x.d + ' ' + x.s + '-' + x.e + ' ' + x.n), [
    '2026-12-28 420-900 Opak',
    '2027-01-04 540-720 Posunutá',
    '2027-01-06 420-900 Opak',
  ])
})

test('daily RRULE with INTERVAL and UNTIL, filter, window', () => {
  const ics = cal(`
BEGIN:VEVENT
UID:d
DTSTART:20261201T060000
DTEND:20261201T140000
RRULE:FREQ=DAILY;INTERVAL=10;UNTIL=20270131T235959Z
SUMMARY:Směna
END:VEVENT
BEGIN:VEVENT
DTSTART:20261215T100000
DTEND:20261215T110000
SUMMARY:Zubař
END:VEVENT`)
  const s = parseIcs(ics, { from: '2026-12-10', to: '2027-01-15', filter: 'směna' })
  assert.deepEqual(s.map((x) => x.d), ['2026-12-11', '2026-12-21', '2026-12-31', '2027-01-10'])
})

test('date parsing', () => {
  assert.deepEqual(parseIcsDate('20261221', {}), { date: '2026-12-21' })
  assert.equal(parseIcsDate('nonsense', {}), null)
})
