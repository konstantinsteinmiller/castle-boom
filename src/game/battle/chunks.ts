import { Matrix4, Quaternion, Vector3 } from 'three'
import { U, type Cell, type Structure } from './structure'

/**
 * ─── Pieces of a castle on their way down ────────────────────────────────────
 *
 * What came loose falls as one stiff piece: it leans over towards where the hole
 * is, slowly at first, and breaks up from its foot as it meets the ground or what
 * still stands. A module that breaks hits what it fell on. That is all the
 * physics a tower needs to look heavy, and it costs a few hundred operations.
 */

export const GRAVITY = 21
/** The first moment of a fall is slow: the eye reads the weight before the speed. */
const SLIP = 0.55

export interface Crumble { cell: Cell; x: number; y: number; z: number; vx: number; vy: number; vz: number; onto: Cell | null }

const tmp = new Vector3()
const turn = new Quaternion()

export class Chunk {
  /** Where the piece has gone: world = matrix * where it stood. */
  readonly matrix = new Matrix4()
  readonly cells: Cell[]
  age = 0
  private readonly pivot = new Vector3()
  private readonly offset = new Vector3()
  private readonly vel = new Vector3()
  private readonly axis = new Vector3(1, 0, 0)
  private angle = 0
  private spin = 0
  private readonly lean: number

  /** `hole`: where the support went (the piece leans that way). `roll`: 0..1, chance. */
  constructor(readonly from: Structure, cells: Cell[], hole: { x: number; z: number } | null, roll: number) {
    this.cells = [...cells]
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
  }

  /** Where a module of the piece is now. */
  where(c: Cell, out = tmp): Vector3 {
    return out.set(this.from.cx(c), this.from.cy(c), this.from.cz(c)).applyMatrix4(this.matrix)
  }

  /** One step. Gives back the modules that broke up in it. */
  step(dt: number): Crumble[] {
    this.age += dt
    const slip = Math.min(1, 0.18 + this.age / SLIP)
    this.vel.y -= GRAVITY * slip * dt
    this.offset.addScaledVector(this.vel, dt)
    this.spin += this.lean * slip * dt
    this.angle += this.spin * dt
    turn.setFromAxisAngle(this.axis, this.angle)
    this.matrix.makeRotationFromQuaternion(turn)
    tmp.copy(this.pivot).applyQuaternion(turn)
    this.matrix.setPosition(this.pivot.x - tmp.x + this.offset.x, this.pivot.y - tmp.y + this.offset.y, this.pivot.z - tmp.z + this.offset.z)

    const out: Crumble[] = []
    for (let n = this.cells.length - 1; n >= 0; n--) {
      const c = this.cells[n]!
      const p = this.where(c)
      const foot = p.y - U * 0.42
      const onto = this.from.cellAt(p.x, foot, p.z)
      if (foot > 0.3 && !onto) continue
      this.cells.splice(n, 1)
      c.state = 'gone'
      // A module high up on a leaning tower moves faster than its foot.
      const arm = p.y - (this.pivot.y + this.offset.y)
      out.push({
        cell: c, x: p.x, y: Math.max(1, p.y), z: p.z,
        vx: this.vel.x + this.axis.z * -this.spin * arm, vy: this.vel.y, vz: this.vel.z + this.axis.x * this.spin * arm, onto
      })
    }
    // Every module that breaks under it takes some of its speed.
    if (out.length) this.vel.y *= Math.max(0.35, 1 - 0.5 * out.length / (out.length + this.cells.length))
    // Two modules are rubble, not a piece.
    if (this.cells.length && this.cells.length <= 1 && this.age > 0.35) {
      const c = this.cells.pop()!
      const p = this.where(c)
      c.state = 'gone'
      out.push({ cell: c, x: p.x, y: p.y, z: p.z, vx: this.vel.x, vy: this.vel.y, vz: this.vel.z, onto: null })
    }
    return out
  }

  get done(): boolean { return this.cells.length === 0 }
}
