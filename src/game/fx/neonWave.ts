import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, CustomBlending, DoubleSide, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, type IUniform, type Object3D
} from 'three'
import { sceneQuality } from '../engine/quality'
import { arcTime } from './arcs'
import { TELL_GLSL } from './floorTell'
import { GroundWave } from './groundWave'
import type { Particles } from './particles'

/**
 * ─── The Neon Master's light (what he has for an element) ────────────────────
 *
 * Tubes of pink and violet light, and the equaliser he wears on his chest. His
 * ring attacks are three tubes running outwards with a floor full of
 * equaliser bars leaping up behind them, drawn where they hit (`GroundWave`);
 * his laser grid's cross is a fence of the same tubes (`fence`). His blades
 * leave light in the air: two trails round him while he spins (`blades`, hung
 * on his body), a crescent where he cuts (`slash`). And before he dashes, the
 * line he will take lies on the floor (`lane`). Uniforms only: nothing is
 * uploaded per frame.
 */

/** How far a wave can run (m). */
export const NEON_REACH = 13
/** How far his blades cut round his middle (m): what the trails show. */
export const BLADE_OUT = 1.6
export const NEON_PINK = '#ff3fd2'
export const NEON_VIOLET = '#8a4cff'
/** Fences and crescents at once, how long they take to come and go (s). */
const FENCES = 5
const SLASHES = 8
const FENCE_S = 0.14
const SPIN_S = 0.09
const LANE_S = 0.1
export const SLASH_S = 0.26

const COMMON = /* glsl */`
uniform float uTime;
uniform vec3 uPink;
uniform vec3 uViolet;
`
/** Light in the air: it adds, and covers some of what is behind it (it must
 *  show on a pale floor as well as against his night). `tube`: a white heart
 *  in its colour, `d` off its middle, `w` thick. */
const LIGHT = /* glsl */`
${COMMON}
vec4 tube(vec3 col, float d, float w) {
  float s = abs(d) / w;
  float heart = 1.0 - smoothstep(0.12, 0.34, s);
  float body = 1.0 - smoothstep(0.30, 0.52, s);
  float glow = exp(-s * 1.7) * 0.5;
  return vec4(mix(col, vec3(1.0), heart * 0.85), max(body, glow));
}
void lay(vec3 c, float a) {
  if (a < 0.004) discard;
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * 0.6);
}
`
const uniformsOf = (own: Record<string, IUniform>): Record<string, IUniform> => ({
  uTime: { value: 0 }, uPink: { value: new Color(NEON_PINK) }, uViolet: { value: new Color(NEON_VIOLET) }, ...own
})
export const lightMaterial = (vertex: string, fragment: string, own: Record<string, IUniform>): ShaderMaterial => new ShaderMaterial({
  uniforms: uniformsOf(own), vertexShader: `uniform float uTime;\n${vertex}`, fragmentShader: LIGHT + fragment,
  transparent: true, depthWrite: false, side: DoubleSide, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor
})
export const ticking = (mesh: Mesh, m: ShaderMaterial, order: number): Mesh => {
  mesh.frustumCulled = false
  mesh.renderOrder = order
  mesh.onBeforeRender = () => {
    m.uniforms.uTime!.value = arcTime()
    m.uniformsNeedUpdate = true
  }
  return mesh
}

/** A sheet of `u` × `v` pieces: `aCut` runs 0..1 along both, `more` its third and fourth. */
export const sheet = (list: ReadonlyArray<{ u: number; v: number; more?: readonly [number, number] }>): BufferGeometry => {
  const cut: number[] = []
  const idx: number[] = []
  for (const { u, v, more = [0, 0] } of list) {
    const o = cut.length / 4
    for (let i = 0; i <= u; i++) {
      for (let j = 0; j <= v; j++) cut.push(i / u, j / v, more[0], more[1])
      if (i === u) break
      for (let j = 0; j < v; j++) {
        const a = o + i * (v + 1) + j
        idx.push(a, a + v + 1, a + 1, a + 1, a + v + 1, a + v + 2)
      }
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array((cut.length / 4) * 3), 3))
  g.setAttribute('aCut', new BufferAttribute(new Float32Array(cut), 4))
  g.setIndex(idx)
  return g
}

