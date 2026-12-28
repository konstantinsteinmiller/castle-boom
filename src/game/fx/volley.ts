import {
  BackSide, BoxGeometry, BufferAttribute, Color, ConeGeometry, CylinderGeometry, DynamicDrawUsage, FrontSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial,
  SphereGeometry, type BufferGeometry
} from 'three'
import { sceneQuality } from '../engine/quality'

/**
 * ─── A volley of solid things in the air (#253) ──────────────────────────────
 *
 * The Puffer Matriarch's spines (`spikeVolley`), the scrap that rains down in
 * the Lodestone Golem's barrage (`scrapRain`): one geometry, an instance each,
 * so a whole room full is two draws (the thing, and its ink). Each is written
 * once, as it leaves; the shader flies it along its line, drives it into what
 * stops it, lets it quiver there and shrinks it away. What it hits is the
 * sim's (`miniBoss/pufferMatriarch.ts`, `miniBoss/lodestoneGolem.ts`).
 */

/** It stays stuck this long, then shrinks this long (s). */
export const STUCK_S = 0.55
const GONE_S = 0.18
/** A spine's length (m). */
export const SPIKE_LONG = 0.74

const VERT = /* glsl */`
attribute vec4 aFrom; // where it left her, and when
attribute vec4 aWay;  // which way, how fast (m/s)
attribute vec2 aEnd;  // how far it flies (m), its size
attribute vec3 aTint;
attribute float aTail; // the streak behind it: 1 at its far end, 0 at its near one; -1: the thing itself
uniform float uTime;
uniform float uInk;
uniform float uTumble; // how fast it turns over as it flies (rad/s; 0: it flies straight as a dart)
uniform float uLong;   // its length, and its streak's (m)
uniform float uStreak;
varying vec3 vTint;
varying float vLit;
void main() {
  float age = uTime - aFrom.w;
  float fly = aEnd.x / max(aWay.w, 0.01);
  float stuck = age - fly;
  float size = aEnd.y * (age < 0.0 ? 0.0 : 1.0 - smoothstep(${STUCK_S.toFixed(2)}, ${(STUCK_S + GONE_S).toFixed(2)}, stuck)) * smoothstep(0.0, 0.05, age);
  vec3 f = aWay.xyz;
  vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), f) + vec3(1e-5, 0.0, 0.0));
  vec3 u = cross(f, r);
  // It shivers where it struck, about its tip
  float shake = stuck > 0.0 ? sin(stuck * 70.0) * exp(-stuck * 9.0) * 0.22 : 0.0;
  vec3 p = position + normal * uInk * (1.0 - step(0.0, aTail));
  // The streak: as long as it is fast, gone once it stands
  float streak = clamp(min(age, fly) * 9.0, 0.0, 1.0) * (1.0 - smoothstep(0.0, 0.08, stuck));
  vec3 nn = normal;
  if (uTumble > 0.0) {
    // Over and over, each its own way; it lies as it fell
    float a = aFrom.w * 37.0 + uTumble * min(age, fly);
    vec3 axis = normalize(vec3(sin(aFrom.x * 9.0), cos(aFrom.z * 7.0), 0.6));
    if (aTail < 0.0) {
      p = p * cos(a) + cross(axis, p) * sin(a) + axis * dot(axis, p) * (1.0 - cos(a));
      nn = nn * cos(a) + cross(axis, nn) * sin(a) + axis * dot(axis, nn) * (1.0 - cos(a));
    }
  } else p.x += shake * (p.z - uLong * 0.5);
  p.z -= max(aTail, 0.0) * streak * uStreak;
  vec3 at = aFrom.xyz + f * min(aEnd.x, aWay.w * max(0.0, age));
  vec3 n = r * nn.x + u * nn.y + f * nn.z;
  vLit = dot(n, normalize(vec3(0.35, 0.8, 0.5)));
  vTint = aTint;
  vec3 c = at + (r * p.x + u * p.y + f * p.z) * size;
  // (None of them right before the eyes: it would be a flat pane over the view)
  size *= smoothstep(0.35, 0.9, distance((modelMatrix * vec4(at, 1.0)).xyz, cameraPosition));
  gl_Position = size <= 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(c, 1.0);
}
`
const FRAG = /* glsl */`
uniform float uInk;
varying vec3 vTint;
varying float vLit;
void main() {
  vec3 c = uInk > 0.0 ? vec3(0.008, 0.011, 0.026) : vTint * (vLit > 0.45 ? 1.15 : vLit > -0.1 ? 0.88 : 0.62);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}
`

