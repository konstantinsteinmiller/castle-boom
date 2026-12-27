import {
  AdditiveBlending, Box3, BufferAttribute, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshToonMaterial,
  ShaderMaterial, Vector3, Vector4, type Frustum, type Material
} from 'three'
import { OUTLINE_COLOR, outlinesVisible, toonRamp } from './toon'

/**
 * ─── The lab in one mesh ─────────────────────────────────────────────────────
 *
 * Everything in the lab and its hall that never moves is one mesh and one draw
 * call (owner, 2026-12-27): the lit parts, their ink (the outline's hull, baked
 * out along the normals and turned inside out), what glows, and the sky. A
 * byte per corner says which it is; a second one gives it a SLOT, a colour that
 * changes (a pad's light, a portal's screen), read from `slotColors`.
 *
 * Its triangles lie in the index in the order of the rooms along the hall, so
 * drawing only the rooms in view is one range of it (`ZonedMesh.show`): still
 * one draw. The sky stands in it a few times over (it is 500 triangles), so
 * any run finds one beside it and need not reach across rooms nobody sees.
 *
 * All that shines through the air (light pools, columns, fences, the door's
 * curtain) is a second mesh the same way: `LightBuilder`.
 */

/** What a corner belongs to: lit, unlit (glow, ink), unlit without fog (sky). */
const LIT = 0
const FLAT = 1
const SKY = 2

/** How many changing colours the skin and the lights may have, each. */
export const SLOTS = 48

/** The slots' colours (linear). One lab stands at a time. */
export const slotColors: Color[] = Array.from({ length: SLOTS }, () => new Color(1, 1, 1))

interface Piece {
  g: BufferGeometry
  kind: number
  slot: number
  ink: number
}

/** The rooms' part of a mesh: where their triangles lie, with ink and without. */
interface Zone { box: Box3; full: [from: number, to: number]; bare: [from: number, to: number] }

/** A mesh whose index is sorted by room; `show` draws a run of them. */
export class ZonedMesh extends Mesh<BufferGeometry, Material> {
  constructor(g: BufferGeometry, m: Material, private readonly zones: Zone[], private readonly skies: Zone[], private readonly full: BufferAttribute, private readonly bare: BufferAttribute) {
    super(g, m)
    this.frustumCulled = false
    this.show(null)
  }

  /** Draw the rooms in `view` (all of them without one). `closed`: rooms that
   *  cannot be seen from here whatever the view says. */
  show(view: Frustum | null, closed?: (zone: number) => boolean): void {
    const inked = outlinesVisible()
    const index = inked ? this.full : this.bare
    if (this.geometry.index !== index) this.geometry.setIndex(index)
    let a = -1
    let b = -1
    this.zones.forEach((z, k) => {
      if (z.box.isEmpty() || closed?.(k) || (view && !view.intersectsBox(z.box))) return
      if (a < 0) a = k
      b = k
    })
    const at = (z: Zone): [number, number] => (inked ? z.full : z.bare)
    this.visible = a >= 0
    if (a < 0) return
    let from = at(this.zones[a]!)[0]
    let to = at(this.zones[b]!)[1]
    // The sky, by the copy that makes the run longest by the least
    let best: [number, number] | null = null
    for (const s of this.skies) {
      if (view && !view.intersectsBox(s.box)) break
      const [p, q] = at(s)
      const run: [number, number] = [Math.min(from, p), Math.max(to, q)]
      if (!best || run[1] - run[0] < best[1] - best[0]) best = run
    }
    if (best) [from, to] = best
    this.geometry.setDrawRange(from, to - from)
  }

  /** Triangles in the last range shown. */
  get shown(): number { return this.visible ? this.geometry.drawRange.count / 3 : 0 }
}

/** The room a z (m) is in: `cuts` are the rooms' far ends. */
const roomOf = (cuts: readonly number[], z: number): number => {
  const k = cuts.findIndex(c => z < c)
  return k < 0 ? cuts.length : k
}

/** Gathers the static parts; `build` makes the one mesh of them. */
export class SkinBuilder {
  private readonly pieces: Piece[] = []

  /** `cuts`: where one room ends and the next begins along z (m). */
  constructor(private readonly cuts: readonly number[] = []) {}

  lit(...gs: BufferGeometry[]): this { return this.push(gs, LIT, 0, 0) }
  /** Lit, with an ink outline `ink` thick (m). */
  inked(ink: number, ...gs: BufferGeometry[]): this { return this.push(gs, LIT, 0, ink) }
  glow(...gs: BufferGeometry[]): this { return this.push(gs, FLAT, 0, 0) }
  sky(...gs: BufferGeometry[]): this { return this.push(gs, SKY, 0, 0) }
  /** Glowing in `slotColors[slot]`, times its own colours. */
  slot(slot: number, ...gs: BufferGeometry[]): this { return this.push(gs, FLAT, slot + 1, 0) }

  parts(p: { plain?: BufferGeometry[]; toon: BufferGeometry[]; glow: BufferGeometry[]; sky?: BufferGeometry[] }, ink = 0.022): this {
    if (p.plain) this.lit(...p.plain)
    if (p.sky) this.sky(...p.sky)
    return this.inked(ink, ...p.toon).glow(...p.glow)
  }