// ─── The ring: its tubes, and the equaliser behind them ──────────────────────

/** How high the tubes stand (m), and the tallest bar. */
const TALL = 0.95
export const BAR_TALL = 1.35
const RING_VERT = /* glsl */`
uniform float uFront;
uniform float uReach;
uniform float uWake;
attribute vec4 aCut;
varying float vY;
varying float vOn;
varying float vRound;
void main() {
  float a = aCut.x * 6.2831853;
  float r = min(uFront, uReach);
  vOn = uFront < 0.0 ? 0.0 : smoothstep(0.1, 0.8, r) * (1.0 - smoothstep(0.0, uWake * 0.3, uFront - uReach));
  vY = aCut.y * ${TALL.toFixed(2)};
  vRound = a;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(sin(a) * r, vY, cos(a) * r, 1.0);
}
`
/** Three tubes, one over the other (`y` m up), a haze of light between them. */
const TUBES = /* glsl */`
vec4 tubes(float y, float beat) {
  vec4 a = tube(uPink, y - 0.12, 0.13);
  vec4 b = tube(uViolet, y - 0.44, 0.10);
  vec4 c = tube(uPink, y - 0.74, 0.08);
  vec4 t = a.a > b.a ? a : b;
  t = t.a > c.a ? t : c;
  float haze = 0.16 * (1.0 - y / ${TALL.toFixed(2)}) * beat;
  return vec4(mix(uPink, t.rgb, smoothstep(0.0, 0.2, t.a)), max(t.a, haze));
}
`
const RING_FRAG = /* glsl */`
${TUBES}
varying float vY;
varying float vOn;
varying float vRound;
void main() {
  vec4 t = tubes(vY, 0.7 + 0.3 * sin(vRound * 12.0 + uTime * 14.0));
  lay(t.rgb, t.a * vOn);
}
`
const BAR_VERT = /* glsl */`
uniform float uFront;
uniform float uReach;
uniform float uWake;
uniform float uTime;
attribute vec4 aFoot; // where it stands (x, z), how far out, a random
varying float vY;
varying float vTop;
varying float vLit;
void main() {
  float age = (uFront - aFoot.z) / uWake;
  bool on = age > 0.0 && age < 1.0 && aFoot.z <= uReach && uFront >= 0.0;
  // It leaps as the front passes, and drops back a lamp at a time, twitching to a beat
  float h = smoothstep(0.0, 0.07, age) * pow(max(0.0, 1.0 - age), 1.4) * (0.35 + 0.65 * aFoot.w);
  h *= 0.84 + 0.16 * sin(uTime * 31.0 + aFoot.w * 50.0);
  h = ceil(h * ${BAR_TALL.toFixed(2)} * 8.0) / 8.0;
  vY = position.y * h;
  vTop = h;
  vLit = abs(normal.y) > 0.5 ? 1.0 : 0.72 + 0.28 * abs(normal.z);
  gl_Position = on && h > 0.01 ? projectionMatrix * modelViewMatrix * vec4(aFoot.x + position.x, vY + 0.01, aFoot.y + position.z, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}
`
const BAR_FRAG = /* glsl */`
${COMMON}
varying float vY;
varying float vTop;
varying float vLit;
void main() {
  // Lamps an eighth of a metre high, black between them
  float lamp = smoothstep(0.10, 0.16, fract(vY * 8.0)) * (1.0 - smoothstep(0.80, 0.86, fract(vY * 8.0)));
  vec3 c = mix(uViolet, uPink, smoothstep(0.1, 0.7, vY));
  c = mix(c, vec3(1.0, 0.86, 0.98), smoothstep(vTop - 0.13, vTop - 0.12, vY) * (vLit > 0.99 ? 0.15 : 0.55));
  gl_FragColor = vec4(mix(vec3(0.012, 0.006, 0.03), c * vLit, vLit > 0.99 ? 1.0 : lamp), 1.0);
  #include <colorspace_fragment>
}
`

