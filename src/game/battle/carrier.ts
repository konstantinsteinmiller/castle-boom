import { Color, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, ShaderMaterial, Vector3, type BufferGeometry, type Fog } from 'three'
import { mulberry32 } from '../world/rng'
import { ROCK, WHEEL, Motion, type Carriage, type Moved } from './carriage'
import { kitMaterial, models } from './kit'
import { GOLD, IRON, OAK, OAK_DARK, OAK_LIGHT, OWN, PLANKS, STEEL, by } from './kitPainted'
import type { LandLook } from './land'
import { crystal } from './magic'
import { Shape, type RGB } from './shape'
import type { Structure } from './structure'

/**
 * ─── What a moving castle stands on, drawn ───────────────────────────────────
 *
 * The battle engine: a floor of oak on axles, great spoked wheels in a row along its front,
 * two iron chimneys. The flying fortress: a piece torn out of the land, grass and all, with
 * lift crystals in iron claws under its edge. Three to five draws, in the kit's own material.
 */
/** So far behind the front stand its chimneys. */
const PIPE = 3.4
const rgb = (c: string, v = 1): RGB => { const k = new Color(c); return [k.r * v, k.g * v, k.b * v] }

/** A ring of planes between two circles about the y axis. */
const tube = (s: Shape, x: number, z: number, y0: number, r0: number, y1: number, r1: number, col: RGB, n = 8): void => {
  for (let k = 0; k < n; k++) {
    const a = k / n * Math.PI * 2, b = (k + 1) / n * Math.PI * 2
    // Light from the front left
    const v = 0.75 + 0.45 * Math.max(0, Math.cos((a + b) / 2 - 2.2))
    const p = (q: number, r: number, y: number): RGB => [x + Math.cos(q) * r, y, z + Math.sin(q) * r]
    s.quad(p(b, r0, y0), p(a, r0, y0), p(a, r1, y1), p(b, r1, y1), by(col, v * 0.8), by(col, v * 1.1))
  }
}

/** The engine's floor, its axles and its chimneys. The castle's foot is y 0. */
const engine = (m: Motion): BufferGeometry => {
  const s = new Shape(), { half, front, back } = m.castle.deck!, mid = (front + back) / 2, deep = front - back
  s.role = OWN
  // The floor lies a hair under the castle's own
  const boards = Math.round(half)
  for (let k = 0; k < boards; k++) {
    const w = half * 2 / boards, x = -half + (k + 0.5) * w, v = 0.86 + 0.24 * ((k * 7) % 5) / 4
    s.quad([x - w / 2, -0.05, front], [x + w / 2, -0.05, front], [x + w / 2, -0.05, back], [x - w / 2, -0.05, back], by(OAK_LIGHT, v), by(OAK_LIGHT, v), PLANKS)
    s.box(x, -0.6, front - 0.25, w - 0.08, 1.02, 0.5, by(OAK_LIGHT, v * 0.9), 'bu')
  }
  for (const e of [-1, 1]) s.box(e * (half - 0.25), -0.6, mid - 0.27, 0.5, 1.02, deep - 0.56, OAK, 'du')
  s.box(0, -0.6, back + 0.25, half * 2 - 1.02, 1.02, 0.5, OAK_DARK, 'fdu')
  s.box(0, -1.4, mid - 0.5, half * 2 - 1.4, 0.5, deep - 2, by(OAK_DARK, 0.7), 'u')
  // Two iron bands along the front, a stud on every other board
  for (const y of [-0.28, -0.92]) s.box(0, y, front + 0.05, half * 2 + 0.1, 0.2, 0.16, by(IRON, 1.7), 'b')
  for (let k = 1; k < boards; k += 2) s.box(-half + (k + 0.5) * half * 2 / boards, -0.6, front + 0.09, 0.26, 0.26, 0.2, by(STEEL, 1.1), 'b')
  for (const d of m.drives) {
    s.box(d.x, d.y, mid, 0.62, 0.62, deep + 0.4, OAK_DARK, 'fb')
    s.box(d.x, (d.y - 1.1) / 2, front - 1.2, 0.8, -d.y - 0.6, 0.9, OAK, 'ud')
  }
  // Its chimneys, beside the outer towers
  for (const e of [-1, 1]) {
    const x = e * (half - 0.8), z = front - PIPE
    tube(s, x, z, 0, 0.85, 1.2, 0.8, by(IRON, 1.5))
    tube(s, x, z, 1.2, 0.62, 8.6, 0.56, by(IRON, 1.9))
    tube(s, x, z, 8.6, 0.6, 9.5, 0.95, by(GOLD, 0.8))
    tube(s, x, z, 9.5, 0.95, 9.1, 0.4, by(IRON, 0.4))
  }
  return s.build(models.painted)
}

