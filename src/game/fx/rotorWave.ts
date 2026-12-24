import { Color, CustomBlending, DoubleSide, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, type IUniform } from 'three'
import { sceneQuality } from '../engine/quality'
import { RIBBON, arcGeometry } from './arcs'
import { GroundWave } from './groundWave'
import type { Particles } from './particles'
import { LAY, ticking, windFeet } from './wind'

/**
 * ─── The Rotor Master's wash (all his rotors throw outwards) ─────────────────
 *
 * The air under a helicopter: short streaks chasing each other round, white
 * with a lime rim, and the dust they sweep off the floor, which is most of what
 * is seen (the Gale Master's wind is long bands and feathers). A ring of it
 * runs outwards drawn exactly where it hits; a column pours down off his
 * rotor and out over the floor while he climbs or blows; and the gust he
 * blows at Flux is a roll of air, to be slid under. All of it moves in the
 * vertex shader: nothing is uploaded per frame.
 */

/** How far a wave can run (m), and how high its roll of air stands. */
export const ROTOR_REACH = 13
export const ROLL_TALL = 1.4
/** How far out over the floor the column's air runs (m). */
const WASH_OUT = 3.6
/** How long either takes to rise and to die (s), and how many rolls at once. */
const GROW_S = 0.22
const ROLLS = 3

const FRAG = /* glsl */`
uniform vec3 uWhite;
uniform vec3 uMid;
uniform vec3 uDeep;
uniform vec3 uDust;
uniform vec3 uShade;
varying float vSide;
varying float vPow;
varying float vAlong;
varying float vKind; // 0 a streak of air, 1.. a puff of dust (its random)
void main() {
  if (vPow <= 0.0) discard;
  vec3 c;
  float a;
  if (vKind > 0.5) {
    // A ball of dust, lumpy at the rim, lit from above
    vec2 p = vec2(vAlong * 2.0 - 1.0, vSide);
    float seed = (vKind - 1.0) * 40.0;
    float turn = atan(p.y, p.x);
    // (Round billows, meeting in creases)
    float r = length(p) / (0.80 + 0.15 * abs(sin(turn * 2.0 + seed)) + 0.05 * abs(sin(turn * 3.5 - seed)));
    float lit = p.y * 0.7 + 0.10 * sin(p.x * 4.0 + seed);
    c = mix(uShade, uDust, smoothstep(-0.55, 0.30, lit));
    a = (1.0 - smoothstep(0.35, 1.0, r)) * vPow;
  } else {
    float s = abs(vSide);
    c = mix(uWhite, uMid, smoothstep(0.15, 0.5, s));
    c = mix(c, uDeep, smoothstep(0.5, 0.9, s));
    a = (1.0 - smoothstep(0.84, 1.0, s)) * vPow;
  }
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * 0.96);
}
`

const washMaterial = (vertex: string, uniforms: Record<string, IUniform>): ShaderMaterial => new ShaderMaterial({
  uniforms: {
    uTime: { value: 0 },
    uWhite: { value: new Color('#ffffff') }, uMid: { value: new Color('#d8ff8a') }, uDeep: { value: new Color('#5c9c10') },
    uDust: { value: new Color('#ead9b0') }, uShade: { value: new Color('#9c8459') }, ...uniforms
  },
  vertexShader: `${RIBBON}
attribute vec4 aArc; // which piece, how far along it, side, one step
attribute vec4 aA;
attribute vec4 aB;
varying float vAlong;
varying float vKind;
void puff(vec3 c, float size, float turn, float seed, float power) {
  vAlong = aArc.y;
  vSide = aArc.z;
  vPow = power;
  vKind = 1.0 + seed;
  vec2 q = vec2(aArc.y * 2.0 - 1.0, aArc.z) * size;
  vec4 p = modelViewMatrix * vec4(c, 1.0);
  p.xy += q * (1.0 + 0.08 * sin(turn));
  gl_Position = power > 0.0 ? projectionMatrix * p : vec4(2.0, 2.0, 2.0, 1.0);
}
${vertex}`,
  fragmentShader: FRAG,
  transparent: true,
  depthWrite: false,
  side: DoubleSide,
  blending: CustomBlending,
  blendSrc: OneFactor,
  blendDst: OneMinusSrcAlphaFactor
})

