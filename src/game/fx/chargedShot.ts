import { Group } from 'three'
import { Plasma, plasmaLook } from './plasma'

/**
 * ─── What a shot looks like ──────────────────────────────────────────────────
 *
 * One place for the look of every shot in flight, so a cutscene's charged
 * shot is the game's own. Flux's shots are plasma (`plasma.ts`);
 * `sim/combat.ts` flies them, and `buildChargedShot` wraps one for a scene
 * that flies a single shot along its own path.
 */

/** Core and glow colours, the core's radius (m) and the glow sprite's size, per kind of shot. */
export const SHOT_LOOK: Record<string, { core: string; glow: string; r: number; g: number }> = {
  pellet: { core: '#fff6b0', glow: '#ffe066', r: 0.085, g: 0.55 },
  charge1: { core: '#eaffb0', glow: '#9dff5a', r: 0.15, g: 1.0 },
  charge2: { core: '#e6fbff', glow: '#3ce0ff', r: 0.24, g: 1.9 },
  // The Overload: a gold-white core in the epic violet (the prototype tier's).
  charge3: { core: '#fff6d6', glow: '#b46cff', r: 0.42, g: 3.2 },
  enemy: { core: '#fff0e0', glow: '#ff5a3a', r: 0.12, g: 0.8 },
  shell: { core: '#3b4458', glow: '#ff7a3a', r: 0.22, g: 1.0 },
  reflect: { core: '#ffffff', glow: '#7ff4ff', r: 0.16, g: 1.2 },
  special: { core: '#ffffff', glow: '#ffffff', r: 0.2, g: 1.2 },
  // A golem's rock: a stone mesh (fx/rubble.ts) in a faint dust halo that
  // flashes white in the parry window like every blockable shot. Small and
  // grey: a big brown halo smeared the stone into a muddy blob up close.
  rock: { core: '#6a645a', glow: '#8a8478', r: 0.19, g: 0.55 }
}

export type ChargeKind = 'charge1' | 'charge2' | 'charge3'

/** One charged shot for a scene to fly itself: the game's own plasma. */
export interface ChargedShotFx {
  /** Add to the scene (it places itself in that parent's space). */
  root: Group
  /** Show it at `at`, flying along `dir`, `size` times the game's (a scene may want it bigger on screen). */
  fly(x: number, y: number, z: number, dx: number, dy: number, dz: number, clock: number, size?: number): void
  hide(): void
}

export const buildChargedShot = (kind: ChargeKind = 'charge2'): ChargedShotFx => {
  const plasma = new Plasma()
  plasma.dress(plasmaLook(kind), SHOT_LOOK[kind]!.r)
  const root = new Group()
  root.add(plasma.root)
  root.visible = false
  return {
    root,
    fly: (x, y, z, dx, dy, dz, clock, size = 1) => {
      root.visible = true
      root.position.set(x, y, z)
      root.scale.setScalar(size)
      plasma.pose(0, 0, 0, dx, dy, dz, 1, clock)
    },
    hide: () => { root.visible = false }
  }
}
