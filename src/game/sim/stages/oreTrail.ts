import type { Mesh } from 'three'
import { CELL, type Terrain } from '../../world/levelGen'
import { oreTrail, trailAt, type OreTrail } from '../../world/oreTrail'
import { BED_HALF, BED_TOP, TRUNNION, Wagons, buildLavaFalls, tickLavaFalls } from '../../models/stageProps/oreTrail'
import type { ClimbBody, ClimbHost } from '../climb'
import { roomAt } from '../lessons'
import type { StageFeature, View } from '../stageFeatures'

/**
 * ─── The hanging trail and the forge (Meltdown Descent, #254) ────────────────
 *
 * Ore wagons under a rail, from the depot over every room Flux walks through to
 * the Blaze Master's own forge: always on their slow way to the next door, so
 * they show him where to go, and at the end he sees what for. In the arena each
 * one tips over the forge's bed, and its load goes up in sparks. Lava runs down
 * the walls there into open cells of the floor: a fall in costs what lava costs
 * everywhere (`ClimbRun.pitFell`).
 *
 * Looks only, but for the arena's floor: the bed is a body, and machines keep
 * off the open cells (a round `Slab`), Flux does not.
 *
 * Cheap on purpose: a room's rail is part of its mesh, the wagons of the rooms
 * drawn in full are one instanced mesh for the whole level, and the others are
 * not even worked out.
 */

/** The wagons' pace and how far apart they hang (m/s, m). */
export const WAGON_V = 1.25
export const WAGON_GAP = 9
/** A tub starts to tip this far before the bed's middle and is over this much later (m). */
const TIP_FROM = 1.5
const TIP_LEN = 1.3
/** How far over it goes (radians), and where it swings back (m past the bed). */
const TIP_TO = 2.15
const TIP_BACK = 1.6
/** The bed glows up for this long after a load (s). */
const SPLASH = 1.1
/** Wagons in sight at once, at most. */
const MOST = 26
const TIPPING = 3

const smooth = (u: number): number => {
  const k = Math.max(0, Math.min(1, u))
  return k * k * (3 - 2 * k)
}

const _at = { x: 0, y: 0, z: 0, yaw: 0 }

export class OreTrailFeature implements StageFeature {
  private readonly trail: OreTrail | null
  private readonly wagons: Wagons | null = null
  private readonly falls: Mesh | null = null
  private run = 0
  /** The rooms drawn in full. */
  private shown: Uint8Array | null = null
  private view: View | null = null
  private splash = 0
  private readonly y: number = 0
  private readonly foot: number = 0

  constructor(private readonly host: ClimbHost, t: Terrain) {
    const { map, nav } = host
    this.trail = oreTrail(map)
    if (this.trail) this.wagons = new Wagons(MOST, TIPPING, host.scene)
    const f = t.forge
    if (!f) return
    const y = this.y = t.floor[Math.floor(f.z / CELL) * map.w + Math.floor(f.x / CELL)]!
    this.foot = (t.pitBottom[f.room] ?? y - 8) + 0.36
    this.falls = buildLavaFalls(f, y, this.foot - 0.1)
    host.propParent(f.x + f.nx * CELL, f.z + f.nz * CELL).add(this.falls)
    // The bed: taller to a body than it looks, nobody stands in the melt
    const box = { x0: f.x - BED_HALF, z0: f.z - BED_HALF, x1: f.x + BED_HALF, z1: f.z + BED_HALF }
    nav.plats?.push({ ...box, top: y + 3.4, dx: 0, dz: 0 })
    nav.slabs.push({ minX: box.x0, minZ: box.z0, maxX: box.x1, maxZ: box.z1, active: true, low: true })
    // Machines slide off the open cells
    const r = map.rooms[f.room]!
    for (let j = r.z0; j < r.z0 + r.h; j++) for (let i = r.x0; i < r.x0 + r.w; i++) {
      if (t.pit[j * map.w + i]) nav.slabs.push({ minX: i * CELL, minZ: j * CELL, maxX: (i + 1) * CELL, maxZ: (j + 1) * CELL, active: true, low: true, round: CELL * 0.55 })
    }
  }

