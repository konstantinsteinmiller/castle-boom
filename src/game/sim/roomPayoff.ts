import { CELL, cellCenter, type Door, type MapData } from '../world/levelGen'
import { floorAt, hasLineOfSight, walkableLine, type Nav } from '../world/nav'
import { tossableTo } from './pickupToss'
import type { Enemy } from './world'

/**
 * ─── An early tutorial room's payoff (Event-Analysis 2.8.3) ─────────────────
 *
 * The 2.8.3 Fit test lost 9–15 % of the players in each of the first six
 * tutorial rooms, and the idle nudge fired in 58–77 % of their visits: the
 * room was done and nothing was left in it but an empty floor and a door.
 * Every build changed what is IN those rooms; none changed how they end. Now,
 * in the walkthrough's first rooms (`PAYOFF_ROOMS`):
 *
 *   1. the last machine down raises a ROOM CLEARED card (half the boss's,
 *      `banner.roomCleared`);
 *   2. its bolts spill as a TRAIL toward the way on (`trailSpots`), and the
 *      usual pickup magnet pulls each one in as Flux walks past it: walking
 *      on is collecting. The after-fight vacuum leaves them lying;
 *   3. as the door opens, the next room's first machine steps into its
 *      doorway, in plain view through it, and backs off as Flux comes
 *      (`DoorTease`); one that cannot walk there (a turret, none at all) is
 *      heard behind it instead.
 *
 * No room was shortened and no path changed. Pure planning plus one small
 * state machine; the mission feeds it.
 */

/** The walkthrough's first rooms (by their place on its path) that pay off. */
export const PAYOFF_ROOMS = 5
/** The trail's spacing and length (m, bolts). */
export const TRAIL_STEP = 1.3
export const TRAIL_MAX = 9
/** The trail starts this far from the wreck and stops this far short of the door's cell centre (m). */
const TRAIL_FROM = 1.1
const TRAIL_SHORT = 1.4

/** One of room `room`'s own machines still stands: not a spy cam, a bonus,
 *  an optional one, a puzzle's fixture, a boss or a sleeping crate golem. */
export const ownStanding = (enemies: readonly Enemy[], room: number): boolean =>
  enemies.some(e => e.room === room && e.state !== 'dead' && !e.boss && !e.fixture && !e.bonus && !e.optional && !e.spyCam && !e.dormant && !e.sky)

/** The door's cell centre. */
export const doorCentre = (d: Door): [number, number] => [cellCenter(d.i), cellCenter(d.j)]

/**
 * The spots of a trail from (sx, sz) in room `room` toward door `d`: every
 * TRAIL_STEP along the straight line, each on open floor of the room with a
 * clear throw from the wreck. Empty when the wreck lies at the door already.
 */
export const trailSpots = (nav: Nav, sx: number, sz: number, room: number, d: Door): Array<[number, number]> => {
  const [tx, tz] = doorCentre(d)
  const len = Math.hypot(tx - sx, tz - sz)
  const out: Array<[number, number]> = []
  if (len < TRAIL_FROM + TRAIL_SHORT) return out
  const ref = floorAt(nav, sx, sz)
  if (ref === -Infinity) return out
  const ux = (tx - sx) / len
  const uz = (tz - sz) / len
  for (let s = TRAIL_FROM; s <= len - TRAIL_SHORT && out.length < TRAIL_MAX; s += TRAIL_STEP) {
    const x = sx + ux * s
    const z = sz + uz * s
    if (tossableTo(nav, sx, sz, x, z, ref, room)) out.push([x, z])
  }
  return out
}

// ─── The doorway teaser ─────────────────────────────────────────────────────

/** Where the teaser stands: this many cells into the next room along the door's line. */
const PEEK_CELLS = [1.5, 2.5, 3.5]
/** Flux this close to the peek spot (m): it backs off. */
export const BACK_OFF_R = 7
/** Its walk to the doorway and back (m/s): at least this brisk. */
export const TEASE_SPEED = 2.2
/** It walks there only from this close (m). */
const TEASE_REACH = 12

/** A machine that can take the stroll: awake to nothing, its own legs or rotors. */
export const teaseable = (e: Enemy): boolean =>
  e.state === 'idle' && !e.awake && !e.hold && !e.spyCam && !e.bonus && !e.optional && !e.boss && !e.fixture && !e.dormant && !e.offstage && !e.ambush &&
  !e.awaitDrop && !e.challenge && !e.buried && !e.pounce && !e.golem && !e.spot && !e.sky && e.def.speed > 0 &&
  e.hang === undefined

