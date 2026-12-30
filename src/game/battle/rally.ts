import type { ShooterKind } from '../data/castles'

/**
 * ─── Return to Sender (VITE_APP_RETURN_TO_SENDER) ────────────────────────────
 *
 * The first shot of every enemy turn comes at our gunner himself, and alone. Early
 * a small gun can still shoot it down, the safe way. In its last moment, as the
 * ring round it locks in gold, a tap makes him strike it back: a mage strikes it
 * back again, each time faster and bigger, until one of the two misses it and
 * takes it at the size it has grown to. The other shots wait for the rally's end.
 */
const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('return')
/** (`?return=on|off` pins it for a look.) */
export const returns = { on: asked ? asked === 'on' : import.meta.env.VITE_APP_RETURN_TO_SENDER === 'true' }

/** Whose shot it is: a mage before ice, and iron, which nobody over there strikes back, last. */
export const RALLY_ORDER: readonly ShooterKind[] = ['fire', 'ice', 'cannon']

/** The gold moment in real seconds, for the 1st, 2nd... return: wide at first, and only a rally makes it tight. */
const MOMENT = [0.8, 0.66, 0.58, 0.52, 0.47, 0.43, 0.4]
/** While it is being learned the ball all but stands still for this long. */
const LEARNING = 2.4
/** A tap this much too soon (real s) is still a return: a finger that was right must not be told it was wrong. */
export const TOO_SOON = 0.12
export const momentFor = (returned: number, learning: boolean): number => learning ? LEARNING : MOMENT[Math.min(returned, MOMENT.length - 1)]!
/** How slow the battle runs in that moment. (Whoever asked for calm motion gets the time, not the slow motion.) */
export const slowFor = (learning: boolean, calm: boolean): number => learning ? 0.15 : calm ? 1 : 0.5

/** Seconds of flight over to them after the `n`th return (1...), and back to us. */
export const thereFor = (n: number): number => Math.max(0.6, 1.05 * Math.pow(0.92, n - 1))
export const backFor = (n: number): number => Math.max(0.85, 1.35 * Math.pow(0.92, n - 1))
/** How much bigger than when it set out the ball is after `n` returns. */
export const sizeFor = (n: number): number => Math.min(3, 1 + 0.32 * n)
/**
 * What it breaks over there: it ploughs on into the castle, a blow for every return
 * (at most five), each against one of our own cannonballs.
 */
export const breaksFor = (n: number): { blows: number; power: number; reach: number } => ({ blows: Math.min(5, n), power: 0.8 + 0.4 * n, reach: Math.min(1.8, 1 + 0.12 * n) })
/** What it costs us if we miss, against the shot it began as. */
export const costsFor = (n: number): number => Math.min(2.2, 1 + 0.2 * n)

/** How often she strikes it back before she misses: 1 or 2 at the first castle, up to 5 later. A cannoneer never does. */
export const holdsFor = (kind: ShooterKind, castle: number, dice: number): number =>
  kind === 'cannon' ? 0 : 1 + Math.floor(dice * Math.min(5, 1.5 + castle * 0.5))
