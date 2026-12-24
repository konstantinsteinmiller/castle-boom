import { Mesh, Vector3, type Object3D, type ShaderMaterial } from 'three'
import { sceneQuality } from '../engine/quality'
import { arcGeometry, arcMaterial, arcTime } from './arcs'
import { GroundWave } from './groundWave'
import type { Particles } from './particles'

/**
 * ─── The volt wave (all the Volt Master sends outwards) ──────────────────────
 *
 * The third of the element waves (`frostWave.ts`, `fireWave.ts`): a crackling
 * ring of lightning drawn exactly where it hits, bolts standing up along it,
 * and arcs that leap over the floor behind it and die. His chain bolt is one
 * more ribbon (`strike`).
 */

/** How far a wave can run (m). */
export const VOLT_REACH = 13
/** Pieces round the ring; bolts standing along it. */
const ROUND = 120
const STANDING = 44
/** How long his chain bolt hangs in the air (s), and how many at once. */
const BOLT_S = 0.26
const BOLTS = 3
const BOLT_SEGS = 14

const VERT = /* glsl */`
uniform float uFront;
uniform float uReach;
uniform float uWake; // how far the front runs in an arc's life
attribute vec4 aArc; // which ribbon, how far along it, side, one piece
attribute vec4 aA;   // 0 the ring: its height; 1 a bolt on it; 2 an arc behind: its foot (x, z), its distance out
attribute vec4 aB;   // an arc behind: where it lands (x, z), its arch
float seed;
vec3 path(float t) {
  float i = floor(t / aArc.w + 0.5);
  vec3 jag = vec3(rnd(seed + i * 5.3), rnd(seed + i * 9.1), rnd(seed + i * 2.9)) - 0.5;
  if (aA.x < 0.5) {
    // (Closed: the last piece is the first again.)
    float k = mod(i, ${ROUND.toFixed(1)});
    jag = vec3(rnd(seed + k * 5.3), rnd(seed + k * 9.1), 0.0) - 0.5;
    float a = k / ${ROUND.toFixed(1)} * 6.2831853;
    float r = max(0.05, uFront + jag.x * 0.34);
    return vec3(sin(a) * r, aA.y + jag.y * 0.3, cos(a) * r);
  }
  if (aA.x < 1.5) {
    float a = (aArc.x + rnd(seed)) / ${STANDING.toFixed(1)} * 6.2831853;
    float r = uFront + t * 0.25;
    vec3 out_ = vec3(sin(a), 0.0, cos(a));
    float h = 0.8 + 0.8 * rnd(seed + 1.1);
    return out_ * r + vec3(0.0, 0.05 + h * t, 0.0) + jag * (t > 0.0 ? 0.42 : 0.0);
  }
  vec2 p = mix(aA.yz, aB.xy, t);
  return vec3(p.x, 0.06 + aB.z * 4.0 * t * (1.0 - t), p.y) + jag * (t > 0.0 && t < 0.99 ? 0.4 : 0.1);
}
void main() {
  float strike = mod(floor(uTime * 20.0 + aArc.x * 0.37), 89.0);
  seed = mod(aArc.x, 211.0) * 1.37 + strike * 1.31;
  float power = uFront >= 0.0 && uFront <= uReach ? 1.0 : 0.0;
  float w = 0.085;
  if (aA.x > 0.5 && aA.x < 1.5) {
    power *= rnd(seed + 4.4) < 0.25 ? 0.0 : 1.0;
    w = 0.075 * (1.0 - 0.7 * aArc.y);
  } else if (aA.x > 1.5) {
    float age = (uFront - aA.w) / uWake;
    power = age < 0.0 || age > 1.0 || aA.w > uReach ? 0.0 : 1.0 - age * 0.8;
    w = 0.055;
  }
  bool last = aArc.y > 1.0 - aArc.w * 0.5;
  bool ring = aA.x < 0.5;
  vec3 a = (modelViewMatrix * vec4(path(aArc.y), 1.0)).xyz;
  vec3 b = (modelViewMatrix * vec4(path(last && !ring ? aArc.y - aArc.w : aArc.y + aArc.w), 1.0)).xyz;
  if (last && !ring) b = a * 2.0 - b;
  ribbon(a, b, aArc.z, w, power);
}
`

/** Each arc behind the front, `per` a square metre: where it starts, how far
 *  out that is, where it lands and how high it leaps. */
export const voltFeet = (per: number): Array<{ x: number; z: number; d: number; tx: number; tz: number; h: number }> => {
  // Fixed noise: the same places every time (the strikes differ).
  let seed = 31
  const rnd = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  const n = Math.round(Math.PI * VOLT_REACH * VOLT_REACH * per)
  return Array.from({ length: n }, (_, k) => {
    const d = VOLT_REACH * Math.sqrt((k + 0.5) / n)
    const a = k * 2.39996
    const way = rnd() * Math.PI * 2
    const l = 0.7 + rnd() * 0.9
    const x = Math.sin(a) * d
    const z = Math.cos(a) * d
    return { x, z, d, tx: x + Math.sin(way) * l, tz: z + Math.cos(way) * l, h: 0.25 + rnd() * 0.5 }
  })
}

const build = (per: number) => {
  const list: Array<readonly [readonly number[], readonly number[]]> = []
  // The standing ones first: their number places them round the ring
  for (let k = 0; k < STANDING; k++) list.push([[1, 0, 0, 0], [0, 0, 0, 0]])
  list.push([[0, 0.14, 0, 0], [0, 0, 0, 0]], [[0, 0.62, 0, 0], [0, 0, 0, 0]])
  for (const f of voltFeet(per)) list.push([[2, f.x, f.z, f.d], [f.tx, f.tz, f.h, 0]])
  return arcGeometry(list, k => (k === STANDING || k === STANDING + 1 ? ROUND : 4))
}

