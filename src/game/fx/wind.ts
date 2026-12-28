import { Color, CustomBlending, DoubleSide, Group, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, type IUniform } from 'three'
import { sceneQuality } from '../engine/quality'
import { RIBBON, arcGeometry, arcTime } from './arcs'
import { GroundWave } from './groundWave'
import type { Particles } from './particles'
import { buildShotProp, poseShotProp, type ShotProp } from './weaponShots'

/**
 * ─── The Gale Master's wind (all he sends outwards, and his tornadoes) ───────
 *
 * The fourth of the elements (`frostWave.ts`, `fireWave.ts`, `voltWave.ts`):
 * bands of air, white where they are thick and deep green at the rim, so they
 * show on his pale floor as well as against his green walls, with white
 * feathers caught up in them. A ring of it spins outwards drawn exactly where
 * it hits; a tornado is a funnel of the same bands; and while he winds up his
 * razor cyclone its three blades circle him. All of it moves in the vertex
 * shader: nothing is uploaded per frame.
 */

/** How far a wave can run (m). */
export const WIND_REACH = 13
/** A tornado's height (m), and how long one takes to rise and to die (s). */
export const TWISTER_TALL = 2.7
const TWISTER_S = 0.25
/** How many of them at once. */
const TWISTERS = 3

const FRAG = /* glsl */`
uniform vec3 uWhite;
uniform vec3 uMid;
uniform vec3 uDeep;
uniform float uTime;
varying float vSide;
varying float vPow;
varying float vAlong;
varying float vKind; // 0 air, 1 a feather
void main() {
  if (vPow <= 0.0) discard;
  float s = abs(vSide);
  vec3 c;
  float a;
  if (vKind > 0.5) {
    // A white feather: a green quill, a dark rim
    c = mix(uWhite, uDeep, smoothstep(0.16, 0.06, s) * 0.55);
    c = mix(c, uDeep * 0.35, smoothstep(0.66, 0.8, s));
    a = vPow;
  } else {
    float band = 0.5 + 0.5 * sin(vSide * 7.0 + sin(vAlong * 9.0 - uTime * 14.0) * 1.1);
    c = mix(uMid, uWhite, smoothstep(0.35, 0.8, band));
    c = mix(c, uDeep, smoothstep(0.55, 0.95, s));
    a = (1.0 - smoothstep(0.86, 1.0, s)) * vPow * (0.55 + 0.45 * band);
  }
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * 0.94);
}
`