/** Where the equaliser's bars stand: rings of them, `gap` m apart. */
export const neonBars = (gap: number, reach = NEON_REACH): Array<{ x: number; z: number; d: number; a: number }> => {
  const out: Array<{ x: number; z: number; d: number; a: number }> = []
  for (let d = gap; d <= reach; d += gap) {
    const n = Math.round((Math.PI * 2 * d) / gap)
    for (let k = 0; k < n; k++) {
      const a = ((k + (Math.round(d / gap) % 2) * 0.5) / n) * Math.PI * 2
      out.push({ x: Math.sin(a) * d, z: Math.cos(a) * d, d, a })
    }
  }
  return out
}

const barGeometry = (gap: number, reach?: number): BufferGeometry => {
  const box = new BoxGeometry(0.2, 1, 0.12).translate(0, 0.5, 0).toNonIndexed()
  const p = box.attributes.position!
  const n = box.attributes.normal!
  const pos: number[] = []
  const nor: number[] = []
  const foot: number[] = []
  let seed = 91
  for (const b of neonBars(gap, reach)) {
    seed = (seed * 16807) % 2147483647
    const [s, c] = [Math.sin(b.a), Math.cos(b.a)]
    for (let i = 0; i < p.count; i++) {
      // (Its underside is never seen)
      if (n.getY(i) < -0.5) continue
      const [x, z] = [p.getX(i), p.getZ(i)]
      pos.push(x * c + z * s, p.getY(i), z * c - x * s)
      // (which face it is stays its own: lit the same all round the ring)
      nor.push(n.getX(i), n.getY(i), n.getZ(i))
      foot.push(b.x, b.z, b.d, seed / 2147483647)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3))
  g.setAttribute('aFoot', new BufferAttribute(new Float32Array(foot), 4))
  return g
}

// ─── The laser grid's fence ──────────────────────────────────────────────────

const FENCE_VERT = /* glsl */`
uniform float uWide;
uniform float uGrow;
attribute vec4 aCut; // along it, over it (or back along the floor), 1: the light it leaves on the floor
varying vec2 vAt;
varying float vFloor;
void main() {
  float x = (aCut.x * 2.0 - 1.0) * uWide;
  vFloor = aCut.z;
  vAt = vec2(aCut.x * 2.0 - 1.0, aCut.z > 0.5 ? aCut.y : aCut.y * ${TALL.toFixed(2)});
  vec3 p = aCut.z > 0.5 ? vec3(x, 0.035, -aCut.y * 3.2 * uGrow) : vec3(x, vAt.y * uGrow, 0.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`
const FENCE_FRAG = /* glsl */`
${TUBES}
uniform float uGrow;
varying vec2 vAt;
varying float vFloor;
void main() {
  float x = abs(vAt.x);
  if (vFloor > 0.5) {
    // Burnt into the floor: its two ends' lines and the glow between them, dying behind it
    vec4 e = tube(uPink, x - 0.90, 0.10);
    float bars = 0.22 * step(0.5, fract(vAt.y * 9.0 - uTime * 2.0));
    lay(mix(uViolet, e.rgb, e.a), max(e.a, bars) * (1.0 - vAt.y) * (1.0 - vAt.y) * uGrow);
    return;
  }
  vec4 t = tubes(vAt.y, 0.7 + 0.3 * sin(vAt.x * 9.0 - uTime * 30.0));
  // A lamp at either end holds the tubes
  float post = smoothstep(0.90, 0.92, x) * (1.0 - smoothstep(0.97, 1.0, x)) * step(vAt.y, 0.86);
  lay(mix(t.rgb, vec3(1.0, 0.85, 0.98), post), max(t.a * (1.0 - smoothstep(0.96, 1.0, x)), post) * uGrow);
}
`

