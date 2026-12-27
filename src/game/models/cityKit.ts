import { BufferAttribute, BufferGeometry, Color, MeshBasicMaterial, type MeshBasicMaterialParameters } from 'three'

/**
 * ─── What the valley's city is cut from (`diorama.ts`) ───────────────────────
 *
 * A model seen whole from thirty metres needs edges, not curves: every part is
 * a handful of flat faces (a box 10 triangles, a lamp 8), shaded by a gradient
 * from its dark foot up to its lit top. The rounded boxes and spheres before
 * cost 250–350 each and read as pebbles (owner, 2026-12-25). What the old model
 * spent on them goes into shapes: lattice masts, setbacks, crowns, windows.
 *
 * Windows are two triangles a wall: `aWin` counts the panes across and up, and
 * the lamps' own material (`lampMaterial`) lights some of them. Solid lamps
 * carry −1 there.
 */

type V = readonly [number, number, number]

/** A part: its corners, each face's own; `t` 0..1 is how far up it is (the gradient). */
export class Part {
  readonly pos: number[] = []
  readonly nor: number[] = []
  readonly idx: number[] = []
  readonly t: number[] = []
  readonly win: number[] = []

  /** A flat face, its corners counter-clockwise seen from outside; `panes` (across, up, from, from): a window wall. */
  face(c: readonly V[], t: readonly number[] | number = 1, panes?: readonly [number, number, number, number]): this {
    const [a, b, d] = [c[0]!, c[1]!, c[2]!]
    const e = c.length > 3 ? c[3]! : d
    // (Across the diagonals: right for a quad drawn to a point too)
    const u = [d[0] - a[0], d[1] - a[1], d[2] - a[2]] as const
    const v = c.length > 3 ? [e[0] - b[0], e[1] - b[1], e[2] - b[2]] as const : [d[0] - b[0], d[1] - b[1], d[2] - b[2]] as const
    let n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!]
    const l = Math.hypot(n[0]!, n[1]!, n[2]!) || 1
    n = n.map(q => q / l)
    const at = this.pos.length / 3
    c.forEach((p, k) => {
      this.pos.push(p[0], p[1], p[2])
      this.nor.push(n[0]!, n[1]!, n[2]!)
      this.t.push(typeof t === 'number' ? t : t[k]!)
      if (panes) this.win.push(panes[2] + (k === 1 || k === 2 ? panes[0] : 0), panes[3] + (k > 1 ? panes[1] : 0))
      else this.win.push(-1, -1)
    })
    for (let k = 2; k < c.length; k++) this.idx.push(at, at + k - 1, at + k)
    return this
  }

  add(o: Part): this {
    const at = this.pos.length / 3
    for (const q of o.pos) this.pos.push(q)
    for (const q of o.nor) this.nor.push(q)
    for (const q of o.t) this.t.push(q)
    for (const q of o.win) this.win.push(q)
    for (const q of o.idx) this.idx.push(at + q)
    return this
  }

  /** Turned by `yaw`, moved. */
  at(x: number, y: number, z: number, yaw = 0): this {
    const c = Math.cos(yaw)
    const s = Math.sin(yaw)
    for (const a of [this.pos, this.nor]) {
      const [mx, my, mz] = a === this.pos ? [x, y, z] : [0, 0, 0]
      for (let k = 0; k < a.length; k += 3) {
        const px = a[k]!
        const pz = a[k + 2]!
        a[k] = px * c + pz * s + mx
        a[k + 1]! += my
        a[k + 2] = -px * s + pz * c + mz
      }
    }
    return this
  }
}

/** A block on its foot (y 0 up to `h`); `top` narrows it, `slant` lifts its +x edge. */
export const block = (w: number, h: number, d: number, top = 1, slant = 0): Part => {
  const [x, z] = [w / 2, d / 2]
  const [a, b] = [x * top, z * top]
  const hi = h + slant
  const p = new Part()
  const lo: V[] = [[-x, 0, z], [x, 0, z], [x, 0, -z], [-x, 0, -z]]
  const up: V[] = [[-a, h, b], [a, hi, b], [a, hi, -b], [-a, h, -b]]
  for (let k = 0; k < 4; k++) p.face([lo[k]!, lo[(k + 1) & 3]!, up[(k + 1) & 3]!, up[k]!], [0, 0, 1, 1])
  return p.face(up, 1.25)
}

