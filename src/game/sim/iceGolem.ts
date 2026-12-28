import type { Enemy, World } from './world'
import type { Room } from '../world/levelGen'
import { hasLineOfSight } from '../world/nav'
import { newBodyDyn, stepBodyDyn, WALKER } from '../models/bodyDyn'
import { ICE_GOLEM_SCALE } from '../models/iceGolem'
import { ICEBREAKER_AI, type BruteMem } from './miniBoss/icebreakerBrute'

/**
 * ─── The Ice Golem (Glacier Run, #246) ───────────────────────────────────────
 *
 * The Icebreaker Brute's wild cousin, grown out of the glacier: an ordinary
 * machine with a mini-boss's hands. It fights with the Brute's own module
 * (`miniBoss/icebreakerBrute.ts`: ice spikes, ice boulder, ice shield) and adds an
 * ice breath, a cone of frost that hurts and chills. A champion and an elite slam
 * in a fan from half health on.
 *
 * It is ice all through: fire is its bane. The Blaze Master's Flame Wave hits it
 * FIRE_ON_ICE times as hard, burns it as hard again, and breaks its shield. Atlas
 * says so each time Flux walks in on one (`warn.iceGolem`).
 *
 * This file is only what lies between that module and `updateEnemy`: its scratch
 * hangs on the machine (`Enemy.iceFoe`), not in `Enemy.challenge` (that is the
 * challenge room's: a health bar, a name card, its own loot).
 */

/** The Flame Wave (and the burn it leaves) on an Ice Golem. */
export const FIRE_ON_ICE = 3
/** Made of cold: the Frost Master (his double at the Twin Masters' too), the Icebreaker Brute and the Ice Golem, its like. The Ice Lance
 *  hurts them, but never freezes them. */
export const freezeProof = (e: Enemy): boolean =>
  !!e.iceFoe || e.bossId === 'frostMaster' || e.echoOf === 'frostMaster' || e.challenge?.spec.id === 'icebreakerBrute'
/** It starts nothing on a Flux farther off than this (m), nor one this much higher or lower (m). */
const SIGHT = 17
const STEP = 1.7

export interface IceState { mem: BruteMem; reeled: boolean }

const roomOf = (w: World, e: Enemy): Room => w.map.rooms[e.room]!

export const newIceState = (e: Pick<Enemy, 'elite' | 'champion'>, size: number): IceState => {
  const mem = ICEBREAKER_AI.init(e as Enemy)
  mem.wild = { size, grim: e.elite || !!e.champion }
  // (Its first move is not its shield)
  mem.sinceShield = 0
  return { mem, reeled: false }
}

/** Its fight, a step on (`updateEnemy`'s engage, tele, act and recover). */
export const iceFight = (w: World, e: Enemy, dt: number): void => {
  const s = e.iceFoe!
  s.reeled = false
  if (e.state === 'engage' && e.cd < 0.25) {
    // Nothing winds up at a Flux it does not see, or who stands on another floor
    const far = Math.hypot(w.player.x - e.x, w.player.z - e.z) > SIGHT || Math.abs((w.player.y ?? 0) - (e.floor ?? 0)) > STEP
    if (far || !hasLineOfSight(w.nav, e.x, e.z, w.player.x, w.player.z)) e.cd = 0.25
  }
  ICEBREAKER_AI.fight(w, e, s.mem, roomOf(w, e), dt)
}

/** Standing by (asleep, waking, reeling, dead): what it left on the floor and in the air runs on. */
export const iceIdle = (w: World, e: Enemy, dt: number): void => {
  const s = e.iceFoe!
  if (e.state === 'stun' || e.state === 'dead') {
    if (!s.reeled) ICEBREAKER_AI.clear!(w, e, s.mem)
    s.reeled = true
  }
  ICEBREAKER_AI.reeling!(w, e, s.mem, dt)
}

/** After its body has moved: the lean, bank and flinch every mini-boss has (view only). */
export const iceBody = (e: Enemy, dt: number): void =>
  stepBodyDyn((e.mo.body ??= newBodyDyn(e.rig.root.scale.x)), e, WALKER, dt)

/** Its shield is up toward the shot. */
export const iceGuarded = (e: Enemy, fromX: number, fromZ: number): boolean =>
  // (What burns on it comes from no side)
  !!e.iceFoe && (fromX !== e.x || fromZ !== e.z) && ICEBREAKER_AI.guarded!(e, e.iceFoe.mem, fromX, fromZ)

/** Its pose for the frame, and all of its ice and frost (dead too: the spikes it
 *  raised sink, its frost thins out). */
export const drawIce = (e: Enemy, time: number): void => {
  ICEBREAKER_AI.pose(e, e.iceFoe!.mem, time)
  const b = e.mo.body
  if (!b) return
  const r = e.rig.root
  r.rotation.x = b.pitch
  r.rotation.z = b.roll
  r.scale.set(b.base * (1 - 0.5 * b.sq), b.base * (1 + b.sq), b.base * (1 - 0.5 * b.sq))
}

/** The size its rig is drawn at. */
export const iceSize = (elite: boolean): number => ICE_GOLEM_SCALE * (elite ? 1.18 : 1)