  private push(gs: BufferGeometry[], kind: number, slot: number, ink: number): this {
    for (const g of gs) this.pieces.push({ g, kind, slot, ink })
    return this
  }

  build(): ZonedMesh {
    let nv = 0
    for (const { g, ink } of this.pieces) nv += g.attributes.position!.count * (ink ? 2 : 1)
    const pos = new Float32Array(nv * 3)
    const nor = new Int8Array(nv * 4)
    const col = new Float32Array(nv * 3)
    const skin = new Uint8Array(nv * 4)
    const rooms = Array.from({ length: this.cuts.length + 1 }, () => ({ box: new Box3(), body: [] as number[], ink: [] as number[] }))
    const sky = { box: new Box3(), body: [] as number[], ink: [] as number[] }
    let o = 0
    for (const { g, kind, slot, ink } of this.pieces) {
      const p = g.attributes.position!
      const n = g.attributes.normal
      const c = g.attributes.color
      const idx = g.index
      g.computeBoundingBox()
      const bb = g.boundingBox!
      const room = kind === SKY ? sky : rooms[roomOf(this.cuts, (bb.min.z + bb.max.z) / 2)]!
      room.box.union(bb)
      const count = p.count
      for (let i = 0; i < count; i++) {
        const v = o + i
        const [nx, ny, nz] = n ? [n.getX(i), n.getY(i), n.getZ(i)] : [0, 1, 0]
        pos[v * 3] = p.getX(i)
        pos[v * 3 + 1] = p.getY(i)
        pos[v * 3 + 2] = p.getZ(i)
        nor[v * 4] = Math.round(nx * 127)
        nor[v * 4 + 1] = Math.round(ny * 127)
        nor[v * 4 + 2] = Math.round(nz * 127)
        col[v * 3] = c ? c.getX(i) : 1
        col[v * 3 + 1] = c ? c.getY(i) : 1
        col[v * 3 + 2] = c ? c.getZ(i) : 1
        skin[v * 4] = kind
        skin[v * 4 + 1] = slot
        if (!ink) continue
        const w = v + count
        const l = Math.hypot(nx, ny, nz) || 1
        pos[w * 3] = p.getX(i) + nx / l * ink
        pos[w * 3 + 1] = p.getY(i) + ny / l * ink
        pos[w * 3 + 2] = p.getZ(i) + nz / l * ink
        nor[w * 4 + 1] = 127
        col[w * 3] = OUTLINE_COLOR.r
        col[w * 3 + 1] = OUTLINE_COLOR.g
        col[w * 3 + 2] = OUTLINE_COLOR.b
        skin[w * 4] = FLAT
      }
      const m = idx ? idx.count : count
      for (let i = 0; i < m; i += 3) {
        const [a, b, d] = [idx ? idx.getX(i) : i, idx ? idx.getX(i + 1) : i + 1, idx ? idx.getX(i + 2) : i + 2]
        room.body.push(o + a, o + b, o + d)
        // (Inside out: only its far side shows, a rim round the part)
        if (ink) room.ink.push(o + count + a, o + count + d, o + count + b)
      }
      o += count * (ink ? 2 : 1)
    }
    // (Before the first room and the second, half way along, at the end)
    const before = [...new Set([0, 1, rooms.length >> 1, rooms.length])].filter(k => k <= rooms.length)
    const order = (withInk: boolean): { index: BufferAttribute; at: Array<[number, number]>; sky: Array<[number, number]> } => {
      const out: number[] = []
      const put = (list: number[]): void => { for (const v of list) out.push(v) }
      const skyAt: Array<[number, number]> = []
      const putSky = (k: number): void => {
        if (!sky.body.length || !before.includes(k)) return
        skyAt.push([out.length, out.length + sky.body.length])
        put(sky.body)
      }
      const at = rooms.map((r, k): [number, number] => {
        putSky(k)
        const from = out.length
        put(r.body)
        if (withInk) put(r.ink)
        return [from, out.length]
      })
      putSky(rooms.length)
      return { index: new BufferAttribute(nv > 65535 ? new Uint32Array(out) : new Uint16Array(out), 1), at, sky: skyAt }
    }
    const full = order(true)
    const bare = order(false)
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(pos, 3))
    g.setAttribute('normal', new BufferAttribute(nor, 4, true))
    g.setAttribute('color', new BufferAttribute(col, 3))
    g.setAttribute('aSkin', new BufferAttribute(skin, 4))
    g.setIndex(full.index)
    return new ZonedMesh(g, skinMaterial(), rooms.map((r, k) => ({ box: r.box, full: full.at[k]!, bare: bare.at[k]! })),
      full.sky.map((f, k) => ({ box: sky.box, full: f, bare: bare.sky[k]! })), full.index, bare.index)
  }
}