// ─── His blades' light ───────────────────────────────────────────────────────

/** The trails hang between these (m out, m up): the blades' roots and tips. */
const TRAIL = { in: 0.62, out: BLADE_OUT, low: 1.06, high: 1.5 } as const
const SPIN_VERT = /* glsl */`
uniform float uGrow;
attribute vec4 aCut; // how far behind the blade, root to tip, which blade (+1 his right)
varying vec3 vAt;
void main() {
  // (He turns towards his left: the light hangs back the other way)
  float a = aCut.x * 3.0;
  float r = mix(${TRAIL.in.toFixed(2)}, ${TRAIL.out.toFixed(2)}, aCut.y) * (0.7 + 0.3 * uGrow);
  float y = mix(${TRAIL.high.toFixed(2)}, ${TRAIL.low.toFixed(2)}, aCut.y) + 0.10 * aCut.x * aCut.z;
  vAt = aCut.xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(aCut.z * cos(a) * r, y, aCut.z * sin(a) * r, 1.0);
}
`
const SPIN_FRAG = /* glsl */`
uniform float uGrow;
varying vec3 vAt;
void main() {
  vec3 col = vAt.z > 0.0 ? uViolet : uPink;
  float back = 1.0 - vAt.x;
  // Bright at the tip's edge, streaked inside, gone half a turn behind
  vec4 rim = tube(col, vAt.y - 0.90, 0.16);
  float streak = 0.5 + 0.5 * sin(vAt.y * 34.0 + vAt.x * 3.0);
  float sheet_ = (0.34 + 0.40 * streak) * smoothstep(0.0, 0.5, vAt.y);
  lay(mix(col, rim.rgb, rim.a), max(rim.a, sheet_) * pow(back, 1.4) * uGrow);
}
`
const SLASH_VERT = /* glsl */`
uniform float uAge; // 0..1
uniform float uSide;
attribute vec4 aCut; // along the cut, inside to outside
varying vec2 vAt;
void main() {
  float a = (aCut.x - 0.5) * 2.7 * uSide;
  // A crescent: thin at both ends
  float w = 0.52 * sin(3.14159 * (0.03 + 0.94 * aCut.x));
  float r = 1.72 + 0.25 * uAge - w * (1.0 - aCut.y);
  vAt = aCut.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(sin(a) * r, uSide * 0.22 * sin(a), cos(a) * r, 1.0);
}
`
const SLASH_FRAG = /* glsl */`
uniform float uAge;
uniform vec3 uTint;
varying vec2 vAt;
void main() {
  // The cut runs along it and dies from its start
  float head = uAge * 2.2;
  float on = (1.0 - smoothstep(head - 0.05, head, vAt.x)) * smoothstep(uAge * 1.7 - 1.0, uAge * 1.7 - 0.35, vAt.x);
  vec4 rim = tube(uTint, vAt.y - 0.82, 0.30);
  lay(mix(uTint, rim.rgb, rim.a), max(rim.a, 0.55 * vAt.y * vAt.y) * on * (1.0 - uAge * uAge));
}
`

// ─── The line of his dash ────────────────────────────────────────────────────

const LANE_VERT = /* glsl */`
uniform float uLong;
uniform float uWide;
attribute vec4 aCut; // across, along
varying vec2 vAt; // metres across, metres along
void main() {
  vAt = vec2((aCut.x * 2.0 - 1.0) * uWide, aCut.y * uLong);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vAt.x, 0.045, vAt.y, 1.0);
}
`
const LANE_FRAG = /* glsl */`
uniform float uLong;
uniform float uWide;
uniform float uGrow;
uniform float uDue; // 0..1: how near the dash is
varying vec2 vAt;
${TELL_GLSL}
void main() {
  vec4 c = tellLane(uPink, vec2(vAt.x, vAt.y - 0.5), uWide - 0.05, uLong - 0.55, uDue, 0.0, uTime, 0.0);
  c.a *= uGrow;
  tellOut(c);
}
`

