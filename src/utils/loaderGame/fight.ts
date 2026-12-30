import { AUTO, CHARGE, CHARGED, foeAt, type Foe } from './logic'
import { DYING, FLY, RAISE } from './stage'

/**
 * The fight as it stands: no DOM, no GL. A press lays the gun, a hold charges it, the release fires; a beaten foe pops into bricks and coins and
 * the next one comes. `play.ts` moves it on and draws it, the test plays whole rounds of it.
 */
export interface Shot { at: number, big: boolean, spent: boolean, from: [number, number, number] }
export interface Fight {
  t: number
  n: number
  kind: Foe
  hp: number
  /** Since when a press is held (-1: none), and whether the gunner holds it himself. */
  hold: number
  own: boolean
  idle: number
  /** How far the gun is laid (0 to 1), and the releases still to be fired (charged ones: true). */
  up: number
  owed: boolean[]
  shots: Shot[]
  shotAt: number
  shotBig: boolean
  hitAt: number
  hitBig: boolean
  deadAt: number
  bornAt: number
  /** The gun's mouth as it stands now (the player's figure says where): a shot leaves from there. */
  mouth: [number, number, number]
}

export const newFight = (n: number): Fight => ({
  t: 0, n, ...foeAt(n), hold: -1, own: false, idle: 0, up: 0, owed: [], shots: [], shotAt: -9, shotBig: false, hitAt: -9, hitBig: false, deadAt: -9, bornAt: -9, mouth: [-0.2, 0.62, 0.38]
})

/** The soonest a shot follows another, and how many taps are remembered. */
const AGAIN = 0.11
const REMEMBERED = 4

/** The player's: it takes over from the gunner's own charge. */
export const press = (f: Fight): void => { f.idle = 0; f.own = false; f.hold = f.t }
export const release = (f: Fight, shoot: boolean): void => {
  if (f.hold < 0 || f.own) return
  if (shoot && f.owed.length < REMEMBERED) f.owed.push(f.t - f.hold >= CHARGE)
  f.hold = -1
}

/** `d` seconds on. */
export const advance = (f: Fight, d: number): void => {
  f.t += d
  const alive = f.hp > 0
  // Left alone he charges, waits for the foe to be there, and fires.
  if (f.hold < 0 || f.own) f.idle += d
  if (f.idle >= AUTO && !f.owed.length) {
    if (f.hold < 0) { f.hold = f.t; f.own = true }
    else if (f.t - f.hold > CHARGE + 0.15 && alive && f.t - f.bornAt > 0.35) { f.owed.push(true); f.hold = -1; f.own = false }
  }
  const ready = f.hold >= 0 || f.owed.length > 0 || f.t - f.shotAt < 0.6
  f.up = ready ? Math.min(1, f.up + d / RAISE) : Math.max(0, f.up - d / 0.3)
  if (f.owed.length && f.up >= 1 && f.t - f.shotAt >= AGAIN) {
    f.shotBig = f.owed.shift()!
    f.shotAt = f.t
    f.shots.push({ at: f.t, big: f.shotBig, spent: false, from: [...f.mouth] })
  }
  for (const s of f.shots) {
    if (s.spent || f.t - s.at < FLY[+s.big]!) continue
    // Nobody there to be hit: it flies on, and out (`stage.ts`).
    if (f.hp <= 0) { if (f.t - s.at > FLY[+s.big]! * 1.35) s.spent = true; continue }
    s.spent = true
    f.hp -= s.big ? CHARGED : 1
    f.hitAt = f.t
    f.hitBig = s.big
    if (f.hp <= 0) f.deadAt = f.t
  }
  f.shots = f.shots.filter(s => !s.spent)
  if (f.hp <= 0 && f.t - f.deadAt >= DYING) { Object.assign(f, foeAt(++f.n)); f.bornAt = f.t; f.deadAt = -9 }
}

/** Something moves that wants every picture. */
export const lively = (f: Fight): boolean => f.hold >= 0 || f.up > 0 || f.shots.length > 0 || f.hp <= 0 || f.t - f.hitAt < 0.8 || f.t - f.bornAt < 0.35