let skinMat: MeshToonMaterial | null = null
/** The one material: the toon ramp, and what does not take light left as it is. */
const skinMaterial = (): MeshToonMaterial => {
  if (skinMat) return skinMat
  const m = new MeshToonMaterial({ vertexColors: true, gradientMap: toonRamp() })
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSlot = { value: slotColors }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 aSkin;\nuniform vec3 uSlot[${SLOTS}];\nvarying float vKind;`)
      .replace('#include <color_vertex>', '#include <color_vertex>\nvKind = aSkin.x;\nif (aSkin.y > 0.5) vColor.rgb *= uSlot[int(aSkin.y + 0.5) - 1];')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vKind;')
      .replace('#include <opaque_fragment>', 'if (vKind > 0.5) outgoingLight = diffuseColor.rgb;\n#include <opaque_fragment>')
      .replace('#include <fog_fragment>', 'if (vKind < 1.5) {\n#include <fog_fragment>\n}')
  }
  m.customProgramCacheKey = () => 'labSkin'
  return (skinMat = m)
}

// ─── The lights ──────────────────────────────────────────────────────────────

const LIGHT_VERT = /* glsl */`
attribute vec2 aLight;
uniform vec4 uLight[${SLOTS}];
uniform vec4 uBurst;
uniform vec3 uBurstAt;
uniform float fogNear;
uniform float fogFar;
varying vec4 vLight;
void main() {
  int k = int(aLight.y + 0.5);
  vec4 c = uLight[k];
  vec3 p = position;
  if (k == int(uBurst.x + 0.5)) p = uBurstAt + (p - uBurstAt) * uBurst.yzy;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vLight = vec4(c.rgb * aLight.x, c.a * (1.0 - smoothstep(fogNear, fogFar, -mv.z)));
  // (One that is out costs no pixels)
  gl_Position = c.a < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
}
`
const LIGHT_FRAG = /* glsl */`
varying vec4 vLight;
void main() {
  gl_FragColor = vLight;
  #include <colorspace_fragment>
}
`

/** The lights' material: pure light added to what is there. */
export class LightMaterial extends ShaderMaterial {
  /** Its lights: colour (linear) and strength. */
  private readonly lamps: Vector4[]

  constructor() {
    const lights = Array.from({ length: SLOTS }, () => new Vector4(0, 0, 0, 0))
    super({
      uniforms: {
        uLight: { value: lights }, uBurst: { value: [-1, 1, 1, 0] }, uBurstAt: { value: new Vector3() },
        fogNear: { value: 1e5 }, fogFar: { value: 1e6 }
      },
      vertexShader: LIGHT_VERT,
      fragmentShader: LIGHT_FRAG,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      forceSinglePass: true,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2
    })
    this.lamps = lights
  }

  set(slot: number, c: Color, strength: number): this {
    this.lamps[slot]!.set(c.r, c.g, c.b, strength)
    return this
  }

  strengthOf(slot: number): number { return this.lamps[slot]!.w }

  /** One light swells round its foot: `across` and `up` times its size (−1: none does). */
  burst(slot: number, x = 0, y = 0, z = 0, across = 1, up = 1): void {
    this.uniforms.uBurst!.value = [slot, across, up, 0]
    ;(this.uniforms.uBurstAt!.value as Vector3).set(x, y, z)
  }

  fogOf(near: number, far: number): this {
    this.uniforms.fogNear!.value = near
    this.uniforms.fogFar!.value = far
    return this
  }
}

/** Gathers what shines through the air: each shape's own brightness (its vertex
 *  colour's red), times its slot's light (`LightMaterial.set`). */
export class LightBuilder {
  private readonly pieces: Array<{ g: BufferGeometry; slot: number }> = []

  constructor(private readonly cuts: readonly number[] = []) {}

  add(slot: number, g: BufferGeometry): this {
    this.pieces.push({ g, slot })
    return this
  }

  build(m: LightMaterial): ZonedMesh {
    const pos: number[] = []
    const light: number[] = []
    const rooms = Array.from({ length: this.cuts.length + 1 }, () => ({ box: new Box3(), idx: [] as number[] }))
    for (const { g, slot } of this.pieces) {
      const p = g.attributes.position!
      const c = g.attributes.color
      const o = pos.length / 3
      g.computeBoundingBox()
      const bb = g.boundingBox!
      const room = rooms[roomOf(this.cuts, (bb.min.z + bb.max.z) / 2)]!
      // (Room for a light that swells)
      room.box.union(bb.clone().expandByScalar(0.8))
      for (let i = 0; i < p.count; i++) {
        pos.push(p.getX(i), p.getY(i), p.getZ(i))
        light.push(c ? c.getX(i) : 1, slot)
      }
      const n = g.index ? g.index.count : p.count
      for (let i = 0; i < n; i++) room.idx.push(o + (g.index ? g.index.getX(i) : i))
    }
    const all: number[] = []
    const zones = rooms.map((r): Zone => {
      const from = all.length
      for (const i of r.idx) all.push(i)
      return { box: r.box, full: [from, all.length], bare: [from, all.length] }
    })
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(pos, 3))
    g.setAttribute('aLight', new Float32BufferAttribute(light, 2))
    const index = new BufferAttribute(new Uint16Array(all), 1)
    g.setIndex(index)
    const mesh = new ZonedMesh(g, m, zones, [], index, index)
    mesh.renderOrder = 1
    return mesh
  }
}
