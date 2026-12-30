import { CanvasTexture, ClampToEdgeWrapping, LinearFilter, LinearMipmapLinearFilter, MeshLambertMaterial, SRGBColorSpace, type BufferGeometry } from 'three'
import { getRenderer } from '../engine/renderer'
import { mulberry32 } from '../world/rng'
import { room } from './rooms'
import { BIG } from './kitBig'
import { BIG_STONES, PAINTED, ROLE_PARS, ROLE_VERTEX, STONES, paintSheet } from './kitPainted'
import { LEDGE, PLAIN, S, Shape, THICK, WOOD, grey as g, sheet as at, type Patch, type RGB } from './shape'
import { U } from './structure'

/**
 * ─── The building kit ────────────────────────────────────────────────────────
 *
 * Every part of a castle, as small merged geometries that are drawn instanced.
 * One material for all of them: a sheet with two brick patterns and a plain
 * white patch, times the colour painted into the vertices, times the castle's
 * own colour (the instance's). A part lies in its FACE's space: x across, y up
 * from the storey's floor, z out of the wall (0: the wall's plane).
 *
 * No two opaque faces may lie in one plane (they tear and flicker): parts end
 * where the next begins, or stand a few centimetres off. `tests/battle/kit`
 * checks every part, and a whole castle put together.
 */

/**
 * Which blocks the castles are made of. `VITE_APP_NEW_CASTLE_MODELS=true`: the ones
 * painted like the figures (`kitPainted.ts`); else the plain ones below. For a look
 * at the other: `?castles=painted` or `?castles=plain`. `?bricks=fine`: a weak device's
 * castle without the big bricks.
 */
const query = typeof location === 'undefined' ? null : new URLSearchParams(location.search)
const asked = query?.get('castles')
export const models = { painted: asked ? asked === 'painted' : import.meta.env.VITE_APP_NEW_CASTLE_MODELS === 'true', big: query?.get('bricks') !== 'fine' }

const BRICK: Patch = at(8, 8, 496, 434)
const STONE: Patch = at(520, 8, 496, 434)

/** Rows and bricks of a wall: the painted pattern and the loose bricks agree. */
export const ROWS = 6
export const ROW_H = 3.5 / ROWS
export const BRICK_W = U / 3
/** The bricks of one face: middle and width of each, row by row; the last row is the ledge. */
export const BRICKS: readonly { x: number; y: number; w: number; h: number; ledge: boolean }[] = (() => {
  const out = []
  for (let r = 0; r < ROWS; r++) {
    const y = (r + 0.5) * ROW_H
    if (r % 2 === 0) for (let n = 0; n < 3; n++) out.push({ x: -U / 2 + (n + 0.5) * BRICK_W, y, w: BRICK_W, h: ROW_H, ledge: false })
    else {
      out.push({ x: -U / 2 + BRICK_W / 4, y, w: BRICK_W / 2, h: ROW_H, ledge: false })
      for (let n = 0; n < 2; n++) out.push({ x: -U / 2 + (n + 1) * BRICK_W, y, w: BRICK_W, h: ROW_H, ledge: false })
      out.push({ x: U / 2 - BRICK_W / 4, y, w: BRICK_W / 2, h: ROW_H, ledge: false })
    }
  }
  for (let n = 0; n < 3; n++) out.push({ x: -U / 2 + (n + 0.5) * BRICK_W, y: 3.75, w: BRICK_W, h: 0.5, ledge: true })
  return out
})()
/** A weak device's painted castle is built of big bricks (`kitBig.ts`). */
export const isBig = (lean: boolean): boolean => lean && models.painted && models.big
/** The stones a wall of today's kit breaks into. */
export const bricksOf = (lean = false): typeof BRICKS => isBig(lean) ? BIG_STONES : models.painted ? STONES : BRICKS

/** The wall itself: its front on the sheet, a dark back, and thin ends that show once a neighbour is gone.
 *  `low`: a side's, its foot a hair higher, for front and side meet in the corners. */
const wall = (s: Shape, patch: Patch, low = false): Shape => {
  const h = U / 2, top = 3.5, e = 0.03
  s.quad([-h, 0, 0], [h, 0, 0], [h, top, 0], [-h, top, 0], g(0.9), g(1), patch)
  s.quad([h, 0, -THICK], [-h, 0, -THICK], [-h, U, -THICK], [h, U, -THICK], g(0.2), g(0.3))
  s.quad([h - e, 0, 0], [h - e, 0, -THICK], [h - e, top, -THICK], [h - e, top, 0], g(0.55))
  s.quad([-h + e, 0, -THICK], [-h + e, 0, 0], [-h + e, top, 0], [-h + e, top, -THICK], g(0.55))
  const f = low ? 0.06 : e
  s.quad([-h, f, -THICK], [h, f, -THICK], [h, f, 0], [-h, f, 0], g(0.4))
  return s
}
/** The dark band that ends a storey. `low`: a hair lower, for the sides (they meet the front's in corners). */
const ledge = (s: Shape, low: boolean): Shape =>
  s.box(0, 3.75 - (low ? 0.04 : 0), (LEDGE - THICK) / 2, U, 0.5 - (low ? 0.04 : 0), LEDGE + THICK, g(0.66), 'lrb', 0, 0.75)

