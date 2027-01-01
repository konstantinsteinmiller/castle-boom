import { DAUB, HEWN, IRON, OAK, OAK_DARK, OAK_LIGHT, OWN, CLOTH, CREAM, GLOW, GOLD, NIGHT, PLANKS, ROUGH, STONE, TRIM, block, breast, by, ledge, parapet, slab, wall } from './kitPainted'
import { Shape, WOOD, grey as g, type Patch, type RGB } from './shape'
import { U } from './structure'

/**
 * ─── The kit of big bricks ───────────────────────────────────────────────────
 *
 * For weak devices, in place of the painted kit's parts of the same names: five
 * big stones to a wall, plain boxes and planes, no bevels, about a third of the
 * triangles. Seen from the gun it is the same castle, built by somebody with
 * larger hands. (`Shape.lean` is on while these are made.)
 */
const H = U / 2

/** What a window or a loop is: a dark hole, a light in it, a stone over and under it. */
const hole = (s: Shape, y0: number, y1: number, w: number, lit = true): void => {
  s.role = OWN
  s.quad([-w / 2, y0, 0.03], [w / 2, y0, 0.03], [w / 2, y1, 0.03], [-w / 2, y1, 0.03], NIGHT)
  if (lit) s.quad([-w / 2 + 0.08, y0 + 0.05, 0.05], [w / 2 - 0.08, y0 + 0.05, 0.05], [w / 2 - 0.08, y1 - 0.3, 0.05], [-w / 2 + 0.08, y1 - 0.3, 0.05], GLOW, by(GLOW, 0.12))
}
const window = (low: boolean): Shape => {
  const s = ledge(wall(HEWN, low, 1), low)
  hole(s, 0.95, 2.3, 1)
  slab(s, 0, 1.62, 0.05, 0.12, 1.35, 0.03, OAK)
  s.role = TRIM
  slab(s, 0, 2.46, 0, 1.4, 0.34, 0.14, g(1.12), { b: 0 })
  s.box(0, 0.83, 0.1, 1.56, 0.26, 0.24, g(1.05), 'bdlr')
  s.role = CLOTH
  for (const e of [-1, 1]) slab(s, e * 0.84, 1.6, 0.03, 0.58, 1.3, 0.08, g(0.82), { b: 0 })
  return s
}
const slit = (low: boolean): Shape => {
  const s = ledge(wall(HEWN, low, 1), low)
  hole(s, 0.8, 2.75, 0.36, false)
  s.role = TRIM
  for (const e of [-1, 1]) slab(s, e * 0.4, 1.75, 0, 0.4, 2.1, 0.13, g(1.06), { b: 0 })
  return s
}
const plaster = (low: boolean): Shape => {
  const s = wall(DAUB, low, 1, 0, CREAM)
  slab(s, 0, 0.21, 0, U - 0.02, 0.36, 0.2, OAK_DARK, { b: 0 })
  for (const e of [-1, 1]) {
    slab(s, e * (H - 0.22), 1.94, 0, 0.4, 3.08, 0.17, OAK, { b: 0 })
    slab(s, e * 1.16, 1.0, 0, 1.3, 0.24, 0.1, OAK_LIGHT, { turn: e * -0.8, b: 0 })
  }
  hole(s, 1.3, 2.45, 1.05)
  slab(s, 0, 1.87, 0.05, 0.12, 1.15, 0.03, OAK)
  slab(s, 0, 2.6, 0, 1.7, 0.28, 0.13, OAK, { b: 0 }); slab(s, 0, 1.18, 0, 1.7, 0.26, 0.15, OAK, { b: 0 })
  return ledge(s, low, OAK, false)
}
const rock = (low: boolean, iron: boolean, blind = false): Shape => {
  const s = ledge(wall(ROUGH, low, 1), low, iron ? IRON : null, false), d = low ? 0.03 : 0
  if (!blind) hole(s, iron ? 1.5 : 1.0, 2.8, 0.36, false)
  if (!iron) return s
  slab(s, 0, 0.6 - d, 0, U - 0.004, 0.86, 0.13 - d * 0.3, OAK, { b: 0 })
  slab(s, 0, 0.6 - d, 0.12, U - 0.02, 0.54, 0.09, by(IRON, 1.3), { b: 0 })
  for (const e of [-1, 1]) slab(s, e * 1.42, 2.25, 0, 0.5, 2.3, 0.14, by(IRON, 1.1), { b: 0 })
  return s
}
const gate = (): Shape => {
  const s = wall(HEWN, false, 1)
  s.role = OWN
  s.quad([-1.2, 0.04, 0.05], [1.2, 0.04, 0.05], [1.2, 2.1, 0.05], [-1.2, 2.1, 0.05], by(OAK_LIGHT, 0.8), OAK_LIGHT, PLANKS)
  s.quad([-1.2, 2.1, 0.05], [1.2, 2.1, 0.05], [0.7, 2.75, 0.05], [-0.7, 2.75, 0.05], OAK_LIGHT, OAK_LIGHT, PLANKS)
  for (const y of [0.6, 1.7]) slab(s, 0, y, 0.05, 2.3, 0.28, 0.05, by(IRON, 1.3), { b: 0 })
  s.role = TRIM
  for (const e of [-1, 1]) {
    s.box(e * 1.42, 1.06, 0.15, 0.5, 2.0, 0.36, g(0.98), e > 0 ? 'bdr' : 'bdl')
    slab(s, e * 1.06, 2.5, 0, 1.05, 0.44, 0.32, g(1.05), { turn: e * -0.9, b: 0 })
  }
  s.box(0, 2.96, 0.15, 1.1, 0.5, 0.42, g(1.16), 'b')
  return ledge(s, false, null, false)
}
const port = (): Shape => {
  const s = ledge(wall(ROUGH, false, 1), false)
  hole(s, 1.0, 2.1, 1.24, false)
  s.box(0, 0.9, 0.1, 1.76, 0.26, 0.26, OAK_LIGHT, 'bdlr')
  // The hatch leans out
  s.quad([-0.68, 1.72, 0.82], [0.68, 1.72, 0.82], [0.76, 2.24, 0.12], [-0.76, 2.24, 0.12], OAK_LIGHT, by(OAK_LIGHT, 1.35), PLANKS)
  s.quad([0.68, 1.7, 0.82], [-0.68, 1.7, 0.82], [-0.76, 2.2, 0.12], [0.76, 2.2, 0.12], by(OAK_DARK, 0.7))
  return s
}

