import {
  BufferAttribute, BufferGeometry, Color, CustomBlending, DoubleSide, Group, Mesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry,
  Quaternion, ShaderMaterial, SphereGeometry, SRGBColorSpace, Vector3, type IUniform
} from 'three'
import { deviceTier } from '../engine/sceneTier'
import type { ChargeInfo } from '../sim/stats'

/**
 * ─── Plasma: the buster's shots ──────────────────────────────────────────────
 *
 * Flux sees his own shot from right behind it, so what trails after it lies
 * over it: the old tail cone and torus rings were flat circles in one another
 * (owner, 2026-12-24). This one is made to be looked at from behind:
 *
 *  - the ball: a skin of running veins, white-hot inside, a dark saturated rim
 *    that holds its shape before a bright sky as before a black wall;
 *  - the flare behind it, turned to the eye: a glow, spikes (a perfect shot is
 *    a golden star), broken arcs, for the Overload a violet whirl and lightning;
 *  - the wake: ribbons that wind round the way it came, a streaky tail and torn
 *    shock rings, all one mesh, a spiral from behind and a comet from the side;
 *  - the light it throws on the floor under it.
 *
 * Three draws a shot and one for the floor (the old one: five to seven), all
 * worked out in the shaders: nothing is built or uploaded while it flies.
 * `PlasmaBursts` is what it leaves the muzzle with and what it ends in: one
 * draw each.
 *
 * Colours are light laid over the picture (one, one minus alpha): it adds, and
 * covers a little of what is behind it, or a bright room washes it out to white.
 */

export interface PlasmaLook {
  /** The heart, the body, the rim and the arcs, sparks and ribbons. */
  hot: string
  glow: string
  deep: string
  accent: string
  /** The ball's radius against its kind's. */
  ball: number
  /** Half the flare's width (m). */
  flare: number
  /** Spikes, whirl and lightning in the flare, 0..1 each. */
  star: number
  swirl: number
  bolt: number
  /** How much the ball boils. */
  wild: number
  /** The wake's length (in ball radii), its ribbons (0..3) and rings (0..2). */
  tail: number
  ribbons: number
  rings: number
  /** The burst it ends in: half its width (m) and how long (s). */
  burst: number
  burstT: number
}

export type PlasmaKind = 'pellet' | 'charge1' | 'charge2' | 'charge3'

const LOOKS: Record<PlasmaKind, PlasmaLook> = {
  pellet: { hot: '#fffbe0', glow: '#ffd94a', deep: '#ff8a12', accent: '#fff2a0', ball: 1, flare: 0.42, star: 0.45, swirl: 0, bolt: 0, wild: 0.03, tail: 9, ribbons: 0, rings: 0, burst: 0.45, burstT: 0.18 },
  charge1: { hot: '#fbffe2', glow: '#8dff48', deep: '#0f9a3c', accent: '#dcff8a', ball: 1, flare: 0.72, star: 0.4, swirl: 0, bolt: 0, wild: 0.04, tail: 6, ribbons: 2, rings: 0, burst: 0.85, burstT: 0.28 },
  charge2: { hot: '#f4feff', glow: '#30d4ff', deep: '#0c48e8', accent: '#a4f8ff', ball: 1, flare: 1.15, star: 0.55, swirl: 0.35, bolt: 0.35, wild: 0.05, tail: 7, ribbons: 2, rings: 1, burst: 1.5, burstT: 0.36 },
  // The Overload, in the epic violet
  charge3: { hot: '#fff0ff', glow: '#a94bff', deep: '#4a08d0', accent: '#ff62e0', ball: 1, flare: 1.75, star: 0.35, swirl: 1, bolt: 1, wild: 0.075, tail: 8, ribbons: 3, rings: 2, burst: 2.5, burstT: 0.5 }
}
/** Let go in the golden moment (or a lucky crit): the same shot turned to gold, a star. */
const GOLD: Partial<PlasmaLook> = { hot: '#fff3c4', glow: '#ffae10', deep: '#f24a00', accent: '#ffe884', star: 1, swirl: 0 }
const PERFECT: Record<PlasmaKind, PlasmaLook> = {
  pellet: { ...LOOKS.pellet, ...GOLD, star: 0.8, flare: 0.55 },
  charge1: { ...LOOKS.charge1, ...GOLD, flare: 0.95, burst: 1.1 },
  charge2: { ...LOOKS.charge2, ...GOLD, ball: 1.12, flare: 1.55, bolt: 0.35, wild: 0.06, ribbons: 3, rings: 2, burst: 2.1, burstT: 0.44 },
  // Both at once: a golden star in the Overload's violet storm
  charge3: { ...LOOKS.charge3, ...GOLD, deep: '#8a12f0', accent: '#c86aff', ball: 1.05, flare: 2.05, swirl: 0.8, bolt: 1, burst: 2.9, burstT: 0.56 }
}
/**
 * What the machines fire: the quick shot's plasma in their own colour, warm
 * for all but the elements, so hostile reads as hostile. They come head on, so
 * they have no wake (nobody would see it). `orb`: the slow one that hunts Flux
 * and can be shot down, a whirl; `shell`: a mortar's ball; `reflect`: a shot
 * sent back at its sender, Flux's own again.
 */
