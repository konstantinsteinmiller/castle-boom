import {
  BoxGeometry, DynamicDrawUsage, Group, IcosahedronGeometry, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OctahedronGeometry, PlaneGeometry, ShaderMaterial, type BufferGeometry, type IUniform, type Object3D
} from 'three'
import { sceneQuality } from '../engine/quality'
import { Bursts, INK, debrisMaterial, flights, noise, pieces, type Chunk } from './debris'
import { DrillWave } from './drillWave'
import type { Particles } from './particles'

/**
 * ─── The Burrow Wyrm's ground ────────────────────────────────────────────────
 *
 * The Drill Master's broken ground (`drillWave.ts`), where the wyrm has it:
 * the hole its drill bores as it dives (`dive`) and the one it bursts out of,
 * the slabs heaving up round it as far as it hits (`erupt`), the mound that
 * runs over its head. Its own is the furrow: all along its tunnel the floor
 * lies split, both edges stood up, and settles again after FURROW_S (`run`).
 * The molten rocks it spits are a shot (`weaponShots.ts` `moltenRock`); where
 * one ends it breaks into crust and embers (`spill`).
 */

/** The furrow lies open this long, then settles this long (s). */
export const FURROW_S = 2.1
export const FURROW_FADE = 0.8
/** A length of furrow every so many metres, and so many at once. */
const step = (low: boolean): number => (low ? 0.52 : 0.38)
const most = (low: boolean): number => (low ? 32 : 46)
/** How wide the ground is that heaves up round it (m, at the most). */
const HEAVE_R = 3.2
const HEAVE_SPEED = 9
const BURSTS = 6

const EARTH = ['#8a6242', '#6d4a30', '#a67c52', '#75543a'] as const
const CRUST = ['#4b3a36', '#362b2c', '#5f4840'] as const
const HOT = ['#ffb02e', '#ff7a1c', '#ffd765'] as const

const FURROW_VERT = /* glsl */`
attribute vec3 aTint;
attribute vec4 aFoot; // where across (m), where along (m), how high it comes to rest, a random
attribute vec4 aSpin;
attribute vec4 aStamp; // where (x, z), which way, when
uniform float uInk;
uniform float uNow;
varying vec3 vTint;
varying float vLit;
vec3 turned(vec3 v, float a) {
  vec3 k = aSpin.xyz;
  return v * cos(a) + cross(k, v) * sin(a) + k * dot(k, v) * (1.0 - cos(a));
}
vec3 headed(vec3 v) {
  float c = cos(aStamp.z);
  float s = sin(aStamp.z);
  return vec3(v.x * c + v.z * s, v.y, v.z * c - v.x * s);
}
void main() {
  float age = uNow - aStamp.w - aFoot.w * 0.06;
  // Thrown up as it passes under, a little too far, then it lies; at last it sinks back
  float up = smoothstep(0.0, 0.11, age) * (1.0 + 0.45 * (1.0 - smoothstep(0.1, 0.32, age)));
  float gone = smoothstep(0.0, ${FURROW_FADE.toFixed(2)}, age - ${FURROW_S.toFixed(2)} - aFoot.w * 0.25);
  up *= 1.0 - gone;
  // (No two lengths alike)
  float odd = fract(sin(aStamp.w * 91.7 + aFoot.w * 47.0) * 43758.5);
  float odder = fract(odd * 57.3);
  float turn = aSpin.w * up * (0.45 + 0.95 * odd);
  vec3 c = vec3(aFoot.x * (0.82 + 0.42 * odder), mix(-0.3, aFoot.z, up) - 0.07 * odder, aFoot.y + 0.16 * (odd - 0.5));
  // (Longer or broken short, and slewed out of the line)
  vec3 p = (position + normalize(position + vec3(1e-5)) * uInk) * (0.62 + 0.62 * odder);
  float slew = (odd - 0.5) * 1.3;
  vec3 q = turned(p, turn);
  vec3 w = headed(c + vec3(q.x * cos(slew) + q.z * sin(slew), q.y, q.z * cos(slew) - q.x * sin(slew))) + vec3(aStamp.x, 0.0, aStamp.y);
  vTint = aTint;
  vLit = dot(headed(turned(normal, turn)), normalize(vec3(0.35, 0.8, 0.5)));
  gl_Position = age <= 0.0 || gone >= 1.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(w, 1.0);
}
`
// The split itself, painted on the floor under them
const SPLIT_VERT = /* glsl */`
attribute vec4 aStamp;
uniform float uNow;
varying vec2 vAt;
varying vec2 vFloor;
varying float vOn;
void main() {
  float age = uNow - aStamp.w;
  vOn = smoothstep(0.0, 0.1, age) * (1.0 - smoothstep(${FURROW_S.toFixed(2)}, ${(FURROW_S + FURROW_FADE).toFixed(2)}, age));
  float c = cos(aStamp.z);
  float s = sin(aStamp.z);
  vAt = position.xz;
  vec3 w = vec3(position.x * c + position.z * s + aStamp.x, 0.0, position.z * c - position.x * s + aStamp.y);
  vFloor = w.xz;
  gl_Position = vOn <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(w, 1.0);
}
`
const SPLIT_FRAG = /* glsl */`
varying vec2 vAt;
varying vec2 vFloor;
varying float vOn;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  float n = noise(vFloor * 5.0) * 0.6 + noise(vFloor * 13.0) * 0.4;
  float off = abs(vAt.x) / 0.62 + (n - 0.5) * 0.5;
  float a = (1.0 - smoothstep(0.55, 0.95, off)) * (1.0 - smoothstep(0.6, 1.0, abs(vAt.y) / 0.5));
  vec3 c = mix(vec3(0.010, 0.005, 0.003), vec3(0.120, 0.062, 0.028), smoothstep(0.12, 0.6, off));
  gl_FragColor = vec4(c, a * vOn);
  if (gl_FragColor.a < 0.01) discard;
  #include <colorspace_fragment>
}
`

