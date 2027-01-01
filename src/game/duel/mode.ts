import type { PerspectiveCamera, Scene } from 'three'
import type { GameMode } from '../engine/app'
import type { BattleMode } from '../battle/mode'
import { hud } from '../battle/hud'
import { mostStops } from '../battle/rules'
import { sfx } from '../audio/sfx'
import { DUEL_BALLS, DUEL_CLOCK, DUEL_KEYS, duel, other, type Side } from './state'

export { DUEL_LEVELS, SIDE_COLORS, duelPlan, redCoat } from './plan'

/**
 * ─── Castle against castle ───────────────────────────────────────────────────
 *
 * Two battles side by side, each from behind one player's gun: in Blue's the
 * castle over the river is Red's, in Red's it is Blue's. Only the one whose turn
 * it is runs and is drawn. What a player's own castle has lost shows on the walls
 * in front of them.
 */

/** From the end of a volley to the cut, and how long the sign stays (s). */
const CUT_AT = 0.9
const SIGN_FOR = 1.2
/** So long after a cut nobody can fire by mistake. */
const HANDS_OFF = 0.45

export class DuelMode implements GameMode {
  /** A round is over (`flow.ts` shows the score). */
  onRound: ((winner: Side) => void) | null = null
  onEnter: (() => void) | null = null
  private at: Side = 0
  private clock = DUEL_CLOCK
  private real = 0
  private readonly todo: { at: number; run: () => void }[] = []
  private readonly seen = [false, false]
  private readonly keys = new Set<string>()
  private turns = 0

  /** `worlds[0]`: from behind Blue's gun. */
  constructor(private readonly worlds: readonly [BattleMode, BattleMode]) {
    for (const s of [0, 1] as const) {
      const w = worlds[s]
      w.onTurn = () => this.hand(other(s))
      w.onEnd = (won) => { if (won) this.sign(s ? 'won1' : 'won0', 60); this.onEnd?.(won) }
      w.onResult = () => { duel.winner = s; duel.wins[s]++; this.onRound?.(s) }
    }
  }

  onEnd: ((won: boolean) => void) | null = null

  /** The battle on the screen (the mouse aims in it, whoever's turn it is). */
  get battle(): BattleMode { return this.worlds[this.at] }
  get scene(): Scene { return this.battle.scene }
  get camera(): PerspectiveCamera { return this.battle.camera }
  get measured(): boolean { return this.battle.measured }
  lighten(): void { for (const w of this.worlds) w.lighten() }
  resize(w: number, h: number): void { for (const o of this.worlds) o.resize(w, h) }
  update(): void { /* all of it is in `render`, as in the battles */ }

  enter(): void {
    this.at = duel.starts
    Object.assign(duel, { on: true, hp: [1, 1], winner: -1, sign: '', turn: duel.starts, refusedId: 0 })
    window.addEventListener('keydown', this.down)
    window.addEventListener('keyup', this.up)
    window.addEventListener('blur', this.release)
    this.onEnter?.()
    this.sign(duel.starts ? 'turn1' : 'turn0', 2.6)
    this.go(duel.starts)
  }

  private after(s: number, run: () => void): void { this.todo.push({ at: this.real + s, run }) }

  private sign(what: typeof duel.sign, seconds: number): void {
    duel.sign = what
    this.after(seconds, () => { if (duel.sign === what) duel.sign = '' })
  }

  /** The volley is over: the other one's turn. */
  private hand(to: Side): void {
    this.release()
    this.sign(to ? 'turn1' : 'turn0', CUT_AT + SIGN_FOR)
    sfx('horn', to ? 0.4 : -0.4, 0.7)
    this.after(CUT_AT, () => this.go(to))
  }

  private go(side: Side): void {
    this.at = duel.turn = side
    const w = this.battle, balls = this.turns++ ? DUEL_BALLS : DUEL_BALLS / 2
    duel.stops = duel.stopsMax = mostStops(balls)
    this.setClock(DUEL_CLOCK)
    w.wornTo(this.worlds[other(side)].health)
    w.load(balls)
    if (this.seen[side]) w.takeTurn()
    else { this.seen[side] = true; w.enter() }
  }

  private setClock(s: number): void {
    this.clock = s
    const n = Math.max(0, Math.ceil(s))
    if (n === duel.seconds) return
    duel.seconds = n
    if (n > 0 && n <= 5) sfx('uiClick', 0, 1)
  }

  render(alpha: number, dt: number): void {
    this.real += Math.min(0.1, dt)
    for (let n = this.todo.length - 1; n >= 0; n--) {
      const t = this.todo[n]!
      if (t.at <= this.real) { this.todo.splice(n, 1); t.run() }
    }
    if (hud.phase === 'aim' && dt > 0) {
      this.setClock(this.clock - Math.min(0.1, dt))
      // (Nobody waits for ever.)
      if (this.clock <= 0) this.battle.fire()
    }
    this.battle.render(alpha, dt)
    for (const s of [0, 1] as const) {
      const left = this.worlds[other(s)].health
      if (left !== duel.hp[s]) duel.hp[s] = left
    }
  }

  // ─── Keys ──────────────────────────────────────────────────────────────────

  /** One of the two presses fire: the gun, or at the balls of the other one. */
  press(side: Side): void {
    const w = this.battle
    if (side === duel.turn) {
      if (hud.phase === 'aim' && this.clock > DUEL_CLOCK - HANDS_OFF) return
      w.fire()
      return
    }
    if (duel.winner >= 0 || hud.phase === 'intro' || hud.phase === 'won' || hud.phase === 'over') return
    if (duel.stops > 0 && w.intercept()) { duel.stops--; return }
    duel.refusedId++
    sfx('denied')
  }

  private steer(): void {
    const k = DUEL_KEYS[duel.turn]!, s = this.battle.steer
    s.x = (this.keys.has(k.right) ? 1 : 0) - (this.keys.has(k.left) ? 1 : 0)
    s.y = (this.keys.has(k.up) ? 1 : 0) - (this.keys.has(k.down) ? 1 : 0)
  }

  private readonly down = (e: KeyboardEvent): void => {
    if (!this.live() || e.ctrlKey || e.metaKey || e.altKey) return
    for (const s of [0, 1] as const) {
      const k = DUEL_KEYS[s]!
      if (k.fire.includes(e.code)) { e.preventDefault(); if (!e.repeat) this.press(s); return }
      if (e.code !== k.up && e.code !== k.down && e.code !== k.left && e.code !== k.right) continue
      e.preventDefault()
      this.keys.add(e.code)
      this.steer()
    }
  }
  private readonly up = (e: KeyboardEvent): void => { if (this.keys.delete(e.code)) this.steer() }
  private readonly release = (): void => { this.keys.clear(); for (const w of this.worlds) w.steer.x = w.steer.y = 0 }
  /** Nothing is over it (`flow.ts` knows). */
  live: () => boolean = () => true

  /** (`app.ts`: the loop stops.) */
  held(on: boolean): void { if (on) this.release() }

  dispose(): void {
    window.removeEventListener('keydown', this.down)
    window.removeEventListener('keyup', this.up)
    window.removeEventListener('blur', this.release)
    for (const w of this.worlds) w.dispose()
    duel.on = false
    duel.sign = ''
  }
}