/** The windows of a `w` × `h` × `d` block: a pane wall on each side, a hair off it. `seed` picks which are lit. */
export const windows = (w: number, h: number, d: number, seed: number, from = 0.08, pane = 0.13): Part => {
  const p = new Part()
  const o = 0.018
  const y0 = from * h
  const y1 = h * 0.95
  const rows = Math.max(1, Math.round((y1 - y0) / (pane * 1.25)))
  const [x, z] = [w / 2 + o, d / 2 + o]
  const [ix, iz] = [w * 0.42, d * 0.42]
  const wall = (a: V, b: V, across: number, n: number): void => {
    const cols = Math.max(1, Math.round(across / pane))
    p.face([a, b, [b[0], y1, b[2]], [a[0], y1, a[2]]], 1, [cols, rows, (seed * 7 + n * 13) % 97, (seed * 3) % 89])
  }
  wall([-ix, y0, z], [ix, y0, z], ix * 2, 0)
  wall([x, y0, iz], [x, y0, -iz], iz * 2, 1)
  wall([ix, y0, -z], [-ix, y0, -z], ix * 2, 2)
  wall([-x, y0, -iz], [-x, y0, iz], iz * 2, 3)
  return p
}

/** An `n`-sided column, `rb` at its foot, `rt` at its top (0: a point); `panes` > 0: its walls are windows. */
export const column = (n: number, rb: number, rt: number, h: number, panes = 0, seed = 0): Part => {
  const p = new Part()
  const c = (k: number, r: number, y: number): V => {
    const a = ((k + 0.5) / n) * Math.PI * 2
    return [Math.sin(a) * r, y, Math.cos(a) * r]
  }
  const wall = (2 * Math.PI * rb) / n
  for (let k = 0; k < n; k++) {
    const pane = panes > 0 ? [Math.max(1, Math.round(wall / panes)), Math.max(1, Math.round(h / (panes * 1.25))), (seed * 5 + k * 11) % 97, seed % 89] as const : undefined
    if (rt > 0.001) p.face([c(k, rb, 0), c(k + 1, rb, 0), c(k + 1, rt, h), c(k, rt, h)], [0, 0, 1, 1], pane)
    else p.face([c(k, rb, 0), c(k + 1, rb, 0), [0, h, 0]], [0, 0, 1])
  }
  if (rt > 0.001 && !panes) p.face(Array.from({ length: n }, (_, k) => c(k, rt, h)), 1.25)
  return p
}

/** A hoop with a flat top, `wide` in from `r`, `h` high. */
export const hoop = (n: number, r: number, wide: number, h: number): Part => {
  const p = new Part()
  const c = (k: number, q: number, y: number): V => {
    const a = ((k + 0.5) / n) * Math.PI * 2
    return [Math.sin(a) * q, y, Math.cos(a) * q]
  }
  const i = r - wide
  for (let k = 0; k < n; k++) {
    p.face([c(k, r, 0), c(k + 1, r, 0), c(k + 1, r, h), c(k, r, h)], [0.6, 0.6, 1, 1])
    p.face([c(k, r, h), c(k + 1, r, h), c(k + 1, i, h), c(k, i, h)], 1.2)
    p.face([c(k + 1, i, 0), c(k, i, 0), c(k, i, h), c(k + 1, i, h)], [0.6, 0.6, 1, 1])
  }
  return p
}

/** A lamp: eight faces, `r` across the middle, `h` tall, round its own middle. */
export const gem = (r: number, h = r * 2.4): Part => {
  const p = new Part()
  const q: V[] = [[r, 0, 0], [0, 0, -r], [-r, 0, 0], [0, 0, r]]
  for (let k = 0; k < 4; k++) {
    p.face([q[k]!, q[(k + 1) & 3]!, [0, h / 2, 0]])
    p.face([q[(k + 1) & 3]!, q[k]!, [0, -h / 2, 0]])
  }
  return p
}