const windowAt = (s: Shape, x: number, y: number, w: number, h: number): Shape => {
  s.arch(x, y, 0.05, w, h, 0, 0, g(0.1))
  s.arch(x, y, 0.2, w, h, 0.2, 0.2, g(0.5), g(0.3))
  s.box(x, y - 0.1, 0.13, w + 0.56, 0.2, 0.26, g(0.56), 'b')
  s.box(x, y + (h + w / 2) / 2, 0.1, 0.1, h + w / 2 - 0.02, 0.08, g(0.86), 'bud')
  for (const t of [0.42, 0.98]) s.box(x, y + h * t, 0.11, w - 0.01, 0.1, 0.08, g(0.92), 'blr')
  return s
}

const stoneFace = (low = false): Shape => {
  // The fort is the player's own, seen from close by: some stones stand proud of the wall.
  const s = wall(new Shape(), STONE, low)
  const rng = mulberry32(77)
  for (const b of BRICKS) {
    if (b.ledge || rng() > 0.34) continue
    s.box(b.x, b.y, 0.05, b.w - 0.12, b.h - (low ? 0.14 : 0.1), 0.1, g(0.92 + rng() * 0.16), 'b')
  }
  return s
}

const pinned = (s: Shape): Shape => {
  // A swallow-tailed pennant on its rod, checked in two shades
  s.box(0, 0, 0.5, 0.95, 0.12, 0.12, g(0.42))
  const w = 0.36, z = 0.5
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 2; c++) {
      const x0 = -w + c * w, y0 = -0.1 - r * 0.42, y1 = y0 - 0.42
      const col = (r + c) % 2 ? g(0.95) : g(0.62)
      const dz = 0.05 * Math.sin(r * 1.7)
      const dz2 = 0.05 * Math.sin((r + 1) * 1.7)
      const cut = r === 3 ? (c === 0 ? [0, 0.3] : [0.3, 0]) : [0, 0]
      const a: RGB = [x0, y1 + cut[0]!, z + dz2], b: RGB = [x0 + w, y1 + cut[1]!, z + dz2], d: RGB = [x0 + w, y0, z + dz], e: RGB = [x0, y0, z + dz]
      s.quad(a, b, d, e, col)
      s.quad([b[0], b[1], b[2] - 0.05], [a[0], a[1], a[2] - 0.05], [e[0], e[1], e[2] - 0.05], [d[0], d[1], d[2] - 0.05], g(0.45))
    }
  }
  return s
}

const battlement = (low: boolean, corner = false): Shape => {
  const s = new Shape()
  const d = low ? 0.03 : 0
  const out = 0.34
  if (corner) {
    // Fills the gap two sides leave at an outer corner: its own post
    s.box(out / 2, -0.32, out / 2, out, 0.6, out, g(0.62), 'lb')
    s.box(out / 2, 0.68, out / 2, out, 1.4, out, g(0.98), 'lb')
    return s
  }
  s.box(0, -0.32 - d, (out - 0.3) / 2, U, 0.6, out + 0.3, g(0.62), 'lr')
  s.box(0, 0.38 - d, (out - 0.24) / 2, U, 0.8, out + 0.24, g(1), 'lr')
  for (const x of [-1.34, 0, 1.34]) s.box(x, 1.08 - d, (out - 0.24) / 2, 0.78, 0.6, out + 0.24, g(1.04), 'd')
  return s
}

const gate = (): Shape => {
  const s = wall(new Shape(), BRICK)
  s.arch(0, 0.04, 0.32, 2.3, 1.5, 0.34, 0.32, g(0.34), g(0.2))
  s.arch(0, 0.04, 0.06, 2.3, 1.5, 0, 0, g(0.2))
  for (const x of [-0.86, -0.29, 0.29, 0.86]) s.box(x, 1.05, 0.12, 0.5, 2.05, 0.1, [0.4, 0.3, 0.26], 'bd')
  for (const y of [0.6, 1.55]) s.box(0, y, 0.21, 2.26, 0.2, 0.07, g(0.14), 'b')
  for (const x of [-1.62, 1.62]) for (let n = 0; n < 5; n++) s.box(x, 0.5 + n * 0.42, 0.16, n % 2 ? 0.14 : 0.3, 0.38, 0.14, g(0.8), 'b')
  return s
}