/** What flies: its pieces (+z ahead), a colour to every height of each, and the streak it draws. */
export interface Flyer {
  parts: ReadonlyArray<readonly [BufferGeometry, (z: number) => string]>
  /** How long it is, how wide its streak is at the root, and how long (m), its colour. */
  long: number
  streak: { wide: number; long: number; color: string }
  tumble: number
}

/** A spine: coral, a pale tip, a gold foot. */
export const spine = (): Flyer => {
  const L = SPIKE_LONG
  return {
    long: L, tumble: 0, streak: { wide: 0.075, long: 1.15, color: '#bff0ff' },
    parts: [
      // The shaft in two bands, so its tip shines
      [new ConeGeometry(0.052, L * 0.42, 6).rotateX(Math.PI / 2).translate(0, 0, L * 0.29), () => '#fff0c8'],
      [new ConeGeometry(0.1, L * 0.9, 6).rotateX(Math.PI / 2).translate(0, 0, -L * 0.05), z => (z > 0 ? '#ff9a5a' : '#ff5a3a')],
      [new SphereGeometry(0.105, 6, 4).translate(0, 0, -L * 0.48), () => '#ffc94a']
    ]
  }
}

/** A lump of the Golem's scrap: a crate's corner, a gear and a bar crushed into one. */
export const scrapLump = (): Flyer => ({
  long: 0.9, tumble: 8, streak: { wide: 0.075, long: 1.5, color: '#ffd98a' },
  parts: [
    [new BoxGeometry(0.52, 0.4, 0.46).rotateZ(0.3), () => '#9a5a32'],
    [new CylinderGeometry(0.34, 0.34, 0.14, 8).rotateX(0.9).translate(0.16, 0.14, 0.08), () => '#aab0bc'],
    [new BoxGeometry(0.16, 0.95, 0.16).rotateX(0.7).rotateZ(-0.5), () => '#5a6070'],
    [new BoxGeometry(0.2, 0.2, 0.24).translate(-0.24, 0.2, -0.16), () => '#ff6a78'],
    [new BoxGeometry(0.2, 0.2, 0.24).translate(0.18, -0.24, 0.18), () => '#6aa8ff']
  ]
})

const arrays = (f: Flyer): { pos: number[]; nor: number[]; tint: number[]; tail: number[] } => {
  const out = { pos: [] as number[], nor: [] as number[], tint: [] as number[], tail: [] as number[] }
  const c = new Color()
  const add = (g0: BufferGeometry, hex: (z: number) => string, tail: (z: number) => number): void => {
    const g = g0.index ? g0.toNonIndexed() : g0
    const p = g.attributes.position!
    const n = g.attributes.normal!
    for (let i = 0; i < p.count; i++) {
      out.pos.push(p.getX(i), p.getY(i), p.getZ(i))
      out.nor.push(n.getX(i), n.getY(i), n.getZ(i))
      c.set(hex(p.getZ(i)))
      out.tint.push(c.r, c.g, c.b)
      out.tail.push(tail(p.getZ(i)))
    }
    g0.dispose()
  }
  for (const [g, hex] of f.parts) add(g, hex, () => -1)
  // The streak: a cone its far end is pulled out of
  const z0 = -f.long * 0.5
  add(new ConeGeometry(f.streak.wide, 0.02, 5).rotateX(-Math.PI / 2).translate(0, 0, z0), () => f.streak.color, z => (z < z0 ? 1 : 0))
  return out
}

