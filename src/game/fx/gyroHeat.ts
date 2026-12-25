import { Color, Group, Mesh, Vector4, type Object3D, type ShaderMaterial } from 'three'
import { sceneQuality } from '../engine/quality'
import { TELL_GLSL } from './floorTell'
import { FloorTrack } from './floorTrack'
import { lightMaterial, sheet, ticking } from './neonWave'

/**
 * ─── The Saw Gyro's heat ─────────────────────────────────────────────────────
 *
 * What a red-hot saw does to a floor. The way it is about to take lies there
 * first (`lane`: straight, or the half of an ellipse, all of them one draw),
 * chevrons running along it; a blade that rolls down one leaves a glowing cut
 * behind it. Its own point cuts a groove wherever it runs, that cools
 * (`groove`). The Rotor Master's wind goes round it as it spins up, with embers
 * in it (`whirl`), and where it comes down a ring of saw teeth runs out over
 * the floor (`ring`). Uniforms only: nothing is uploaded per frame.
 */

/** The most ways on the floor at once. */
export const LANES = 3
/** A cut a blade has left glows on this long (s); its own groove. */
const COOL_S = 0.7
const GROOVE_S = 1.3
const RINGS = 2
const RING_OUT = 9

/** A way over the floor from its start to its end: its middle, half of it
 *  (`ux`, `uz`), and how far it bulges to one side (`vx`, `vz`; 0: straight). */
export interface Way { cx: number; cz: number; ux: number; uz: number; vx: number; vz: number; len: number }

export const straight = (x0: number, z0: number, x1: number, z1: number): Way =>
  ({ cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, ux: (x1 - x0) / 2, uz: (z1 - z0) / 2, vx: 0, vz: 0, len: Math.hypot(x1 - x0, z1 - z0) })

/** The point `s` (0..1) of a way along: a straight one evenly, an ellipse's half by its angle. */
export const wayAt = (w: Way, s: number): [number, number] => {
  const bent = w.vx !== 0 || w.vz !== 0
  const u = bent ? -Math.cos(Math.PI * s) : 2 * s - 1
  const v = bent ? Math.sin(Math.PI * s) : 0
  return [w.cx + w.ux * u + w.vx * v, w.cz + w.uz * u + w.vz * v]
}

/** From (x0, z0) to (x1, z1) round one side: half an ellipse, `out` m wide at its middle. */
export const halfEllipse = (x0: number, z0: number, x1: number, z1: number, out: number): Way => {
  const w = straight(x0, z0, x1, z1)
  const l = w.len || 1
  w.vx = (-(z1 - z0) / l) * out
  w.vz = ((x1 - x0) / l) * out
  // (Ramanujan's, half of it)
  const [a, b] = [w.len / 2, Math.abs(out)]
  w.len = (Math.PI / 2) * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)))
  return w
}

