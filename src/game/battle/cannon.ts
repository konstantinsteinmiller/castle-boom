import { BufferAttribute, BufferGeometry, Group, LatheGeometry, Mesh, MeshLambertMaterial, SphereGeometry, Vector2, Vector3 } from 'three'
import { Shape } from './shape'

/**
 * ─── The guns ────────────────────────────────────────────────────────────────
 * A fat iron barrel with a thick lip on a wooden carriage. The barrel's way at
 * rest is -z; it tips on its trunnions and runs back when it fires.
 */

let iron: MeshLambertMaterial | null = null
const paint = (): MeshLambertMaterial => iron ??= new MeshLambertMaterial({ vertexColors: true })

/** Round about its way, painted: light along the top, dark below. */
const lathe = (): BufferGeometry => {
  // (radius, along): from the knob behind the breech to the bore
  const p = [
    [0, 1.32], [0.17, 1.28], [0.22, 1.16], [0.15, 1.04], [0.3, 0.98], [0.62, 0.84], [0.72, 0.6], [0.78, 0.58], [0.78, 0.36], [0.7, 0.34],
    [0.66, -0.5], [0.72, -0.52], [0.72, -0.72], [0.62, -0.74], [0.54, -2.2], [0.6, -2.22], [0.6, -2.38], [0.52, -2.4], [0.54, -2.7], [0.72, -2.94], [0.77, -3.06], [0.77, -3.3], [0.7, -3.4],
    [0.46, -3.4], [0.44, -3.2], [0.42, -2.4], [0, -2.4]
  ].map(([r, z]) => new Vector2(r, z))
  const g = new LatheGeometry(p, 20)
  const n = g.getAttribute('position').count
  const col = new Float32Array(n * 3)
  const pos = g.getAttribute('position')
  for (let k = 0; k < n; k++) {
    const row = k % p.length
    const r = Math.hypot(pos.getX(k), pos.getZ(k)) || 1
    // Turned onto its side below: what is -z now will be up
    const up = -pos.getZ(k) / r
    const inside = row >= 23
    const band = [6, 7, 8, 9, 11, 12, 15, 16, 19, 20, 21, 22].includes(row)
    const v = inside ? 0.12 : (band ? 0.92 : 0.66) * (0.72 + 0.42 * Math.max(0, up) + 0.25 * Math.max(0, 1 - Math.abs(up - 0.55) * 5))
    col[k * 3] = 0.12 * v; col[k * 3 + 1] = 0.137 * v; col[k * 3 + 2] = 0.215 * v
  }
  g.setAttribute('color', new BufferAttribute(col, 3))
  // (The outline runs from back to front, which turns every face inwards: out with them.)
  const idx = g.index!, nor = g.getAttribute('normal')
  for (let k = 0; k < idx.count; k += 3) { const q = idx.getX(k); idx.setX(k, idx.getX(k + 1)); idx.setX(k + 1, q) }
  for (let k = 0; k < n; k++) nor.setXYZ(k, -nor.getX(k), -nor.getY(k), -nor.getZ(k))
  // Lathe turns about y: lay it along z
  g.rotateX(Math.PI / 2)
  return g
}

const wheel = (s: Shape, x: number, y: number, z: number, r: number): void => {
  const n = 12, w = 0.22
  const p = (a: number, q: number, o: number) => [x + o, y + Math.sin(a) * q, z + Math.cos(a) * q] as const
  for (let k = 0; k < n; k++) {
    const a = k / n * Math.PI * 2, b = (k + 1) / n * Math.PI * 2
    const v = 0.9 + 0.1 * (k % 2)
    const rim = [0.13 * v, 0.13 * v, 0.17 * v] as const, wood = [0.36 * v, 0.2 * v, 0.1 * v] as const
    s.quad(p(a, r, w), p(b, r, w), p(b, r, -w), p(a, r, -w), rim)
    for (const o of [w, -w]) {
      const f = o > 0
      const q = [p(a, r * 0.72, o), p(a, r, o), p(b, r, o), p(b, r * 0.72, o)] as const
      if (f) s.quad(q[3], q[2], q[1], q[0], wood); else s.quad(q[0], q[1], q[2], q[3], wood)
    }
    s.quad(p(b, r * 0.72, w), p(a, r * 0.72, w), p(a, r * 0.72, -w), p(b, r * 0.72, -w), [0.2, 0.11, 0.06])
  }
  for (let k = 0; k < 3; k++) {
    const a = k * Math.PI / 3 + 0.2
    // Spokes: thin boxes through the hub
    const c = Math.cos(a), d = Math.sin(a), l = r * 0.76, t = 0.09
    const q = (u: number, h: number, o: number) => [x + o, y + d * u + c * h, z + c * u - d * h] as const
    for (const o of [0.1, -0.1]) {
      const e = [q(-l, -t, o), q(l, -t, o), q(l, t, o), q(-l, t, o)] as const
      if (o < 0) s.quad(e[0], e[1], e[2], e[3], [0.42, 0.25, 0.13]); else s.quad(e[3], e[2], e[1], e[0], [0.42, 0.25, 0.13])
    }
    s.quad(q(-l, t, -0.1), q(l, t, -0.1), q(l, t, 0.1), q(-l, t, 0.1), [0.46, 0.28, 0.15])
    s.quad(q(-l, -t, 0.1), q(l, -t, 0.1), q(l, -t, -0.1), q(-l, -t, -0.1), [0.3, 0.17, 0.09])
  }
  s.box(x, y, z, w * 2 + 0.16, 0.36, 0.36, [0.16, 0.16, 0.21])
}

