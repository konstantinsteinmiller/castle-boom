import {
  BoxGeometry, BufferGeometry, Color, CustomBlending, DoubleSide, Group, IcosahedronGeometry, Mesh, OctahedronGeometry, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, ShaderMaterial, SphereGeometry, type IUniform
} from 'three'
import { sceneQuality } from '../engine/quality'
import { RIBBON, arcGeometry } from './arcs'
import { Bursts, INK, at, debrisMaterial, dustRoll, flights, noise, pieces, solid, vert, type Chunk } from './debris'
import { GroundWave } from './groundWave'
import type { Particles } from './particles'
import { LAY, ticking } from './wind'

/**
 * ─── The Drill Master's ground (what he has for an element) ──────────────────
 *
 * Rock and earth. A ring of his breaks the floor open where it hits: slabs
 * heave up and stones fly, a roll of dust along the front (`GroundWave`).
 * While he digs, a mound of earth runs over the floor above him (`mound`),
 * and where he goes down and comes up he leaves a hole with the earth he has
 * thrown out of it (`dig`, `hole`); it lies there HOLE_S and then slowly fades.
 * What he breaks bursts into stones (`burst`), and as he flies at Flux drill
 * first, air and dust wind round him like a drill's own thread (`bore`).
 * One geometry each, moved by the vertex shader: nothing uploaded per frame.
 */

/** How far a wave can run (m). */
export const DRILL_REACH = 13
/** A hole lies there this long, then takes this long to go (s). */
export const HOLE_S = 4
export const HOLE_FADE = 1.6
/** How wide the hole and the earth round it are (m from its middle). */
const PIT_R = 0.62
export const HOLE_R = 1.5
/** Holes, mounds and bursts at once. */
const HOLES = 6
const MOUNDS = 3
const BURSTS = 6
const GROW_S = 0.18
/** How long a mound is behind him (m). */
const MOUND_L = 2.7

const EARTH = ['#8a6242', '#6d4a30', '#a67c52', '#75543a'] as const
const ORE = '#ffb02e'

/** A piece's corners pushed about, the same corner the same way on every side of it. */
const rough = (g: BufferGeometry, by: number, rnd: () => number): BufferGeometry => {
  const p = g.attributes.position!
  const off = new Map<string, [number, number, number]>()
  for (let i = 0; i < p.count; i++) {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map(v => v.toFixed(3)).join()
    let o = off.get(key)
    if (!o) off.set(key, o = [(rnd() - 0.5) * by, (rnd() - 0.5) * by, (rnd() - 0.5) * by])
    p.setXYZ(i, p.getX(i) + o[0], p.getY(i) + o[1], p.getZ(i) + o[2])
  }
  return g
}
const earth = (rnd: () => number): string => EARTH[Math.floor(rnd() * EARTH.length)]!
/** A stone about 1 m across; now and then one with ore in it. */
const stone = (k: number, rnd: () => number): Chunk => {
  const g = rough(k % 3 ? new OctahedronGeometry(0.52) : new IcosahedronGeometry(0.5), 0.3, rnd).scale(1, 0.72 + rnd() * 0.3, 0.85)
  return k % 9 === 4 ? [[g, earth(rnd)], [at(new OctahedronGeometry(0.2), 0.3, 0.26, 0.1), ORE]] : [[g, earth(rnd)]]
}
/** A slab of the floor: flat, its corners broken off, lighter on top. */
const slab = (rnd: () => number): Chunk => {
  const turn = rnd() * Math.PI
  const g = rough(new BoxGeometry(1.5, 0.3, 1.05), 0.42, rnd).rotateY(turn)
  return [[g, earth(rnd)]]
}

/** Where a ring's slabs lie: evenly over the whole floor it crosses. */
export const drillFeet = (per: number, reach = DRILL_REACH): Array<{ x: number; z: number; d: number }> => {
  const n = Math.round(Math.PI * reach * reach * per)
  return Array.from({ length: n }, (_, k) => {
    const d = reach * Math.sqrt((k + 0.5) / n)
    const a = k * 2.39996
    return { x: Math.sin(a) * d, z: Math.cos(a) * d, d }
  })
}

