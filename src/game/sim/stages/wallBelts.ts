import type { Object3D } from 'three'
import type { Terrain, WallBelt } from '../../world/levelGen'
import type { Plat, Slab } from '../../world/nav'
import {
  LOAD_R, WALL_BELT_GAP, WALL_BELT_TOP, WALL_BELT_V, beltLength, loadAt, runBox, runLines, type RunLine
} from '../../world/wallBelts'
import { RidingParcels } from '../../models/stageProps/belts'
import { beltCrate, beltScrap, buildWallBeltTop, wallBeltRun } from '../../models/stageProps/wallBelt'
import type { ClimbBody, ClimbHost } from '../climb'
import type { Shot } from '../world'
import { segNear } from '../secrets'
import { roomAt } from '../lessons'
import type { StageFeature } from '../stageFeatures'
import { bareTier } from '../../engine/bareTier'

/**
 * ─── Conveyors along the walls (the Wake-Up Call, #259) ──────────────────────
 *
 * A scrapyard at work, not square rooms: a belt comes in through a sealed hatch,
 * runs along one wall, goes through the next one into the room beyond, and
 * leaves through a hatch there. Crates and scrap ride on it, about five past a
 * spot in ten seconds. A shot bursts one for a bolt; so does Flux
 * when he climbs on (the belt carries him, `Nav.plats`).
 *
 * Cheap on purpose: the frames are part of the rooms' own meshes, each run is
 * one strip of belt and two instanced heaps of loads in ITS room's group, so
 * the room culling hides it with the room. No wall is open: the loads poke
 * through a curtain and are not drawn between two rooms.
 *
 * Where a load is follows from the metres run alone; only what was shot down
 * is kept. A belt pays for its first PAID loads: it never ends, and a player
 * who stood and shot at it would never have to go on.
 *
 * On the weakest settings (`engine/bareTier.ts`) there are none: not built, and
 * gone at once if the device is found out while they run (`LevelMeshes.hideBelts`
 * takes their frames).
 */

export const CRATE_BOLTS = 1
export const SCRAP_BOLTS = 1
/** Bolt pickups are worth this much each. */
const WORTH = 1
export const PAID = 14
/** A touch player's shot goes to a load within this share of the lock-on's cone. */
const AIM = 0.35

interface RunRt {
  l: RunLine
  last: boolean
  plat: Plat
  crates: RidingParcels
  scrap: RidingParcels
  top: Object3D
  /** Its room is drawn. */
  shown: boolean
}

interface BeltRt {
  def: WallBelt
  len: number
  runs: RunRt[]
  /** The loads shot down, by their number. */
  gone: Set<number>
  paid: number
}

const _at = { x: 0, z: 0 }
const _aim = { x: 0, y: 0, z: 0 }

/** Load number `k` is scrap (every third), else a crate. */
export const isScrap = (k: number): boolean => ((k % 3) + 3) % 3 === 2

export class WallBeltFeature implements StageFeature {
  private belts: BeltRt[]
  private readonly slabs: Slab[] = []
  private run = 0

  constructor(private readonly host: ClimbHost, t: Terrain) {
    this.belts = (bareTier() ? [] : t.wallBelts ?? []).map((def): BeltRt => {
      const lines = runLines(def)
      const runs = lines.map((l, n): RunRt => {
        const last = n === lines.length - 1
        const [x0, z0, x1, z1] = runBox(def, l.run)
        const plat: Plat = { x0, z0, x1, z1, top: def.y + WALL_BELT_TOP, dx: 0, dz: 0 }
        host.nav.plats?.push(plat)
        const slab: Slab = { minX: x0, minZ: z0, maxX: x1, maxZ: z1, active: true, low: true }
        host.nav.slabs.push(slab)
        this.slabs.push(slab)
        const mx = (l.run.x0 + l.run.x1) / 2
        const mz = (l.run.z0 + l.run.z1) / 2
        const parent = host.propParent(mx, mz)
        const most = Math.ceil(l.len / WALL_BELT_GAP) + 2
        const top = buildWallBeltTop(def, l, last)
        const crates = new RidingParcels(most, mx, def.y + WALL_BELT_TOP, mz, l.len / 2 + 1, beltCrate())
        const scrap = new RidingParcels(most, mx, def.y + WALL_BELT_TOP, mz, l.len / 2 + 1, beltScrap())
        parent.add(top, crates.root, scrap.root)
        return { l, last, plat, crates, scrap, top, shown: true }
      })
      return { def, len: beltLength(def), runs, gone: new Set(), paid: 0 }
    })
    this.pose()
  }

  /** The loads on belt `b` now, by number: the oldest first. */
  private *loads(b: BeltRt): Generator<number> {
    for (let k = Math.ceil((this.run - b.len) / WALL_BELT_GAP); k <= Math.floor((this.run + LOAD_R) / WALL_BELT_GAP); k++) {
      if (!b.gone.has(k)) yield k
    }
  }

  /** Where load `k` lies in run `r`, or false. */
  private spot(b: BeltRt, r: RunRt, k: number): boolean {
    return loadAt(b.def, r.l, r.last, this.run - k * WALL_BELT_GAP, _at)
  }

