import { Box3, BoxGeometry, BufferAttribute, BufferGeometry, InstancedMesh, Matrix4, Mesh, Sphere, Vector3, type Object3D } from 'three'
import { CELL, type ForgeSpec } from '../../world/levelGen'
import { GATE_L, HOUSE_IN, HOUSE_OUT, type TrailRoom } from '../../world/oreTrail'
import { bbox, merge, openPost, paint, plate, stripUv, xform } from '../kit'
import { bandBeam, beamAlong, block, stations, thinCourse } from '../beam'
import { lavaCell } from '../lava'
import { outlineMat, toonVC } from '../toon'

/**
 * The Blaze Refinery's hanging trail and its forge (#254; `world/oreTrail.ts`
 * plans it, `sim/stages/oreTrail.ts` runs it). The rail, its cross-beams, the
 * closed housings and the forge are part of each room's own mesh: no draw of
 * their own. The wagons of every room in sight are one instanced mesh.
 */

const YELLOW = '#e0a21a'
const DARK = '#2a2d36'
const IRON = '#3a3f4a'
const STEEL = '#7a8396'
const RUST = '#a8452a'

/** The rail's section (m): its width and its height over the line it is laid on. */
const RAIL_W = 0.16
const RAIL_H = 0.3
/** A cross-beam lies this high on the rail, this thick (m). */
const BEAM_H = 0.34

/** Points of the trail nearer than this to its line are left out (m). */
const RAIL_TOL = 0.07

/** A rail along the points: its two sides and its underside. Nobody ever looks
 *  down on the trail (owner, 2026-12-29): no top on it, nor on its wagons. */
const rail = (pts: ReadonlyArray<readonly [number, number, number]>): BufferGeometry => {
  const all = pts.map(([x, y, z]) => ({ x, y, z }))
  // (Its first and last piece as they are: it meets the next room's square)
  const st = stations([all[0]!, ...thinCourse(all.slice(1, -1), RAIL_TOL), all[all.length - 1]!])
  const [w, c] = [RAIL_W / 2, 0.04]
  return beamAlong(st, 0, st.length - 1, [[w, RAIL_H, 1, 0], [w, c, 1, 0], [w - c, 0, 0, -1], [-w + c, 0, 0, -1], [-w, c, -1, 0], [-w, RAIL_H, -1, 0]], IRON, true)
}

/** A closed housing on a wall for the rail and its wagons to go through: local
 *  +z into the room, the wall's plane at z = 0, the rail at y = 0. `gate`: half
 *  the box on a door, from the door's middle (z = 0, open: the other half goes on
 *  there), on two runners and, in the passage, a girder across it: its walls end
 *  `gate` over the rail (null: the half beyond the door, off those walls). */
const housing = (gate?: number | null): BufferGeometry[] => {
  const [w, top, foot] = [1.9, 0.62, -1.86]
  const h = top - foot
  const y = (top + foot) / 2
  const front = gate === undefined ? HOUSE_IN : GATE_L - 0.05
  const out: BufferGeometry[] = [
    gate === undefined
      ? xform(block(w, h, HOUSE_IN + HOUSE_OUT, 0.1, RUST, 'y'), [0, y, (HOUSE_IN - HOUSE_OUT) / 2])
      : plate(w - 0.02, h, front, RUST, [0, y, front / 2], 'xXyYZ'),
    // Its frame round the curtain, a warning lamp's hood on top
    ...[-1, 1].map(s => xform(block(0.24, h + 0.12, 0.26, 0.05, YELLOW, 'y'), [s * (w / 2 - 0.06), y, front + 0.04])),
    plate(w - 0.3, 0.26, 0.24, YELLOW, [0, top - 0.1, front + 0.04], 'yZ'),
    plate(w - 0.3, 0.2, 0.22, DARK, [0, foot + 0.08, front + 0.04], 'yYZ')
  ]
  if (gate !== undefined) for (const s of [-1, 1]) out.push(plate(0.2, 0.14, front - 0.02, YELLOW, [s * 0.62, foot - 0.04, (front - 0.02) / 2], 'xXyZ'))
  if (gate !== undefined && gate !== null) {
    // Its girder: let into the walls, or on posts on their tops
    const [gh, gz] = [0.22, front - 0.5]
    const under = foot - gh / 2 - 0.08
    const over = under - gh / 2 - gate
    out.push(plate(over > 0 ? CELL + 0.56 : CELL + 0.1, gh, 0.3, YELLOW, [0, under, gz], over > 0 ? 'xXyYzZ' : 'yYzZ'))
    if (over > 0) for (const s of [-1, 1]) out.push(xform(paint(openPost(0.22, over + 0.1, 0.26), DARK), [s * (CELL / 2 + 0.13), gate + over / 2, gz]))
  }
  const n = 6
  const cw = (w - 0.36) / n
  for (let q = 0; q < n; q++) {
    out.push(plate(cw + 0.03, h - 0.34, 0.04, q % 2 ? '#14161d' : '#23262f', [(q - (n - 1) / 2) * cw, y - 0.02, front + 0.05 + (q % 2) * 0.05], q % 2 ? 'xXZ' : 'Z'))
  }
  return out
}