export type FoeKind = 'enemy' | 'orb' | 'shell' | 'reflect'
const FOE: Record<FoeKind, Partial<PlasmaLook>> = {
  enemy: { flare: 0.5, star: 0.35 },
  orb: { flare: 0.85, star: 0, swirl: 0.9, wild: 0.07, burst: 0.8, burstT: 0.28 },
  shell: { flare: 0.7, star: 0.2, bolt: 0.3, wild: 0.08, burst: 0.9, burstT: 0.3 },
  reflect: { flare: 0.85, star: 0.9, wild: 0.05, tail: 8, ribbons: 2, burst: 1.3, burstT: 0.34 }
}
const foes = new Map<string, PlasmaLook>()
const _hsl = { h: 0, s: 0, l: 0 }
export const foeLook = (kind: FoeKind, glow: string): PlasmaLook => {
  const id = kind + glow
  let L = foes.get(id)
  if (!L) {
    const c = new Color(glow)
    c.getHSL(_hsl, SRGBColorSpace)
    const { h, l } = _hsl
    const tone = (dh: number, lt: number): string => `#${new Color().setHSL((h + dh + 1) % 1, 1, lt, SRGBColorSpace).getHexString()}`
    L = { ...LOOKS.pellet, tail: 0, hot: `#${c.clone().lerp(new Color('#ffffff'), 0.86).getHexString()}`, glow, deep: tone(-0.045, l * 0.5), accent: tone(0.035, Math.min(0.85, l + 0.12)), ...FOE[kind] }
    foes.set(id, L)
  }
  return L
}
/** The last moment before a shot lands: it flashes white, block now. */
const TELL: Paint = { hot: '#ffffff', glow: '#ffffff', deep: '#cfe0ff', accent: '#ffffff' }

export const plasmaLook = (kind: PlasmaKind, perfect = false): PlasmaLook => (perfect ? PERFECT : LOOKS)[kind]

const HASH = /* glsl */`
#define TAU 6.2831853
float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
`
/** Spikes and lightning, for the flare and the burst: a angle, r 0..1. */
const RAYS = /* glsl */`
// n spikes of all lengths, each narrowing to its point
float spikes(float a, float r, float n, float turn, float wide, float seed) {
  float x = a / TAU * n + turn * n;
  float len = 0.42 + 0.58 * h1(mod(floor(x), n) + seed);
  float k = 1.0 - r / len;
  if (k <= 0.0) return 0.0;
  return smoothstep(wide * k, 0.0, abs(fract(x) - 0.5)) * k;
}
// One crooked bolt from the middle out
float bolt(float a, float r, float seed) {
  float x = r * 8.0;
  float jag = mix(h1(floor(x) + seed * 3.7), h1(floor(x) + 1.0 + seed * 3.7), fract(x)) - 0.5;
  float d = a - h1(seed) * TAU - jag * 0.9;
  d = abs(mod(d + TAU * 0.5, TAU) - TAU * 0.5) * r;
  return smoothstep(0.035, 0.0, d) * step(r, 0.6 + 0.4 * h1(seed + 5.0)) * (1.0 - r * 0.6);
}
`
const PAINT = /* glsl */`
uniform vec3 uHot;
uniform vec3 uGlow;
uniform vec3 uDeep;
uniform vec3 uAccent;
uniform float uTime;
`
/** Light c with a share of cover. (The conversion first, or thin light would grow a grey hem.) */
const OUT = /* glsl */`
  float m = clamp(max(c.r, max(c.g, c.b)), 0.0001, 1.0);
  gl_FragColor = vec4(min(c / m, vec3(1.0)), 1.0);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * m, m * uCover);
`

const BALL_VERT = /* glsl */`
uniform float uTime;
uniform float uWild;
varying vec3 vP;
varying float vRim;
void main() {
  vP = normalize(position);
  float w = sin(vP.x * 3.6 + uTime * 23.0) * sin(vP.y * 3.1 - uTime * 19.0) + 0.5 * sin(vP.z * 4.6 + uTime * 31.0);
  vec4 mv = modelViewMatrix * vec4(position * (1.0 + uWild * w), 1.0);
  vRim = 1.0 - abs(dot(normalize(normalMatrix * vP), normalize(mv.xyz)));
  gl_Position = projectionMatrix * mv;
}
`
const BALL_FRAG = /* glsl */`
${PAINT}
varying vec3 vP;
varying float vRim;
void main() {
  vec3 q = vP * 2.4 + vec3(0.0, uTime * 1.7, uTime * 2.6);
  q += 0.7 * sin(q.yzx * 1.9 + uTime * 5.0);
  float vein = 1.0 - abs(sin(q.x * 1.6 + q.z) * cos(q.y * 1.8 - q.x));
  vein = smoothstep(0.55, 0.95, vein);
  vec3 c = mix(uHot, uGlow, smoothstep(0.08, 0.5, vRim + 0.22 - vein * 0.4));
  c = mix(c, uDeep, smoothstep(0.55, 0.8, vRim - vein * 0.12));
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}
`

