import { BufferAttribute, BufferGeometry, Group, IcosahedronGeometry, Mesh, Vector3, Vector4, type Object3D, type ShaderMaterial } from 'three'
import { sceneQuality } from '../engine/quality'
import { Bursts, flights, noise, pieces } from './debris'
import { TideWave, spray, ticking, waterMaterial } from './tideWave'
import type { Particles } from './particles'

/**
 * ─── The Puffer Matriarch's water ────────────────────────────────────────────
 *
 * The Tide Master's (`tideWave.ts`), where she has it: his breaker runs out
 * from under her as she lands and from a mine as it bursts, as far as either
 * hits, drops as big as fists flying off it (`splash`); a small pool of his
 * turns where she comes up out of the floor (`well`). Her own is the jet
 * (`hose`): a rope of water from her lips down to the floor, and behind it the
 * floor lies wet and dries again. It all moves in the shaders: only uniforms
 * change.
 */

/** How wide the jet is where it leaves her lips and where it lands (m). */
const JET_THIN = 0.17
const JET_WIDE = 0.5
/** How fast it runs out (m/s), how long it takes to fall in on itself (s). */
const JET_OUT = 26
const JET_FALL = 0.16
/** The floor stays wet this long behind it, then dries this long (s). */
export const WET_S = 1.1
export const DRY_S = 0.9
const BURSTS = 6
const DROPS = ['#4fb8ec', '#8fe2fa', '#3a9fe4', '#b8f0ff'] as const

const JET_VERT = /* glsl */`
uniform float uTime;
uniform vec3 uFrom;  // her lips, over the floor
uniform float uYaw;
uniform float uLen;  // how far it has run (m)
uniform float uFar;  // where it meets the floor (m)
uniform float uGrow;
uniform float uBend; // how far its end hangs back as she turns (rad)
attribute vec2 aCut; // round it, along it (0..1)
varying vec2 vAt;
varying float vEnd;
void main() {
  float s = aCut.y * uLen;
  float k = s / uFar;
  float a = aCut.x * 6.2831853;
  float r = mix(${JET_THIN.toFixed(2)}, ${JET_WIDE.toFixed(2)}, pow(k, 0.8));
  // It throbs, bulges running down it
  r *= uGrow * (1.0 + 0.16 * sin(s * 3.4 - uTime * 34.0) + 0.10 * sin(a * 3.0 + s * 2.0 - uTime * 21.0));
  float yaw = uYaw - uBend * k * k;
  vec3 mid = uFrom + vec3(sin(yaw) * s, 0.0, cos(yaw) * s);
  mid.y = mix(uFrom.y, 0.16, pow(k, 1.7));
  vec3 p = mid + (vec3(cos(yaw), 0.0, -sin(yaw)) * cos(a) + vec3(0.0, 1.0, 0.0) * sin(a)) * r;
  p.y = max(p.y, 0.03);
  vAt = vec2(aCut.x, s);
  vEnd = aCut.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`
