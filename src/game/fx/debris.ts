import { BackSide, BufferAttribute, BufferGeometry, Color, DoubleSide, FrontSide, Group, Mesh, ShaderMaterial, type IUniform } from 'three'
import { arcTime } from './arcs'

/**
 * ─── Solid pieces thrown about (scrap, rock) ─────────────────────────────────
 *
 * What the Scrapyard Master's scrap (`scrapWave.ts`) and the Drill Master's
 * broken ground (`drillWave.ts`) share: many small solid pieces in ONE
 * geometry that never changes, each placed, sized and turned by the vertex
 * shader and inked like the rest of the game; the roll of dust along a wave's
 * front; and bursts of them. Nothing is uploaded per frame.
 */

/** How long a burst lies about (s). */
export const BURST_S = 0.95

/** Fixed noise: the same debris every time. */
export const noise = (seed: number) => (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }

export type Chunk = Array<[geo: BufferGeometry, color: string]>
export const at = (g: BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): BufferGeometry => g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z)

/** Pieces in one geometry: each its own `aFoot` (what the shader needs to place it) and
 *  size; it turns about `axis` at `rate` (or any way, at any). */
export const pieces = (list: ReadonlyArray<{ foot: readonly [number, number, number, number]; size: number; axis?: readonly [number, number, number]; rate?: number }>, seed: number, make: (k: number, rnd: () => number) => Chunk): BufferGeometry => {
  const rnd = noise(seed)
  const pos: number[] = []
  const nor: number[] = []
  const col: number[] = []
  const foot: number[] = []
  const spin: number[] = []
  const c = new Color()
  list.forEach((q, k) => {
    // (which way it tumbles, and how fast)
    const s = [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]
    const l = Math.hypot(s[0]!, s[1]!, s[2]!) || 1
    const free = (rnd() < 0.5 ? -1 : 1) * (0.6 + rnd())
    const [ax, ay, az] = q.axis ?? [s[0]! / l, s[1]! / l, s[2]! / l]
    const rate = q.rate ?? free
    for (const [g0, hex] of make(k, rnd)) {
      const g = g0.index ? g0.toNonIndexed() : g0
      g.computeVertexNormals()
      c.set(hex)
      const p = g.attributes.position!
      const n = g.attributes.normal!
      for (let i = 0; i < p.count; i++) {
        pos.push(p.getX(i) * q.size, p.getY(i) * q.size, p.getZ(i) * q.size)
        nor.push(n.getX(i), n.getY(i), n.getZ(i))
        col.push(c.r, c.g, c.b)
        foot.push(...q.foot)
        spin.push(ax, ay, az, rate)
      }
    }
  })
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3))
  g.setAttribute('aTint', new BufferAttribute(new Float32Array(col), 3))
  g.setAttribute('aFoot', new BufferAttribute(new Float32Array(foot), 4))
  g.setAttribute('aSpin', new BufferAttribute(new Float32Array(spin), 4))
  return g
}

// ─── Shaders ─────────────────────────────────────────────────────────────────

