import {
  BufferAttribute, Color, CustomBlending, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Matrix4, Mesh, OneFactor,
  OneMinusSrcAlphaFactor, Quaternion, ShaderMaterial, Vector3, type BufferGeometry, type Fog
} from 'three'
import { Shape, grey, type RGB } from './shape'

/**
 * ─── Fire and ice ────────────────────────────────────────────────────────────
 *
 * The mages' shots and what they leave behind. Fire is worked out in the shader:
 * noise that is pushed about by noise, coloured by its heat from white over
 * orange to soot. A fireball is a head that boils, and flames it leaves behind in
 * the air: they stay where they were lit, rise, tear and end as smoke, so the
 * tail follows every bend of the way. It bursts into a rolling cloud and goes on
 * licking at the wall. Ice is solid: cut crystals with a
 * bright rim, veins and glints, that grow out of the stones where they strike.
 * One draw for all the flames, one for all the ice.
 */

/** 0 a fireball's head, 1 a flame that burns on a wall, 2 an explosion, 3 frost: cold mist, 4 a flame left behind on the way, 5 a dragon's breath and 6 a cold one's. */
type FlameKind = 0 | 1 | 2 | 3 | 4 | 5 | 6

const FLAME_VERT = /* glsl */`
attribute vec4 aPos;  // where, size
attribute vec4 aLook; // kind, age 0..1, chance, strength
attribute vec3 aVel;
varying vec2 vP; varying vec4 vL; varying float vD;
void main() {
  vL = aLook;
  vec4 mv = modelViewMatrix * vec4(aPos.xyz, 1.0);
  vec2 p = position.xy;
  if (aLook.x < 0.5 || aLook.x > 3.5) {
    // y along its way on the screen. Coming straight at the eye it is round, across the picture it is long.
    vec3 v = (modelViewMatrix * vec4(aVel, 0.0)).xyz;
    float l = length(v.xy);
    vec2 d = l > 0.01 ? v.xy / l : vec2(0.0, 1.0);
    float side = smoothstep(1.0, 26.0, l);
    if (aLook.x < 0.5) vP = vec2(p.x * 1.5, p.y > 0.0 ? 1.4 : -1.4 - 1.3 * side);
    else vP = p;
    mv.xy += (d * vP.y * (aLook.x < 0.5 ? 1.0 : 1.0 + (aLook.x > 4.5 ? 1.5 : 0.75) * side * (1.0 - aLook.y)) + vec2(d.y, -d.x) * vP.x) * aPos.w;
    vL.w = side;
  } else if (aLook.x < 1.5) {
    // Upright, its foot on the wall
    mv.xy += vec2(p.x * 0.8, p.y + 0.8) * aPos.w;
    vP = p;
  } else {
    mv.xy += p * aPos.w;
    vP = p;
  }
  mv.z += aPos.w * 0.6;
  vD = -mv.z;
  gl_Position = projectionMatrix * mv;
}`
const FLAME_FRAG = /* glsl */`
uniform float uTime; uniform vec3 uFog; uniform vec2 uFar;
varying vec2 vP; varying vec4 vL; varying float vD;
float h(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) {
  float s = 0.0, a = 0.54;
  for (int k = 0; k < OCTAVES; k++) { s += a * n(p); p = p * 2.07 + vec2(17.1, 9.2); a *= 0.5; }
  return s;
}
// Heat 0..1: soot, dark red, orange, yellow, white
vec3 heat(float t) {
  vec3 c = mix(vec3(0.035, 0.02, 0.025), vec3(0.42, 0.018, 0.004), smoothstep(0.08, 0.30, t));
  c = mix(c, vec3(1.0, 0.16, 0.012), smoothstep(0.26, 0.48, t));
  c = mix(c, vec3(1.0, 0.55, 0.07), smoothstep(0.46, 0.68, t));
  return mix(c, vec3(1.0, 0.95, 0.72), smoothstep(0.68, 0.94, t));
}
void main() {
  float seed = vL.z * 37.0, age = vL.y;
  float al, t; vec3 c;
  if (vL.x < 0.5) {
    // The head. Its fire streams off backwards while it boils: two noises that run against each other, and no edge that holds still
    float side = vL.w, back = clamp(-vP.y / 2.7, 0.0, 1.0) * side;
    vec2 q = vec2(vP.x * 1.35, vP.y * 0.95 + uTime * mix(1.6, 5.2, side)) + seed;
    vec2 push = vec2(fbm(q), fbm(q * 1.2 + vec2(9.7 - uTime * 1.9, 3.1))) - 0.5;
    float w = fbm(vP * 1.9 + push * 2.4 + vec2(uTime * 1.3, uTime * mix(1.0, 3.8, side)) - seed);
    vec2 p = vec2(vP.x / mix(1.0, 0.6, back), vP.y < 0.0 ? vP.y / (1.0 + 0.75 * side) : vP.y);
    float r = length(p + push * (0.7 + 1.5 * back));
    float dens = 0.94 - r + (w - 0.48) * (1.0 + back);
    dens -= smoothstep(0.72, 1.0, max(abs(vP.x) / 1.5, max(vP.y / 1.4, -vP.y / (1.4 + 1.3 * side)))) * 1.4;
    t = clamp(1.16 - r * 0.92 + (w - 0.5) * 1.15, 0.0, 1.0);
    al = smoothstep(0.0, 0.26, dens);
    c = heat(t);
  } else if (vL.x < 1.5) {
    float y = vP.y * 0.5 + 0.5;
    vec2 q = vec2(vP.x * 1.6, vP.y * 1.3 - uTime * 2.7) + seed;
    float w = fbm(q), w2 = fbm(q * 2.1 + w);
    float x = vP.x + (w - 0.5) * 1.1 * y;
    float dens = 1.0 - abs(x) / mix(0.74, 0.1, pow(y, 0.8)) - y * 0.55 + (w2 - 0.46) * (0.8 + y);
    dens *= smoothstep(0.0, 0.12, y);
    float live = smoothstep(0.0, 0.12, age) * smoothstep(1.0, 0.62, age);
    dens -= (1.0 - live) * 1.1;
    t = clamp(dens * 0.92 + 0.12, 0.0, 1.0);
    al = smoothstep(0.03, 0.26, dens);
    c = heat(t);
  } else if (vL.x < 2.5) {
    // A ball of fire that rolls outwards, cools from its rim and ends as smoke.
    // Billows: folded noise, pushed about by a second one, so no edge is round
    float a = 1.0 - (1.0 - age) * (1.0 - age);
    vec2 p = vP * mix(1.5, 1.0, a);
    vec2 push = vec2(fbm(p * 1.7 + seed), fbm(p * 1.7 - seed + 5.2)) - 0.5;
    vec2 q = p * 2.1 + push * 2.6 + seed * 1.3 - vec2(0.0, a * 1.5 + uTime * 0.25);
    float w = fbm(q), b1 = 1.0 - abs(2.0 * n(q * 1.6 + push) - 1.0), b2 = 1.0 - abs(2.0 * n(q * 3.3) - 1.0);
    float puff = w * 0.5 + b1 * 0.32 + b2 * 0.18;
    float r = length(vP + push * 0.75);
    float dens = (mix(0.62, 0.9, a) - r) * 2.1 + (puff - 0.46) * 1.5;
    dens -= smoothstep(0.62, 1.0, length(vP)) * 1.3;
    t = clamp(1.08 - age * 1.75 - r * 0.72 + (puff - 0.5) * 1.9, 0.0, 1.0);
    al = smoothstep(0.0, 0.30, dens) * smoothstep(1.0, 0.45, age + (0.5 - puff) * 0.5);
    c = heat(t);
    // What is cold is smoke: every billow lit from above, dark in its folds
    vec3 smoke = vec3(0.34, 0.30, 0.31) * (0.35 + 0.85 * smoothstep(0.3, 0.72, puff) * (0.7 + 0.3 * vP.y));
    c = mix(c, smoke, smoothstep(0.30, 0.08, t));
  } else if (vL.x > 4.5) {
    // Breath: burning fuel under pressure. White hot and torn into strands where it leaves, then it
    // billows, folds over itself, and what has burnt out trails off as soot
    vec2 q = vec2(vP.x * 1.9, vP.y * (0.8 + age) + uTime * (3.4 - 2.2 * age)) + seed;
    vec2 push = vec2(fbm(q), fbm(q * 1.2 + 5.2)) - 0.5;
    float w = fbm(vP * (1.7 + age) + push * 3.0 - seed + vec2(0.0, uTime * 1.8)), r = length(vP * vec2(1.0, 0.94) + push * (0.55 + 0.9 * age));
    float puff = 1.0 - abs(2.0 * w - 1.0);
    float dens = 0.96 - r + (w - 0.46) * 1.7 - age * 0.42;
    dens -= smoothstep(0.62, 1.0, length(vP)) * 1.5;
    al = smoothstep(0.0, 0.24, dens) * smoothstep(1.0, 0.62, age);
    if (vL.x > 5.5) {
      t = 0.0;
      c = mix(vec3(0.16, 0.44, 0.86), vec3(0.93, 0.99, 1.0), smoothstep(0.25, 0.85, w + (1.0 - r) * 0.45 - age * 0.35));
      al *= 0.9 - 0.45 * age;
    } else {
      t = clamp(1.24 - age * 1.12 - r * 0.58 + (w - 0.5) * 1.5, 0.0, 1.0);
      float cold = smoothstep(0.30, 0.10, t);
      c = mix(heat(t), vec3(0.15, 0.12, 0.13) * (0.5 + 1.1 * puff * (0.7 + 0.3 * vP.y)), cold);
      al *= 1.0 - 0.5 * cold;
    }
  } else if (vL.x > 3.5) {
    // Left behind: eaten from its rim as it cools, the last of it is thin smoke
    vec2 q = vec2(vP.x * 1.5, vP.y * 1.1 + uTime * 1.7) + seed;
    vec2 push = vec2(fbm(q), fbm(q + 5.2)) - 0.5;
    float w = fbm(vP * 2.2 + push * 2.6 - seed + vec2(0.0, uTime * 0.9)), r = length(vP + push * 1.1);
    float dens = 0.86 - r - age * 0.55 + (w - 0.48) * 1.7;
    dens -= smoothstep(0.62, 1.0, length(vP)) * 1.5;
    t = clamp(1.02 - age * 1.05 - r * 0.5 + (w - 0.5) * 1.3, 0.0, 1.0);
    float cold = smoothstep(0.32, 0.12, t);
    al = smoothstep(0.0, 0.26, dens) * smoothstep(1.0, 0.6, age) * (1.0 - 0.62 * cold);
    c = mix(heat(t), vec3(0.20, 0.17, 0.18) * (0.6 + w), cold);
  } else {
    float r = length(vP);
    vec2 q = vP * 1.7 + seed + vec2(uTime * 0.16, -age * 0.8);
    float w = fbm(q), w2 = fbm(q * 2.0 + w * 1.4);
    float dens = (1.0 - r) * 1.25 + (w2 - 0.62) * 1.1;
    al = smoothstep(0.0, 0.75, dens) * smoothstep(0.0, 0.12, age) * smoothstep(1.0, 0.35, age) * 0.72;
    c = mix(vec3(0.34, 0.62, 0.92), vec3(0.88, 0.97, 1.0), smoothstep(0.3, 0.75, w2 + (vP.y * 0.25)));
    t = 0.0;
  }
  if (al < 0.01) discard;
  c = mix(c, uFog, smoothstep(uFar.x, uFar.y, vD));
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  // The hottest parts shine on what is behind them; soot and mist only cover it
  gl_FragColor = vec4(gl_FragColor.rgb * al, al * (1.0 - 0.45 * smoothstep(0.5, 0.9, t)));
}`

