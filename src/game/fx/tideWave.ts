import { BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, PlaneGeometry, ShaderMaterial, Vector3, type IUniform } from 'three'
import { sceneQuality } from '../engine/quality'
import { RIBBON, arcGeometry, arcTime } from './arcs'
import { GroundWave } from './groundWave'
import type { Particles } from './particles'

/**
 * ─── The Tide Master's water (all he sends outwards, stirs up and lets in) ───
 *
 * The sixth of the elements (`groundWave.ts`): a breaker, its back a long
 * swell, its lip curling over in foam, a lace of foam left on the floor behind
 * it. Bent into a ring it is his ring attacks, drawn where they hit; straight
 * it is his tidal wave's wall (`surge`). His whirlpool is a disc of water
 * turning round him with streams of it running in and up round his
 * knees (`swirl`), and his
 * flood a surface that rises over the whole room but for the dry spots at its
 * pillars (`flood`). It all moves in the shaders: only uniforms change.
 */

/** How far a wave can run (m), and how wide the whirlpool turns. */
export const TIDE_REACH = 13
export const SWIRL_R = 8
/** How high the breaker stands, and the flood at its fullest (m). */
export const BREAKER_TALL = 1.2
export const FLOOD_DEEP = 0.28
/** Walls of water at once, dry spots in a flood. */
const SURGES = 4
export const DRY_MAX = 12
/** How long a wall or the whirlpool takes to come up and to fall (s). */
const SURGE_S = 0.22
const SWIRL_S = 0.35

/** The breaker cut across: how far before (+) or behind its line, how high,
 *  and how far round the cut (0 the lace behind … 0.7 the crest … 1 its foot). */
export const BREAKER = [
  [-3.6, 0.0, 0.0], [-2.3, 0.02, 0.14], [-1.5, 0.15, 0.27], [-1.0, 0.44, 0.39], [-0.62, 0.8, 0.5], [-0.28, 1.08, 0.6], [0.05, 1.2, 0.7],
  [0.3, 1.12, 0.78], [0.44, 0.92, 0.84], [0.32, 0.82, 0.88], [0.1, 0.74, 0.91], [-0.06, 0.48, 0.95], [-0.02, 0.18, 0.98], [0.14, 0.0, 1.0]
] as const

const NOISE = /* glsl */`
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
// The same, closing on itself every per along x: no seam where a ring's ends meet
float round_(vec2 p, float per) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = mod(i.x, per);
  float b = mod(i.x + 1.0, per);
  return mix(mix(hash(vec2(a, i.y)), hash(vec2(b, i.y)), f.x), mix(hash(vec2(a, i.y + 1.0)), hash(vec2(b, i.y + 1.0)), f.x), f.y);
}
`
const INK = { uDeep: '#0b4f9e', uMid: '#1f9be4', uLight: '#7be8fb', uFoam: '#f4feff' } as const

export const waterMaterial = (vertex: string, fragment: string, uniforms: Record<string, IUniform>, solid = false): ShaderMaterial => new ShaderMaterial({
  uniforms: { uTime: { value: 0 }, ...Object.fromEntries(Object.entries(INK).map(([k, c]) => [k, { value: new Color(c) }])), ...uniforms },
  vertexShader: vertex,
  fragmentShader: `uniform float uTime;\nuniform vec3 uDeep;\nuniform vec3 uMid;\nuniform vec3 uLight;\nuniform vec3 uFoam;\n${NOISE}${fragment}`,
  transparent: true,
  depthWrite: solid,
  side: DoubleSide,
  polygonOffset: true,
  polygonOffsetFactor: -2,
  polygonOffsetUnits: -2
})

// ─── The breaker ─────────────────────────────────────────────────────────────