const LANE_VERT = /* glsl */`
#define N ${LANES}
uniform vec4 uMid[N];  // its middle (x, z), half of it (x, z)
uniform vec4 uSide[N]; // its bulge (x, z), how long it is, half its width
uniform vec4 uSay[N];  // how clearly it shows, how far it has been run (0..1), cooling (0..1), 1: that part glows
attribute vec4 aCut;
varying vec4 vAt;      // metres along, across (−1..1), how far along (0..1), half its width
varying vec4 vSay;
varying vec3 vTint;
uniform vec3 uTint[N];
void main() {
  int i = int(aCut.z + 0.5);
  vec4 m = uMid[i];
  vec4 q = uSide[i];
  float s = aCut.x;
  bool bent = dot(q.xy, q.xy) > 0.0001;
  float u = bent ? -cos(3.14159265 * s) : 2.0 * s - 1.0;
  float v = bent ? sin(3.14159265 * s) : 0.0;
  vec2 way = bent ? m.zw * sin(3.14159265 * s) + q.xy * cos(3.14159265 * s) : m.zw;
  way = way / max(length(way), 0.0001);
  float side = aCut.y * 2.0 - 1.0;
  if (bent) {
    // Inside the bend no further than its own centre, or it folds over itself
    vec2 in_ = -(m.zw * u + q.xy * v);
    float a2 = dot(m.zw, m.zw);
    float b2 = dot(q.xy, q.xy);
    float c = cos(3.14159265 * s);
    float round_ = pow(a2 * (1.0 - c * c) + b2 * c * c, 1.5) / sqrt(a2 * b2);
    if (dot(in_, vec2(-way.y, way.x)) * side > 0.0) side = sign(side) * min(abs(side), 0.96 * round_ / q.w);
  }
  vec2 at = m.xy + m.zw * u + q.xy * v + vec2(-way.y, way.x) * side * q.w;
  vAt = vec4(s * q.z, side, s, q.w);
  vSay = uSay[i];
  vTint = uTint[i];
  bool off = vSay.x < 0.01 || q.z < 0.05;
  gl_Position = off ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(at.x, 0.05, at.y, 1.0);
}
`
const LANE_FRAG = /* glsl */`
varying vec4 vAt;
varying vec4 vSay;
varying vec3 vTint;
${TELL_GLSL}
void main() {
  float x = abs(vAt.y) * vAt.w; // m off its middle
  float ahead = smoothstep(vSay.y - 0.01, vSay.y + 0.02, vAt.z) * (1.0 - vSay.z);
  // The mark of the way it will go
  float long_ = vAt.x / max(vAt.z, 0.0001);
  vec4 mark = tellLane(vTint, vec2(x, vAt.x), vAt.w - 0.05, long_, 0.0, 0.0, uTime, 0.0);
  mark.a *= vSay.x * ahead;
  // Behind what rolls down it: the cut, white-hot where it is fresh
  float since = (vSay.y - vAt.z) * vAt.x / max(vAt.z, 0.001);
  float cut = vSay.w * step(vAt.z, vSay.y) * (1.0 - vSay.z) * exp(-since * 0.42);
  vec4 hot = tube(mix(vec3(0.95, 0.16, 0.03), vec3(1.0, 0.62, 0.16), exp(-since * 0.9)), x, 0.13);
  if (hot.a * cut > mark.a) lay(hot.rgb, hot.a * cut);
  else tellOut(mark);
}
`

/** A hot cut that cools (a `FloorTrack`'s): the Sentinel Prototype's beam burns the same. */
export const GROOVE_FRAG = /* glsl */`
void main() {
  // White, yellow, orange, a dull red, gone
  float g = vAt.y;
  vec3 c = mix(vec3(0.70, 0.07, 0.02), vec3(1.0, 0.46, 0.08), smoothstep(0.15, 0.6, g));
  c = mix(c, vec3(1.0, 0.85, 0.45), smoothstep(0.65, 1.0, g));
  vec4 t = tube(c, vAt.x, 0.62);
  lay(t.rgb, t.a * min(1.0, g * 1.8));
}
`

const WHIRL_VERT = /* glsl */`
attribute vec4 aCut;
varying vec2 vAt;
void main() {
  float a = aCut.x * 6.2831853;
  // A funnel: narrow at the point, wide at the teeth, drawn in over them
  float r = aCut.y < 0.5 ? mix(0.45, 1.55, aCut.y * 2.0) : mix(1.55, 1.2, aCut.y * 2.0 - 1.0);
  vAt = aCut.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(sin(a) * r, 0.04 + aCut.y * 1.5, cos(a) * r, 1.0);
}
`
const WHIRL_FRAG = /* glsl */`
uniform float uHard;
varying vec2 vAt;
float hash(float n) { return fract(sin(n) * 43758.5453); }
void main() {
  // Threads of air winding up round it, torn; now and then one is an ember
  float turn = vAt.x * 3.0 - uTime * 3.4 + vAt.y * 1.6;
  float row = vAt.y * 13.0 + vAt.x * 3.0;
  float n = floor(row);
  float torn = fract(turn + hash(n) * 7.0);
  float line = 1.0 - smoothstep(0.10, 0.30, abs(fract(row) - 0.5));
  float a = line * smoothstep(0.0, 0.25, torn) * (1.0 - smoothstep(0.45 + 0.3 * hash(n + 3.0), 0.95, torn));
  float ember = step(0.62, hash(n + 9.0));
  vec3 c = mix(vec3(0.93, 0.97, 1.0), vec3(1.0, 0.55, 0.12), ember);
  lay(c, a * uHard * (0.45 + 0.4 * ember) * smoothstep(0.0, 0.1, vAt.y) * (1.0 - smoothstep(0.8, 1.0, vAt.y)));
}
`