const ICE_VERT = /* glsl */`
varying vec3 vN; varying vec3 vO; varying vec3 vV; varying float vD; varying float vShade;
void main() {
  vO = position; vShade = color.r;
  mat4 m = modelViewMatrix * instanceMatrix;
  vec4 mv = m * vec4(position, 1.0);
  vN = normalize(mat3(m) * normal);
  vV = normalize(-mv.xyz);
  vD = -mv.z;
  gl_Position = projectionMatrix * mv;
}`
const ICE_FRAG = /* glsl */`
uniform float uTime; uniform vec3 uFog; uniform vec2 uFar;
varying vec3 vN; varying vec3 vO; varying vec3 vV; varying float vD; varying float vShade;
float h3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
void main() {
  vec3 N = normalize(vN), V = normalize(vV);
  float rim = pow(1.0 - max(0.0, dot(N, V)), 2.6);
  // What shows through the crystal: the light behind it, bent by the face
  vec3 R = refract(-V, N, 0.76);
  float deep = n3(vO * 2.6 + R * 1.5), vein = 1.0 - smoothstep(0.0, 0.055, abs(n3(vO * 3.4 + R * 0.8) - 0.5));
  vec3 c = mix(vec3(0.0, 0.09, 0.34), vec3(0.08, 0.46, 0.88), smoothstep(-0.6, 0.8, R.y + deep * 0.9 - 0.3));
  c = mix(c, vec3(0.78, 0.96, 1.0), vein * 0.5);
  // The sky on its faces, and the sun as a hard glint
  vec3 L = normalize(vec3(-0.45, 0.72, 0.52));
  float spec = pow(max(0.0, dot(reflect(-L, N), V)), 46.0);
  c += vec3(0.45, 0.72, 0.95) * max(0.0, N.y) * 0.34;
  c = mix(c, vec3(0.86, 0.98, 1.0), rim * 0.86);
  float glint = step(0.965, h3(floor(vO * 9.0) + floor(uTime * 5.0))) * 0.8;
  c += spec * 1.6 + glint * rim * 1.4;
  c *= vShade;
  c = mix(c, uFog, smoothstep(uFar.x, uFar.y, vD));
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`

