import { BufferAttribute, BufferGeometry, Color, CustomBlending, DoubleSide, Group, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, SphereGeometry, type IUniform } from 'three'

/**
 * ─── The Volt Master's lightning ─────────────────────────────────────────────
 *
 * One look for all of it (owner, 2026-12-23): a jagged ribbon with a white
 * heart, cyan round it and violet at the rim, that strikes anew many times a
 * second. It crackles on his hands and coils and round his orbs (`buildArcs`),
 * and runs out in his rings (`voltWave.ts`). The jag is worked out in the
 * vertex shader from the strike's number: nothing is uploaded per frame.
 */

/** Strikes a second, and a ribbon's pieces from end to end. */
export const ARC_RATE = 13
export const ARC_SEGS = 5

const FRAG = /* glsl */`
uniform vec3 uCore;
uniform vec3 uGlow;
uniform vec3 uRim;
uniform float uFade;
varying float vSide;
varying float vPow;
void main() {
  if (vPow <= 0.0) discard;
  float s = abs(vSide);
  vec3 c = mix(uGlow, uRim, smoothstep(0.35, 0.8, s));
  c = mix(uCore, c, smoothstep(0.12, 0.42, s));
  float a = (1.0 - smoothstep(0.45, 1.0, s)) * vPow * uFade;
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  // Light, but it covers most of what is behind it: on a pale floor light
  // alone would not show.
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * 0.7);
}
`

/** For the vertex shaders: a random 0..1, a random way, and the ribbon
 *  through `a` (towards `b`, both in view space), `w` wide. */
export const RIBBON = /* glsl */`
uniform float uTime;
varying float vSide;
varying float vPow;
float rnd(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
vec3 way(float n) { return vec3(rnd(n), rnd(n + 1.7), rnd(n + 3.1)) * 2.0 - 1.0; }
void ribbon(vec3 a, vec3 b, float side, float w, float power) {
  vSide = side;
  vPow = power;
  // (Never a broad band right before the eyes)
  w = min(w, max(0.0, -a.z) * 0.022);
  vec3 across = cross(b - a, a);
  a += across / max(1e-5, length(across)) * side * w;
  gl_Position = power > 0.0 ? projectionMatrix * vec4(a, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}
`

export const arcMaterial = (vertex: string, uniforms: Record<string, IUniform> = {}): ShaderMaterial => new ShaderMaterial({
  uniforms: {
    uTime: { value: 0 }, uFade: { value: 1 },
    uCore: { value: new Color('#ffffff') }, uGlow: { value: new Color('#6fe3ff') }, uRim: { value: new Color('#7a4dff') }, ...uniforms
  },
  vertexShader: RIBBON + vertex,
  fragmentShader: FRAG,
  transparent: true,
  depthWrite: false,
  side: DoubleSide,
  blending: CustomBlending,
  blendSrc: OneFactor,
  blendDst: OneMinusSrcAlphaFactor
})

/** The clock every arc strikes by (s; short enough to stay exact on a phone). */
export const arcTime = (): number => (performance.now() / 1000) % 60

/**
 * Ribbons as one geometry: `list[k]` is what every point of ribbon k carries
 * in `aA` and `aB`; `aArc` is (ribbon, 0..1 along it, side −1/+1, one piece).
 * `position` stays zero: drawn with any other material (a hologram's) an arc
 * is nothing at all.
 */
export const arcGeometry = (list: ReadonlyArray<readonly [readonly number[], readonly number[]]>, segs: number | ((k: number) => number) = ARC_SEGS): BufferGeometry => {
  const arc: number[] = []
  const a: number[] = []
  const b: number[] = []
  const idx: number[] = []
  list.forEach(([pa, pb], k) => {
    const n = typeof segs === 'number' ? segs : segs(k)
    const o = arc.length / 4
    for (let i = 0; i <= n; i++) {
      for (const side of [-1, 1]) {
        arc.push(k, i / n, side, 1 / n)
        a.push(...pa)
        b.push(...pb)
      }
      if (i < n) idx.push(o + i * 2, o + i * 2 + 1, o + i * 2 + 2, o + i * 2 + 1, o + i * 2 + 3, o + i * 2 + 2)
    }
  })
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array((arc.length / 4) * 3), 3))
  g.setAttribute('aArc', new BufferAttribute(new Float32Array(arc), 4))
  g.setAttribute('aA', new BufferAttribute(new Float32Array(a), 4))
  g.setAttribute('aB', new BufferAttribute(new Float32Array(b), 4))
  g.setIndex(idx)
  return g
}

// ─── Crackling off a ball ────────────────────────────────────────────────────

/** `n` arcs leaping off the ball of radius `r` at (x, y, z), up to `len` out,
 *  most of them the way (dx, dy, dz) points (none: all round). */
export interface Spark { x: number; y: number; z: number; r: number; dx: number; dy: number; dz: number; len: number; n: number }

