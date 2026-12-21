import { Group, type Mesh, type Scene } from 'three'
import { buildEnemyRig } from '../models/enemies'
import { poseShade, type ShadeAct } from '../models/newFoes'
import { GAIT, HERO_GAIT } from '../models/motion'
import { ENEMIES } from '../data/enemies'
import { makeBlobShadow } from '../fx/markers'
import { CELL, WALL_H, Cell, cellCenter, type MapData } from '../world/levelGen'
import { isSolidAt, type Nav } from '../world/nav'
import { roomAt } from './lessons'
import { leapTop } from './scrapperCameo'
import { CameoGait } from './cameoGait'
import type { Rig } from '../models/kit'
import type { Particles } from '../fx/particles'

/**
 * ─── The Shade passes through the start pad (owner, 2026-12-21) ─────────────
 *
 * Once Vex's ship has flown off OR the first of its two red drones is down
 * (whichever comes first: owner, 2026-12-21), a Shade (the black melee Flux) leaps in over the pad's wall from BEHIND
 * Flux, over his head, and lands in the corridor at the way out, in front of
 * its door. It stands there a second, looking back at him, then leaps over
 * the door into the Charge room and is gone as it lands, out of sight. The
 * hook: it is met again as a machine in the Crossing hall (the hidden way's
 * entrance), and another waits in the hidden way's den.
 *
 * It comes down to the LEFT of the doorway (as Flux looks through it), in a
 * cell of the next room no cell of the pad can see with every door OPEN —
 * the pad's opens on the first kill — so it drops behind the wall.
 *
 * Scenery only: nothing hits it and it hits nothing. Once a mission, never
 * on a resume.
 */

/** Is its pass due? A pad machine down, or the ship off (either, not both). */
export const shadeDue = (padKills: number, shipAway: boolean): boolean => padKills >= 1 || shipAway

/** The beats (s): the leap in, stood at the door, the crouch, the leap out. */
export const SHADE_IN = 1.15
export const SHADE_STAND = 1
export const SHADE_CROUCH = 0.22
export const SHADE_OUT = 1
/** It comes over the wall this far beyond it, this high (m). */
const FROM_BEYOND = 1.2
const FROM_UP = WALL_H + 0.5
/** The leap in's rise over the straight line (m). */
const IN_RISE = 2.2
/** It stops short of a player standing this close to the door (m): never on him. */
export const SHADE_KEEP = 3

export interface ShadeCameoPlan {
  /** Where it comes from (over the wall behind Flux), [x, z]. */
  from: [number, number]
  /** Where it lands and stands: the corridor in front of the door. */
  gate: [number, number]
  /** Where it comes down past the door, out of sight; and its leap's top (m). */
  land: [number, number]
  top: number
}

/** Can (ax, az) see (bx, bz) through open doors? Only the map's empty
 * cells block (a door is a corridor cell; a slab, shut or not, does not count). */
export const seesOpen = (map: MapData, ax: number, az: number, bx: number, bz: number): boolean => {
  const L = Math.hypot(bx - ax, bz - az)
  const n = Math.ceil(L / 0.25)
  for (let s = 1; s < n; s++) {
    const x = ax + ((bx - ax) * s) / n
    const z = az + ((bz - az) * s) / n
    const i = Math.floor(x / CELL)
    const j = Math.floor(z / CELL)
    if (i < 0 || j < 0 || i >= map.w || j >= map.h || map.cell[j * map.w + i] === Cell.Void) return false
  }
  return true
}

/**
 * Where it comes down past the door (pure, tests): of room `next`'s floor
 * cells, the nearest to the aim that no point of room
 * `room` (nor its corridor up to the door) sees with the doors open; null if none.
 */
export const unseenLanding = (map: MapData, room: number, next: number, gate: readonly [number, number], ax: number, az: number): [number, number] | null => {
  const from = map.rooms[room]
  const to = map.rooms[next]
  if (!from || !to) return null
  // The pad's cells (corners and middles: a player stands anywhere), and the gate.
  const eyes: Array<[number, number]> = [[gate[0], gate[1]]]
  for (let j = from.z0; j < from.z0 + from.h; j++) {
    for (let i = from.x0; i < from.x0 + from.w; i++) {
      for (const [u, v] of [[0.5, 0.5], [0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9]] as const) eyes.push([(i + u) * CELL, (j + v) * CELL])
    }
  }
  let best: [number, number] | null = null
  let bd = Infinity
  for (let j = to.z0; j < to.z0 + to.h; j++) {
    for (let i = to.x0; i < to.x0 + to.w; i++) {
      const x = (i + 0.5) * CELL
      const z = (j + 0.5) * CELL
      if (map.room[j * map.w + i] !== next) continue
      const d = (x - ax) ** 2 + (z - az) ** 2
      if (d >= bd || eyes.some(([ex, ez]) => seesOpen(map, ex, ez, x, z))) continue
      bd = d
      best = [x, z]
    }
  }
  return best
}