const roof = (): Shape => {
  // A balcony of planks, and four slopes of shingles over it (its foot at y 0, on top of the column)
  const s = new Shape()
  const wood: RGB = [0.45, 0.3, 0.26]
  s.box(0, 0.16, 0, 5.2, 0.3, 5.2, wood)
  for (const [x, z] of [[-2.3, -2.3], [2.3, -2.3], [-2.3, 2.3], [2.3, 2.3]] as const) s.box(x, 1.5, z, 0.32, 2.38, 0.32, wood, 'ud')
  for (const z of [-2.3, 2.3]) s.box(0, 1.02, z, 4.26, 0.18, 0.2, wood, 'lr')
  for (const x of [-2.3, 2.3]) s.box(x, 0.98, 0, 0.2, 0.18, 4.26, wood, 'fb')
  const foot = 2.6, rows = 7, half = 3.25, high = 4.6
  s.quad([-half, foot, -half], [half, foot, -half], [half, foot, half], [-half, foot, half], g(0.25))
  const rng = mulberry32(5)
  for (let r = 0; r < rows; r++) {
    const a = r / rows, b = (r + 1) / rows
    const y0 = foot + high * a, y1 = foot + high * b
    const w0 = half * (1 - a) + 0.12, w1 = half * (1 - b) + 0.01
    const n = Math.max(1, Math.round((1 - a) * 7))
    for (let q = 0; q < 4; q++) {
      const c = Math.round(Math.cos(q * Math.PI / 2)), si = Math.round(Math.sin(q * Math.PI / 2))
      const put = (x: number, y: number, z: number): RGB => [x * c + z * si, y, z * c - x * si]
      for (let k = 0; k < n; k++) {
        const x0 = -w0 + 2 * w0 * k / n, x1 = -w0 + 2 * w0 * (k + 1) / n
        const t0 = -w1 + 2 * w1 * k / n, t1 = -w1 + 2 * w1 * (k + 1) / n
        const v = 0.86 + rng() * 0.24
        const drop = rng() * 0.1
        s.quad(put(x0, y0 - drop, w0), put(x1, y0 - drop, w0), put(t1, y1, w1), put(t0, y1, w1), g(v * 0.86), g(v * 1.05))
        s.quad(put(x1, y0 - drop, w0), put(x0, y0 - drop, w0), put(x0, y0 + 0.02, w0 - 0.14), put(x1, y0 + 0.02, w0 - 0.14), g(0.4))
      }
    }
  }
  return s
}

const spike = (): Shape => {
  const s = new Shape()
  const w = 0.42, h = 1.9
  const tip: RGB = [0, h, 0.62]
  const p: RGB[] = [[w, 0, 0.9], [0, 0, 1.25], [-w, 0, 0.9], [0, 0, 0.45]]
  for (let k = 0; k < 4; k++) {
    // (Counter-clockwise from outside: right to left round the front)
    const a = p[(k + 1) % 4]!, b = p[k]!
    s.quad(a, b, tip, tip, g(0.3), g(0.55))
  }
  return s
}