/** The spot just inside the next room on door `d`'s line, open to walk on. */
export const peekSpot = (nav: Nav, map: MapData, d: Door, next: number): [number, number] | null => {
  const [cx, cz] = doorCentre(d)
  for (const n of PEEK_CELLS) {
    const x = d.axis === 'x' ? cx + d.dir * n * CELL : cx
    const z = d.axis === 'z' ? cz + d.dir * n * CELL : cz
    const i = Math.floor(x / CELL)
    const j = Math.floor(z / CELL)
    if (i < 0 || j < 0 || i >= map.w || j >= map.h) continue
    if (map.room[j * map.w + i] !== next || nav.solid[j * map.w + i]) continue
    return [x, z]
  }
  return null
}

export type TeasePlan =
  | { kind: 'peek'; e: Enemy; spot: [number, number]; home: [number, number]; door: [number, number] }
  | { kind: 'heard'; door: [number, number]; e: Enemy | null }

/** The teaser for door `d` into room `next`: the machine there nearest its
 *  doorway that can walk to it in a clear line, else a sound behind the door. */
export const planTease = (nav: Nav, map: MapData, enemies: readonly Enemy[], d: Door, next: number): TeasePlan => {
  const door = doorCentre(d)
  const spot = peekSpot(nav, map, d, next)
  const mine = enemies.filter(e => e.room === next && e.state !== 'dead' && !e.boss && !e.spyCam && !e.bonus && !e.optional)
  if (spot) {
    let best: Enemy | null = null
    let bestD = Infinity
    for (const e of mine) {
      if (!teaseable(e)) continue
      const dist = Math.hypot(e.x - spot[0], e.z - spot[1])
      if (dist > TEASE_REACH || dist >= bestD) continue
      const flyer = e.def.fly > 0
      if (!hasLineOfSight(nav, e.x, e.z, spot[0], spot[1])) continue
      if (!flyer && nav.map.terrain && !walkableLine(nav, e.x, e.z, spot[0], spot[1])) continue
      best = e
      bestD = dist
    }
    if (best) return { kind: 'peek', e: best, spot, home: [best.x, best.z], door }
  }
  return { kind: 'heard', door, e: mine[0] ?? null }
}

export type TeasePhase = 'out' | 'wait' | 'back' | 'done'

/**
 * One peek: out to the doorway, a look through it at Flux, back home when he
 * comes (or walks into the room: then it is a fight like any other). Drives
 * the machine through `Enemy.tease` (its idle walks there, never waking from
 * sight meanwhile); a hit, a wake or a death ends it at once.
 */
export class DoorTease {
  phase: TeasePhase = 'out'
  constructor(readonly plan: Extract<TeasePlan, { kind: 'peek' }>) {
    const { e, spot, door } = plan
    e.tease = { x: spot[0], z: spot[1], lx: door[0], lz: door[1], back: false }
  }

  /** One step, Flux at (px, pz) in room `fluxRoom`. Returns the phase it entered, if it changed. */
  update(px: number, pz: number, fluxRoom: number): TeasePhase | null {
    const { e, spot, home, door } = this.plan
    if (this.phase === 'done') return null
    if (e.state !== 'idle' || e.awake || !e.tease) return this.end()
    // In its room: no more act, the room's fight is his to start.
    if (fluxRoom === e.room) return this.end()
    const near = Math.hypot(px - spot[0], pz - spot[1]) < BACK_OFF_R
    if (this.phase === 'out' && arrived(e)) {
      this.phase = near ? 'back' : 'wait'
      if (this.phase === 'back') e.tease = { x: home[0], z: home[1], lx: door[0], lz: door[1], back: true }
      return this.phase
    }
    if ((this.phase === 'wait' || this.phase === 'out') && near) {
      this.phase = 'back'
      e.tease = { x: home[0], z: home[1], lx: door[0], lz: door[1], back: true }
      return this.phase
    }
    if (this.phase === 'back' && arrived(e)) return this.end()
    return null
  }

  /** Over: the machine is its own again. */
  end(): TeasePhase {
    this.plan.e.tease = undefined
    this.phase = 'done'
    return 'done'
  }
}

const arrived = (e: Enemy): boolean => !!e.tease && Math.hypot(e.x - e.tease.x, e.z - e.tease.z) < 0.2
