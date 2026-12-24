import type { BufferGeometry } from 'three'
import type { Rig } from './kit'
import type { HeroBuildOpts, HeroColors } from './hero'

/**
 * The sculpts of those who are no Core Master, once their files are here
 * (`hdBosses.ts` `loadFigures`; none in a build without VITE_APP_HD_BOSSES):
 * the Crimson behind the second room's window, the Steel Hound there and in
 * Blaze's challenge room, the Icebreaker Brute in the Cryo Works', the Arc
 * Spider in the Volt Grid's, and Flux. Whoever builds one asks here first and
 * else draws him.
 */
export type FigureSculpt = 'crimson' | 'steelHound' | 'icebreakerBrute' | 'arcSpider'

const built = new Map<FigureSculpt, () => Rig>()

export const useFigureRig = (id: FigureSculpt, build: (() => Rig) | null): void => {
  if (build) built.set(id, build)
  else built.delete(id)
}

export const figureRig = (id: FigureSculpt): Rig | null => built.get(id)?.() ?? null

/** What there is of Flux's sculpt, each from a file of its own (`FluxPart`). */
export interface FluxSculpts {
  /** His body in his gear's colours. */
  flux: (c: HeroColors) => Rig
  /** The light one, for a hologram, on every device. */
  fluxHolo: () => Rig
  /** The cannon he sees in front of him: lit, glowing, and its outline's hull. */
  fluxArm: (c: HeroColors) => { toon: BufferGeometry; glow: BufferGeometry; hull: BufferGeometry }
  /** The Shade: his body in its colours, a saber for the cannon. */
  shade: (c: HeroColors, o: HeroBuildOpts) => Rig
}
export type FluxPart = keyof FluxSculpts

const flux: Partial<FluxSculpts> = {}
export const useFluxSculpt = <K extends FluxPart>(part: K, build: FluxSculpts[K] | null): void => {
  if (build) flux[part] = build
  else delete flux[part]
}
export const fluxSculpt = <K extends FluxPart>(part: K): FluxSculpts[K] | undefined => flux[part]