/** One great wheel about its own middle, its face to the front (+z). */
const wheel = (): BufferGeometry => {
  const s = new Shape(), n = 16, w = 0.32
  s.role = OWN
  const p = (a: number, r: number, z: number): RGB => [Math.cos(a) * r, Math.sin(a) * r, z]
  for (let k = 0; k < n; k++) {
    const a = k / n * Math.PI * 2, b = (k + 1) / n * Math.PI * 2, v = 0.88 + 0.2 * (k % 2), rim = by(IRON, 1.5 * v), oak = by(OAK_LIGHT, v)
    s.quad(p(a, WHEEL, w), p(a, WHEEL, -w), p(b, WHEEL, -w), p(b, WHEEL, w), rim)
    s.quad(p(a, WHEEL * 0.92, w), p(a, WHEEL, w), p(b, WHEEL, w), p(b, WHEEL * 0.92, w), by(IRON, 2.3 * v))
    s.quad(p(a, WHEEL * 0.72, w + 0.05), p(a, WHEEL * 0.92, w + 0.05), p(b, WHEEL * 0.92, w + 0.05), p(b, WHEEL * 0.72, w + 0.05), oak)
    s.quad(p(b, WHEEL * 0.72, w + 0.05), p(b, WHEEL * 0.72, -w), p(a, WHEEL * 0.72, -w), p(a, WHEEL * 0.72, w + 0.05), by(OAK_DARK, v))
  }
  for (let k = 0; k < 4; k++) s.box(0, 0, 0.02 + k * 0.012, WHEEL * 1.5, 0.36, 0.34, by(OAK, 1.25 + 0.1 * k), 'blr', k * Math.PI / 4)
  for (let k = 0; k < 8; k++) {
    const a = k / 8 * Math.PI * 2, b = (k + 1) / 8 * Math.PI * 2
    s.quad(p(a, 0.72, 0.3), p(a, 0.62, 0.62), p(b, 0.62, 0.62), p(b, 0.72, 0.3), by(IRON, 2))
    s.quad(p(a, 0.62, 0.62), [0, 0, 0.95], [0, 0, 0.95], p(b, 0.62, 0.62), by(GOLD, 0.9 + 0.15 * (k % 2)))
  }
  return s.build(models.painted)
}

/** The rock a flying castle stands on: the land's own ground on top, narrower and narrower below. */
const rock = (m: Motion, look: LandLook, whole: boolean): BufferGeometry => {
  const s = new Shape(), { half, front, back } = m.castle.deck!, mid = (front + back) / 2, rng = mulberry32(m.castle.wide * 31 + 7), n = 30
  s.role = OWN
  const deep = (front - back) / 2
  // A rounded square, never inside the castle's own foot
  const edge = Array.from({ length: n }, (_, k) => {
    const a = k / n * Math.PI * 2, c = Math.cos(a), d = Math.sin(a), f = 1 / Math.pow(Math.pow(Math.abs(c), 8) + Math.pow(Math.abs(d), 8), 1 / 8)
    return [c * f * half * (1 + rng() * 0.05), d * f * deep * (1 + rng() * 0.05)] as const
  })
  const rows = whole ? [[0, 1], [-0.9, 1.02], [-2.2, 0.86], [-3.9, 0.6], [-ROCK, 0.16]] as const : [[0, 1], [-1.3, 1.02]] as const
  const ring = rows.map(([y, w], q) => edge.map(([x, z]) => {
    const f = w * (q > 1 ? 0.86 + rng() * 0.28 : 1)
    return [x * f, y + (q > 1 ? (rng() - 0.5) * 1.3 : -0.05), mid + z * f] as RGB
  }))
  const grass = rgb(look.ground, 0.78), dark = rgb(look.groundDark, 0.7), stone = rgb(look.rock, 0.62), low = rgb(look.rock, 0.34)
  for (let k = 0; k < n; k++) {
    const e = (k + 1) % n, top = ring[0]!
    s.quad([0, -0.05, mid], top[e]!, top[k]!, top[k]!, grass)
    for (let q = 0; q < rows.length - 1; q++) {
      const v = 0.82 + rng() * 0.3, col = q === 0 ? dark : stone
      s.quad(ring[q + 1]![e]!, ring[q + 1]![k]!, ring[q]![k]!, ring[q]![e]!, by(q > 1 ? low : col, v), by(col, v * 1.1))
    }
    if (whole) s.quad([0, -ROCK - 0.8, mid], ring[rows.length - 1]![k]!, ring[rows.length - 1]![e]!, ring[rows.length - 1]![e]!, low)
  }
  if (whole) for (const d of m.drives) {
    // The claw that holds a crystal: an arm from the edge, two fingers
    s.box(d.x, -0.55, front + 0.1, 1.5, 0.7, 0.8, by(IRON, 1.6), 'b')
    s.box(d.x, -1.0, front + 0.3, 0.5, 0.5, 0.5, by(GOLD, 0.8), 'b')
    for (const e of [-1, 1]) {
      s.box(d.x + e * 1.05, -1.35, front + 0.3, 0.3, 1.5, 0.36, by(IRON, 1.9), '', e * 0.62)
      s.box(d.x + e * 1.32, -2.6, front + 0.3, 0.26, 1.4, 0.32, by(IRON, 1.6), '', -e * 0.28)
    }
  }
  return s.build(models.painted)
}

