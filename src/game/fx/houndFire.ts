import { BufferAttribute, BufferGeometry, Color, Group, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, MeshBasicMaterial, Object3D, Vector3, Vector4, BackSide, type Points, type ShaderMaterial } from 'three'
import { sceneQuality } from '../engine/quality'
import { FIRE, fireMaterial, firePoints } from './fireGlow'
import { buildFlameShot, tickFlameShot } from './flameShot'
import { noise } from './debris'

/**
 * ─── The Steel Hound's fire ──────────────────────────────────────────────────
 *
 * The Blaze Master's fire (`fireGlow.ts`), burning where a hound has it. A jet
 * (`PuffJet`) is blown out of its mouth, and smoke out of its stacks: every
 * puff leaves from where the mouth was, and the way it looked, when that puff
 * was lit, so a jet bends and trails as the head swings. The floor burns where
 * it ran (`GroundFire`); embers with a body fall out of the sky (`EmberRain`).
 */

/** Moments a jet remembers: where it came from, over a puff's life. */
const PAST = 10

export interface JetLook {
  /** Puffs at once (half on a weak device), their life (s), size at the mouth and at the end (m). */
  n: number
  life: number
  size: readonly [number, number]
  /** How fast they leave (m/s), how the air slows them (1/s), and how they climb (m/s²). */
  speed: number
  drag: number
  rise: number
  /** How wide it opens: to the sides, and up and down (m per metre). */
  wide: readonly [number, number]
  /** Its colour as it is lit and as it goes out; how much of what is behind it hides. */
  hot: string
  cool: string
  cover: number
  /** How thick a puff is (1: solid). */
  thick: number
}

/** The breath: a jet that opens into a roaring cloud `BREATH_RANGE` out. */
export const BREATH_JET: JetLook = { n: 130, life: 0.62, size: [0.2, 1.25], speed: 15, drag: 2.1, rise: 2.2, wide: [0.42, 0.13], hot: '#ffa62a', cool: '#ff4a0e', cover: 0.72, thick: 1 }
/** What its stacks smoke: grey, lit from below where it leaves them. */
export const STACK_SMOKE: JetLook = { n: 44, life: 1.3, size: [0.32, 0.95], speed: 1.7, drag: 1.1, rise: 0.8, wide: [0.17, 0.17], hot: '#6e4431', cool: '#3a3436', cover: 1, thick: 0.42 }

const JET_VERT = /* glsl */`
#define PAST ${PAST}
uniform vec3 uFrom[PAST]; // where the mouth was, [0] now
uniform vec4 uWay[PAST]; // the way it blew, and how hard
uniform float uTime;
uniform float uSince; // s from the last moment kept to now
uniform float uStep; // s between two of them
uniform float uLife;
uniform float uSpeed;
uniform float uDrag;
uniform float uRise;
uniform vec2 uWide;
uniform vec2 uSize;
uniform float uGrow;
uniform float uFloor;
uniform float uThick;
attribute vec4 aSeed;
void main() {
  float age = fract(uTime / uLife + aSeed.x);
  float a = age * uLife;
  // Back to the moment it was lit
  float at = a < uSince ? a / max(uSince, 1e-4) : 1.0 + (a - uSince) / uStep;
  int i = int(min(at, float(PAST - 1)));
  int j = min(i + 1, PAST - 1);
  vec3 from = mix(uFrom[i], uFrom[j], fract(at));
  vec4 way = mix(uWay[i], uWay[j], fract(at));
  vec3 d = normalize(way.xyz + vec3(0.0, 1e-5, 0.0));
  vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), d) + vec3(1e-5, 0.0, 0.0));
  vec3 up = cross(d, side);
  float out_ = uSpeed * (0.62 + 0.55 * aSeed.z) * (1.0 - exp(-uDrag * a)) / uDrag * uGrow;
  float turn = aSeed.y * 6.2831853;
  float r = sqrt(fract(aSeed.y * 17.31 + aSeed.w));
  vec3 p = from + d * out_ + (side * cos(turn) * uWide.x + up * sin(turn) * uWide.y) * r * (out_ + 0.03 * uGrow);
  p.y += uRise * a * a * (0.5 + aSeed.w) * uGrow;
  float size = mix(uSize.x, uSize.y, sqrt(age)) * (0.75 + 0.5 * aSeed.w) * uGrow;
  // (off the floor it rolls on)
  p.y = max(p.y, uFloor + size * 0.4);
  puff(modelViewMatrix * vec4(p, 1.0), size, aSeed.w < way.w ? age : -1.0);
  vAlpha *= uThick;
}
`