  cull(vis: Uint8Array, view?: View): void {
    (this.shown ??= new Uint8Array(vis.length)).set(vis)
    this.view = view ?? null
  }

  private seen(room: number): boolean {
    return !this.shown || this.shown[room] === 1
  }

  update(dt: number, time: number, p: ClimbBody, _playing: boolean): void {
    this.run += WAGON_V * dt
    const { trail, wagons, host } = this
    const f = host.map.terrain!.forge
    if (trail && wagons) {
      wagons.begin()
      for (const r of trail.rooms) {
        if (!this.seen(r.room)) continue
        const last = r === trail.rooms[trail.rooms.length - 1]
        for (let k = Math.ceil((this.run - r.s0 - r.len - 1) / WAGON_GAP); k <= Math.floor((this.run - r.s0 + 1) / WAGON_GAP); k++) {
          const s = this.run - k * WAGON_GAP
          if (!trailAt(r, s, _at)) continue
          const u = last ? s - (trail.tip - TIP_FROM) : -1
          const tip = u <= 0 ? null : TIP_TO * smooth(u / TIP_LEN) * (1 - smooth((s - trail.tip - TIP_BACK) / 1.6))
          // (With a wide berth: the view is the last frame's)
          if (tip === null && this.view && !this.view.seen(_at.x, _at.y - 1, _at.z, 3.5)) continue
          wagons.put(_at.x, _at.y, _at.z, _at.yaw, Math.sin(time * 1.1 + k * 1.7) * 0.035, tip)
          if (f && tip !== null && u < TIP_LEN + 0.7 && tip > 0.9) this.pour(dt, f.x, f.z)
        }
      }
      wagons.end()
    }
    if (!f || !this.seen(f.room)) return
    tickLavaFalls(time)
    this.splash = Math.max(0, this.splash - dt)
    if (roomAt(host.map, p.x, p.z) !== f.room) return
    // Where the lava lands: a spray, one fall at a time
    if (Math.random() < dt * 14) {
      const q = f.falls[(Math.random() * f.falls.length) | 0]
      if (q) this.spark(q.x + q.nx * 0.95, this.foot + 0.1, q.z + q.nz * 0.95, 1.1, 2.2)
    }
    if (this.splash > 0 && Math.random() < dt * 40) this.spark(f.x, this.y + BED_TOP + 0.1, f.z, 1.6, 4.6)
  }

  private spark(x: number, y: number, z: number, wide: number, up: number): void {
    this.host.fx.emit({
      x: x + (Math.random() - 0.5) * wide, y, z: z + (Math.random() - 0.5) * wide,
      vx: (Math.random() - 0.5) * wide * 1.4, vy: up * (0.6 + Math.random() * 0.7), vz: (Math.random() - 0.5) * wide * 1.4,
      color: Math.random() < 0.5 ? '#ffd25a' : '#ff7a2a', size: 0.2, sizeEnd: 0.03, life: 0.8, gravity: 9
    })
  }

  /** A load going down: lumps out of the tub's mouth into the melt. */
  private pour(dt: number, x: number, z: number): void {
    const { fx, sfx } = this.host
    if (this.splash <= 0) sfx.call(this.host, 'bonk', x, z)
    if (this.splash <= 0) fx.sparks(x, this.y + BED_TOP + 0.3, z, '#ffb13c', 12, 5, 0.2)
    this.splash = SPLASH
    if (Math.random() > dt * 34) return
    fx.emit({
      x: x + (Math.random() - 0.5) * 0.5, y: _at.y - TRUNNION - 0.5, z: z + (Math.random() - 0.5) * 0.7,
      vx: 0, vy: -1.5, vz: 0, color: Math.random() < 0.4 ? '#ff8a3a' : '#7c7886', size: 0.42, sizeEnd: 0.36, life: 0.72, gravity: 14
    })
  }

  dispose(): void {
    this.wagons?.dispose()
    if (this.falls) {
      this.falls.removeFromParent()
      this.falls.geometry.dispose()
    }
  }
}
