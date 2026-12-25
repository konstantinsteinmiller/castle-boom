import { Color, CustomBlending, DoubleSide, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, Vector3, type IUniform } from 'three'
import { sceneQuality } from '../engine/quality'
import { RIBBON, arcGeometry, arcTime } from './arcs'
import { GroundWave } from './groundWave'
import type { Particles } from './particles'
import { buildShotProp, poseShotProp, type ShotProp } from './weaponShots'

/**
 * ─── The Magnet Master's field (all he sends outwards, and all he pulls in) ──
 *
 * The fifth of the elements (`frostWave.ts`, `fireWave.ts`, `voltWave.ts`,
 * `wind.ts`): field lines in his two poles' colours, red and blue, light
 * running along them, and iron filings that stand up where the field passes.
 * A ring of it is a coil drawn exactly where it hits; his pull is the field
 * of a bar magnet, all of it running into him; and in his scrap storm the
 * lumps he has torn loose hang on two twisted lines until he throws them. It
 * moves in the vertex shaders: nothing is uploaded per frame.
 */

/** How far a wave can run (m), and how far out his pull is drawn. */
export const MAGNET_REACH = 13
export const PULL_REACH = 11
/** How long the pull takes to come up and to die down (s). */
const PULL_S = 0.25
/** Lumps held at once. */
export const HELD = 6
/** How far apart the coil's strands stand (m), its turns, its pieces. */
const COIL_R = 0.34
const COIL_TURNS = 12

const FRAG = /* glsl */`
uniform vec3 uRed;
uniform vec3 uBlue;
uniform vec3 uRedRim;
uniform vec3 uBlueRim;
uniform float uTime;
varying float vSide;
varying float vPow;
varying float vAlong;
varying float vKind; // 0 a field line, 1 a filing
varying float vPole; // 0 red, 1 blue
varying float vRun;  // the light along it: crests a line, their speed in its sign
void main() {
  if (vPow <= 0.0) discard;
  float s = abs(vSide);
  vec3 glow = mix(uRed, uBlue, vPole);
  vec3 rim = mix(uRedRim, uBlueRim, vPole);
  vec3 c;
  float a;
  if (vKind > 0.5) {
    // Dark iron, a pale edge, lit by the pole at its tip
    c = mix(vec3(0.05, 0.06, 0.10), vec3(0.42, 0.47, 0.60), smoothstep(0.5, 0.0, abs(vSide - 0.35)));
    c = mix(c, glow, smoothstep(0.6, 0.95, vAlong));
    a = vPow;
  } else {
    float run = 0.5 + 0.5 * sin(vAlong * abs(vRun) * 6.2831853 - uTime * 11.0 * sign(vRun));
    run = run * run * run;
    // A thread of light in a soft sheath; where a crest runs it swells and burns white
    float in_ = s / (0.62 + 0.38 * run);
    c = mix(glow, rim, smoothstep(0.3, 0.75, in_));
    c = mix(c, vec3(1.0), (1.0 - smoothstep(0.05, 0.42, in_)) * (0.3 + 0.7 * run));
    a = (1.0 - smoothstep(0.35, 1.0, in_)) * vPow * (0.6 + 0.4 * run);
  }
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  // Light, but it covers what is behind it: it must show on his pale floor
  // as well as before his cobalt walls.
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * 0.92);
}
`

const fieldMaterial = (vertex: string, uniforms: Record<string, IUniform>): ShaderMaterial => new ShaderMaterial({
  uniforms: {
    uTime: { value: 0 },
    uRed: { value: new Color('#ff3b52') }, uBlue: { value: new Color('#38b4ff') },
    uRedRim: { value: new Color('#7d0a24') }, uBlueRim: { value: new Color('#0f2f9c') }, ...uniforms
  },
  vertexShader: `${RIBBON}
attribute vec4 aArc; // which line, how far along it, side, one piece
attribute vec4 aA;
attribute vec4 aB;
varying float vAlong;
varying float vKind;
varying float vPole;
varying float vRun;
${vertex}`,
  fragmentShader: FRAG,
  transparent: true,
  depthWrite: false,
  side: DoubleSide,
  blending: CustomBlending,
  blendSrc: OneFactor,
  blendDst: OneMinusSrcAlphaFactor
})

/** The end of the vertex shaders: the ribbon through `path`, `w` wide. */
const LAY = /* glsl */`
void lay(float w, float power, bool closed) {
  vAlong = aArc.y;
  bool last = !closed && aArc.y > 1.0 - aArc.w * 0.5;
  vec3 a = (modelViewMatrix * vec4(path(aArc.y), 1.0)).xyz;
  vec3 b = (modelViewMatrix * vec4(path(last ? aArc.y - aArc.w : aArc.y + aArc.w), 1.0)).xyz;
  if (last) b = a * 2.0 - b;
  ribbon(a, b, aArc.z, w, power);
}
float taper() { return pow(max(0.0, sin(3.14159 * aArc.y)), 0.5); }
`

