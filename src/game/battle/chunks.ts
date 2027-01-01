import { Matrix4, Quaternion, Vector3 } from 'three'
import { boxesOf, type Box } from './collide'
import { U, type Cell, type Structure } from './structure'

/**
 * ─── Pieces of a castle on their way down ────────────────────────────────────
 *
 * What came loose falls as one stiff piece: it leans over towards where the hole
 * is, slowly at first, and breaks up from its foot as it meets the ground or what
 * still stands. A module that breaks hits what it fell on. On the way pieces shove
 * each other aside and slide down the towers beside them (`collide.ts`).
 */

export const GRAVITY = 21
/** The first moment of a fall is slow: the eye reads the weight before the speed. */
const SLIP = 0.55
/** Longer than this (s) nothing falls: what got caught somewhere breaks up. */
const STUCK = 6
/** A roof is hollow. */
const LIGHT = 0.45

export interface Crumble { cell: Cell; x: number; y: number; z: number; vx: number; vy: number; vz: number; onto: Cell | null }

const tmp = new Vector3()
const turn = new Quaternion()
const arm = new Vector3()
const way = new Vector3()
const shift = new Matrix4()

export class Chunk {
  /** Where the piece has gone: world = matrix * where it stood. */
  readonly matrix = new Matrix4()
  /** The same from the castle's own measures (`Building`), wherever the castle stood as the piece came loose. */
  readonly ride = new Matrix4()
  readonly cells: Cell[]
  age = 0
  private readonly pivot = new Vector3()
  private readonly offset = new Vector3()
  private readonly vel = new Vector3()
  private readonly axis = new Vector3(1, 0, 0)
  private readonly turned = new Quaternion()
  /** How it turns (rad/s about each axis). */
  private readonly spin = new Vector3()
  private inertia = 1
  private readonly mid = new Vector3()
  private has = new Set<number>()
  mass = 1
  /** No part of it is further from its middle. */
  reach = 0
  boxes: Box[] = []
  private readonly lean: number
  private readonly born: { readonly x: number; readonly y: number }

  /** `hole`: where the support went (the piece leans that way). `roll`: 0..1, chance. */
  constructor(readonly from: Structure, cells: Cell[], hole: { x: number; z: number } | null, roll: number) {
    this.cells = [...cells]
    this.born = { x: from.x, y: from.y }
    let x = 0, y = Infinity, z = 0
    for (const c of cells) { x += from.cx(c); z += from.cz(c); y = Math.min(y, from.cy(c) - U / 2) }
    x /= cells.length
    z /= cells.length
    this.pivot.set(x, y, z)
    let dx = hole ? hole.x - x : 0, dz = hole ? hole.z - z : 0
    const d = Math.hypot(dx, dz)
    if (d < 0.6) {
      // Straight over the hole: towards the player, a little to one side.
      dx = (roll - 0.5) * 1.6
      dz = from.face
    } else { dx /= d; dz /= d }
    // Turned about the horizontal axis square to the way it leans.
    this.axis.set(dz, 0, -dx).normalize()
    this.vel.set(dx * 0.6, 0, dz * 0.6)
    const tall = Math.max(...cells.map(c => c.k)) - Math.min(...cells.map(c => c.k)) + 1
    // Tall pieces topple, small ones drop.
    this.lean = (0.16 + 0.5 * Math.min(1, tall / 7)) * (0.7 + 0.6 * roll)
    this.weigh()
  }

  /** It leaned already before it came loose: turned by `q` about a point. It goes on from there. */
  leaned(q: Quaternion, about: Vector3): void {
    this.turned.copy(q)
    tmp.copy(this.pivot).sub(about)
    arm.copy(tmp).applyQuaternion(q)
    this.offset.copy(arm).sub(tmp)
    this.settle()
  }

  private key(i: number, j: number, k: number): number { return (k * 64 + j + 1) * 64 + i + 1 }
  /** What is left of it: its boxes, its weight, its middle. */
  private weigh(): void {
    if (!this.cells.length) return
    this.boxes = this.cells.flatMap(c => boxesOf(this.from, c))
    // (The castle may have moved on since.)
    const dx = this.born.x - this.from.x, dy = this.born.y - this.from.y
    if (dx || dy) for (const b of this.boxes) { b.x += dx; b.y += dy }
    this.has = new Set(this.cells.map(c => this.key(c.i, c.j, c.k)))
    this.mass = 0
    this.mid.set(0, 0, 0)
    const heavy = (b: Box): number => b.cell.cap ? LIGHT / 2 : 1
    for (const b of this.boxes) { this.mass += heavy(b); this.mid.addScaledVector(tmp.set(b.x, b.y, b.z), heavy(b)) }
    this.mid.divideScalar(this.mass)
    this.inertia = 0
    this.reach = 0
    for (const b of this.boxes) {
      const d = tmp.set(b.x, b.y, b.z).distanceTo(this.mid)
      this.inertia += heavy(b) * (d * d + U * U / 6)
      this.reach = Math.max(this.reach, d + Math.hypot(b.w, b.h, b.d))
    }
  }

  /** Whether a side of one of its boxes is open: no module of the piece behind it. */
  readonly bare = (b: Box, axis: number, way: number): boolean => {
    const c = b.cell
    if (c.cap) return !(axis === 1 && way < 0)
    return !this.has.has(this.key(c.i + (axis === 0 ? way : 0), c.j - (axis === 2 ? way * this.from.face : 0), c.k + (axis === 1 ? way : 0)))
  }

  /** Whether the piece still hangs together without a module. */
  spares(c: Cell): boolean {
    const rest = this.cells.filter(o => o !== c)
    if (!rest.length || c.cap) return true
    const seen = [rest[0]!]
    for (let n = 0; n < seen.length; n++) {
      const a = seen[n]!
      for (const o of rest) if (!seen.includes(o) && Math.abs(a.i - o.i) + Math.abs(a.j - o.j) + Math.abs(a.k - o.k) === 1) seen.push(o)
    }
    return seen.length === rest.length
  }