/** One length of furrow: a slab stood up on either side, clods between and beside them. */
export const furrowGeometry = (low: boolean): BufferGeometry => {
  const rnd = noise(29)
  const earth = (): string => EARTH[Math.floor(rnd() * EARTH.length)]!
  const list: Array<{ foot: readonly [number, number, number, number]; size: number; axis?: readonly [number, number, number]; rate?: number }> = [
    // (Hinged at its outer edge: the inner one stands up)
    { foot: [0.44, 0.02, 0.1, 0.2], size: 1, axis: [0, 0, 1], rate: -0.72 },
    { foot: [-0.43, -0.05, 0.12, 0.7], size: 1, axis: [0, 0, 1], rate: 0.8 },
    ...Array.from({ length: low ? 2 : 4 }, (_, k) => ({
      foot: [(k % 2 ? 1 : -1) * (0.12 + rnd() * 0.62), (rnd() - 0.5) * 0.36, 0.03 + rnd() * 0.05, rnd()] as const, size: 0.13 + rnd() * 0.13
    }))
  ]
  return pieces(list, 37, (k) => {
    if (k > 1) return [[new OctahedronGeometry(0.5).scale(1, 0.8, 0.9), earth()]]
    const g = new BoxGeometry(0.46, 0.13, 0.44)
    const p = g.attributes.position!
    // (Its outline broken: a corner off, no two sides alike)
    for (let i = 0; i < p.count; i++) {
      const [x, z] = [p.getX(i), p.getZ(i)]
      p.setXYZ(i, x * (z > 0 ? 0.78 : 1.06), p.getY(i), z * (x > 0 ? 0.8 : 1.08) + (k ? 0.03 : -0.03))
    }
    return [[g, EARTH[k ? 2 : 0]]]
  })
}

/** Crust off a molten rock, and every second piece still aglow. */
const ember = (k: number, rnd: () => number): Chunk =>
  k % 2 ? [[new OctahedronGeometry(0.42).scale(1, 0.8, 0.8), HOT[(k >> 1) % HOT.length]!]] : [[new IcosahedronGeometry(0.5, 0).scale(1, 0.5 + rnd() * 0.3, 0.8), CRUST[(k >> 1) % CRUST.length]!]]

export class WyrmEarth {
  /** Its own, over its own room's floor. */
  readonly wave = new DrillWave({ reach: HEAVE_R, dense: 2, bore: false })
  readonly root = new Group()
  readonly embers: Bursts
  private readonly low = sceneQuality() === 'low'
  private readonly fx: Pick<Particles, 'emit'>
  private readonly stamps: InstancedBufferAttribute
  private readonly furrow = new Group()
  private readonly now: IUniform<number> = { value: 0 }
  private next = 0
  private last = -99
  private fromX = NaN
  private fromZ = NaN
  /** Drawn once with nothing to see, so nothing is compiled in the fight. */
  private warm = 2