/**
 * The pad's way out (pure, tests): the corridor cell before the door from
 * room `path[0]` to `path[1]`, where it lands; and where it comes down past
 * that door, in a cell of the next room that the pad cannot see.
 */
export const shadeGate = (map: MapData, nav: Nav, path: readonly number[]): Omit<ShadeCameoPlan, 'from'> | null => {
  const room = path[0]
  const next = path[1]
  if (room === undefined || next === undefined) return null
  const d = map.doors.find(o => (o.from === room && o.to === next) || (o.to === room && o.from === next))
  if (!d) return null
  // Toward the next room along the door's axis.
  const dir = d.from === room ? d.dir : -d.dir
  const di = d.axis === 'x' ? dir : 0
  const dj = d.axis === 'z' ? dir : 0
  const gate: [number, number] = [cellCenter(d.i - di), cellCenter(d.j - dj)]
  // Aimed past the door and to its left as Flux looks through it (owner,
  // 2026-12-21): it drops behind the wall beside the doorway.
  const lx = dj
  const lz = -di
  const land = unseenLanding(map, room, next, gate, gate[0] + di * CELL * 3 + lx * CELL * 2, gate[1] + dj * CELL * 3 + lz * CELL * 2)
  if (!land) return null
  const top = leapTop(gate, land, WALL_H, (x, z) => isSolidAt(nav, x, z))
  return { gate, land, top }
}

/**
 * Where it leaps in from (pure, tests): straight behind Flux as he faces the
 * way out, past the pad's wall there (the first step off the room's floor),
 * FROM_BEYOND further on.
 */
export const shadeFrom = (map: MapData, nav: Nav, room: number, px: number, pz: number, gate: readonly [number, number]): [number, number] => {
  let bx = px - gate[0]
  let bz = pz - gate[1]
  const L = Math.hypot(bx, bz) || 1
  bx /= L
  bz /= L
  for (let s = 0.5; s < 40; s += 0.5) {
    const x = px + bx * s
    const z = pz + bz * s
    if (roomAt(map, x, z) !== room || isSolidAt(nav, x, z)) return [x + bx * FROM_BEYOND, z + bz * FROM_BEYOND]
  }
  return [px + bx * 6, pz + bz * 6]
}

type Host = { scene: Scene; fx: Particles; sfx(name: string, x?: number, z?: number): void; shake(a: number): void }

export class ShadeCameo {
  private readonly rig: Rig
  private readonly root = new Group()
  private readonly shadow: Mesh
  private readonly gait: CameoGait
  private from: [number, number] = [0, 0]
  private t = 0
  private yaw = 0
  private squash = 0
  private leftOff = false
  /** Leapt in (`start`). */
  started = false
  /** Gone (landed past the door), or never to come. */
  done = false

  constructor(private readonly h: Host, private readonly plan: Omit<ShadeCameoPlan, 'from'>, private readonly room: number) {
    this.rig = buildEnemyRig('shade')
    this.root.add(this.rig.root)
    this.root.visible = false
    this.gait = new CameoGait(GAIT.shade ?? HERO_GAIT, ENEMIES.shade.speed, 1, 31)
    this.shadow = makeBlobShadow(0.7)
    this.shadow.visible = false
    // Built with the mission, hidden: its programs link behind the loader.
    h.scene.add(this.root, this.shadow)
  }

  /** May it start with Flux at (px, pz)? In the pad, and clear of the door. */
  canStart(map: MapData, px: number, pz: number): boolean {
    return roomAt(map, px, pz) === this.room && Math.hypot(px - this.plan.gate[0], pz - this.plan.gate[1]) > SHADE_KEEP
  }

  /** Over the wall behind Flux (at px, pz), and in. */
  start(map: MapData, nav: Nav, px: number, pz: number): void {
    if (this.started || this.done) return
    this.started = true
    this.from = shadeFrom(map, nav, this.room, px, pz, this.plan.gate)
    this.yaw = Math.atan2(this.plan.gate[0] - this.from[0], this.plan.gate[1] - this.from[1])
    this.root.visible = true
    this.shadow.visible = true
    this.h.sfx('bladeWhoosh', px, pz)
    this.h.sfx('jump', this.from[0], this.from[1])
  }