const BREAKER_VERT = /* glsl */`
uniform float uTime;
uniform float uFront;
uniform float uReach;
uniform float uWake;
uniform float uWide; // 0: bent into a ring; else a straight wall, this far to each side
uniform float uGrow;
attribute vec4 aCut; // along it (0..1), before its line, how high, round the cut
varying vec2 vAt;    // metres along it, round the cut
varying float vStand;
void main() {
  float h;
  vec3 p;
  if (uWide > 0.0) {
    float x = aCut.x * 2.0 - 1.0;
    float ends = 1.0 - pow(abs(x), 5.0);
    h = uGrow * ends * (0.92 + 0.08 * sin(x * 6.0 + uTime * 8.0));
    p = vec3(x * (uWide + 0.3), aCut.z * h, aCut.y * (0.4 + 0.6 * h) - 0.5 * x * x);
    vAt.x = x * uWide;
  } else {
    float a = aCut.x * 6.2831853;
    float r = min(uFront, uReach);
    // Up out of the floor as it sets off, down into foam where it ends
    h = uFront < 0.0 ? 0.0 : smoothstep(0.0, 1.6, r) * (1.0 - smoothstep(0.0, uWake * 0.45, uFront - uReach));
    h *= 0.86 + 0.09 * sin(a * 7.0 + uTime * 6.0) + 0.05 * sin(a * 17.0 - uTime * 9.0);
    float d = max(0.02, r + aCut.y * min(1.0, r * 0.5));
    p = vec3(sin(a) * d, aCut.z * h, cos(a) * d);
    vAt.x = aCut.x * 36.0;
  }
  vAt.y = aCut.w;
  vStand = h;
  p.y += 0.04;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`
const BREAKER_FRAG = /* glsl */`
varying vec2 vAt;
varying float vStand;
void main() {
  if (vStand < 0.03) discard;
  float t = vAt.y;
  // Streaks drawn up its face and over its back
  float n = round_(vec2(vAt.x * 2.0, t * 9.0 - uTime * 3.5), 72.0);
  float fine = round_(vec2(vAt.x * 5.0, t * 30.0 - uTime * 6.0), 180.0);
  // Deep at its foot, the light coming through where it is thin
  vec3 c = mix(uDeep, uMid, smoothstep(0.2, 0.55, t));
  c = mix(c, uLight, smoothstep(0.5, 0.72, t) * 0.75);
  if (t > 0.88) c = mix(uMid, uLight, smoothstep(0.99, 0.9, t) * 0.5);
  c = mix(c, uLight, 0.7 * smoothstep(0.62, 0.72, n) * step(0.2, t));
  // The lip breaks in foam, and so does its foot
  float foam = smoothstep(0.71, 0.79, t + (n - 0.5) * 0.12) * (1.0 - smoothstep(0.855, 0.875, t + (fine - 0.5) * 0.02));
  foam *= 1.0 - 0.55 * smoothstep(0.62, 0.72, fine);
  foam = max(foam, smoothstep(0.980, 0.990, t + (n - 0.5) * 0.012));
  float a = 0.94;
  // Behind it only a lace is left on the floor
  float lace = 1.0 - smoothstep(0.12, 0.3, t);
  if (lace > 0.0) {
    float hole = abs(round_(vec2(vAt.x * 1.5, t * 14.0 + 3.0), 54.0) - 0.5) * 2.0;
    float web = 1.0 - smoothstep(0.12, 0.3, hole);
    foam = max(foam, web * lace);
    a *= mix(1.0, max(web, 0.35) * smoothstep(0.0, 0.1, t), lace);
  }
  c = mix(c, uFoam, clamp(foam, 0.0, 1.0));
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  gl_FragColor.a = a * smoothstep(0.03, 0.2, vStand);
}
`