const windMaterial = (vertex: string, uniforms: Record<string, IUniform>): ShaderMaterial => new ShaderMaterial({
  uniforms: {
    uTime: { value: 0 },
    uWhite: { value: new Color('#ffffff') }, uMid: { value: new Color('#8ff0d6') }, uDeep: { value: new Color('#138a74') }, ...uniforms
  },
  vertexShader: `${RIBBON}
attribute vec4 aArc; // which band, how far along it, side, one piece
attribute vec4 aA;
attribute vec4 aB;
varying float vAlong;
varying float vKind;
// A feather tumbling about c, flying along dir
vec3 plume(vec3 c, vec3 dir, float seed, float t, float size) {
  float q = uTime * (3.0 + 4.0 * rnd(seed)) + seed * 6.0;
  vec3 d = normalize(dir + vec3(0.0, sin(q) * 0.8, 0.0) + cross(dir, vec3(0.0, 1.0, 0.0)) * cos(q * 0.7) * 0.6);
  return c + d * (t - 0.5) * size;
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

/** The end of every vertex shader here (and of the rotor wash's, `rotorWave.ts`): the ribbon through `path`, `w` wide. */
export const LAY = /* glsl */`
void lay(float w, float power) {
  vAlong = aArc.y;
  bool last = aArc.y > 1.0 - aArc.w * 0.5;
  vec3 a = (modelViewMatrix * vec4(path(aArc.y), 1.0)).xyz;
  vec3 b = (modelViewMatrix * vec4(path(last ? aArc.y - aArc.w : aArc.y + aArc.w), 1.0)).xyz;
  if (last) b = a * 2.0 - b;
  ribbon(a, b, aArc.z, w, power);
}
// A band of air lies ON what it winds round, \`up\` its way across: one that
// faced the eye would be cut off square where the round turns away
void wrap(vec3 up, float w, float power) {
  vAlong = aArc.y;
  vSide = aArc.z;
  vPow = power;
  gl_Position = power > 0.0 ? projectionMatrix * modelViewMatrix * vec4(path(aArc.y) + up * aArc.z * w, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}
float taper() { return pow(max(0.0, sin(3.14159 * aArc.y)), 0.6); }
`

const RING_VERT = /* glsl */`
uniform float uFront;
uniform float uReach;
uniform float uWake; // how far the front runs in a curl's life
// aA: 0 a band of the ring: its height, where it starts, how much of the round it takes
//     1 a curl left behind: its middle (x, z), its distance out
//     2 a feather on the ring: its height, where, its length
// aB: 0 how fast it goes round, how far behind the front, its width, a random
//     1 its size, its turns, its width, a random
//     2 how fast it goes round, how far behind the front, -, a random
vec3 path(float t) {
  float r = min(uFront, uReach);
  if (aA.x < 0.5) {
    float a = aA.z + uTime * aB.x + t * aA.w;
    float d = max(0.05, r - aB.y + 0.10 * sin(a * 3.0 + aB.w * 9.0));
    return vec3(sin(a) * d, max(0.04, aA.y + 0.09 * sin(a * 4.0 + aB.w * 20.0 - uTime * 6.0)), cos(a) * d);
  }
  if (aA.x < 1.5) {
    float age = (uFront - aA.w) / uWake;
    float a = aB.w * 6.28 + t * aB.y * 6.28 + uTime * 9.0;
    float d = aB.x * (0.2 + 0.8 * t);
    return vec3(aA.y + sin(a) * d, 0.05 + (0.15 + 0.5 * age) * (0.3 + t), aA.z + cos(a) * d);
  }
  float a = aA.z + uTime * aB.x;
  float d = max(0.05, r - aB.y);
  vec3 c = vec3(sin(a) * d, aA.y + 0.2 * sin(uTime * 5.0 + aB.w * 9.0), cos(a) * d);
  return plume(c, vec3(cos(a), 0.0, -sin(a)), aB.w, t, aA.w);
}
${LAY}
void main() {
  // Past its reach the ring thins out where it stands
  float on = uFront < 0.0 ? 0.0 : 1.0 - clamp((uFront - uReach) / (uWake * 0.6), 0.0, 1.0);
  vKind = aA.x > 1.5 ? 1.0 : 0.0;
  if (aA.x < 0.5) {
    // (Leaning in: seen from above as well as from ahead)
    vec3 p = path(aArc.y);
    vec2 q = normalize(p.xz + 1e-4);
    wrap(vec3(-q.x * 0.6, 0.8, -q.y * 0.6), aB.z * taper() * min(1.0, 0.35 + uFront * 0.5), on);
  }
  else if (aA.x < 1.5) {
    float age = (uFront - aA.w) / uWake;
    lay(aB.z * taper(), age < 0.0 || age > 1.0 || aA.w > uReach ? 0.0 : (1.0 - age) * 0.9);
  } else lay(aA.w * 0.17 * taper(), on > 0.0 ? 1.0 : 0.0);
}
`

/** Fixed noise: the same wave every time. */
const noise = (seed: number) => (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }

/** Each curl the front leaves behind, `per` a square metre. */
export const windFeet = (per: number): Array<{ x: number; z: number; d: number }> => {
  const n = Math.round(Math.PI * WIND_REACH * WIND_REACH * per)
  return Array.from({ length: n }, (_, k) => {
    const d = WIND_REACH * Math.sqrt((k + 0.5) / n)
    const a = k * 2.39996
    return { x: Math.sin(a) * d, z: Math.cos(a) * d, d }
  })
}

type Band = readonly [readonly number[], readonly number[]]

const ringGeometry = (low: boolean) => {
  const rnd = noise(41)
  const list: Band[] = []
  // The ring: bands one over the other, the low ones out in front
  const bands = low ? 14 : 22
  for (let k = 0; k < bands; k++) {
    const h = 0.07 + 1.05 * (k / bands) ** 1.4
    list.push([[0, h, rnd() * 6.28, 1.5 + rnd() * 1.6], [2.4 + rnd() * 2.2, h * 0.32 + rnd() * 0.12, 0.10 + 0.09 * rnd(), rnd()]])
  }
  const feathers = low ? 12 : 26
  for (let k = 0; k < feathers; k++) list.push([[2, 0.25 + rnd() * 1.1, (k + rnd()) / feathers * 6.28, 0.26 + rnd() * 0.16], [1.6 + rnd() * 1.6, rnd() * 0.5, 0, rnd()]])
  for (const f of windFeet(low ? 0.2 : 0.4)) list.push([[1, f.x, f.z, f.d], [0.22 + rnd() * 0.26, 0.8 + rnd() * 0.6, 0.035 + rnd() * 0.03, rnd()]])
  return arcGeometry(list, k => (k < bands ? 26 : k < bands + feathers ? 7 : 9))
}

const TWISTER_VERT = /* glsl */`
uniform float uGrow; // 0 gone … 1 full
uniform float uWide; // how far out it reaches at chest height (m)
// aA: 0 a band of the funnel: from which height, where it starts, how far it winds; 1 a feather: its height, where, its length
// aB: 0 up to which height, how fast, its width, a random; 1 how fast, how far out of the funnel, -, a random
float wide(float h) { return uWide * (0.24 + 0.86 * pow(h / ${TWISTER_TALL.toFixed(2)}, 1.2)); }
vec3 spot(float h, float a, float out_) {
  float r = (wide(h) + out_) * (0.4 + 0.6 * uGrow);
  // The whole funnel bends like a rope as it travels
  float sway = h * 0.10;
  return vec3(sin(a) * r + sin(h * 1.7 - uTime * 4.0) * sway, h * uGrow, cos(a) * r + cos(h * 1.3 - uTime * 4.6) * sway);
}
vec3 path(float t) {
  if (aA.x < 0.5) {
    return spot(mix(aA.y, aB.x, t), aA.z + uTime * aB.y + t * aA.w, 0.05 * sin(t * 12.0 + aB.w * 20.0));
  }
  float a = aA.z + uTime * aB.x;
  return plume(spot(aA.y + 0.2 * sin(uTime * 3.0 + aB.w * 9.0), a, aB.y), vec3(cos(a), 0.0, -sin(a)), aB.w, t, aA.w);
}
${LAY}
void main() {
  vKind = aA.x;
  float on = uGrow > 0.01 ? 1.0 : 0.0;
  if (aA.x < 0.5) {
    float a = aA.z + uTime * aB.y + aArc.y * aA.w;
    wrap(normalize(vec3(sin(a) * 0.42, 1.0, cos(a) * 0.42)), aB.z * taper() * (0.3 + 0.7 * uGrow), on);
  }
  else lay(aA.w * 0.17 * taper() * uGrow, on);
}
`

const twisterGeometry = (low: boolean) => {
  const rnd = noise(77)
  const list: Band[] = []
  const bands = low ? 16 : 28
  for (let k = 0; k < bands; k++) {
    const h = 0.05 + (TWISTER_TALL - 0.35) * (k / bands)
    list.push([[0, h, rnd() * 6.28, 3.2 + rnd() * 2.4], [Math.min(TWISTER_TALL, h + 0.25 + rnd() * 0.55), 8 - 3.2 * (h / TWISTER_TALL) + rnd(), 0.07 + 0.09 * (h / TWISTER_TALL) + rnd() * 0.04, rnd()]])
  }
  const feathers = low ? 5 : 10
  for (let k = 0; k < feathers; k++) list.push([[1, 0.3 + rnd() * 2, rnd() * 6.28, 0.26 + rnd() * 0.14], [4 + rnd() * 2.5, 0.08 + rnd() * 0.3, 0, rnd()]])
  return arcGeometry(list, k => (k < bands ? 18 : 8))
}

export class WindWave extends GroundWave {
  private readonly twisters: Array<{ mesh: Mesh; mat: ShaderMaterial; of: object | null; seen: number; grow: number }> = []
  private readonly blades = new Group()
  private readonly props: ShotProp[] = []
  private bladeS = 0

  constructor() {
    super(ringGeometry(sceneQuality() === 'low'), () => [
      windMaterial(RING_VERT, { uFront: { value: 0 }, uReach: { value: WIND_REACH }, uWake: { value: 1 } })
    ], WIND_REACH, 0, (geo, m) => ticking(new Mesh(geo, m), m))
    const geo = twisterGeometry(this.low)
    for (let k = 0; k < TWISTERS; k++) {
      const mat = windMaterial(TWISTER_VERT, { uGrow: { value: 0 }, uWide: { value: 1 } })
      const mesh = ticking(new Mesh(geo, mat), mat)
      mesh.frustumCulled = false
      mesh.visible = false
      this.root.add(mesh)
      this.twisters.push({ mesh, mat, of: null, seen: 0, grow: 0 })
    }
    for (let k = 0; k < 3; k++) {
      const p = buildShotProp('windBlade')
      p.root.visible = true
      this.props.push(p)
      this.blades.add(p.root)
    }
    this.blades.visible = false
    this.root.add(this.blades)
  }

  /** A tornado stands at (x, z), `wide` m to each side: said every tick by
   *  whatever it is (`of`); once that falls silent it dies down where it was.
   *  `y`: the floor under it (it climbs onto a dock and down again). */
  twister(of: object, x: number, z: number, wide: number, y = 0): void {
    let t = this.twisters.find(q => q.of === of)
    if (!t) {
      t = this.twisters.find(q => !q.of) ?? this.twisters.reduce((a, b) => (b.seen < a.seen ? b : a))
      t.of = of
      t.grow = 0
    }
    t.seen = 0.05
    t.mesh.position.set(x, t.grow ? t.mesh.position.y + (y - t.mesh.position.y) * 0.2 : y, z)
    t.mesh.visible = true
    t.mat.uniforms.uWide!.value = wide
  }

  /** Tornadoes standing now. */
  get twisting(): number {
    return this.twisters.filter(t => t.of).length
  }

  /** The razor cyclone's three blades circling (x, y, z), `r` m out, at `turn`: said every tick too. */
  orbit(x: number, y: number, z: number, r: number, turn: number, clock: number): void {
    this.bladeS = 0.05
    this.blades.visible = true
    this.props.forEach((p, k) => {
      const a = turn + k * 2.094
      poseShotProp(p, x + Math.sin(a) * r, y, z + Math.cos(a) * r, Math.cos(a), 0, -Math.sin(a), 1.25, clock)
    })
  }

  override update(dt: number, fx: Pick<Particles, 'emit'>): void {
    super.update(dt, fx)
    for (const t of this.twisters) {
      if (!t.of) continue
      t.seen -= dt
      t.grow = Math.min(1, t.grow + (t.seen > 0 ? dt : -dt) / TWISTER_S)
      t.mat.uniforms.uGrow!.value = Math.max(0, t.grow)
      if (t.grow <= 0) {
        t.of = null
        t.mesh.visible = false
      }
    }
    if (this.bladeS > 0) {
      this.bladeS -= dt
      if (this.bladeS <= 0) this.blades.visible = false
    }
  }

  /** Dust swept up along the front. */
  protected crest(x: number, z: number, r: number, speed: number, fx: Pick<Particles, 'emit'>): void {
    for (let k = 0; k < (this.low ? 1 : 2); k++) {
      const a = Math.random() * Math.PI * 2
      const s = speed * 0.4
      fx.emit({
        x: x + Math.sin(a) * r, y: 0.12, z: z + Math.cos(a) * r, vx: (Math.sin(a) + Math.cos(a)) * s, vy: 0.6 + Math.random(), vz: (Math.cos(a) - Math.sin(a)) * s,
        color: '#5fcfb4', size: 0.22, sizeEnd: 0.05, life: 0.4
      })
    }
  }
}

export function ticking(mesh: Mesh, m: ShaderMaterial): Mesh {
  mesh.renderOrder = 6
  mesh.onBeforeRender = () => {
    m.uniforms.uTime!.value = arcTime()
    m.uniformsNeedUpdate = true
  }
  return mesh
}