export class Volley {
  readonly root = new Group()
  private readonly geo = new InstancedBufferGeometry()
  private readonly from: InstancedBufferAttribute
  private readonly way: InstancedBufferAttribute
  private readonly end: InstancedBufferAttribute
  private readonly mats: ShaderMaterial[] = []
  private readonly meshes: Mesh[] = []
  private clock = 0
  private next = 0
  /** When the last of them is gone (on `clock`). */
  private till = -1
  /** Drawn once with nothing to see, so nothing is compiled in the fight. */
  private warm = 2

  /** `max`: at once, what flies plus what is still stuck. */
  constructor(f: Flyer, private readonly max: number) {
    const s = arrays(f)
    this.geo.setAttribute('position', new BufferAttribute(new Float32Array(s.pos), 3))
    this.geo.setAttribute('normal', new BufferAttribute(new Float32Array(s.nor), 3))
    this.geo.setAttribute('aTint', new BufferAttribute(new Float32Array(s.tint), 3))
    this.geo.setAttribute('aTail', new BufferAttribute(new Float32Array(s.tail), 1))
    const of = (n: number): InstancedBufferAttribute => {
      const a = new InstancedBufferAttribute(new Float32Array(this.max * n), n)
      a.setUsage(DynamicDrawUsage)
      return a
    }
    this.from = of(4)
    this.way = of(4)
    this.end = of(2)
    // (Not one of them has left her yet)
    for (let k = 0; k < this.max; k++) this.from.setW(k, 1e6)
    this.geo.setAttribute('aFrom', this.from)
    this.geo.setAttribute('aWay', this.way)
    this.geo.setAttribute('aEnd', this.end)
    this.geo.instanceCount = this.max
    for (const ink of sceneQuality() === 'low' ? [0] : [0, 0.024]) {
      const mat = new ShaderMaterial({ uniforms: { uTime: { value: 0 }, uInk: { value: ink }, uTumble: { value: f.tumble }, uLong: { value: f.long }, uStreak: { value: f.streak.long } }, vertexShader: VERT, fragmentShader: FRAG, side: ink ? BackSide : FrontSide })
      const mesh = new Mesh(this.geo, mat)
      mesh.frustumCulled = false
      this.mats.push(mat)
      this.meshes.push(mesh)
      this.root.add(mesh)
    }
  }

  /** One off from (x, y, z) along the unit way (dx, dy, dz), `far` m at `speed`. */
  launch(x: number, y: number, z: number, dx: number, dy: number, dz: number, far: number, speed: number, size = 1): void {
    const k = this.next
    this.next = (k + 1) % this.max
    this.from.setXYZW(k, x, y, z, this.clock)
    this.way.setXYZW(k, dx, dy, dz, speed)
    this.end.setXY(k, far, size)
    for (const a of [this.from, this.way, this.end]) a.needsUpdate = true
    this.till = Math.max(this.till, this.clock + far / speed + STUCK_S + GONE_S)
  }

  /** Any of them flying or stuck. */
  get active(): boolean {
    return this.clock < this.till
  }

  /** All of them gone. */
  clear(): void {
    if (!this.active) return
    for (let k = 0; k < this.max; k++) this.from.setW(k, 1e6)
    this.from.needsUpdate = true
    this.till = -1
  }

  update(dt: number): void {
    this.clock += dt
    for (const m of this.mats) m.uniforms.uTime!.value = this.clock
    const on = this.active || this.warm > 0
    if (this.warm > 0) this.warm--
    for (const m of this.meshes) m.visible = on
  }

  dispose(): void {
    this.root.removeFromParent()
    this.geo.dispose()
    for (const m of this.mats) m.dispose()
  }
}