/** `along` cuts of the breaker side by side. */
const breakerGeometry = (along: number): BufferGeometry => {
  const cut: number[] = []
  const idx: number[] = []
  const n = BREAKER.length
  for (let i = 0; i <= along; i++) {
    for (const [u, h, t] of BREAKER) cut.push(i / along, u, h, t)
    if (i === along) break
    for (let j = 0; j < n - 1; j++) {
      const a = i * n + j
      idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array((cut.length / 4) * 3), 3))
  g.setAttribute('aCut', new BufferAttribute(new Float32Array(cut), 4))
  g.setIndex(idx)
  return g
}
const breakerMaterial = (wide: number): ShaderMaterial => waterMaterial(BREAKER_VERT, BREAKER_FRAG, {
  uFront: { value: 0 }, uReach: { value: TIDE_REACH }, uWake: { value: 1 }, uWide: { value: wide }, uGrow: { value: 0 }
}, true)

// ─── The whirlpool ───────────────────────────────────────────────────────────

const SWIRL_VERT = /* glsl */`
uniform float uTime;
uniform float uGrow;
attribute vec4 aCut; // round it (0..1), how far out (0..1)
varying vec2 vAt;
void main() {
  float a = aCut.x * 6.2831853;
  float r = aCut.y * ${SWIRL_R.toFixed(1)};
  vAt = vec2(a, r);
  // It turns in ridges, higher the further out
  float ridge = sin(a * 3.0 + r * 1.3 + uTime * 5.0);
  float y = 0.05 + uGrow * aCut.y * (1.0 - smoothstep(0.75, 1.0, aCut.y)) * (0.22 + 0.16 * ridge);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(sin(a) * r, y, cos(a) * r, 1.0);
}
`
const SWIRL_FRAG = /* glsl */`
uniform float uGrow;
varying vec2 vAt;
void main() {
  float r = vAt.y;
  float turn = vAt.x * 3.0 + r * 1.3 + uTime * 5.0;
  float n = round_(vec2(vAt.x * 2.8647890, r * 2.4 + uTime * 1.2 + sin(turn) * 0.5), 18.0);
  float ridge = sin(turn) * 0.5 + 0.5;
  vec3 c = mix(uDeep, uMid, ridge);
  c = mix(c, uLight, smoothstep(0.55, 0.85, ridge) * 0.6);
  c = mix(c, uFoam, smoothstep(0.86, 0.95, ridge + (n - 0.5) * 0.3));
  // Thin lines of foam drawn round with it
  float thread = abs(round_(vec2(vAt.x * 1.9098593 + r * 3.4, sin(vAt.x + uTime * 1.7) * 2.2 + r * 0.6), 12.0) - 0.5) * 2.0;
  c = mix(c, uFoam, 0.85 * (1.0 - smoothstep(0.05, 0.13, thread)));
  // (Foam where it wells up round his feet)
  c = mix(c, uFoam, 1.0 - smoothstep(0.7, 1.3, r + n * 0.5));
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  gl_FragColor.a = 0.82 * uGrow * (1.0 - smoothstep(${(SWIRL_R * 0.62).toFixed(2)}, ${SWIRL_R.toFixed(1)}, r + n * 1.6));
}
`
const swirlGeometry = (round: number, out: number): BufferGeometry => {
  const cut: number[] = []
  const idx: number[] = []
  for (let i = 0; i <= round; i++) {
    for (let j = 0; j <= out; j++) cut.push(i / round, j / out, 0, 0)
    if (i === round) break
    for (let j = 0; j < out; j++) {
      const a = i * (out + 1) + j
      idx.push(a, a + 1, a + out + 1, a + 1, a + out + 2, a + out + 1)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array((cut.length / 4) * 3), 3))
  g.setAttribute('aCut', new BufferAttribute(new Float32Array(cut), 4))
  g.setIndex(idx)
  return g
}