/** `place` gives the piece's middle, its size (0: not there) and its turn. */
export const vert = (place: string): string => /* glsl */`
attribute vec3 aTint;
attribute vec4 aFoot;
attribute vec4 aSpin;
uniform float uInk;
varying vec3 vTint;
varying float vLit;
vec3 turned(vec3 v, float a) {
  vec3 k = aSpin.xyz;
  return v * cos(a) + cross(k, v) * sin(a) + k * dot(k, v) * (1.0 - cos(a));
}
${place}
void main() {
  vec3 c;
  float size;
  float turn;
  place(c, size, turn);
  // (The ink is the same piece, a little larger, seen from inside)
  vec3 p = position + normalize(position + vec3(1e-5)) * uInk;
  vTint = aTint;
  vLit = dot(turned(normal, turn), normalize(vec3(0.35, 0.8, 0.5)));
  gl_Position = size <= 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(c + turned(p, turn) * size, 1.0);
}
`
const BURST_VERT = vert(/* glsl */`
uniform float uAge; // s since it burst
uniform float uTall; // how high over the floor
uniform float uSize;
// aFoot: the way it flies (m/s), a random
void place(out vec3 c, out float size, out float turn) {
  float k = sqrt(uSize);
  vec3 v = aFoot.xyz * k;
  // (g 12) down to the floor, there it lies
  float low = 0.07 * uSize;
  float land = (v.y + sqrt(v.y * v.y + 24.0 * max(0.0, uTall - low))) / 12.0;
  float t = min(uAge, land);
  float slide = min(1.0, max(0.0, uAge - land) * 4.0);
  c = vec3(v.x, 0.0, v.z) * (t + 0.12 * slide * (2.0 - slide));
  c.y = max(low, uTall + v.y * t - 6.0 * t * t);
  size = uAge < 0.0 ? 0.0 : uSize * (1.0 - smoothstep(${(BURST_S * 0.72).toFixed(2)}, ${BURST_S.toFixed(2)}, uAge));
  // (None of them right before the eyes: it would be a flat pane over the view)
  size *= smoothstep(0.5, 1.8, distance((modelMatrix * vec4(c, 1.0)).xyz, cameraPosition));
  turn = aFoot.w * 40.0 + aSpin.w * 9.0 * t;
}`)
const FRAG = /* glsl */`
uniform float uInk;
varying vec3 vTint;
varying float vLit;
void main() {
  vec3 c = uInk > 0.0 ? vec3(0.008, 0.011, 0.026) : vTint * (vLit > 0.45 ? 1.12 : vLit > -0.1 ? 0.80 : 0.52);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}
`
export const debrisMaterial = (vertexShader: string, uniforms: Record<string, IUniform>, ink: number): ShaderMaterial => new ShaderMaterial({
  uniforms: { ...uniforms, uInk: { value: ink } }, vertexShader, fragmentShader: FRAG, side: ink > 0 ? BackSide : FrontSide
})
export const INK = 0.024

// The roll of dust along the front: it says where the ring hits
const DUST_VERT = /* glsl */`
uniform float uFront;
uniform float uReach;
uniform float uWake;
attribute vec2 aCut; // round it, over it (0 its foot in front … 1 its foot behind)
varying vec2 vAt;
varying float vOn;
void main() {
  float a = aCut.x * 6.2831853;
  float r = min(uFront, uReach);
  vOn = uFront < 0.0 ? 0.0 : smoothstep(0.2, 1.2, r) * (1.0 - smoothstep(0.0, uWake * 0.35, uFront - uReach));
  float b = aCut.y * 3.14159;
  float tall = 0.52 + 0.14 * sin(a * 9.0 + uFront * 2.0) + 0.08 * sin(a * 23.0 - uFront * 3.0);
  float d = max(0.02, r - 0.45 + cos(b) * 0.55);
  vAt = vec2(aCut.x, aCut.y);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(sin(a) * d, 0.05 + sin(b) * tall * vOn, cos(a) * d, 1.0);
}
`
const DUST_FRAG = /* glsl */`
uniform float uTime;
varying vec2 vAt;
varying float vOn;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  // (closed on itself every 60 round)
  float a = mod(i.x, 60.0);
  float b = mod(i.x + 1.0, 60.0);
  return mix(mix(hash(vec2(a, i.y)), hash(vec2(b, i.y)), f.x), mix(hash(vec2(a, i.y + 1.0)), hash(vec2(b, i.y + 1.0)), f.x), f.y);
}
void main() {
  float n = noise(vec2(vAt.x * 60.0, vAt.y * 4.0 + uTime * 3.0));
  vec3 c = mix(vec3(0.44, 0.36, 0.29), vec3(0.78, 0.69, 0.57), smoothstep(0.3, 0.7, n + 0.35 * sin(vAt.y * 3.14159) - 0.15));
  gl_FragColor = vec4(c, vOn * smoothstep(0.0, 0.16, vAt.y) * (1.0 - smoothstep(0.55, 1.0, vAt.y)) * (0.12 + 0.75 * smoothstep(0.2, 0.75, n)));
}
`
const dustGeometry = (round: number): BufferGeometry => {
  const over = 5
  const cut: number[] = []
  const idx: number[] = []
  for (let i = 0; i <= round; i++) {
    for (let j = 0; j <= over; j++) cut.push(i / round, j / over)
    if (i === round) break
    for (let j = 0; j < over; j++) {
      const a = i * (over + 1) + j
      idx.push(a, a + over + 1, a + 1, a + 1, a + over + 1, a + over + 2)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array((cut.length / 2) * 3), 3))
  g.setAttribute('aCut', new BufferAttribute(new Float32Array(cut), 2))
  g.setIndex(idx)
  return g
}