  /** One step; Flux at (px, pz). */
  update(dt: number, px: number, pz: number): void {
    if (!this.started || this.done) return
    this.t += dt
    const t = this.t
    const r = this.root
    const [gx, gz] = this.plan.gate
    const [lx, lz] = this.plan.land
    let act: ShadeAct = 'idle'
    let k = 0
    if (t < SHADE_IN) {
      // Over Flux's head from behind, down into the corridor.
      const u = t / SHADE_IN
      const [fx, fz] = this.from
      r.position.set(fx + (gx - fx) * u, FROM_UP * (1 - u) + IN_RISE * 4 * u * (1 - u), fz + (gz - fz) * u)
      act = 'air'
      k = u
      this.gait.air(1, dt)
      this.gait.place(r.position.x, r.position.z, this.yaw)
    } else if (t < SHADE_IN + SHADE_STAND) {
      if (r.position.y > 0) {
        // Down: a crouched landing, sparks off the deck.
        r.position.set(gx, 0, gz)
        this.squash = 1
        this.h.fx.sparks(gx, 0.2, gz, '#b48cff', 14, 5, 0.18)
        this.h.fx.riseRing(gx, 0.08, gz, '#8a5cff', 1.1, 18)
        this.h.sfx('deckLand', gx, gz)
        this.h.shake(0.18)
      }
      // A look back at Flux, then round to the door.
      const s = t - SHADE_IN
      const want = s < SHADE_STAND * 0.7 ? Math.atan2(px - gx, pz - gz) : Math.atan2(lx - gx, lz - gz)
      this.turnTo(want, dt, 10)
      this.gait.air(0, dt)
      this.gait.step(gx, gz, this.yaw, dt)
    } else if (t < SHADE_IN + SHADE_STAND + SHADE_CROUCH) {
      this.turnTo(Math.atan2(lx - gx, lz - gz), dt, 14)
      this.gait.step(gx, gz, this.yaw, dt)
      act = 'crouch'
      k = (t - SHADE_IN - SHADE_STAND) / SHADE_CROUCH
    } else {
      if (!this.leftOff) {
        this.leftOff = true
        this.h.sfx('jump', gx, gz)
        this.h.fx.riseRing(gx, 0.08, gz, '#8a5cff', 1.2, 18)
      }
      // Up over the door, down past it, out of sight; gone as it lands.
      const u = Math.min(1, (t - SHADE_IN - SHADE_STAND - SHADE_CROUCH) / SHADE_OUT)
      r.position.set(gx + (lx - gx) * u, this.plan.top * 4 * u * (1 - u), gz + (lz - gz) * u)
      act = 'air'
      k = u
      this.gait.air(1, dt)
      this.gait.place(r.position.x, r.position.z, this.yaw)
      if (u >= 1) {
        this.h.sfx('deckLand', lx, lz)
        this.finish()
        return
      }
    }
    r.rotation.y = this.yaw
    this.squash = Math.max(0, this.squash - dt / 0.35)
    const sq = Math.max(this.squash * this.squash, act === 'crouch' ? 0.7 * Math.min(1, k) : 0)
    poseShade(this.rig, act, Math.min(1, Math.max(0, k)), sq, 1, t, this.gait.m)
    this.shadow.position.set(r.position.x, 0.02, r.position.z)
    this.shadow.scale.setScalar(Math.max(0.35, 1 - r.position.y / 8))
  }

  private turnTo(want: number, dt: number, rate: number): void {
    let d = want - this.yaw
    while (d > Math.PI) d -= Math.PI * 2
    while (d < -Math.PI) d += Math.PI * 2
    this.yaw += d * Math.min(1, dt * rate)
  }

  /** Gone (or never to come). */
  finish(): void {
    if (this.done) return
    this.done = true
    this.root.visible = false
    this.shadow.visible = false
  }

  dispose(): void {
    this.finish()
    this.root.removeFromParent()
    this.shadow.removeFromParent()
    this.shadow.geometry.dispose()
    this.rig.root.traverse(o => { if ((o as Mesh).isMesh) (o as Mesh).geometry.dispose() })
    this.rig.material.dispose()
    this.rig.glowMaterial.dispose()
  }
}