const seeds = (n: number, seed: number): BufferGeometry => {
  const rnd = noise(seed)
  const s = new Float32Array(n * 4)
  for (let k = 0; k < n; k++) s.set([k / n, rnd(), rnd(), rnd()], k * 4)
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3))
  g.setAttribute('aSeed', new BufferAttribute(s, 4))
  return g
}

/** Drawn only while its owner keeps it going: nothing hangs in the air frozen. */
const alive = (p: Points): { seen: number } => {
  const q = { seen: 0 }
  const draw = p.onBeforeRender
  p.onBeforeRender = (...a) => {
    draw.apply(p, a)
    if (++q.seen > 4) p.visible = false
  }
  return q
}

export class PuffJet {
  readonly points: Points
  private readonly mat: ShaderMaterial
  private readonly from = Array.from({ length: PAST }, () => new Vector3())
  private readonly way = Array.from({ length: PAST }, () => new Vector4())
  private readonly step: number
  private readonly life: number
  private readonly keep: { seen: number }
  private clock = 0
  private since = 0
  private left = 0

  /** `size`: of whoever blows it (1: the hound as it fights). */
  constructor(o: JetLook, size = 1, seed = 7) {
    this.life = o.life
    this.step = o.life / (PAST - 2)
    this.mat = fireMaterial(JET_VERT, {
      uFrom: { value: this.from }, uWay: { value: this.way }, uTime: { value: 0 }, uSince: { value: 0 }, uStep: { value: this.step },
      uLife: { value: o.life }, uSpeed: { value: o.speed }, uDrag: { value: o.drag }, uRise: { value: o.rise },
      uWide: { value: [...o.wide] }, uSize: { value: [...o.size] }, uGrow: { value: size }, uFloor: { value: 0 }, uThick: { value: o.thick },
      uColor: { value: new Color(o.cool) }, uHot: { value: new Color(o.hot) }, uCover: { value: o.cover }
    })
    this.points = firePoints(seeds(Math.round(o.n * (sceneQuality() === 'low' ? 0.5 : 1)), seed), this.mat)
    this.points.visible = false
    this.keep = alive(this.points)
  }

  /** A frame on: it blows from `from` along `way` (its parent's frame) at `power` 0..1, over a floor at `floor`. */
  update(dt: number, from: Vector3, way: Vector3, power: number, floor = 0): void {
    this.keep.seen = 0
    this.left = power > 0.001 ? this.life + 0.1 : this.left - dt
    const on = this.left > 0
    if (on && !this.points.visible) {
      // It starts here: it has no past
      for (let k = 0; k < PAST; k++) {
        this.from[k]!.copy(from)
        this.way[k]!.set(way.x, way.y, way.z, 0)
      }
      this.since = 0
    }
    this.points.visible = on
    if (!on) return
    this.clock += dt
    this.since += dt
    if (this.since >= this.step) {
      for (let k = PAST - 1; k > 0; k--) {
        this.from[k]!.copy(this.from[k - 1]!)
        this.way[k]!.copy(this.way[k - 1]!)
      }
      this.since = 0
    }
    this.from[0]!.copy(from)
    this.way[0]!.set(way.x, way.y, way.z, power)
    this.mat.uniforms.uTime!.value = this.clock
    this.mat.uniforms.uSince!.value = this.since
    this.mat.uniforms.uFloor!.value = floor
  }