/** The mesh of that roll; its material (`name` 'dust') has a wave's uniforms. */
export const dustRoll = (low: boolean) => {
  const geo = dustGeometry(low ? 40 : 72)
  return {
    material: (uniforms: Record<string, IUniform>): ShaderMaterial => new ShaderMaterial({ name: 'dust', uniforms: { ...uniforms, uTime: { value: 0 } }, vertexShader: DUST_VERT, fragmentShader: DUST_FRAG, transparent: true, depthWrite: false, side: DoubleSide }),
    mesh: (m: ShaderMaterial): Mesh => {
      const mesh = new Mesh(geo, m)
      mesh.renderOrder = 5
      mesh.onBeforeRender = () => { m.uniforms.uTime!.value = arcTime(); m.uniformsNeedUpdate = true }
      return mesh
    }
  }
}

/** A set of pieces drawn solid, and once more for its ink (not on a weak device). */
export const solid = (geo: BufferGeometry, vertex: string, uniforms: Record<string, IUniform>, low: boolean): Group => {
  const g = new Group()
  for (const ink of low ? [0] : [0, INK]) {
    const m = new Mesh(geo, debrisMaterial(vertex, uniforms, ink))
    m.frustumCulled = false
    g.add(m)
  }
  g.visible = false
  return g
}

/** Something breaks: its pieces fly, fall, slide a little and are gone. `bits`:
 *  each one's `aFoot` is the way it flies (m/s) and a random. */
export class Bursts {
  private readonly pool: Array<{ root: Group; age: IUniform<number>; tall: IUniform<number>; size: IUniform<number> }> = []

  constructor(bits: BufferGeometry, low: boolean, parent: Group, n: number) {
    for (let k = 0; k < n; k++) {
      const b = { age: { value: -1 }, tall: { value: 0 }, size: { value: 1 } }
      const root = solid(bits, BURST_VERT, { uAge: b.age, uTall: b.tall, uSize: b.size }, low)
      this.pool.push({ root, ...b })
      parent.add(root)
    }
  }

  /** At (x, y, z), over a floor at `floor`. */
  burst(x: number, y: number, z: number, size = 1, floor = 0): void {
    const b = this.pool.find(q => q.age.value < 0) ?? this.pool.reduce((p, q) => (q.age.value > p.age.value ? q : p))
    b.root.position.set(x, floor, z)
    // (No two alike)
    b.root.rotation.y = Math.random() * Math.PI * 2
    b.age.value = 0
    b.tall.value = Math.max(0, y - floor)
    b.size.value = size
    b.root.visible = true
  }

  /** How many lie about now. */
  get active(): number {
    return this.pool.filter(b => b.age.value >= 0).length
  }

  update(dt: number): void {
    for (const b of this.pool) {
      if (b.age.value < 0) continue
      b.age.value += dt
      if (b.age.value > BURST_S) {
        b.age.value = -1
        b.root.visible = false
      }
    }
  }
}

/** The ways `n` pieces fly out of a burst (m/s), and their sizes. */
export const flights = (n: number, rnd: () => number): Array<{ foot: readonly [number, number, number, number]; size: number }> => Array.from({ length: n }, (_, k) => {
  const a = k * 2.39996
  const v = 1.6 + rnd() * 2.6
  return { foot: [Math.sin(a) * v, 2.2 + rnd() * 3.4, Math.cos(a) * v, rnd()] as const, size: 0.2 + rnd() * 0.24 }
})
