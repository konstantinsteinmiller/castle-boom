import type { ChargeInfo } from '@/game/sim/stats'

/**
 * The charge ring round the crosshair, painted with direct style writes (the
 * HUD ticker's way): the inner ring fills to charge level 1, the outer to the
 * full charge; at full charge it shimmers and four points close in, inside
 * the PERFECT window it turns gold, and with the Overload the inner ring
 * refills in violet, then both are violet. Flat colour on an ink band: it
 * reads on snow and on night, without a glow. `Crosshair.vue` paints it in play, the intro's layer in its
 * Overload preview (#137); its look is `chargeRing.sass`.
 */

export const RING_C1 = 2 * Math.PI * 40
export const RING_C2 = 2 * Math.PI * 46

/** The notches that cut the outer ring into cells, and the four points that
 *  close in on a full charge (viewBox 0..100). */
export const RING_CUTS = 'M66.61 9.9L68.9 4.36 M90.1 33.39L95.64 31.1 M90.1 66.61L95.64 68.9 M66.61 90.1L68.9 95.64 M33.39 90.1L31.1 95.64 M9.9 66.61L4.36 68.9 M9.9 33.39L4.36 31.1 M33.39 9.9L31.1 4.36'
export const RING_TIPS = 'M50.0 -1.6L42.57 -10.55L57.43 -10.55Z M101.6 50.0L110.55 42.57L110.55 57.43Z M50.0 101.6L57.43 110.55L42.57 110.55Z M-1.6 50.0L-10.55 57.43L-10.55 42.57Z'

export type RingState = 'idle' | 'l1' | 'full' | 'full2' | 'build' | 'over' | 'perfect'

/** The ring's state for a charge at `info`; `t` any steady clock (s), for the full charge's flicker. */
export const ringState = (info: ChargeInfo, t: number): RingState => {
  const full = info.level >= 2
  const flick = full && Math.floor(t * 24) % 2 === 0
  return info.perfect ? 'perfect'
    : info.level === 3 ? 'over'
      : info.toL3 > 0 ? 'build'
        : full ? (flick ? 'full' : 'full2') : info.level === 1 ? 'l1' : 'idle'
}

/** Set the rings' dash lengths once (on mount). */
export const initChargeRing = (l1: SVGCircleElement, l2: SVGCircleElement): void => {
  l1.style.strokeDasharray = `${RING_C1}`
  l2.style.strokeDasharray = `${RING_C2}`
}

/** Fill the rings and set the state; `showing` false empties them. */
export const paintChargeRing = (xh: HTMLElement, l1: SVGCircleElement, l2: SVGCircleElement, info: ChargeInfo, showing: boolean, t: number): void => {
  l1.style.strokeDashoffset = `${RING_C1 * (1 - (showing ? info.toL1 : 0))}`
  l2.style.strokeDashoffset = `${RING_C2 * (1 - (showing ? info.toL2 : 0))}`
  // Past full charge with the Overload: the inner ring refills in violet.
  if (info.toL3 > 0) l1.style.strokeDashoffset = `${RING_C1 * (1 - info.toL3)}`
  const state = ringState(info, t)
  if (xh.dataset.state !== state) xh.dataset.state = state
  const on = showing ? '1' : ''
  if (xh.dataset.on !== on) xh.dataset.on = on
}