const RING_VERT = /* glsl */`
uniform float uFront;
uniform float uReach;
uniform float uWake; // how far the front runs in a filing's life
// aA: 0 a strand of the coil: its phase, its pole
//     1 a filing: its foot (x, z), its distance out
//     2 a line leaping back from the front: where, its pole, its height
// aB: 1 its height, a random, its pole; 2 how far back it reaches, a random
float stand() {
  float age = (uFront - aA.w) / uWake;
  return age < 0.0 || age > 1.0 || aA.w > uReach ? 0.0 : smoothstep(0.0, 0.1, age) * (1.0 - smoothstep(0.5, 1.0, age));
}
vec3 path(float t) {
  float r = min(uFront, uReach);
  if (aA.x < 0.5) {
    float a = t * 6.2831853;
    float q = a * ${COIL_TURNS.toFixed(1)} + aA.y - uTime * 7.0;
    // (Never through the floor, and never inside out at its start)
    float m = min(${COIL_R.toFixed(2)}, r * 0.5);
    float d = max(0.05, r + cos(q) * m);
    return vec3(sin(a) * d, 0.08 + m + sin(q) * m, cos(a) * d);
  }
  if (aA.x < 1.5) {
    vec3 out_ = vec3(aA.y, 0.0, aA.z) / max(0.1, aA.w);
    float sway = sin(uTime * 26.0 + aB.y * 40.0) * 0.12;
    vec3 way_ = normalize(vec3(0.0, 1.0, 0.0) + out_ * (0.35 + 0.5 * aB.y) + cross(out_, vec3(0.0, 1.0, 0.0)) * ((aB.y - 0.5) * 0.5 + sway));
    return vec3(aA.y, 0.02, aA.z) + way_ * aB.x * stand() * t;
  }
  float a = aA.y + uTime * 0.5;
  float back = min(aB.x, r * 0.8);
  float d = r - back * t;
  a += (aB.y - 0.5) * 0.35 * t;
  return vec3(sin(a) * d, 0.06 + aA.w * min(1.0, r * 0.5) * sin(3.14159 * t), cos(a) * d);
}
${LAY}
void main() {
  // Past its reach the coil thins out where it stands
  float on = uFront < 0.0 ? 0.0 : 1.0 - clamp((uFront - uReach) / (uWake * 0.5), 0.0, 1.0);
  vKind = 0.0;
  if (aA.x < 0.5) {
    vPole = aA.z;
    vRun = 30.0;
    lay(0.085, on, true);
  } else if (aA.x < 1.5) {
    vKind = 1.0;
    vPole = aB.z;
    vRun = 1.0;
    lay(0.034 * (1.0 - 0.75 * aArc.y), stand() > 0.02 ? 1.0 : 0.0, false);
  } else {
    vPole = aA.z;
    vRun = -1.5;
    lay(0.055 * taper(), on * 0.95, false);
  }
}
`

