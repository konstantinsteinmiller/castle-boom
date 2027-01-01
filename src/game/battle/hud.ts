import { shallowReactive } from 'vue'
import type { Difficulties } from '@/utils/enums'
import { FIRST_BALLS } from '../data/upgrades'
import type { Gag } from './gags'

/**
 * ─── What the screen shows of a battle ───────────────────────────────────────
 * Written when it changes, never per frame; what moves every frame (the reticle)
 * is an element the mode moves itself (`aimEl`).
 */
export type BattlePhase = 'none' | 'intro' | 'aim' | 'volley' | 'watch' | 'enemy' | 'hook' | 'dragon' | 'won' | 'lost' | 'over'

export const hud = shallowReactive({
  phase: 'none' as BattlePhase,
  /** 1 for the first castle. */
  castle: 1,
  color: '#e23c4e',
  /** How much of the castle's strength is left (0: it comes down), and of the fort's. */
  castle01: 1,
  fort01: 1,
  fort: 100,
  fortMax: 100,
  /** Balls still in the volley, and all of them. */
  balls: FIRST_BALLS,
  ballsMax: FIRST_BALLS,
  /** Small guns ready to shoot something down, and all of them. */
  guard: 1,
  guardMax: 1,
  /** Balls of this volley they have shot down; `stoppedId` counts up with each. */
  stopped: 0,
  stoppedId: 0,
  /** Living shooters, by kind. */
  guns: 0,
  mages: 0,
  frost: 0,
  /** Percent of the castle the last volley brought down; `burstId` counts up with each. */
  burst: 0,
  burstId: 0,
  /** A tap that could not be answered (no small gun is ready). */
  refusedId: 0,
  /** An enemy shot is in the air and can be shot down. */
  incoming: false,
  /** The shot at our gunner can be struck back right now (`rally.ts`). */
  gold: false,
  /** Returns so far in the rally that is on (0: none is), and the most this player ever made. */
  rally: 0,
  rallyBest: 0,
  /** Counts up with each of the player's returns. */
  returnedId: 0,
  /** The harpoon can be thrown right now (`harpoon.ts`); counts up with each that bites. */
  hook: false,
  hookedId: 0,
  /** The dragon beside our gun (`data/dragon.ts`): his step (0: none), how full his meter is (0..1), great blows in a row. */
  dragon: 0,
  meter: 0,
  combo: 0,
  /** He has grown since the player last looked. */
  grown: false,
  /** His egg hatches: no sign over it. */
  hatching: false,
  /** He waits for his line; counts up with each line drawn, and with each call he could not follow. */
  drawing: false,
  /** The line is being drawn. */
  inked: false,
  burnedId: 0,
  dragonNoId: 0,
  /** What the speech bubble shows (`gags.ts`): the king's ('': there is none), or our gunner's of how he paid for it. */
  gag: '' as '' | Gag,
  gagPaid: false,
  /** The end's banner is up. */
  ended: '' as '' | 'won' | 'lost',
  /** Our soldiers cheer round their flag: the banner stays below them. */
  crowd: false,
  /** Volleys fired so far. */
  volleys: 0
})

export interface BattleResult {
  won: boolean
  castle: number
  difficulty: Difficulties
  /** 1..3 for a win, 0 for a loss. */
  stars: number
  volleys: number
  /** Shooters knocked off the walls. */
  felled: number
  shotDown: number
  fort01: number
  /** How much of the castle was broken (0..1). */
  broken: number
  /** The longest rally: how often the player struck one shot back. */
  rally?: number
  /** How full the dragon's meter is now; and he hatched after this battle. */
  meter?: number
  hatched?: boolean
}

export const link: {
  /** The reticle's element: the mode moves it. */
  aimEl: HTMLElement | null
  /** What goes with the enemy shot nearest to landing (the lesson's finger). */
  shotEl: HTMLElement | null
  /** Whether the player still has to learn to strike a shot back (the lessons know). */
  learning: () => boolean
  /** Whether they still have to learn the harpoon. */
  hooking: () => boolean
  /** The time left to throw it: the mode shortens it. */
  hookEl: HTMLElement | null
  /** The speech bubble. */
  gagEl: HTMLElement | null
} = { aimEl: null, shotEl: null, learning: () => false, hooking: () => false, hookEl: null, gagEl: null }