/** Gold on a roof's tip (the instance's colour takes some of it back). */
const GOLD: RGB = [1.5, 1.16, 0.42]
const finial = (s: Shape, y: number): Shape => {
  s.box(0, y + 0.35, 0, 0.12, 0.9, 0.12, GOLD, 'd')
  s.box(0, y + 0.42, 0, 0.34, 0.34, 0.34, GOLD, '', Math.PI / 4)
  return s
}
/** Rings of a round roof, foot to tip: shingles in rows, each row a little over the next. */
const round = (s: Shape, sides: number, line: readonly (readonly [number, number])[], seed: number, inner = 0): void => {
  const rng = mulberry32(seed)
  const p = (k: number, r: number, y: number): RGB => [Math.sin(k / sides * Math.PI * 2) * r, y, Math.cos(k / sides * Math.PI * 2) * r]
  // Its underside, from the eaves in to the wall: it is seen from below
  if (inner) for (let k = 0; k < sides; k++) {
    const [r, y] = line[0]!
    s.quad(p(k + 1, r - 0.05, y + 0.02), p(k, r - 0.05, y + 0.02), p(k, inner, y + 0.02), p(k + 1, inner, y + 0.02), g(0.3))
  }
  for (let n = 0; n < line.length - 1; n++) {
    const [r0, y0] = line[n]!, [r1, y1] = line[n + 1]!
    const off = n % 2 ? 0.5 : 0
    for (let k = 0; k < sides; k++) {
      const v = 0.86 + rng() * 0.24, a = k + off, b = a + 1
      const lap = r0 + 0.09
      s.quad(p(a, lap, y0 - 0.04), p(b, lap, y0 - 0.04), p(b, r1, y1), p(a, r1, y1), g(v * 0.84), g(v * 1.06))
      s.quad(p(b, lap, y0 - 0.04), p(a, lap, y0 - 0.04), p(a, r0 - 0.05, y0 + 0.02), p(b, r0 - 0.05, y0 + 0.02), g(0.4))
    }
  }
}
/** A round room of timber and plaster under a round roof, its foot on the column's top. */
const drum = (s: Shape, sides: number, r: number, high: number): void => {
  const p = (k: number, q: number, y: number): RGB => [Math.sin(k / sides * Math.PI * 2) * q, y, Math.cos(k / sides * Math.PI * 2) * q]
  for (let k = 0; k < sides; k++) {
    const a = k - 0.5, b = k + 0.5
    s.quad(p(a, r, 0.1), p(b, r, 0.1), p(b, r, high), p(a, r, high), [1.05, 0.98, 0.9], [1.2, 1.12, 1.02])
    const m = p(k, r * Math.cos(Math.PI / sides), 0), turn = k / sides * Math.PI * 2
    const at = (x: number, y: number, z: number): RGB => [m[0] + Math.cos(turn) * x + Math.sin(turn) * z, y, m[2] - Math.sin(turn) * x + Math.cos(turn) * z]
    const w = r * Math.tan(Math.PI / sides)
    // A window in every other side, posts between all of them
    if (k % 2 === 0) {
      s.quad(at(-0.34, 0.75, 0.05), at(0.34, 0.75, 0.05), at(0.34, high - 0.4, 0.05), at(-0.34, high - 0.4, 0.05), g(0.1))
      for (const x of [-0.42, 0.42]) s.quad(at(x - 0.08, 0.65, 0.09), at(x + 0.08, 0.65, 0.09), at(x + 0.08, high - 0.3, 0.09), at(x - 0.08, high - 0.3, 0.09), WOOD)
      s.quad(at(-0.6, 0.56, 0.12), at(0.6, 0.56, 0.12), at(0.6, 0.72, 0.12), at(-0.6, 0.72, 0.12), WOOD)
    } else s.quad(at(-w * 0.8, 0.95, 0.06), at(w * 0.8, 0.95, 0.06), at(w * 0.8, 1.15, 0.06), at(-w * 0.8, 1.15, 0.06), WOOD)
    s.quad(at(w - 0.13, 0.12, 0.07), at(w + 0.04, 0.12, 0.02), at(w + 0.04, high, 0.02), at(w - 0.13, high, 0.07), WOOD)
  }
  // The deck it stands on
  s.box(0, 0.09, 0, 4.7, 0.2, 4.7, WOOD)
}
const cone = (): Shape => {
  const s = new Shape()
  drum(s, 8, 2.05, 1.9)
  const foot = 1.86, high = 5.4, rows = 7
  round(s, 12, Array.from({ length: rows + 1 }, (_, n) => {
    const k = n / rows
    // (A little flare at the eaves: a witch's hat, not a funnel.)
    return [2.75 * (1 - k) * (1 - 0.32 * k * (1 - k) * 1.6) + 0.03, foot + high * k] as const
  }), 9, 1.6)
  return finial(s, foot + high)
}
const dome = (): Shape => {
  const s = new Shape()
  drum(s, 8, 1.95, 1.5)
  const y = 1.46
  round(s, 14, [[2.0, y], [2.42, y + 0.55], [2.6, y + 1.15], [2.48, y + 1.8], [2.05, y + 2.4], [1.4, y + 2.95], [0.72, y + 3.5], [0.3, y + 4.05], [0.04, y + 4.5]], 13)
  return finial(s, y + 4.5)
}
/** A house's roof: its ridge from front to back, so that a row of them is a nave. */
const gable = (): Shape => {
  const s = new Shape()
  const w = 2.42, foot = 0.95, high = 3.5, d = 1.985
  s.box(0, 0.08, 0, 4.5, 0.2, 2 * d - 0.02, WOOD, 'fb')
  for (const x of [-1, 1]) s.box(x * 2.02, 0.56, 0, 0.12, 0.74, 2 * d - 0.06, [1.1, 1.02, 0.94], 'ud')
  for (const f of [1, -1]) {
    const z = f * (d - 0.16)
    const tri = (a: RGB, b: RGB, c: RGB, e: RGB, col: RGB): void => { if (f > 0) s.quad(a, b, c, e, col); else s.quad(b, a, e, c, col) }
    tri([-2.0, 0.18, z], [2.0, 0.18, z], [2.0, foot + 0.3, z], [-2.0, foot + 0.3, z], [1.1, 1.02, 0.94])
    tri([-1.95, foot + 0.3, z], [1.95, foot + 0.3, z], [0, foot + high - 0.25, z], [0, foot + high - 0.25, z], [1.16, 1.08, 1])
    const o = z + f * 0.05
    s.box(0, 1.25, o, 4.0, 0.2, 0.12, WOOD)
    s.box(0, 2.6, o + f * 0.015, 0.2, 2.5, 0.12, WOOD)
    for (const x of [-1, 1]) s.box(x * 0.78, 1.9, o - f * 0.012, 1.7, 0.18, 0.1, WOOD, '', x * -0.72)
    // Its round window
    for (let n = 0; n < 8; n++) {
      const a = n / 8 * Math.PI * 2, b = (n + 1) / 8 * Math.PI * 2, r = 0.42, q = o + f * 0.1
      tri([0, 2.35, q], [Math.cos(f > 0 ? a : b) * r, 2.35 + Math.sin(f > 0 ? a : b) * r, q], [Math.cos(f > 0 ? b : a) * r, 2.35 + Math.sin(f > 0 ? b : a) * r, q], [Math.cos(f > 0 ? b : a) * r, 2.35 + Math.sin(f > 0 ? b : a) * r, q], [1.5, 1.1, 0.45])
    }
  }
  const rng = mulberry32(21), rows = 5, cols = 4
  for (const x of [-1, 1]) for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const a = r / rows, b = (r + 1) / rows, v = 0.86 + rng() * 0.24
    const x0 = w * (1 - a) + 0.1, x1 = w * (1 - b), y0 = foot + high * a - 0.12, y1 = foot + high * b
    const z0 = -d + 2 * d * c / cols, z1 = -d + 2 * d * (c + 1) / cols
    const q: [RGB, RGB, RGB, RGB] = [[x * x0, y0, z1], [x * x0, y0, z0], [x * x1, y1, z0], [x * x1, y1, z1]]
    if (x > 0) s.quad(q[0], q[1], q[2], q[3], g(v * 0.86), g(v * 1.05)); else s.quad(q[1], q[0], q[3], q[2], g(v * 0.86), g(v * 1.05))
  }
  // The underside, seen from the ground
  for (const x of [-1, 1]) {
    const q: [RGB, RGB, RGB, RGB] = [[x * (w + 0.04), foot - 0.2, -d], [x * (w + 0.04), foot - 0.2, d], [x * 0.05, foot + high - 0.25, d], [x * 0.05, foot + high - 0.25, -d]]
    if (x > 0) s.quad(q[0], q[1], q[2], q[3], g(0.32)); else s.quad(q[1], q[0], q[3], q[2], g(0.32))
  }
  s.box(0, foot + high + 0.02, 0, 0.3, 0.2, 2 * d - 0.04, g(0.7), 'd')
  return s
}

