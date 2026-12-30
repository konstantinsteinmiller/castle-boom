import { Shape, WOOD, grey, type RGB } from './shape'

/**
 * ─── The rooms behind the bricks ─────────────────────────────────────────────
 *
 * What shows when a wall is gone: a cage of heavy timber (posts on sole plates,
 * doubled rails, braces, joists under the boards) and somebody's home in it: a
 * bed still made, a laid table, a fire under the kettle. Every room is one
 * geometry with its timber, so a house full of furniture costs a draw a kind.
 * All of it stands inside the posts and over the boards of the storey below.
 */
const BEAM: RGB = [0.5, 0.31, 0.19]
const DARK: RGB = [0.3, 0.18, 0.11]
const PALE: RGB = [0.72, 0.52, 0.33]
const IRON: RGB = [0.2, 0.2, 0.26]
const LINEN: RGB = [1.02, 0.98, 0.9]
const RED: RGB = [0.78, 0.16, 0.2]
const BLUE: RGB = [0.2, 0.36, 0.72]
const GREEN: RGB = [0.22, 0.5, 0.3]
const GOLD: RGB = [1.05, 0.72, 0.2]
const FLAME: RGB = [1.6, 1.0, 0.3]
const mul = (c: RGB, v: number): RGB => [c[0] * v, c[1] * v, c[2] * v]

/** Posts stand here (from the middle), this thick. */
const R = 1.3
const T = 0.34

/** `turn`: which way the long braces lean; `open`: no brace across the front, for what stands behind it. */
const cage = (s: Shape, turn: 1 | -1): void => {
  const lo = 0.24, hi = 3.6, mid = (lo + hi) / 2, tall = hi - lo
  for (const x of [-R, R]) for (const z of [-R, R]) {
    s.box(x, mid, z, T, tall + T, T, WOOD, 'd')
    // The sole plate, and an iron strap under the head
    s.box(x, 0.02, z, T + 0.2, 0.12, T + 0.2, DARK, 'd')
    s.box(x, hi - 0.42, z, T + 0.05, 0.13, T + 0.05, IRON)
  }
  for (const y of [lo, hi]) {
    for (const z of [-R, R]) s.box(0, y, z, 2 * R - T, T * 0.86, T * 0.86, WOOD, 'lr')
    for (const x of [-R, R]) s.box(x, y, 0, T * 0.86, T * 0.86, 2 * R - T, WOOD, 'fb')
  }
  // Knees in every upper corner, front and back: the front stays open to look in
  for (const z of [-R, R]) for (const x of [-1, 1]) s.box(x * 0.85, hi - 0.42, z, 0.84, 0.17, 0.2, BEAM, '', x * -Math.PI / 4)
  // Across the back: a long brace and the rail it is pegged to
  const w = 2 * R - T, a = Math.atan2(tall - T, w), l = Math.hypot(tall - T, w) - 0.2
  s.box(0, mid, -R - 0.03, l, 0.23, 0.17, BEAM, '', a * turn)
  s.box(0, mid, -R + 0.09, w, 0.2, 0.15, WOOD, 'lr')
  // The two sides: a cross of braces each
  for (const x of [-R, R]) for (const t of [1, -1]) {
    const o = x + t * 0.055, c = w / 2 - 0.1, h = tall / 2 - 0.32, b = 0.11
    const p = (z: number, y: number, q: number): RGB => [o + q, mid + y, z]
    const n = Math.hypot(c, h), ny = b * c / n, nz = b * h / n
    const e: [number, number][] = [[-c * t + nz * t, -h - ny], [c * t + nz * t, h - ny], [c * t - nz * t, h + ny], [-c * t - nz * t, -h + ny]]
    for (const q of [0.05, -0.05]) {
      const f = e.map(([z, y]) => p(z, y, q)) as [RGB, RGB, RGB, RGB]
      if ((q > 0) === (t < 0)) s.quad(f[0], f[1], f[2], f[3], mul(BEAM, 0.86), BEAM); else s.quad(f[1], f[0], f[3], f[2], mul(BEAM, 0.86), BEAM)
    }
  }
  // Joists, and the boards of the floor above
  for (const x of [-0.65, 0, 0.65]) s.box(x, 3.72, 0, 0.2, 0.2, 2.95, DARK)
  for (let n = 0; n < 5; n++) s.box(-1.24 + n * 0.62, 3.89, 0, 0.56, 0.1, 3.0, mul(WOOD, 0.92 + 0.14 * (n % 3)))
}

