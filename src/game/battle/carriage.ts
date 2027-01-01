import type { Structure } from './structure'

/**
 * ─── Castles that move (VITE_APP_BATTLE_MODES) ───────────────────────────────
 *
 * Some castles do not stand on the ground. A BATTLE ENGINE rolls to and fro on a row
 * of great wheels; a FLYING FORTRESS drifts on a rock that hangs from lift crystals.
 * They move in the player's turn and stop to shoot. What the reticle is on gets hit:
 * the gun leads by itself, the player only has to stay on a wall that moves.
 *
 * Wheels and crystals can be shot. With each one gone it is slower, and with half of
 * them gone the whole castle comes down on its foot: what stood over the broken ones
 * breaks, and the rest of the battle is one against a castle that stands still.
 *
 * This file is the rules and the motion, no three.js; `carrier.ts` draws it, and is
 * loaded only for a castle that moves.
 */
export type Carriage = 'rolls' | 'flies'
const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('modes')
/** (`?modes=on|off` pins it for a look, `?modes=rolls|flies` makes every castle one of them.) */
export const modes: { on: boolean; all: Carriage | null } = {
  on: asked ? asked !== 'off' : import.meta.env.VITE_APP_BATTLE_MODES === 'true',
  all: asked === 'rolls' || asked === 'flies' ? asked : null
}

/** The first battle engine; two castles later the first that flies; then they take turns, every other castle. */
const FIRST = 3
export const carriageOf = (n: number): Carriage | null =>
  !modes.on ? null : modes.all ?? (n < FIRST || n % 2 === 0 ? null : n % 4 === FIRST ? 'rolls' : 'flies')

interface Way {
  /** How high its floor is, and once it is down (m). */
  high: number
  rest: number
  /** How far to each side it goes, up and down, and how long there and back takes (s). */
  aside: number
  up: number
  lap: number
}
export const WAYS: Record<Carriage, Way> = {
  rolls: { high: 4.6, rest: 1.15, aside: 5, up: 0, lap: 12 },
  flies: { high: 9, rest: 1.35, aside: 3.6, up: 1.1, lap: 14 }
}
/** How long it takes to get going, and to stop (s). */
const EASE = 0.7
/** A wheel or crystal takes as many frames' strength. */
const HOLDS = 2.4
/** Of a blast beside it, it takes at most this share. */
const NEAR = 0.6
/** With all but the last of those it needs gone, it is this much slower. */
const LAME = 0.6

/** A wheel or a crystal: where it is, from the middle of the castle's foot. */
export interface Drive { readonly x: number; readonly y: number; readonly z: number; readonly r: number; hp: number; readonly max: number }
export interface Moved { dx: number; dy: number; landed: boolean }

/** The motion and what keeps it up. Moves the structure itself. */
export class Motion {
  readonly way: Way
  readonly drives: Drive[]
  /** So many gone and it comes down. */
  readonly needs: number
  state: 'moves' | 'falls' | 'down' = 'moves'
  /** Its own time: runs only while it moves. */
  private at = 0
  /** 0 it stands still .. 1 it moves. */
  going = 0
  private vy = 0
  private readonly out: Moved = { dx: 0, dy: 0, landed: false }

  constructor(readonly kind: Carriage, readonly castle: Structure, hp: number) {
    this.way = WAYS[kind]
    const deck = castle.deck = deckOf(castle)
    const n = kind === 'rolls' ? Math.round(castle.wide * 4 / 7.6) : castle.wide > 8 ? 4 : 3
    const span = deck.half - 2.6, r = kind === 'rolls' ? WHEEL : 1.9
    this.drives = Array.from({ length: n }, (_, k) => ({
      x: -span + 2 * span * k / (n - 1), y: kind === 'rolls' ? WHEEL - this.way.high : -3.1, z: deck.front + (kind === 'rolls' ? 0.45 : 0.3), r, hp: hp * HOLDS, max: hp * HOLDS
    }))
    this.needs = Math.ceil(n / 2)
    castle.y = this.way.high
  }

  get gone(): number { return this.drives.filter(d => d.hp <= 0).length }
  private get pace(): number { return 1 - LAME * Math.min(1, this.gone / Math.max(1, this.needs)) }