const RING_VERT = /* glsl */`
uniform float uAge;   // 0..1
uniform float uReach;
attribute vec4 aCut;
varying vec3 vAt;
void main() {
  // Saw teeth: up slowly, down at once
  float t = fract(aCut.x * 18.0 + uAge * 2.0);
  float a = aCut.x * 6.2831853;
  float r = uReach * uAge + (aCut.y - 0.6) * 0.75;
  vAt = vec3(aCut.x, aCut.y, r);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(sin(a) * max(r, 0.0), 0.06, cos(a) * max(r, 0.0), 1.0);
}
`
const RING_FRAG = /* glsl */`
uniform float uAge;
varying vec3 vAt;
void main() {
  float t = fract(vAt.x * 18.0 + uAge * 2.0);
  float rim = 0.58 + 0.40 * t;
  if (vAt.y > rim) discard;
  float in_ = smoothstep(0.0, 0.45, vAt.y);
  float edge = 1.0 - smoothstep(0.0, 0.14, rim - vAt.y);
  vec3 c = mix(vec3(0.9, 0.2, 0.03), vec3(1.0, 0.85, 0.42), edge);
  lay(c, max(in_ * 0.55, edge) * (1.0 - uAge * uAge));
}
`

interface Ring { mesh: Mesh; mat: ShaderMaterial; age: number; s: number }

export class GyroHeat {
  readonly root = new Group()
  private readonly low = sceneQuality() === 'low'
  private readonly ways: Mesh
  private readonly wayMat: ShaderMaterial
  private readonly said = new Array<number>(LANES).fill(0)
  private readonly cut = new FloorTrack({ points: 40, gap: 0.36, life: GROOVE_S, half: 0.2 }, GROOVE_FRAG)
  private readonly wind: Mesh
  private readonly windMat: ShaderMaterial
  private readonly rings: Ring[] = []
  /** Drawn twice with nothing to see, so nothing is compiled in the fight. */
  private warm = 2

  constructor(floor: number) {
    this.root.position.y = floor
    const n = this.low ? 24 : 44
    this.wayMat = lightMaterial(LANE_VERT, LANE_FRAG, {
      uMid: { value: Array.from({ length: LANES }, () => new Vector4()) }, uSide: { value: Array.from({ length: LANES }, () => new Vector4()) },
      uSay: { value: Array.from({ length: LANES }, () => new Vector4()) }, uTint: { value: Array.from({ length: LANES }, () => new Color('#ff2d3f')) }
    })
    this.ways = ticking(new Mesh(sheet(Array.from({ length: LANES }, (_, k) => ({ u: n, v: 4, more: [k, 0] as const }))), this.wayMat), this.wayMat, 2)
    this.windMat = lightMaterial(WHIRL_VERT, WHIRL_FRAG, { uHard: { value: 0 } })
    this.wind = ticking(new Mesh(sheet([{ u: this.low ? 16 : 28, v: 6 }]), this.windMat), this.windMat, 6)
    const round = sheet([{ u: this.low ? 48 : 72, v: 1 }])
    for (let k = 0; k < RINGS; k++) {
      const mat = lightMaterial(RING_VERT, RING_FRAG, { uAge: { value: 1 }, uReach: { value: 3 } })
      this.rings.push({ mesh: ticking(new Mesh(round, mat), mat, 4), mat, age: -1, s: 0.4 })
    }
    this.root.add(this.ways, this.cut.mesh, this.wind, ...this.rings.map(r => r.mesh))
    for (const o of this.root.children) o.visible = false
  }

