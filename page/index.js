// Home: the next shift in big text, hours this week / month and the next 7 days.
// Shows the copy stored on the watch at once (works offline), then syncs with the phone.
import { BasePage } from '@zeppos/zml/base-page'
import { setStatusBarVisible, prop, align, text_style } from '@zos/ui'
import { LocalStorage } from '@zos/storage'
import { isoDate } from '../shared/dates.js'
import { headline, totals, hoursText, upcomingDays, span } from '../shared/shifts.js'
import { X, CW, W, TOP, BOTTOM_PAD, ROUND, C, px, text, rect, button, widgetBag, onPullDown } from '../utils/ui'

const storage = new LocalStorage()
const CACHE_KEY = 'data'
const TICK_MS = 30000

function loadCache() {
  try {
    const v = JSON.parse(storage.getItem(CACHE_KEY, '') || 'null')
    return v && Array.isArray(v.shifts) ? v : null
  } catch (e) {
    return null
  }
}

// [date, start, end, note, allDay] -> { d, s, e, n, a }
function expand(rows) {
  return rows.map((r) => (r[4] ? { d: r[0], s: r[1], e: r[2], n: r[3] || '', a: 1 } : { d: r[0], s: r[1], e: r[2], n: r[3] || '' }))
}

function clock(ms) {
  const d = new Date(ms)
  const m = d.getMinutes()
  return d.getHours() + ':' + (m < 10 ? '0' : '') + m
}