const BOLT_VERT = /* glsl */`
uniform vec3 uA;
uniform vec3 uB;
uniform float uPower;
attribute vec4 aArc;
attribute vec4 aA; // where along the bolt it leaves, how far it runs on (a branch), a random
attribute vec4 aB;
float seed;
vec3 path(float t) {
  float i = floor(t / aArc.w + 0.5);
  float len = length(uB - uA);
  vec3 jag = way(seed + i * 5.3);
  // Tied to both ends; a branch strays off and ends in the air
  float loose = aA.y > 0.0 ? 0.25 + t : min(1.0, 5.0 * min(t, 1.0 - t));
  vec3 stray = way(floor(seed) + aArc.x * 7.0) * aA.y * len * t * 0.4;
  return mix(uA, uB, aA.y > 0.0 ? aA.x + aA.y * t : t) + stray + jag * loose * min(0.2, len * 0.05);
}
void main() {
  seed = aArc.x * 3.1 + mod(floor(uTime * 24.0), 83.0) * 1.31;
  bool last = aArc.y > 1.0 - aArc.w * 0.5;
  vec3 a = (viewMatrix * vec4(path(aArc.y), 1.0)).xyz;
  vec3 b = (viewMatrix * vec4(path(last ? aArc.y - aArc.w : aArc.y + aArc.w), 1.0)).xyz;
  if (last) b = a * 2.0 - b;
  ribbon(a, b, aArc.z, aA.y > 0.0 ? 0.045 * (1.0 - 0.7 * aArc.y) : 0.095, uPower);
}
`

export class VoltWave extends GroundWave {
  private readonly bolts: Array<{ mesh: Mesh; mat: ShaderMaterial; left: number; hand: Object3D | null; down: number }> = []

  constructor() {
    super(build(sceneQuality() === 'low' ? 0.5 : 1), () => [
      arcMaterial(VERT, { uFront: { value: 0 }, uReach: { value: VOLT_REACH }, uWake: { value: 1 } })
    ], VOLT_REACH, 0, (geo, m) => {
      const mesh = new Mesh(geo, m)
      mesh.renderOrder = 6
      mesh.onBeforeRender = () => {
        m.uniforms.uTime!.value = arcTime()
        m.uniformsNeedUpdate = true
      }
      return mesh
    })
    const geo = arcGeometry([
      [[0, 0, 0, 0], [0, 0, 0, 0]], [[0, 0, 0, 0], [0, 0, 0, 0]],
      [[0.2, 0.2, 0, 0], [0, 0, 0, 0]], [[0.45, 0.25, 0, 0], [0, 0, 0, 0]], [[0.65, 0.2, 0, 0], [0, 0, 0, 0]]
    ], BOLT_SEGS)
    for (let k = 0; k < BOLTS; k++) {
      const mat = arcMaterial(BOLT_VERT, { uA: { value: new Vector3() }, uB: { value: new Vector3() }, uPower: { value: 0 } })
      const mesh = new Mesh(geo, mat)
      mesh.frustumCulled = false
      mesh.renderOrder = 7
      mesh.visible = false
      this.root.add(mesh)
      const b = { mesh, mat, left: 0, hand: null as Object3D | null, down: 0 }
      // (As it is drawn: only then is his hand where this frame shows it.)
      mesh.onBeforeRender = () => {
        if (b.hand) b.hand.localToWorld((mat.uniforms.uA!.value as Vector3).set(0, -b.down, 0))
        mat.uniformsNeedUpdate = true
      }
      this.bolts.push(b)
    }
  }

  /** A bolt from a to b, there at once and gone in a quarter of a second.
   *  `hand`: the bone it leaves, `down` m along it: it stays on it as he moves. */
  strike(ax: number, ay: number, az: number, bx: number, by: number, bz: number, hand: Object3D | null = null, down = 0): void {
    const b = this.bolts.reduce((p, q) => (q.left < p.left ? q : p))
    ;(b.mat.uniforms.uA!.value as Vector3).set(ax, ay, az)
    ;(b.mat.uniforms.uB!.value as Vector3).set(bx, by, bz)
    b.left = BOLT_S
    b.hand = hand
    b.down = down
    b.mesh.visible = true
  }

  /** Bolts in the air now. */
  get striking(): number {
    return this.bolts.filter(b => b.left > 0).length
  }

  override update(dt: number, fx: Pick<Particles, 'emit'>): void {
    super.update(dt, fx)
    for (const b of this.bolts) {
      if (b.left <= 0) continue
      b.left -= dt
      b.mesh.visible = b.left > 0
      b.mat.uniforms.uPower!.value = Math.min(1, Math.max(0, b.left) / (BOLT_S * 0.6))
      b.mat.uniforms.uTime!.value = arcTime()
    }
  }

  /** Sparks thrown up along the front. */
  protected crest(x: number, z: number, r: number, _speed: number, fx: Pick<Particles, 'emit'>): void {
    for (let k = 0; k < (this.low ? 1 : 3); k++) {
      const a = Math.random() * Math.PI * 2
      fx.emit({
        x: x + Math.sin(a) * r, y: 0.2, z: z + Math.cos(a) * r, vx: (Math.random() - 0.5) * 3, vy: 2 + Math.random() * 3, vz: (Math.random() - 0.5) * 3,
        color: Math.random() < 0.6 ? '#a8ecff' : '#a98bff', size: 0.16, sizeEnd: 0.03, life: 0.4, gravity: 9
      })
    }
  }
}