/** A quad turned to the eye, whatever its parents turn. */
const FACING_VERT = /* glsl */`
uniform float uSize;
uniform float uPull;
varying vec2 vUv2;
void main() {
  vUv2 = position.xy;
  vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  // Toward the eye along the line of sight: it covers the same, before what it struck
  float d = length(mv.xyz);
  float k = max(0.4, d - uPull) / max(0.001, d);
  mv.xyz *= k;
  mv.xy += position.xy * uSize * length(modelViewMatrix[0].xyz) * k;
  gl_Position = projectionMatrix * mv;
}
`
const FLARE_FRAG = /* glsl */`
${HASH}${PAINT}${RAYS}
uniform float uStar;
uniform float uSwirl;
uniform float uBolt;
uniform float uCover;
varying vec2 vUv2;
void main() {
  float r = length(vUv2);
  if (r > 1.0) discard;
  float a = atan(vUv2.y, vUv2.x);
  float edge = 1.0 - r;
  vec3 c = uGlow * edge * edge * edge * 0.95;
  // Four long spikes that turn slowly, and a crown of short ones that flicker
  if (uStar > 0.0) {
    float x = a / TAU * 4.0 + uTime * 0.35;
    float big = smoothstep(0.12 * edge * edge, 0.0, abs(fract(x) - 0.5)) * edge;
    float crown = spikes(a, r * 1.55, 14.0, -uTime * 0.22, 0.42, floor(uTime * 18.0));
    c += mix(uGlow, uHot, edge * edge) * (big * 1.5 + crown * 0.9) * uStar;
  }
  if (uSwirl > 0.0) {
    float arm = sin(a * 3.0 + log(r + 0.04) * 4.2 + uTime * 17.0);
    c += mix(uAccent, uGlow, r) * smoothstep(0.35, 0.95, arm) * edge * smoothstep(0.08, 0.3, r) * 1.1 * uSwirl;
  }
  // Two torn arcs, one against the other
  float torn = smoothstep(0.15, 0.75, sin(a * 2.0 + uTime * 9.0)) * smoothstep(0.045, 0.0, abs(r - 0.5 - 0.03 * sin(uTime * 13.0)));
  torn += smoothstep(0.25, 0.8, sin(a * 3.0 - uTime * 12.0)) * smoothstep(0.035, 0.0, abs(r - 0.66)) * 0.8;
  c += uAccent * torn * (0.35 + 0.65 * max(uStar, uSwirl));
  #ifdef BOLTS
  if (uBolt > 0.0) for (int i = 0; i < 3; i++) {
    float k = float(i);
    float seed = floor(uTime * 15.0 + k * 0.37) + k * 19.0;
    c += mix(uAccent, uHot, 0.6) * bolt(a, r, seed) * step(h1(seed + 2.0), uBolt) * 1.4;
  }
  #endif
  ${OUT}
}
`

/** x: angle or how far back (0..1); y: how far back or the side (−1, 1); z: which one. */
const WAKE_VERT = /* glsl */`
attribute float aPart;
uniform float uTime;
uniform float uLen;
uniform float uRibbons;
uniform float uRings;
varying vec4 vC;
void main() {
  vec3 p;
  float back = position.x;
  bool gone = false;
  if (aPart < 0.5) {
    back = position.y;
    float a = position.x;
    float w = 0.92 * pow(1.0 - back, 0.7) * (1.0 + 0.16 * sin(a * 5.0 - uTime * 40.0 + back * 11.0) * back);
    p = vec3(cos(a) * w, sin(a) * w, -back * uLen);
  } else if (aPart < 1.5) {
    float side = position.y;
    float a = position.z / max(1.0, uRibbons) * 6.2831853 + back * 6.5 - uTime * 15.0;
    float wide = 0.3 * sin(3.14159 * min(1.0, back * 0.85 + 0.16));
    float rad = 1.12 + back * 1.35 + side * wide * 0.65;
    p = vec3(cos(a) * rad, sin(a) * rad, -back * uLen * 0.85 + side * wide);
    gone = position.z >= uRibbons;
  } else {
    float side = position.y;
    float a = position.x;
    back = fract(uTime * 2.7 + position.z / max(1.0, uRings));
    float rad = 1.2 + back * 2.3 + side * 0.13 * (1.0 - back);
    p = vec3(cos(a) * rad, sin(a) * rad, -back * uLen * 0.7);
    gone = position.z >= uRings;
  }
  vC = vec4(aPart, back, position.x, position.y);
  gl_Position = gone ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`