const STREAM_VERT = /* glsl */`
${RIBBON}
uniform float uGrow;
attribute vec4 aArc; // which stream, how far along it, side, one piece
attribute vec4 aA;   // where it starts, how far out, how high it climbs, its turns
varying float vAlong;
vec3 path(float t) {
  float a = aA.x + t * aA.w + uTime * 3.2;
  float r = mix(aA.y, 0.95, 1.0 - (1.0 - t) * (1.0 - t));
  // Low over the floor on its way in; it climbs only close round him, clear of Flux's eyes
  float up = 1.0 - smoothstep(0.95, 1.7, r);
  return vec3(sin(a) * r, 0.18 + aA.z * uGrow * up * up, cos(a) * r);
}
void main() {
  vAlong = aArc.y;
  bool last = aArc.y > 1.0 - aArc.w * 0.5;
  vec3 a = (modelViewMatrix * vec4(path(aArc.y), 1.0)).xyz;
  vec3 b = (modelViewMatrix * vec4(path(last ? aArc.y - aArc.w : aArc.y + aArc.w), 1.0)).xyz;
  if (last) b = a * 2.0 - b;
  ribbon(a, b, aArc.z, 0.24 * pow(sin(3.14159 * (0.04 + 0.92 * aArc.y)), 0.7), uGrow);
}
`
const STREAM_FRAG = /* glsl */`
varying float vSide;
varying float vPow;
varying float vAlong;
void main() {
  if (vPow <= 0.02) discard;
  float s = abs(vSide) + 0.45 * noise(vec2(vAlong * 18.0 - uTime * 5.0, vSide + 4.0));
  float n = noise(vec2(vAlong * 26.0 - uTime * 7.0, vSide * 2.0));
  // Strands of foam and light, no edge to it: water, not a hose
  float strand = abs(noise(vec2(vSide * 3.5 + 9.0, vAlong * 9.0 - uTime * 2.0)) - 0.5) * 2.0;
  vec3 c = mix(uLight, uMid, smoothstep(0.1, 0.5, strand));
  c = mix(c, uFoam, max(smoothstep(0.62, 0.75, n), 1.0 - smoothstep(0.06, 0.16, strand)));
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  gl_FragColor.a = 0.8 * vPow * (1.0 - smoothstep(0.55, 1.0, s)) * (1.0 - 0.6 * smoothstep(0.35, 0.8, strand));
}
`

// ─── The flood ───────────────────────────────────────────────────────────────

const FLOOD_VERT = /* glsl */`
varying vec2 vAt;
void main() {
  vec4 p = modelMatrix * vec4(position, 1.0);
  vAt = p.xz;
  gl_Position = projectionMatrix * viewMatrix * p;
}
`
const FLOOD_FRAG = /* glsl */`
uniform float uGrow;
uniform vec3 uDry[${DRY_MAX}]; // the dry spots: where, how wide (0: none)
varying vec2 vAt;
void main() {
  float edge = 9.0;
  for (int i = 0; i < ${DRY_MAX}; i++) if (uDry[i].z > 0.0) edge = min(edge, distance(vAt, uDry[i].xy) - uDry[i].z);
  float n = noise(vAt * 1.6 + uTime * 0.7);
  edge += (n - 0.5) * 0.18;
  if (edge < 0.0) discard;
  // Light nets on the water, sliding over each other
  vec2 q = vAt * 0.75 + vec2(noise(vAt * 0.8 + uTime * 0.35), noise(vAt.yx * 0.8 - uTime * 0.3)) * 1.5;
  float net = 1.0 - abs(noise(q * 1.7 + uTime * 0.25) - 0.5) * 2.0;
  float net2 = 1.0 - abs(noise(q * 2.3 - uTime * 0.3 + 7.0) - 0.5) * 2.0;
  float line = smoothstep(0.86, 0.96, net * 0.55 + net2 * 0.55);
  vec3 c = mix(uDeep, uMid, 0.35 + 0.65 * n);
  c = mix(c, uLight, line * 0.85);
  float foam = 1.0 - smoothstep(0.06, 0.2, edge);
  c = mix(c, uFoam, foam);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  gl_FragColor.a = uGrow * max(foam, 0.62 + 0.3 * line);
}
`

/** The room the flood stands in (m). */
export interface FloodRoom { x0: number; z0: number; w: number; h: number }