// ─── What stands on a wall ───────────────────────────────────────────────────

/** Big plain merlons; `tip`: how much of their width is left on top. */
const battlement = (low: boolean, tip: number, high: number): Shape => {
  const s = new Shape(), d = low ? 0.03 : 0, z = 0.05
  parapet(s, d)
  breast(s, d, z - 0.01, 0.52)
  for (const e of [-1, 1]) block(s, e * 0.95, 0.76 - d, z, 1.1, 0.56, 0.76 + high - d, 1.1 * tip, 0.5, g(1), 0.82, 1.1, 1.36)
  return s
}
const hoard = (low: boolean): Shape => {
  const s = new Shape(), d = low ? 0.03 : 0
  parapet(s, d, true)
  s.quad([-H, -0.03 - d, 0.32], [H, -0.03 - d, 0.32], [H, 1.0, 0.32], [-H, 1.0, 0.32], OAK_LIGHT, by(OAK_LIGHT, 1.3), PLANKS)
  s.quad([H, -0.03 - d, 0.04], [-H, -0.03 - d, 0.04], [-H, 1.0, 0.04], [H, 1.0, 0.04], OAK_DARK, OAK, PLANKS)
  for (let n = 0; n < 4; n++) block(s, -1.5 + n, 1.0, 0.18, 0.96, 0.28, 1.5 + 0.1 * (n % 2), 0.1, 0.1, n % 2 ? OAK : OAK_LIGHT, 1.1, 1.5, 1.6, 'u')
  if (!low) {
    s.role = CLOTH
    for (const e of [-1, 1]) {
      s.quad([e * 1 - 0.4, 0.1, 0.4], [e + 0.4, 0.1, 0.4], [e + 0.4, 0.86, 0.4], [e - 0.4, 0.86, 0.4], g(0.7), g(1))
      s.role = OWN; slab(s, e, 0.5, 0.4, 0.26, 0.26, 0.06, GOLD, { b: 0 }); s.role = CLOTH
    }
  }
  return s
}
const corner = (own: boolean): Shape => {
  const s = new Shape(), c = own ? OAK : g(1), x = 0.13
  s.role = own ? OWN : TRIM
  block(s, x, -0.68, x, 0.4, 0.4, 0.98, 0.54, 0.54, c, 0.5, 1.06, 1, 'u')
  block(s, x, 0.98, x, 0.54, 0.54, 1.26, 0.12, 0.12, c, 1.24, 1.32, 1.38)
  return s
}
const pennant = (): Shape => {
  const s = new Shape(), z = 0.52
  s.role = OWN
  s.box(0, 0, z, 1.3, 0.14, 0.14, OAK_LIGHT, 'dlr')
  const p = (x: number, y: number, o: number): RGB => [x, y, z + o]
  s.role = CLOTH
  s.quad(p(-0.48, -0.95, 0.1), p(0.48, -0.95, 0.1), p(0.46, -0.06, 0.02), p(-0.46, -0.06, 0.02), g(0.8), g(1.08))
  s.quad(p(0, -1.75, 0.16), p(0.48, -1.12, 0.12), p(-0.48, -1.12, 0.12), p(-0.48, -1.12, 0.12), g(0.68), g(0.8))
  s.quad(p(0.48, -1.1, 0.06), p(-0.48, -1.1, 0.06), p(-0.46, -0.06, -0.02), p(0.46, -0.06, -0.02), g(0.4), g(0.6))
  s.role = OWN
  s.quad(p(-0.48, -1.12, 0.12), p(0.48, -1.12, 0.12), p(0.48, -0.95, 0.1), p(-0.48, -0.95, 0.1), by(GOLD, 0.85))
  return s
}
const spike = (): Shape => {
  const s = new Shape()
  s.role = OWN
  block(s, -0.18, 0, 0.55, 0.3, 0.3, 1.75, 0.04, 0.04, OAK_LIGHT, 0.6, 1.4, 1, 'bu')
  block(s, 0.24, 0, 0.72, 0.32, 0.32, 2.1, 0.04, 0.04, OAK, 0.6, 1.5, 1, 'bu')
  return s
}
const buttress = (): Shape => {
  const s = new Shape()
  s.role = TRIM
  block(s, 0, 0, 0.5, 1.12, 1.3, 1.5, 0.96, 0.9, g(1), 0.62, 1.0, 1.28, 'b')
  block(s, 0, 1.5, 0.24, 0.9, 0.6, 2.7, 0.7, 0.16, g(1), 0.8, 1.2, 1.3, 'b')
  return s
}
const quoins = (): Shape => {
  const s = new Shape(), x = 0.135 - 0.35
  s.role = TRIM
  block(s, x, 0.05, x, 0.7, 0.7, 3.46, 0.69, 0.69, g(1), 0.74, 1.08, 1, 'ulb')
  block(s, 0.13, 3.53, 0.13, 0.27, 0.27, 3.92, 0.24, 0.24, g(1), 0.6, 1.05, 1.28, 'lb')
  return s
}
const vault = (): Shape => {
  const s = new Shape()
  s.role = OWN
  s.box(0, -0.1, 0, 3.96, 0.16, 3.9, OAK_LIGHT)
  for (const z of [-1.3, 1.3]) s.box(0, -0.4, z, 3.98, 0.44, 0.5, OAK_DARK, 'lru')
  return s
}