const carriage = (): BufferGeometry => {
  const s = new Shape()
  const wood = [0.42, 0.24, 0.12] as const
  for (const x of [-0.92, 0.92]) {
    s.box(x, -0.5, 0.5, 0.26, 0.66, 2.7, wood)
    s.box(x, -0.06, -0.1, 0.3, 0.44, 0.9, [0.48, 0.28, 0.14])
  }
  s.box(0, -0.7, 1.5, 1.56, 0.3, 0.4, wood)
  s.box(0, -0.7, -0.5, 2.7, 0.26, 0.3, [0.3, 0.17, 0.09])
  return s.build()
}

/** Both wheels on their axle, which is the middle of it all: they turn as one. */
const WHEEL = 0.92
const AXLE = [0, -0.66, -0.5] as const
const wheels = (): BufferGeometry => {
  const s = new Shape()
  for (const x of [-1.36, 1.36]) wheel(s, x, 0, 0, WHEEL)
  return s.build()
}

let parts: { barrel: BufferGeometry; carriage: BufferGeometry; wheels: BufferGeometry; ball: BufferGeometry } | null = null
const geos = () => parts ??= { barrel: lathe(), carriage: carriage(), wheels: wheels(), ball: new SphereGeometry(1, 16, 12) }
/** Trunnions over the ground the wheels stand on. */
export const TRUNNION = 1.58
const MUZZLE = 3.4

export class Cannon {
  readonly root = Object.assign(new Group(), { userData: { cannon: true } })
  private readonly turn = new Group()
  private readonly tip = new Group()
  private readonly axle: Mesh
  private back = 0
  private backV = 0
  yaw = 0
  pitch = 0.05

  constructor(readonly scale = 1) {
    const g = geos()
    const barrel = new Mesh(g.barrel, paint()), cart = new Mesh(g.carriage, paint())
    barrel.castShadow = cart.castShadow = true
    barrel.receiveShadow = cart.receiveShadow = true
    this.tip.add(barrel)
    this.tip.position.y = cart.position.y = TRUNNION
    this.axle = new Mesh(g.wheels, paint())
    this.axle.castShadow = this.axle.receiveShadow = true
    this.axle.position.set(AXLE[0], TRUNNION + AXLE[1], AXLE[2])
    this.turn.add(this.tip, cart, this.axle)
    this.root.add(this.turn)
    this.root.scale.setScalar(scale)
    this.update(0)
  }

  kick(v = 9): void { this.backV += v }

  update(dt: number): void {
    // Runs back at the shot, rolls home slowly
    this.backV += (-90 * this.back - 13 * this.backV) * dt
    this.back = Math.max(0, this.back + this.backV * dt)
    this.turn.rotation.y = this.yaw
    this.turn.position.set(Math.sin(this.yaw) * this.back, 0, Math.cos(this.yaw) * this.back)
    this.tip.rotation.x = this.pitch + this.back * 0.12
    // The wheels roll with it: backwards under the shot, forwards on the way home
    this.axle.rotation.x = this.back / WHEEL
  }

  /** The bore's mouth, and the way out of it, in the world. */
  muzzle(at: Vector3, way: Vector3): void {
    this.tip.updateWorldMatrix(true, false)
    at.set(0, 0, -MUZZLE).applyMatrix4(this.tip.matrixWorld)
    way.set(0, 0, -1).transformDirection(this.tip.matrixWorld)
  }
}