const JET_FRAG = /* glsl */`
uniform float uGrow;
varying vec2 vAt;
varying float vEnd;
void main() {
  // Strands drawn out along it, racing
  float n = round_(vec2(vAt.x * 9.0, vAt.y * 0.9 - uTime * 13.0), 9.0);
  float fine = round_(vec2(vAt.x * 24.0, vAt.y * 2.6 - uTime * 24.0), 24.0);
  vec3 c = mix(uDeep, uMid, smoothstep(0.15, 0.5, n));
  c = mix(c, uLight, smoothstep(0.5, 0.72, n) * 0.9);
  // Foam along its strands, all foam where it breaks on the floor
  float broken = smoothstep(0.62, 1.0, vEnd);
  float foam = max(smoothstep(0.66, 0.76, fine), smoothstep(0.5, 0.6, broken + (fine - 0.5) * 0.7));
  foam = max(foam, 1.0 - smoothstep(0.15, 0.5, vAt.y));
  c = mix(c, uFoam, foam);
  if (vEnd > 0.8 && fine < (vEnd - 0.8) * 3.6) discard;
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  gl_FragColor.a = 0.95 * smoothstep(0.05, 0.4, uGrow);
}
`
const WET_VERT = /* glsl */`
uniform vec4 uArc;  // which way it starts, which way round, how wide (rad), how far (m)
attribute vec2 aCut; // round the arc, out from her (0..1)
varying vec2 vAt;
varying vec2 vFloor;
void main() {
  float a = uArc.x + uArc.y * uArc.z * aCut.x;
  float r = mix(1.1, uArc.w, aCut.y);
  vAt = vec2(aCut.x, r);
  vec4 p = modelMatrix * vec4(sin(a) * r, 0.045, cos(a) * r, 1.0);
  vFloor = p.xz;
  gl_Position = projectionMatrix * viewMatrix * p;
}
`
const WET_FRAG = /* glsl */`
uniform vec4 uArc;
uniform vec4 uBox;   // the room it stays in
uniform vec2 uSwept; // how much of the arc it has swept (0..1), how fast it did (1/s)
uniform float uSince; // s since it stopped
varying vec2 vAt;
varying vec2 vFloor;
void main() {
  if (vFloor.x < uBox.x || vFloor.y < uBox.y || vFloor.x > uBox.z || vFloor.y > uBox.w) discard;
  float n = noise(vFloor * 2.3) * 0.65 + noise(vFloor * 6.1) * 0.35;
  float past = uSwept.x - vAt.x + (n - 0.5) * 0.05;
  if (past < 0.0) discard;
  float age = past / uSwept.y + uSince + (n - 0.5) * 0.5;
  // It dries in blots, from her outwards
  float far = vAt.y / uArc.w;
  float wet = smoothstep(${(WET_S + DRY_S).toFixed(2)}, ${WET_S.toFixed(2)}, age + 0.25 * (1.0 - far)) * smoothstep(1.1, 2.2, vAt.y + n) * (1.0 - smoothstep(0.90, 1.0, far + (n - 0.5) * 0.12));
  float dry = smoothstep(1.0 - wet, 1.0 - wet + 0.35, n + 0.35 * wet);
  float web = 1.0 - smoothstep(0.08, 0.24, abs(noise(vFloor * 1.9 + vec2(uTime * 0.25, 3.0)) - 0.5) * 2.0);
  float foam = web * (1.0 - smoothstep(0.1, 0.75, age));
  // White where it has only just gone over
  foam = max(foam, (1.0 - smoothstep(0.0, 0.12, age)) * step(n, 0.75));
  vec3 c = mix(uDeep, uMid, 0.25 + 0.6 * n);
  c = mix(c, uLight, 0.5 * smoothstep(0.6, 0.85, noise(vFloor * 3.1 - uTime * 0.2)));
  c = mix(c, uFoam, foam);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  gl_FragColor.a = dry * max(0.85 * foam, 0.34) * step(0.01, wet);
  if (gl_FragColor.a < 0.01) discard;
}
`

/** A sheet of `aCut` (0..1, 0..1), `u` by `v`. */
const sheet = (u: number, v: number): BufferGeometry => {
  const cut: number[] = []
  const idx: number[] = []
  for (let i = 0; i <= u; i++) {
    for (let j = 0; j <= v; j++) cut.push(i / u, j / v)
    if (i === u) break
    for (let j = 0; j < v; j++) {
      const a = i * (v + 1) + j
      idx.push(a, a + v + 1, a + 1, a + 1, a + v + 1, a + v + 2)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array((cut.length / 2) * 3), 3))
  g.setAttribute('aCut', new BufferAttribute(new Float32Array(cut), 2))
  g.setIndex(idx)
  return g
}

/** One stretch of the jet, said every tick while it runs. */
export interface Hose {
  /** Her middle: the arc it wets is round this. */
  mid: readonly [number, number]
  /** Her lips, in the world. */
  x: number
  y: number
  z: number
  /** Which way, how far it can go (m), and how far a room's wall lets it. */
  yaw: number
  reach: number
  stop: number
  /** The arc: where it starts, which way round (±1), how wide (rad), how much of it is swept (0..1), how long it all takes (s). */
  a0: number
  dir: number
  arc: number
  k: number
  time: number
  /** The room (x0, z0, x1, z1). */
  box: readonly [number, number, number, number]
}

export class PufferWater {
  /** Its own, over its own room's floor. */
  readonly wave: TideWave
  readonly root = new Group()
  readonly drops: Bursts
  private readonly low = sceneQuality() === 'low'
  private readonly rope: Mesh
  private readonly ropeMat: ShaderMaterial
  private readonly wet: Mesh
  private readonly wetMat: ShaderMaterial
  private run = 0
  private seen = 0
  private grow = 0
  private since = 99
  /** Drawn once with nothing to see, so nothing is compiled in the fight. */
  private warm = 2