  constructor(fx: Pick<Particles, 'emit'>, readonly floor: number) {
    this.root.add(this.wave.root, this.furrow)
    this.wave.root.position.y = floor
    this.furrow.position.y = floor
    // (The wave's earth is said over a floor at 0)
    this.fx = { emit: p => fx.emit({ ...p, y: p.y + floor }) }
    const n = most(this.low)
    this.stamps = new InstancedBufferAttribute(new Float32Array(n * 4).fill(-99), 4)
    this.stamps.setUsage(DynamicDrawUsage)
    const many = (g: BufferGeometry): InstancedBufferGeometry => {
      const m = new InstancedBufferGeometry()
      for (const [name, a] of Object.entries(g.attributes)) m.setAttribute(name, a)
      m.setIndex(g.index)
      m.setAttribute('aStamp', this.stamps)
      m.instanceCount = n
      return m
    }
    const add = (g: BufferGeometry, mat: ShaderMaterial, order = 0): void => {
      const m = new Mesh(g, mat)
      m.frustumCulled = false
      m.renderOrder = order
      this.furrow.add(m)
    }
    const lengths = many(furrowGeometry(this.low))
    for (const ink of this.low ? [0] : [0, INK * 0.6]) add(lengths, debrisMaterial(FURROW_VERT, { uNow: this.now }, ink))
    // (A decal: over the floor, pulled towards the eye, writing no depth)
    const split = new ShaderMaterial({
      uniforms: { uNow: this.now }, vertexShader: SPLIT_VERT, fragmentShader: SPLIT_FRAG, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3
    })
    add(many(new PlaneGeometry(1.5, 1).rotateX(-Math.PI / 2).translate(0, 0.025, 0)), split, 1)
    this.furrow.visible = false
    this.embers = new Bursts(pieces(flights(this.low ? 8 : 14, noise(71)), 53, ember), this.low, this.root, BURSTS)
  }

  /** Its drill goes into the floor at (x, z), `k` 0..1 of the way; `pit`: this dive's own. */
  dive(pit: object, x: number, z: number, k: number): void {
    this.wave.dig(pit, x, z, k)
  }

  /** It tunnels on under (x, z): said every tick. */
  run(of: object, x: number, z: number): void {
    this.wave.mound(of, x, z)
    const l = Math.hypot(x - this.fromX, z - this.fromZ)
    // (A new tunnel, or its first: nothing between here and where it was)
    if (!(l < 1.5)) {
      this.fromX = x
      this.fromZ = z
      return
    }
    const by = step(this.low)
    if (l < by) return
    const yaw = Math.atan2(x - this.fromX, z - this.fromZ)
    this.stamps.setXYZW(this.next, (x + this.fromX) / 2, (z + this.fromZ) / 2, yaw, this.now.value)
    this.stamps.needsUpdate = true
    this.next = (this.next + 1) % this.stamps.count
    this.last = this.now.value
    this.furrow.visible = true
    this.fromX = x
    this.fromZ = z
  }

  /** Under (x, z), where it will come up, the ground heaves in place. */
  heave(of: object, x: number, z: number): void {
    this.wave.mound(of, x, z)
  }

  /** It bursts out of the floor, all round it broken `reach` metres wide. */
  erupt(x: number, z: number, reach: number): void {
    this.wave.hole(x, z)
    this.wave.cast(x, z, Math.min(HEAVE_R, reach), HEAVE_SPEED)
    this.wave.burst(x, 0.3, z, 1.7)
  }

  /** A molten rock breaks at (x, y, z). */
  spill(x: number, y: number, z: number, size: number): void {
    this.embers.burst(x, y, z, size, this.floor)
    for (let k = 0; k < (this.low ? 4 : 9); k++) {
      this.fx.emit({
        x, y: y - this.floor, z, vx: (Math.random() - 0.5) * 5, vy: 1.5 + Math.random() * 3.5, vz: (Math.random() - 0.5) * 5,
        color: HOT[k % 2]!, size: 0.3, sizeEnd: 0.04, life: 0.5, gravity: 8
      })
    }
  }

  /** Lengths of furrow lying open now. */
  get furrowed(): number {
    let n = 0
    for (let k = 0; k < this.stamps.count; k++) if (this.now.value - this.stamps.getW(k) < FURROW_S && this.stamps.getW(k) >= 0) n++
    return n
  }

  /** The ring gone, at once; what lies about settles by itself. */
  clear(): void {
    this.wave.halt()
  }

  update(dt: number): void {
    this.now.value += dt
    this.wave.update(dt, this.fx)
    this.embers.update(dt)
    if (this.furrow.visible && this.warm <= 0 && this.now.value - this.last > FURROW_S + FURROW_FADE + 0.4) this.furrow.visible = false
    if (this.warm > 0) this.warmUp(--this.warm > 0)
  }

  private hidden: Object3D[] = []
  private warmUp(on: boolean): void {
    if (on) {
      this.root.traverse((o) => { if (!o.visible) this.hidden.push(o) })
      for (const o of this.hidden) o.visible = true
      return
    }
    // (What the fight has shown since stays: it says so itself every tick)
    for (const o of this.hidden) o.visible = false
    this.hidden = []
  }

  dispose(): void {
    this.root.removeFromParent()
    this.root.traverse((o) => { (o as Mesh).geometry?.dispose() })
  }
}
