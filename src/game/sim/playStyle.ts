/**
 * ─── How the player fights ──────────────────────────────────────────────────
 *
 * Not how well (`skill.ts`) but in which way: how far off he stays, how much of
 * his fire is charged, how quickly he fires, whether he runs sideways and to
 * which side, whether he slides out of an attack or takes it on the shield.
 * Running averages, kept in the profile, fed by `Foresight` and the mission.
 * His Shade in the Vex Fortress fights by it (`miniBoss/mirrorShade.ts`, #251).
 * Pure; pinned by `tests/game/mirrorShade.test.ts`.
 */

export interface Style {
  /** The distance he keeps to the nearest machine (m). */
  dist: number
  /** Share of his aimed shots that are charged. */
  charged: number
  /** Aimed shots a second while he is fought. */
  rate: number
  /** Share of the fight he runs across a machine's line, and how often he turns round (1/s). */
  strafe: number
  turns: number
  /** Which way round he runs (−1..1; + is to his right as he faces it). */
  side: number
  /** Of the attacks he answers with a slide or the shield: the share he slides. */
  slide: number
}
export type StyleId = keyof Style
export const STYLE_IDS: readonly StyleId[] = ['dist', 'charged', 'rate', 'strafe', 'turns', 'side', 'slide']

/** A player nobody has seen fight. */
export const STYLE_START: Readonly<Style> = { dist: 7, charged: 0.3, rate: 1.4, strafe: 0.5, turns: 0.5, side: 0, slide: 0.5 }
const RANGE: Readonly<Record<StyleId, readonly [number, number]>> = {
  dist: [2, 16], charged: [0, 1], rate: [0.2, 6], strafe: [0, 1], turns: [0, 3], side: [-1, 1], slide: [0, 1]
}

/** The fight is judged in pieces of this long (s). */
export const STYLE_BEAT = 4
const RATE_BEAT = 0.12
const RATE_ONE = 0.06
/** Faster than this across the line is running sideways (m/s). */
const ACROSS = 1.4

const fit = (id: StyleId, n: number): number => Math.max(RANGE[id][0], Math.min(RANGE[id][1], n))

export class PlayStyle {
  readonly is: Style
  changed = false
  private t = 0
  private dist = 0
  private shots = 0
  private across = 0
  private net = 0
  private turned = 0
  private way = 0

  /** `saved`: as `save()` gave it (anything else: a stranger). */
  constructor(saved?: unknown) {
    const ok = Array.isArray(saved) && saved.length === STYLE_IDS.length && saved.every(n => typeof n === 'number' && Number.isFinite(n))
    this.is = Object.fromEntries(STYLE_IDS.map((id, i) => [id, ok ? fit(id, (saved as number[])[i]!) : STYLE_START[id]])) as unknown as Style
  }

  save(): number[] {
    this.changed = false
    return STYLE_IDS.map(id => Math.round(this.is[id] * 100) / 100)
  }

  private note(id: StyleId, x: number, k: number): void {
    this.is[id] = fit(id, this.is[id] + (x - this.is[id]) * k)
    this.changed = true
  }

  /** `dt` s of being fought by a machine `d` m off, him moving `across` its line at that many m/s (+: to his right). */
  fought(dt: number, d: number, across: number): void {
    this.t += dt
    this.dist += d * dt
    if (Math.abs(across) > ACROSS) {
      const way = Math.sign(across)
      this.across += dt
      this.net += way * dt
      if (this.way && way !== this.way) this.turned++
      this.way = way
    }
    if (this.t < STYLE_BEAT) return
    this.note('dist', this.dist / this.t, RATE_BEAT)
    this.note('rate', this.shots / this.t, RATE_BEAT)
    this.note('strafe', this.across / this.t, RATE_BEAT)
    this.note('turns', this.turned / this.t, RATE_BEAT)
    if (this.across > 0.5) this.note('side', this.net / this.across, RATE_BEAT)
    this.t = this.dist = this.shots = this.across = this.net = this.turned = 0
  }

  /** He fired at a machine. */
  shot(charged: boolean): void {
    this.shots++
    this.note('charged', charged ? 1 : 0, RATE_ONE)
  }

  /** He got out of an attack: with a slide, or on the shield. */
  defended(slid: boolean): void {
    this.note('slide', slid ? 1 : 0, RATE_ONE * 2)
  }
}
