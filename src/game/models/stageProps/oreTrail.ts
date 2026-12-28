import { BoxGeometry, BufferAttribute, BufferGeometry, Color, DoubleSide, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, type Object3D } from 'three'
import { CELL, type ForgeSpec } from '../../world/levelGen'
import { HOUSE_IN, HOUSE_OUT, type TrailRoom } from '../../world/oreTrail'
import { bbox, bcyl, merge, openPost, paint, stripUv, tapered, xform } from '../kit'
import { lavaCell, lavaMaterial } from '../lava'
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

/** A rail along the points: an open box (its top is never seen). */
const rail = (pts: ReadonlyArray<readonly [number, number, number]>): BufferGeometry => {
  const pos: number[] = []
  const nor: number[] = []
  const idx: number[] = []
  const n = pts.length
  // Straight stretches in one piece: a point between two others in line is left out
  const keep = pts.filter((p, k) => {
    if (!k || k === n - 1) return true
    const [a, b] = [pts[k - 1]!, pts[k + 1]!]
    const [ux, uy, uz, vx, vy, vz] = [p[0] - a[0], p[1] - a[1], p[2] - a[2], b[0] - p[0], b[1] - p[1], b[2] - p[2]]
    return (ux * vx + uy * vy + uz * vz) / (Math.hypot(ux, uy, uz) * Math.hypot(vx, vy, vz)) < 0.99995
  })
  const side = keep.map((p, k) => {
    const [a, b] = [keep[Math.max(0, k - 1)]!, keep[Math.min(keep.length - 1, k + 1)]!]
    const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1
    return [(b[2] - a[2]) / l, -(b[0] - a[0]) / l] as const
  })
  const w = RAIL_W / 2
  /** One long face between two edges of the section: (across, up) each. */
  const face = (a: readonly [number, number], b: readonly [number, number], nx: number, ny: number): void => {
    const at = pos.length / 3
    keep.forEach((p, k) => {
      const [sx, sz] = side[k]!
      for (const [u, v] of [a, b]) {
        pos.push(p[0] + sx * u, p[1] + v, p[2] + sz * u)
        nor.push(sx * nx, ny, sz * nx)
      }
    })
    for (let k = 0; k < keep.length - 1; k++) {
      const q = at + k * 2
      idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2)
    }
  }
  face([w, 0], [w, RAIL_H], 1, 0)
  face([-w, RAIL_H], [-w, 0], -1, 0)
  face([-w, 0], [w, 0], 0, -1)
  face([w, RAIL_H], [-w, RAIL_H], 0, 1)
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3))
  // (Wound for its normals: the first face tells which way round)
  const [i0, i1, i2] = [idx[0]! * 3, idx[1]! * 3, idx[2]! * 3]
  const e = [pos[i1]! - pos[i0]!, pos[i1 + 1]! - pos[i0 + 1]!, pos[i1 + 2]! - pos[i0 + 2]!]
  const f = [pos[i2]! - pos[i0]!, pos[i2 + 1]! - pos[i0 + 1]!, pos[i2 + 2]! - pos[i0 + 2]!]
  const c = [e[1]! * f[2]! - e[2]! * f[1]!, e[2]! * f[0]! - e[0]! * f[2]!, e[0]! * f[1]! - e[1]! * f[0]!]
  if (c[0]! * nor[i0]! + c[1]! * nor[i0 + 1]! + c[2]! * nor[i0 + 2]! < 0) for (let k = 0; k < idx.length; k += 3) [idx[k + 1], idx[k + 2]] = [idx[k + 2]!, idx[k + 1]!]
  g.setIndex(idx)
  return paint(g, IRON)
}

/** A closed housing on a wall for the rail and its wagons to go through: local
 *  +z into the room, the wall's plane at z = 0, the rail at y = 0. */
const housing = (): BufferGeometry[] => {
  const [w, top, foot] = [1.9, 0.62, -1.86]
  const h = top - foot
  const y = (top + foot) / 2
  const out: BufferGeometry[] = [
    xform(paint(bbox(w, h, HOUSE_IN + HOUSE_OUT, 0.1), RUST), [0, y, (HOUSE_IN - HOUSE_OUT) / 2]),
    // Its frame round the curtain, a warning lamp's hood on top
    ...[-1, 1].map(s => xform(paint(bbox(0.24, h + 0.12, 0.26, 0.05), YELLOW), [s * (w / 2 - 0.06), y, HOUSE_IN + 0.04])),
    xform(paint(bbox(w - 0.3, 0.26, 0.24, 0.05), YELLOW), [0, top - 0.1, HOUSE_IN + 0.04]),
    xform(paint(bbox(w - 0.3, 0.2, 0.22, 0.05), DARK), [0, foot + 0.08, HOUSE_IN + 0.04])
  ]
  const n = 6
  const cw = (w - 0.36) / n
  for (let q = 0; q < n; q++) {
    out.push(xform(paint(stripUv(new BoxGeometry(cw + 0.03, h - 0.34, 0.04)), q % 2 ? '#14161d' : '#23262f'), [(q - (n - 1) / 2) * cw, y - 0.02, HOUSE_IN + 0.05 + (q % 2) * 0.05]))
  }
  return out
}