/** A square bar from `a` to `b`, `t` thick (`t1` at its end), its ends open. */
export const bar = (a: V, b: V, t: number, t1 = t): Part => {
  const p = new Part()
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const
  const l = Math.hypot(...d) || 1
  const f = d.map(q => q / l) as unknown as V
  const ref: V = Math.abs(f[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]
  const s: V = [f[1] * ref[2] - f[2] * ref[1], f[2] * ref[0] - f[0] * ref[2], f[0] * ref[1] - f[1] * ref[0]]
  const sl = Math.hypot(...s) || 1
  const u = s.map(q => q / sl) as unknown as V
  const v: V = [u[1] * f[2] - u[2] * f[1], u[2] * f[0] - u[0] * f[2], u[0] * f[1] - u[1] * f[0]]
  const c = (o: V, m: number, n: number, w: number): V => [o[0] + (u[0] * m + v[0] * n) * w / 2, o[1] + (u[1] * m + v[1] * n) * w / 2, o[2] + (u[2] * m + v[2] * n) * w / 2]
  const k4 = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const
  for (let k = 0; k < 4; k++) {
    const [m, n] = k4[k]!
    const [m1, n1] = k4[(k + 1) & 3]!
    p.face([c(a, m1, n1, t), c(a, m, n, t), c(b, m, n, t1), c(b, m1, n1, t1)], 0.85)
  }
  return p
}

/** Bars along a line of points. */
export const line = (pts: readonly V[], t: number): Part => {
  const p = new Part()
  for (let k = 1; k < pts.length; k++) p.add(bar(pts[k - 1]!, pts[k]!, t))
  return p
}

/** A dome of flat panes: `n` round, `m` up. */
export const cupola = (n: number, m: number, r: number, squash = 1): Part => {
  const p = new Part()
  const c = (k: number, j: number): V => {
    const a = ((k + 0.5) / n) * Math.PI * 2
    const b = (j / m) * Math.PI / 2
    return [Math.sin(a) * Math.cos(b) * r, Math.sin(b) * r * squash, Math.cos(a) * Math.cos(b) * r]
  }
  for (let j = 0; j < m; j++) {
    for (let k = 0; k < n; k++) {
      const [t0, t1] = [j / m, (j + 1) / m]
      if (j < m - 1) p.face([c(k, j), c(k + 1, j), c(k + 1, j + 1), c(k, j + 1)], [t0, t0, t1, t1])
      else p.face([c(k, j), c(k + 1, j), [0, r * squash, 0]], [t0, t0, t1])
    }
  }
  return p
}

/** A ridge of rock: `n` flanks up through two broken shoulders to a peak. */
export const crag = (seed: number, r: number, h: number, n = 8, wide = 1): Part => {
  let s = (Math.imul(seed + 1, 2654435761) >>> 0) || 1
  const rnd = (): number => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
  const rows = ([[1, 0], [0.6, 0.36], [0.3, 0.74]] as const).map(([q, y], j) => Array.from({ length: n }, (_, k): V => {
    const a = ((k + (j & 1) * 0.5 + rnd() * 0.35) / n) * Math.PI * 2
    // (So little that no shoulder hangs out over the flank under it)
    const w = r * q * (0.9 + rnd() * 0.2)
    return [Math.sin(a) * w * wide, j ? h * y * (0.78 + rnd() * 0.44) : 0, Math.cos(a) * w]
  }))
  const top: V = [(rnd() - 0.5) * r * 0.2, h, (rnd() - 0.5) * r * 0.2]
  const p = new Part()
  for (let j = 0; j < 2; j++) {
    for (let k = 0; k < n; k++) {
      // (Every other row stands half a step on: its corner over this edge is the next one)
      const [a, b, c, d] = [rows[j]![k]!, rows[j]![(k + 1) % n]!, rows[j + 1]![(k + 1 + j) % n]!, rows[j + 1]![(k + j) % n]!]
      const m = 0.75 + rnd() * 0.5
      p.face([a, b, d], [j * 0.4 * m, j * 0.4 * m, (j + 1) * 0.4 * m])
      p.face([b, c, d], [j * 0.4 * m, (j + 1) * 0.4 * m, (j + 1) * 0.4 * m])
    }
  }
  for (let k = 0; k < n; k++) p.face([rows[2]![k]!, rows[2]![(k + 1) % n]!, top], [0.9, 0.9, 1.35])
  return p
}

/** A flat strip on the ground from (x0, z0) to (x1, z1), `wide`, at height y. */
export const strip = (x0: number, z0: number, x1: number, z1: number, wide: number, y: number): Part => {
  const l = Math.hypot(x1 - x0, z1 - z0) || 1
  const [nx, nz] = [((z1 - z0) / l) * wide / 2, (-(x1 - x0) / l) * wide / 2]
  return new Part().face([[x0 - nx, y, z0 - nz], [x0 + nx, y, z0 + nz], [x1 + nx, y, z1 + nz], [x1 - nx, y, z1 - nz]])
}

/** Parts of many colours, welded into one mesh's geometry. */
export class Soup {
  private readonly all = new Part()
  private readonly col: number[] = []
  private readonly tmp = new Color()

  /** `foot`: how dark its foot is (1: no gradient). */
  add(p: Part, color: string | Color, foot = 0.62): void {
    const c = this.tmp.set(color)
    for (const t of p.t) {
      const k = foot + (1 - foot) * t
      this.col.push(c.r * k, c.g * k, c.b * k)
    }
    this.all.add(p)
  }

  get empty(): boolean { return !this.all.idx.length }

  private base(): BufferGeometry {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.all.pos), 3))
    g.setIndex(this.all.idx)
    return g
  }

  toon(): BufferGeometry {
    const g = this.base()
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.all.nor), 3))
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3))
    return g
  }

  /** The same shapes for the outline's hull: each corner once, pushed out along
   *  the mean of its faces, so the ink cannot crack at an edge. */
  hull(): BufferGeometry {
    const { pos, nor, idx } = this.all
    const seen = new Map<string, number>()
    const p: number[] = []
    const n: number[] = []
    const to: number[] = []
    for (let k = 0; k < pos.length; k += 3) {
      const key = `${Math.round(pos[k]! * 2000)},${Math.round(pos[k + 1]! * 2000)},${Math.round(pos[k + 2]! * 2000)}`
      let at = seen.get(key)
      if (at === undefined) {
        seen.set(key, (at = p.length / 3))
        p.push(pos[k]!, pos[k + 1]!, pos[k + 2]!)
        n.push(0, 0, 0)
      }
      for (let c = 0; c < 3; c++) n[at * 3 + c]! += nor[k + c]!
      to.push(at)
    }
    for (let k = 0; k < n.length; k += 3) {
      const l = Math.hypot(n[k]!, n[k + 1]!, n[k + 2]!) || 1
      for (let c = 0; c < 3; c++) n[k + c]! /= l
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3))
    g.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3))
    g.setIndex(idx.map(q => to[q]!))
    return g
  }

  /** For `lampMaterial`; `colors`: each part keeps its own. */
  lamp(colors = false): BufferGeometry {
    const g = this.base()
    g.setAttribute('aWin', new BufferAttribute(new Float32Array(this.all.win), 2))
    if (colors) g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3))
    return g
  }
}

