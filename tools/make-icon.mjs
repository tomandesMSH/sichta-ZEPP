// Generates assets/common.{r,s}/icon.png: a week of shift blocks on a dark
// circle (7 day columns, orange = shift, grey = volno), plus the favicons
// in docs/. No dependencies.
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

function render(size) {
  const k = size / SIZE
  const px = Buffer.alloc(size * size * 4)
  const c = size / 2
  const r = size / 2 - 1 * k
  const colW = 18 * k
  const pitch = 26 * k
  const left = c - (7 * pitch - (pitch - colW)) / 2
  const top = 56 * k
  const height = 136 * k
  const rad = 9 * k
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4
      const alpha = Math.max(0, Math.min(1, r - Math.hypot(x + 0.5 - c, y + 0.5 - c) + 0.5))
      let rgb = BG
      for (let d = 0; d < 7; d++) {
        const x0 = left + d * pitch
        if (inRounded(x, y, x0, top, colW, height, rad)) {
          rgb = TRACK
          const sh = WEEK[d]
          if (sh) {
            const y0 = top + (sh[0] / 24) * height
            const h = ((sh[1] - sh[0]) / 24) * height
            if (inRounded(x, y, x0, y0, colW, h, rad)) rgb = d === TODAY ? NOW : SHIFT
          }
        }
      }
      px[i] = rgb[0]
      px[i + 1] = rgb[1]
      px[i + 2] = rgb[2]
      px[i + 3] = Math.round(alpha * 255)
    }
  }
  return encodePng(size, px)
}

function inRounded(x, y, x0, y0, w, h, rad) {
  if (x < x0 || y < y0 || x >= x0 + w || y >= y0 + h) return false
  const cx = Math.min(Math.max(x, x0 + rad), x0 + w - rad)
  const cy = Math.min(Math.max(y, y0 + rad), y0 + h - rad)
  return Math.hypot(x - cx, y - cy) <= rad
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

function encodePng(size, px) {
  const raw = Buffer.alloc((size * 4 + 1) * size)
  for (let y = 0; y < size; y++) px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4)
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// .ico with a single embedded PNG (supported by all current browsers)
function encodeIco(size, png) {
  const head = Buffer.alloc(22)
  head.writeUInt16LE(0, 0)
  head.writeUInt16LE(1, 2)
  head.writeUInt16LE(1, 4)
  head[6] = size >= 256 ? 0 : size
  head[7] = size >= 256 ? 0 : size
  head.writeUInt16LE(1, 10)
  head.writeUInt16LE(32, 12)
  head.writeUInt32LE(png.length, 14)
  head.writeUInt32LE(22, 18)
  return Buffer.concat([head, png])
}

const png = render(SIZE)
for (const dir of ['assets/common.r', 'assets/common.s']) {
  mkdirSync(dir, { recursive: true })
  writeFileSync(dir + '/icon.png', png)
}
mkdirSync('docs', { recursive: true })
writeFileSync('docs/favicon-32.png', render(32))
writeFileSync('docs/apple-touch-icon.png', render(180))
writeFileSync('docs/favicon.ico', encodeIco(48, render(48)))
console.log('wrote icon.png (' + png.length + ' bytes) and docs favicons')