export class TideWave extends GroundWave {
  private readonly surges: Array<{ mesh: Mesh; mat: ShaderMaterial; of: object | null; seen: number; grow: number }> = []
  private readonly pool: { all: Mesh[]; mats: ShaderMaterial[]; seen: number; grow: number }
  private readonly sea: { mesh: Mesh; mat: ShaderMaterial; seen: number; level: number } | null = null

  /** How high the room's own water stands (m): all of his rides on it. */
  waterline = 0

  /** `own`: a mini-boss's (the Puffer Matriarch's): only the rings, so many cuts
   *  round, and the whirlpool's disc at this share of its width. */
  constructor(own?: { round: number; pool: number }) {
    super(breakerGeometry(own?.round ?? (sceneQuality() === 'low' ? 44 : 88)), () => [breakerMaterial(0)], TIDE_REACH, 2.6, (geo, m) => ticking(new Mesh(geo, m), m, 5))
    const wall = own ? null : breakerGeometry(this.low ? 10 : 18)
    for (let k = 0; wall && k < SURGES; k++) {
      const mat = breakerMaterial(1)
      this.surges.push({ mesh: ticking(new Mesh(wall, mat), mat, 5), mat, of: null, seen: 0, grow: 0 })
    }
    const disc = waterMaterial(SWIRL_VERT, SWIRL_FRAG, { uGrow: { value: 0 } })
    const pool = ticking(new Mesh(swirlGeometry(own ? 32 : this.low ? 40 : 64, own ? 6 : this.low ? 8 : 12), disc), disc, 4)
    this.pool = { all: [pool], mats: [disc], seen: 0, grow: 0 }
    pool.visible = false
    this.root.add(pool)
    if (own) {
      pool.scale.set(own.pool, 1, own.pool)
      return
    }
    const stream = waterMaterial(STREAM_VERT, STREAM_FRAG, { uGrow: { value: 0 } })
    const n = this.low ? 7 : 12
    const streams = arcGeometry(Array.from({ length: n }, (_, k) => [[(k / n) * Math.PI * 2, 4.2 + (k % 3) * 1.1, 0.3 + (k % 4) * 0.13, -3.4 - (k % 2)], [0, 0, 0, 0]] as const), this.low ? 20 : 34)
    this.pool.all.push(ticking(new Mesh(streams, stream), stream, 6))
    this.pool.mats.push(stream)
    const sea = waterMaterial(FLOOD_VERT, FLOOD_FRAG, { uGrow: { value: 0 }, uDry: { value: Array.from({ length: DRY_MAX }, () => new Vector3()) } })
    const plane = new PlaneGeometry(1, 1)
    plane.rotateX(-Math.PI / 2)
    this.sea = { mesh: ticking(new Mesh(plane, sea), sea, 3.5), mat: sea, seen: 0, level: 0 }
    for (const o of [...this.surges.map(s => s.mesh), ...this.pool.all, this.sea.mesh]) {
      o.visible = false
      this.root.add(o)
    }
  }

  /** A wall of water at (x, z) running along (dx, dz), `wide` m to each side:
   *  said every tick by whatever it is (`of`); once that falls silent it falls. */
  surge(of: object, x: number, z: number, dx: number, dz: number, wide: number): void {
    let s = this.surges.find(q => q.of === of)
    if (!s) {
      s = this.surges.find(q => !q.of) ?? this.surges.reduce((a, b) => (b.seen < a.seen ? b : a))
      s.of = of
      s.grow = 0
    }
    s.seen = 0.05
    s.mesh.position.set(x, 0, z)
    s.mesh.rotation.y = Math.atan2(dx, dz)
    s.mesh.visible = true
    s.mat.uniforms.uWide!.value = wide
  }

  /** Walls of water standing now. */
  get surging(): number {
    return this.surges.filter(s => s.of).length
  }

  /** The whirlpool turns round (x, z): said every tick while it does. */
  swirl(x: number, z: number): void {
    const p = this.pool
    p.seen = 0.05
    for (const m of p.all) {
      m.position.set(x, 0, z)
      m.visible = true
    }
  }