  constructor(private readonly fx: Pick<Particles, 'emit'>, readonly floor: number) {
    const { low } = this
    this.wave = new TideWave({ round: low ? 24 : 44, pool: 0.45 })
    // (It rides on its own floor)
    this.wave.waterline = floor
    this.root.add(this.wave.root)
    this.ropeMat = waterMaterial(JET_VERT, JET_FRAG, {
      uFrom: { value: new Vector3() }, uYaw: { value: 0 }, uLen: { value: 0 }, uFar: { value: 1 }, uGrow: { value: 0 }, uBend: { value: 0.09 }
    }, true)
    this.rope = ticking(new Mesh(sheet(low ? 8 : 14, low ? 14 : 28), this.ropeMat), this.ropeMat, 5.5)
    this.wetMat = waterMaterial(WET_VERT, WET_FRAG, {
      uArc: { value: new Vector4() }, uBox: { value: new Vector4() }, uSwept: { value: { x: 0, y: 1 } }, uSince: { value: 0 }
    })
    this.wet = ticking(new Mesh(sheet(low ? 14 : 28, 4), this.wetMat), this.wetMat, 3)
    for (const m of [this.rope, this.wet]) {
      m.visible = false
      this.root.add(m)
    }
    this.rope.position.y = floor
    // (Small, a few larger: water, not pebbles)
    const flying = flights(low ? 12 : 24, noise(61)).map((f, k) => ({ ...f, size: f.size * (k % 5 ? 0.42 : 0.72) }))
    this.drops = new Bursts(pieces(flying, 67, (k, rnd) => [[new IcosahedronGeometry(0.42, low || k % 5 ? 0 : 1).scale(0.6, 1.1 + rnd() * 0.7, 0.6), DROPS[k % DROPS.length]!]]), low, this.root, BURSTS)
  }

  /** Water thrown out all round (x, z), `reach` metres: drawn as far as it hits. */
  splash(x: number, z: number, reach: number, size: number, speed = 7): void {
    this.wave.cast(x, z, reach, speed)
    this.pop(x, this.floor + 0.35, z, size)
  }

  /** Only drops of it. */
  pop(x: number, y: number, z: number, size: number): void {
    this.drops.burst(x, y, z, size, this.floor)
    for (let k = 0; k < (this.low ? 3 : 7); k++) {
      const a = Math.random() * Math.PI * 2
      spray(this.fx, x + Math.sin(a) * 0.4, z + Math.cos(a) * 0.4, Math.sin(a) * 3, Math.cos(a) * 3, y - 0.8)
    }
  }

  /** The pool she comes up through: said every tick while it turns. */
  well(x: number, z: number): void {
    this.wave.swirl(x, z)
  }

  hose(h: Hose): void {
    const u = this.ropeMat.uniforms
    this.seen = 0.05
    ;(u.uFrom!.value as Vector3).set(h.x, h.y - this.floor, h.z)
    u.uYaw!.value = h.yaw
    u.uFar!.value = h.reach
    this.stop = Math.min(h.reach, h.stop)
    u.uLen!.value = Math.min(this.stop, this.run)
    this.rope.visible = true
    const v = this.wetMat.uniforms
    ;(v.uArc!.value as Vector4).set(h.a0, h.dir, h.arc, h.reach + Math.hypot(h.x - h.mid[0], h.z - h.mid[1]))
    ;(v.uBox!.value as Vector4).set(...h.box)
    Object.assign(v.uSwept!.value as { x: number; y: number }, { x: h.k, y: 1 / h.time })
    this.since = 0
    this.wet.position.set(h.mid[0], this.floor, h.mid[1])
    this.wet.visible = true
    // It breaks where it lands
    if (this.run < this.stop) return
    const [s, c] = [Math.sin(h.yaw), Math.cos(h.yaw)]
    for (let k = 0; k < (this.low ? 1 : 3); k++) {
      const o = (Math.random() - 0.5) * 1.1
      const at = this.stop - 0.2 - Math.random() * 0.9
      spray(this.fx, h.x + s * at + c * o, h.z + c * at - s * o, s * 2.5 + c * o * 4, c * 2.5 - s * o * 4, this.floor - 0.55)
    }
  }

  private stop = 0

  /** How far the jet reaches now (m), and whether the floor is wet from it. */
  get jetting(): number {
    return this.rope.visible ? this.ropeMat.uniforms.uLen!.value as number : 0
  }

  get wetted(): boolean {
    return this.wet.visible
  }

  /** The rings gone, at once; what flies or dries goes by itself. */
  clear(): void {
    this.wave.halt()
  }

  update(dt: number): void {
    this.wave.update(dt, this.fx)
    this.drops.update(dt)
    if (this.warm > 0) {
      this.warmUp(--this.warm > 0)
      return
    }
    if (this.rope.visible) {
      this.seen -= dt
      const on = this.seen > 0
      this.run += JET_OUT * dt
      this.grow = Math.min(1, Math.max(0, this.grow + (on ? dt / 0.1 : -dt / JET_FALL)))
      this.ropeMat.uniforms.uGrow!.value = this.grow
      if (!on && this.grow <= 0) {
        this.rope.visible = false
        this.run = 0
      }
    }
    if (this.wet.visible) {
      if (this.seen <= 0) this.since += dt
      this.wetMat.uniforms.uSince!.value = this.since
      if (this.since > WET_S + DRY_S + 0.5) this.wet.visible = false
    }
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