const CRACKLE = /* glsl */`
attribute vec4 aArc; // which arc, how far along it, side, one piece
attribute vec4 aA;   // the ball: middle, radius
attribute vec4 aB;   // where to, how far
vec3 onto(float t, float seed, vec3 d, vec3 p, vec3 q, float len) {
  float i = floor(t / aArc.w + 0.5);
  float jag = i < 0.5 ? 0.0 : len * 0.2;
  return aA.xyz + d * (aA.w * 0.92 + len * t) + (p * (rnd(seed + i * 5.3) - 0.5) + q * (rnd(seed + i * 9.1) - 0.5)) * 2.0 * jag;
}
void main() {
  float turn = uTime * ${ARC_RATE.toFixed(1)} * (0.8 + 0.4 * rnd(aArc.x)) + aArc.x * 0.37;
  float seed = aArc.x * 3.17 + mod(floor(turn), 97.0) * 1.31;
  float age = fract(turn);
  vec3 d = normalize(way(seed) + aB.xyz * 1.1 + vec3(0.001));
  vec3 p = normalize(cross(d, abs(d.y) < 0.8 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
  vec3 q = cross(d, p);
  float len = aB.w * (0.5 + 0.5 * rnd(seed + 7.7));
  float t = aArc.y;
  bool last = t > 1.0 - aArc.w * 0.5;
  vec3 a = (modelViewMatrix * vec4(onto(t, seed, d, p, q, len), 1.0)).xyz;
  vec3 b = (modelViewMatrix * vec4(onto(last ? t - aArc.w : t + aArc.w, seed, d, p, q, len), 1.0)).xyz;
  if (last) b = a * 2.0 - b;
  float size = length(modelMatrix[0].xyz);
  // One in five rests; a struck one dies away
  float power = rnd(seed + 2.2) < 0.2 ? 0.0 : 1.0 - 0.6 * age;
  ribbon(a, b, aArc.z, size * aB.w * 0.14 * (1.0 - 0.75 * t), power);
}
`

let crackle: ShaderMaterial | null = null

/** The arcs of these balls, in one draw: hang it where the balls are. `fade`:
 *  how much of it is there now (0..1), asked for as it is drawn. */
export const buildArcs = (sparks: readonly Spark[], fade?: () => number): Mesh => drawArcs(sparkGeometry(sparks), fade)

const sparkGeometry = (sparks: readonly Spark[]): BufferGeometry =>
  arcGeometry(sparks.flatMap(s => Array.from({ length: s.n }, () => [[s.x, s.y, s.z, s.r], [s.dx, s.dy, s.dz, s.len]] as const)))

const drawArcs = (geo: BufferGeometry, fade?: () => number): Mesh => {
  crackle ??= arcMaterial(CRACKLE)
  const m = crackle
  const mesh = new Mesh(geo, m)
  // (The shader moves it all: its box says nothing.)
  mesh.frustumCulled = false
  mesh.renderOrder = 7
  mesh.onBeforeRender = () => {
    m.uniforms.uTime!.value = arcTime()
    m.uniforms.uFade!.value = fade?.() ?? 1
    m.uniformsNeedUpdate = true
  }
  return mesh
}

// ─── His orbs ────────────────────────────────────────────────────────────────

const ORB_VERT = /* glsl */`
varying vec3 vN;
varying vec3 vV;
void main() {
  vec4 p = modelViewMatrix * vec4(position, 1.0);
  vN = normalMatrix * normal;
  vV = -p.xyz;
  gl_Position = projectionMatrix * p;
}
`
const ORB_FRAG = /* glsl */`
uniform vec3 uCore;
uniform vec3 uDeep;
uniform vec3 uRim;
varying vec3 vN;
varying vec3 vV;
void main() {
  float f = max(0.0, dot(normalize(vN), normalize(vV)));
  // How far from its middle, as seen (0..1)
  float out_ = sqrt(max(0.0, 1.0 - f * f));
  vec3 c = mix(uDeep, uRim, smoothstep(0.72, 0.97, out_));
  c = mix(uCore, c, smoothstep(0.16, 0.5, out_));
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  gl_FragColor.a = 0.9;
}
`

/** An orb of lightning in flight: a white heart in a deep blue ball with a
 *  bright rim, arcs running from the heart out through it. The ball covers
 *  its halo, so close up it does not burn out to a white disc (and the halo's
 *  parry cue shows all round it). One geometry and material for all of them. */
let orb: { ball: BufferGeometry; arcs: BufferGeometry; mat: ShaderMaterial } | null = null
export const buildOrb = (r: number, len: number, n: number): Group => {
  orb ??= {
    ball: new SphereGeometry(r, 24, 16),
    arcs: sparkGeometry([{ x: 0, y: 0, z: 0, r: r * 0.35, dx: 0, dy: 0, dz: 0, len, n }]),
    mat: new ShaderMaterial({
      uniforms: { uCore: { value: new Color('#ffffff') }, uDeep: { value: new Color('#2b35e0') }, uRim: { value: new Color('#8fe9ff') } },
      vertexShader: ORB_VERT, fragmentShader: ORB_FRAG, transparent: true, depthWrite: false
    })
  }
  const ball = new Mesh(orb.ball, orb.mat)
  ball.renderOrder = 6.5
  const g = new Group()
  g.add(ball, drawArcs(orb.arcs))
  return g
}