/** Everything of the trail that stands still in one room, in the map's metres. */
export const trailFrame = (r: TrailRoom): BufferGeometry[] => {
  const out: BufferGeometry[] = [rail(r.pts)]
  for (const m of r.mouths) for (const g of housing(m.gate ? m.gate - m.y : m.gate === 0 ? null : undefined)) out.push(xform(g, [m.x, m.y, m.z], [0, Math.atan2(m.nx, m.nz), 0]))
  for (const b of r.beams) {
    const alongX = Math.abs(b.x1 - b.x0) > Math.abs(b.z1 - b.z0)
    const len = Math.hypot(b.x1 - b.x0, b.z1 - b.z0) + 0.5
    // (Two that cross in a bend lie one a little over the other)
    const y = b.y + RAIL_H + BEAM_H / 2 - (alongX ? 0.04 : 0.1)
    // (Its lower edges cut; its ends lie on the walls, its top is over every eye)
    for (const g of bandBeam(len, BEAM_H, 0.36, 1, YELLOW, YELLOW, alongX ? 'x' : 'z', true)) out.push(xform(g, [(b.x0 + b.x1) / 2, y, (b.z0 + b.z1) / 2]))
    // Its feet: posts on the walls' tops where it lies over them
    const [ux, uz] = alongX ? [1, 0] : [0, 1]
    for (const [x, z, s, top] of [[b.x0, b.z0, -1, b.t0], [b.x1, b.z1, 1, b.t1]] as const) {
      const h = y - BEAM_H / 2 - top
      if (h < 0.1) continue
      out.push(xform(paint(openPost(0.3, h + 0.2, 0.3), DARK), [x + ux * s * 0.05, top + h / 2, z + uz * s * 0.05]))
    }
  }
  return out
}

// ─── The wagons ─────────────────────────────────────────────────────────────

/** A tub's trunnions, under the rail (m): it tips round them. */
export const TRUNNION = 0.92
const TUB_L = 1.34

const hanger = (): BufferGeometry[] => [
  // The trolley under the rail, and the fork down to the trunnions
  xform(block(0.34, 0.24, 0.72, 0.07, IRON, 'y'), [0, -0.14, 0]),
  plate(1.14, 0.1, 0.12, YELLOW, [0, -0.3, 0], 'yzZ'),
  ...[-1, 1].map(s => xform(paint(openPost(0.08, TRUNNION - 0.14, 0.14), YELLOW), [s * 0.57, -(TRUNNION + 0.36) / 2, 0]))
]

/** The tub round its trunnions (local y = 0 there), wide at the top: cut corners,
 *  a dark rim. `inside`: what shows as it tips over (a wagon on its way is only
 *  ever seen from below). */
const tub = (inside = false): BufferGeometry[] => [
  xform(block(0.92, 0.72, TUB_L, 0.16, RUST, 'y', 1.16, 1.12), [0, -0.26, 0]),
  xform(block(1.14, 0.12, TUB_L * 1.12 + 0.08, 0.2, DARK, inside ? 'yY' : 'y'), [0, 0.06, 0])
]

/** What it carries, as far as it stands over the rim: ore and scrap, some of it hot. */
const load = (): BufferGeometry[] => [
  plate(0.6, 0.4, 0.62, '#5a5562', [-0.08, 0.16, -0.24], 'xXzZ', [0.16, 0.5, 0.12]),
  plate(0.52, 0.4, 0.54, '#ff8a3a', [0.08, 0.15, 0.3], 'xXzZ', [0.14, 0.2, -0.14])
]