/** Fixed noise: the same field every time. */
const noise = (seed: number) => (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
type Line = readonly [readonly number[], readonly number[]]

/** Each filing the front stands up, `per` a square metre. */
export const magnetFeet = (per: number): Array<{ x: number; z: number; d: number }> => {
  const n = Math.round(Math.PI * MAGNET_REACH * MAGNET_REACH * per)
  return Array.from({ length: n }, (_, k) => {
    const d = MAGNET_REACH * Math.sqrt((k + 0.5) / n)
    const a = k * 2.39996
    return { x: Math.sin(a) * d, z: Math.cos(a) * d, d }
  })
}

const ringGeometry = (low: boolean) => {
  const rnd = noise(53)
  const list: Line[] = []
  const strands = low ? 2 : 4
  for (let k = 0; k < strands; k++) list.push([[0, (k / strands) * Math.PI * 2, k % 2, 0], [0, 0, 0, 0]])
  const leaps = low ? 14 : 26
  for (let k = 0; k < leaps; k++) list.push([[2, ((k + rnd() * 0.5) / leaps) * Math.PI * 2, k % 2, 0.7 + rnd() * 0.7], [1.3 + rnd() * 1.1, rnd(), 0, 0]])
  for (const [k, f] of magnetFeet(low ? 0.8 : 1.7).entries()) list.push([[1, f.x, f.z, f.d], [0.22 + rnd() * 0.3, rnd(), k % 2, 0]])
  return arcGeometry(list, k => (k < strands ? COIL_TURNS * (low ? 12 : 14) : k < strands + leaps ? (low ? 9 : 14) : 1))
}

const PULL_VERT = /* glsl */`
uniform float uGrow; // 0 gone … 1 full
// (+Z runs from him to Flux; his red pole is on -X)
// aA: 0 a line of the field: which way it comes in, from how far, its arch
//     1 a filing dragged in over the floor: which way, its start in the round, its length
// aB: how high it enters him, its pole, a random, how far it spreads
vec3 path(float t) {
  float a = aA.y;
  if (aA.x < 0.5) {
    float r = mix(0.35, aA.z * (0.3 + 0.7 * uGrow), t);
    // Off one pole and round: it bows sideways on its way out
    float bow = a + aB.w * sin(3.14159 * t) * (0.7 + 0.3 * sin(uTime * 2.3 + aB.z * 9.0));
    float y = mix(aB.x, 0.06, t * t) + aA.w * sin(3.14159 * t) * uGrow;
    return vec3(sin(bow) * r, y, cos(bow) * r);
  }
  float go = fract(aA.z + uTime * (0.55 + 0.4 * aB.z));
  float r = ${PULL_REACH.toFixed(1)} * (1.0 - go * go) + 0.5 + t * aA.w * (0.6 + go);
  return vec3(sin(a) * r, 0.05 + 0.5 * go * go * go * aB.x + t * 0.05, cos(a) * r);
}
${LAY}
void main() {
  vPole = aB.y;
  vKind = aA.x;
  // The light runs into him
  vRun = -aB.z * 1.5 - 2.0;
  float on = uGrow > 0.01 ? uGrow : 0.0;
  if (aA.x < 0.5) lay(0.05 * (0.35 + 0.65 * taper()), on * (1.0 - 0.6 * aArc.y), false);
  else {
    float go = fract(aA.z + uTime * (0.55 + 0.4 * aB.z));
    vAlong = aArc.y;
    lay(0.03 * taper() + 0.008, go < 0.04 ? 0.0 : step(0.3, on), false);
  }
}
`

const pullGeometry = (low: boolean) => {
  const rnd = noise(91)
  const list: Line[] = []
  // Most of them come from where Flux stands, the rest from all round
  const lines = low ? 16 : 30
  for (let k = 0; k < lines; k++) {
    const u = ((k + 0.5) / lines) * 2 - 1
    const a = Math.sign(u) * Math.abs(u) ** 1.7 * Math.PI * 0.95
    list.push([[0, a, PULL_REACH * (0.62 + 0.38 * rnd()), 0.25 + rnd() * 1.1], [0.9 + rnd() * 0.9, u < 0 ? 0 : 1, rnd(), Math.sign(u) * (0.12 + rnd() * 0.3)]])
  }
  const filings = low ? 40 : 90
  for (let k = 0; k < filings; k++) list.push([[1, rnd() * Math.PI * 2, rnd(), 0.2 + rnd() * 0.25], [rnd() * 1.6, k % 2, rnd(), 0]])
  return arcGeometry(list, k => (k < lines ? (low ? 12 : 18) : 2))
}

const TETHER_VERT = /* glsl */`
uniform vec3 uA; // his hands
uniform vec3 uB; // the lump
uniform float uPower;
uniform float uArch; // how high it bows (m)
vec3 path(float t) {
  vec3 d = uB - uA;
  float len = length(d);
  vec3 p = normalize(cross(d, vec3(0.0, 1.0, 0.0)) + vec3(1e-4));
  vec3 q = normalize(cross(p, d));
  float w = t * len * 1.5 - uTime * 6.0 + aA.x * 3.14159;
  float m = min(0.2, len * 0.12) * sin(3.14159 * t);
  return mix(uA, uB, t) + (p * cos(w) + q * sin(w)) * m + vec3(0.0, uArch * sin(3.14159 * t), 0.0);
}
${LAY}
void main() {
  vKind = 0.0;
  vPole = aA.x;
  vRun = -4.0;
  lay(0.045, uPower, false);
}
`

export class MagnetWave extends GroundWave {
  private readonly field: { mesh: Mesh; mat: ShaderMaterial; seen: number; grow: number; want: number }
  private readonly held: Array<{ prop: ShotProp | null; line: Mesh; mat: ShaderMaterial; seen: number }> = []

  /** `lumps`: with the scrap he holds (the golem's is its own). */
  constructor(lumps = true) {
    super(ringGeometry(sceneQuality() === 'low'), () => [
      fieldMaterial(RING_VERT, { uFront: { value: 0 }, uReach: { value: MAGNET_REACH }, uWake: { value: 1 } })
    ], MAGNET_REACH, 2.4, (geo, m) => ticking(new Mesh(geo, m), m))
    const mat = fieldMaterial(PULL_VERT, { uGrow: { value: 0 } })
    this.field = { mesh: ticking(new Mesh(pullGeometry(this.low), mat), mat), mat, seen: 0, grow: 0, want: 1 }
    this.root.add(this.field.mesh)
    const geo = arcGeometry([[[0, 0, 0, 0], [0, 0, 0, 0]], [[1, 0, 0, 0], [0, 0, 0, 0]]], this.low ? 14 : 24)
    for (let k = 0; k < HELD; k++) {
      const mt = fieldMaterial(TETHER_VERT, { uA: { value: new Vector3() }, uB: { value: new Vector3() }, uPower: { value: 1 }, uArch: { value: 0.5 } })
      const h = { prop: lumps ? buildShotProp('scrapLump') : null, line: ticking(new Mesh(geo, mt), mt), mat: mt, seen: 0 }
      this.root.add(...(h.prop ? [h.prop.root] : []), h.line)
      this.held.push(h)
    }
    for (const o of [this.field.mesh, ...this.held.map(h => h.line)]) o.visible = false
  }

  /** He pulls at (x, z), towards Flux at (px, pz): said every tick while he
   *  does; once that falls silent the field dies down. `strength`: how much of it (0..1). */
  pull(x: number, z: number, px: number, pz: number, strength = 1): void {
    const f = this.field
    f.seen = 0.05
    f.want = strength
    f.mesh.position.set(x, 0, z)
    f.mesh.rotation.y = Math.atan2(px - x, pz - z)
    f.mesh.visible = true
  }

  /** How much of the pull's field is up (0..1). */
  get pulling(): number {
    return this.field.grow
  }

  /** Lump `k` hangs at (x, y, z) on its lines from (hx, hy, hz): said every tick too. */
  hold(k: number, hx: number, hy: number, hz: number, x: number, y: number, z: number, size: number, clock: number): void {
    const h = this.held[k]
    if (!h?.prop) return
    this.tether(k, hx, hy, hz, x, y, z)
    h.prop.root.visible = true
    poseShotProp(h.prop, x, y, z, 0, 0, 0, size, clock * 0.35 + k)
  }

  /** Just the lines, from (hx, hy, hz) to (x, y, z), bowed `arch` m: said every tick. */
  tether(k: number, hx: number, hy: number, hz: number, x: number, y: number, z: number, power = 1, arch = 0.5): void {
    const h = this.held[k]
    if (!h) return
    h.seen = 0.05
    h.line.visible = true
    h.mat.uniforms.uPower!.value = power
    h.mat.uniforms.uArch!.value = arch
    ;(h.mat.uniforms.uA!.value as Vector3).set(hx, hy, hz)
    ;(h.mat.uniforms.uB!.value as Vector3).set(x, y, z)
  }

  /** Lumps hanging now. */
  get holding(): number {
    return this.held.filter(h => h.line.visible).length
  }

  override update(dt: number, fx: Pick<Particles, 'emit'>): void {
    super.update(dt, fx)
    const f = this.field
    if (f.mesh.visible) {
      // (What was said since the last update holds through this one, however long it is)
      const to = f.seen > 0 ? f.want : 0
      f.seen -= dt
      f.grow += Math.min(dt / PULL_S, Math.max(-dt / PULL_S, to - f.grow))
      f.mat.uniforms.uGrow!.value = f.grow
      if (f.grow <= 1e-6 && f.seen <= 0) { f.grow = 0; f.mesh.visible = false }
    }
    for (const h of this.held) {
      if (!h.line.visible) continue
      if (h.seen <= 0) this.drop(h)
      h.seen -= dt
    }
  }

  private drop(h: { prop: ShotProp | null; line: Mesh; seen: number }): void {
    h.seen = 0
    h.line.visible = false
    if (h.prop) h.prop.root.visible = false
  }

  override halt(): void {
    super.halt()
    this.field.grow = this.field.seen = 0
    this.field.mesh.visible = false
    for (const h of this.held) this.drop(h)
  }

  /** Sparks off the coil. */
  protected crest(x: number, z: number, r: number, _speed: number, fx: Pick<Particles, 'emit'>): void {
    for (let k = 0; k < (this.low ? 1 : 2); k++) {
      const a = Math.random() * Math.PI * 2
      fx.emit({
        x: x + Math.sin(a) * r, y: 0.4, z: z + Math.cos(a) * r, vx: (Math.random() - 0.5) * 3, vy: 1.5 + Math.random() * 2.5, vz: (Math.random() - 0.5) * 3,
        color: Math.random() < 0.5 ? '#ff4a5e' : '#5ab4ff', size: 0.15, sizeEnd: 0.03, life: 0.4, gravity: 9
      })
    }
  }
}

function ticking(mesh: Mesh, m: ShaderMaterial): Mesh {
  mesh.frustumCulled = false
  mesh.renderOrder = 6
  mesh.onBeforeRender = () => {
    m.uniforms.uTime!.value = arcTime()
    m.uniformsNeedUpdate = true
  }
  return mesh
}