const candle = (s: Shape, x: number, y: number, z: number): void => {
  s.box(x, y + 0.11, z, 0.09, 0.22, 0.09, LINEN)
  s.box(x, y + 0.28, z, 0.07, 0.12, 0.07, FLAME)
}
/** A tub of staves with two hoops, eight-sided. */
const barrel = (s: Shape, x: number, y: number, z: number, r: number, h: number, wood: RGB = BEAM): void => {
  const p = (k: number, q: number, v: number): RGB => [x + Math.sin(k / 8 * Math.PI * 2) * q, y + v, z + Math.cos(k / 8 * Math.PI * 2) * q]
  for (let k = 0; k < 8; k++) {
    const c = mul(wood, 0.88 + 0.2 * (k % 2))
    s.quad(p(k, r * 0.84, 0), p(k + 1, r * 0.84, 0), p(k + 1, r, h / 2), p(k, r, h / 2), mul(c, 0.8), c)
    s.quad(p(k, r, h / 2), p(k + 1, r, h / 2), p(k + 1, r * 0.84, h), p(k, r * 0.84, h), c)
    s.quad([x, y + h - 0.05, z], p(k, r * 0.83, h - 0.05), p(k + 1, r * 0.83, h - 0.05), p(k + 1, r * 0.83, h - 0.05), mul(PALE, 0.9))
    for (const v of [0.22, 0.78]) s.quad(p(k, r * 0.95 + 0.03, h * v - 0.05), p(k + 1, r * 0.95 + 0.03, h * v - 0.05), p(k + 1, r * 0.95 + 0.03, h * v + 0.05), p(k, r * 0.95 + 0.03, h * v + 0.05), IRON)
  }
}
const stool = (s: Shape, x: number, z: number): void => {
  s.box(x, 0.5, z, 0.46, 0.09, 0.46, PALE)
  for (const a of [-0.16, 0.16]) for (const b of [-0.16, 0.16]) s.box(x + a, 0.23, z + b, 0.08, 0.46, 0.08, BEAM, 'ud')
}
const chest = (s: Shape, x: number, z: number, w = 0.8): void => {
  s.box(x, 0.24, z, w, 0.44, 0.5, BEAM, 'd')
  s.box(x, 0.54, z, w + 0.05, 0.17, 0.55, PALE)
  for (const e of [-0.32, 0.32]) s.box(x + e * w, 0.35, z, 0.08, 0.6, 0.6, IRON, 'd')
  s.box(x, 0.45, z + 0.28, 0.14, 0.18, 0.06, GOLD)
}
const rug = (s: Shape, w: number, d: number, c: RGB): void => {
  s.box(0, 0.045, 0.1, w, 0.05, d, c, 'd')
  s.box(0, 0.06, 0.1, w * 0.72, 0.05, d * 0.62, GOLD, 'd')
  s.box(0, 0.075, 0.1, w * 0.6, 0.05, d * 0.48, mul(c, 0.8), 'd')
}

