import type { Color } from 'three'
import { mulberry32, type Rng } from '../world/rng'
import { LEDGE, Shape, THICK, grey as g, sheet as at, type Patch, type RGB } from './shape'
import { U } from './structure'

/**
 * ─── The painted kit (VITE_APP_NEW_CASTLE_MODELS) ────────────────────────────
 *
 * The castle's blocks in the style of the figures (`art-style.md`): chunky, a
 * few leaning planes to a form, layers that stand proud of each other, light
 * painted in from above, creases nearly black-brown, a light line on edges.
 * Each material keeps a colour of its own, as leather and iron do on the cast:
 *
 *   OWN    oak, iron, plaster, bone, gold: what the vertex says
 *   STONE  a warm grey that leans toward the castle's colour
 *   CLOTH  the castle's full colour: flags, shutters, shields, shingles
 *
 * The parts have the names, places and sizes of the plain kit (`kit.ts`), so
 * building, breaking and falling are the same for both.
 */

/** (STONE under the painted sheet, TRIM where the stone is a plain plane: as dark as the painting is on the whole.) */
export const OWN = 0, STONE = 1, TRIM = 1.25, CLOTH = 2
export const OAK: RGB = [0.2, 0.092, 0.042], OAK_LIGHT: RGB = [0.34, 0.175, 0.082], OAK_DARK: RGB = [0.098, 0.043, 0.022]
export const IRON: RGB = [0.115, 0.135, 0.19], STEEL: RGB = [0.42, 0.47, 0.58]
export const CREAM: RGB = [0.74, 0.6, 0.39], BONE: RGB = [0.72, 0.6, 0.35], GOLD: RGB = [0.86, 0.46, 0.07], NIGHT: RGB = [0.022, 0.013, 0.016], GLOW: RGB = [0.62, 0.27, 0.05]
export const by = (c: RGB, v: number): RGB => [c[0] * v, c[1] * v, c[2] * v]
const H = U / 2

/** The stone of a castle: its colour, taken back into a warm grey. The same sum as the shader's. */
const GREY: RGB = [0.40, 0.345, 0.30]
const LEAN = 0.56
/** How much darker plain stone is painted than the sheet's white. */
const DUSK = 0.8
export const stoneOf = (c: Color): Color => c.setRGB(GREY[0] + (c.r - GREY[0]) * LEAN, GREY[1] + (c.g - GREY[1]) * LEAN, GREY[2] + (c.b - GREY[2]) * LEAN).multiplyScalar(DUSK)
/** The player's fort keeps more of its blue: the colour whose stone is that. */
export const deeper = (c: Color): Color => c.setRGB(GREY[0] + (c.r - GREY[0]) * 1.5, GREY[1] + (c.g - GREY[1]) * 1.5, GREY[2] + (c.b - GREY[2]) * 1.5)

/** Which of an instance's colours a corner takes, and shade that turns cool and lit planes that turn warm. */
export const ROLE_PARS = /* glsl */`
attribute float aRole;
`
export const ROLE_VERTEX = /* glsl */`
{
  vec3 own = vec3(1.0);
  #ifdef USE_INSTANCING_COLOR
    own = instanceColor.rgb;
  #endif
  vec3 stone = mix(vec3(${GREY.map(v => v.toFixed(3)).join(', ')}), own, ${LEAN.toFixed(2)});
  stone = max(stone, vec3(0.02)) * (aRole > 1.1 ? ${DUSK.toFixed(2)} : 1.0);
  vec3 take = aRole < 0.5 ? vec3(1.0) : aRole < 1.5 ? stone : own;
  float shade = aRole < 0.5 ? 1.0 : clamp(color.g, 0.0, 1.3);
  take *= mix(vec3(0.90, 0.84, 1.10), vec3(1.05, 1.01, 0.93), smoothstep(0.45, 1.1, shade));
  vColor = vec4(color.rgb * take, 1.0);
}
`

// ─── The stones of a wall ────────────────────────────────────────────────────

interface Brick { x: number; y: number; w: number; h: number; ledge: boolean }
/** Four rows of big stones, no two rows alike; the painting and the loose stones agree. */
const LINES = [[1.45, 1.05, 1.5], [0.75, 1.4, 1.1, 0.75], [1.2, 1.6, 1.2], [0.95, 0.9, 1.35, 0.8]] as const
const TALL = [0.95, 0.84, 0.9, 0.81] as const
const lay = (lines: readonly (readonly number[])[], tall: readonly number[], ledges: number): readonly Brick[] => {
  const out: Brick[] = []
  let y = 0
  lines.forEach((line, r) => {
    const h = tall[r]!
    let x = -H
    for (const w of line) { out.push({ x: x + w / 2, y: y + h / 2, w, h, ledge: false }); x += w }
    y += h
  })
  for (let n = 0; n < ledges; n++) out.push({ x: -H + (n + 0.5) * U / ledges, y: 3.75, w: U / ledges, h: 0.5, ledge: true })
  return out
}
export const STONES = lay(LINES, TALL, 3)
/** Two rows of very big ones: the walls of weak devices (`kitBig.ts`). */
export const BIG_STONES = lay([[2.15, 1.85], [1.2, 1.7, 1.1]], [1.8, 1.7], 2)

export const HEWN: Patch = at(8, 8, 496, 434)
export const ROUGH: Patch = at(520, 8, 496, 434)
/** One row of the hewn stones, for a parapet. */
const ROW: Patch = at(10, 221, 492, 102)
const BIG_ROW: Patch = at(10, 12, 492, 200)
export const DAUB: Patch = at(8, 452, 496, 434)
export const PLANKS: Patch = at(520, 452, 496, 434)

// ─── Forms ───────────────────────────────────────────────────────────────────

/** How bright a plane is that looks this much up (-1..1). */
const lit = (up: number): number => up > 0 ? 0.86 + 0.4 * up : 0.86 + 0.38 * up

interface SlabLook { turn?: number; b?: number; taper?: number; seed?: number; foot?: number }
/**
 * A chunk laid on a wall: its foot at z, its face d out and smaller by a bevel all
 * round. `taper`: how much wider its top is than its foot. `seed`: hewn askew.
 */