// ─── Roofs: big planes, with the sheet's stones for tiles ────────────────────

const finial = (s: Shape, y: number): Shape => {
  s.role = OWN
  block(s, 0, y - 0.2, 0, 0.36, 0.36, y + 0.9, 0.05, 0.05, GOLD, 0.8, 1.3, 1, 'u')
  return s
}
/** A band of flat tiles between two rings. */
const tiled = (s: Shape, sides: number, line: readonly (readonly [number, number])[], inner: number, turn = 0): void => {
  const p = (k: number, r: number, y: number): RGB => { const a = (k / sides + turn) * Math.PI * 2; return [Math.sin(a) * r, y, Math.cos(a) * r] }
  s.role = OWN
  for (let k = 0; k < sides; k++) s.quad(p(k + 1, line[0]![0], line[0]![1]), p(k, line[0]![0], line[0]![1]), p(k, inner, line[0]![1]), p(k + 1, inner, line[0]![1]), OAK_DARK)
  s.role = CLOTH
  for (let n = 0; n < line.length - 1; n++) {
    const [r0, y0] = line[n]!, [r1, y1] = line[n + 1]!
    for (let k = 0; k < sides; k++) {
      // (The tip has no tiles: as dark as they are on the whole)
      const v = (0.94 + 0.16 * (k % 2)) * (r1 > 0.2 ? 1 : 0.76)
      s.quad(p(k, r0, y0), p(k + 1, r0, y0), p(k + 1, r1, y1), p(k, r1, y1), g(v * 0.86), g(v * 1.2), r1 > 0.2 ? HEWN : undefined)
    }
  }
}
const drum = (s: Shape, sides: number, r: number, high: number): void => {
  const p = (k: number, q: number, y: number): RGB => { const a = (k - 0.5) / sides * Math.PI * 2; return [Math.sin(a) * q, y, Math.cos(a) * q] }
  s.role = OWN
  for (let k = 0; k < sides; k++) {
    s.quad(p(k, r, 0.1), p(k + 1, r, 0.1), p(k + 1, r + 0.06, high), p(k, r + 0.06, high), by(CREAM, 0.7), CREAM)
    if (k % 2) continue
    const a = k / sides * Math.PI * 2, q = r * Math.cos(Math.PI / sides) + 0.1
    const to = (x: number, y: number): RGB => [Math.cos(a) * x + Math.sin(a) * q, y, Math.cos(a) * q - Math.sin(a) * x]
    s.quad(to(-0.4, 0.5), to(0.4, 0.5), to(0.4, high - 0.25), to(-0.4, high - 0.25), GLOW, NIGHT)
  }
  s.box(0, 0.09, 0, 4.7, 0.24, 4.7, OAK) // (its underside too: a big one reaches far over the wall)
}
const cone = (): Shape => {
  const s = new Shape()
  drum(s, 6, 2.05, 1.9)
  tiled(s, 6, [[2.85, 1.86], [1.5, 3.9], [0.04, 7.36]], 1.6)
  return finial(s, 7.2)
}
const dome = (): Shape => {
  const s = new Shape()
  drum(s, 6, 1.95, 1.5)
  tiled(s, 8, [[2.1, 1.46], [2.6, 2.7], [1.7, 4.3], [0.05, 6.06]], 1.5)
  return finial(s, 5.9)
}
const roof = (): Shape => {
  const s = new Shape()
  s.role = OWN
  s.box(0, 0.16, 0, 5.2, 0.34, 5.2, OAK)
  for (const x of [-2.2, 2.2]) for (const z of [-2.2, 2.2]) s.box(x, 1.46, z, 0.46, 2.3, 0.46, OAK_LIGHT, 'ud')
  tiled(s, 4, [[4.65, 2.6], [2.35, 4.7], [0.05, 7.2]], 0.01, 0.125)
  return finial(s, 7.1)
}
const gable = (): Shape => {
  const s = new Shape(), w = 2.62, foot = 0.8, top = 4.45, d = 1.985
  s.role = OWN
  s.box(0, 0.08, 0, 4.5, 0.24, 2 * d - 0.02, OAK, 'fbd')
  for (const x of [-1, 1]) s.box(x * 2.02, 0.56, 0, 0.12, 0.74, 2 * d - 0.06, CREAM, 'udfb')
  for (const f of [1, -1]) {
    const z = f * (d - 0.2)
    const face = (a: RGB, b: RGB, c: RGB, e: RGB, lo: RGB, hi: RGB): void => { if (f > 0) s.quad(a, b, c, e, lo, hi); else s.quad(b, a, e, c, lo, hi) }
    face([-2.0, 0.2, z], [2.0, 0.2, z], [2.0, 1.25, z], [-2.0, 1.25, z], by(CREAM, 0.72), by(CREAM, 0.9))
    face([-1.95, 1.25, z], [1.95, 1.25, z], [0, top - 0.25, z], [0, top - 0.25, z], by(CREAM, 0.9), by(CREAM, 1.05))
    const o = z + f * 0.05
    face([-2.0, 1.1, o], [2.0, 1.1, o], [2.0, 1.4, o], [-2.0, 1.4, o], OAK, OAK)
    face([-0.15, 1.4, o], [0.15, 1.4, o], [0.15, 3.9, o], [-0.15, 3.9, o], OAK_LIGHT, OAK_LIGHT)
  }
  for (const x of [-1, 1]) {
    const q: [RGB, RGB, RGB, RGB] = [[x * w, foot, -x * -d], [x * w, foot, -x * d], [0, top, -x * d], [0, top, -x * -d]]
    s.role = CLOTH
    s.quad(q[0], q[1], q[2], q[3], g(0.8), g(1.15), HEWN)
    s.role = OWN
    const down = (p: RGB): RGB => [p[0], p[1] - 0.12, p[2]]
    s.quad(down(q[1]), down(q[0]), down(q[3]), down(q[2]), OAK_DARK)
  }
  s.box(0, top + 0.03, 0, 0.42, 0.26, 2 * d - 0.04, OAK_LIGHT, 'd')
  return s
}