const RING_VERT = /* glsl */`
uniform float uFront;
uniform float uReach;
uniform float uWake;
// aA: 0 a streak in the ring: its height, where it starts, how much of the round it takes
//     1 a puff rolling with the front: its height, where, its size
//     2 a puff left behind: its middle (x, z), its distance out
// aB: 0 how fast it goes round, how far behind the front, its width, a random
//     1 how far behind the front, how fast it goes round, -, a random
//     2 its size, -, -, a random
vec3 path(float t) {
  float a = aA.z + uTime * aB.x + t * aA.w;
  float d = max(0.05, min(uFront, uReach) - aB.y);
  return vec3(sin(a) * d, aA.y + 0.05 * sin(a * 5.0 + aB.w * 20.0), cos(a) * d);
}
${LAY}
void main() {
  float r = min(uFront, uReach);
  float on = uFront < 0.0 ? 0.0 : 1.0 - clamp((uFront - uReach) / (uWake * 0.6), 0.0, 1.0);
  if (aA.x < 0.5) {
    vKind = 0.0;
    vec3 p = path(aArc.y);
    vec2 q = normalize(p.xz + 1e-4);
    wrap(vec3(-q.x * 0.7, 0.7, -q.y * 0.7), aB.z * taper() * min(1.0, 0.3 + uFront * 0.5), on);
  } else if (aA.x < 1.5) {
    float a = aA.z + uTime * aB.y;
    float d = max(0.05, r - aB.x);
    float size = aA.w * min(1.0, 0.25 + uFront * 0.35) * (0.6 + 0.4 * on);
    puff(vec3(sin(a) * d, aA.y * min(1.0, 0.4 + uFront * 0.4) + size * 0.55, cos(a) * d), size, uTime * 9.0 + aB.w * 6.28, aB.w, on * 0.86);
  } else {
    float age = (uFront - aA.w) / uWake;
    float size = aB.x * (0.45 + 0.75 * sqrt(max(0.0, age)));
    vec2 q = normalize(vec2(aA.y, aA.z) + 1e-4) * age * 0.7;
    puff(vec3(aA.y + q.x, size * 0.6 + age * 0.25, aA.z + q.y), size, uTime * 4.0 + aB.w * 6.28, aB.w, age < 0.0 || age > 1.0 || aA.w > uReach ? 0.0 : (1.0 - age) * 0.7);
  }
}
`

/** Fixed noise: the same wave every time. */
const noise = (seed: number) => (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }

type Piece = readonly [readonly number[], readonly number[]]

const ringGeometry = (low: boolean) => {
  const rnd = noise(53)
  const list: Piece[] = []
  const left = windFeet(low ? 0.16 : 0.32)
  for (const f of left) list.push([[2, f.x, f.z, f.d], [0.32 + rnd() * 0.3, 0, 0, rnd()]])
  const puffs = low ? 28 : 52
  for (let k = 0; k < puffs; k++) list.push([[1, rnd() * 0.34, (k + rnd() * 0.7) / puffs * 6.283, 0.38 + rnd() * 0.34], [0.1 + rnd() * 0.7, 0.8 + rnd() * 0.5, 0, rnd()]])
  // The air last: over the dust it drives
  const streaks = low ? 18 : 30
  for (let k = 0; k < streaks; k++) {
    const h = 0.08 + 0.9 * (k / streaks) ** 1.3
    list.push([[0, h, rnd() * 6.28, 0.45 + rnd() * 0.75], [5 + rnd() * 2.5, h * 0.35 + rnd() * 0.15, 0.05 + 0.06 * rnd(), rnd()]])
  }
  return arcGeometry(list, k => (k < left.length + puffs ? 1 : 12))
}

