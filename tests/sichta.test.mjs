import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parse, format, parseDate, parseTime, parseTimeRange, restoreLines } from '../shared/sichta.js'

const today = '2026-12-20'
const p = (text) => parse(text, { today })

test('times', () => {
  assert.equal(parseTime('6'), 360)
  assert.equal(parseTime('6:30'), 390)
  assert.equal(parseTime('06.30'), 390)
  assert.equal(parseTime('24'), 1440)
  assert.equal(parseTime('25'), null)
  assert.equal(parseTime('6:75'), null)
  assert.deepEqual(parseTimeRange('22-6'), { s: 1320, e: 1800 })
  assert.equal(parseTimeRange('6-6'), null)
})

test('dates and year guessing', () => {
  assert.equal(parseDate('21.12.', { today }), '2026-12-21')
  assert.equal(parseDate('3.1.', { today }), '2027-01-03') // nearest: next January
  assert.equal(parseDate('1.12.2025', { today }), '2025-12-01')
  assert.equal(parseDate('2026-02-29', { today }), null)
  assert.equal(parseDate('21. 12. 2026', { today }), '2026-12-21')
  assert.equal(parseDate('21.12.', { today, year: 2030 }), '2030-12-21')
})

test('single day with time and note', () => {
  const r = p('22.12. 6:30-15:00 "sklad"')
  assert.deepEqual(r.errors, [])
  assert.deepEqual(r.shifts, [{ d: '2026-12-22', s: 390, e: 900, n: 'sklad' }])
})

test('codes, overnight, ranges and lists', () => {
  const r = p('R = 6-14 Ranní\nN = 22-6\n21.12. R\n23.12.-25.12. N\n29.12., 30.12. 6-10 + 18-22 dvojitá')
  assert.deepEqual(r.errors, [])
  assert.deepEqual(r.shifts.map((s) => s.d), ['2026-12-21', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-29', '2026-12-29', '2026-12-30', '2026-12-30'])
  assert.deepEqual(r.shifts[0], { d: '2026-12-21', s: 360, e: 840, n: 'Ranní' })
  assert.deepEqual(r.shifts[1], { d: '2026-12-23', s: 1320, e: 1800, n: '' })
  assert.deepEqual(r.shifts[4], { d: '2026-12-29', s: 360, e: 600, n: 'dvojitá' })
})

test('range across new year without years', () => {
  const r = p('30.12.-2.1. 8-16')
  assert.deepEqual(r.shifts.map((s) => s.d), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
})

test('month row and row from a date', () => {
  const r = p('R = 6-14\nO = 14-22\nV = volno\nleden 2027: R O - V . R\n30.1.2027: R R R')
  assert.deepEqual(r.errors, [])
  assert.deepEqual(r.shifts.map((s) => s.d + ' ' + s.s), [
    '2027-01-01 360', '2027-01-02 840', '2027-01-06 360',
    '2027-01-30 360', '2027-01-31 360', '2027-02-01 360',
  ])
  assert.equal(p('12/2026: R').errors.length, 1) // R not defined
  assert.equal(p('R = 6-14\n12/2026: R').shifts[0].d, '2026-12-01')
  assert.equal(p('R = 6-14\n2027-02: R').shifts[0].d, '2027-02-01')
  assert.equal(p('R = 6-14\nprosince: R').shifts[0].d, '2026-12-01')
})

test('later lines replace a day, volno clears it', () => {
  const r = p('prosinec 2026: 6-14 6-14 6-14\n2.12. volno\n3.12. 14-22')
  assert.deepEqual(r.shifts.map((s) => s.d + ' ' + s.s), ['2026-12-01 360', '2026-12-03 840'])
})

test('semicolons, comments, rok, weekday prefixes, en dash', () => {
  const r = p('rok 2027 # výchozí rok\nR = 6–14; Po 4.1. R; Út 5. 1. 7:00–15:30')
  assert.deepEqual(r.errors, [])
  assert.deepEqual(r.shifts, [
    { d: '2027-01-04', s: 360, e: 840, n: '' },
    { d: '2027-01-05', s: 420, e: 930, n: '' },
  ])
})

test('errors are reported per line and do not stop parsing', () => {
  const r = p('blbost\n22.12. Z\n32.12. 6-14\n22.12.\n23.12. 6-14\nprosinec 2026: ' + '- '.repeat(32))
  assert.deepEqual(r.errors.map((e) => e.line), [1, 2, 3, 4, 6])
  assert.equal(r.shifts.length, 1)
})

test('format round-trips', () => {
  const r = p('R = 22-6 noc\n21.12. R\n22.12. 6-10 + 18:30-22')
  const again = parse(format(r.shifts), { today })
  assert.deepEqual(again.errors, [])
  assert.deepEqual(again.shifts, r.shifts)
})

test('text pasted without line breaks is split back into lines', () => {
  const flat = '# Rozpis PROSINEC (19:00–22:30) rok 2026 T = 19-22:30 Večer prosinec: T T T - T T - - - - - T T T - - - - T T'
  assert.equal(restoreLines(flat), '# Rozpis PROSINEC (19:00–22:30)\nrok 2026\nT = 19-22:30 Večer\nprosinec: T T T - T T - - - - - T T T - - - - T T')
  const r = p(flat)
  assert.deepEqual(r.errors, [])
  assert.equal(r.shifts.length, 10)
  assert.deepEqual(r.shifts[0], { d: '2026-12-01', s: 1140, e: 1350, n: 'Večer' })
  assert.equal(
    restoreLines('R = 6-14 Ranní N=22-6 Po 21.12. R 23.12. - 27.12. N 29.12., 30.12. 6-10 + 18-22 24.12. volno 12/2026: R - N'),
    'R = 6-14 Ranní\nN=22-6\nPo 21.12. R\n23.12. - 27.12. N\n29.12., 30.12. 6-10 + 18-22\n24.12. volno\n12/2026: R - N',
  )
  assert.equal(restoreLines('a\n# b rok 2026'), 'a\n# b rok 2026') // real line breaks are kept as they are
})