Page(
  BasePage({
    state: { data: null, busy: false, status: '', isError: false, alive: true },

    build() {
      setStatusBarVisible(false)
      this.bag = widgetBag()
      this.state.data = loadCache()
      this.render()
      this.offPull = onPullDown(() => this.refresh())
      // Countdown and "today" move on by themselves; redraw the header, and everything after midnight.
      this.timer = setInterval(() => this.tick(), TICK_MS)
      this.refresh()
    },

    shifts() {
      return this.state.data ? expand(this.state.data.shifts) : []
    },

    refresh() {
      if (this.state.busy) return
      this.state.busy = true
      this.setStatus('Synchronizuji…', false)
      this.request({ method: 'shifts.get' }, { timeout: 25000 })
        .then((res) => {
          if (!res || !res.ok) throw new Error((res && res.error) || 'Synchronizace selhala')
          const data = { shifts: res.shifts || [], syncedAt: res.syncedAt || Date.now() }
          storage.setItem(CACHE_KEY, JSON.stringify(data))
          this.state.data = data
          this.state.status = ''
        })
        .catch((e) => {
          const msg = (e && e.message) || ''
          const offline = !msg || /timeout|disconnect|connect/i.test(msg)
          this.state.status = offline
            ? this.state.data ? 'Telefon nedostupný, zobrazuji uložené směny.' : 'Telefon není dostupný. Otevřete aplikaci Zepp a zapněte Bluetooth.'
            : msg
          this.state.isError = true
        })
        .finally(() => {
          this.state.busy = false
          if (this.state.alive) this.render()
        })
    },

    setStatus(msg, isError) {
      this.state.status = msg
      this.state.isError = isError
      if (this.statusText) this.statusText.setProperty(prop.MORE, { text: msg, color: isError ? C.err : C.dim })
    },

    tick() {
      if (!this.state.alive) return
      if (isoDate(new Date()) !== this.renderedDay) return this.render()
      const hd = headline(this.shifts(), Date.now())
      if (this.relText) this.relText.setProperty(prop.TEXT, hd.rel)
      if (hd.time !== this.renderedTime) this.render()
    },

    render() {
      const bag = this.bag
      bag.clear()
      const now = Date.now()
      const today = isoDate(new Date(now))
      const list = this.shifts()
      const hd = headline(list, now)
      this.renderedDay = today
      this.renderedTime = hd.time
      let y = TOP

      // ---- next shift ----
      const center = { x: X, w: CW, align_h: align.CENTER_H }
      bag.add(text({ ...center, y, h: px(44), text: hd.day, text_size: px(34), color: hd.ongoing ? C.work : C.accent }))
      y += px(46)
      if (hd.time) {
        bag.add(text({ ...center, y, h: px(76), text: hd.time, text_size: px(66) }))
        y += px(78)
      }
      this.relText = bag.add(text({ ...center, y, h: px(40), text: hd.rel, text_size: px(30), color: C.dim }))
      y += px(42)
      if (hd.note) {
        bag.add(text({ ...center, y, h: px(34), text: hd.note, text_size: px(24), color: C.dim }))
        y += px(36)
      }
      y += px(18)

      // ---- hours ----
      const t = totals(list, today)
      const gap = px(12)
      const boxW = Math.floor((CW - gap) / 2)
      const boxH = px(96)
      ;[['Tento týden', t.week], ['Tento měsíc', t.month]].forEach(([label, mins], i) => {
        const bx = X + i * (boxW + gap)
        bag.add(rect({ x: bx, y, w: boxW, h: boxH, radius: px(20), color: C.card }))
        bag.add(text({ x: bx, y: y + px(8), w: boxW, h: px(48), text: hoursText(mins), text_size: px(38), align_h: align.CENTER_H }))
        bag.add(text({ x: bx, y: y + px(56), w: boxW, h: px(30), text: label, text_size: px(20), color: C.dim, align_h: align.CENTER_H }))
      })
      y += boxH + px(24)

      // ---- next 7 days ----
      bag.add(text({ x: X, y, w: CW, h: px(32), text: 'Příštích 7 dní', text_size: px(22), color: C.dim, align_h: ROUND ? align.CENTER_H : align.LEFT }))
      y += px(36)
      const labelW = Math.round(CW * 0.42)
      for (const day of upcomingDays(list, today, 7)) {
        const isToday = day.d === today
        const items = day.shifts.length ? day.shifts : [null]
        items.forEach((sh, k) => {
          const rowH = sh && sh.n ? px(82) : px(56)
          if (k === 0) {
            bag.add(text({ x: X, y, w: labelW, h: px(56), text: isToday ? 'Dnes' : day.label, text_size: px(28), color: isToday ? C.accent : day.weekend ? C.dim : C.text }))
          }
          bag.add(text({ x: X + labelW, y, w: CW - labelW, h: px(56), text: sh ? span(sh) : 'Volno', text_size: px(30), color: sh ? C.text : C.dim, align_h: align.RIGHT }))
          if (sh && sh.n) bag.add(text({ x: X, y: y + px(48), w: CW, h: px(30), text: sh.n, text_size: px(22), color: C.dim, align_h: align.RIGHT }))
          y += rowH
        })
        bag.add(rect({ x: X, y, w: CW, h: Math.max(1, px(2)), color: C.line }))
        y += px(4)
      }
      y += px(16)

      if (!list.length && !this.state.busy) {
        bag.add(text({
          x: X, y, w: CW, h: px(110),
          text: 'Směny přidáte v aplikaci Zepp: Profil › hodinky › Nastavení aplikací › Šichta.',
          text_size: px(22), color: C.dim, align_h: align.CENTER_H, text_style: text_style.WRAP,
        }))
        y += px(116)
      }

      // ---- status + refresh ----
      const synced = this.state.data && this.state.data.syncedAt ? 'Aktualizováno ' + clock(this.state.data.syncedAt) : ''
      const msg = this.state.status || synced
      this.statusText = bag.add(text({
        x: X, y, w: CW, h: px(64), text: msg, text_size: px(22),
        color: this.state.isError && this.state.status ? C.err : C.dim, align_h: align.CENTER_H, text_style: text_style.WRAP,
      }))
      y += px(72)
      bag.add(button(y, 'Obnovit', () => this.refresh()))
      y += px(72) + BOTTOM_PAD
      // Invisible spacer so the last row can scroll clear of a round bezel.
      bag.add(rect({ x: 0, y, w: W, h: 1, color: C.bg }))
    },

    onDestroy() {
      this.state.alive = false
      if (this.timer) clearInterval(this.timer)
      if (this.offPull) this.offPull()
    },
  }),
)