  /** The device turned out too slow for them: away with it all. */
  private clear(): void {
    const plats = this.host.nav.plats
    for (const b of this.belts) for (const r of b.runs) {
      const at = plats?.indexOf(r.plat) ?? -1
      if (at >= 0) plats!.splice(at, 1)
      r.top.visible = r.crates.root.visible = r.scrap.root.visible = false
    }
    for (const s of this.slabs) s.active = false
    this.belts = []
  }

  cull(vis: Uint8Array): void {
    for (const b of this.belts) for (const r of b.runs) r.shown = !!vis[r.l.run.room]
  }

  update(dt: number, _time: number, p: ClimbBody, playing: boolean): void {
    if (this.belts.length && bareTier()) this.clear()
    if (!this.belts.length) return
    this.run += WALL_BELT_V * dt
    wallBeltRun.x = this.run % 1500
    for (const b of this.belts) {
      for (const k of b.gone) if (this.run - k * WALL_BELT_GAP > b.len) b.gone.delete(k)
      for (const r of b.runs) {
        r.plat.dx = r.l.dx * WALL_BELT_V * dt
        r.plat.dz = r.l.dz * WALL_BELT_V * dt
        if (!playing || p.y < b.def.y + WALL_BELT_TOP - 0.15 || p.y > b.def.y + WALL_BELT_TOP + 0.8) continue
        for (const k of this.loads(b)) if (this.spot(b, r, k) && Math.hypot(_at.x - p.x, _at.z - p.z) < LOAD_R + 0.62) this.burst(b, k)
      }
    }
    this.pose()
  }

  shot(s: Shot): boolean {
    for (const b of this.belts) {
      const y = b.def.y + WALL_BELT_TOP + 0.34
      if (Math.min(s.py, s.y) > y + 1.2) continue
      for (const r of b.runs) {
        for (const k of this.loads(b)) {
          if (!this.spot(b, r, k) || !segNear(s.px, s.py, s.pz, s.x, s.y, s.z, _at.x, y, _at.z, LOAD_R + 0.06 + s.radius)) continue
          this.burst(b, k)
          return true
        }
      }
    }
    return false
  }

  /** The load nearest the view, for one in its room with no machine left to
   *  shoot at (`StageFeature.aimAt`). */
  aimAt(x: number, y: number, z: number, vx: number, vy: number, vz: number, cone: number): { x: number; y: number; z: number } | null {
    const here = roomAt(this.host.map, x, z)
    let best = Math.cos(cone * AIM)
    let hit = false
    for (const b of this.belts) {
      const ty = b.def.y + WALL_BELT_TOP + 0.34
      for (const r of b.runs) {
        if (r.l.run.room !== here) continue
        if (this.host.enemies?.some(e => e.room === here && e.state !== 'dead')) continue
        for (const k of this.loads(b)) {
          if (!this.spot(b, r, k)) continue
          const [dx, dy, dz] = [_at.x - x, ty - y, _at.z - z]
          const c = (dx * vx + dy * vy + dz * vz) / (Math.hypot(dx, dy, dz) || 1)
          if (c < best) continue
          best = c
          hit = true
          _aim.x = _at.x
          _aim.y = ty
          _aim.z = _at.z
        }
      }
    }
    return hit ? _aim : null
  }

  private burst(b: BeltRt, k: number): void {
    b.gone.add(k)
    const { host } = this
    const { x, z } = _at
    const y = b.def.y + WALL_BELT_TOP + 0.4
    const scrap = isScrap(k)
    host.fx.sparks(x, y, z, scrap ? '#ffb04a' : host.theme.crate, 14, 6, 0.2)
    for (let q = 0; q < 6; q++) {
      host.fx.emit({ x, y, z, vx: (Math.random() - 0.5) * 5, vy: 2 + Math.random() * 2.5, vz: (Math.random() - 0.5) * 5, color: scrap ? '#8c96a8' : '#8a5b3a', size: 0.24, sizeEnd: 0.08, life: 0.8, gravity: 12 })
    }
    host.sfx('bonk', x, z)
    if (b.paid >= PAID) return
    b.paid++
    // (Toward the room, off the belt)
    const n = scrap ? SCRAP_BOLTS : CRATE_BOLTS
    for (let q = 0; q < n; q++) host.spawnPickup?.('bolt', WORTH, x - b.def.wall[0] * 1.1, y, z - b.def.wall[1] * 1.1)
  }

  private pose(): void {
    for (const b of this.belts) {
      for (const r of b.runs) {
        if (!r.shown) continue
        r.crates.begin()
        r.scrap.begin()
        for (const k of this.loads(b)) {
          if (!this.spot(b, r, k)) continue
          // (Each a little askew, by its number)
          ;(isScrap(k) ? r.scrap : r.crates).put(_at.x, b.def.y + WALL_BELT_TOP, _at.z, ((k * 7) % 5) * 0.07)
        }
        r.crates.end()
        r.scrap.end()
      }
    }
  }

  save(): unknown {
    return this.belts.map(b => b.paid)
  }

  restore(s: unknown): void {
    if (!Array.isArray(s)) return
    this.belts.forEach((b, n) => { if (typeof s[n] === 'number') b.paid = s[n] })
  }
}
