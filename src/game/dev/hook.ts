/**
 * ─── The fight log's seam into the mission ──────────────────────────────────
 *
 * On the dev server (`pnpm dev`) `fightLog.ts` installs itself here and notes
 * how each boss fight is played, for `/fight-analysis`. Every build leaves it
 * null and pays for these optional calls only.
 */
export interface FightSink {
  /** One step of the world: `dt` simulated seconds. */
  step(mission: unknown, dt: number): void
  /** A hit on Flux, and what became of it; `by` = the machine it came from. */
  hit(result: 'hit' | 'block' | 'parry' | 'miss', by: unknown): void
  shot(kind: 'quick' | 'charged' | 'perfect' | 'special'): void
  slide(): void
  gel(): void
  /** Health the Crimson took off `foe`: not Flux's doing. */
  ally(foe: unknown, hp: number): void
  /** The Grand Master Bot lets go of an attack (it has no state to read it from). */
  attack(): void
  /** The mission goes: a fight still on is over. */
  end(mission: unknown): void
}

export const fightHook: { log: FightSink | null } = { log: null }