export const slab = (s: Shape, x: number, y: number, z: number, w: number, h: number, d: number, col: RGB, { turn = 0, b = Math.min(0.09, w * 0.28, h * 0.28), taper = 0, seed = 0, foot = 0.84 }: SlabLook = {}): void => {
  const c = Math.cos(turn), n = Math.sin(turn), rng = seed ? mulberry32(seed) : null
  const jag = [0, 1, 2, 3].map(() => rng ? [(rng() - 0.5) * 0.16 * Math.min(w, h), (rng() - 0.5) * 0.16 * Math.min(w, h)] as const : [0, 0] as const)
  const p = (k: number, front: boolean): RGB => {
    const a = k === 0 || k === 3 ? -1 : 1, e = k < 2 ? -1 : 1, i = front ? b : 0
    const px = a * (w / 2 * (1 + taper * e) - i) + jag[k]![0], py = e * (h / 2 - i) + jag[k]![1]
    return [x + px * c - py * n, y + px * n + py * c, z + (front ? d : 0)]
  }
  const f = [0, 1, 2, 3].map(k => p(k, true)), o = Shape.lean ? f : [0, 1, 2, 3].map(k => p(k, false))
  s.quad(f[0]!, f[1]!, f[2]!, f[3]!, by(col, foot), by(col, 1.05))
  if (Shape.lean) return
  // (Its normal's height, once turned: below, right, above, left)
  const up = [-c, n, c, -n]
  for (let k = 0; k < 4; k++) {
    const v = lit(up[k]!) * (k === 3 ? 1.12 : k === 1 ? 0.92 : 1)
    s.quad(o[k]!, o[(k + 1) % 4]!, f[(k + 1) % 4]!, f[k]!, by(col, v * 0.95), by(col, v * 1.05))
  }
}
/** A block that stands free and leans in or out: four sides and its top. */
export const block = (s: Shape, x: number, y0: number, z: number, w0: number, d0: number, y1: number, w1: number, d1: number, col: RGB, lo = 0.72, hi = 1.04, top = 1.24, skip = ''): void => {
  const p = (a: number, e: number, t: boolean): RGB => [x + a * (t ? w1 : w0) / 2, t ? y1 : y0, z + e * (t ? d1 : d0) / 2]
  const side = (id: string, a: RGB, b: RGB, c: RGB, d: RGB, v: number): void => { if (!skip.includes(id)) s.quad(a, b, c, d, by(col, lo * v), by(col, hi * v)) }
  side('f', p(-1, 1, false), p(1, 1, false), p(1, 1, true), p(-1, 1, true), 1)
  side('b', p(1, -1, false), p(-1, -1, false), p(-1, -1, true), p(1, -1, true), 0.8)
  side('r', p(1, 1, false), p(1, -1, false), p(1, -1, true), p(1, 1, true), 0.88)
  side('l', p(-1, -1, false), p(-1, 1, false), p(-1, 1, true), p(-1, -1, true), 1.06)
  if (!skip.includes('u')) s.quad(p(-1, 1, true), p(1, 1, true), p(1, -1, true), p(-1, -1, true), by(col, top))
}
/** A stud as the dwarf's coat has them: four planes to a point. */
const stud = (s: Shape, x: number, y: number, z: number, r: number, col: RGB = STEEL): void => {
  const c: RGB[] = [[x - r, y, z], [x, y - r, z], [x + r, y, z], [x, y + r, z]], m: RGB = [x, y, z + r * 0.75]
  for (const [k, v] of [[0, 0.5], [1, 0.38], [2, 0.85], [3, 1.35]] as const) s.quad(c[k]!, c[(k + 1) % 4]!, m, m, by(col, v))
}
/** A shield on a wall: an iron rim, its field folded to a ridge, a boss of gold. */
const shield = (s: Shape, x: number, y: number, z: number, r: number): void => {
  const line = [[-0.8, 0.8], [0, 1], [0.8, 0.8], [0.74, -0.2], [0, -1.1], [-0.74, -0.2]] as const
  const p = (k: number, q: number, o: number): RGB => [x + line[k % 6]![0] * r * q, y + line[k % 6]![1] * r * q, z + o]
  const mid: RGB = [x, y + 0.05 * r, z + 0.3 * r]
  for (let k = 0; k < 6; k++) {
    // (Listed clockwise, so from the outside the next one comes first)
    s.role = OWN
    s.quad(p(k + 1, 1, 0.06), p(k, 1, 0.06), p(k, 0.82, 0.14), p(k + 1, 0.82, 0.14), by(IRON, k < 2 ? 2.6 : 1.3), by(IRON, k < 2 ? 3 : 1.6))
    if (!Shape.lean) s.quad(p(k + 1, 1, -0.02), p(k, 1, -0.02), p(k, 1, 0.06), p(k + 1, 1, 0.06), IRON)
    s.role = CLOTH
    s.quad(p(k + 1, 0.82, 0.14), p(k, 0.82, 0.14), mid, mid, g([1.02, 0.86, 0.66, 0.58, 0.74, 0.94][k]!))
  }
  s.role = OWN
  stud(s, mid[0], mid[1], mid[2] - 0.05 * r, 0.24 * r, GOLD)
}

// ─── Walls ───────────────────────────────────────────────────────────────────