/** The panes of a window wall: `win` across and up it, `c` its light, `panes` how bright. */
export const PANE_GLSL = /* glsl */`
float paneHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 paneColor(vec3 c, vec2 win, float panes) {
  vec2 w = max(fwidth(win), vec2(0.0001));
  vec2 q = smoothstep(vec2(0.33) + w * 0.6, vec2(0.33) - w * 0.6, abs(fract(win) - 0.5));
  float h = paneHash(floor(win));
  float lit = h > 0.45 ? 0.55 + 0.6 * fract(h * 7.0) : 0.10;
  // Too far to tell the panes apart: their mean
  float k = mix(q.x * q.y * lit, 0.24, smoothstep(0.45, 1.1, max(w.x, w.y)));
  return vec3(0.010, 0.013, 0.040) * (1.0 - k) + c * k * panes;
}
`

/** A lamp's light, and the lit panes of its windows (`panes`: how bright; a hologram's add up, house behind house). */
export const lampMaterial = (o: MeshBasicMaterialParameters, panes = 1): MeshBasicMaterial => {
  const m = new MeshBasicMaterial({ toneMapped: false, ...o })
  m.defines = { PANES: panes.toFixed(2) }
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aWin;\nvarying vec2 vWin;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWin = aWin;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vWin;${PANE_GLSL}`)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
        if (vWin.x > -0.5) diffuseColor.rgb = paneColor(diffuseColor.rgb, vWin, PANES);`)
  }
  m.customProgramCacheKey = () => 'cityLamp'
  return m
}
