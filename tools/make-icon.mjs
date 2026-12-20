// Generates assets/common.{r,s}/icon.png: a week of shift blocks on a dark
// circle (7 day columns, orange = shift, grey = volno). No dependencies.
import { writeFileSync, mkdirSync } from 'node:fs'
import { deflateSync } from 'node:zlib'

const SIZE = 248
const BG = [0x1c, 0x1c, 0x1e]
const TRACK = [0x3a, 0x3a, 0x3c]
const SHIFT = [0xff, 0x92, 0x2b]
const NOW = [0x69, 0xdb, 0x7c]
// [start, end] in hours per day, null = volno
const WEEK = [[6, 14], [6, 14], [14, 22], null, [14, 22], [0, 6], null]
const TODAY = 2

const px = Buffer.alloc(SIZE * SIZE * 4)
const c = SIZE / 2
const r = SIZE / 2 - 1
const colW = 18
const pitch = 26
const left = Math.round(c - (7 * pitch - (pitch - colW)) / 2)
const top = 56
const height = 136

function inRounded(x, y, x0, y0, w, h, rad) {
  if (x < x0 || y < y0 || x >= x0 + w || y >= y0 + h) return false
  const cx = Math.min(Math.max(x, x0 + rad), x0 + w - rad)
  const cy = Math.min(Math.max(y, y0 + rad), y0 + h - rad)
  return Math.hypot(x - cx, y - cy) <= rad
}

for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    const i = (y * SIZE + x) * 4
    const alpha = Math.max(0, Math.min(1, r - Math.hypot(x + 0.5 - c, y + 0.5 - c) + 0.5))
    let rgb = BG
    for (let d = 0; d < 7; d++) {
      const x0 = left + d * pitch
      if (inRounded(x, y, x0, top, colW, height, 9)) {
        rgb = TRACK
        const sh = WEEK[d]
        if (sh) {
          const y0 = top + Math.round((sh[0] / 24) * height)
          const h = Math.round(((sh[1] - sh[0]) / 24) * height)
          if (inRounded(x, y, x0, y0, colW, h, 9)) rgb = d === TODAY ? NOW : SHIFT
        }
      }
    }
    px[i] = rgb[0]
    px[i + 1] = rgb[1]
    px[i + 2] = rgb[2]
    px[i + 3] = Math.round(alpha * 255)
  }
}

const crcTable = Array.from({ length: 256 }, (_, k) => {
  let v = k
  for (let j = 0; j < 8; j++) v = v & 1 ? 0xedb88320 ^ (v >>> 1) : v >>> 1
  return v >>> 0
})
const crc32 = (buf) => {
  let v = 0xffffffff
  for (const b of buf) v = crcTable[(v ^ b) & 0xff] ^ (v >>> 8)
  return (v ^ 0xffffffff) >>> 0
}
const chunk = (type, data) => {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}

const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE)
for (let y = 0; y < SIZE; y++) px.copy(raw, y * (SIZE * 4 + 1) + 1, y * SIZE * 4, (y + 1) * SIZE * 4)
const ihdr = Buffer.alloc(13)
ihdr.writeUInt32BE(SIZE, 0)
ihdr.writeUInt32BE(SIZE, 4)
ihdr[8] = 8 // bit depth
ihdr[9] = 6 // RGBA
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
])

for (const dir of ['assets/common.r', 'assets/common.s']) {
  mkdirSync(dir, { recursive: true })
  writeFileSync(dir + '/icon.png', png)
}
console.log('wrote icon.png (' + png.length + ' bytes)')