  /** A module breaks out of it. */
  lose(c: Cell): Crumble {
    const p = this.where(c), v = this.speedAt([p.x, p.y, p.z])
    this.cells.splice(this.cells.indexOf(c), 1)
    c.state = 'gone'
    const out = { cell: c, x: p.x, y: p.y, z: p.z, vx: v[0], vy: v[1], vz: v[2], onto: null }
    this.weigh()
    return out
  }

  // ─── A stiff body ──────────────────────────────────────────────────────────

  /** Its middle now. */
  middle(): [number, number, number] { arm.copy(this.mid).applyMatrix4(this.matrix); return [arm.x, arm.y, arm.z] }
  /** How fast a point of it moves. */
  speedAt(p: readonly [number, number, number]): [number, number, number] {
    arm.set(p[0], p[1], p[2]).sub(this.pivot).sub(this.offset)
    way.crossVectors(this.spin, arm).add(this.vel)
    return [way.x, way.y, way.z]
  }
  /** How easily a push at a point moves it that way (1/kg, turning included). */
  gives(p: readonly [number, number, number], n: readonly [number, number, number]): number {
    const m = this.middle()
    arm.set(p[0] - m[0], p[1] - m[1], p[2] - m[2]).cross(way.set(n[0], n[1], n[2]))
    return 1 / this.mass + arm.lengthSq() / this.inertia
  }
  /** A blow of strength j at a point. */
  push(p: readonly [number, number, number], n: readonly [number, number, number], j: number): void {
    const m = this.middle(), v = this.speedAt(m)
    way.set(n[0], n[1], n[2]).multiplyScalar(j)
    arm.set(p[0] - m[0], p[1] - m[1], p[2] - m[2]).cross(way)
    this.spin.addScaledVector(arm, 1 / this.inertia).clampLength(0, 2.6)
    // (Its speed is kept for its foot, about which it turns: work it back from the middle.)
    way.divideScalar(this.mass)
    this.vel.set(v[0] + way.x, v[1] + way.y, v[2] + way.z)
    arm.set(m[0], m[1], m[2]).sub(this.pivot).sub(this.offset)
    this.vel.sub(way.crossVectors(this.spin, arm))
  }
  /** Moved aside. */
  shift(n: readonly [number, number, number], by: number): void {
    this.offset.x += n[0] * by; this.offset.y += n[1] * by; this.offset.z += n[2] * by
    this.settle()
  }
  private settle(): void {
    this.matrix.makeRotationFromQuaternion(this.turned)
    tmp.copy(this.pivot).applyQuaternion(this.turned)
    this.matrix.setPosition(this.pivot.x - tmp.x + this.offset.x, this.pivot.y - tmp.y + this.offset.y, this.pivot.z - tmp.z + this.offset.z)
    this.ride.copy(this.matrix).multiply(shift.makeTranslation(this.born.x, this.born.y, 0))
  }

  /** Where a module of the piece is now. */
  where(c: Cell, out = tmp): Vector3 {
    return out.set(this.from.cx(c) - this.from.x + this.born.x, this.from.cy(c) - this.from.y + this.born.y, this.from.cz(c)).applyMatrix4(this.matrix)
  }

  /** One step. Gives back the modules that broke up in it. */
  step(dt: number): Crumble[] {
    this.age += dt
    const slip = Math.min(1, 0.18 + this.age / SLIP)
    this.vel.y -= GRAVITY * slip * dt
    this.offset.addScaledVector(this.vel, dt)
    this.spin.addScaledVector(this.axis, this.lean * slip * dt)
    const w = this.spin.length()
    if (w > 1e-6) this.turned.premultiply(turn.setFromAxisAngle(arm.copy(this.spin).divideScalar(w), w * dt)).normalize()
    this.settle()

    const out: Crumble[] = []
    for (let n = this.cells.length - 1; n >= 0; n--) {
      const c = this.cells[n]!
      const p = this.where(c)
      const foot = p.y - U * 0.42
      const onto = this.from.cellAt(p.x, foot, p.z) ?? this.from.capAt(p.x, foot, p.z)
      const floor = this.from.floorAt(p.x, foot, p.z)
      if (foot > floor + 0.3 && !onto) continue
      this.cells.splice(n, 1)
      c.state = 'gone'
      // A module high up on a leaning tower moves faster than its foot.
      const high = p.y - (this.pivot.y + this.offset.y)
      out.push({
        cell: c, x: p.x, y: Math.max(floor + 1, p.y), z: p.z,
        vx: this.vel.x - this.spin.z * high, vy: this.vel.y, vz: this.vel.z + this.spin.x * high, onto
      })
    }
    if (this.age > STUCK && !out.length && this.cells.length) out.push(this.lose(this.cells.reduce((a, c) => c.k < a.k ? c : a)))
    // Every module that breaks under it takes some of its speed.
    if (out.length) this.vel.y *= Math.max(0.35, 1 - 0.5 * out.length / (out.length + this.cells.length))
    // Two modules are rubble, not a piece. (A roof stays whole till it lands.)
    if (this.cells.length && !this.cells[0]!.cap && this.cells.length <= 1 && this.age > 0.35) {
      const c = this.cells.pop()!
      const p = this.where(c)
      c.state = 'gone'
      out.push({ cell: c, x: p.x, y: p.y, z: p.z, vx: this.vel.x, vy: this.vel.y, vz: this.vel.z, onto: null })
    }
    if (out.length) this.weigh()
    return out
  }

  get done(): boolean { return this.cells.length === 0 }
}