/** The wall itself, as in the plain kit: its painted front, a dark back, thin ends. */
export const wall = (patch: Patch, low: boolean, seed: number, clear = 0, own: RGB | null = null): Shape => {
  // (A side's cornice ends lower: its wall reaches down to the one beneath, or one looks in between the storeys.)
  const s = new Shape(), top = 3.5, e = 0.03, y0 = low ? -0.06 : 0
  s.role = own ? OWN : STONE
  s.quad([-H, y0, 0], [H, y0, 0], [H, top, 0], [-H, top, 0], own ? by(own, 0.78) : g(0.8), own ? by(own, 1.06) : g(1.1), patch)
  s.role = TRIM
  s.quad([H, 0, -THICK], [-H, 0, -THICK], [-H, U, -THICK], [H, U, -THICK], g(0.18), g(0.26))
  s.quad([H - e, 0, 0], [H - e, 0, -THICK], [H - e, top, -THICK], [H - e, top, 0], g(0.45))
  s.quad([-H + e, 0, -THICK], [-H + e, 0, 0], [-H + e, top, 0], [-H + e, top, -THICK], g(0.5))
  const f = low ? 0.06 : e
  s.quad([-H, f, -THICK], [H, f, -THICK], [H, f, 0], [-H, f, 0], g(0.35))
  if (own || Shape.lean) return s
  // Some stones stand proud of it, never where a window sits
  const rng = mulberry32(seed)
  STONES.forEach((b, k) => {
    if (b.ledge || rng() > 0.4 || Math.abs(b.x) - b.w / 2 < clear) return
    // (No two in one plane, and none reaches the neighbour's wall)
    const w = b.w - 0.1, x = Math.max(-H + w / 2 + 0.06, Math.min(H - w / 2 - 0.06, b.x))
    slab(s, x, b.y, 0, w, b.h - 0.1, 0.085 + 0.0035 * k + (low ? 0.0017 : 0), g(0.94 + rng() * 0.14), { b: 0.075, seed: seed * 31 + k + 1 })
  })
  return s
}
/** What ends a storey: a cornice, light on its upper edge, dark beneath, on corbels. */
export const ledge = (s: Shape, low: boolean, own: RGB | null = null, corbels = true): Shape => {
  const y0 = 3.5 - (low ? 0.02 : 0), y3 = 4 - (low ? 0.06 : 0), y1 = y0 + 0.17, y2 = y3 - 0.1, z = LEDGE, c = own ?? g(1)
  s.role = own ? OWN : TRIM
  // (From the wall's own face: no slit to look through from below)
  s.quad([-H, y0, 0], [H, y0, 0], [H, y1, z], [-H, y1, z], by(c, 0.3), by(c, 0.42))
  s.quad([-H, y1, z], [H, y1, z], [H, y2, z], [-H, y2, z], by(c, 0.74), by(c, 0.98))
  s.quad([-H, y2, z], [H, y2, z], [H, y3, z - 0.1], [-H, y3, z - 0.1], by(c, 1.3))
  s.quad([-H, y3, z - 0.1], [H, y3, z - 0.1], [H, y3, -THICK], [-H, y3, -THICK], by(c, 0.92))
  if (corbels && !Shape.lean) for (const x of [-1.5, -0.5, 0.5, 1.5]) slab(s, x, y0 - 0.13, 0, 0.34, 0.34, 0.19, by(c, 0.8), { taper: 0.18, b: 0.05 })
  return s
}
/** Stones round an arch, the middle one the largest. */
const ring = (s: Shape, y: number, r: number, h: number, stones: number, deep: number, seed: number, z = 0): void => {
  for (let k = 0; k < stones; k++) {
    const a = Math.PI * (k + 0.5) / stones, key = k === (stones - 1) / 2, t = h * (key ? 1.35 : 1)
    slab(s, Math.cos(a) * (r + t / 2), y + Math.sin(a) * (r + t / 2), z, Math.PI * (r + h * 0.5) / stones * 0.96, t, deep + (key ? 0.07 : 0.012 * (k % 2)), g(key ? 1.16 : 0.96 + 0.1 * (k % 2)), { turn: a - Math.PI / 2, taper: 0.1, b: 0.06, seed: seed + k })
  }
}
const window = (low: boolean): Shape => {
  const s = ledge(wall(HEWN, low, low ? 12 : 5, 0.95), low), y = 0.98, w = 0.94, h = 0.95
  s.role = OWN
  s.arch(0, y, 0.03, w + 0.12, h, 0, 0, NIGHT)
  // Somebody is at home
  s.quad([-0.42, y + 0.05, 0.045], [0.42, y + 0.05, 0.045], [0.42, y + 0.8, 0.045], [-0.42, y + 0.8, 0.045], GLOW, by(GLOW, 0.12))
  slab(s, 0, y + 0.7, 0.05, 0.11, 1.42, 0.07, OAK)
  for (const t of [0.34, 0.95]) slab(s, 0, y + t, 0.05, w, 0.1, 0.085, OAK_LIGHT)
  s.role = TRIM
  ring(s, y + h, w / 2, 0.27, 5, 0.17, low ? 70 : 40)
  for (const e of [-1, 1]) for (let k = 0; k < 2; k++) slab(s, e * (w / 2 + (k ? 0.13 : 0.18)), y + 0.24 + k * 0.47, 0, k ? 0.27 : 0.37, 0.45, 0.15 + 0.02 * k, g(0.94 + 0.08 * k), { b: 0.055, seed: 9 + k + (e > 0 ? 4 : 0) })
  slab(s, 0, y - 0.12, 0, 1.62, 0.26, 0.34, g(1.02), { b: 0.07, taper: 0.05 })
  // Shutters in the castle's colour; one hangs by a hinge
  for (const e of [-1, 1]) {
    const x = e * 1.17, turn = low && e > 0 ? -0.1 : 0
    s.role = CLOTH
    slab(s, x, y + 0.62 + (turn ? -0.05 : 0), 0.05, 0.5, 1.3, 0.1, g(0.8), { turn, b: 0.04 })
    s.role = OWN
    for (const t of [0.22, 1.0]) slab(s, x - turn * (t - 0.62), y + t + (turn ? -0.05 : 0), 0.15, 0.54, 0.12, 0.05, OAK, { turn, b: 0.025 })
  }
  return s
}
const slit = (low: boolean): Shape => {
  const s = ledge(wall(HEWN, low, low ? 33 : 21, 0.62), low)
  loop(s, 1.75, 1)
  return s
}
/** An arrow loop: a cross cut deep between four big stones. */
const loop = (s: Shape, y: number, k: number): void => {
  s.role = OWN
  s.quad([-0.5 * k, y - 0.98 * k, 0.03], [0.5 * k, y - 0.98 * k, 0.03], [0.5 * k, y + 0.98 * k, 0.03], [-0.5 * k, y + 0.98 * k, 0.03], NIGHT)
  s.role = TRIM
  for (const e of [-1, 1]) {
    slab(s, e * 0.34 * k, y - 0.44 * k, 0.02, 0.46 * k, 1.02 * k, 0.17, g(1), { b: 0.09, seed: 3 + e })
    slab(s, e * 0.34 * k, y + 0.63 * k, 0.02, 0.46 * k, 0.66 * k, 0.185, g(1.08), { b: 0.09, seed: 7 + e })
  }
}
/** Cream plaster in planes between beams as thick as an arm, on a foot of oak. */
const plaster = (low: boolean): Shape => {
  const s = wall(DAUB, low, 1, 0, CREAM), d = low ? 0.02 : 0
  const beam = (x: number, y: number, w: number, h: number, z: number, turn = 0, c = OAK, taper = 0): void => slab(s, x, y, 0, w, h, z, c, { turn, taper, b: 0.045 })
  beam(0, 0.19 + d, U - 0.02, 0.34, 0.2, 0, OAK_DARK)
  for (const e of [-1, 1]) {
    beam(e * (H - 0.21), 1.92, 0.36, low ? 3.05 : 3.12, 0.17, 0, OAK, -0.1)
    beam(e * 0.76, 1.92, 0.24, 3.1, 0.12)
    beam(e * 1.27, 0.86, 1.15, 0.22, 0.09, e * -0.8, OAK_LIGHT)
    beam(e * 1.27, 2.86, 1.15, 0.22, 0.095, e * 0.8, OAK_LIGHT)
  }
  beam(0, 1.08, 1.7, 0.24, 0.15); beam(0, 2.46, 1.7, 0.22, 0.145)
  s.role = OWN
  s.quad([-0.62, 1.2, 0.03], [0.62, 1.2, 0.03], [0.62, 2.35, 0.03], [-0.62, 2.35, 0.03], NIGHT)
  s.quad([-0.5, 1.22, 0.045], [0.5, 1.22, 0.045], [0.5, 1.95, 0.045], [-0.5, 1.95, 0.045], GLOW, by(GLOW, 0.12))
  slab(s, 0, 1.77, 0.05, 0.1, 1.14, 0.06, OAK); slab(s, 0, 1.8, 0.05, 1.24, 0.09, 0.075, OAK_LIGHT)
  for (const e of [-1, 1]) {
    s.role = CLOTH
    slab(s, e * 0.98, 1.77 - (e > 0 ? 0.05 : 0), 0.13, 0.52, 1.16, 0.1, g(0.94), { turn: e > 0 ? -0.08 : 0, b: 0.04 })
    s.role = OWN
    for (const y of [1.42, 2.1]) slab(s, e * 0.98, y - (e > 0 ? 0.05 : 0), 0.23, 0.55, 0.11, 0.05, OAK_DARK, { turn: e > 0 ? -0.08 : 0, b: 0.025 })
  }
  ledge(s, low, OAK, false)
  if (!Shape.lean) for (let n = 0; n < 4; n++) slab(s, -1.5 + n, 3.73 - d, LEDGE, 0.28, 0.27, 0.16, OAK_LIGHT, { b: 0.06 })
  return s
}
/** Rough stone; `iron`: belted and studded like a dwarf's bracer, where it is hardest to break. */
const rock = (low: boolean, iron: boolean, blind = false): Shape => {
  const s = ledge(wall(ROUGH, low, low ? 52 : 47, 0.62), low, iron ? IRON : null, !iron), d = low ? 0.03 : 0
  if (!blind) loop(s, iron ? 2.2 : 1.85, iron ? 0.92 : 0.94)
  if (!iron) return s
  s.role = OWN
  // Oak behind it, a belt of iron over it, a light line where the belt turns up
  const y = 0.6 - d, out = 0.13 - d * 0.3
  slab(s, 0, y, 0, U - 0.004, 0.78, out, OAK, { b: 0.03 })
  slab(s, 0, y, out - 0.01, U - 0.002, 0.5, 0.13, IRON, { b: 0.07, foot: 0.8 })
  for (let n = 0; n < 3; n++) stud(s, -1.33 + n * 1.33, y, out + 0.12, 0.17)
  for (const e of [-1, 1]) {
    slab(s, e * 1.42, 2.2, 0, 0.5, 2.42, 0.15, OAK, { b: 0.05, taper: -0.06 })
    slab(s, e * 1.42, 2.95, 0.14, 0.62, 0.36, 0.1, IRON, { b: 0.05 })
    stud(s, e * 1.42, 2.95, 0.24, 0.12)
  }
  return s
}
/** Two bone horns, as on a dwarf's helmet. */
const horn = (s: Shape, x: number, y: number, z: number, e: number): void => {
  const line = [[0, 0, 0.24], [0.42, 0.04, 0.21], [0.76, 0.28, 0.15], [0.92, 0.66, 0.08], [0.9, 0.98, 0]] as const
  const p = (k: number, q: number): RGB => {
    const [a, b, r] = line[k]!, t = q / 5 * Math.PI * 2, bend = k * 0.36
    return [x + e * (a - Math.sin(t) * r * Math.sin(bend)), y + b + Math.sin(t) * r * Math.cos(bend), z + Math.cos(t) * r]
  }
  for (let k = 0; k < 4; k++) for (let q = 0; q < 5; q++) {
    const v = lit(Math.sin((q + 0.5) / 5 * Math.PI * 2)) * (0.72 + 0.12 * k), c = by(BONE, v), t = by(BONE, v * 1.1)
    if (e > 0) s.quad(p(k, q), p(k + 1, q), p(k + 1, q + 1), p(k, q + 1), c, t); else s.quad(p(k + 1, q), p(k, q), p(k, q + 1), p(k + 1, q + 1), c, t)
  }
  // The iron cuff it sits in
  slab(s, x + e * 0.02, y, z - 0.2, 0.2, 0.6, 0.46, IRON, { b: 0.06 })
}
const gate = (): Shape => {
  const s = wall(HEWN, false, 61, 1.62)
  s.role = OWN
  s.arch(0, 0.04, 0.03, 2.5, 1.45, 0, 0, NIGHT)
  // Two leaves of oak, a crack of light between them
  for (const e of [-1, 1]) for (let k = 0; k < 2; k++) slab(s, e * (0.31 + k * 0.56), 1.06 + (k ? 0 : 0.13), 0.04, 0.53, k ? 2.0 : 2.26, 0.12 + 0.008 * k, k ? OAK : OAK_LIGHT, { b: 0.05, seed: 5 + k + e })
  for (const [k, y] of [0.55, 1.6].entries()) {
    for (const e of [-1, 1]) {
      slab(s, e * 0.6, y, 0.16, 1.04, 0.26, 0.09, IRON, { b: 0.05, taper: 0 })
      for (const x of [0.28, 0.9]) stud(s, e * x, y, 0.25, 0.1)
    }
    if (k) for (const e of [-1, 1]) stud(s, e * 0.17, 1.12, 0.17, 0.13, GOLD)
  }
  s.role = TRIM
  ring(s, 1.49, 1.2, 0.46, 7, 0.36, 90)
  for (const e of [-1, 1]) for (let k = 0; k < 3; k++) slab(s, e * (1.43 + (k % 2 ? 0 : 0.07)), 0.26 + k * 0.48, 0, k % 2 ? 0.46 : 0.6, 0.46, 0.34 + 0.02 * (k % 2), g(0.9 + 0.07 * k), { b: 0.08, seed: 13 + k + e })
  s.role = OWN
  if (!Shape.lean) for (const e of [-1, 1]) horn(s, e * 0.36, 3.02, 0.5, e)
  return ledge(s, false, null, false)
}
/** The fort's gun port: a hatch of oak held open over a dark mouth. */
const port = (): Shape => {
  const s = ledge(wall(ROUGH, false, 77, 0.95), false)
  s.role = OWN
  s.quad([-0.62, 1.02, 0.03], [0.62, 1.02, 0.03], [0.62, 2.1, 0.03], [-0.62, 2.1, 0.03], NIGHT)
  for (const e of [-1, 1]) slab(s, e * 0.72, 1.56, 0, 0.26, 1.3, 0.16, OAK, { b: 0.05 })
  slab(s, 0, 0.94, 0, 1.76, 0.26, 0.24, OAK_LIGHT, { b: 0.06 }); slab(s, 0, 2.2, 0, 1.8, 0.28, 0.2, OAK_DARK, { b: 0.06 })
  // The hatch leans out
  const a: RGB = [-0.68, 2.16, 0.22], b: RGB = [0.68, 2.16, 0.22], c: RGB = [0.6, 1.72, 0.82], d: RGB = [-0.6, 1.72, 0.82]
  s.quad(d, c, b, a, by(OAK_LIGHT, 1.05), by(OAK_LIGHT, 1.35), PLANKS)
  s.quad(c, d, [a[0], a[1] - 0.1, a[2]], [b[0], b[1] - 0.1, b[2]], by(OAK_DARK, 0.7))
  s.quad([-0.6, 1.62, 0.82], [0.6, 1.62, 0.82], c, d, by(IRON, 1.6), by(IRON, 2.2))
  return s
}