const WAVE_VERT = vert(/* glsl */`
uniform float uFront;
uniform float uReach;
uniform float uWake;
// aFoot: where it lies (x, z), how far out, a random. aSpin.w 0: a slab, hinged away from him; else a stone
void place(out vec3 c, out float size, out float turn) {
  float age = (uFront - aFoot.z) / uWake;
  bool on = age > 0.0 && age < 1.0 && aFoot.z <= uReach && uFront >= 0.0;
  vec2 way = aFoot.xy / max(0.1, aFoot.z);
  if (aSpin.w == 0.0) {
    // Thrown up steep as the front passes, a moment there, then back down into the floor
    float up = smoothstep(0.0, 0.10, age) * (1.0 - smoothstep(0.35, 0.95, age));
    c = vec3(aFoot.x, -0.32 + 0.52 * up, aFoot.y);
    size = on ? 1.0 : 0.0;
    turn = -(0.35 + 0.65 * aFoot.w) * up;
  } else {
    float t = pow(clamp(age, 0.0, 1.0), 0.62);
    c = vec3(aFoot.x + way.x * age * 1.3, 0.1 + (0.8 + 1.2 * aFoot.w) * 4.0 * t * (1.0 - t), aFoot.y + way.y * age * 1.3);
    size = on ? smoothstep(0.0, 0.05, age) * (1.0 - smoothstep(0.86, 1.0, age)) : 0.0;
    turn = aFoot.w * 40.0 + aSpin.w * age * 9.0;
  }
}`)

const MOUND_VERT = vert(/* glsl */`
uniform float uGrow;
uniform float uRun; // how far it has run (m)
// aFoot: where across (m), where along it (0..1), how high it rides, a random; aFoot.w > 1: the heap at its head
void place(out vec3 c, out float size, out float turn) {
  if (aFoot.w > 1.0) {
    c = vec3(0.0, 0.05 * sin(uRun * 9.0) - 0.5 * (1.0 - uGrow), 0.0);
    size = uGrow;
    turn = uRun * 2.6;
    return;
  }
  // A clod stays where it broke out of the floor while he runs on under it
  float k = fract(aFoot.y + uRun / ${MOUND_L.toFixed(1)});
  float up = smoothstep(0.0, 0.16, k) * (1.0 - smoothstep(0.45, 1.0, k));
  c = vec3(aFoot.x * (0.75 + 0.35 * k), -0.16 + (0.12 + 0.34 * aFoot.z) * up, 0.55 - k * ${MOUND_L.toFixed(1)});
  size = uGrow * (0.35 + 0.65 * up) * step(0.02, up);
  turn = aFoot.w * 40.0 + aSpin.w * smoothstep(0.0, 0.3, k) * 1.6;
}`)

const CLOD_VERT = vert(/* glsl */`
uniform float uGrow;
uniform float uGone; // 0..1: sinking back
// aFoot: which way, how far out (m), how deep it sits (m), a random
void place(out vec3 c, out float size, out float turn) {
  // Thrown out of the hole as it is dug
  float g = clamp(uGrow * 1.6 - aFoot.w * 0.6, 0.0, 1.0);
  float r = mix(0.3, aFoot.y, g);
  c = vec3(sin(aFoot.x) * r, 0.5 * 4.0 * g * (1.0 - g) - aFoot.z - 0.35 * uGone, cos(aFoot.x) * r);
  size = g > 0.0 && uGone < 1.0 ? 1.0 - 0.4 * uGone : 0.0;
  turn = aFoot.w * 40.0 + aSpin.w * g * 4.0;
}`)

// The hole itself, painted on the floor
const HOLE_VERT = /* glsl */`
varying vec2 vAt;
void main() {
  vAt = position.xz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`