const WAKE_FRAG = /* glsl */`
${PAINT}
uniform float uCover;
varying vec4 vC;
void main() {
  float back = vC.y;
  float on = 1.0 - back;
  vec3 c;
  if (vC.x < 0.5) {
    float streak = 0.5 + 0.5 * sin(vC.z * 7.0 + back * 9.0 - uTime * 36.0);
    c = mix(uGlow, uDeep, back) * on * on * (0.22 + 0.6 * streak * streak);
  } else if (vC.x < 1.5) {
    float body = 1.0 - vC.w * vC.w;
    c = mix(mix(uHot, uAccent, min(1.0, back * 3.0)), uGlow, back) * body * pow(on, 1.3) * 1.15;
  } else {
    float torn = smoothstep(0.0, 0.7, sin(vC.z * 3.0 + uTime * 8.0));
    c = uAccent * torn * (1.0 - vC.w * vC.w) * on * on;
  }
  ${OUT}
}
`
const FLOOR_VERT = /* glsl */`
varying vec2 vUv2;
void main() {
  vUv2 = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x, 0.0, -position.y, 1.0);
}
`
const FLOOR_FRAG = /* glsl */`
uniform vec3 uGlow;
uniform float uPower;
varying vec2 vUv2;
void main() {
  float k = max(0.0, 1.0 - length(vUv2));
  gl_FragColor = vec4(uGlow, 1.0);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * k * k * uPower, 0.0);
}
`
/** uT 0..1 through its life. */
const BURST_FRAG = /* glsl */`
${HASH}${PAINT}${RAYS}
uniform float uT;
uniform float uSeed;
uniform float uStar;
uniform float uSwirl;
uniform float uBolt;
uniform float uCover;
varying vec2 vUv2;
void main() {
  float r = length(vUv2);
  if (r > 1.0) discard;
  float a = atan(vUv2.y, vUv2.x) + uSeed;
  float gone = 1.0 - uT;
  float fast = 1.0 - gone * gone * gone;
  // The flash: white, over at once
  float flash = max(0.0, 1.0 - uT * 2.6);
  vec3 c = uHot * smoothstep(0.3, 0.02, r) * flash * 1.5;
  c += uGlow * (1.0 - r) * (1.0 - r) * gone * gone * 0.9;
  // The shock: a ring that tears as it widens, a thinner one after it
  float front = fast * 0.94;
  float tear = 0.5 + 0.5 * sin(a * 5.0 + sin(a * 3.0 + uSeed) * 2.0);
  float hold = smoothstep(uT * 1.25 - 0.35, uT * 1.25 - 0.1, tear);
  c += mix(uHot, uGlow, min(1.0, uT * 2.5)) * smoothstep(0.02 + 0.11 * gone, 0.0, abs(r - front)) * hold * gone * 1.5;
  c += uAccent * smoothstep(0.035, 0.0, abs(r - front * 0.62)) * (1.0 - hold * 0.7) * gone;
  // Streaks thrown out: their near ends leave the middle
  float ray = spikes(a, r * 0.98, 11.0, 0.0, 0.3, uSeed) + spikes(a, r * 1.2, 7.0, 0.3, 0.22, uSeed + 9.0);
  c += mix(uHot, uAccent, uT) * ray * smoothstep(fast * 0.8 - 0.25, fast * 0.8, r) * step(r, front + 0.12) * gone * (1.0 + 0.4 * uStar);
  // What is left of the ball, boiling away
  float smoke = sin(a * 4.0 + r * 9.0 - uT * 7.0 + uSeed) * sin(a * 3.0 - r * 13.0 + uT * 5.0) * 0.5 + 0.5;
  c += mix(uGlow, uDeep, uT) * smoothstep(uT * 1.1, uT * 1.1 + 0.25, smoke) * smoothstep(front * 0.85, front * 0.3, r) * gone * 0.8;
  if (uSwirl > 0.0) c += uAccent * smoothstep(0.5, 0.98, sin(a * 3.0 + log(r + 0.05) * 4.0 + uT * 9.0)) * step(r, front) * gone * gone * uSwirl * 0.8;
  #ifdef BOLTS
  if (uBolt > 0.0) for (int i = 0; i < 4; i++) {
    float k = float(i);
    float seed = floor(uT * 9.0 + k * 0.27) + k * 13.0 + uSeed;
    c += mix(uAccent, uHot, 0.55) * bolt(a, r / max(0.35, front), seed) * step(h1(seed + 2.0), uBolt) * min(1.0, gone * 1.6);
  }
  #endif
  ${OUT}
}
`

const coilGeo = ((): BufferGeometry => {
  const pos: number[] = []
  const idx: number[] = []
  const N = 28
  for (let k = 0; k < 4; k++) for (let j = 0; j < 3; j++) for (let i = 0; i <= N; i++) {
    const v = pos.length / 3
    pos.push((i / N) * Math.PI * 2, j - 1, k)
    if (j < 2 && i < N) idx.push(v, v + 1, v + N + 1, v + 1, v + N + 2, v + N + 1)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setIndex(idx)
  return g
})()
const ballGeo = new SphereGeometry(1, 28, 18)
/** A quick shot's: small on screen, and a room can be full of them. */
const smallGeo = new SphereGeometry(1, 14, 10)
const quadGeo = new PlaneGeometry(2, 2)
/** The wake: a cone, three ribbons, two rings; the shader bends them and hides the ones a look has not. */
const wakeGeo = ((): BufferGeometry => {
  const pos: number[] = []
  const part: number[] = []
  const idx: number[] = []
  const strip = (kind: number, n: number, rows: number, at: (i: number, j: number) => [number, number, number]): void => {
    const base = part.length
    for (let j = 0; j < rows; j++) for (let i = 0; i <= n; i++) { pos.push(...at(i / n, j / (rows - 1))); part.push(kind) }
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < n; i++) {
      const a = base + j * (n + 1) + i
      idx.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1)
    }
  }
  strip(0, 16, 5, (u, v) => [u * Math.PI * 2, v, 0])
  for (let k = 0; k < 3; k++) strip(1, 18, 3, (u, v) => [u, v * 2 - 1, k])
  for (let k = 0; k < 2; k++) strip(2, 28, 3, (u, v) => [u * Math.PI * 2, v * 2 - 1, k])
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('aPart', new BufferAttribute(new Float32Array(part), 1))
  g.setIndex(idx)
  return g
})()