const under = (g: BufferGeometry[]): BufferGeometry[] => g.map(q => xform(q, [0, -TRUNNION, 0]))
const _m = new Matrix4()
const _t = new Matrix4()
const _r = new Matrix4()
const _box = new Box3()
const _p = new Vector3()
/** No part of a wagon is farther from its matrix's place than this (m). */
const WAGON_R = 2.2

/** The wagons in sight: whole ones in one instanced mesh, tipping ones (only
 *  at the forge) a fork and an empty tub. */
export class Wagons {
  private readonly sets: Record<'whole' | 'fork' | 'tub', InstancedMesh[]>
  private readonly used = { whole: 0, fork: 0, tub: 0 }

  constructor(most: number, tipping: number, parent: Object3D) {
    const make = (g: BufferGeometry, n: number): InstancedMesh[] => {
      const ink = new InstancedMesh(g, outlineMat(0.03), n)
      ink.renderOrder = -1
      const out = [new InstancedMesh(g, toonVC(), n), ink]
      for (const m of out) {
        m.count = 0
        m.visible = false
        // (Round the wagons put in: `end`)
        m.boundingSphere = new Sphere()
        m.name = 'ore wagons'
        parent.add(m)
      }
      return out
    }
    this.sets = { whole: make(merge([...hanger(), ...under(tub()), ...under(load())]), most), fork: make(merge(hanger()), tipping), tub: make(merge(tub(true)), tipping) }
  }

  begin(): void {
    this.used.whole = this.used.fork = this.used.tub = 0
  }

  private add(k: 'whole' | 'fork' | 'tub', m: Matrix4): void {
    const set = this.sets[k]
    const n = this.used[k]
    if (n >= set[0]!.instanceMatrix.count) return
    for (const o of set) o.setMatrixAt(n, m)
    this.used[k]++
  }

  /** A wagon under the rail at (x, y, z) heading `yaw`, swaying `roll`, its tub
   *  tipped forward by `tip` (radians; null: whole and full). */
  put(x: number, y: number, z: number, yaw: number, roll: number, tip: number | null): void {
    _m.makeRotationY(yaw).setPosition(x, y, z).multiply(_r.makeRotationZ(roll))
    if (tip === null) { this.add('whole', _m); return }
    this.add('fork', _m)
    this.add('tub', _m.multiply(_t.makeTranslation(0, -TRUNNION, 0)).multiply(_r.makeRotationX(tip)))
  }

  end(): void {
    for (const k of ['whole', 'fork', 'tub'] as const) {
      for (const m of this.sets[k]) {
        m.count = this.used[k]
        m.visible = m.count > 0
        if (m.count) m.instanceMatrix.needsUpdate = true
      }
      // None of them in view (all behind Flux): no draw (they were six in the
      // Blaze Master's room wherever he looked, 2026-12-29).
      const [body, ink] = this.sets[k] as [InstancedMesh, InstancedMesh]
      _box.makeEmpty()
      for (let n = 0; n < this.used[k]; n++) _box.expandByPoint(_p.fromArray(body.instanceMatrix.array, n * 16 + 12))
      if (this.used[k]) {
        _box.getBoundingSphere(body.boundingSphere!).radius += WAGON_R
        ink.boundingSphere!.copy(body.boundingSphere!)
      }
    }
  }

  dispose(): void {
    for (const s of Object.values(this.sets)) {
      s[0]!.geometry.dispose()
      for (const m of s) { m.removeFromParent(); m.dispose() }
    }
  }
}

// ─── The forge ──────────────────────────────────────────────────────────────

/** The bed's half width, and its molten top over the floor (m). */
export const BED_HALF = 1.32
export const BED_TOP = 0.78
/** Lava comes out of a wall this high over the floor, this far out of it (m). */
const SPOUT_Y = 3.15
const SPOUT_OUT = 0.5

/** The forge's bed and the spouts of the lava falls, in the map's metres:
 *  what is lit like the room, what glows, and all that is molten: the bed's top
 *  and the falls (`y` the floor, `foot` the melt in the open cells). */