const HOLE_FRAG = /* glsl */`
uniform float uGrow;
uniform float uGone;
uniform float uSeed;
varying vec2 vAt;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  float r = length(vAt);
  vec2 q = vAt + uSeed;
  float n = noise(q * 3.2) * 0.6 + noise(q * 8.0) * 0.4;
  float pit = ${PIT_R.toFixed(2)} * uGrow;
  float rim = pit * (1.0 + 0.22 * (n - 0.5));
  // Loose earth, heaped at the rim and scattered thin further out
  float out_ = (r - rim) / max(0.05, ${HOLE_R.toFixed(2)} * uGrow - rim);
  float a = 1.0 - smoothstep(0.25, 0.95, out_ + (n - 0.5) * 0.9);
  float grain = step(0.52, noise(q * 13.0));
  vec3 soil = mix(vec3(0.060, 0.030, 0.014), vec3(0.200, 0.108, 0.048), smoothstep(0.35, 0.7, n + 0.25 - out_ * 0.3));
  soil = mix(soil, soil * 0.72, grain * 0.7);
  // Down in it: dark, the thread his drill cut winding into the middle
  float turn = atan(vAt.y, vAt.x);
  float down = r / max(0.01, rim);
  float thread = smoothstep(0.35, 0.75, 0.5 + 0.5 * sin(turn * 2.0 + log(max(0.02, down)) * 7.0));
  vec3 deep = mix(vec3(0.004, 0.002, 0.001), vec3(0.055, 0.027, 0.012), thread * smoothstep(0.15, 1.0, down));
  float in_ = 1.0 - smoothstep(0.93, 1.03, down);
  vec3 c = mix(soil * (1.0 - 0.45 * (1.0 - smoothstep(0.0, 0.16, out_))), deep, in_);
  a = max(a, in_);
  gl_FragColor = vec4(c, a * (1.0 - uGone));
  #include <colorspace_fragment>
}
`

// The thread of air round him as he flies: along +Z, from the tip of his drill back
const BORE_VERT = /* glsl */`
uniform float uGrow;
attribute vec4 aArc;
attribute vec4 aA; // where round him it starts, how far off him, how much of his length it takes, where along him
attribute vec4 aB; // its width, how fast it slips back, its tint, a random
varying float vAlong;
varying float vTint;
vec3 path(float t) {
  float k = clamp(aA.w + t * aA.z, 0.0, 1.0);
  // (Tight round the drill, wider round his shoulders, open behind his feet)
  float r = (0.10 + 0.95 * pow(k, 0.65)) * aA.y * (0.6 + 0.4 * uGrow);
  float a = aA.x + k * 8.5 - uTime * 27.0;
  return vec3(sin(a) * r, cos(a) * r, 1.55 - k * 4.1);
}
${LAY}
void main() {
  vTint = aB.z;
  lay(aB.x * taper(), uGrow > 0.01 ? uGrow * (0.75 + 0.25 * sin(uTime * 30.0 + aB.w * 6.28)) : 0.0);
}
`
const BORE_FRAG = /* glsl */`
uniform vec3 uCore;
uniform vec3 uHot;
uniform vec3 uDust;
varying float vSide;
varying float vPow;
varying float vAlong;
varying float vTint;
void main() {
  if (vPow <= 0.0) discard;
  float s = abs(vSide);
  vec3 c = mix(uCore, mix(uHot, uDust, vTint), smoothstep(0.1, 0.55, s));
  float a = (1.0 - smoothstep(0.7, 1.0, s)) * vPow;
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * 0.9);
}
`

interface Mound { root: Group; of: object | null; seen: number; run: IUniform<number>; grow: IUniform<number>; x: number; z: number }
interface Hole { root: Group; of: object | null; age: number; grow: IUniform<number>; to: number; gone: IUniform<number>; seed: IUniform<number>; n: number }

export class DrillWave extends GroundWave {
  private readonly mounds: Mound[] = []
  private readonly holes: Hole[] = []
  private readonly bursts: Bursts
  private readonly thread: { mesh: Mesh; grow: IUniform<number>; seen: number }
  private dug = 0