/** Lightning and the light on the floor are for devices that have the time. */
const rich = (): boolean => deviceTier() !== 'weak'

type Uniforms = Record<string, IUniform>
const paints = (): Uniforms => ({ uHot: { value: new Color() }, uGlow: { value: new Color() }, uDeep: { value: new Color() }, uAccent: { value: new Color() }, uTime: { value: 0 } })
/** One set of colours is one set of objects: every part of a shot reads the same. */
const light = (vertexShader: string, fragmentShader: string, uniforms: Uniforms, bolts = false): ShaderMaterial => new ShaderMaterial({
  uniforms, vertexShader, fragmentShader, defines: bolts ? { BOLTS: 1 } : {},
  transparent: true, depthWrite: false, toneMapped: false,
  blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor
})

/** The charge as it gathers: what falls into the muzzle, and the pulse of a level reached. */
const GATHER_FRAG = /* glsl */`
${HASH}${PAINT}${RAYS}
uniform float uK;
uniform float uPulse;
uniform float uStar;
uniform float uSwirl;
uniform float uBolt;
uniform float uCover;
varying vec2 vUv2;
// Streaks falling in along a spiral: n lanes, each at its own pace
float fall(float a, float r, float n, float pace, float seed) {
  float x = (a + (1.0 - r) * 1.5) / TAU * n;
  float id = mod(floor(x), n);
  float h = h1(id + seed);
  float head = 1.0 - fract(uTime * pace * (0.7 + 0.6 * h) + h * 7.0);
  float along = (r - head) / 0.3;
  if (along < 0.0 || along > 1.0) return 0.0;
  float thin = smoothstep(0.27 * (1.0 - along) + 0.05, 0.0, abs(fract(x) - 0.5));
  return thin * (1.0 - along) * smoothstep(0.0, 0.18, along) * 1.25 * smoothstep(1.0, 0.7, r) * step(h1(id + seed + 3.0), 0.3 + 0.7 * uK);
}
void main() {
  float r = length(vUv2);
  if (r > 1.0) discard;
  float a = atan(vUv2.y, vUv2.x);
  float edge = 1.0 - r;
  vec3 c = uGlow * edge * edge * edge * (0.35 + 0.6 * uK);
  vec3 ink = mix(uHot, uGlow, smoothstep(0.1, 0.45, r));
  c += ink * fall(a, r, 17.0, 0.075, 1.0) * (0.8 + 0.6 * uK) + mix(ink, uAccent, 0.5) * fall(a + 0.3, r, 11.0, 0.055, 21.0) * (0.6 + 0.6 * uK);
  // A torn ring that closes on the muzzle, over and over
  float shut = 1.0 - fract(uTime * 0.06);
  c += uAccent * smoothstep(0.05, 0.0, abs(r - shut * 0.92)) * smoothstep(-0.2, 0.7, sin(a * 3.0 + uTime * 0.4)) * (1.0 - shut) * uK * 1.2;
  if (uSwirl > 0.0) {
    float arm = sin(a * 3.0 + log(r + 0.05) * 4.4 + uTime * 0.7);
    c += mix(uAccent, uGlow, r) * smoothstep(0.35, 0.95, arm) * edge * smoothstep(0.1, 0.35, r) * 1.25 * uSwirl;
  }
  if (uStar > 0.0) {
    float x = a / TAU * 4.0 + uTime * 0.02;
    float big = smoothstep(0.12 * edge * edge, 0.0, abs(fract(x) - 0.5)) * edge;
    c += mix(uGlow, uHot, edge * edge) * (big * 1.9 + spikes(a, r * 1.4, 14.0, uTime * 0.01, 0.42, floor(uTime * 0.5)) * 0.9) * uStar;
  }
  #ifdef BOLTS
  if (uBolt > 0.0) for (int i = 0; i < 3; i++) {
    float k = float(i);
    float seed = floor(uTime * 0.55 + k * 0.37) + k * 19.0;
    c += mix(uAccent, uHot, 0.6) * bolt(a, r, seed) * step(h1(seed + 2.0), uBolt) * 1.4;
  }
  #endif
  // The level reached
  float gone = 1.0 - uPulse;
  float front = 1.0 - gone * gone * gone;
  c += mix(uHot, uAccent, uPulse) * smoothstep(0.03 + 0.12 * gone, 0.0, abs(r - front * 0.93)) * gone * 1.6;
  c += uHot * smoothstep(0.55, 0.0, r) * max(0.0, 1.0 - uPulse * 2.5);
  c *= smoothstep(1.0, 0.86, r);
  ${OUT}
}
`
/** Rings of light round the barrel, running up it to the muzzle. x: angle, y: side (−1, 1), z: which one. */
const COIL_VERT = /* glsl */`
uniform float uTime;
uniform float uRad;
varying vec4 vC;
void main() {
  float f = fract(uTime * 0.045 + position.z / 4.0);
  float a = position.x;
  float side = position.y;
  float rad = uRad * (1.0 + 0.3 * (1.0 - f) * (1.0 - f)) + abs(side) * -0.004;
  vC = vec4(f, a, side, 0.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(cos(a) * rad, sin(a) * rad, mix(0.45, 0.12, f) + side * 0.014, 1.0);
}
`
const COIL_FRAG = /* glsl */`
${PAINT}
uniform float uK;
uniform float uCover;
varying vec4 vC;
void main() {
  float run = smoothstep(0.0, 0.25, vC.x) * smoothstep(1.0, 0.92, vC.x);
  float body = 1.0 - vC.z * vC.z;
  float torn = 0.55 + 0.45 * sin(vC.y * 3.0 - uTime * 0.8 + vC.x * 9.0);
  vec3 c = mix(uAccent, uHot, body * vC.x) * body * run * torn * uK * 1.3;
  ${OUT}
}
`