const CYAN = new Color('#3fd8ff'), HOT = new Color('#ff7a4a')
const v1 = new Vector3(), s1 = new Vector3(), q1 = new Quaternion(), m1 = new Matrix4(), tint = new Color()
const Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1)

export class Carrier extends Motion {
  /** Goes with the castle. */
  readonly root = new Group()
  /** Lies on the ground: the shade under it, the ruts of its wheels. */
  readonly ground = new Group()
  private readonly turning: InstancedMesh
  private readonly base: Mesh
  private readonly after: Mesh | null = null
  private readonly shade: Mesh<PlaneGeometry, ShaderMaterial>
  private readonly made: { dispose(): void }[] = []
  private readonly rows: number
  private turn = 0

  constructor(kind: Carriage, castle: Structure, hp: number, look: LandLook, fog: Fog, weak: boolean) {
    super(kind, castle, hp)
    const mat = kitMaterial(weak), n = this.drives.length, { half, front, back } = castle.deck!, rolls = kind === 'rolls'
    const geo = rolls ? engine(this) : rock(this, look, true)
    this.base = new Mesh(geo, mat)
    this.base.name = 'carrier'
    this.root.add(this.base)
    this.made.push(geo)
    this.rows = rolls && !weak ? 2 : 1
    if (rolls) {
      const g = wheel()
      this.turning = new InstancedMesh(g, mat, n * this.rows)
      this.made.push(g)
    } else {
      const s = new Shape()
      crystal(s, 0, 0, 0, [0, 1, 0], 0.95, 1.9)
      crystal(s, 0, 0, 0, [0, -1, 0], 0.95, 2.3)
      const g = s.build(), shine = g.getAttribute('color')
      // (No sun falls on what glows: its planes are told apart by their paint.)
      for (let k = 0; k < shine.count * 3; k++) shine.array[k] = Math.pow(shine.array[k]!, 4.5) * (1 + 0.35 * (Math.floor(k / 12) % 2))
      const glow = new MeshBasicMaterial({ vertexColors: true })
      this.turning = new InstancedMesh(g, glow, n)
      this.made.push(g, glow)
      const flat = rock(this, look, false)
      this.after = new Mesh(flat, mat)
      this.after.visible = false
      this.after.name = 'carrier'
      this.root.add(this.after)
      this.made.push(flat)
    }
    this.turning.name = 'drives'
    this.turning.frustumCulled = false
    for (let k = 0; k < this.turning.count; k++) this.turning.setColorAt(k, CLOTHED)
    this.root.add(this.turning)
    for (const m of [this.base, this.turning]) m.castShadow = m.receiveShadow = true

    // Decals: over the ground, never in its plane, and they hide nothing
    const flat = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 } as const
    const wide = half * 2 + (rolls ? this.way.aside * 2 + 5 : 3), deep = rolls ? 2.6 : front - back + 3
    const plane = new PlaneGeometry(wide, deep).rotateX(-Math.PI / 2)
    const paint = new ShaderMaterial({
      ...flat,
      uniforms: { uColor: { value: rolls ? new Color(look.road).multiplyScalar(0.42) : new Color('#1c2440') }, uShow: { value: rolls ? 0.75 : 0.42 }, uFog: { value: fog.color }, uSize: { value: [wide, deep] } },
      vertexShader: 'varying vec2 vP; varying float vD; uniform vec2 uSize; void main() { vP = (uv - 0.5) * uSize; vec4 mv = modelViewMatrix * vec4(position, 1.0); vD = -mv.z; gl_Position = projectionMatrix * mv; }',
      fragmentShader: /* glsl */`
        varying vec2 vP; varying float vD; uniform vec2 uSize; uniform vec3 uColor, uFog; uniform float uShow;
        void main() {
          vec2 e = uSize * 0.5 - abs(vP);
          ${rolls
    ? 'float a = smoothstep(0.0, 3.0, e.x) * smoothstep(0.0, 0.5, e.y) * (0.6 + 0.4 * step(0.45, fract(vP.x * 0.9 + 0.12 * sin(vP.y * 5.0))));'
    : 'float a = smoothstep(0.0, 5.0, e.x) * smoothstep(0.0, 5.0, e.y);'}
          gl_FragColor = vec4(mix(uColor, uFog, smoothstep(130.0, 470.0, vD)), a * uShow);
          #include <colorspace_fragment>
        }`
    })
    this.shade = new Mesh(plane, paint)
    this.shade.position.set(0, 0.04, rolls ? this.drives[0]!.z : (front + back) / 2)
    this.shade.name = 'carrier-ground'
    this.ground.add(this.shade)
    this.made.push(plane, paint)
    this.draw(0)
  }

  override step(dt: number, goes: boolean): Moved {
    const out = super.step(dt, goes)
    this.turn -= out.dx / WHEEL
    return out
  }

  /** Every picture: where it is, its wheels turned, its crystals turning. */
  draw(time: number): void {
    const { castle, kind, state } = this, rolls = kind === 'rolls'
    this.root.position.set(castle.x, castle.y, 0)
    if (!rolls) {
      this.shade.position.x = castle.x
      this.shade.material.uniforms.uShow!.value = state === 'down' ? 0.6 : 0.42
      this.base.visible = state !== 'down'
      this.after!.visible = state === 'down'
    }
    const n = this.drives.length
    this.drives.forEach((d, k) => {
      // (Down on the ground nothing of them is left.)
      const on = d.hp > 0 && state !== 'down', hurt = 1 - d.hp / d.max
      for (let row = 0; row < this.rows; row++) {
        const back = row === 1
        if (rolls) {
          q1.setFromAxisAngle(Z, this.turn + k * 0.7 + (hurt > 0 ? Math.sin(time * 9) * 0.05 : 0))
          v1.set(d.x, d.y, back ? castle.deck!.back - 0.1 : d.z)
        } else {
          q1.setFromAxisAngle(Y, time * (0.9 + 2 * hurt) + k)
          v1.set(d.x, d.y + Math.sin(time * 2 + k) * 0.12, d.z)
        }
        this.turning.setMatrixAt(row * n + k, m1.compose(v1, q1, s1.setScalar(on ? 1 : 0)))
      }
      if (!rolls) this.turning.setColorAt(k, tint.copy(CYAN).lerp(HOT, hurt * 0.85).multiplyScalar(hurt > 0 ? 0.85 + 0.25 * Math.sin(time * 13 + k) : 1))
    })
    this.turning.instanceMatrix.needsUpdate = true
    if (!rolls) this.turning.instanceColor!.needsUpdate = true
  }

  /** The mouths of its chimneys (world). */
  smokes(k: number, out: Vector3): Vector3 {
    const { half, front } = this.castle.deck!
    return out.set(this.castle.x + (k % 2 ? 1 : -1) * (half - 0.8), this.castle.y + 9.7, front - PIPE)
  }

  dispose(): void { this.turning.dispose(); for (const m of this.made) m.dispose() }
}
const CLOTHED = new Color('#ffffff')
