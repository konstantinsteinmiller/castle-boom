import { Group } from 'three'
import { SHOT_LOOK } from './chargedShot'
import type { Particles } from './particles'
import { Plasma, foeLook, plasmaLook } from './plasma'

/**
 * ─── A weak shot bounces off a guard (Event-Analysis 2.1.3 follow-up) ─────────
 *
 * A quick shot on something it cannot hurt — a training drone's bubble, a
 * Hardhat under its hat, a Shield Trooper's shield, a boss's shield, a sleeping
 * golem, a crate — used to vanish where it struck. A player read that as "my
 * shot went nowhere". Now the pellet visibly glances off: the same glowing
 * ball flies away to one side, drops a little and fades, leaving a short
 * trail. That says "too weak, it bounced". Looks only: a bounced pellet
 * touches nothing, so it can never hurt a machine or count as a hit anywhere
 * (a separate pool, not a live `Shot`).
 */

/** How long a bounced pellet flies (s), its speed (m/s) and its fall (m/s²). */
export const RICOCHET_LIFE = 0.5
export const RICOCHET_SPEED = 9
const RICOCHET_G = 16
/** Bounced pellets alive at once (the oldest gives way). */
const POOL = 10

interface Bounce {
  active: boolean
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  t: number
  color: string
  plasma: Plasma
}

/**
 * The outgoing direction of a pellet that glanced off a body: the incoming
 * direction (dx, dy, dz) mirrored on the surface normal (nx, ny, nz), then
 * turned well off to one side (`side`: −1 or +1) and a little up — so it
 * never comes straight back at Flux's face, and always reads as a glance.
 * Unit length. Pure (tests).
 */
export const ricochetDir = (
  dx: number, dy: number, dz: number, nx: number, ny: number, nz: number, side: number
): { x: number; y: number; z: number } => {
  let l = Math.hypot(dx, dy, dz) || 1
  dx /= l; dy /= l; dz /= l
  l = Math.hypot(nx, ny, nz)
  if (l < 1e-6) { nx = -dx; ny = -dy; nz = -dz } else { nx /= l; ny /= l; nz /= l }
  const dot = dx * nx + dy * ny + dz * nz
  let rx = dx - 2 * dot * nx
  let ry = dy - 2 * dot * ny
  let rz = dz - 2 * dot * nz
  // Sideways: across the incoming line, on the floor's plane.
  const hl = Math.hypot(dx, dz) || 1
  const sx = (-dz / hl) * side
  const sz = (dx / hl) * side
  rx = rx * 0.45 + sx * 1.0
  ry = Math.max(ry * 0.45, 0) + 0.35
  rz = rz * 0.45 + sz * 1.0
  l = Math.hypot(rx, ry, rz) || 1
  return { x: rx / l, y: ry / l, z: rz / l }
}

export class Ricochets {
  readonly root = new Group()
  private readonly items: Bounce[] = []

  constructor(private readonly fx: Particles) {
    this.root.name = 'ricochets'
  }

  /**
   * A pellet glances off at (x, y, z). It was flying along (dx, dy, dz); the
   * surface it struck faces (nx, ny, nz) (zero: straight back at the shooter).
   */
  spawn(x: number, y: number, z: number, dx: number, dy: number, dz: number, nx: number, ny: number, nz: number, color = SHOT_LOOK.pellet!.glow): void {
    let b = this.items.find(i => !i.active)
    if (!b && this.items.length < POOL) {
      const plasma = new Plasma()
      this.root.add(plasma.root)
      b = { active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, color, plasma }
      this.items.push(b)
    }
    if (!b) b = this.items.reduce((a, c) => (a.t > c.t ? a : c))
    const d = ricochetDir(dx, dy, dz, nx, ny, nz, Math.random() < 0.5 ? -1 : 1)
    const sp = RICOCHET_SPEED * (0.85 + Math.random() * 0.3)
    b.active = true
    b.x = x; b.y = y; b.z = z
    b.vx = d.x * sp; b.vy = d.y * sp; b.vz = d.z * sp
    b.t = 0
    b.color = color
    b.plasma.dress(color === SHOT_LOOK.pellet!.glow ? plasmaLook('pellet') : foeLook('enemy', color), SHOT_LOOK.pellet!.r)
    b.plasma.root.visible = true
    this.place(b)
    // The glance itself: a white kiss of light where it struck.
    this.fx.flash(x, y, z, '#ffffff', 0.55, 0.08)
  }

  update(dt: number): void {
    for (const b of this.items) {
      if (!b.active) continue
      b.t += dt
      if (b.t >= RICOCHET_LIFE) {
        b.active = false
        b.plasma.root.visible = false
        continue
      }
      b.vy -= RICOCHET_G * dt
      b.x += b.vx * dt
      b.y += b.vy * dt
      b.z += b.vz * dt
      // A short tail, thinning as it goes.
      this.fx.emit({ x: b.x, y: b.y, z: b.z, color: b.color, size: 0.22 * (1 - b.t / RICOCHET_LIFE) + 0.05, sizeEnd: 0.02, life: 0.16 })
      this.place(b)
    }
  }

  private place(b: Bounce): void {
    // (It dwindles as its force is spent)
    b.plasma.pose(b.x, b.y, b.z, b.vx, b.vy, b.vz, 0.2 + 0.7 * (1 - b.t / RICOCHET_LIFE), b.t)
  }

  /** How many are in the air (tests). */
  get live(): number {
    return this.items.filter(i => i.active).length
  }

  clear(): void {
    for (const b of this.items) {
      b.active = false
      b.plasma.root.visible = false
    }
  }

  dispose(): void {
    for (const b of this.items) {
      b.plasma.dispose()
    }
    this.root.removeFromParent()
  }
}
