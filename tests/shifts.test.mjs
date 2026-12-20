import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mergeShifts, nextShift, totals, hoursText, untilText, leftText, dayWord, headline, upcomingDays } from '../shared/shifts.js'
import { toMs, weekStart, span } from '../shared/dates.js'

process.env.TZ = 'Europe/Prague'

const list = mergeShifts(
  [{ d: '2026-12-21', s: 360, e: 840, n: 'A' }, { d: '2026-12-01', s: 360, e: 840, n: '' }],
  [{ d: '2026-12-21', s: 360, e: 840, n: 'dup' }, { d: '2026-12-23', s: 1320, e: 1800, n: '' }],
  [{ d: '2026-12-24', s: 0, e: 1440, n: 'Dovolená', a: 1 }, { d: '2027-01-02', s: 600, e: 1080, n: '' }],
)

test('merge sorts and drops duplicates', () => {
  assert.deepEqual(list.map((s) => s.d), ['2026-12-01', '2026-12-21', '2026-12-23', '2026-12-24', '2027-01-02'])
  assert.equal(list[1].n, 'A')
})

test('next shift, ongoing and skipping all-day', () => {
  const at = (d, m) => toMs(d, m)
  assert.equal(nextShift(list, at('2026-12-20', 1200)).shift.d, '2026-12-21')
  const on = nextShift(list, at('2026-12-21', 600))
  assert.equal(on.ongoing, true)
  // night shift 23.12. 22:00 is still ongoing at 3:00 on the 24th
  assert.equal(nextShift(list, at('2026-12-24', 180)).shift.d, '2026-12-23')
  assert.equal(nextShift(list, at('2026-12-24', 400)).shift.d, '2027-01-02')
  assert.equal(nextShift(list, at('2027-02-01', 0)), null)
})

test('week (Mon–Sun) and month totals', () => {
  assert.equal(weekStart('2026-12-20'), '2026-12-14') // Sunday -> Monday before
  assert.equal(weekStart('2026-12-21'), '2026-12-21')
  const t = totals(list, '2026-12-22')
  assert.equal(t.week, 480 + 480) // 21. + 23. (all-day counts 0)
  assert.equal(t.month, 480 * 3)
  assert.equal(totals(list, '2027-01-05').month, 480)
})

test('labels', () => {
  assert.equal(hoursText(450), '7,5 h')
  assert.equal(hoursText(480), '8 h')
  assert.equal(untilText(30 * 1000), 'Za 1 min')
  assert.equal(untilText(135 * 60000), 'Za 2 h 15 min')
  assert.equal(untilText(27 * 3600000), 'Za 1 den 3 h')
  assert.equal(untilText(3 * 86400000 + 3600000), 'Za 3 dny')
  assert.equal(untilText(6 * 86400000), 'Za 6 dní')
  assert.equal(leftText(190 * 60000), 'Končí za 3 h 10 min')
  assert.equal(dayWord('2026-12-21', '2026-12-20'), 'Zítra')
  assert.equal(dayWord('2026-12-24', '2026-12-20'), 'Čtvrtek')
  assert.equal(dayWord('2027-01-04', '2026-12-20'), 'Po 4.1.')
  assert.equal(span({ s: 1320, e: 1800 }), '22:00-6:00')
})

test('headline: "Zítra" + "6:00-14:00", countdown', () => {
  const h = headline(list, toMs('2026-12-20', 20 * 60))
  assert.equal(h.day, 'Zítra')
  assert.equal(h.time, '6:00-14:00')
  assert.equal(h.rel, 'Za 10 h')
  assert.equal(h.note, 'A')
  assert.equal(headline(list, toMs('2026-12-21', 360) - 135 * 60000).rel, 'Za 2 h 15 min')
  const on = headline(list, toMs('2026-12-21', 600))
  assert.equal(on.day, 'Dnes')
  assert.equal(on.rel, 'Končí za 4 h')
  assert.equal(headline([], Date.now()).day, 'Žádná směna')
})

test('upcoming 7 days include empty days', () => {
  const days = upcomingDays(list, '2026-12-20', 7)
  assert.equal(days.length, 7)
  assert.equal(days[0].label, 'Ne 20.12.')
  assert.equal(days[0].shifts.length, 0)
  assert.equal(days[1].shifts.length, 1)
})