/** Everything of the trail that stands still in one room, in the map's metres. */
export const trailFrame = (r: TrailRoom): BufferGeometry[] => {
  const out: BufferGeometry[] = [rail(r.pts)]
  for (const m of r.mouths) for (const g of housing()) out.push(xform(g, [m.x, m.y, m.z], [0, Math.atan2(m.nx, m.nz), 0]))
  for (const b of r.beams) {
    const alongX = Math.abs(b.x1 - b.x0) > Math.abs(b.z1 - b.z0)
    const len = Math.hypot(b.x1 - b.x0, b.z1 - b.z0) + 0.5
    // (Two that cross in a bend lie one a little over the other)
    const y = b.y + RAIL_H + BEAM_H / 2 - (alongX ? 0.04 : 0.1)
    out.push(xform(paint(bbox(alongX ? len : 0.36, BEAM_H, alongX ? 0.36 : len, 0.06), YELLOW), [(b.x0 + b.x1) / 2, y, (b.z0 + b.z1) / 2]))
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
  // The trolley on the rail, and the fork down to the trunnions
  xform(paint(bbox(0.7, 0.2, 0.3, 0.05), IRON), [0, -0.14, 0], [0, Math.PI / 2, 0]),
  ...[-1, 1].map(s => xform(paint(bcyl(0.13, 0.07, 0.02, 8), STEEL), [s * 0.13, 0.05, 0.2], [0, 0, Math.PI / 2])),
  ...[-1, 1].map(s => xform(paint(bcyl(0.13, 0.07, 0.02, 8), STEEL), [s * 0.13, 0.05, -0.2], [0, 0, Math.PI / 2])),
  xform(paint(bbox(1.16, 0.1, 0.12, 0.03), YELLOW), [0, -0.27, 0]),
  ...[-1, 1].map(s => xform(paint(bbox(0.08, TRUNNION - 0.2, 0.14, 0.03), YELLOW), [s * 0.55, -(TRUNNION + 0.24) / 2, 0]))
]

/** The tub round its trunnions (local y = 0 there), wide at the top. */
const tub = (): BufferGeometry[] => [
  xform(paint(tapered(bbox(0.92, 0.72, TUB_L, 0.08), 1.18, 1.14), RUST), [0, -0.26, 0]),
  xform(paint(bbox(1.02, 0.09, TUB_L + 0.12, 0.03), DARK), [0, 0.06, 0]),
  ...[-1, 1].map(s => xform(paint(bbox(0.98, 0.5, 0.07, 0.02), DARK), [0, -0.28, s * 0.36]))
]

/** What it carries: ore and scrap, some of it hot. */
const load = (): BufferGeometry[] => [
  xform(paint(bbox(0.5, 0.34, 0.5, 0.1), '#5a5562'), [-0.12, 0.14, -0.3], [0.3, 0.4, 0.2]),
  xform(paint(bbox(0.46, 0.32, 0.42, 0.1), '#8c96a8'), [0.14, 0.16, 0.06], [0.2, 0.9, 0.4]),
  xform(paint(bbox(0.42, 0.3, 0.46, 0.1), '#ff8a3a'), [-0.14, 0.15, 0.32], [0.5, 0.2, 0.3]),
  xform(paint(bbox(0.34, 0.26, 0.34, 0.08), '#c9572e'), [0.2, 0.12, -0.36], [0.1, 0.5, 0.6])
]

const under = (g: BufferGeometry[]): BufferGeometry[] => g.map(q => xform(q, [0, -TRUNNION, 0]))
const _m = new Matrix4()
const _t = new Matrix4()
const _r = new Matrix4()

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
        // (All over the level: what is not in sight is not put in)
        m.frustumCulled = false
        m.name = 'ore wagons'
        parent.add(m)
      }
      return out
    }
    this.sets = { whole: make(merge([...hanger(), ...under(tub()), ...under(load())]), most), fork: make(merge(hanger()), tipping), tub: make(merge(tub()), tipping) }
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
 *  what is lit like the room, what glows, and the bed's molten top (`y` the floor). */
export const forgeParts = (f: ForgeSpec, y: number): { toon: BufferGeometry[]; glow: BufferGeometry[]; lava: BufferGeometry[] } => {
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
  return { toon, glow, lava: [lavaCell(f.x - l / 2, f.z - l / 2, l, y + BED_TOP)] }
}

let fallMat: MeshBasicMaterial | null = null

/** The lava running down the walls, all falls one mesh: from the lip, out in a
 *  curve and down into the open cell (`y` the floor, `foot` the melt in it). */
export const buildLavaFalls = (f: ForgeSpec, y: number, foot: number): Mesh => {
  if (!fallMat) {
    const map = lavaMaterial().map!.clone()
    map.needsUpdate = true
    fallMat = new MeshBasicMaterial({ map, vertexColors: true, toneMapped: false, side: DoubleSide })
  }
  const [cols, rows] = [6, 9]
  const top = y + SPOUT_Y - 0.05
  const pos: number[] = []
  const uv: number[] = []
  const col: number[] = []
  const idx: number[] = []
  const edge = new Color('#a8280c')
  const c = new Color()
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
        c.set('#ffffff').lerp(edge, Math.abs(u) ** 3 * 0.85).toArray(col, col.length)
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
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3))
  g.setIndex(idx)
  const m = new Mesh(g, fallMat)
  m.name = 'lava falls'
  return m
}

/** The falls run (`time` in s). */
export const tickLavaFalls = (time: number): void => {
  fallMat?.map?.offset.set(0, (time * 0.2) % 1)
}
