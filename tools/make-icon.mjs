// Generates assets/common.{r,s}/icon.png: an orange hard hat (construction
// worker) above a green "shift" bar on a dark circle, plus the favicons in
// docs/. Shapes are drawn on a 248 px grid with 4x4 supersampling. No dependencies.
import { writeFileSync, mkdirSync } from 'node:fs'
import { deflateSync } from 'node:zlib'

const SIZE = 248
const SS = 4
const BG = [0x1c, 0x1c, 0x1e]
const HAT = [0xff, 0x92, 0x2b]
const DARK = [0xe8, 0x59, 0x0c]
const LIGHT = [0xff, 0xc0, 0x78]
const NOW = [0x69, 0xdb, 0x7c]

// colour at a point of the 248 grid, null = outside the circle
function shade(x, y) {
  const c = SIZE / 2
  if (Math.hypot(x - c, y - c) > c - 1) return null
  const dome = y <= 142 && ((x - 124) / 74) ** 2 + ((y - 142) / 80) ** 2 <= 1
  if (inRounded(x, y, 28, 136, 192, 26, 13)) return DARK // brim
  if (dome) {
    if (x >= 112 && x <= 136 && y >= 66) return DARK // ridge
    if (((x - 86) / 12) ** 2 + ((y - 100) / 22) ** 2 <= 1) return LIGHT // shine
    return HAT
  }
  if (inRounded(x, y, 82, 178, 84, 14, 7)) return NOW
  return BG
}

function render(size) {
  const k = SIZE / size
  const px = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, n = 0
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const rgb = shade((x + (sx + 0.5) / SS) * k, (y + (sy + 0.5) / SS) * k)
          if (!rgb) continue
          r += rgb[0]; g += rgb[1]; b += rgb[2]; n++
        }
      }
      const i = (y * size + x) * 4
      if (n) {
        px[i] = Math.round(r / n)
        px[i + 1] = Math.round(g / n)
        px[i + 2] = Math.round(b / n)
      }
      px[i + 3] = Math.round((n / (SS * SS)) * 255)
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
