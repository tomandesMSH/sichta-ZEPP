// Pure date helpers shared by the watch, the phone and the companion web page.
// Dates travel as local 'YYYY-MM-DD' strings and times as minutes after
// midnight, so nothing depends on the time zone of the device doing the math.

export const DAY_MS = 86400000

const pad = (n) => (n < 10 ? '0' + n : '' + n)

/** Date -> 'YYYY-MM-DD' (local). */
export function isoDate(d) {
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
}

/** 'YYYY-MM-DD' -> local midnight Date. */
export function fromIso(s) {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** Adds whole days to 'YYYY-MM-DD' (DST-safe: works on calendar fields). */
export function addDays(iso, n) {
  const d = fromIso(iso)
  d.setDate(d.getDate() + n)
  return isoDate(d)
}

export function isValidDate(y, m, d) {
  if (!(y >= 1970 && y <= 2100 && m >= 1 && m <= 12 && d >= 1)) return false
  return d <= new Date(y, m, 0).getDate()
}

export function daysInMonth(y, m) {
  return new Date(y, m, 0).getDate()
}

/** Monday of the week containing iso (Czech weeks start on Monday). */
export function weekStart(iso) {
  const d = fromIso(iso)
  return addDays(iso, -((d.getDay() + 6) % 7))
}

/** Epoch ms of a local date + minutes after midnight (minutes may exceed 1440). */
export function toMs(iso, minutes) {
  const d = fromIso(iso)
  d.setMinutes(minutes)
  return d.getTime()
}

/** 360 -> '6:00', 1530 -> '1:30' (wraps past midnight). */
export function hm(minutes) {
  const m = ((minutes % 1440) + 1440) % 1440
  return Math.floor(m / 60) + ':' + pad(m % 60)
}

/** Shift time span as shown everywhere: '6:00-14:00'. */
export function span(shift) {
  if (shift.a) return 'celý den'
  return hm(shift.s) + '-' + hm(shift.e)
}