  stop(): void {
    this.left = 0
    this.points.visible = false
  }

  dispose(): void {
    this.points.removeFromParent()
    this.points.geometry.dispose()
    this.mat.dispose()
  }
}

// ─── The floor on fire ───────────────────────────────────────────────────────

/** Places that can burn at once, and flames in each. */
const SPOTS = 36
const TONGUES = 13

const GROUND_VERT = /* glsl */`
uniform vec4 uSpot[${SPOTS}]; // where, and when it was lit
uniform float uBurn[${SPOTS}]; // how long it burns
uniform float uTime;
attribute vec4 aSeed;
attribute float aOn;
void main() {
  int i = int(aOn + 0.5);
  vec4 s = uSpot[i];
  float t = uTime - s.w;
  float burn = uBurn[i];
  // Catches at once, dies down over its last third
  float k = t < 0.0 || t > burn ? 0.0 : smoothstep(0.0, 0.16, t) * (1.0 - smoothstep(burn * 0.62, burn, t));
  float life = 0.34 + 0.24 * aSeed.z;
  float age = fract(uTime / life + aSeed.x);
  float turn = aSeed.y * 6.2831853;
  float r = sqrt(aSeed.w) * 0.48;
  // High in the middle, licking in to it as they climb
  float tall = (1.25 - 1.5 * r) * (0.7 + 0.6 * aSeed.z) * (0.45 + 0.55 * k);
  vec3 p = s.xyz + vec3(cos(turn) * r * (1.0 - 0.5 * age), 0.24 + tall * age, sin(turn) * r * (1.0 - 0.5 * age));
  p.x += sin(uTime * 7.0 + aSeed.y * 40.0) * 0.07 * age;
  puff(modelViewMatrix * vec4(p, 1.0), mix(0.56, 0.12, age) * (0.4 + 0.6 * k), k > 0.01 ? age : -1.0);
}
`

export class GroundFire {
  readonly points: Points
  private readonly mat: ShaderMaterial
  private readonly spot = Array.from({ length: SPOTS }, () => new Vector4(0, 0, 0, -99))
  private readonly burn = new Array<number>(SPOTS).fill(0)
  private readonly keep: { seen: number }
  private next = 0
  private clock = 0
  private until = 0

  constructor() {
    const per = sceneQuality() === 'low' ? 7 : TONGUES
    const g = seeds(SPOTS * per, 31)
    g.setAttribute('aOn', new BufferAttribute(new Float32Array(SPOTS * per).map((_, k) => Math.floor(k / per)), 1))
    const s = g.attributes.aSeed as BufferAttribute
    for (let k = 0; k < s.count; k++) s.setX(k, ((k % per) + 0.37 * Math.floor(k / per)) / per)
    this.mat = fireMaterial(GROUND_VERT, {
      uSpot: { value: this.spot }, uBurn: { value: this.burn }, uTime: { value: 0 },
      uColor: { value: new Color(FIRE.color) }, uHot: { value: new Color('#ffa22a') }, uCover: { value: 0.68 }
    })
    this.points = firePoints(g, this.mat)
    this.points.visible = false
    this.keep = alive(this.points)
  }

  light(x: number, y: number, z: number, burn: number): void {
    this.spot[this.next]!.set(x, y, z, this.clock)
    this.burn[this.next] = burn
    this.next = (this.next + 1) % SPOTS
    this.until = Math.max(this.until, this.clock + burn)
  }

  update(dt: number): void {
    this.keep.seen = 0
    this.clock += dt
    this.points.visible = this.clock < this.until
    this.mat.uniforms.uTime!.value = this.clock
  }

  clear(): void {
    for (const s of this.spot) s.w = -99
    this.until = 0
    this.points.visible = false
  }