/** Half-timbered: cream plaster (its own light tint) between dark beams, bricks behind it. */
const plaster = (low: boolean): Shape => {
  const s = wall(new Shape(), PLAIN, low)
  const h = U / 2, d = low ? 0.02 : 0
  const beam = (x: number, y: number, w: number, t: number, z: number, turn = 0): void => { s.box(x, y, z / 2, w, t, z, WOOD, 'b', turn) }
  beam(0, 0.17 + d, U - 0.02, 0.26, 0.14)
  for (const x of [-1, 1]) {
    beam(x * (h - 0.17), 1.9, 0.26, low ? 3.1 : 3.16, 0.12)
    beam(x * 0.78, 1.9, 0.2, 3.16, 0.1)
    beam(x * 1.3, 0.72, 1.12, 0.17, 0.08, x * -0.85)
    beam(x * 1.3, 2.75, 1.12, 0.17, 0.08, x * 0.85)
  }
  for (const y of [1.12, 2.35]) beam(0, y, U - 0.6, 0.18, 0.085)
  // A window with its shutters open
  s.quad([-0.62, 1.24, 0.03], [0.62, 1.24, 0.03], [0.62, 2.24, 0.03], [-0.62, 2.24, 0.03], g(0.1))
  s.box(0, 1.74, 0.06, 0.08, 1.0, 0.06, [0.9, 0.86, 0.8], 'bud')
  s.box(0, 1.74, 0.055, 1.24, 0.07, 0.05, [0.9, 0.86, 0.8], 'blr')
  for (const x of [-1, 1]) {
    s.box(x * 0.93, 1.74, 0.16, 0.5, 1.02, 0.07, [0.24, 0.42, 0.44], 'b')
    for (const y of [1.45, 2.03]) s.box(x * 0.93, y, 0.21, 0.5, 0.07, 0.05, [0.16, 0.3, 0.32], 'b')
  }
  // The storey's sill: the ends of the joists look out
  s.box(0, 3.75 - d, (0.16 - THICK) / 2, U, 0.5 - d, 0.16 + THICK, WOOD, 'lrb')
  for (let n = 0; n < 5; n++) s.box(-1.6 + n * 0.8, 3.74 - d, 0.2, 0.24, 0.26, 0.2, [0.54, 0.35, 0.22], 'b')
  return s
}
/** Rough stone, for the castles that mean it; `iron`: two bands with rivets, where it is hardest to break. */
const rock = (low: boolean, iron: boolean, blind = false): Shape => {
  const s = ledge(stoneFace(low), low)
  if (!blind) s.box(0, 1.75, 0.13, 0.26, 1.7, 0.05, g(0.08), 'b').box(0, 2.05, 0.135, 0.8, 0.26, 0.05, g(0.08), 'b')
  if (!iron) { s.box(0, 0.78, 0.2, 0.9, 0.2, 0.3, g(0.6), 'b'); return s }
  const d = low ? 0.03 : 0
  const dark: RGB = [0.27, 0.27, 0.34], lit: RGB = [0.62, 0.62, 0.74]
  for (const y of [0.58, 2.98]) {
    s.box(0, y - d, 0.1, U, 0.46 - d, 0.2, dark, 'blr')
    for (let n = 0; n < 5; n++) s.box(-1.6 + n * 0.8, y - d, 0.24, 0.17, 0.17, 0.1, lit, 'b')
  }
  for (const x of [-1.25, 1.25]) s.box(x, 1.77, 0.09, 0.34, 1.96, 0.18, dark, 'bud')
  return s
}
const slit = (low: boolean): Shape => {
  const s = ledge(wall(new Shape(), BRICK, low), low)
  s.box(0, 1.8, 0.05, 0.7, 2.1, 0.1, g(0.72), 'b')
  s.box(0, 1.8, 0.115, 0.24, 1.7, 0.03, g(0.08), 'b')
  s.box(0, 2.05, 0.12, 0.62, 0.24, 0.03, g(0.08), 'b')
  return s
}
/** Two-pronged merlons. */
const swallow = (low: boolean): Shape => {
  const s = new Shape(), d = low ? 0.03 : 0, out = 0.34
  s.box(0, -0.32 - d, (out - 0.3) / 2, U, 0.6, out + 0.3, g(0.62), 'lr')
  s.box(0, 0.38 - d, (out - 0.24) / 2, U, 0.8, out + 0.24, g(1), 'lr')
  const z = (out - 0.24) / 2, t = (out + 0.24) / 2
  for (const x of [-1.34, 0, 1.34]) for (const e of [-1, 1]) {
    // A prong: a post cut aslant, high on its outer side
    const x0 = x + e * 0.03, x1 = x + e * 0.4, y = 0.78 - d, lo = y + 0.42, hi = y + 0.98
    const [l, r, yl, yr] = e > 0 ? [x0, x1, lo, hi] : [x1, x0, hi, lo]
    s.quad([l, y, z + t], [r, y, z + t], [r, yr, z + t], [l, yl, z + t], g(0.94), g(1.06))
    s.quad([r, y, z - t], [l, y, z - t], [l, yl, z - t], [r, yr, z - t], g(0.7))
    s.quad([r, y, z + t], [r, y, z - t], [r, yr, z - t], [r, yr, z + t], g(0.84))
    s.quad([l, y, z - t], [l, y, z + t], [l, yl, z + t], [l, yl, z - t], g(0.84))
    s.quad([l, yl, z + t], [r, yr, z + t], [r, yr, z - t], [l, yl, z - t], g(1.12))
  }
  return s
}
/** A wooden breastwork: planks with points, held by two rails. */
const hoard = (low: boolean, corner = false): Shape => {
  const s = new Shape(), d = low ? 0.03 : 0, out = 0.34
  if (corner) {
    s.box(out / 2, -0.32, out / 2, out, 0.6, out, WOOD, 'lb')
    s.box(out / 2, 0.72, out / 2, out - 0.08, 1.48, out - 0.08, [0.5, 0.32, 0.2])
    return s
  }
  s.box(0, -0.32 - d, (out - 0.3) / 2, U, 0.6, out + 0.3, WOOD, 'lr')
  for (let n = 0; n < 8; n++) {
    const x = -1.75 + n * 0.5, v = 0.9 + 0.2 * ((n * 5) % 3) / 2, y1 = 1.0 + 0.1 * ((n * 7) % 3)
    const c: RGB = [0.62 * v, 0.42 * v, 0.27 * v], z = 0.2, t = 0.07, w = 0.22
    s.quad([x - w, -0.02, z + t], [x + w, -0.02, z + t], [x + w, y1, z + t], [x - w, y1, z + t], [c[0] * 0.8, c[1] * 0.8, c[2] * 0.8], c)
    s.quad([x - w, y1, z + t], [x + w, y1, z + t], [x, y1 + 0.34, z + t], [x, y1 + 0.34, z + t], c)
    s.quad([x + w, -0.02, z - t], [x - w, -0.02, z - t], [x - w, y1, z - t], [x + w, y1, z - t], [c[0] * 0.6, c[1] * 0.6, c[2] * 0.6])
    s.quad([x + w, y1, z - t], [x - w, y1, z - t], [x, y1 + 0.34, z - t], [x, y1 + 0.34, z - t], [c[0] * 0.6, c[1] * 0.6, c[2] * 0.6])
  }
  for (const y of [0.27, 0.85]) s.box(0, y - d, 0.31, U - 0.1, 0.16, 0.08, WOOD, 'lrb')
  return s
}
/** A stone foot that leans on the wall. */
const buttress = (): Shape => {
  const s = new Shape(), w = 0.44, y = 2.9
  const a: RGB = [-w, 0, 1.15], b: RGB = [w, 0, 1.15], c: RGB = [w * 0.8, y, 0.12], d: RGB = [-w * 0.8, y, 0.12]
  s.quad(a, b, c, d, g(0.62), g(0.9))
  s.quad(b, [w, 0, -0.1], [w * 0.8, y, -0.1], c, g(0.5), g(0.7))
  s.quad([-w, 0, -0.1], a, d, [-w * 0.8, y, -0.1], g(0.5), g(0.7))
  s.box(0, y + 0.1, 0.12, 1.0, 0.24, 0.5, g(0.74), 'b')
  return s
}
/** The underside of a bridge: planks on beams, and struts that brace it. */
const vault = (): Shape => {
  const s = new Shape()
  for (let n = 0; n < 6; n++) s.box(0, -0.12, -1.65 + n * 0.66, 3.96, 0.14, 0.6, [WOOD[0] * (1.1 + 0.12 * (n % 3)), WOOD[1] * 1.15, WOOD[2] * 1.15])
  for (const z of [-1.5, 0, 1.5]) s.box(0, -0.39, z, 3.98, 0.32, 0.34, WOOD, 'lr')
  return s
}