/** A crystal: six-sided, its point along `way`. */
export const crystal = (s: Shape, x: number, y: number, z: number, way: readonly [number, number, number], r: number, long: number, turn = 0): void => {
  const w = new Vector3(...way).normalize()
  const a = new Vector3(Math.abs(w.y) > 0.9 ? 1 : 0, Math.abs(w.y) > 0.9 ? 0 : 1, 0).cross(w).normalize(), b = new Vector3().crossVectors(w, a)
  const p = (k: number, q: number, l: number): RGB => {
    const g = (k / 6) * Math.PI * 2 + turn, u = Math.cos(g) * q, v = Math.sin(g) * q
    return [x + a.x * u + b.x * v + w.x * l, y + a.y * u + b.y * v + w.y * l, z + a.z * u + b.z * v + w.z * l]
  }
  const tip: RGB = [x + w.x * long, y + w.y * long, z + w.z * long], end: RGB = [x - w.x * r * 0.8, y - w.y * r * 0.8, z - w.z * r * 0.8]
  for (let k = 0; k < 6; k++) {
    const q = k % 2 ? r : r * 0.86, e = k % 2 ? r * 0.86 : r
    s.quad(p(k, q * 0.82, 0), p(k + 1, e * 0.82, 0), p(k + 1, e, long * 0.55), p(k, q, long * 0.55), grey(0.86), grey(1))
    s.quad(p(k, q, long * 0.55), p(k + 1, e, long * 0.55), tip, tip, grey(1.04))
    s.quad(p(k + 1, e * 0.82, 0), p(k, q * 0.82, 0), end, end, grey(0.7))
  }
}
/** The flying lance (its point along +z), and what grows where it strikes (up +y). */
const lance = (): BufferGeometry => {
  const s = new Shape()
  crystal(s, 0, 0, -0.5, [0, 0, 1], 0.46, 2.5)
  for (let k = 0; k < 7; k++) {
    const a = k / 7 * Math.PI * 2, r = 0.34 + 0.1 * (k % 2)
    crystal(s, Math.cos(a) * r, Math.sin(a) * r, -0.45 - 0.2 * (k % 3), [Math.cos(a) * 0.55, Math.sin(a) * 0.55, 0.75 - 0.5 * (k % 2)], 0.19 + 0.05 * (k % 3), 0.95 + 0.3 * (k % 3), k)
  }
  return s.build()
}
const cluster = (): BufferGeometry => {
  const s = new Shape()
  crystal(s, 0, -0.1, 0, [0.08, 1, 0.05], 0.3, 2.1)
  for (let k = 0; k < 6; k++) {
    const a = k / 6 * Math.PI * 2 + 0.4, l = 0.9 + 0.35 * ((k * 5) % 3)
    crystal(s, Math.cos(a) * 0.36, -0.12, Math.sin(a) * 0.36, [Math.cos(a) * 0.75, 1, Math.sin(a) * 0.75], 0.16 + 0.04 * (k % 3), l, k)
  }
  return s.build()
}

