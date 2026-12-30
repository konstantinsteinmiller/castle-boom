import { BufferAttribute, BufferGeometry } from 'three'

/** ─── Boxes and faces, painted by their corners ─── what the kit, its rooms and the guns are made of. */
export type RGB = readonly [number, number, number]
const WHITE: RGB = [1, 1, 1]
export const grey = (v: number): RGB => [v, v, v]
/** Timber, under a red castle as under a blue fort: painted for its own material. */
export const WOOD: RGB = [0.42, 0.26, 0.16]

/** Where on the sheet a pattern lies: u0, v0, u1, v1. */
export type Patch = readonly [number, number, number, number]
/** The sheet's edge (px), and a place on it. */
export const S = 1024
export const sheet = (x: number, y: number, w: number, h: number): Patch => [x / S, 1 - (y + h) / S, (x + w) / S, 1 - y / S]
export const PLAIN: Patch = sheet(40, 940, 4, 4)

/** How thick a castle's wall is, and how far the ledge stands out. */
export const THICK = 0.45
export const LEDGE = 0.26

export class Shape {
  /** For weak devices: flat trims (boards, bands, shutters) are their front alone, not a box. */
  static lean = false
  /** Which of the instance's colours the next faces take (the painted kit, `kitPainted.ts`); 2: its colour as it is. */
  role = 2
  private roles: number[] = []
  private pos: number[] = []
  private nor: number[] = []
  private col: number[] = []
  private uv: number[] = []
  private idx: number[] = []

  /** Four corners counter-clockwise from the lower left, seen from outside. */
  quad(a: RGB, b: RGB, c: RGB, d: RGB, col: RGB, top: RGB = col, patch: Patch = PLAIN): this {
    const n = this.pos.length / 3
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
    const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2]
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    let l = Math.hypot(nx, ny, nz)
    if (l < 1e-9) { // a corner twice: a triangle
      const wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2]
      nx = uy * wz - uz * wy; ny = uz * wx - ux * wz; nz = ux * wy - uy * wx
      l = Math.hypot(nx, ny, nz) || 1
    }
    for (const p of [a, b, c, d]) { this.pos.push(...p); this.nor.push(nx / l, ny / l, nz / l) }
    this.col.push(...col, ...col, ...top, ...top)
    this.uv.push(patch[0], patch[1], patch[2], patch[1], patch[2], patch[3], patch[0], patch[3])
    this.roles.push(this.role, this.role, this.role, this.role)
    this.idx.push(n, n + 1, n + 2, n, n + 2, n + 3)
    return this
  }

  /** A box by its middle and size. `skip`: sides nobody sees (l r d u b f). `turn`: about z (rad). */
  box(x: number, y: number, z: number, w: number, h: number, d: number, col: RGB = WHITE, skip = '', turn = 0, foot = 0.82): this {
    if (Shape.lean && d <= 0.2) skip = 'lrudb'
    const c = Math.cos(turn), s = Math.sin(turn)
    const p = (a: number, b: number, e: number): RGB => {
      const px = a * w / 2, py = b * h / 2
      return [x + px * c - py * s, y + px * s + py * c, z + e * d / 2]
    }
    const lo: RGB = [col[0] * foot, col[1] * foot, col[2] * foot]
    const up: RGB = [Math.min(1.4, col[0] * 1.08), Math.min(1.4, col[1] * 1.08), Math.min(1.4, col[2] * 1.08)]
    if (!skip.includes('f')) this.quad(p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1), lo, col)
    if (!skip.includes('b')) this.quad(p(1, -1, -1), p(-1, -1, -1), p(-1, 1, -1), p(1, 1, -1), lo, col)
    if (!skip.includes('r')) this.quad(p(1, -1, 1), p(1, -1, -1), p(1, 1, -1), p(1, 1, 1), lo, col)
    if (!skip.includes('l')) this.quad(p(-1, -1, -1), p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1), lo, col)
    if (!skip.includes('u')) this.quad(p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1), up)
    if (!skip.includes('d')) this.quad(p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1), [lo[0] * 0.7, lo[1] * 0.7, lo[2] * 0.7])
    return this
  }

  /** An arch: a band of stones round an opening `w` wide whose straight sides are `h` tall, or (`band` 0) the opening's own face. */
  arch(x: number, y: number, z: number, w: number, h: number, band: number, deep: number, col: RGB, inner: RGB = col): this {
    const n = 8
    const ring = (r: number): RGB[] => {
      const out: RGB[] = [[x + r, y, z]]
      for (let k = 0; k <= n; k++) {
        const a = Math.PI * k / n
        out.push([x + Math.cos(a) * r, y + h + Math.sin(a) * r, z])
      }
      out.push([x - r, y, z])
      return out
    }
    const a = ring(w / 2), b = band ? ring(w / 2 + band) : []
    const back = (p: RGB): RGB => [p[0], p[1], p[2] - deep]
    if (!band) {
      const m: RGB = [x, y + h * 0.6, z]
      for (let k = 0; k < a.length - 1; k++) this.quad(m, a[k]!, a[k + 1]!, a[k + 1]!, col)
      this.quad(m, a[a.length - 1]!, a[0]!, a[0]!, col)
      return this
    }
    for (let k = 0; k < a.length - 1; k++) {
      const v = 0.92 + 0.16 * (k % 2)
      const c: RGB = [col[0] * v, col[1] * v, col[2] * v]
      this.quad(a[k]!, b[k]!, b[k + 1]!, a[k + 1]!, c)
      this.quad(b[k]!, back(b[k]!), back(b[k + 1]!), b[k + 1]!, c)
      this.quad(back(a[k]!), a[k]!, a[k + 1]!, back(a[k + 1]!), inner)
    }
    return this
  }

  build(roles = false): BufferGeometry {
    const geo = new BufferGeometry()
    geo.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3))
    geo.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3))
    geo.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3))
    geo.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2))
    if (roles) geo.setAttribute('aRole', new BufferAttribute(new Float32Array(this.roles), 1))
    geo.setIndex(this.idx)
    return geo
  }
}