// ─── What stands on a wall ───────────────────────────────────────────────────

const OUT = 0.34
export const parapet = (s: Shape, d: number, own = false): void => {
  const c = own ? OAK : g(1)
  s.role = own ? OWN : TRIM
  const z = (OUT - 0.3) / 2, t = (OUT + 0.3) / 2
  // Its foot swells out over the wall, on corbels
  s.quad([-H, -0.62 - d, 0.28], [H, -0.62 - d, 0.28], [H, -0.22 - d, z + t], [-H, -0.22 - d, z + t], by(c, 0.34), by(c, 0.6))
  s.quad([-H, -0.22 - d, z + t], [H, -0.22 - d, z + t], [H, -0.06 - d, z + t], [-H, -0.06 - d, z + t], by(c, 0.95), by(c, 1.12))
  s.quad([-H, -0.06 - d, z + t], [H, -0.06 - d, z + t], [H, 0.02 - d, z + t - 0.06], [-H, 0.02 - d, z + t - 0.06], by(c, 1.32))
  s.quad([H, -0.02 - d, z - t], [-H, -0.02 - d, z - t], [-H, 0.0 - d, z - t], [H, 0.0 - d, z - t], by(c, 0.5))
}
/** The wall of a battlement, its stones as painted as the wall's below. */
export const breast = (s: Shape, d: number, z: number, deep: number): void => {
  const y0 = -0.02 - d, y1 = 0.78 - d, f = z + deep / 2, b = z - deep / 2
  s.role = STONE
  s.quad([-H, y0, f], [H, y0, f], [H, y1, f], [-H, y1, f], g(0.94), g(1.14), Shape.lean ? BIG_ROW : ROW)
  s.quad([H, y0, b], [-H, y0, b], [-H, y1, b], [H, y1, b], g(0.6), g(0.84), Shape.lean ? BIG_ROW : ROW)
  s.role = TRIM
  s.quad([-H, y1, f], [H, y1, f], [H, y1, b], [-H, y1, b], g(1.26))
}
const battlement = (low: boolean): Shape => {
  const s = new Shape(), d = low ? 0.03 : 0, z = (OUT - 0.24) / 2, deep = OUT + 0.24
  parapet(s, d)
  breast(s, d, z - 0.01, deep - 0.06)
  // Three merlons, each its own height, wider at the foot, under a cap that sheds the rain
  const tall = low ? [0.56, 0.66, 0.6] : [0.64, 0.56, 0.68]
  for (let k = 0; k < 3; k++) {
    const x = -1.34 + k * 1.34, y = 0.76 - d, h = tall[k]!, w = 0.86 - 0.03 * k
    block(s, x, y, z, w, deep + 0.02 + 0.004 * k, y + h, w - 0.08, deep - 0.05, g(1), 0.8, 1.08, 1, 'u')
    block(s, x, y + h, z, w - 0.08, deep - 0.05, y + h + 0.2, w - 0.4, 0.16, g(1), 1.26, 1.34, 1.38)
  }
  return s
}
const corner = (own: boolean): Shape => {
  const s = new Shape(), c = own ? OAK : g(1), x = 0.13
  s.role = own ? OWN : TRIM
  block(s, x, -0.68, x, 0.34, 0.34, -0.17, 0.53, 0.53, c, 0.4, 0.8, 1.1)
  block(s, x, -0.171, x, 0.53, 0.53, 0.96, 0.47, 0.47, c, 0.76, 1.06, 1, 'u')
  block(s, x, 0.96, x, 0.47, 0.47, 1.22, 0.12, 0.12, c, 1.24, 1.32, 1.38)
  return s
}
/** Merlons with two horns. */
const swallow = (low: boolean): Shape => {
  const s = new Shape(), d = low ? 0.03 : 0, z = (OUT - 0.24) / 2, t = (OUT + 0.2) / 2, y = 0.76 - d
  parapet(s, d)
  breast(s, d, z - 0.01, 2 * t - 0.02)
  for (const m of [-1.34, 0, 1.34]) for (const e of [-1, 1]) {
    // A horn: broad at its foot, high on its outer side, leaning out
    const foot = m + e * 0.02, side = m + e * 0.42, tip = m + e * 0.5, lo = y + 0.3, hi = y + 0.92 + (m === 0 ? 0.1 : 0)
    const f: RGB[] = [[foot, y, z + t], [side, y, z + t], [tip, hi, z + t - 0.07], [m + e * 0.24, hi - 0.14, z + t - 0.07], [foot, lo, z + t - 0.02]]
    const b = f.map((p): RGB => [p[0], p[1], 2 * z - p[2]])
    const face = (a: RGB, c: RGB, q: RGB, r: RGB, lo2: number, hi2: number): void => { if (e > 0) s.quad(a, c, q, r, g(lo2), g(hi2)); else s.quad(c, a, r, q, g(lo2), g(hi2)) }
    face(f[0]!, f[1]!, f[2]!, f[3]!, 0.8, 1.12); face(f[0]!, f[3]!, f[4]!, f[4]!, 0.86, 1)
    face(b[1]!, b[0]!, b[3]!, b[2]!, 0.6, 0.8); face(b[3]!, b[0]!, b[4]!, b[4]!, 0.6, 0.7)
    face(f[1]!, b[1]!, b[2]!, f[2]!, 0.72, 0.95)
    face(f[4]!, f[3]!, b[3]!, b[4]!, 1.2, 1.3); face(f[3]!, f[2]!, b[2]!, b[3]!, 1.36, 1.36)
  }
  return s
}
/** A breastwork of split logs with points, an iron strap, and the garrison's shields on it. */
const hoard = (low: boolean): Shape => {
  const s = new Shape(), d = low ? 0.03 : 0
  parapet(s, d, true)
  for (let n = 0; n < 7; n++) {
    const x = -1.71 + n * 0.57, v = 0.85 + 0.3 * ((n * 5) % 3) / 2, h = 1.06 + 0.12 * ((n * 7) % 3), c = by(n % 2 ? OAK : OAK_LIGHT, v)
    block(s, x, -0.04 - d, 0.17, 0.53, 0.28 + 0.01 * n, h, 0.49, 0.24 + 0.01 * n, c, 0.7, 1, 1, 'u')
    block(s, x, h, 0.17, 0.49, 0.24 + 0.01 * n, h + 0.4, 0.05, 0.05, c, 1.1, 1.3, 1.5)
  }
  s.role = OWN
  slab(s, 0, 0.72 - d, 0.32, U - 0.06, 0.2, 0.09, IRON, { b: 0.05 })
  if (!low) { shield(s, -0.98, 0.5, 0.42, 0.42); shield(s, 0.98, 0.44, 0.42, 0.42) } else shield(s, 0, 0.5, 0.42, 0.42)
  return s
}
/** A flag that hangs in folds, its hem torn. */
const pennant = (): Shape => {
  const s = new Shape(), z = 0.52
  s.role = OWN
  block(s, 0, -0.07, z, 1.12, 0.13, 0.07, 1.12, 0.11, OAK_LIGHT)
  for (const e of [-1, 1]) block(s, e * 0.59, -0.1, z, 0.1, 0.18, 0.1, 0.1, 0.18, GOLD)
  const xs = [-0.46, -0.24, -0.02, 0.22, 0.46], fold = [0.02, 0.13, 0.01, 0.12, 0.03], hem = [-1.42, -1.86, -1.52, -1.98, -1.36]
  const p = (k: number, y: number, t: number): RGB => [xs[k]! * (1 + 0.06 * t), y, z + fold[k]! * (0.35 + 0.8 * t)]
  for (let k = 0; k < 4; k++) {
    const v = k % 2 ? 0.68 : 1.02
    const a = p(k, -0.06, 0), b = p(k + 1, -0.06, 0), c = p(k + 1, -0.95, 0.6), e = p(k, -0.95, 0.6), f = p(k + 1, hem[k + 1]!, 1), h = p(k, hem[k]!, 1)
    const c2 = p(k + 1, -1.12, 0.7), e2 = p(k, -1.12, 0.7), back = (q: RGB): RGB => [q[0], q[1], q[2] - 0.04]
    s.role = CLOTH
    s.quad(e, c, b, a, g(v * 0.92), g(v * 1.1)); s.quad(h, f, c2, e2, g(v * 0.62), g(v * 0.82))
    s.quad(back(f), back(h), back(a), back(b), g(0.4), g(0.6))
    s.role = OWN
    s.quad(e2, c2, c, e, by(GOLD, v * 0.8))
  }
  return s
}
/** Stakes against whoever comes to the wall. */
const spike = (): Shape => {
  const s = new Shape()
  s.role = OWN
  for (const [x, l, lean] of [[-0.2, 1.75, -0.14], [0.2, 2.1, 0.1]] as const) {
    const p = (k: number, t: number, r: number): RGB => {
      const a = k / 5 * Math.PI * 2
      return [x + lean * t + Math.sin(a) * r, t * l, 0.45 + t * 0.75 + Math.cos(a) * r]
    }
    for (let k = 0; k < 5; k++) {
      const v = 0.8 + 0.35 * Math.cos((k + 0.5) / 5 * Math.PI * 2)
      s.quad(p(k, 0, 0.19), p(k + 1, 0, 0.19), p(k + 1, 0.78, 0.16), p(k, 0.78, 0.16), by(OAK, v * 0.7), by(OAK, v * 1.15))
      s.quad(p(k, 0.78, 0.16), p(k + 1, 0.78, 0.16), p(0, 1, 0), p(0, 1, 0), by(OAK_LIGHT, v * 1.3), by(OAK_LIGHT, v * 1.7))
    }
  }
  slab(s, 0, 0.72, 0.8, 0.78, 0.16, 0.14, by(OAK_LIGHT, 0.8), { turn: 0.06, b: 0.03 })
  return s
}
const buttress = (): Shape => {
  const s = new Shape()
  s.role = TRIM
  // Three steps, each narrower than the one it stands on
  block(s, 0, 0, 0.5, 1.12, 1.3, 1.0, 0.98, 1.02, g(1), 0.62, 0.95, 1.26, 'b')
  block(s, 0, 0.98, 0.34, 0.9, 0.92, 2.1, 0.78, 0.6, g(1), 0.72, 1.0, 1.28, 'b')
  block(s, 0, 2.08, 0.2, 0.96, 0.62, 2.28, 0.92, 0.58, g(1), 0.8, 1.08, 1, 'bu')
  block(s, 0, 2.28, 0.2, 0.92, 0.58, 2.8, 0.7, 0.1, g(1), 1.2, 1.32, 1.36, 'b')
  return s
}
/** Big stones that hold a building's corner, long and short in turn. */
const quoins = (): Shape => {
  const s = new Shape()
  s.role = TRIM
  let y = 0.05
  for (let k = 0; k < 4; k++) {
    const h = TALL[k]! - 0.09, long = k % 2 ? 0.5 : 0.82, wide = k % 2 ? 0.82 : 0.5, out = 0.135 + 0.006 * k
    block(s, out - long / 2, y, out - wide / 2, long, wide, y + h - 0.08, long - 0.015, wide - 0.015, g(0.96 + 0.05 * (k % 3)), 0.74, 1.04, 1, 'ulb')
    block(s, out - long / 2, y + h - 0.08, out - wide / 2, long - 0.015, wide - 0.015, y + h, long - 0.13, wide - 0.13, g(1), 1.24, 1.3, 1.1, 'lb')
    y += h + 0.09
  }
  // And the cornice's corner
  block(s, LEDGE / 2, 3.53, LEDGE / 2, LEDGE - 0.08, LEDGE - 0.08, 3.7, LEDGE + 0.03, LEDGE + 0.03, g(1), 0.36, 0.7, 1, 'ulb')
  block(s, LEDGE / 2, 3.7, LEDGE / 2, LEDGE + 0.03, LEDGE + 0.03, 3.92, LEDGE - 0.02, LEDGE - 0.02, g(1), 0.8, 1.05, 1.28, 'lb')
  return s
}
const vault = (): Shape => {
  const s = new Shape()
  s.role = OWN
  for (let n = 0; n < 5; n++) s.box(0, -0.1 - 0.003 * n, -1.58 + n * 0.79, 3.96, 0.16, 0.74, by(n % 2 ? OAK : OAK_LIGHT, 1.1))
  for (const z of [-1.5, 0, 1.5]) s.box(0, -0.43, z, 3.98, 0.42, 0.46, OAK_DARK, 'lr')
  return s
}
const floor = (): Shape => {
  const s = new Shape()
  s.role = STONE
  s.quad([-H, 0.05, H], [H, 0.05, H], [H, 0.05, -H], [-H, 0.05, -H], g(1.0), g(0.86), HEWN)
  return s
}

