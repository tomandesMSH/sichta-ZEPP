#!/usr/bin/env node
// Checks a .sichta file: prints the shifts and errors (exit code 1 on errors).
//   node tools/sichta.mjs rozpis.sichta [--json | --ics] [--today YYYY-MM-DD]
import { readFileSync } from 'node:fs'
import { parse } from '../shared/sichta.js'
import { toIcs } from '../shared/ics.js'
import { span, fromIso } from '../shared/dates.js'
import { WEEKDAYS, hoursText, minutesOf, countText } from '../shared/shifts.js'

const args = process.argv.slice(2)
const file = args.find((a) => !a.startsWith('--') && !/^\d{4}-\d{2}-\d{2}$/.test(a))
const ti = args.indexOf('--today')
const today = ti >= 0 ? args[ti + 1] : undefined
if (!file) {
  console.error('Použití: node tools/sichta.mjs <soubor.sichta> [--json | --ics] [--today YYYY-MM-DD]')
  process.exit(2)
}
const text = file === '-' ? readFileSync(0, 'utf8') : readFileSync(file, 'utf8')
const { shifts, errors } = parse(text, { today })

if (args.includes('--json')) console.log(JSON.stringify({ shifts, errors }, null, 2))
else if (args.includes('--ics')) process.stdout.write(toIcs(shifts))
else {
  let month = ''
  let sum = 0
  const flush = () => month && console.log('  ' + ''.padEnd(10) + 'celkem ' + hoursText(sum) + '\n')
  for (const s of shifts) {
    if (s.d.slice(0, 7) !== month) {
      flush()
      month = s.d.slice(0, 7)
      sum = 0
      console.log(month)
    }
    sum += minutesOf(s)
    const dow = WEEKDAYS[fromIso(s.d).getDay()]
    console.log('  ' + dow + ' ' + s.d.slice(8) + '.  ' + span(s).padEnd(12) + hoursText(minutesOf(s)).padStart(7) + (s.n ? '  ' + s.n : ''))
  }
  flush()
  console.log(countText(shifts.length, 'směna', 'směny', 'směn') + ', ' + countText(errors.length, 'chyba', 'chyby', 'chyb'))
}
for (const e of errors) console.error('Řádek ' + e.line + ': ' + e.msg + '\n    ' + e.text)
process.exit(errors.length ? 1 : 0)