const pedestal = (): BufferGeometry => {
  // A post on a cross of beams, an iron fork on its head
  const s = new Shape()
  const wood = [0.42, 0.24, 0.12] as const, iron2 = [0.17, 0.18, 0.25] as const
  s.box(0, 0.1, 0, 1.5, 0.2, 0.3, wood, 'd'); s.box(0, 0.12, 0, 0.3, 0.2, 1.5, wood, 'd')
  s.box(0, 0.75, 0, 0.32, 1.2, 0.32, [0.48, 0.28, 0.14], 'd')
  for (const e of [-1, 1]) s.box(e * 0.33, 0.42, 0, 0.66, 0.14, 0.16, wood, '', e * -0.8)
  s.box(0, 1.4, 0, 0.44, 0.16, 0.44, iron2)
  return s.build()
}
const fork = (): BufferGeometry => {
  const s = new Shape()
  s.box(0, -0.32, 0, 0.86, 0.14, 0.3, [0.2, 0.21, 0.29])
  for (const x of [-0.4, 0.4]) s.box(x, -0.02, 0, 0.12, 0.6, 0.26, [0.22, 0.23, 0.32])
  return s.build()
}
let small: { post: BufferGeometry; fork: BufferGeometry } | null = null
const SWIVEL = 0.46
/** Seconds between two shots of a small gun. */
export const RELOAD = 1.7

/**
 * A small gun on the battlements that shoots enemy shots out of the air. It is
 * loaded through its mouth: while it is, it stands on end, and it comes down on
 * its fork the moment it is ready again.
 */
export class Swivel {
  readonly root = Object.assign(new Group(), { userData: { cannon: true } })
  private readonly turn = new Group()
  private readonly tip = new Group()
  private back = 0
  private backV = 0
  private yaw = 0
  private pitch = 0.2
  private aimYaw = 0
  private aimPitch = 0.25
  /** Seconds until it can fire again, and until the ice lets go of it. */
  wait = 0
  frozen = 0

  constructor() {
    const g = geos()
    small ??= { post: pedestal(), fork: fork() }
    const post = new Mesh(small.post, paint()), yoke = new Mesh(small.fork, paint()), barrel = new Mesh(g.barrel, paint())
    barrel.scale.setScalar(SWIVEL)
    for (const m of [post, yoke, barrel]) { m.castShadow = true; m.receiveShadow = true }
    this.tip.add(barrel)
    this.turn.position.y = 1.85
    this.turn.add(this.tip, yoke)
    this.root.add(post, this.turn)
    this.update(0)
  }

  get ready(): boolean { return this.wait <= 0 && this.frozen <= 0 }

  /** Towards a point, at once: it has no time to swing round. */
  fireAt(to: Vector3, from: Vector3): void {
    this.aimYaw = this.yaw = Math.atan2(-(to.x - from.x), -(to.z - from.z))
    this.aimPitch = this.pitch = Math.atan2(to.y - from.y, Math.hypot(to.x - from.x, to.z - from.z))
    this.backV += 9
    this.wait = RELOAD
    this.update(0)
  }

  update(dt: number): void {
    // (Ice holds the hands that load it too.)
    if (this.frozen > 0) this.frozen -= dt; else if (this.wait > 0) this.wait = Math.max(0, this.wait - dt)
    this.backV += (-110 * this.back - 12 * this.backV) * dt
    this.back = Math.max(0, this.back + this.backV * dt)
    const loading = this.wait > 0 && this.wait < RELOAD - 0.22
    const to = loading ? 1.32 : this.aimPitch
    if (this.frozen <= 0) this.pitch += (to - this.pitch) * Math.min(1, dt * (loading ? 11 : 16))
    if (this.wait <= 0) { this.aimYaw *= Math.exp(-1.5 * dt); this.aimPitch += (0.25 - this.aimPitch) * Math.min(1, dt * 1.5) }
    this.yaw += (this.aimYaw - this.yaw) * Math.min(1, dt * 12)
    this.turn.rotation.y = this.yaw
    this.tip.rotation.x = this.pitch
    this.tip.position.set(0, Math.sin(this.pitch) * -this.back, Math.cos(this.pitch) * this.back)
  }

  muzzle(at: Vector3): Vector3 {
    this.tip.updateWorldMatrix(true, false)
    return at.set(0, 0, -MUZZLE * SWIVEL).applyMatrix4(this.tip.matrixWorld)
  }
}

/** A cannonball: iron, with a lit side of its own. */
export const ballGeometry = (): BufferGeometry => geos().ball
export const ballMaterial = (): MeshLambertMaterial => ballMat ??= new MeshLambertMaterial({ color: '#2a2e3c', emissive: '#0b0d14' })
let ballMat: MeshLambertMaterial | null = null