  dispose(): void {
    this.points.removeFromParent()
    this.points.geometry.dispose()
    this.mat.dispose()
  }
}

// ─── Embers out of the sky ───────────────────────────────────────────────────

/** A clinker: black crust, its cracks and one side still molten. */
const clinker = (): BufferGeometry => {
  const rnd = noise(17)
  const g = new IcosahedronGeometry(0.2, 1)
  const p = g.attributes.position!
  // (the same shake for corners that share a place: no gaps)
  const shake = new Map<string, number>()
  const v = new Vector3()
  for (let k = 0; k < p.count; k++) {
    v.fromBufferAttribute(p, k)
    const key = `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`
    if (!shake.has(key)) shake.set(key, 0.78 + rnd() * 0.42)
    v.multiplyScalar(shake.get(key)!)
    p.setXYZ(k, v.x, v.y, v.z)
  }
  const col = new Float32Array(p.count * 3)
  const c = new Color()
  for (let k = 0; k < p.count; k += 3) {
    c.set(rnd() < 0.34 ? (rnd() < 0.4 ? '#ffd24a' : '#ff7a1a') : rnd() < 0.5 ? '#3a2622' : '#241816')
    for (let q = 0; q < 3; q++) c.toArray(col, (k + q) * 3)
  }
  g.setAttribute('color', new BufferAttribute(col, 3))
  return g
}

/** Up to `n` clinkers in the air, each in its own fire. */
export class EmberRain {
  readonly root = new Group()
  private readonly rock: InstancedMesh
  private readonly ink: InstancedMesh
  private readonly fires: Points[]
  private readonly o = new Object3D()
  private used = 0

  constructor(n: number) {
    const g = clinker()
    this.rock = new InstancedMesh(g, new MeshBasicMaterial({ vertexColors: true, toneMapped: false }), n)
    this.ink = new InstancedMesh(g, new MeshBasicMaterial({ color: '#141014', side: BackSide }), n)
    for (const m of [this.rock, this.ink]) {
      m.instanceMatrix = new InstancedBufferAttribute(new Float32Array(n * 16), 16)
      m.frustumCulled = false
      m.count = 0
      this.root.add(m)
    }
    this.fires = Array.from({ length: n }, () => {
      const f = buildFlameShot()
      f.visible = false
      this.root.add(f)
      return f
    })
  }

  begin(time: number): void {
    this.used = 0
    tickFlameShot(time)
  }

  /** One of them, falling along `way` (unit), `spin` rad into its tumble. */
  put(x: number, y: number, z: number, way: Vector3, spin: number, size = 1): void {
    const k = this.used++
    if (k >= this.fires.length) return
    const o = this.o
    o.position.set(x, y, z)
    o.rotation.set(spin, spin * 0.7 + k, k * 2)
    o.scale.setScalar(size)
    o.updateMatrix()
    this.rock.setMatrixAt(k, o.matrix)
    o.scale.setScalar(size * 1.13)
    o.updateMatrix()
    this.ink.setMatrixAt(k, o.matrix)
    const f = this.fires[k]!
    f.visible = true
    f.position.set(x, y, z)
    f.lookAt(x + way.x, y + way.y, z + way.z)
    f.scale.setScalar(size * 1.25)
  }

  end(): void {
    const n = Math.min(this.used, this.fires.length)
    this.rock.count = this.ink.count = n
    this.rock.visible = this.ink.visible = n > 0
    this.rock.instanceMatrix.needsUpdate = this.ink.instanceMatrix.needsUpdate = true
    this.fires.forEach((f, k) => { f.visible = k < n })
  }

  dispose(): void {
    this.root.removeFromParent()
    this.rock.geometry.dispose()
    for (const m of [this.rock, this.ink]) {
      ;(m.material as MeshBasicMaterial).dispose()
      m.dispose()
    }
  }
}