const HOMES: readonly ((s: Shape) => void)[] = [
  (s) => { // A bed, still made
    s.box(-0.28, 0.3, -0.1, 1.24, 0.2, 2.06, BEAM)
    s.box(-0.28, 0.5, -0.1, 1.14, 0.22, 1.96, LINEN, 'd')
    s.box(-0.28, 0.6, 0.24, 1.2, 0.14, 1.32, RED)
    s.box(-0.28, 0.605, -0.46, 1.21, 0.15, 0.16, LINEN)
    s.box(-0.28, 0.69, -0.84, 0.82, 0.2, 0.36, [1.1, 1.06, 1])
    s.box(-0.28, 0.82, -1.1, 1.3, 1.5, 0.12, PALE)
    s.box(-0.28, 0.36, 0.99, 1.3, 0.54, 0.12, PALE)
    for (const x of [-0.9, 0.34]) { s.box(x, 0.85, -1.08, 0.16, 1.7, 0.18, BEAM, 'd'); s.box(x, 0.52, 0.97, 0.16, 1.0, 0.18, BEAM, 'd') }
    s.box(0.78, 0.38, -0.8, 0.5, 0.7, 0.5, BEAM, 'd')
    candle(s, 0.78, 0.73, -0.8)
    chest(s, 0.72, 0.55, 0.56)
  },
  (s) => { // Supper on the table
    rug(s, 2.1, 1.7, BLUE)
    s.box(0, 0.84, 0, 1.5, 0.11, 0.98, PALE)
    for (const x of [-0.58, 0.58]) for (const z of [-0.34, 0.34]) s.box(x, 0.44, z, 0.13, 0.7, 0.13, BEAM, 'ud')
    s.box(0, 0.9, 0, 0.5, 0.04, 1.02, RED)
    s.box(-0.42, 0.96, 0.1, 0.34, 0.12, 0.34, [0.84, 0.56, 0.26])
    s.box(0.42, 0.93, 0.2, 0.34, 0.06, 0.34, [0.8, 0.84, 0.92])
    s.box(0.42, 1.0, 0.2, 0.18, 0.12, 0.2, RED)
    s.box(0.56, 1.0, -0.22, 0.15, 0.22, 0.15, GOLD)
    candle(s, 0, 0.93, -0.12)
    stool(s, -0.88, 0.5); stool(s, 0.9, 0.52); stool(s, 0, -0.84)
  },
  (s) => { // Books
    s.box(-0.15, 1.35, -0.92, 1.66, 2.6, 0.1, DARK)
    for (const x of [-0.93, 0.63]) s.box(x, 1.36, -0.68, 0.11, 2.66, 0.44, BEAM, 'd')
    const books: RGB[] = [RED, BLUE, GOLD, GREEN, LINEN, [0.5, 0.26, 0.6]]
    for (let r = 0; r < 4; r++) {
      const y = 0.16 + r * 0.66
      s.box(-0.15, y, -0.68, 1.46, 0.09, 0.42, PALE, 'lr')
      let x = -0.82
      for (let n = 0; n < 7; n++) {
        const w = 0.12 + ((n * 5 + r * 3) % 4) * 0.025, h = 0.36 + ((n * 7 + r) % 3) * 0.05
        if ((n + r * 2) % 6 !== 4) s.box(x + w / 2, y + 0.05 + h / 2, -0.66, w - 0.015, h, 0.3, books[(n * 2 + r) % 6]!, 'db')
        x += w + 0.03
      }
    }
    s.box(-0.15, 2.72, -0.68, 1.8, 0.12, 0.52, PALE)
    s.box(0.55, 0.52, 0.42, 0.14, 1.0, 0.14, BEAM, 'd')
    s.box(0.55, 1.06, 0.42, 0.72, 0.1, 0.52, PALE)
    s.box(0.42, 1.15, 0.42, 0.24, 0.07, 0.36, LINEN); s.box(0.68, 1.15, 0.42, 0.24, 0.07, 0.36, LINEN)
    stool(s, -0.4, 0.5)
  },
  (s) => { // The kitchen's fire
    const stone = grey(0.62)
    for (const x of [-0.82, 0.5]) s.box(x, 0.8, -0.72, 0.32, 1.56, 0.66, stone, 'd')
    s.box(-0.16, 1.02, -0.98, 1.02, 1.94, 0.14, grey(0.22), 'd')
    s.box(-0.16, 1.68, -0.68, 1.86, 0.24, 0.8, grey(0.74))
    s.box(-0.16, 2.55, -0.82, 1.2, 1.5, 0.46, stone, 'd')
    s.box(-0.16, 0.12, -0.6, 1.0, 0.14, 0.4, DARK, '', 0.1)
    s.box(-0.3, 0.36, -0.62, 0.3, 0.4, 0.2, [1.5, 0.62, 0.14], '', 0.6); s.box(0, 0.34, -0.6, 0.26, 0.36, 0.22, FLAME, '', 0.75)
    barrel(s, -0.16, 0.7, -0.6, 0.27, 0.36, IRON)
    s.box(-0.16, 1.32, -0.6, 0.05, 0.5, 0.05, IRON)
    s.box(-0.62, 1.9, -0.6, 0.2, 0.2, 0.2, [0.8, 0.45, 0.25]); s.box(0.2, 1.93, -0.6, 0.18, 0.26, 0.18, BLUE)
    s.box(0.72, 0.42, 0.46, 0.62, 0.8, 0.9, BEAM, 'd'); s.box(0.72, 0.86, 0.46, 0.72, 0.1, 1.0, PALE)
    s.box(0.66, 0.97, 0.3, 0.22, 0.14, 0.26, GREEN); s.box(0.8, 0.98, 0.66, 0.2, 0.16, 0.2, RED)
    stool(s, -0.6, 0.55)
  },
  (s) => { // The armoury
    s.box(0, 0.5, -0.86, 2.0, 0.13, 0.36, BEAM); s.box(0, 1.6, -0.94, 2.0, 0.13, 0.16, BEAM)
    for (const x of [-0.94, 0.94]) s.box(x, 0.95, -0.9, 0.14, 1.88, 0.2, BEAM, 'd')
    for (let n = 0; n < 4; n++) {
      const x = -0.72 + n * 0.34
      s.box(x, 1.45, -0.76, 0.07, 2.3, 0.07, PALE); s.box(x, 2.72, -0.76, 0.18, 0.34, 0.06, [0.86, 0.9, 1], '', Math.PI / 4)
    }
    // A shield, a sword across it
    s.box(0.72, 1.15, -0.7, 0.62, 0.78, 0.09, RED); s.box(0.72, 1.15, -0.64, 0.14, 0.8, 0.06, GOLD); s.box(0.72, 1.2, -0.645, 0.64, 0.14, 0.06, GOLD)
    // Somebody's harness on its stand
    s.box(-0.5, 0.5, 0.42, 0.1, 0.96, 0.1, BEAM, 'd'); s.box(-0.5, 0.06, 0.42, 0.6, 0.1, 0.5, DARK, 'd')
    s.box(-0.5, 1.1, 0.42, 0.66, 0.62, 0.4, [0.66, 0.7, 0.8]); s.box(-0.5, 1.1, 0.635, 0.16, 0.5, 0.05, GOLD)
    s.box(-0.5, 1.6, 0.42, 0.36, 0.34, 0.36, [0.74, 0.78, 0.88]); s.box(-0.5, 1.6, 0.61, 0.26, 0.07, 0.04, grey(0.08)); s.box(-0.5, 1.86, 0.4, 0.08, 0.22, 0.4, RED)
    chest(s, 0.55, 0.5, 0.8)
  },
  (s) => { // Stores
    barrel(s, -0.62, -0.02, -0.55, 0.42, 1.05); barrel(s, 0.28, -0.02, -0.66, 0.38, 0.98, PALE); barrel(s, -0.2, 1.02, -0.62, 0.36, 0.86)
    for (const [x, y, z, w] of [[0.62, 0.33, 0.42, 0.7], [0.66, 0.92, 0.38, 0.5]] as const) {
      s.box(x, y, z, w, w * 0.96, w, PALE, y < 0.5 ? 'd' : '')
      for (const e of [-1, 1]) { s.box(x, y + e * w * 0.38, z + w / 2, w + 0.04, 0.1, 0.06, BEAM); s.box(x + e * w * 0.42, y, z + w / 2 + 0.012, 0.1, w * 0.94, 0.06, BEAM) }
    }
    s.box(-0.62, 0.24, 0.5, 0.56, 0.46, 0.44, [0.76, 0.62, 0.42], 'd', 0.05); s.box(-0.6, 0.54, 0.5, 0.26, 0.2, 0.24, [0.84, 0.7, 0.48], 'd', 0.1)
    s.box(-0.05, 0.16, 0.72, 0.46, 0.3, 0.38, [0.7, 0.56, 0.38], 'd', -0.05)
  },
  (s) => { // A throne of one's own
    rug(s, 1.3, 2.1, RED)
    s.box(0, 0.16, -0.62, 1.4, 0.22, 0.86, grey(0.7), 'd')
    s.box(0, 0.6, -0.6, 0.86, 0.66, 0.66, GOLD, 'd'); s.box(0, 0.97, -0.56, 0.72, 0.1, 0.62, RED, 'd')
    s.box(0, 1.52, -0.9, 0.9, 1.7, 0.14, GOLD, 'd'); s.box(0, 1.5, -0.8, 0.66, 1.2, 0.08, RED)
    for (const x of [-0.44, 0.44]) { s.box(x, 1.12, -0.56, 0.14, 0.14, 0.66, GOLD); s.box(x, 2.44, -0.9, 0.2, 0.2, 0.2, GOLD, '', Math.PI / 4) }
    for (const x of [-0.88, 0.88]) { s.box(x, 0.75, 0.1, 0.09, 1.46, 0.09, IRON, 'd'); s.box(x, 0.06, 0.1, 0.36, 0.08, 0.36, IRON, 'd'); s.box(x, 1.5, 0.1, 0.4, 0.07, 0.12, IRON); candle(s, x - 0.14, 1.53, 0.1); candle(s, x + 0.14, 1.53, 0.1) }
  },
  (s) => { // Washing day: a tub, and the line over it
    barrel(s, 0.42, -0.02, 0.22, 0.6, 0.66, PALE)
    s.box(0.42, 0.66, 0.22, 0.86, 0.05, 0.86, [0.56, 0.86, 1.05])
    for (const [x, y, c, w, h] of [[-0.74, 2.05, LINEN, 0.42, 0.84], [-0.22, 2.12, BLUE, 0.46, 0.7], [0.34, 2.06, RED, 0.4, 0.82], [0.82, 2.2, LINEN, 0.34, 0.54]] as const) s.box(x, y, -0.62, w, h, 0.05, c)
    s.box(0, 2.5, -0.62, 2.1, 0.04, 0.06, LINEN)
    s.box(-0.62, 0.4, -0.3, 0.6, 0.1, 1.2, PALE); for (const z of [-0.8, 0.2]) s.box(-0.62, 0.18, z, 0.5, 0.34, 0.1, BEAM, 'd')
    s.box(-0.62, 0.55, -0.55, 0.42, 0.2, 0.36, LINEN); s.box(-0.62, 0.7, -0.55, 0.38, 0.1, 0.32, GREEN); s.box(-0.62, 0.52, 0, 0.4, 0.14, 0.32, RED)
  }
]
export const ROOMS = HOMES.length

/** The timber of a storey with what stands in it. */
export const room = (kind: number): Shape => {
  const s = new Shape()
  cage(s, kind % 2 ? 1 : -1)
  HOMES[kind]!(s)
  return s
}
/** Who lives where: stores and armouries at the foot, homes above. Never the same next door. */
export const roomAt = (i: number, j: number, k: number): number => {
  const n = i * 3 + j * 5 + k * 7
  return k === 0 ? [5, 4, 3, 5][n % 4]! : [0, 1, 2, 3, 7, 6, 0, 1, 4][n % 9]!
}