// ─── Roofs ───────────────────────────────────────────────────────────────────

const finial = (s: Shape, y: number): Shape => {
  s.role = OWN
  block(s, 0, y - 0.22, 0, 0.42, 0.42, y + 0.02, 0.26, 0.26, IRON, 1.2, 1.8, 2)
  block(s, 0, y, 0, 0.13, 0.13, y + 0.42, 0.1, 0.1, GOLD)
  block(s, 0, y + 0.4, 0, 0.12, 0.12, y + 0.6, 0.4, 0.4, GOLD, 0.7, 0.9, 1); block(s, 0, y + 0.6, 0, 0.4, 0.4, y + 1.0, 0.03, 0.03, GOLD, 1.05, 1.3, 1.3)
  return s
}
/** One shingle: a thick tongue, its foot cut askew, its lower edge dark. */
const tongue = (s: Shape, a: RGB, b: RGB, c: RGB, d: RGB, inA: RGB, inB: RGB, rng: Rng): void => {
  const v = 0.8 + rng() * 0.3
  s.quad(a, b, c, d, g(v * 1.08), g(v * 0.66))
  s.quad(b, a, inA, inB, g(0.3))
}
const cone8 = (s: Shape, sides: number, line: readonly (readonly [number, number])[], seed: number, inner: number): void => {
  const rng = mulberry32(seed)
  const p = (k: number, r: number, y: number): RGB => [Math.sin(k / sides * Math.PI * 2) * r, y, Math.cos(k / sides * Math.PI * 2) * r]
  s.role = OWN
  for (let k = 0; k < sides; k++) {
    const [r, y] = line[0]!
    s.quad(p(k + 1, r - 0.05, y + 0.03), p(k, r - 0.05, y + 0.03), p(k, inner, y + 0.03), p(k + 1, inner, y + 0.03), OAK_DARK)
  }
  s.role = CLOTH
  for (let n = 0; n < line.length - 1; n++) {
    const [r0, y0] = line[n]!, [r1, y1] = line[n + 1]!, off = n % 2 ? 0.5 : 0
    for (let k = 0; k < sides; k++) {
      const a = k + off, b = a + 1, lap = r0 + 0.15, da = rng() * 0.16, db = rng() * 0.16
      tongue(s, p(a + 0.03, lap, y0 - 0.06 - da), p(b - 0.03, lap, y0 - 0.06 - db), p(b, r1, y1), p(a, r1, y1), p(a, r0 - 0.06, y0 + 0.02), p(b, r0 - 0.06, y0 + 0.02), rng)
    }
  }
}
/** A round room under a round roof: plaster between posts that lean out, on brackets. */
const drum = (s: Shape, sides: number, r: number, high: number): void => {
  s.role = OWN
  const p = (k: number, q: number, y: number): RGB => [Math.sin(k / sides * Math.PI * 2) * q, y, Math.cos(k / sides * Math.PI * 2) * q]
  for (let k = 0; k < sides; k++) {
    const a = k - 0.5, b = k + 0.5
    s.quad(p(a, r - 0.08, 0.1), p(b, r - 0.08, 0.1), p(b, r + 0.04, high), p(a, r + 0.04, high), by(CREAM, 0.72), by(CREAM, 0.98))
    const q = r * Math.cos(Math.PI / sides), turn = k / sides * Math.PI * 2, w = r * Math.tan(Math.PI / sides) * Math.cos(Math.PI / sides)
    const to = (x: number, y: number, z: number): RGB => { const o = q + z - 0.08 + 0.12 * y / high; return [Math.cos(turn) * x + Math.sin(turn) * o, y, Math.cos(turn) * o - Math.sin(turn) * x] }
    const flat = (x0: number, x1: number, y0: number, y1: number, z: number, c: RGB): void => { s.quad(to(x0, y0, z), to(x1, y0, z), to(x1, y1, z), to(x0, y1, z), by(c, 0.85), by(c, 1.1)) }
    if (k % 2 === 0) {
      flat(-0.36, 0.36, 0.72, high - 0.32, 0.05, NIGHT); flat(-0.28, 0.28, 0.74, high - 0.8, 0.065, GLOW)
      flat(-0.05, 0.05, 0.72, high - 0.32, 0.085, OAK)
      for (const e of [-1, 1]) flat(e * 0.44 - 0.1, e * 0.44 + 0.1, 0.62, high - 0.22, 0.1, OAK)
      flat(-0.64, 0.64, 0.46, 0.7, 0.14, OAK_LIGHT)
    } else flat(-w * 0.78, w * 0.78, 0.86, 1.12, 0.07, OAK)
    flat(w - 0.18, w + 0.02, 0.12, high, 0.09, OAK_DARK)
  }
  s.box(0, 0.09, 0, 4.7, 0.24, 4.7, OAK)
}
const cone = (): Shape => {
  const s = new Shape()
  drum(s, 8, 2.05, 1.9)
  const foot = 1.86, high = 5.5, rows = 5
  cone8(s, 9, Array.from({ length: rows + 1 }, (_, n) => { const k = n / rows; return [2.85 * (1 - k) * (1 - 0.62 * k * (1 - k)) + 0.04, foot + high * k] as const }), 9, 1.6)
  return finial(s, foot + high)
}
const dome = (): Shape => {
  const s = new Shape(), y = 1.46
  drum(s, 8, 1.95, 1.5)
  cone8(s, 10, [[2.05, y], [2.55, y + 0.75], [2.55, y + 1.6], [2.1, y + 2.45], [1.25, y + 3.2], [0.5, y + 3.9], [0.05, y + 4.6]], 13, 1.5)
  return finial(s, y + 4.6)
}
/** The look-out: a platform on posts under a hipped roof. */
const roof = (): Shape => {
  const s = new Shape(), foot = 2.6, rows = 5, half = 3.2, high = 4.6
  s.role = OWN
  s.box(0, 0.16, 0, 5.2, 0.34, 5.2, OAK)
  for (const x of [-2.25, 2.25]) for (const z of [-2.25, 2.25]) block(s, x, 0.32, z, 0.5, 0.5, 2.62, 0.36, 0.36, OAK_LIGHT, 0.6, 1, 1, 'u')
  for (const z of [-2.3, 2.3]) s.box(0, 1.06, z, 4.1, 0.24, 0.22, OAK, 'lr')
  for (const x of [-2.3, 2.3]) s.box(x, 1.01, 0, 0.22, 0.24, 4.1, OAK, 'fb')
  shield(s, 0, 0.92, 2.42, 0.62)
  s.role = OWN
  s.quad([-half, foot, -half], [half, foot, -half], [half, foot, half], [-half, foot, half], OAK_DARK)
  s.role = CLOTH
  const rng = mulberry32(5)
  for (let r = 0; r < rows; r++) {
    const a = r / rows, b = (r + 1) / rows, y0 = foot + high * a, y1 = foot + high * b
    // (It sags a little half way, as old roofs do.)
    const wide = (k: number): number => half * (1 - k) * (1 - 0.35 * k * (1 - k))
    const w0 = wide(a) + 0.18, w1 = wide(b) + 0.01, n = Math.max(1, Math.round((1 - a) * 5))
    for (let q = 0; q < 4; q++) {
      const c = Math.round(Math.cos(q * Math.PI / 2)), si = Math.round(Math.sin(q * Math.PI / 2))
      const put = (x: number, y: number, z: number): RGB => [x * c + z * si, y, z * c - x * si]
      for (let k = 0; k < n; k++) {
        const x0 = -w0 + 2 * w0 * k / n, x1 = -w0 + 2 * w0 * (k + 1) / n, t0 = -w1 + 2 * w1 * k / n, t1 = -w1 + 2 * w1 * (k + 1) / n
        tongue(s, put(x0 + 0.02, y0 - rng() * 0.18, w0), put(x1 - 0.02, y0 - rng() * 0.18, w0), put(t1, y1, w1), put(t0, y1, w1), put(x0, y0 + 0.03, w0 - 0.22), put(x1, y0 + 0.03, w0 - 0.22), rng)
      }
    }
  }
  return finial(s, foot + high)
}
const gable = (): Shape => {
  const s = new Shape(), w = 2.45, foot = 0.95, high = 3.5, d = 1.985
  s.role = OWN
  s.box(0, 0.08, 0, 4.5, 0.24, 2 * d - 0.02, OAK, 'fb')
  for (const x of [-1, 1]) s.box(x * 2.02, 0.56, 0, 0.12, 0.74, 2 * d - 0.06, CREAM, 'ud')
  for (const f of [1, -1]) {
    const z = f * (d - 0.2)
    const face = (a: RGB, b: RGB, c: RGB, e: RGB, col: RGB, top: RGB): void => { if (f > 0) s.quad(a, b, c, e, col, top); else s.quad(b, a, e, c, col, top) }
    face([-2.0, 0.2, z], [2.0, 0.2, z], [2.0, foot + 0.3, z], [-2.0, foot + 0.3, z], by(CREAM, 0.72), by(CREAM, 0.9))
    face([-1.95, foot + 0.3, z], [1.95, foot + 0.3, z], [0, foot + high - 0.25, z], [0, foot + high - 0.25, z], by(CREAM, 0.9), by(CREAM, 1.05))
    const o = z + f * 0.07
    s.box(0, 1.25, o, 4.0, 0.3, 0.16, OAK); s.box(0, 2.65, o + f * 0.02, 0.28, 2.5, 0.16, OAK_LIGHT)
    for (const e of [-1, 1]) s.box(e * 0.8, 1.86, o - f * 0.01, 1.5, 0.22, 0.14, OAK, '', e * -0.72)
  }
  s.role = CLOTH
  const rng = mulberry32(21), rows = 4, cols = 3
  for (const x of [-1, 1]) for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const a = r / rows, b = (r + 1) / rows, v = 0.8 + rng() * 0.3
    const x0 = w * (1 - a) + 0.17, x1 = w * (1 - b), y0 = foot + high * a - 0.16, y1 = foot + high * b, z0 = -d + 2 * d * c / cols, z1 = -d + 2 * d * (c + 1) / cols
    const e0 = c ? rng() * 0.14 : 0, e1 = c < cols - 1 ? rng() * 0.14 : 0
    const q: [RGB, RGB, RGB, RGB] = [[x * x0, y0 - e1, z1], [x * x0, y0 - e0, z0], [x * x1, y1, z0], [x * x1, y1, z1]], u: [RGB, RGB] = [[x * (x0 - 0.2), y0 + 0.1, z1], [x * (x0 - 0.2), y0 + 0.1, z0]]
    if (x > 0) { s.quad(q[0], q[1], q[2], q[3], g(v * 1.08), g(v * 0.7)); s.quad(q[1], q[0], u[0], u[1], g(0.3)) } else { s.quad(q[1], q[0], q[3], q[2], g(v * 1.08), g(v * 0.7)); s.quad(q[0], q[1], u[1], u[0], g(0.3)) }
  }
  s.role = OWN
  for (const x of [-1, 1]) {
    const q: [RGB, RGB, RGB, RGB] = [[x * (w + 0.04), foot - 0.2, -d], [x * (w + 0.04), foot - 0.2, d], [x * 0.05, foot + high - 0.25, d], [x * 0.05, foot + high - 0.25, -d]]
    if (x > 0) s.quad(q[0], q[1], q[2], q[3], OAK_DARK); else s.quad(q[1], q[0], q[3], q[2], OAK_DARK)
  }
  s.box(0, foot + high + 0.03, 0, 0.42, 0.26, 2 * d - 0.04, OAK_LIGHT, 'd')
  return s
}
/** One loose stone, a unit box hewn askew. */
const brick = (): Shape => {
  const s = new Shape(), rng = mulberry32(3)
  const c = Array.from({ length: 8 }, (_, k): RGB => [((k & 1) ? 0.5 : -0.5) * (1 - rng() * 0.16), ((k & 2) ? 0.5 : -0.5) * (1 - rng() * 0.14), ((k & 4) ? 0.5 : -0.5) * (1 - rng() * 0.12)])
  for (const [a, b, d, e, lo, hi] of [[4, 5, 7, 6, 0.8, 1.04], [1, 0, 2, 3, 0.66, 0.86], [5, 1, 3, 7, 0.68, 0.9], [0, 4, 6, 2, 0.8, 1.04], [6, 7, 3, 2, 1.24, 1.2], [0, 1, 5, 4, 0.5, 0.5]] as const) s.quad(c[a]!, c[b]!, c[d]!, c[e]!, g(lo), g(hi))
  return s
}