  private xAt(t: number): number { return this.way.aside * Math.sin(t * Math.PI * 2 / this.way.lap) }
  private yAt(t: number): number { return this.way.high + this.way.up * Math.sin(t * Math.PI * 4 / this.way.lap) }

  /** How far it will have gone in so many seconds: the gun leads by that. */
  ahead(s: number): { x: number; y: number } {
    if (this.state !== 'moves') return { x: 0, y: 0 }
    const t = this.at + s * this.pace * this.going
    return { x: this.xAt(t) - this.xAt(this.at), y: this.yAt(t) - this.yAt(this.at) }
  }

  step(dt: number, goes: boolean): Moved {
    const { castle, out } = this, x = castle.x, y = castle.y
    out.landed = false
    if (this.state === 'moves') {
      this.going = Math.max(0, Math.min(1, this.going + (goes ? dt : -dt) / EASE))
      this.at += dt * this.going * this.pace
      castle.x = this.xAt(this.at)
      castle.y = this.yAt(this.at)
    } else if (this.state === 'falls') {
      this.vy -= 17 * dt
      castle.y = Math.max(this.way.rest, castle.y + this.vy * dt)
      if (castle.y === this.way.rest) { this.state = 'down'; out.landed = true }
    }
    out.dx = castle.x - x
    out.dy = castle.y - y
    return out
  }

  /** Nothing holds it up any more. */
  drop(): void { if (this.state === 'moves') this.state = 'falls' }

  /** A blast at a point: gives back the wheels or crystals it broke. */
  blast(x: number, y: number, z: number, power: number, reach: number): Drive[] {
    if (this.state !== 'moves') return []
    const broke: Drive[] = []
    for (const d of this.drives) {
      if (d.hp <= 0) continue
      const off = Math.max(0, Math.hypot(x - this.castle.x - d.x, y - this.castle.y - d.y, z - d.z) - d.r)
      if (off >= reach) continue
      d.hp -= power * (off < 0.4 ? 1 : NEAR * (1 - off / reach))
      if (d.hp <= 0) broke.push(d)
    }
    if (this.gone >= this.needs) this.drop()
    return broke
  }

  /** The first of it on the way from a to b: a wheel or crystal, or (`drive` null) the floor and what is under it. */
  strike(ax: number, ay: number, az: number, bx: number, by: number, bz: number): { drive: Drive | null; x: number; y: number; z: number } | null {
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay, bz - az) / 0.25)), { castle } = this, deck = castle.deck!
    for (let s = 0; s <= n; s++) {
      const t = s / n, x = ax + (bx - ax) * t, y = ay + (by - ay) * t, z = az + (bz - az) * t
      const px = x - castle.x, py = y - castle.y
      if (z > deck.front + 3 || z < deck.back) continue
      if (this.state === 'moves') for (const d of this.drives) {
        if (d.hp <= 0 || Math.abs(z - d.z) > (this.kind === 'rolls' ? 0.7 : d.r)) continue
        if (Math.hypot(px - d.x, py - d.y) < d.r + 0.25) return { drive: d, x, y, z }
      }
      if (z > deck.front || py > 0 || Math.abs(px) > deck.half) continue
      // Under the wheels' floor there is only air and axles; the rock gets narrower
      const under = -py / (this.state === 'moves' ? ROCK : 1.4)
      if (this.kind === 'rolls' ? py > -1.2 : under < 1 && Math.abs(px) < deck.half * (1 - 0.8 * under)) return { drive: null, x, y, z }
    }
    return null
  }

  /** The columns whose foot breaks as it lands: over every wheel or crystal that is gone. */
  weakFeet(): Set<number> {
    const out = new Set<number>()
    for (const d of this.drives) if (d.hp <= 0) out.add(Math.max(0, Math.min(this.castle.wide - 1, Math.floor(d.x / 4 + this.castle.wide / 2))))
    return out
  }
}

/** A great wheel's radius, and how far the rock hangs down. */
export const WHEEL = 2.6
export const ROCK = 6
const deckOf = (s: Structure): { half: number; front: number; back: number } => ({ half: s.wide * 2 + 1.7, front: s.z + 1.9, back: s.z - s.deep * 4 - 1.3 })