/** The biggest light on the floor (m) and how high over it a shot still lights it. */
const FLOOR_R = 1.5
const FLOOR_H = 2.6

const Z = new Vector3(0, 0, 1)
const _dir = new Vector3()
const _q = new Quaternion()

type Paint = Pick<PlasmaLook, 'hot' | 'glow' | 'deep' | 'accent'>
const paint = (u: Uniforms, L: Paint): void => {
  u.uHot!.value.set(L.hot)
  u.uGlow!.value.set(L.glow)
  u.uDeep!.value.set(L.deep)
  u.uAccent!.value.set(L.accent)
}
const _to = new Color()
/** The colours a share `k` of the way from one look to the next. */
const blend = (u: Uniforms, a: Paint, b: Paint, k: number): void => {
  paint(u, a)
  if (k <= 0) return
  u.uHot!.value.lerp(_to.set(b.hot), k)
  u.uGlow!.value.lerp(_to.set(b.glow), k)
  u.uDeep!.value.lerp(_to.set(b.deep), k)
  u.uAccent!.value.lerp(_to.set(b.accent), k)
}

/** One shot's plasma. Add `root` to what the shot flies in. */
export class Plasma {
  readonly root = new Group()
  readonly ball: Mesh<BufferGeometry, ShaderMaterial>
  readonly flare: Mesh<BufferGeometry, ShaderMaterial>
  readonly wake: Mesh<BufferGeometry, ShaderMaterial>
  readonly floor: Mesh<BufferGeometry, ShaderMaterial>
  look: PlasmaLook = LOOKS.charge2
  private r = 0.2
  private told = false

  constructor() {
    const u = paints()
    this.ball = new Mesh(ballGeo, new ShaderMaterial({ uniforms: { ...u, uWild: { value: 0 } }, vertexShader: BALL_VERT, fragmentShader: BALL_FRAG, toneMapped: false }))
    this.flare = new Mesh(quadGeo, light(FACING_VERT, FLARE_FRAG, { ...u, uSize: { value: 1 }, uPull: { value: 0 }, uStar: { value: 0 }, uSwirl: { value: 0 }, uBolt: { value: 0 }, uCover: { value: 0.4 } }, rich()))
    this.wake = new Mesh(wakeGeo, light(WAKE_VERT, WAKE_FRAG, { ...u, uLen: { value: 6 }, uRibbons: { value: 0 }, uRings: { value: 0 }, uCover: { value: 0.3 } }))
    this.wake.material.side = DoubleSide
    this.wake.material.forceSinglePass = true
    this.floor = new Mesh(quadGeo, light(FLOOR_VERT, FLOOR_FRAG, { uGlow: u.uGlow!, uPower: { value: 0 } }))
    this.floor.material.side = DoubleSide
    this.floor.material.forceSinglePass = true
    this.floor.material.polygonOffset = true
    this.floor.material.polygonOffsetFactor = this.floor.material.polygonOffsetUnits = -4
    // (The shaders move them: their boxes say nothing.)
    for (const m of [this.flare, this.wake, this.floor]) m.frustumCulled = false
    this.floor.renderOrder = 4
    this.flare.renderOrder = 6
    this.wake.renderOrder = 7
    this.floor.visible = false
    this.root.add(this.ball, this.flare, this.wake, this.floor)
  }

  /** `r`: the kind's ball radius (m). */
  dress(look: PlasmaLook, r: number): void {
    this.look = look
    this.r = r * look.ball
    this.told = false
    this.ball.geometry = look.ribbons > 0 ? ballGeo : smallGeo
    paint(this.ball.material.uniforms, look)
    this.ball.material.uniforms.uWild!.value = look.wild
    const f = this.flare.material.uniforms
    f.uStar!.value = look.star
    f.uSwirl!.value = look.swirl
    f.uBolt!.value = look.bolt
    const w = this.wake.material.uniforms
    w.uLen!.value = look.tail
    w.uRibbons!.value = look.ribbons
    w.uRings!.value = look.rings
    // (A quick shot's streak is small: a weak device goes without its draw.)
    this.wake.visible = look.ribbons > 0 || (look.tail > 0 && rich())
    this.floor.visible = false
  }