interface Shown { mesh: Mesh; mat: ShaderMaterial; seen: number; grow: number }

export class NeonWave extends GroundWave {
  /** The trails of his two blades: hang it on the body that spins (`Enemy.root`). */
  readonly blades: Object3D
  private readonly spinning: Shown
  private readonly line: Shown
  private readonly fences: Array<Shown & { of: object | null }> = []
  private readonly cuts: Array<{ mesh: Mesh; mat: ShaderMaterial; age: number }> = []

  /** `own`: a mini-boss's (the Glitch Stalker's): only the rings, the cuts and the lane, its
   *  bars `gap` m apart as far as it reaches, this colour for his violet, on its floor. */
  constructor(private readonly own?: { reach: number; gap: number; second: string; floor: number }) {
    const low = sceneQuality() === 'low'
    const tubes = sheet([{ u: low ? 48 : 96, v: 1 }])
    const far = own?.reach ?? NEON_REACH
    const mine = (): Record<string, IUniform> => ({ uFront: { value: 0 }, uReach: { value: far }, uWake: { value: 1 }, ...(own ? { uViolet: { value: new Color(own.second) } } : {}) })
    super(barGeometry(own?.gap ?? (low ? 1.3 : 0.95), far), () => [
      new ShaderMaterial({ name: 'bars', uniforms: uniformsOf(mine()), vertexShader: BAR_VERT, fragmentShader: BAR_FRAG }),
      lightMaterial(RING_VERT, RING_FRAG, mine())
    ], far, 3.4, (geo, m) => (m.name === 'bars' ? ticking(new Mesh(geo, m), m, 0) : ticking(new Mesh(tubes, m), m, 6)))

    const shown = (geo: BufferGeometry, vertex: string, fragment: string, order: number, uniforms: Record<string, IUniform> = {}): Shown => {
      const mat = lightMaterial(vertex, fragment, { uGrow: { value: 0 }, ...(own ? { uViolet: { value: new Color(own.second) } } : {}), ...uniforms })
      const mesh = ticking(new Mesh(geo, mat), mat, order)
      mesh.visible = false
      return { mesh, mat, seen: 0, grow: 0 }
    }
    const n = low ? 14 : 26
    this.spinning = shown(sheet([{ u: n, v: 2, more: [1, 0] }, { u: n, v: 2, more: [-1, 0] }]), SPIN_VERT, SPIN_FRAG, 7)
    this.blades = this.spinning.mesh
    this.line = shown(sheet([{ u: 1, v: 1 }]), LANE_VERT, LANE_FRAG, 4, { uLong: { value: 1 }, uWide: { value: 1 }, uDue: { value: 0 } })
    this.root.add(this.line.mesh)
    const fence = sheet([{ u: 1, v: 1 }, { u: 1, v: 1, more: [1, 0] }])
    for (let k = 0; !own && k < FENCES; k++) {
      const f = { ...shown(fence, FENCE_VERT, FENCE_FRAG, 6, { uWide: { value: 1 } }), of: null }
      this.fences.push(f)
      this.root.add(f.mesh)
    }
    const cut = sheet([{ u: low ? 12 : 22, v: 1 }])
    for (let k = 0; k < (own ? 4 : SLASHES); k++) {
      const mat = lightMaterial(SLASH_VERT, SLASH_FRAG, { uAge: { value: 0 }, uSide: { value: 1 }, uTint: { value: new Color(NEON_PINK) } })
      const mesh = ticking(new Mesh(cut, mat), mat, 7)
      mesh.visible = false
      this.cuts.push({ mesh, mat, age: -1 })
      this.root.add(mesh)
    }
  }

  /** His blades draw their light round him: said every tick while he spins. */
  spin(): void {
    this.spinning.seen = 0.03
    this.spinning.mesh.visible = true
  }

  /** How much of the trails is there (0..1). */
  get spun(): number {
    return this.spinning.grow
  }