/** The tower's stone floor, a hand over its last boards. */
const floor = (): Shape => {
  const s = new Shape()
  const h = U / 2
  s.quad([-h, 0.05, h], [h, 0.05, h], [h, 0.05, -h], [-h, 0.05, -h], g(0.8), g(0.7))
  return s
}

export const PARTS = {
  face: () => ledge(wall(new Shape(), BRICK), false),
  faceSide: () => ledge(wall(new Shape(), BRICK, true), true),
  window: () => windowAt(ledge(wall(new Shape(), BRICK), false), 0, 1.0, 1.0, 1.05),
  windowSide: () => windowAt(ledge(wall(new Shape(), BRICK, true), true), 0, 1.0, 1.0, 1.05),
  slit: () => slit(false),
  slitSide: () => slit(true),
  plaster: () => plaster(false),
  plasterSide: () => plaster(true),
  rock: () => rock(false, false),
  rockSide: () => rock(true, false),
  iron: () => rock(false, true),
  ironSide: () => rock(true, true),
  /** Iron bands, and no loop to shoot from. */
  blind: () => rock(false, true, true),
  blindSide: () => rock(true, true, true),
  gate: () => ledge(gate(), false),
  stone: () => ledge(stoneFace(), false),
  stoneSide: () => ledge(stoneFace(true), true),
  port: () => {
    // The fort's wooden gun ports
    const s = ledge(stoneFace(), false)
    return s.box(0, 2.2, 0.22, 1.7, 0.7, 0.3, g(0.32), 'b').box(-0.3, 2.14, 0.6, 0.3, 0.3, 0.5, g(0.2), 'b').box(0.2, 1.7, 0.2, 0.9, 0.24, 0.2, g(0.3), 'b', 0.5)
  },
  ledgeCorner: () => new Shape().box(LEDGE / 2, 3.7425, LEDGE / 2, LEDGE, 0.455, LEDGE, g(0.66), 'lb', 0, 0.75),
  top: () => battlement(false),
  topSide: () => battlement(true),
  topCorner: () => battlement(false, true),
  swallow: () => swallow(false),
  swallowSide: () => swallow(true),
  hoard: () => hoard(false),
  hoardSide: () => hoard(true),
  hoardCorner: () => hoard(false, true),
  floor,
  pennant: () => pinned(new Shape()),
  spike,
  buttress,
  vault,
  roof: () => finial(roof(), 7.1),
  cone,
  dome,
  gable,
  room0: () => room(0),
  room1: () => room(1),
  room2: () => room(2),
  room3: () => room(3),
  room4: () => room(4),
  room5: () => room(5),
  room6: () => room(6),
  room7: () => room(7),
  /** One loose or broken-open brick, a unit box: a touch darker at its foot. */
  brick: () => new Shape().box(0, 0, 0, 1, 1, 1, g(1), '', 0, 0.8)
} as const
export type PartId = keyof typeof PARTS
/** The walls with the most trim on them: 250 triangles each, of which a weak device draws the fronts. */
const FRAMED: ReadonlySet<PartId> = new Set(['plaster', 'plasterSide', 'iron', 'ironSide', 'blind', 'blindSide'])