const DOWN_VERT = /* glsl */`
uniform float uGrow;
uniform float uTall; // how high the rotor is that blows it (m)
// aA: 0 a streak of air, 1 a puff: where round it starts, how fast it goes, how long (or large) it is; aB.w: a random
// How far a piece has come: down off the blades (to 0.5), then out over the floor
vec3 spot(float s, float a) {
  float fall = clamp(s / 0.5, 0.0, 1.0);
  float out_ = clamp((s - 0.42) / 0.58, 0.0, 1.0);
  float r = mix(0.62 + 0.26 * aB.x, 0.95 + 0.35 * aB.x, fall) + out_ * ${WASH_OUT.toFixed(1)} * 0.75;
  float turn = a + s * 2.2;
  return vec3(sin(turn) * r, mix(uTall, 0.14 + 0.3 * aB.x * (1.0 - out_), fall * fall * (3.0 - 2.0 * fall)), cos(turn) * r);
}
float gone() { return fract(uTime * aA.z + aB.w); }
vec3 path(float t) { return spot(clamp(gone() * 1.25 - 0.2 + t * aA.w, 0.0, 1.0), aA.y); }
${LAY}
void main() {
  float q = gone();
  if (aA.x < 0.5) {
    vKind = 0.0;
    lay(0.036 * taper(), uGrow * smoothstep(0.0, 0.12, q) * (1.0 - smoothstep(0.7, 1.0, q)));
  } else {
    float size = aA.w * (0.35 + 0.8 * q);
    float r = 0.7 + q * ${WASH_OUT.toFixed(1)};
    float a = aA.y + q * 0.7;
    puff(vec3(sin(a) * r, size * 0.6 + q * 0.2, cos(a) * r), size, uTime * 5.0 + aB.w * 6.28, aB.w, uGrow * smoothstep(0.0, 0.15, q) * (1.0 - q) * 0.85);
  }
}
`

const downGeometry = (low: boolean) => {
  const rnd = noise(67)
  const list: Piece[] = []
  const puffs = low ? 18 : 32
  for (let k = 0; k < puffs; k++) list.push([[1, k * 2.39996, 0.9 + rnd() * 0.5, 0.45 + rnd() * 0.35], [rnd(), 0, 0, rnd()]])
  const streaks = low ? 16 : 30
  for (let k = 0; k < streaks; k++) list.push([[0, k * 2.39996, 1.2 + rnd() * 0.7, 0.2 + rnd() * 0.12], [rnd(), 0, 0, rnd()]])
  return arcGeometry(list, k => (k < puffs ? 1 : 9))
}

const ROLL_VERT = /* glsl */`
uniform float uGrow;
uniform float uWide;
// aA: 0 a streak lying along the roll: its middle across (-1..1), where round it, how much of the width it takes
//     1 a puff left at its foot: where across, how fast, its size; 2 one carried round with it: where across, where round it, its size
// aB: how far off the middle, its width, its rate, a random
const float MID = ${(ROLL_TALL * 0.55).toFixed(2)};
// (Over the top and forwards: it rolls the way it runs; thinner at both ends)
vec3 on_(float x, float a) {
  float r = MID * (0.66 + 0.30 * aB.x) * (1.0 - 0.4 * x * x) * (0.4 + 0.6 * uGrow);
  return vec3(x * uWide, MID + cos(a) * r, sin(a) * r);
}
float round_(float t) { return aA.z + uTime * aB.z + (t - 0.5) * 0.9; }
vec3 path(float t) { return on_(clamp(aA.y + (t - 0.5) * aA.w, -1.1, 1.1), round_(t)); }
${LAY}
void main() {
  if (aA.x < 0.5) {
    vKind = 0.0;
    float a = round_(aArc.y);
    wrap(vec3(0.0, -sin(a), cos(a)), aB.y * taper(), uGrow > 0.01 ? uGrow : 0.0);
  } else if (aA.x > 1.5) {
    float a = aA.z + uTime * aB.z;
    puff(on_(aA.y, a) * vec3(1.0, 0.92, 0.92), aA.w * (0.5 + 0.5 * uGrow), uTime * 6.0 + aB.w * 6.28, aB.w, uGrow * 0.8);
  } else {
    float q = fract(uTime * aA.z + aB.w);
    float size = aA.w * (0.4 + 0.8 * q);
    puff(vec3(aA.y * uWide * (1.0 + 0.3 * q), size * 0.6 + q * 0.25, 0.35 - q * 2.6), size, uTime * 6.0 + aB.w * 6.28, aB.w, uGrow * smoothstep(0.0, 0.1, q) * (1.0 - q) * 0.9);
  }
}
`