const premultiplied = { transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor } as const

interface Flame { kind: FlameKind; x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; grow: number; age: number; life: number; seed: number; dx?: number; dy?: number; dz?: number }
/** `wall`: how far towards the castle (z) it can go before it splashes. */
interface Puff { x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; age: number; life: number; seed: number; wall: number; hit: boolean; cold: boolean }
interface Grown { x: number; y: number; z: number; size: number; age: number; life: number; q: Quaternion }

const m4 = new Matrix4(), sc = new Vector3(), ps = new Vector3(), fwd = new Vector3(), q1 = new Quaternion(), q2 = new Quaternion()
const AHEAD = new Vector3(0, 0, 1), UP = new Vector3(0, 1, 0)
const LANCES = 12
/** Whole number -> 0..1, always the same: a tail must not touch the dice the battle throws. */
const dice = (n: number): number => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s) }

export class Magic {
  readonly root = new Group()
  private readonly flames: Flame[] = []
  /** What the fireballs left behind, the oldest first. */
  private readonly tail: Flame[] = []
  private readonly tailMax: number
  /** A dragon's breath: every puff of it on its own way (`breathe`). */
  private readonly jet: Puff[] = []
  /** One flame every so many metres. */
  private readonly gap: number
  private readonly pos: InstancedBufferAttribute
  private readonly look: InstancedBufferAttribute
  private readonly vel: InstancedBufferAttribute
  private readonly geo = new InstancedBufferGeometry()
  private readonly flameMat: ShaderMaterial
  private readonly iceMat: ShaderMaterial
  private readonly lances: InstancedMesh
  private readonly spikes: InstancedMesh
  private readonly grown: Grown[] = []
  private readonly time = { value: 0 }
  private nL = 0