const made = new Map<string, BufferGeometry>()
export const part = (id: PartId, lean = false): BufferGeometry => {
  const { painted } = models
  // (The painted kit has parts of its own for weak devices.)
  lean &&= painted || FRAMED.has(id)
  const key = (painted ? '+' : '') + (isBig(lean) ? 'big ' : '') + (lean ? id + '-' : id)
  let geo = made.get(key)
  if (!geo) {
    Shape.lean = lean
    const make = isBig(lean) && id in BIG ? BIG[id as keyof typeof BIG] : painted && id in PAINTED ? PAINTED[id as keyof typeof PAINTED] : PARTS[id]
    try { geo = make().build(painted) } finally { Shape.lean = false }
    made.set(key, geo)
  }
  return geo
}

const bricks = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, seed: number, loud: number): void => {
  const rng = mulberry32(seed)
  const px = w / U
  c.save()
  c.beginPath(); c.rect(x - 6, y - 6, w + 12, h + 12); c.clip()
  c.fillStyle = `rgb(${Math.round(255 - 62 * loud)},${Math.round(255 - 66 * loud)},${Math.round(255 - 56 * loud)})`
  c.fillRect(x - 6, y - 6, w + 12, h + 12)
  for (const b of BRICKS) {
    if (b.ledge) continue
    const bx = x + (b.x - b.w / 2 + U / 2) * px, by = y + h - (b.y + b.h / 2) * px
    const bw = b.w * px, bh = b.h * px
    const v = 1 - (0.03 + rng() * 0.1) * loud
    const l = Math.round(255 * v)
    const m = 2.5
    c.fillStyle = `rgb(${l},${Math.round(l * 0.985)},${l})`
    c.beginPath(); c.roundRect(bx + m, by + m, bw - 2 * m, bh - 2 * m, 7); c.fill()
    // Painted: a light upper edge, a shade along the foot, a chip out of some
    c.strokeStyle = `rgba(255,255,255,${0.9 * loud})`; c.lineWidth = 3
    c.beginPath(); c.moveTo(bx + 9, by + m + 2.5); c.lineTo(bx + bw - 9, by + m + 2.5); c.stroke()
    c.strokeStyle = `rgba(70,40,90,${0.24 * loud})`; c.lineWidth = 4
    c.beginPath(); c.moveTo(bx + 8, by + bh - m - 2); c.lineTo(bx + bw - 8, by + bh - m - 2); c.stroke()
    if (rng() < 0.22) {
      c.fillStyle = `rgba(70,40,90,${0.16 * loud})`
      const qx = bx + 14 + rng() * (bw - 40), qy = by + 14 + rng() * Math.max(1, bh - 34)
      c.beginPath(); c.moveTo(qx, qy); c.lineTo(qx + 14, qy + 3); c.lineTo(qx + 10, qy + 10); c.lineTo(qx + 2, qy + 8); c.fill()
    }
  }
  // Shade under the storey's ledge and at its foot
  const s = c.createLinearGradient(0, y, 0, y + h)
  s.addColorStop(0, 'rgba(70,30,90,0.3)'); s.addColorStop(0.12, 'rgba(70,30,90,0)')
  s.addColorStop(0.8, 'rgba(70,30,90,0)'); s.addColorStop(1, 'rgba(70,30,90,0.2)')
  c.fillStyle = s
  c.fillRect(x - 6, y - 6, w + 12, h + 12)
  c.restore()
}