  /** The two frames in which it is drawn unseen, to compile it. */
  get warming(): boolean {
    return this.warm > 0
  }

  private say(k: number): Vector4 {
    return (this.wayMat.uniforms.uSay!.value as Vector4[])[k]!
  }

  /** Way `k` this tick: how clearly it shows (0..1), how far along it something
   *  has got (0..1), and whether that leaves a cut. Fallen silent, a cut cools
   *  by itself, the rest is gone. */
  lane(k: number, w: Way, half: number, show: number, run = 0, cuts = false, tint: Color | string = '#ff2d3f'): void {
    const u = this.wayMat.uniforms
    ;(u.uMid!.value as Vector4[])[k]!.set(w.cx, w.cz, w.ux, w.uz)
    ;(u.uSide!.value as Vector4[])[k]!.set(w.vx, w.vz, w.len, half)
    ;(u.uTint!.value as Color[])[k]!.set(tint)
    this.say(k).set(Math.max(0.02, show), run, 0, cuts ? 1 : 0)
    this.said[k] = 0.05
    this.ways.visible = true
  }

  /** Ways, or cuts still glowing in them, on the floor now. */
  get lanes(): number {
    return this.ways.visible ? [0, 1, 2].filter(k => this.say(k).x > 0).length : 0
  }

  /** Its point stands at (x, z), cutting this hard (0..1): said every tick. */
  groove(x: number, z: number, hard: number): void {
    this.cut.say(x, z, hard)
  }

  get grooved(): number {
    return this.cut.lit
  }

  /** The wind round it, this hard (0..1): said every frame. */
  whirl(x: number, z: number, hard: number): void {
    if (this.warm > 0) return
    this.wind.visible = hard > 0.03
    this.wind.position.set(x, 0, z)
    this.windMat.uniforms.uHard!.value = hard
  }

  get blowing(): boolean {
    return this.wind.visible
  }

  /** A ring of teeth runs out from (x, z), `reach` m. */
  ring(x: number, z: number, reach: number): void {
    const r = this.rings.find(q => q.age < 0) ?? this.rings.reduce((a, b) => (b.age > a.age ? b : a))
    r.age = 0
    r.s = reach / RING_OUT
    r.mesh.position.set(x, 0, z)
    r.mesh.visible = true
    r.mat.uniforms.uAge!.value = 0
    r.mat.uniforms.uReach!.value = reach
  }

  get ringing(): number {
    return this.rings.filter(r => r.age >= 0).length
  }

  /** The ways and the wind gone at once; what is cut or thrown goes by itself. */
  clear(): void {
    for (let k = 0; k < LANES; k++) if (this.say(k).w < 0.5) this.say(k).x = 0
    this.wind.visible = false
  }

  update(dt: number): void {
    if (this.warm > 0) {
      const on = --this.warm > 0
      if (on) this.hidden = this.root.children.filter(o => !o.visible)
      for (const o of this.hidden) o.visible = on || (o === this.ways && this.said.some(s => s > 0)) || this.rings.some(r => r.mesh === o && r.age >= 0)
      if (on) return
      this.hidden = []
    }
    for (const r of this.rings) {
      if (r.age < 0) continue
      r.age += dt / r.s
      r.mat.uniforms.uAge!.value = Math.min(1, r.age)
      if (r.age >= 1) {
        r.age = -1
        r.mesh.visible = false
      }
    }
    this.cut.update(dt)
    if (!this.ways.visible) return
    let left = false
    for (let k = 0; k < LANES; k++) {
      const s = this.say(k)
      if (s.x <= 0) continue
      this.said[k]! -= dt
      if (this.said[k]! <= 0) {
        s.z = Math.min(1, s.z + dt / COOL_S)
        if (s.w < 0.5 || s.z >= 1) s.x = 0
      }
      left ||= s.x > 0
    }
    this.ways.visible = left
  }

  private hidden: Object3D[] = []

  dispose(): void {
    this.root.removeFromParent()
    this.root.traverse((o) => { (o as Mesh).geometry?.dispose() })
  }
}