  /** The line he will dash along: from (x, z) the way `yaw`, `long` m, `wide`
   *  to each side; `due` 0..1: how near it is. Said every tick. */
  lane(x: number, z: number, yaw: number, long: number, wide: number, due: number): void {
    const l = this.line
    l.seen = 0.03
    l.mesh.visible = true
    l.mesh.position.set(x, 0, z)
    l.mesh.rotation.y = yaw
    l.mat.uniforms.uLong!.value = long
    l.mat.uniforms.uWide!.value = wide
    l.mat.uniforms.uDue!.value = due
  }

  /** How plainly that line shows (0..1). */
  get marked(): number {
    return this.line.grow
  }

  /** A fence of light at (x, z) running along (dx, dz), `wide` m to each side:
   *  said every tick by whatever it is (`of`). */
  fence(of: object, x: number, z: number, dx: number, dz: number, wide: number): void {
    let f = this.fences.find(q => q.of === of)
    if (!f) {
      f = this.fences.find(q => !q.of) ?? this.fences.reduce((a, b) => (b.seen < a.seen ? b : a))
      f.of = of
      f.grow = 0
    }
    f.seen = 0.05
    f.mesh.position.set(x, 0, z)
    f.mesh.rotation.y = Math.atan2(dx, dz)
    f.mesh.visible = true
    f.mat.uniforms.uWide!.value = wide
  }

  /** Fences standing now. */
  get fenced(): number {
    return this.fences.filter(f => f.of).length
  }

  /** A cut in the air at (x, y, z), the way `yaw`: `side` 1 from his right to
   *  his left, −1 back again. */
  slash(x: number, y: number, z: number, yaw: number, side: number, color: string = NEON_PINK): void {
    const s = this.cuts.find(q => q.age < 0) ?? this.cuts.reduce((a, b) => (b.age > a.age ? b : a))
    s.age = 0
    s.mesh.position.set(x, y, z)
    s.mesh.rotation.y = yaw
    s.mesh.visible = true
    s.mat.uniforms.uAge!.value = 0
    s.mat.uniforms.uSide!.value = side
    ;(s.mat.uniforms.uTint!.value as Color).set(color)
  }

  /** Cuts hanging in the air now. */
  get slashes(): number {
    return this.cuts.filter(s => s.age >= 0).length
  }

  private step(s: Shown, dt: number, over: number): boolean {
    if (!s.mesh.visible) return false
    s.seen -= dt
    s.grow = Math.min(1, Math.max(0, s.grow + (s.seen > 0 ? dt : -dt) / over))
    s.mat.uniforms.uGrow!.value = s.grow
    if (s.grow > 0) return true
    s.mesh.visible = false
    return false
  }

  override update(dt: number, fx: Pick<Particles, 'emit'>): void {
    super.update(dt, fx)
    this.step(this.spinning, dt, SPIN_S)
    this.step(this.line, dt, LANE_S)
    for (const f of this.fences) if (f.of && !this.step(f, dt, FENCE_S)) f.of = null
    for (const s of this.cuts) {
      if (s.age < 0) continue
      s.age += dt / SLASH_S
      s.mat.uniforms.uAge!.value = Math.min(1, s.age)
      if (s.age >= 1) {
        s.age = -1
        s.mesh.visible = false
      }
    }
  }

  /** Sparks of light off the tubes. */
  protected crest(x: number, z: number, r: number, speed: number, fx: Pick<Particles, 'emit'>): void {
    for (let k = 0; k < (this.low ? 1 : 2); k++) {
      const a = Math.random() * Math.PI * 2
      fx.emit({
        x: x + Math.sin(a) * r, y: 0.4 + (this.own?.floor ?? 0), z: z + Math.cos(a) * r, vx: Math.sin(a) * speed * 0.4, vy: 1.5 + Math.random() * 1.5, vz: Math.cos(a) * speed * 0.4,
        color: Math.random() < 0.5 ? NEON_PINK : this.own?.second ?? NEON_VIOLET, size: 0.22, sizeEnd: 0.03, life: 0.45, gravity: 5
      })
    }
  }
}