const mats: { plain?: MeshLambertMaterial; painted?: MeshLambertMaterial; big?: MeshLambertMaterial } = {}
/** The one material of everything built (and of every brick that flies). */
export const kitMaterial = (lean = false): MeshLambertMaterial => {
  const { painted } = models
  const kind = isBig(lean) ? 'big' : painted ? 'painted' : 'plain', had = mats[kind]
  if (had) return had
  const cv = document.createElement('canvas')
  cv.width = cv.height = S
  const c = cv.getContext('2d')!
  c.fillStyle = '#fff'
  c.fillRect(0, 0, S, S)
  if (painted) paintSheet(c, kind === 'big')
  else {
    bricks(c, 8, 8, 496, 434, 11, 0.62)
    bricks(c, 520, 8, 496, 434, 23, 1)
  }
  const map = new CanvasTexture(cv)
  map.colorSpace = SRGBColorSpace
  map.wrapS = map.wrapT = ClampToEdgeWrapping
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.anisotropy = getRenderer().capabilities.getMaxAnisotropy()
  const mat = new MeshLambertMaterial({ map, vertexColors: true })
  // (Walls stand upright and take the sun at a slant: they get a little more of it.)
  mat.color.setScalar(1.22)
  if (painted) {
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>' + ROLE_PARS).replace('#include <color_vertex>', ROLE_VERTEX)
    }
    mat.customProgramCacheKey = () => 'castle-painted'
  }
  mats[kind] = mat
  return mat
}