export const PAINTED = {
  face: () => ledge(wall(HEWN, false, 5), false),
  faceSide: () => ledge(wall(HEWN, true, 12), true),
  window: () => window(false),
  windowSide: () => window(true),
  slit: () => slit(false),
  slitSide: () => slit(true),
  plaster: () => plaster(false),
  plasterSide: () => plaster(true),
  rock: () => rock(false, false),
  rockSide: () => rock(true, false),
  iron: () => rock(false, true),
  ironSide: () => rock(true, true),
  blind: () => rock(false, true, true),
  blindSide: () => rock(true, true, true),
  gate,
  stone: () => ledge(wall(ROUGH, false, 77), false),
  stoneSide: () => ledge(wall(ROUGH, true, 78), true),
  port,
  ledgeCorner: quoins,
  top: () => battlement(false),
  topSide: () => battlement(true),
  topCorner: () => corner(false),
  swallow: () => swallow(false),
  swallowSide: () => swallow(true),
  hoard: () => hoard(false),
  hoardSide: () => hoard(true),
  hoardCorner: () => corner(true),
  floor,
  pennant,
  spike,
  buttress,
  vault,
  roof,
  cone,
  dome,
  gable,
  brick
} as const

// ─── The painting ────────────────────────────────────────────────────────────

const INK = '58,38,44'
type Pt = readonly [number, number]
const poly = (c: CanvasRenderingContext2D, p: readonly Pt[], fill: string): void => {
  c.fillStyle = fill
  c.beginPath(); p.forEach(([x, y], k) => k ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); c.fill()
}
const value = (v: number): string => { const l = Math.max(0, Math.min(255, Math.round(255 * v))); return `rgb(${l},${Math.round(l * 0.985)},${Math.round(l * 0.97)})` }
/** Hewn stones: corners knocked off, a face of two or three planes, light above, dark below, the joints nearly black. */
const stones = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, seed: number, rough: number, big: boolean): void => {
  const rng = mulberry32(seed), px = w / U
  c.fillStyle = 'rgb(84,62,70)'
  c.fillRect(x, y, w, h)
  for (const b of big ? BIG_STONES : STONES) {
    if (b.ledge) continue
    const l = x + (b.x - b.w / 2 + H) * px + 3.5, r = x + (b.x + b.w / 2 + H) * px - 3.5, t = y + h - (b.y + b.h / 2) * px + 3.5, u = y + h - (b.y - b.h / 2) * px - 3.5
    const cut = (): number => 5 + rng() * (9 + 10 * rough), j = (): number => (rng() - 0.5) * 5 * rough
    const out: Pt[] = [[l + cut(), t + j()], [r - cut(), t + j()], [r + j(), t + cut()], [r + j(), u - cut()], [r - cut(), u + j()], [l + cut(), u + j()], [l + j(), u - cut()], [l + j(), t + cut()]]
    const mx = (l + r) / 2, my = (t + u) / 2, e = 9 + 4 * rough
    const inn = out.map(([a, q]): Pt => [a + Math.sign(mx - a) * Math.min(e, Math.abs(mx - a)) + (rng() - 0.5) * 3, q + Math.sign(my - q) * Math.min(e, Math.abs(my - q)) + (rng() - 0.5) * 3])
    const v = 0.79 + (rng() - 0.5) * 0.17
    // The bevel all round, brightest on top
    const rim = [0.2, 0.08, -0.12, -0.17, -0.27, -0.12, 0.06, 0.15]
    for (let k = 0; k < 8; k++) poly(c, [out[k]!, out[(k + 1) % 8]!, inn[(k + 1) % 8]!, inn[k]!], value(v + rim[k]!))
    poly(c, inn, value(v))
    // Its face: planes that meet off the middle
    const m: Pt = [mx + (rng() - 0.5) * (r - l) * 0.45, my + (rng() - 0.5) * (u - t) * 0.4]
    poly(c, [inn[7]!, inn[0]!, inn[1]!, m], value(v + 0.055)); poly(c, [inn[3]!, inn[4]!, inn[5]!, m], value(v - 0.055))
    if (rng() < 0.6) poly(c, [inn[1]!, inn[2]!, inn[3]!, m], value(v - 0.025))
    if (rng() < 0.3 + 0.25 * rough) {
      // A crack, light on its lower lip
      const qx = l + (0.25 + rng() * 0.5) * (r - l), a: Pt = [qx, t + 8], b2: Pt = [qx + (rng() - 0.5) * 22, t + 8 + (u - t) * 0.28], d: Pt = [qx + (rng() - 0.5) * 34, t + 8 + (u - t) * 0.5]
      poly(c, [a, [a[0] + 5, a[1]], [b2[0] + 3, b2[1]], d, b2], `rgba(${INK},0.62)`)
      c.strokeStyle = 'rgba(255,250,235,0.5)'; c.lineWidth = 1.6
      c.beginPath(); c.moveTo(a[0] + 6, a[1]); c.lineTo(b2[0] + 4.5, b2[1]); c.lineTo(d[0] + 1.5, d[1]); c.stroke()
    }
  }
  shadeOver(c, x, y, w, h, 0.5, 0.34)
}
/** The dark under the storey's cornice, and what gathers at its foot. */
const shadeOver = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, top: number, foot: number): void => {
  const s = c.createLinearGradient(0, y, 0, y + h)
  s.addColorStop(0, `rgba(${INK},${top})`); s.addColorStop(0.13, `rgba(${INK},${top * 0.18})`); s.addColorStop(0.22, `rgba(${INK},0)`)
  s.addColorStop(0.62, `rgba(${INK},0)`); s.addColorStop(1, `rgba(${INK},${foot})`)
  c.fillStyle = s
  c.fillRect(x, y, w, h)
}
/** Plaster laid on with a trowel: broad planes, a touch off each other; it has come off in a corner. */
const daub = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void => {
  const rng = mulberry32(8), nx = 5, ny = 5
  const p = Array.from({ length: (nx + 1) * (ny + 1) }, (_, k): Pt => {
    const a = k % (nx + 1), b = Math.floor(k / (nx + 1))
    return [x + w * (a + (a > 0 && a < nx ? (rng() - 0.5) * 0.7 : 0)) / nx, y + h * (b + (b > 0 && b < ny ? (rng() - 0.5) * 0.7 : 0)) / ny]
  })
  c.fillStyle = value(0.9); c.fillRect(x, y, w, h)
  for (let b = 0; b < ny; b++) for (let a = 0; a < nx; a++) {
    const k = b * (nx + 1) + a
    poly(c, [p[k]!, p[k + 1]!, p[k + nx + 1]!], value(0.88 + rng() * 0.12)); poly(c, [p[k + 1]!, p[k + nx + 2]!, p[k + nx + 1]!], value(0.86 + rng() * 0.12))
  }
  shadeOver(c, x, y, w, h, 0.42, 0.26)
}
const planks = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void => {
  const rng = mulberry32(14), n = 6
  c.fillStyle = `rgb(${INK})`; c.fillRect(x, y, w, h)
  for (let k = 0; k < n; k++) {
    const l = x + w * k / n + 3, r = x + w * (k + 1) / n - 3, v = 0.76 + rng() * 0.18
    c.fillStyle = value(v); c.fillRect(l, y, r - l, h)
    c.fillStyle = value(v + 0.16); c.fillRect(l, y, 7, h)
    c.fillStyle = value(v - 0.2); c.fillRect(r - 7, y, 7, h)
    // Grain as long wedges
    for (let q = 0; q < 3; q++) { const gx = l + 12 + rng() * (r - l - 28), gy = y + rng() * h * 0.6, gl = h * (0.2 + rng() * 0.3); poly(c, [[gx, gy], [gx + 6, gy + gl * 0.5], [gx + 1, gy + gl]], `rgba(${INK},0.4)`) }
  }
}
export const paintSheet = (c: CanvasRenderingContext2D, big = false): void => {
  const into = (x: number, y: number, draw: () => void): void => {
    c.save()
    // (Drawn a little larger than its place: the smaller sizes of the sheet blend across the edge.)
    c.translate(x + 248, y + 217); c.scale(1.016, 1.018); c.translate(-x - 248, -y - 217)
    c.beginPath(); c.rect(x, y, 496, 434); c.clip()
    draw()
    c.restore()
  }
  into(8, 8, () => stones(c, 8, 8, 496, 434, 11, 0.45, big))
  into(520, 8, () => stones(c, 520, 8, 496, 434, 23, 1, big))
  into(8, 452, () => daub(c, 8, 452, 496, 434))
  into(520, 452, () => planks(c, 520, 452, 496, 434))
}
