// Layout and widget helpers for the watch (round + square screens).
// Pattern from SalinaCheck: design for a 480 px wide screen and scale.
import { createWidget, deleteWidget, widget, align, text_style } from '@zos/ui'
import { getDeviceInfo, SCREEN_SHAPE_ROUND } from '@zos/device'
import { onGesture, offGesture, GESTURE_DOWN } from '@zos/interaction'
import { getScrollTop } from '@zos/page'

const info = getDeviceInfo()
export const W = info.width
export const H = info.height
export const ROUND = info.screenShape === SCREEN_SHAPE_ROUND

const S = W / 480
export const px = (n) => Math.round(n * S)

// Round screens lose their corners: narrower column, start lower, more space at the end.
export const X = Math.round(ROUND ? W * 0.12 : W * 0.06)
export const CW = W - 2 * X
export const TOP = ROUND ? Math.round(H * 0.13) : px(24)
export const BOTTOM_PAD = ROUND ? Math.round(H * 0.2) : px(30)

export const C = {
  bg: 0x000000,
  card: 0x1c1c1e,
  line: 0x2c2c2e,
  press: 0x2c2c2e,
  text: 0xffffff,
  dim: 0x8e8e93,
  accent: 0xff922b, // orange: the next shift
  work: 0x69db7c, // green: shift in progress
  err: 0xff6b5a,
}

export function text(opts) {
  return createWidget(widget.TEXT, {
    color: C.text,
    text_size: px(30),
    align_h: align.LEFT,
    align_v: align.CENTER_V,
    text_style: text_style.ELLIPSIS,
    ...opts,
  })
}

export function rect(opts) {
  return createWidget(widget.FILL_RECT, { color: C.bg, radius: 0, ...opts })
}

export function button(y, label, onTap) {
  const w = px(220)
  const h = px(72)
  const x = Math.round((W - w) / 2)
  return createWidget(widget.BUTTON, {
    x, y, w, h,
    radius: Math.round(h / 2),
    text: label,
    text_size: px(30),
    color: C.text,
    normal_color: C.card,
    press_color: C.press,
    click_func: onTap,
  })
}

// Widgets that are rebuilt on every render.
export function widgetBag() {
  let list = []
  return {
    add(w) {
      if (w) list.push(w)
      return w
    },
    clear() {
      list.forEach((w) => deleteWidget(w))
      list = []
    },
  }
}

// Pull to refresh: a downward swipe while the page is scrolled to the top.
export function onPullDown(cb) {
  onGesture({
    callback: (e) => {
      if (e === GESTURE_DOWN && (getScrollTop() || 0) <= 0) {
        cb()
        return true
      }
      return false
    },
  })
  return () => offGesture()
}