export const forgeParts = (f: ForgeSpec, y: number, foot: number): { toon: BufferGeometry[]; glow: BufferGeometry[]; lava: BufferGeometry[] } => {
  const toon: BufferGeometry[] = []
  const glow: BufferGeometry[] = []
  const yaw = Math.atan2(f.nx, f.nz)
  const at = (g: BufferGeometry): void => { toon.push(xform(g, [f.x, y, f.z], [0, yaw, 0])) }
  const [r, h] = [BED_HALF, BED_TOP + 0.2]
  for (const s of [-1, 1]) {
    at(xform(paint(bbox(0.34, h + 0.05, r * 2, 0.07), '#5d4640'), [s * (r - 0.17), (h - 0.05) / 2, 0]))
    at(xform(paint(bbox(r * 2 - 0.7, h - 0.03, 0.34, 0.07), '#6a5048'), [0, (h - 0.09) / 2, s * (r - 0.17)]))
    // Iron corners, and bands round the front
    for (const q of [-1, 1]) at(xform(paint(bbox(0.46, h + 0.25, 0.46, 0.08), IRON), [s * (r - 0.15), (h + 0.09) / 2, q * (r - 0.15)]))
  }
  at(xform(paint(bbox(r * 2 - 0.5, 0.16, 0.08, 0.02), YELLOW), [0, h * 0.62, r + 0.03]))
  // The hood on the wall behind it: two iron ribs and a beam, the mark of a forge
  for (const s of [-1, 1]) at(xform(paint(bbox(0.3, 3.5, 0.3, 0.06), IRON), [s * (r - 0.1), 1.75, -CELL / 2 + 0.17]))
  at(xform(paint(bbox(r * 2 + 0.5, 0.42, 0.44, 0.08), RUST), [0, 3.55, -CELL / 2 + 0.23]))
  for (const q of f.falls) {
    const a = Math.atan2(q.nx, q.nz)
    const put = (to: BufferGeometry[], g: BufferGeometry): void => { to.push(xform(g, [q.x, y + SPOUT_Y, q.z], [0, a, 0])) }
    for (const s of [-1, 1]) put(toon, xform(paint(bbox(0.24, 0.62, 0.62, 0.06), IRON), [s * 0.86, 0.05, 0.27]))
    put(toon, xform(paint(bbox(1.6, 0.22, 0.56, 0.05), DARK), [0, -0.2, 0.25]))
    put(toon, xform(paint(bbox(2.0, 0.24, 0.5, 0.06), RUST), [0, 0.46, 0.21]))
    // The melt behind the lip
    put(glow, xform(paint(stripUv(new BoxGeometry(1.5, 0.36, 0.1)), '#ffb13c'), [0, 0.12, 0.1]))
  }
  const l = r * 2 - 0.6
  return { toon, glow, lava: [lavaCell(f.x - l / 2, f.z - l / 2, l, y + BED_TOP), lavaFalls(f, y, foot)] }
}

/** The lava running down the walls, all falls one part: from the lip, out in a
 *  curve and down into the open cell. Drawn with the pools (`lavaMaterial`). */
const lavaFalls = (f: ForgeSpec, y: number, foot: number): BufferGeometry => {
  const [cols, rows] = [6, 9]
  const top = y + SPOUT_Y - 0.05
  const pos: number[] = []
  const uv: number[] = []
  const fall: number[] = []
  const idx: number[] = []
  f.falls.forEach((q, n) => {
    const at = pos.length / 3
    const [tx, tz] = [-q.nz, q.nx]
    for (let j = 0; j <= rows; j++) {
      const v = j / rows
      const drop = (top - foot) * v
      // Broad at the lip, drawn in by its fall, broad again where it lands
      const w = 0.66 - 0.24 * Math.sin(Math.min(1, v * 1.5) * Math.PI / 2) + 0.2 * Math.max(0, v - 0.78) / 0.22 + 0.05 * Math.sin(v * 9 + n * 2.3)
      const out = SPOUT_OUT + 0.28 * (1 - Math.exp(-v * 7))
      for (let k = 0; k <= cols; k++) {
        const u = (k / cols) * 2 - 1
        const belly = 0.16 * (1 - u * u) * (0.4 + 0.6 * v)
        pos.push(q.x + tx * u * w + q.nx * (out + belly), top - drop, q.z + tz * u * w + q.nz * (out + belly))
        uv.push(u * 0.12 + n * 0.37, -drop * 0.09)
        fall.push(1, Math.abs(u) ** 3 * 0.85)
      }
    }
    const row = cols + 1
    for (let j = 0; j < rows; j++) for (let k = 0; k < cols; k++) {
      const a = at + j * row + k
      idx.push(a, a + row, a + 1, a + 1, a + row, a + row + 1)
    }
  })
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
  g.setAttribute('fall', new BufferAttribute(new Float32Array(fall), 2))
  g.setAttribute('normal', new BufferAttribute(new Float32Array(pos.length), 3))
  g.setIndex(idx)
  return g
}