  /** How much of the whirlpool is up (0..1). */
  get swirling(): number {
    return this.pool.grow
  }

  /** The flood stands in `room` at `level` (0..1), dry within `r` m of each of
   *  `dry`: said every tick; once that falls silent it drains. */
  flood(room: FloodRoom, level: number, dry: ReadonlyArray<{ x: number; z: number; gone?: boolean }>, r: number): void {
    const s = this.sea
    if (!s) return
    s.seen = 0.05
    s.level = level
    s.mesh.position.set(room.x0 + room.w / 2, 0, room.z0 + room.h / 2)
    s.mesh.scale.set(room.w, 1, room.h)
    s.mesh.visible = true
    const spots = s.mat.uniforms.uDry!.value as Vector3[]
    let k = 0
    for (const d of dry) if (!d.gone && k < DRY_MAX) spots[k++]!.set(d.x, d.z, r)
    for (; k < DRY_MAX; k++) spots[k]!.set(0, 0, 0)
  }

  /** How high the flood stands (0..1). */
  get flooding(): number {
    return this.sea?.mesh.visible ? this.sea.level : 0
  }

  override update(dt: number, fx: Pick<Particles, 'emit'>): void {
    this.root.position.y = this.waterline
    super.update(dt, fx)
    for (const s of this.surges) {
      if (!s.of) continue
      s.seen -= dt
      s.grow = Math.min(1, s.grow + (s.seen > 0 ? dt : -dt) / SURGE_S)
      s.mat.uniforms.uGrow!.value = Math.max(0, s.grow)
      if (s.grow <= 0) {
        s.of = null
        s.mesh.visible = false
      }
    }
    const p = this.pool
    if (p.all[0]!.visible) {
      p.seen -= dt
      p.grow = Math.min(1, Math.max(0, p.grow + (p.seen > 0 ? dt : -dt) / SWIRL_S))
      for (const m of p.mats) m.uniforms.uGrow!.value = p.grow
      if (p.grow <= 0) for (const m of p.all) m.visible = false
    }
    const s = this.sea
    if (s?.mesh.visible) {
      s.seen -= dt
      if (s.seen <= 0) s.level -= dt / 0.5
      s.mesh.position.y = 0.04 + FLOOD_DEEP * Math.max(0, s.level) + 0.012 * Math.sin(arcTime() * 2.1)
      s.mat.uniforms.uGrow!.value = Math.min(1, Math.max(0, s.level) * 4)
      if (s.level <= 0) s.mesh.visible = false
    }
  }

  /** Spray torn off the lip. */
  protected crest(x: number, z: number, r: number, speed: number, fx: Pick<Particles, 'emit'>): void {
    for (let k = 0; k < (this.low ? 2 : 5); k++) {
      const a = Math.random() * Math.PI * 2
      spray(fx, x + Math.sin(a) * r, z + Math.cos(a) * r, Math.sin(a) * speed * 0.5, Math.cos(a) * speed * 0.5, this.waterline)
    }
  }
}

/** One drop off a breaker's lip at (x, z). */
export const spray = (fx: Pick<Particles, 'emit'>, x: number, z: number, vx: number, vz: number, over = 0): void => fx.emit({
  x, y: over + 0.8 + Math.random() * 0.4, z, vx: vx + (Math.random() - 0.5) * 2, vy: 1.6 + Math.random() * 2.4, vz: vz + (Math.random() - 0.5) * 2,
  color: Math.random() < 0.5 ? '#8fdcf8' : '#2f9fe0', size: 0.16 + Math.random() * 0.1, sizeEnd: 0.04, life: 0.5, gravity: 11
})

export function ticking(mesh: Mesh, m: ShaderMaterial, order: number): Mesh {
  mesh.frustumCulled = false
  mesh.renderOrder = order
  mesh.onBeforeRender = () => {
    m.uniforms.uTime!.value = arcTime()
    m.uniformsNeedUpdate = true
  }
  return mesh
}
