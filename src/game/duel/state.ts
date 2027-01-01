import { reactive } from 'vue'
import { touchFirst } from '../engine/touch'

/**
 * ─── Two players (VITE_APP_TWO_PLAYERS) ──────────────────────────────────────
 *
 * Two people at one computer, castle against castle: Blue on the left of the
 * keyboard, Red on the right. They fire in turn; whoever does not fire can shoot
 * some of the balls down. This module is small and always there; the mode
 * (`mode.ts`) and its interface come when somebody asks for them.
 */
const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('duel')
/** (`?duel=on|off` pins it for a look.) */
export const twoPlayers = { on: asked ? asked === 'on' : import.meta.env.VITE_APP_TWO_PLAYERS === 'true' }
/** It takes a keyboard for two: computers only. */
export const canDuel = (): boolean => twoPlayers.on && !touchFirst()

/** 0: Blue, 1: Red. */
export type Side = 0 | 1
export const other = (s: Side): Side => s ? 0 : 1

/** The castles to choose from: the first five are built by hand and the same on every computer. */
export const DUEL_CASTLES = 5
/** Balls a volley; the very first one of a round has half of them, or whoever begins would win too often. */
export const DUEL_BALLS = 8
/** Seconds to aim. Then the gun fires by itself. */
export const DUEL_CLOCK = 20

/** What the keys do. By place, whatever is written on them. */
export const DUEL_KEYS: readonly { readonly up: string; readonly left: string; readonly down: string; readonly right: string; readonly fire: readonly string[] }[] = [
  { up: 'KeyW', left: 'KeyA', down: 'KeyS', right: 'KeyD', fire: ['Space'] },
  { up: 'ArrowUp', left: 'ArrowLeft', down: 'ArrowDown', right: 'ArrowRight', fire: ['Enter', 'NumpadEnter'] }
]

export type DuelSign = '' | 'turn0' | 'turn1' | 'won0' | 'won1'

export const duel = reactive({
  /** The battle on the screen is one of two players. */
  on: false,
  castle: 1,
  /** Rounds won. */
  wins: [0, 0] as [number, number],
  /** Who begins this round, whose turn it is, who has won it (-1: nobody yet). */
  starts: 0 as Side,
  turn: 0 as Side,
  winner: -1 as Side | -1,
  /** What is left of each castle (0: it falls). */
  hp: [1, 1] as [number, number],
  /** Balls of this volley the other one can still shoot down, and how many it were. */
  stops: 0,
  stopsMax: 0,
  /** Counts up when a shot at the balls was not possible. */
  refusedId: 0,
  /** Seconds left to aim. */
  seconds: DUEL_CLOCK,
  sign: '' as DuelSign
})