// ─── Inside ──────────────────────────────────────────────────────────────────

/** A cage of four posts and what one sees at a glance: a bed, or stores. */
const room = (store: boolean): Shape => {
  const s = new Shape(), R = 1.3, dark: RGB = [0.3, 0.18, 0.11], pale: RGB = [0.72, 0.52, 0.33]
  for (const x of [-R, R]) for (const z of [-R, R]) s.box(x, 1.94, z, 0.4, 3.8, 0.4, WOOD, 'ud')
  for (const z of [-R, R]) s.box(0, 3.5, z, 2 * R - 0.4, 0.36, 0.32, dark, 'lru')
  s.box(0, 1.9, -R, 3.7, 0.3, 0.2, [0.5, 0.31, 0.19], 'lrud', store ? 0.9 : -0.9)
  s.box(0, 3.86, 0, 3.0, 0.14, 3.0, WOOD)
  if (store) {
    s.box(-0.55, 0.55, -0.4, 0.95, 1.06, 0.95, pale, 'db')
    s.box(0.5, 0.42, 0.2, 0.8, 0.8, 0.8, [0.5, 0.31, 0.19], 'db', 0)
    s.box(-0.5, 1.42, -0.45, 0.66, 0.66, 0.66, [0.76, 0.62, 0.42], 'db')
  } else {
    s.box(-0.2, 0.36, -0.1, 1.24, 0.6, 2.06, [1.02, 0.98, 0.9], 'db')
    s.box(-0.2, 0.5, 0.3, 1.3, 0.4, 1.36, [0.78, 0.16, 0.2], 'db')
    s.box(-0.2, 0.85, -1.05, 1.36, 1.5, 0.14, pale, 'db')
  }
  return s
}

const face = (patch: Patch, low: boolean): Shape => ledge(wall(patch, low, 1), low)
export const BIG = {
  face: () => face(HEWN, false),
  faceSide: () => face(HEWN, true),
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
  stone: () => face(ROUGH, false),
  stoneSide: () => face(ROUGH, true),
  port,
  ledgeCorner: quoins,
  top: () => battlement(false, 0.92, 0.7),
  topSide: () => battlement(true, 0.92, 0.7),
  topCorner: () => corner(false),
  swallow: () => battlement(false, 0.3, 1.0),
  swallowSide: () => battlement(true, 0.3, 1.0),
  hoard: () => hoard(false),
  hoardSide: () => hoard(true),
  hoardCorner: () => corner(true),
  pennant,
  spike,
  buttress,
  vault,
  roof,
  cone,
  dome,
  gable,
  room0: () => room(false),
  room5: () => room(true),
  /** Six planes: no more to a brick than that. */
  brick: (): Shape => { const s = new Shape(); s.role = STONE; return s.box(0, 0, 0, 1, 1, 1, g(1.06), '', 0, 0.8) }
} as const