  constructor(readonly max: number, fog: Fog, weak: boolean, rich = false, private readonly jetMax = 0) {
    this.tailMax = weak ? 36 : rich ? 120 : 72
    this.gap = weak ? 2.5 : rich ? 1.15 : 1.6
    this.geo.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3))
    this.geo.setIndex([0, 1, 2, 0, 2, 3])
    const make = (n: number, name: string): InstancedBufferAttribute => {
      const a = new InstancedBufferAttribute(new Float32Array((max + this.tailMax + jetMax) * n), n)
      a.setUsage(DynamicDrawUsage)
      this.geo.setAttribute(name, a)
      return a
    }
    this.pos = make(4, 'aPos'); this.look = make(4, 'aLook'); this.vel = make(3, 'aVel')
    this.geo.instanceCount = 0
    const uniforms = { uTime: this.time, uFog: { value: fog.color }, uFar: { value: [fog.near, fog.far] } }
    this.flameMat = new ShaderMaterial({ vertexShader: FLAME_VERT, fragmentShader: FLAME_FRAG, uniforms, defines: { OCTAVES: weak ? 2 : 4 }, ...premultiplied })
    const m = new Mesh(this.geo, this.flameMat)
    m.frustumCulled = false
    m.renderOrder = 7
    m.name = 'flames'
    this.iceMat = new ShaderMaterial({ vertexShader: ICE_VERT, fragmentShader: ICE_FRAG, uniforms, vertexColors: true })
    this.lances = new InstancedMesh(lance(), this.iceMat, LANCES)
    this.spikes = new InstancedMesh(cluster(), this.iceMat, weak ? 24 : 60)
    for (const [i, name] of [[this.lances, 'lances'], [this.spikes, 'spikes']] as const) { i.count = 0; i.frustumCulled = false; i.name = name; i.instanceMatrix.setUsage(DynamicDrawUsage); this.root.add(i) }
    this.root.add(m)
  }

  private flame(kind: FlameKind, x: number, y: number, z: number, size: number, life: number, grow = 1, vy = 0): void {
    if (this.flames.length >= this.max - LANCES) return
    this.flames.push({ kind, x, y, z, vx: 0, vy, vz: 0, size, grow, age: 0, life, seed: Math.random() })
  }

  /** A fireball goes off: a rolling cloud of it that ends as smoke. */
  explode(x: number, y: number, z: number, big = 1): void {
    this.flame(2, x, y + 0.4, z, 3.1 * big, 1.15, 1.55, 1.8)
    this.flame(2, x - 1.1 * big, y + 0.9, z + 0.4, 2.2 * big, 0.95, 1.6, 2.8)
    this.flame(2, x + 1.2 * big, y + 0.7, z - 0.3, 2.4 * big, 1.35, 1.6, 2.3)
  }
  /** A flame that holds on to a wall. */
  burn(x: number, y: number, z: number, size: number, life: number): void { this.flame(1, x, y, z, size, life) }
  mist(x: number, y: number, z: number, size: number, life = 1.4): void { this.flame(3, x, y, z, size, life, 1.7, 0.4) }

  /** One puff of a dragon's breath, blown from his mouth; `size` when it is full grown (m). It spreads along the wall it meets. */
  breathe(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, wall: number, cold: boolean): void {
    if (!this.jetMax) return
    if (this.jet.length >= this.jetMax) this.jet.shift()
    this.jet.push({ x, y, z, vx, vy, vz, size, age: 0, life, seed: Math.random(), wall, hit: false, cold })
  }
  /** Puffs it can hold. */
  get breathMax(): number { return this.jetMax }

  /** Crystals shoot up round a point and stand there for a while. */
  freeze(x: number, y: number, z: number, wide: number, n: number, life: number): void {
    for (let k = 0; k < n; k++) {
      if (this.grown.length >= this.spikes.instanceMatrix.count) this.grown.shift()
      const a = k / n * Math.PI * 2 + Math.random(), r = k ? wide * (0.45 + 0.55 * Math.random()) : 0
      q1.setFromAxisAngle(ps.set(Math.sin(a), 0, -Math.cos(a)), -(k ? 0.35 : 0.06) - Math.random() * 0.2)
      this.grown.push({
        x: x + Math.cos(a) * r, y, z: z + Math.sin(a) * r, size: (k ? 0.5 : 0.95) + Math.random() * 0.4, age: -k * 0.018, life: life * (0.85 + Math.random() * 0.3),
        q: new Quaternion().setFromAxisAngle(UP, Math.random() * 6.28).premultiply(q1)
      })
    }
    this.mist(x, y + 0.8, z, wide * 1.7)
    this.mist(x, y + 0.3, z + 0.5, wide * 2.1, 2)
  }

  /**
   * A fireball went from a to b: it leaves flames behind on that way, evenly by
   * the metre (not by the frame). `ran`: how far it had come; returns how far now.
   */
  stream(ax: number, ay: number, az: number, bx: number, by: number, bz: number, vx: number, vy: number, vz: number, size: number, seed: number, ran: number): number {
    const d = Math.hypot(bx - ax, by - ay, bz - az), to = ran + d, { gap } = this
    for (let n = Math.floor(ran / gap) + 1; n * gap <= to; n++) {
      const k = (n * gap - ran) / d, r = dice(n + seed * 91), a = n * 1.9 * gap + seed * 6.28
      if (this.tail.length >= this.tailMax) this.tail.shift()
      // Thrown off to all sides in turn, dragged along a little, and up: hot air
      this.tail.push({
        kind: 4, x: ax + (bx - ax) * k, y: ay + (by - ay) * k, z: az + (bz - az) * k,
        vx: vx * 0.1 + Math.cos(a) * 2.6, vy: vy * 0.1 + Math.sin(a) * 2 + 1.6, vz: vz * 0.1,
        size: size * (0.86 + 0.42 * r), grow: 0.72, age: 0, life: 0.42 + 0.34 * dice(n * 3 + seed * 57), seed: dice(n * 7 + seed * 13), dx: vx, dy: vy, dz: vz
      })
    }
    return to
  }

  update(dt: number): void {
    this.time.value += dt
    const f = this.flames, s = this.tail, slow = Math.exp(-3.2 * dt)
    let keep = 0
    for (const b of s) {
      if ((b.age += dt) >= b.life) continue
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt
      b.vx *= slow; b.vy = b.vy * slow + 5.5 * dt; b.vz *= slow
      s[keep++] = b
    }
    s.length = keep
    keep = 0
    for (const b of this.jet) {
      if ((b.age += dt) >= b.life) continue
      const drag = Math.exp(-(b.hit ? 4.5 : 1.1) * dt), k = b.age / b.life
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt
      b.vx *= drag; b.vy = b.vy * drag + (b.cold ? -4 : 15 * k) * dt; b.vz *= drag
      if (!b.hit && b.z < b.wall) {
        // Against the wall: out to all sides over it, and up
        const a = b.seed * 40, f = Math.hypot(b.vx, b.vy, b.vz) * 0.34
        b.hit = true
        b.z = b.wall
        b.vx = b.vx * 0.25 + Math.cos(a) * f; b.vy = b.vy * 0.2 + Math.sin(a) * f * 0.8 + 2; b.vz = 1.5 + 2.5 * b.seed
        b.life = Math.max(b.life, b.age + 0.35)
      }
      this.jet[keep++] = b
    }
    this.jet.length = keep
    for (let n = f.length - 1; n >= 0; n--) {
      const b = f[n]!
      b.age += dt
      if (b.age >= b.life) { f[n] = f[f.length - 1]!; f.pop(); continue }
      b.y += b.vy * dt
      b.vy *= Math.exp(-1.6 * dt)
    }
    for (let n = this.grown.length - 1; n >= 0; n--) if ((this.grown[n]!.age += dt) > this.grown[n]!.life) this.grown.splice(n, 1)
  }

  /** The shots in the air: called anew for each picture, `begin` first. */
  begin(): void {
    this.nL = 0; this.nB = 0
    // The tails first: the heads lie over them
    for (const b of this.tail) {
      const k = b.age / b.life
      this.write(this.nB++, 4, b.x, b.y, b.z, b.size * (0.8 + 0.5 * Math.min(1, k * 4)) * (1 + (b.grow - 1) * k), k, b.seed, b.dx!, b.dy!, b.dz!)
    }
    this.writeJet()
  }
  /** The breath over them, from its end to the mouth. */
  private writeJet(): void {
    for (const b of this.jet) {
      const k = b.age / b.life
      this.write(this.nB++, b.cold ? 6 : 5, b.x, b.y, b.z, b.size * (0.16 + 0.84 * Math.pow(k, 0.62)), k, b.seed, b.vx, b.vy, b.vz)
    }
  }
  private nB = 0
  /** A fireball's head there, on its way (its tail: `stream`). */
  ball(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, seed: number): void {
    this.write(this.nB++, 0, x, y, z, size, 0, seed, vx, vy, vz)
  }
  /** A lance of ice, turning about its way. `whole`: false once its shell is broken. */
  lance(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, turn: number): void {
    if (this.nL >= LANCES) return
    q1.setFromUnitVectors(AHEAD, fwd.set(vx, vy, vz).normalize()).multiply(q2.setFromAxisAngle(AHEAD, turn))
    this.lances.setMatrixAt(this.nL++, m4.compose(ps.set(x, y, z), q1, sc.setScalar(size)))
  }

  private write(n: number, kind: number, x: number, y: number, z: number, size: number, age: number, seed: number, vx: number, vy: number, vz: number): void {
    const p = this.pos.array as Float32Array, l = this.look.array as Float32Array, v = this.vel.array as Float32Array
    p[n * 4] = x; p[n * 4 + 1] = y; p[n * 4 + 2] = z; p[n * 4 + 3] = size
    l[n * 4] = kind; l[n * 4 + 1] = age; l[n * 4 + 2] = seed; l[n * 4 + 3] = 1
    v[n * 3] = vx; v[n * 3 + 1] = vy; v[n * 3 + 2] = vz
  }

  end(): void {
    let n = this.nB
    for (const b of this.flames) {
      const k = b.age / b.life
      this.write(n++, b.kind, b.x, b.y, b.z, b.size * (1 + (b.grow - 1) * (1 - (1 - k) * (1 - k))), k, b.seed, 0, 0, 0)
    }
    this.geo.instanceCount = n
    if (n) for (const a of [this.pos, this.look, this.vel]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true }
    this.lances.count = this.nL
    if (this.nL) this.lances.instanceMatrix.needsUpdate = true
    let g = 0
    for (const s of this.grown) {
      if (s.age <= 0) continue
      // Up with a jolt, a little too far, and at the end it sinks away
      const up = Math.min(1, s.age / 0.16), out = Math.min(1, (s.life - s.age) / 0.7)
      const size = s.size * (up < 1 ? up * 1.12 : 1 + 0.12 * Math.exp(-(s.age - 0.16) * 14)) * Math.sqrt(Math.max(0, out))
      this.spikes.setMatrixAt(g++, m4.compose(ps.set(s.x, s.y, s.z), s.q, sc.set(size, size * (0.6 + 0.4 * out), size)))
    }
    this.spikes.count = g
    if (g) this.spikes.instanceMatrix.needsUpdate = true
  }

  dispose(): void {
    this.geo.dispose(); this.flameMat.dispose(); this.iceMat.dispose()
    for (const m of [this.lances, this.spikes]) { m.geometry.dispose(); m.dispose() }
  }
}
/** What sparks and shards are painted with. */
export const EMBER = '#ff8a2c'
export const FROST = '#9fe2ff'
export const FROST_DEEP = new Color('#1f7fd8')