  /** `reach`: as far as its rings ever run (m), `dense`: so many times the slabs; `bore`: someone flies drill first. */
  constructor({ reach = DRILL_REACH, dense = 1, bore = true }: { reach?: number; dense?: number; bore?: boolean } = {}) {
    const low = sceneQuality() === 'low'
    const rnd = noise(83)
    // Slabs all over the floor, a stone thrown up by every second one
    const feet = drillFeet((low ? 0.5 : 0.95) * dense, reach)
    const geo = pieces(feet.map((f, k) => k % 3 === 2
      ? { foot: [f.x, f.z, f.d, rnd()] as const, size: 0.24 + rnd() * 0.26 }
      : { foot: [f.x, f.z, f.d, rnd()] as const, size: 0.6 + rnd() * 0.45, axis: [f.z / f.d, 0, -f.x / f.d] as const, rate: 0 }), 19, (k, r) => (k % 3 === 2 ? stone(k, r) : slab(r)))
    const dust = dustRoll(low)
    const uniforms = (): Record<string, IUniform> => ({ uFront: { value: 0 }, uReach: { value: reach }, uWake: { value: 1 } })
    super(geo, () => [
      debrisMaterial(WAVE_VERT, uniforms(), 0), ...(low ? [] : [debrisMaterial(WAVE_VERT, uniforms(), INK)]), dust.material(uniforms())
    ], reach, 5, (g, m) => (m.name === 'dust' ? dust.mesh(m) : new Mesh(g, m)))

    const n = low ? 16 : 34
    const ridge = pieces([
      { foot: [0, 0, 0, 2], size: 1, axis: [0, 1, 0], rate: 1 },
      ...Array.from({ length: n }, (_, k) => {
        const x = (rnd() + rnd() - 1) * 0.72
        return { foot: [x, (k + rnd() * 0.6) / n, 1 - Math.abs(x) * 1.1, rnd() * 0.99] as const, size: 0.3 + rnd() * 0.26 }
      })
    ], 23, (k, r) => (k ? stone(k, r) : [[rough(new SphereGeometry(0.62, low ? 7 : 10, 4, 0, Math.PI * 2, 0, Math.PI / 2), 0.13, r).scale(1, 0.72, 1).translate(0, -0.04, 0), EARTH[1]]]))
    for (let k = 0; k < MOUNDS; k++) {
      const [run, grow] = [{ value: k * 0.7 }, { value: 0 }]
      const root = solid(ridge, MOUND_VERT, { uRun: run, uGrow: grow }, low)
      this.root.add(root)
      this.mounds.push({ root, of: null, seen: 0, run, grow, x: 0, z: 0 })
    }

    const m = low ? 9 : 17
    const clods = pieces(Array.from({ length: m }, (_, k) => ({
      foot: [k * 2.39996 + rnd() * 0.5, PIT_R + 0.14 + rnd() ** 1.6 * 0.72, 0.01 + rnd() * 0.05, rnd()] as const, size: 0.17 + rnd() * 0.2
    })), 31, stone)
    const flat = new PlaneGeometry(HOLE_R * 2.3, HOLE_R * 2.3).rotateX(-Math.PI / 2)
    for (let k = 0; k < HOLES; k++) {
      const [grow, gone, seed] = [{ value: 0 }, { value: 0 }, { value: k * 7.3 }]
      const root = solid(clods, CLOD_VERT, { uGrow: grow, uGone: gone }, low)
      // (A decal: over the floor, pulled towards the eye, writing no depth)
      const paint = new Mesh(flat, new ShaderMaterial({
        uniforms: { uGrow: grow, uGone: gone, uSeed: seed }, vertexShader: HOLE_VERT, fragmentShader: HOLE_FRAG, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4
      }))
      paint.position.y = 0.03
      paint.renderOrder = 1
      root.add(paint)
      this.root.add(root)
      this.holes.push({ root, of: null, age: -1, grow, to: 0, gone, seed, n: 0 })
    }

    this.bursts = new Bursts(pieces(flights(low ? 9 : 17, rnd), 43, stone), low, this.root, BURSTS)

    const threads = low ? 9 : 16
    const strands = arcGeometry(Array.from({ length: threads }, (_, k) => {
      const long = 0.35 + rnd() * 0.4
      return [[k * 2.39996, 0.75 + rnd() * 0.45, long, rnd() * (1 - long)], [0.035 + rnd() * 0.05, 0, rnd(), rnd()]] as const
    }), low ? 12 : 18)
    const grow = { value: 0 }
    const mat = new ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uGrow: grow, uCore: { value: new Color('#fff6dc') }, uHot: { value: new Color('#ffa21f') }, uDust: { value: new Color('#a9793f') } },
      vertexShader: RIBBON + BORE_VERT, fragmentShader: BORE_FRAG, transparent: true, depthWrite: false, side: DoubleSide, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor
    })
    const mesh = ticking(new Mesh(strands, mat), mat)
    mesh.frustumCulled = false
    mesh.visible = false
    if (bore) this.root.add(mesh)
    this.thread = { mesh, grow, seen: 0 }
  }

  /** `of` digs along under (x, z): said every tick. `size`: so many times his own. */
  mound(of: object, x: number, z: number, size = 1): void {
    let m = this.mounds.find(q => q.of === of)
    if (!m) {
      m = this.mounds.find(q => !q.of) ?? this.mounds.reduce((a, b) => (b.seen < a.seen ? b : a))
      Object.assign(m, { of, x, z })
      m.grow.value = 0
    }
    const dx = x - m.x
    const dz = z - m.z
    const l = Math.hypot(dx, dz)
    // (Round corners: it swings after him)
    if (l > 0.02) {
      const want = Math.atan2(dx, dz)
      const off = Math.atan2(Math.sin(want - m.root.rotation.y), Math.cos(want - m.root.rotation.y))
      m.root.rotation.y = m.grow.value > 0 ? m.root.rotation.y + off * 0.22 : want
    }
    // (Come to where he will burst out, he works on there: it heaves in place)
    m.run.value += Math.max(l, 0.012)
    m.x = x
    m.z = z
    m.seen = 0.05
    m.root.position.set(x, 0, z)
    m.root.scale.setScalar(size)
    m.root.visible = true
  }

  private open(x: number, z: number): Hole {
    const h = this.holes.find(q => q.age < 0) ?? this.holes.reduce((a, b) => (a.n < b.n ? a : b))
    h.of = null
    h.age = 0
    h.to = 1
    h.grow.value = 0
    h.gone.value = 0
    h.n = ++this.dug
    h.seed.value = (this.dug % 40) * 3.7
    h.root.position.set(x, 0, z)
    h.root.visible = true
    return h
  }

  /** `of` bores itself into the floor at (x, z), `k` 0..1 of the way: said every tick. */
  dig(of: object, x: number, z: number, k: number): void {
    const h = this.holes.find(q => q.of === of) ?? this.open(x, z)
    h.age = 0
    h.to = 0.35 + 0.65 * k
    // (Done: it is nobody's now, the next one is another)
    h.of = k < 1 ? of : null
  }

  /** The hole he bursts out of. */
  hole(x: number, z: number): void {
    this.open(x, z)
  }

  /** Rock breaks at (x, y, z), over a floor at `floor`. */
  burst(x: number, y: number, z: number, size = 1, floor = 0): void {
    this.bursts.burst(x, y, z, size, floor)
  }

  /** He flies at (x, y, z) along `yaw`, drill first: said every tick. */
  bore(_of: object, x: number, y: number, z: number, yaw: number): void {
    const t = this.thread
    t.seen = 0.05
    t.mesh.position.set(x, y, z)
    t.mesh.rotation.y = yaw
    t.mesh.visible = true
  }

  /** Mounds running, holes in the floor, bursts lying about, and whether he bores through the air. */
  get digging(): number { return this.mounds.filter(m => m.of).length }
  get holed(): number { return this.holes.filter(h => h.age >= 0).length }
  get bursting(): number { return this.bursts.active }
  get boring(): boolean { return this.thread.mesh.visible }

  override update(dt: number, fx: Pick<Particles, 'emit'>): void {
    super.update(dt, fx)
    this.bursts.update(dt)
    for (const m of this.mounds) {
      if (!m.of) continue
      m.seen -= dt
      m.grow.value = Math.min(1, m.grow.value + (m.seen > 0 ? dt : -dt) / GROW_S)
      if (m.grow.value <= 0) {
        m.grow.value = 0
        m.of = null
        m.root.visible = false
      }
    }
    for (const h of this.holes) {
      if (h.age < 0) continue
      h.age += dt
      h.grow.value = Math.min(h.to, h.grow.value + dt / 0.22)
      h.gone.value = Math.min(1, Math.max(0, (h.age - HOLE_S) / HOLE_FADE))
      if (h.gone.value >= 1) {
        h.age = -1
        h.of = null
        h.root.visible = false
      }
    }
    const t = this.thread
    if (t.mesh.visible) {
      t.seen -= dt
      t.grow.value = Math.min(1, t.grow.value + (t.seen > 0 ? dt : -dt) / GROW_S)
      if (t.grow.value <= 0) {
        t.grow.value = 0
        t.mesh.visible = false
      }
    }
  }

  /** Earth thrown up along the front. */
  protected crest(x: number, z: number, r: number, speed: number, fx: Pick<Particles, 'emit'>): void {
    for (let k = 0; k < (this.low ? 1 : 3); k++) {
      const a = Math.random() * Math.PI * 2
      fx.emit({
        x: x + Math.sin(a) * r, y: 0.2, z: z + Math.cos(a) * r, vx: Math.sin(a) * speed * 0.3, vy: 2 + Math.random() * 2, vz: Math.cos(a) * speed * 0.3,
        color: k % 2 ? '#c99a5e' : '#6f5034', size: 0.22, sizeEnd: 0.06, life: 0.55, gravity: 8
      })
    }
  }
}