const rollGeometry = (low: boolean) => {
  const rnd = noise(29)
  const list: Piece[] = []
  const puffs = low ? 14 : 26
  for (let k = 0; k < puffs; k++) list.push([[1, (k + rnd()) / puffs * 2 - 1, 1.6 + rnd() * 0.8, 0.42 + rnd() * 0.34], [0, 0, 0, rnd()]])
  const carried = low ? 10 : 18
  for (let k = 0; k < carried; k++) list.push([[2, (k + rnd()) / carried * 1.9 - 0.95, k * 2.39996, 0.34 + rnd() * 0.2], [rnd() * 0.6, 0, 5 + rnd() * 1.5, rnd()]])
  const bands = low ? 14 : 24
  for (let k = 0; k < bands; k++) list.push([[0, rnd() * 1.2 - 0.6, k * 2.39996, 0.7 + rnd() * 0.8], [0.5 + rnd() * 0.5, 0.035 + rnd() * 0.035, 6.5 + rnd() * 2, rnd()]])
  return arcGeometry(list, k => (k < puffs + carried ? 1 : 12))
}

/** Something that stands while it is said every tick, and dies down once it is not. */
interface Said { mesh: Mesh; mat: ShaderMaterial; of: object | null; seen: number; grow: number }

export class RotorWave extends GroundWave {
  private readonly rolls: Said[] = []
  private readonly wash: Said

  constructor() {
    super(ringGeometry(sceneQuality() === 'low'), () => [
      washMaterial(RING_VERT, { uFront: { value: 0 }, uReach: { value: ROTOR_REACH }, uWake: { value: 1 } })
    ], ROTOR_REACH, 0, (geo, m) => ticking(new Mesh(geo, m), m))
    const said = (geo: ReturnType<typeof arcGeometry>, vert: string, uniforms: Record<string, IUniform>): Said => {
      const mat = washMaterial(vert, { uGrow: { value: 0 }, ...uniforms })
      const mesh = ticking(new Mesh(geo, mat), mat)
      mesh.frustumCulled = false
      mesh.visible = false
      this.root.add(mesh)
      return { mesh, mat, of: null, seen: 0, grow: 0 }
    }
    this.wash = said(downGeometry(this.low), DOWN_VERT, { uTall: { value: 3 } })
    const roll = rollGeometry(this.low)
    for (let k = 0; k < ROLLS; k++) this.rolls.push(said(roll, ROLL_VERT, { uWide: { value: 1 } }))
  }

  private say(s: Said, of: object, x: number, z: number): void {
    if (s.of !== of) s.grow = 0
    s.of = of
    s.seen = 0.05
    s.mesh.position.set(x, 0, z)
    s.mesh.visible = true
  }

  /** His rotor, `tall` m up over (x, z), blows straight down: said every tick. */
  down(x: number, z: number, tall: number): void {
    this.say(this.wash, this, x, z)
    this.wash.mat.uniforms.uTall!.value = tall
  }

  /** The gust `of` rolls along (dx, dz), `wide` m to each side: said every tick too. */
  roll(of: object, x: number, z: number, dx: number, dz: number, wide: number): void {
    const s = this.rolls.find(q => q.of === of) ?? this.rolls.find(q => !q.of) ?? this.rolls.reduce((a, b) => (b.seen < a.seen ? b : a))
    this.say(s, of, x, z)
    s.mesh.rotation.y = Math.atan2(dx, dz)
    s.mat.uniforms.uWide!.value = wide
  }

  /** Rolls of air on their way, and whether his rotor blows now. */
  get rolling(): number { return this.rolls.filter(s => s.of).length }
  get blowing(): boolean { return !!this.wash.of }

  override update(dt: number, fx: Pick<Particles, 'emit'>): void {
    super.update(dt, fx)
    for (const s of [this.wash, ...this.rolls]) {
      if (!s.of) continue
      s.seen -= dt
      s.grow = Math.min(1, s.grow + (s.seen > 0 ? dt : -dt) / GROW_S)
      s.mat.uniforms.uGrow!.value = Math.max(0, s.grow)
      if (s.grow <= 0) {
        s.of = null
        s.mesh.visible = false
      }
    }
  }

  /** Grit thrown up along the front. */
  protected crest(x: number, z: number, r: number, speed: number, fx: Pick<Particles, 'emit'>): void {
    for (let k = 0; k < (this.low ? 1 : 2); k++) {
      const a = Math.random() * Math.PI * 2
      const s = speed * 0.45
      fx.emit({
        x: x + Math.sin(a) * r, y: 0.15, z: z + Math.cos(a) * r, vx: Math.sin(a) * s, vy: 1.6 + Math.random() * 1.8, vz: Math.cos(a) * s,
        color: '#8a7448', size: 0.1, sizeEnd: 0.05, life: 0.45, gravity: 7
      })
    }
  }
}
