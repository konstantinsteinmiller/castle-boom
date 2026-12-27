import type { BufferGeometry } from 'three'
import { bbox, bdisc, sph } from './kit'

/** The crate's pieces, shared with the golem that sleeps as one
 *  (`models/enemies.ts`): bevelled, 720 triangles with the ink where the
 *  rounded ones took 2,992 (owner, 2026-12-27). */
export const CRATE_S = 1.15
export const CRATE_BEVEL = 0.1
export const crateBumper = (): BufferGeometry => bbox(0.36, 0.36, 0.36, 0.1)
export const crateDisc = (): BufferGeometry => bdisc(CRATE_S * 0.36, 0.06, 0.07)
export const crateNub = (): BufferGeometry => sph(0.09, 6, 4)