  /** At (x, y, z), flying along (vx, vy, vz). `grow` 0..1: a shot starts small,
   *  or it would white out the screen as it leaves the buster. `clock`: any
   *  steady time (s). `size`: the whole shot larger. */
  pose(x: number, y: number, z: number, vx: number, vy: number, vz: number, grow: number, clock: number): void {
    const { ball, flare, wake } = this
    const r = this.r * Math.max(0.35, grow)
    ball.material.uniforms.uTime!.value = clock
    ball.position.set(x, y, z)
    ball.scale.setScalar(r * (1 + 0.07 * Math.sin(clock * 42)))
    flare.position.set(x, y, z)
    flare.material.uniforms.uSize!.value = this.look.flare * grow * (1 + 0.05 * Math.sin(clock * 31))
    wake.position.set(x, y, z)
    wake.quaternion.copy(_q.setFromUnitVectors(Z, _dir.set(vx, vy, vz).normalize()))
    wake.scale.setScalar(r)
  }

  /** Block now: it flashes white, a star, until it is dressed again. */
  tell(): void {
    if (this.told) return
    this.told = true
    paint(this.ball.material.uniforms, TELL)
    this.flare.material.uniforms.uStar!.value = 1
    this.flare.material.uniforms.uSwirl!.value = 0
  }

  dispose(): void {
    for (const m of [this.ball, this.flare, this.wake, this.floor]) m.material.dispose()
    this.root.removeFromParent()
  }

  /** The light it throws on the floor at height `floor` (none: −Infinity). */
  lightFloor(x: number, y: number, z: number, floor: number, grow = 1): void {
    const k = 1 - (y - floor) / FLOOR_H
    this.floor.visible = this.look.ribbons > 0 && rich() && floor > -60 && k > 0 && k <= 1.05
    if (!this.floor.visible) return
    this.floor.position.set(x, floor + 0.02, z)
    this.floor.scale.setScalar(Math.min(FLOOR_R, this.look.flare * 1.1) * (1.25 - 0.25 * k))
    this.floor.material.uniforms.uPower!.value = 0.75 * k * grow
  }
}

interface Burst { mesh: Mesh<BufferGeometry, ShaderMaterial>; t: number; dur: number; on: boolean }
/** Bursts at once: the oldest gives way. */
const BURSTS = 8

/** What a plasma shot leaves the buster with and what it ends in. */
export class PlasmaBursts {
  readonly root = new Group()
  private pool: Burst[] = []

  constructor() {
    for (let k = 0; k < BURSTS; k++) {
      const mesh = new Mesh(quadGeo, light(FACING_VERT, BURST_FRAG, {
        ...paints(), uSize: { value: 1 }, uPull: { value: 0.5 }, uStar: { value: 0 }, uSwirl: { value: 0 }, uBolt: { value: 0 }, uT: { value: 0 }, uSeed: { value: 0 }, uCover: { value: 0.35 }
      }, rich()))
      mesh.frustumCulled = false
      mesh.visible = false
      // Light, over at once: the floor it bursts on must not cut it in half
      mesh.material.depthTest = false
      mesh.renderOrder = 8
      this.root.add(mesh)
      this.pool.push({ mesh, t: 0, dur: 1, on: false })
    }
  }

  /** `size` 1: a hit. `pull`: how far toward the eye it is drawn (m), before what it struck.
   *  `spare`: only if one is free (a volley on a wall must not end Flux's). */
  spawn(look: PlasmaLook, x: number, y: number, z: number, size = 1, pull = 0.5, spare = false): void {
    if (spare && !this.pool.some(q => !q.on)) return
    const b = this.pool.find(q => !q.on) ?? this.pool.reduce((a, q) => (q.t / q.dur > a.t / a.dur ? q : a))
    const u = b.mesh.material.uniforms
    paint(u, look)
    u.uSize!.value = look.burst * size
    u.uPull!.value = pull
    u.uStar!.value = look.star
    u.uSwirl!.value = look.swirl
    u.uBolt!.value = look.bolt
    u.uSeed!.value = Math.random() * 50
    b.mesh.position.set(x, y, z)
    b.mesh.visible = true
    b.on = true
    // Straight to its strongest picture: the hit's freeze (`hitStop`) holds that one
    b.dur = look.burstT * (0.6 + 0.4 * Math.min(1, size))
    b.t = b.dur * 0.16
    u.uT!.value = 0.16
  }

  update(dt: number): void {
    for (const b of this.pool) {
      if (!b.on) continue
      b.t += dt
      b.on = b.mesh.visible = b.t < b.dur
      b.mesh.material.uniforms.uT!.value = Math.min(1, b.t / b.dur)
    }
  }

  /** How many are up (tests). */
  get live(): number { return this.pool.filter(b => b.on).length }
}

/** A charge in the making, as its sound tells it: how far (0..1) and how fast
 *  it all runs. The hum climbs to the full charge and warbles there; the
 *  Overload drops an octave, slower and heavier. */
export const chargePace = (info: ChargeInfo): { k: number; pace: number } => {
  if (info.level === 3) return { k: 1, pace: 21 }
  const k = info.toL1 * 0.5 + info.toL2 * 0.5
  return { k, pace: 5 + 21 * k * k + 5 * info.toL3 }
}
/** How long the pulse of a level reached runs (s). */
const PULSE_S = 0.4

/**
 * The charge at the muzzle while the button is held, in the colours of the
 * shot it will be: a ball of plasma that grows in the bore, streaks and rings
 * that fall into it, rings that run up the barrel. All of it speeds up with
 * the hum; every level's chirp sends a shock ring out, and the perfect moment
 * is a golden star. Put `root` a hand's width before the muzzle, the barrel
 * along +z (seen from behind the arm, it would hide what sits in the bore).
 */
export class ChargePlasma {
  readonly root = new Group()
  readonly ball: Mesh<BufferGeometry, ShaderMaterial>
  readonly gather: Mesh<BufferGeometry, ShaderMaterial>
  readonly coils: Mesh<BufferGeometry, ShaderMaterial>
  private u = paints()
  private phase = 0
  private pulse = 1
  private level = 0
  private gold = false
  private star = 0

  /** `barrel`: its radius at the muzzle (none: no rings round it). */
  constructor(barrel = 0) {
    const { u } = this
    this.ball = new Mesh(ballGeo, new ShaderMaterial({ uniforms: { ...u, uTime: { value: 0 }, uWild: { value: 0.08 } }, vertexShader: BALL_VERT, fragmentShader: BALL_FRAG, toneMapped: false }))
    this.gather = new Mesh(quadGeo, light(FACING_VERT, GATHER_FRAG, { ...u, uSize: { value: 0.2 }, uPull: { value: 0 }, uK: { value: 0 }, uPulse: { value: 1 }, uStar: { value: 0 }, uSwirl: { value: 0 }, uBolt: { value: 0 }, uCover: { value: 0.35 } }, rich()))
    this.coils = new Mesh(coilGeo, light(COIL_VERT, COIL_FRAG, { ...u, uRad: { value: barrel }, uK: { value: 0 }, uCover: { value: 0.3 } }))
    this.coils.material.side = DoubleSide
    this.coils.material.forceSinglePass = true
    for (const m of [this.gather, this.coils]) m.frustumCulled = false
    this.coils.visible = barrel > 0
    this.gather.renderOrder = 6
    this.coils.renderOrder = 5
    this.root.add(this.ball, this.gather, this.coils)
    this.root.visible = false
  }

  /** `size`: against the first-person arm's. `calm`: thinner and smaller (a
   *  finger looking round has it in a corner of the view all the time). */
  pose(info: ChargeInfo, dt: number, size = 1, calm = false): void {
    const { k, pace } = chargePace(info)
    const over = info.level === 3
    this.phase = (this.phase + dt * pace) % 3600
    if (!this.root.visible) this.level = info.level
    this.root.visible = true
    if (info.level > this.level || (info.perfect && !this.gold)) this.pulse = 0
    else this.pulse = Math.min(1, this.pulse + dt / PULSE_S)
    this.level = info.level
    this.gold = info.perfect
    this.star += ((info.perfect ? 1 : 0) - this.star) * Math.min(1, dt * (info.perfect ? 90 : 9))
    if (over) blend(this.u, LOOKS.charge3, PERFECT.charge3, this.star)
    else if (this.star > 0.02) blend(this.u, LOOKS.charge2, PERFECT.charge2, this.star)
    else if (info.level === 2) blend(this.u, LOOKS.charge2, LOOKS.charge3, info.toL3 * 0.75)
    else blend(this.u, LOOKS.charge1, LOOKS.charge2, info.toL2 * info.toL2)
    this.u.uTime!.value = this.phase
    const warble = info.level >= 2 ? 1 + 0.07 * Math.sin(this.phase * 1.7) : 1
    const swell = 1 + 0.25 * this.star + 0.35 * (1 - this.pulse) * (1 - this.pulse)
    this.ball.scale.setScalar(size * warble * swell * (over ? 0.135 : 0.025 + 0.04 * info.toL1 + 0.035 * info.toL2 + 0.015 * info.toL3) * (calm ? 0.7 : 1))
    this.ball.material.uniforms.uTime!.value = this.phase * 0.12
    this.ball.material.uniforms.uWild!.value = over ? 0.055 : 0.025 + 0.025 * k
    const g = this.gather.material.uniforms
    g.uSize!.value = size * (over ? 0.52 : 0.14 + 0.11 * info.toL1 + 0.13 * info.toL2 + 0.08 * info.toL3 + 0.1 * this.star) * (calm ? 0.6 : 1)
    g.uK!.value = k * (calm ? 0.4 : 1)
    g.uPulse!.value = this.pulse
    g.uStar!.value = this.star
    g.uSwirl!.value = over ? 1 : info.toL3 * 0.7
    g.uBolt!.value = over ? 1 : info.level === 2 ? 0.3 + 0.4 * info.toL3 : 0
    this.coils.material.uniforms.uK!.value = calm ? k * 0.4 : k
  }

  /** The charge's colour just now, and whether it is an Overload (what is thrown off it takes both). */
  get color(): Color { return this.u.uGlow!.value as Color }
  get over(): boolean { return this.level === 3 }

  hide(): void {
    this.root.visible = false
    this.level = 0
    this.pulse = 1
    this.star = 0
    this.gold = false
  }
}
