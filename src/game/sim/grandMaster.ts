import {
  AdditiveBlending, Color, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, Object3D, ShaderMaterial,
  SphereGeometry, Vector3, BufferGeometry, Float32BufferAttribute, type Material
} from 'three'
import { FloorTell } from '../fx/floorTell'
import { makePrismRing, PRISM_EDGE, setPrismRing } from '../fx/prismRing'
import { makeTeleRing, setTeleRing, TELE_CLOSED, TELE_ORANGE } from '../fx/teleRing'
import { buildShotProp, poseShotProp, shellHeading, type ShotProp, type ShotStyle } from '../fx/weaponShots'
import { CELL, type Room } from '../world/levelGen'
import { GM_HIP, GM_KNEE_Y } from '../models/figureBones'
import { dropGeometry, rbox, rcyl, rcone, sph, torus, xform, paint, paintBy, merge, type Rig, type V3 } from '../models/kit'
import { toonVC, outlineMat } from '../models/toon'
import { MASTER_COLOR } from '../data/signature'
import { BOSSES } from '../data/bosses'
import { isHdBoss, type BossId } from '../models/bosses'
import type { WeaponId } from '../data/weapons'
import type { ParticleSpec } from '../fx/particles'
import { pushHud, hud } from '../state/hud'
import { showBanner } from '../state/banner'
import type { AtlasLine } from './atlas'
import type { ClimbBody } from './climb'
import type { StageFeature } from './stageFeatures'
import type { Enemy, Shot } from './world'
import { PARRY_WINDOW } from './enemies'
import { Drops, type DropHost } from './drops'
import { GM_HP_MUL, WEAK_SPOT_MUL, WEAKNESS_MUL } from './grandMasterTune'
import { PLAYER_R } from './constants'
import { fightHook } from '../dev/hook'

export { GM_HP_MUL, WEAK_SPOT_MUL, WEAKNESS_MUL }

/**
 * ─── The Grand Master Bot (#101) ─────────────────────────────────────────────
 *
 * Vex's last card. When he falls on the Core ring he presses a big red button:
 * the Fortress rumbles, and the ten Masters' bodies drop from the sky onto the
 * Spire's roof and lock together into one giant — Drill and Tide for feet,
 * the Scrapper's chest, Volt and Magnet shoulders, Blaze and Frost arms, Gale
 * and Rotor wings, Neon's head. Then it fights, in four parts, Mega Man 2's
 * Wily Machine style: one weak spot at a time, marked by Atlas —
 *
 *   ARMS  Blaze's cannon throws fire fans, Frost's lance fires ice;
 *   FEET  the stomps send shockwaves along the floor (block them);
 *   HEAD  a laser out of its eye sweeps the roof after a glow (block it);
 *   CORE  every Master's attack, at random (the core's lens shows which).
 *
 * From the head on it also charges its own PRISM CANNON: a ring of the ten
 * Masters' colours round the cannon in its belly, then a wide beam out of the
 * lens swept across the roof.
 *
 * Every attack has a wind-up a kid can read (the arm draws back, the giant
 * crouches before it hops, the head rears and the eye flares, the body rears
 * while the cannon charges) and a kick after it. Both beams start AT their
 * emitter (the eye, the lens), worked out from the part's live transform, and
 * the hit test runs along the same line (`aimBeam`).
 *
 * It is a stage feature of the Fortress (`buildStageFeatures` order: last), so
 * its state rides in the climb's save: a reload or a "Retry from checkpoint"
 * comes back to the fight with every broken part still broken.
 */

export type PartId = 'armL' | 'armR' | 'footL' | 'footR' | 'head' | 'body'

interface Part {
  id: PartId
  master: BossId
  root: Object3D
  /** The part's own joint (the neck, a shoulder, the hips): attacks and the
   *  idle turn it round `pivot`; its meshes hang under it. */
  pose: Object3D
  /** The giant's own frame inside the joint: what hangs on it by its place in the whole. */
  content: Group
  pivot: Vector3
  /** Its weak spot, in the giant's frame (it faces +z, toward the roof's
   *  south side, where Flux lands). */
  wx: number
  wy: number
  wz: number
  r: number
  share: number
  hp: number
  max: number
  weakTo: WeaponId | null
  gone: boolean
  fallT: number
  flash: number
  /** Where it was put together (local), and the drop's start. */
  home: [number, number, number]
}

/** The parts in the order they come off, and each phase's set. */
export const GM_PHASES: PartId[][] = [['armL', 'armR'], ['footL', 'footR'], ['head'], ['body']]
/** Shares of the giant's health. */
const SHARES: Record<PartId, number> = { armL: 0.125, armR: 0.125, footL: 0.125, footR: 0.125, head: 0.2, body: 0.3 }
const PART_OF: Record<PartId, BossId> = {
  footL: 'drillMaster', footR: 'tideMaster', body: 'scrapper', armL: 'blazeMaster', armR: 'frostMaster', head: 'neonMaster'
}
/** Each part's weak spot and its radius (the hit volume), in the giant's frame. */
const WEAK: Record<PartId, [number, number, number, number]> = {
  footL: [-1.6, 0.6, 1.2, 0.9],
  footR: [1.6, 0.6, 1.2, 0.9],
  body: [0, 5.1, 1.35, 1.0],
  armL: [-3.4, 4.2, 1.6, 0.9],
  armR: [3.4, 4.2, 1.8, 0.9],
  head: [0, 7.5, 0.85, 0.8]
}
/** Each part's joint: the ankles, the hips, the shoulders, the neck. */
const PIVOT: Record<PartId, V3> = {
  footL: [-1.6, 0, 0], footR: [1.6, 0, 0], body: [0, 3.5, 0], armL: [-2.9, 6.3, 0], armR: [2.9, 6.3, 0], head: [0, 6.85, 0]
}
/** The beams' sources (part frame): the eye, the lens of the belly cannon. */
export const GM_EYE: V3 = [0, 7.56, 1.0]
export const GM_LENS: V3 = [0, 5.1, 1.95]
/** The intro: when each beat lands (s after Vex falls). */
const T_BUTTON = 3.2
const T_RUMBLE = 3.6
const T_BLACK = 8.2
const T_JUMP = 8.6
const T_ASSEMBLE = 9.2
const DROP_EVERY = 0.8
const DROP_S = 0.5
/** Fight timing. */
const ARM_EVERY = 1.65
/** The arm draws back this long before it fires (inside ARM_EVERY). */
const ARM_TELL = 0.7
/** An arm's recoil after it fires (#183): up in a few frames, past its rest
 *  and back, still by ARM_KICK_T (long before that arm fires again, so the
 *  muzzle it fires from stands where it always did). Was a one-frame snap
 *  to full and a linear fall. */
const ARM_KICK_T = 0.6
export const armKickAt = (t: number): number => {
  if (t < 0 || t >= ARM_KICK_T) return 0
  const rise = t < 0.05 ? (t / 0.05) * (t / 0.05) * (3 - 2 * (t / 0.05)) : 1
  const u = Math.max(0, t - 0.05)
  const w = t < 0.35 ? 1 : 1 - ((t - 0.35) / 0.25) * ((t - 0.35) / 0.25) * (3 - 2 * ((t - 0.35) / 0.25))
  return rise * Math.exp(-u * 6) * Math.cos(u * 9) * w
}
const STOMP_EVERY = 2.25
/** The crouch and the hop before a stomp lands (inside STOMP_EVERY), and
 *  the hop's height. */
const STOMP_TELL = 0.8
const STOMP_HOP = 0.9
const LASER_EVERY = 3.15
const LASER_TELL = 1.0
const LASER_SWEEP = 1.3
const PRISM_EVERY = 6.75
const PRISM_CHARGE = 1.5
const BODY_EVERY = 1.5
/** The lens takes the next attack's colour this long before it comes. */
const BODY_TELL = 0.7
const DEATH_S = 2.4
/** The beams: where they aim (Flux's chest at his range, then on to the
 *  floor), their half-width either side of the line (rad, the hit test) and
 *  the drawn radius (m). */
const BEAM_AIM_Y = 1.0
const LASER_WIDTH = 0.06
const PRISM_WIDTH = 0.16
const LASER_R = 0.3
const PRISM_R = 0.85
/** How wide a sweep swings, and how far from the giant its mark on the roof begins (m). */
const SWEEP_ARC = 1.2
const FAN_FROM = 2.4
/** A sweep's mark needs no more of the charge than this to be read (s). */
const FAN_IN = 0.15
/** What it throws, each in the shape its Master gave it, how much larger than
 *  that Master's own (and the light round it, where Flux has the same one). */
type Throw = readonly [style: ShotStyle, size: number, halo?: string]
const THROW: Partial<Record<BossId, Throw>> = {
  blazeMaster: ['flame', 1.5], frostMaster: ['iceLance', 1.7, '#2f86cc'], neonMaster: ['lightCross', 1.7], rotorMaster: ['swarmDrone', 1.5],
  tideMaster: ['waterBall', 2], scrapper: ['scrapLump', 2]
}
/** What it flings up out of its core comes down on three marks: the flight
 *  (ring and fall, s) and its arch (m). */
const LOB_N = 3
const LOB_WARN = 1.1
const LOB_FALL = 0.25
const LOB_ARCH = 3.2
/** Its core's attacks that hurt nobody: no tell over them. */
const HARMLESS: ReadonlySet<BossId> = new Set(['magnetMaster', 'galeMaster'])
/** …and what is better got out of than blocked. */
const RED: ReadonlySet<BossId> = new Set(['voltMaster', 'drillMaster', 'scrapper', 'tideMaster'])
interface Lob { prop: ShotProp; size: number; t: number; from: Vector3; to: Vector3 }
/** Seconds the glow takes to come up once it wakes. */
const POWER_UP = 0.8
/** Where a sculpt's hidden parts wait: under the floor, the folded wings inside its barrel. */
const HIDDEN_Y = -30
const IN_BODY_Y = 5
/** With its feet gone it flies (#145): how low it hangs, how fast the wings
 *  unfold out of its back, and their beat. */
const HOVER_Y = -1.6
const WING_DEPLOY = 0.9
/** The wing beat round the shoulder joints: its middle and its swing either
 *  way (rad), the share of a beat the slow upstroke takes (the downstroke is
 *  the rest, faster), and beats a second hovering / busy (an attack, the
 *  catch after the drop, its death throes). */
const WING_BEAT_MID = 0.12
export const WING_BEAT_AMP = 0.52
const WING_UP_SHARE = 0.62
const WING_HZ_HOVER = 0.6
const WING_HZ_BUSY = 1.0
/** How far it bobs with each beat (up as the wings come down). */
const WING_BOB = 0.15
/** Folded: swung back along the spine (yaw) and tipped down. */
const WING_FOLD_Y = 1.35
const WING_FOLD_Z = -0.9

/** The giant's footprint on the roof (its frame, m): the boots and their
 *  claws, the drill bit at the front, the heel spurs behind. Flux is held off
 *  it (#148), so the eye never stands inside a leg or the hull. */
export const GM_FOOT_X = 2.5
export const GM_FOOT_Z0 = -1.3
export const GM_FOOT_Z1 = 2.25

const FEET = ['footL', 'footR'] as const
/** Where a spread wing ends, from its shoulder joint (the right one's). */
export const GM_WING_TIP = [3.2 * Math.cos(0.42) + 2.6 * Math.cos(0.2), 3.2 * Math.sin(0.42) - 2.6 * Math.sin(0.2)] as const
const ORDER: PartId[] = ['footL', 'footR', 'body', 'armL', 'armR', 'head']
const ALL_MASTERS = Object.keys(MASTER_COLOR).filter(id => id !== 'vexMk1') as BossId[]
const ALL_COLORS = ALL_MASTERS.map(id => new Color(MASTER_COLOR[id]))
const DARK = '#2b2f38'
const STEEL = '#4a505c'
const CHROME = '#c9ced8'
const GOLD = '#d8962e'
const BRONZE = '#6b4a3a'
const LENS = '#ffb04a'
const VISOR_OFF = new Color('#331020')
const VISOR_ON = new Color(MASTER_COLOR.neonMaster)
const WHITE = new Color('#ffffff')
const LENS_ON = new Color(LENS)

/** A colour `k` of the way toward dark steel (or toward white, for k < 0). */
const shade = (hex: string, k: number): Color => k >= 0 ? new Color(hex).lerp(new Color(DARK), k) : new Color(hex).lerp(WHITE, -k)

/** One part's geometry, unmerged: its toon pieces, the pieces that glow (one
 *  vertex-coloured unlit mesh a part, pulsed as one), and the eye (the visor
 *  material). Test seam: the coplanar guard runs over every piece. */
export const gmPartPieces = (id: PartId, hd = isHdBoss(PART_OF[id])): { toon: BufferGeometry[]; glow: BufferGeometry[]; eye: BufferGeometry[] } => {
  const c = MASTER_COLOR[PART_OF[id]]
  const light = shade(c, -0.22)
  const toon: BufferGeometry[] = []
  const glow: BufferGeometry[] = []
  const eye: BufferGeometry[] = []
  const T = (g: BufferGeometry, col: string | Color, p: V3, r: V3 = [0, 0, 0]) => { toon.push(xform(paint(g, col), p, r)) }
  const G = (g: BufferGeometry, col: string | Color, p: V3, r: V3 = [0, 0, 0]) => { glow.push(xform(paint(g, col), p, r)) }
  const Z: V3 = [Math.PI / 2, 0, 0]
  switch (id) {
    case 'footL':
    case 'footR': {
      const s = id === 'footL' ? -1 : 1
      const x = s * 1.6
      // The boot, its shin plate and knee cap, the leg, the ankle pistons.
      T(rbox(1.7, 1.1, 2.1, 0.3), c, [x, 0.55, 0.1])
      T(rcyl(0.5, 2.6, 0.1), DARK, [x, 2.4, 0])
      T(rbox(0.85, 1.0, 0.45, 0.3), c, [x, 1.75, 0.45], [-0.15, 0, 0])
      T(rbox(0.75, 0.5, 0.45, 0.4), light, [x, 2.55, 0.55], [0.4, 0, 0])
      for (const k of [-1, 1]) {
        T(rcyl(0.09, 1.3, 0.03, 10), CHROME, [x + k * 0.62, 1.65, -0.15])
        T(rcyl(0.16, 0.6, 0.05, 12), STEEL, [x + k * 0.62, 2.35, -0.15])
      }
      // Bolts down the boot's outer side, a spur at the heel.
      for (const z of [-0.55, 0, 0.55]) T(sph(0.09, 8, 6), STEEL, [x + s * 0.86, 0.6, z])
      T(rcone(0.25, 0.03, 0.6), STEEL, [x, 0.45, -1.15], [-Math.PI / 2, 0, 0])
      // Toe claws either side of the front.
      for (const k of [-1, 1]) T(rcone(0.18, 0.02, 0.7), CHROME, [x + k * 0.6, 0.25, 1.3], [Math.PI / 2 + 0.25, 0, 0])
      if (s < 0) {
        // Drill: the drill bit with its collar.
        T(rcone(0.55, 0.05, 1.2), CHROME, [x, 0.55, 1.6], Z)
        T(torus(0.5, 0.1, 8, 24), STEEL, [x, 0.55, 1.08])
      } else {
        // Tide: the fin and a water jet's nozzle.
        T(rbox(0.2, 0.9, 1.3, 0.08), '#e6fbff', [x, 1.4, 0])
        T(rcyl(0.4, 0.3, 0.08), STEEL, [x, 0.55, 1.25], Z)
        G(rcyl(0.28, 0.08, 0.03), '#9ff3ff', [x, 0.55, 1.42], Z)
      }
      // A glowing ring round the ankle.
      G(torus(0.56, 0.06, 6, 24), light, [x, 1.2, 0], Z)
      break
    }
    case 'body': {
      // The torso (a shade under its plates) and the hips.
      T(rbox(4.2, 3.2, 2.5, 0.4), shade(c, 0.16), [0, 5.1, 0])
      T(rbox(3.2, 1.0, 2.2, 0.3), DARK, [0, 3.4, 0])
      // Armour: two chest plates in a V and a dark ridge between them.
      for (const s of [-1, 1]) T(rbox(1.7, 0.95, 0.45, 0.3), c, [s * 1.05, 6.15, 1.18], [-0.12, s * 0.18, -s * 0.08])
      T(rbox(0.32, 1.1, 0.4, 0.3), DARK, [0, 6.15, 1.2], [-0.12, 0, 0])
      // Rivets in the torso's corners.
      for (const sx of [-1, 1]) for (const y of [3.95, 6.4]) T(sph(0.08, 8, 6), CHROME, [sx * 1.8, y, 1.17])
      // The neck.
      T(rcyl(0.62, 0.5, 0.08), DARK, [0, 6.85, -0.1])
      // The Prism Cannon in the belly: its housing, rim, bolts (the lens is
      // its own mesh; see `build`).
      T(rcyl(0.88, 0.5, 0.12, 24), DARK, [0, 5.1, 1.32], Z)
      T(torus(0.66, 0.1, 8, 28), light, [0, 5.1, 1.6])
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + Math.PI / 8
        T(sph(0.07, 8, 6), CHROME, [Math.cos(a) * 0.8, 5.1 + Math.sin(a) * 0.8, 1.57])
      }
      // Louvres over a glowing vent below it.
      for (const y of [3.78, 3.96, 4.14]) T(rbox(1.7, 0.12, 0.26, 0.4), DARK, [0, y, 1.3], [0.35, 0, 0])
      G(rbox(1.5, 0.5, 0.1, 0.3), '#ff6a2a', [0, 3.96, 1.27])
      // Vents down each side.
      for (const s of [-1, 1]) for (const z of [-0.45, 0, 0.45]) G(rbox(0.1, 0.85, 0.14, 0.4), '#ff6a2a', [s * 2.13, 4.95, z])
      // Shoulders: Volt's and Magnet's, each with a dark trim, two spikes
      // out and three bolts (Gale's fan and Rotor's blades: `buildWings`,
      // low on the back under the wing roots).
      for (const s of [-1, 1]) {
        const mc = MASTER_COLOR[s < 0 ? 'voltMaster' : 'magnetMaster']
        T(rbox(1.5, 1.0, 1.6, 0.35), mc, [s * 2.5, 6.5, 0])
        T(rbox(1.65, 0.3, 1.75, 0.3), DARK, [s * 2.5, 6.05, 0], [0, 0, s * 0.12])
        for (const z of [-0.42, 0.42]) T(rcone(0.2, 0.02, 0.8), STEEL, [s * 3.05, 7.0, z], [0, 0, -s * (Math.PI / 2 - 0.6)])
        for (const dx of [-0.45, 0, 0.45]) T(sph(0.07, 8, 6), CHROME, [s * 2.5 + dx, 6.5, 0.79])
      }
      T(rcone(0.25, 0.02, 0.9), '#fff6a0', [-2.6, 7.3, 0])
      T(rcone(0.18, 0.02, 0.6), '#fff6a0', [-2.15, 7.15, 0.45], [0, 0, 0.25])
      T(torus(0.45, 0.14, 6, 16, Math.PI), '#ff4f4f', [2.5, 7.1, 0])
      // Exhaust stacks on the back, glowing at the top, and spine plates.
      for (const s of [-1, 1]) {
        T(rcyl(0.26, 1.4, 0.06), DARK, [s * 0.62, 7.0, -1.45], [-0.3, 0, 0])
        const top: V3 = [s * 0.62, 7.0 + 0.7 * Math.cos(0.3), -1.45 - 0.7 * Math.sin(0.3)]
        T(torus(0.26, 0.06, 6, 18), CHROME, top, [Math.PI / 2 - 0.3, 0, 0])
        G(sph(0.2, 10, 8), '#ff8a3a', top)
      }
      for (const y of [5.0, 5.75]) T(rbox(0.9, 0.5, 0.3, 0.3), DARK, [0, y, -1.3], [0.25, 0, 0])
      break
    }
    case 'armL':
    case 'armR': {
      const s = id === 'armL' ? -1 : 1
      // The upper arm with its piston, the shoulder ball.
      const tilt = -s * 0.5
      T(rcyl(0.45, 2.4, 0.1), DARK, [s * 3.1, 5.4, 0], [0, 0, tilt])
      T(rcyl(0.1, 1.5, 0.03, 10), CHROME, [s * 3.1, 5.4, 0.5], [0, 0, tilt])
      T(rcyl(0.17, 0.7, 0.05, 12), STEEL, [s * 3.316, 5.795, 0.5], [0, 0, tilt])
      T(sph(0.5, 14, 10), STEEL, [s * 3.67, 6.45, 0])
      if (s < 0 && hd) {
        // The sculpted Blaze's cannon: a red gauntlet between gold cuffs, a
        // bronze muzzle, open fire in it.
        T(rcyl(0.58, 0.5, 0.1), DARK, [-3.4, 4.2, -0.6], Z)
        T(rcyl(0.7, 1.4, 0.15), c, [-3.4, 4.2, 0.25], Z)
        T(torus(0.7, 0.13, 8, 28), GOLD, [-3.4, 4.2, -0.36])
        T(torus(0.7, 0.1, 8, 28), GOLD, [-3.4, 4.2, 0.78])
        T(rcyl(0.8, 0.72, 0.12, 24), BRONZE, [-3.4, 4.2, 1.2], Z)
        T(torus(0.7, 0.13, 8, 28), BRONZE, [-3.4, 4.2, 1.56])
        G(rcyl(0.56, 0.1, 0.03), '#ff9a2e', [-3.4, 4.2, 1.6], Z)
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2 + 0.3
          // (Each base a little deeper in the bore than the last: none share a plane.)
          const len = k % 2 ? 0.7 : 0.95
          G(rcone(0.2, 0.02, len), k % 2 ? '#ff8a2a' : '#ffb63a', [-3.4 + Math.cos(a) * 0.36, 4.2 + Math.sin(a) * 0.36, 1.575 + k * 0.012 + len / 2], Z)
        }
        G(rcone(0.27, 0.02, 1.3), '#ffe27a', [-3.4, 4.2, 2.212], Z)
      } else if (s < 0) {
        // Blaze's cannon: rear cuff, cooling fins, muzzle ring, a glowing
        // bore, and its flame on top.
        T(rcyl(0.7, 2.0, 0.15), c, [-3.4, 4.2, 0.6], Z)
        T(rcyl(0.82, 0.55, 0.12), DARK, [-3.4, 4.2, -0.3], Z)
        for (const z of [0.35, 0.65, 0.95]) T(torus(0.74, 0.07, 6, 24), DARK, [-3.4, 4.2, z])
        T(torus(0.68, 0.14, 8, 28), DARK, [-3.4, 4.2, 1.55])
        G(rcyl(0.46, 0.1, 0.03), '#ffd35a', [-3.4, 4.2, 1.63], Z)
        G(rcone(0.3, 0.02, 0.8), '#ffd35a', [-3.4, 5.0, 0.4])
      } else if (hd) {
        // The sculpted Frost's fist: a blue gauntlet between white cuffs, a
        // dark palm, claws of ice hooking down out of it, ice on the cuff.
        T(rcyl(0.58, 0.5, 0.1), DARK, [3.4, 4.2, -0.6], Z)
        T(rcyl(0.7, 1.3, 0.15), c, [3.4, 4.2, 0.18], Z)
        T(torus(0.7, 0.14, 8, 28), '#eef4fb', [3.4, 4.2, -0.42])
        T(torus(0.72, 0.16, 8, 28), '#eef4fb', [3.4, 4.2, 0.84])
        T(rcyl(0.6, 0.4, 0.12), DARK, [3.4, 4.2, 1.04], Z)
        // Each claw in two bends, its tip forward and down; the thumb below.
        for (const [x, y, len, dip] of [[-0.38, 0.12, 1.25, 0.24], [0, 0.26, 1.5, 0.2], [0.38, 0.12, 1.3, 0.27], [-0.1, -0.34, 0.8, 0.05]] as const) {
          const [cy, cz] = [Math.sin(dip), Math.cos(dip)]
          G(rcone(0.2, 0.09, len * 0.5, 0.02, 7), '#7fd0f7', [3.4 + x, 4.2 + y - cy * len * 0.25, 1.17 + cz * len * 0.25], [Math.PI / 2 + dip, 0, 0])
          const d2 = dip + 0.42
          G(rcone(0.115, 0.01, len * 0.6, 0.01, 7), '#c9f4ff',
            [3.4 + x, 4.2 + y - cy * len * 0.47 - Math.sin(d2) * len * 0.28, 1.17 + cz * len * 0.47 + Math.cos(d2) * len * 0.28], [Math.PI / 2 + d2, 0, 0])
        }
        for (const [x, y, len, lean] of [[-0.3, 0.98, 0.75, 0.35], [0.06, 1.1, 1.05, 0], [0.4, 0.96, 0.8, -0.4]] as const) {
          G(rcone(0.15, 0.015, len, 0.02, 6), '#bff0ff', [3.4 + x, 4.2 + y, -0.05 + x * 0.3], [-0.35, 0.3, lean])
        }
      } else {
        // Frost's lance: its housing, two rings, a glowing core ring, ice.
        T(rcone(0.6, 0.05, 2.4), c, [3.4, 4.2, 1.0], Z)
        T(rcyl(0.78, 0.7, 0.12), DARK, [3.4, 4.2, -0.35], Z)
        T(torus(0.56, 0.07, 6, 24), light, [3.4, 4.2, 0.25])
        T(torus(0.42, 0.06, 6, 20), light, [3.4, 4.2, 0.8])
        T(rcone(0.25, 0.02, 0.8), '#ffffff', [3.7, 4.8, 0.6])
        G(torus(0.62, 0.05, 6, 24), '#9ff3ff', [3.4, 4.2, 0.03])
        G(rcone(0.16, 0.02, 0.6), '#bff4ff', [3.95, 4.55, 0.1], [0, 0, -0.7])
        G(rcone(0.14, 0.02, 0.5), '#bff4ff', [3.1, 4.85, -0.1], [-0.3, 0, 0.4])
      }
      break
    }
    case 'head': {
      const deep = shade(c, 0.45)
      // The skull, a crest, a V of brows over a dark visor, the jaw and its
      // grille, ears with glowing rings, horns, Neon's halo.
      T(rbox(1.7, 1.4, 1.5, 0.35), c, [0, 7.5, 0])
      T(rbox(0.14, 0.45, 1.1, 0.4), deep, [0, 8.3, -0.05])
      for (const s of [-1, 1]) T(rbox(0.95, 0.3, 0.55, 0.3), deep, [s * 0.45, 8.02, 0.62], [0.3, 0, s * 0.2])
      T(rbox(1.45, 0.42, 0.22, 0.35), DARK, [0, 7.6, 0.72])
      T(rbox(1.3, 0.48, 0.5, 0.35), DARK, [0, 7.07, 0.58])
      for (let k = 0; k < 5; k++) T(rbox(0.12, 0.34, 0.1, 0.4), CHROME, [-0.4 + k * 0.2, 7.07, 0.86])
      for (const s of [-1, 1]) {
        T(rcyl(0.3, 0.26, 0.08), DARK, [s * 0.9, 7.5, 0], [0, 0, Math.PI / 2])
        G(torus(0.2, 0.05, 6, 16), light, [s * 1.04, 7.5, 0], [0, Math.PI / 2, 0])
        T(rcone(0.26, 0.03, 1.0, 0.03), STEEL, [s * 0.82, 8.25, -0.2], [-0.35, 0, -s * 0.9])
      }
      G(torus(0.9, 0.08, 6, 32), light, [0, 8.6, 0], Z)
      // The eye: an angry slit, low in the middle, and the laser's lens.
      for (const s of [-1, 1]) eye.push(xform(paint(rbox(0.6, 0.11, 0.1, 0.4), '#ffffff'), [s * 0.34, 7.62, 0.86], [0, 0, s * 0.22]))
      eye.push(xform(paint(sph(0.13, 12, 8), '#ffffff'), [GM_EYE[0], GM_EYE[1], 0.87]))
      break
    }
  }
  return { toon, glow, eye }
}

/** The sculpted head's eye: a burning slash either side, high outside, and the
 *  laser's lens between them, in front of its dark visor. */
const gmEyeSculpted = (): BufferGeometry[] => [
  ...[-1, 1].map(s => {
    // [x, y, z, hot]: its rim, then the white-hot line down its middle
    const P = [
      [0.12, 7.59, 0.9, 0], [0.40, 7.60, 0.83, 0], [0.70, 7.80, 0.62, 0], [0.66, 7.87, 0.66, 0], [0.34, 7.75, 0.86, 0], [0.12, 7.68, 0.9, 0],
      [0.20, 7.64, 0.91, 1], [0.38, 7.68, 0.86, 1], [0.56, 7.77, 0.75, 0.7]
    ] as const
    const F = [[0, 1, 6], [1, 7, 6], [1, 2, 7], [2, 8, 7], [2, 3, 8], [3, 4, 8], [4, 7, 8], [4, 6, 7], [4, 5, 6], [5, 0, 6]]
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(P.flatMap(q => [s * q[0], q[1], q[2]]), 3))
    g.setIndex(F.flatMap(f => s > 0 ? f : [f[0]!, f[2]!, f[1]!]))
    g.computeVertexNormals()
    g.setAttribute('color', new Float32BufferAttribute(P.flatMap(q => hot(q[3])), 3))
    return g
  }),
  xform(hotBall(0.12, 0.75, 0.6), [GM_EYE[0], GM_EYE[1] + 0.04, 0.95])
]

/** What a light's own colour is multiplied with: 0 as it is, 1 white-hot. */
const hot = (k: number): V3 => [1 + 2 * k, 1 + 6 * k, 1 + 3 * k]

/** A glass ball lit from inside, facing +z: white-hot in its middle, deeper
 *  toward its rim, a shine up on the left. */
const hotBall = (r: number, rim: number, heart: number): BufferGeometry => {
  const c = new Color()
  return paintBy(sph(r, 20, 12), (x, y, z) => {
    const out = Math.hypot(x, y) / r
    const k = Math.max(0, 1 - out / (heart * 2.2))
    const shine = Math.max(0, (-x * 0.5 + y * 0.6 + z * 0.62) / r - 0.93) * 9
    const [a, b, d] = hot(Math.min(1, k * k * 1.5 + shine))
    const deep = 1 - (1 - rim) * Math.min(1, out * out)
    return c.setRGB(a * deep, b * deep * (1 - 0.35 * out * out), d * deep).clone()
  })
}

/** The beam's look: a soft round edge (bright where it faces the eye) and
 *  bands running out along it. */
const BEAM_VERT = /* glsl */`
uniform float uLen;
varying float vAlong;
varying float vFace;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vec3 n = normalize(normalMatrix * normal);
  vFace = abs(dot(n, normalize(-mv.xyz)));
  vAlong = uv.y * uLen;
  gl_Position = projectionMatrix * mv;
}
`
const BEAM_FRAG = /* glsl */`
uniform vec3 uColor;
uniform float uAlpha;
uniform float uTime;
uniform float uSharp;
varying float vAlong;
varying float vFace;
void main() {
  float bands = 0.72 + 0.28 * sin(vAlong * 2.6 - uTime * 42.0);
  float a = pow(vFace, uSharp) * bands * uAlpha;
  gl_FragColor = vec4(uColor, a);
  #include <colorspace_fragment>
}
`

/**
 * A beam, in the giant's parent frame (the world): a white-hot core in a
 * coloured glow, both open cones from the source out along +z (so the source
 * IS the origin: nothing reaches back into the body), a flare at the source
 * and a splash where it lands.
 */
export class GmBeam {
  readonly group = new Group()
  /** Turned (YXZ: yaw, then the pitch down) and stretched along its length. */
  readonly shaft = new Group()
  readonly core: Mesh
  readonly glow: Mesh
  readonly flare: Mesh
  readonly splash: Mesh
  readonly origin = new Vector3()
  readonly end = new Vector3()
  private readonly coreMat: ShaderMaterial
  private readonly glowMat: ShaderMaterial
  private readonly flareMat: ShaderMaterial
  private readonly splashMat: ShaderMaterial
  private readonly tmp = new Color()

  constructor() {
    const mat = (sharp: number): ShaderMaterial => new ShaderMaterial({
      uniforms: { uColor: { value: new Color() }, uAlpha: { value: 1 }, uTime: { value: 0 }, uLen: { value: 1 }, uSharp: { value: sharp } },
      vertexShader: BEAM_VERT, fragmentShader: BEAM_FRAG,
      transparent: true, depthWrite: false, blending: AdditiveBlending
    })
    // Radius 1 at the source; the core narrows a little, the glow spreads.
    const cone = (rFar: number, rNear: number): CylinderGeometry => {
      const g = new CylinderGeometry(rFar, rNear, 1, 16, 1, true)
      g.translate(0, 0.5, 0)
      g.rotateX(Math.PI / 2)
      return g
    }
    this.coreMat = mat(0.7)
    this.glowMat = mat(2.4)
    this.core = new Mesh(cone(0.3, 0.42), this.coreMat)
    this.glow = new Mesh(cone(1.3, 1.0), this.glowMat)
    this.core.renderOrder = this.glow.renderOrder = 6
    this.shaft.rotation.order = 'YXZ'
    this.shaft.add(this.glow, this.core)
    // The flare and the splash: soft balls of light (bright where they face
    // the eye, gone at the rim), flickering.
    const ball = new SphereGeometry(1, 16, 12)
    this.flareMat = mat(1.6)
    this.splashMat = mat(1.6)
    this.flare = new Mesh(ball, this.flareMat)
    this.splash = new Mesh(ball, this.splashMat)
    for (const m of [this.flare, this.splash]) m.renderOrder = 6
    this.group.add(this.shaft, this.flare, this.splash)
    this.hide()
  }

  /** Only the flare at the source: the charge, the tell. */
  charge(o: Vector3, size: number, color: Color, alpha: number, time: number): void {
    this.group.visible = true
    this.shaft.visible = this.splash.visible = false
    this.flare.visible = size > 0.01
    this.flare.position.copy(o)
    this.flare.scale.setScalar(size)
    this.light(this.flareMat, color, alpha, time)
  }

  /** A flare's or splash's colour and strength this frame. */
  private light(m: ShaderMaterial, color: Color, alpha: number, time: number): void {
    ;(m.uniforms.uColor!.value as Color).copy(color)
    m.uniforms.uAlpha!.value = alpha
    m.uniforms.uTime!.value = time
    m.uniforms.uLen!.value = 0
  }

  /** The beam from `o` along `yaw` / `pitch` (down) for `len` m, `r` its
   *  radius, `alpha` its strength. A thin
   *  faint one is the tell's sight line. */
  fire(o: Vector3, yaw: number, pitch: number, len: number, r: number, color: Color, alpha: number, time: number): void {
    this.group.visible = this.shaft.visible = true
    this.origin.copy(o)
    this.shaft.position.copy(o)
    this.shaft.rotation.set(pitch, yaw, 0)
    this.shaft.scale.set(r, r, len)
    const cp = Math.cos(pitch)
    this.end.set(o.x + Math.sin(yaw) * cp * len, o.y - Math.sin(pitch) * len, o.z + Math.cos(yaw) * cp * len)
    this.tmp.copy(color).lerp(WHITE, 0.65)
    this.coreMat.uniforms.uLen!.value = this.glowMat.uniforms.uLen!.value = len
    this.coreMat.uniforms.uTime!.value = this.glowMat.uniforms.uTime!.value = time
    ;(this.coreMat.uniforms.uColor!.value as Color).copy(this.tmp)
    ;(this.glowMat.uniforms.uColor!.value as Color).copy(color)
    this.coreMat.uniforms.uAlpha!.value = alpha
    this.glowMat.uniforms.uAlpha!.value = alpha * 0.8
    const flick = 1 + 0.12 * Math.sin(time * 61) + 0.08 * Math.sin(time * 23)
    const hot = alpha > 0.5
    this.flare.visible = this.splash.visible = hot
    this.flare.position.copy(o)
    this.flare.scale.setScalar(r * 2.2 * flick)
    this.light(this.flareMat, this.tmp, alpha, time)
    this.splash.position.copy(this.end)
    this.splash.scale.setScalar(r * 1.9 * flick)
    this.light(this.splashMat, color, alpha, time * 1.3)
  }

  hide(): void {
    this.group.visible = false
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const m of [this.core, this.glow, this.flare]) m.geometry.dispose()
    for (const m of [this.coreMat, this.glowMat, this.flareMat, this.splashMat]) m.dispose()
  }
}

export type GmState = 'dormant' | 'intro' | 'fight' | 'dying' | 'done'

export interface GmHost extends DropHost {
  player: ClimbBody & { px: number; pz: number; py: number; pitch?: number }
  /** The pause between two of its attacks for this player, against its own (`sim/skill.ts`). */
  pause?(): number
  /** How long one of its wind-ups of `s` s warns this player (`sim/foresight.ts`). */
  warn?(s: number): number
  /** The bearing from (x, z) that a shot at `speed` m/s takes to meet Flux. */
  aim?(x: number, z: number, speed: number): number
  /** Vex (dead by now): the source the giant's shots are booked to. */
  vex: Enemy
  dmg: number
  propParent(x: number, z: number): Object3D
  sfx(name: string, x?: number, z?: number): void
  say(line: AtlasLine): void
  fireEnemyShot(e: Enemy, x: number, y: number, z: number, dx: number, dy: number, dz: number, speed: number, dmg: number, look?: readonly [style: ShotStyle, size: number, halo?: string]): void
  spawnWave(e: Enemy, x: number, z: number, dx: number, dz: number, speed: number, halfWidth: number, range: number, dmg: number, color: string, as?: BossId): void
  pull(x: number, z: number, speed: number, dur: number): void
  /** The Magnet Master's field over the floor, from (x, z) towards Flux: said every step it lasts. */
  field?(x: number, z: number, px: number, pz: number): void
  skyFlash?(amount: number): void
  keepRetryPoint(): void
  /** A press this frame (skips the intro). */
  pressed(): boolean
  /** The giant fell: the objective is done now. */
  onDefeated(): void
}

const _v = new Vector3()
const _o = new Vector3()
const _c = new Color()
const _head = [0, 0, 0]

export class GrandMaster implements StageFeature {
  state: GmState = 'dormant'
  readonly root = new Group()
  /** The whole body leans (rears for the cannon, kicks back as it fires)
   *  round the hips: `rig` turns there, `body` holds the parts. */
  private readonly rig = new Group()
  private readonly body = new Group()
  readonly parts: Part[] = []
  private t = 0
  private readonly x: number
  private readonly z: number
  /** The roof (stage 1 of the Core Descent): where it is fought. */
  private readonly roof: Room
  private readonly drops: Drops
  private readonly button: Group
  private readonly mark: FloorTell
  private readonly marker: Mesh
  private readonly markCol = new Color()
  /** The laser's and the Prism Cannon's beam (in the world, not the body). */
  readonly beam = new GmBeam()
  /** Its indicators, in the world: the tell where the next attack leaves it, the
   *  prism's charge, a sweep's way over the roof, and what it flings. */
  readonly aids = new Group()
  private readonly tell = makeTeleRing()
  private readonly prism = makePrismRing(ALL_COLORS)
  private readonly fan = new FloorTell()
  private readonly lobs: Lob[] = []
  private fieldT = 0
  private gustT = 0
  /** Where each beam leaves the body: the eye, the lens. */
  private readonly eyeAt = new Object3D()
  private readonly lensAt = new Object3D()
  private readonly muzzles: Object3D[] = []
  private visor: MeshBasicMaterial | null = null
  private eye: Mesh | null = null
  /** The lens of the belly cannon (the core's weak spot). */
  private readonly lensMat = new MeshBasicMaterial({ color: LENS, toneMapped: false })
  private readonly lens: Mesh
  /** Every part's glowing pieces share it: dark until it wakes, then a pulse. */
  private readonly glowMat: MeshBasicMaterial
  private readonly owned: Material[] = []
  private phase = 0
  /** How long each wind-up warns him (s): set as the attack before it is over, so none changes on its way. */
  private readonly tells = { arm: ARM_TELL, stomp: STOMP_TELL, laser: LASER_TELL, prism: PRISM_CHARGE, body: BODY_TELL }
  private armT = ARM_EVERY
  private stompT = STOMP_EVERY
  private laserT = LASER_EVERY
  private prismT = PRISM_EVERY
  private bodyT = BODY_EVERY
  /** A sweep in progress: −1 none; its kind, start yaw and direction. */
  private sweepT = -1
  private sweepKind: 'laser' | 'prism' = 'laser'
  private sweepYaw = 0
  private sweepDir = 1
  private sweepHit = false
  private chargeT = -1
  private armTurn = 0
  /** The arm winding up for the next shot (-1 none). */
  private armNext = -1
  /** s since each arm last fired (its recoil, `armKickAt`); −1 none. */
  private readonly armKick = [-1, -1]
  /** The core's next attack, shown on its lens before it comes. */
  private bodyPick: BossId | null = null
  private lastBeat = -1
  /** The look: seconds alive, the glow's power (0 dark .. 1 awake), the
   *  eye's alarm (it flares on every wind-up), the kicks after a shot. */
  private lookT = 0
  private power = 0
  private alarm = 0
  private headKick = 0
  private bodyKick = 0
  private headYaw = 0
  private sparkT = 0
  private readonly spec: ParticleSpec = { x: 0, y: 0, z: 0, color: new Color(), size: 0.2, life: 0.4 }
  /** The flight rig (#145) on the core's back: Gale's and Rotor's wings, the
   *  hover jets under the torso. Folded away until the feet are gone. */
  readonly wings: Object3D
  /** The wings' shoulder joints: [left, right]. */
  readonly hinges: Object3D[] = []
  private readonly jets: Mesh[] = []
  private readonly tipJets: Mesh[] = []
  /** Each wing's feathers, pivoting where they hang from the spars. */
  private readonly feathers: Object3D[][] = []
  /** Gale's fan and Rotor's blades: on the back, low, under the wing roots. */
  readonly backTrim: Mesh[] = []
  /** Seconds since the wings began to unfold (-1: still folded away). */
  private wingT = -1
  private flyT = 0
  private lastYaw = 0
  /** The beat: where in it (0..1), its rate, the stroke last step. */
  private beatPh = 0
  private beatHz = WING_HZ_HOVER
  private lastStroke = -1

  /** `sculpt`: its body as one skinned figure on `GM_BONES`; without it, the
   *  one drawn here. The same joints under both, so the same moves. */
  constructor(private readonly host: GmHost, roof: Room, private readonly sculpt: Rig | null = null) {
    this.roof = roof
    this.glowMat = sculpt?.glowMaterial ?? new MeshBasicMaterial({ vertexColors: true, toneMapped: false })
    this.wings = sculpt?.bones.wings ?? new Group()
    if (sculpt) this.body.add(sculpt.root)
    this.drops = new Drops(host)
    this.x = (roof.x0 + roof.w / 2) * CELL
    this.z = (roof.z0 + 1.1) * CELL
    this.root.position.set(this.x, 0, this.z)
    this.root.visible = false
    this.rig.position.set(0, 3, 0)
    this.body.position.set(0, -3, 0)
    this.rig.add(this.body)
    this.root.add(this.rig)
    // (A sculpted giant's holds its light in the glass itself)
    this.lensMat.vertexColors = !!sculpt
    this.lens = new Mesh(sculpt ? hotBall(0.6, 0.62, 0.3) : sph(0.6, 20, 14), this.lensMat)
    // Its white-hot heart, bulging out of the front.
    const heart = new MeshBasicMaterial({ color: '#fff4d6', toneMapped: false })
    this.owned.push(heart)
    const core = new Mesh(sph(0.3, 14, 10), heart)
    core.position.set(0, 0, 0.42)
    core.visible = !sculpt
    this.lens.add(core)
    const vexMax = host.vex.maxHp
    for (const id of ORDER) this.parts.push(this.build(id, vexMax))
    this.buildWings()
    // Atlas's mark on the weak spot to hit.
    this.mark = new FloorTell().look('safe', new Color('#ffffff'))
    this.marker = this.mark.mesh
    // (Upright, facing down the roof)
    this.marker.rotation.x = Math.PI / 2
    this.marker.visible = false
    this.body.add(this.marker)
    for (const id of ['tideMaster', 'scrapper'] as const) for (let k = 0; k < LOB_N; k++) {
      const [style, size] = THROW[id]!
      this.lobs.push({ prop: buildShotProp(style), size, t: -1, from: new Vector3(), to: new Vector3() })
    }
    // (The core's other shots are built with it, for the same reason: nothing is made in the fight)
    this.aids.add(this.tell, this.prism, this.fan.mesh, ...this.lobs.map(l => l.prop.root))
    this.owned.push(this.marker.material as Material, this.prism.material, this.fan.mesh.material, (this.tell as Mesh).material as Material, this.lensMat, this.glowMat)
    // Vex's big red button (shown where he fell, during the intro).
    this.button = new Group()
    this.button.add(this.toon(merge([
      xform(paint(rbox(0.5, 0.3, 0.4, 0.1), '#2b2f38'), [0, 0.15, 0]),
      xform(paint(sph(0.16, 12, 8), '#ff2d3f'), [0, 0.34, 0])
    ])))
    this.button.visible = false
    const parent = host.propParent(this.x, this.z)
    parent.add(this.root)
    parent.add(this.beam.group)
    parent.add(this.aids)
    this.setGlow()
  }

  // ─── The body ──────────────────────────────────────────────────────────────

  private toon(geo: ReturnType<typeof merge>): Mesh {
    const m = new Mesh(geo, toonVC())
    const o = new Mesh(geo, outlineMat(0.04))
    o.renderOrder = -1
    m.add(o)
    return m
  }

  private build(id: PartId, vexMax: number): Part {
    const master = PART_OF[id]
    const [wx, wy, wz, r] = WEAK[id]
    const bones = this.sculpt?.bones
    const pieces = bones ? null : gmPartPieces(id)
    const root = bones?.[`${id}Part`] ?? new Group()
    // root → pose (at the joint) → content (back by the joint) → meshes.
    const pivot = new Vector3(...PIVOT[id])
    const pose = bones?.[id] ?? new Group()
    pose.position.copy(pivot)
    const content = new Group()
    content.position.copy(pivot).negate()
    pose.add(content)
    if (pieces) {
      root.add(pose)
      content.add(this.toon(merge(pieces.toon)))
      if (pieces.glow.length) content.add(new Mesh(merge(pieces.glow), this.glowMat))
    }
    if (id === 'head') {
      // The eye: dark until the giant wakes.
      this.visor = new MeshBasicMaterial({ color: VISOR_OFF, toneMapped: false, vertexColors: !!bones })
      this.owned.push(this.visor)
      // Centred on itself, so the alarm can widen it in place.
      this.eye = new Mesh(merge(pieces?.eye ?? gmEyeSculpted()).translate(0, -7.6, -0.86), this.visor)
      this.eye.position.set(0, 7.6, 0.86)
      content.add(this.eye)
      this.eyeAt.position.set(...GM_EYE)
      content.add(this.eyeAt)
    }
    if (id === 'body') {
      this.lens.position.set(0, 5.1, 1.3)
      content.add(this.lens)
      this.lensAt.position.set(...GM_LENS)
      content.add(this.lensAt)
    }
    if (id === 'armL' || id === 'armR') {
      const m = new Object3D()
      m.position.set(wx, wy, wz + 0.1)
      content.add(m)
      this.muzzles[id === 'armL' ? 0 : 1] = m
    }
    if (!bones) this.body.add(root)
    const max = Math.round(vexMax * GM_HP_MUL * SHARES[id])
    return {
      id, master, root, pose, content, pivot, wx, wy, wz, r, share: SHARES[id], hp: max, max,
      weakTo: BOSSES[master].weakTo, gone: false, fallT: -1, flash: 0, home: [0, 0, 0]
    }
  }

  /** `o`'s position in the giant's parent frame (the world), through every
   *  joint as it stands now (the pose, a fall, the lean, the sway, a hop). */
  private worldOf(o: Object3D, out: Vector3): Vector3 {
    out.set(0, 0, 0)
    const top = this.root.parent
    for (let n: Object3D | null = o; n && n !== top; n = n.parent) {
      n.updateMatrix()
      out.applyMatrix4(n.matrix)
    }
    return out
  }

  /** The wings and the hover jets, on the core's part (they go when it goes).
   *  Built spread, in the giant's frame; `stepWings` folds and beats them. */
  private buildWings(): void {
    const dark = DARK
    const flame = new MeshBasicMaterial({ color: '#9ff3ff', transparent: true, opacity: 0.85, blending: AdditiveBlending, depthWrite: false, toneMapped: false })
    this.owned.push(flame)
    const jet = (x: number, y: number, z: number, r: number, len: number): Mesh => {
      // Its origin at the nozzle, so a scale stretches the flame downward.
      const m = new Mesh(xform(rcone(0.03, r, len), [0, -len / 2, 0]), flame)
      m.position.set(x, y, z)
      this.jets.push(m)
      return m
    }
    const mount: ReturnType<typeof paint>[] = []
    for (const s of [-1, 1]) {
      // Hover jets where the legs were, under the torso stump.
      this.wings.add(jet(s * 0.9, 2.5, 0, 0.34, 0.9))
      if (this.sculpt) {
        this.hingeOf(this.sculpt, s, jet)
        continue
      }
      mount.push(xform(paint(rcone(0.45, 0.3, 0.5), dark), [s * 0.9, 2.75, 0]))
      mount.push(xform(paint(torus(0.42, 0.07, 6, 20), '#ffb04a'), [s * 0.9, 2.53, 0], [Math.PI / 2, 0, 0]))
      // A strut out of the back to each shoulder joint.
      this.wings.add(this.toon(merge([xform(paint(rcyl(0.2, 1.0, 0.06), dark), [s * 1.5, 6.0, -1.65], [Math.PI / 2, 0, 0])])))
      this.hinges.push(this.buildWing(s, dark, jet))
    }
    if (this.sculpt) {
      this.wings.visible = false
      return
    }
    this.wings.add(this.toon(merge(mount)))
    // Gale's fan and Rotor's blades: low on the back, under the wing roots,
    // clear of the wings in every pose (always there, legs or no legs).
    const trims = [
      [xform(paint(torus(0.7, 0.1, 6, 24), MASTER_COLOR.galeMaster), [-1.15, 4.0, -1.5])],
      [
        xform(paint(rbox(2.0, 0.1, 0.36, 0.05), MASTER_COLOR.rotorMaster), [1.15, 4.0, -1.5]),
        xform(paint(rbox(0.36, 0.16, 0.8, 0.05), MASTER_COLOR.rotorMaster), [1.15, 4.0, -1.5])
      ]
    ]
    for (const t of trims) {
      const m = this.toon(merge(t))
      this.backTrim.push(m)
      this.part('body').root.add(m)
    }
    for (const hinge of this.hinges) this.wings.add(hinge)
    this.wings.visible = false
    this.part('body').root.add(this.wings)
  }

  /** A sculpted wing: its joint and its feathers are bones already; the jet
   *  at its tip is all it still needs. */
  private hingeOf(sculpt: Rig, s: number, jet: (x: number, y: number, z: number, r: number, len: number) => Mesh): void {
    const t = s < 0 ? 'L' : 'R'
    const hinge = sculpt.bones[`wing${t}`]!
    const tip = jet(s * GM_WING_TIP[0], GM_WING_TIP[1] - 0.32, 0, 0.18, 0.7)
    this.tipJets.push(tip)
    hinge.add(tip)
    this.hinges.push(hinge)
    this.feathers.push([0, 1, 2, 3, 4].map(k => sculpt.bones[`feather${t}${k}`]!))
  }

  /** What is hidden of a skinned body is drawn all the same: its bone shrinks
   *  to nothing instead (and comes back at its size). */
  private hideBones(): void {
    // (Out of sight as well: the outline round it keeps its thickness, and left
    // a dark dot on the floor)
    for (const p of this.parts) if (!p.root.visible) {
      p.root.scale.setScalar(1e-4)
      p.root.position.y = HIDDEN_Y
    } else if (p.flash <= 0) p.root.scale.setScalar(1)
    this.wings.scale.setScalar(this.wings.visible ? 1 : 1e-4)
    this.wings.position.y = this.wings.visible ? 0 : IN_BODY_Y
  }

  /** Its thighs from the hips to the knees, wherever a hop has the feet. */
  private hangThighs(sculpt: Rig): void {
    for (const t of ['L', 'R'] as const) {
      const a = this.part(`foot${t}`).pose.rotation.x
      sculpt.bones[`thigh${t}`]!.rotation.x = -Math.atan2(GM_KNEE_Y * Math.sin(a), GM_HIP[1] - GM_KNEE_Y * Math.cos(a))
    }
  }

  /** One wing, spread, round its shoulder joint: two jointed spars rising
   *  out and then sweeping down, five panel feathers fanned under them in its
   *  Master's colour, a jet at the tip. `s`: -1 left (Gale), +1 right (Rotor). */
  private buildWing(s: number, dark: string, jet: (x: number, y: number, z: number, r: number, len: number) => Mesh): Group {
    const c = s < 0 ? MASTER_COLOR.galeMaster : MASTER_COLOR.rotorMaster
    const hinge = new Group()
    hinge.position.set(s * 1.5, 6.0, -2.15)
    const g: ReturnType<typeof paint>[] = []
    // A spar from `[x, y]`, `len` long, at `a` above the horizontal, outward.
    const spar = (x: number, y: number, a: number, len: number): [number, number] => {
      const dx = s * Math.cos(a)
      const dy = Math.sin(a)
      g.push(xform(paint(rcyl(0.17, len, 0.05), dark), [x + dx * len / 2, y + dy * len / 2, 0], [0, 0, -s * (Math.PI / 2 - a)]))
      return [x + dx * len, y + dy * len]
    }
    g.push(paint(sph(0.4, 14, 10), dark))
    const elbow = spar(0, 0, 0.42, 3.2)
    g.push(xform(paint(sph(0.28, 12, 8), c), [elbow[0], elbow[1], 0]))
    const tip = spar(elbow[0], elbow[1], -0.2, 2.6)
    g.push(xform(paint(rcone(0.24, 0.14, 0.4), c), [tip[0], tip[1] - 0.12, 0]))
    const tipJet = jet(tip[0], tip[1] - 0.32, 0, 0.18, 0.7)
    this.tipJets.push(tipJet)
    hinge.add(tipJet)
    // The feathers: hung along both spars, each a step further back and
    // tilted its own way, so no two lie in one plane.
    const along = (d: number): [number, number] => d <= 3.2
      ? [s * Math.cos(0.42) * d, Math.sin(0.42) * d]
      : [elbow[0] + s * Math.cos(-0.2) * (d - 3.2), elbow[1] + Math.sin(-0.2) * (d - 3.2)]
    const LEN = [1.4, 1.9, 2.4, 2.2, 1.7]
    const feathers: Group[] = []
    LEN.forEach((len, i) => {
      const [ax, ay] = along(0.9 + i * 1.1)
      const fan = 0.1 + 0.16 * i
      // Its pivot where it hangs, so it can trail behind the beat.
      const f = new Group()
      f.position.set(ax, ay, 0)
      f.add(this.toon(merge([xform(paint(rbox(0.8, len, 0.1, 0.3), i % 2 ? '#eef6ff' : c),
        [s * Math.sin(fan) * len / 2, -Math.cos(fan) * len / 2, -0.14 - 0.12 * i],
        [0.08 + 0.05 * i, 0, s * fan])])))
      hinge.add(f)
      feathers.push(f)
    })
    this.feathers.push(feathers)
    // The joint, the upper spar, and the elbow with the lower spar and tip:
    // a mesh each, so each one's bounds hug it through the beat.
    for (const piece of [g.slice(0, 1), g.slice(1, 2), g.slice(2)]) hinge.add(this.toon(merge(piece)))
    return hinge
  }

  /** The wings unfold (and the giant takes to the air): the feet are gone.
   *  `instant` for a reload into a later phase. */
  private deployWings(instant: boolean): void {
    if (this.wingT >= 0) return
    this.wings.visible = true
    this.wingT = instant ? WING_DEPLOY : 0
    this.lastYaw = this.root.rotation.y
    this.stepWings(0)
    if (instant) return
    const h = this.host
    for (const s of [-1, 1]) {
      h.fx.sparks(this.x + s * 1.5, 6 + HOVER_Y, this.z - 2.1, s < 0 ? MASTER_COLOR.galeMaster : MASTER_COLOR.rotorMaster, 18, 7, 0.2)
    }
    h.fx.sparks(this.x, 2.5 + HOVER_Y, this.z, '#9ff3ff', 20, 6, 0.2)
    h.sfx('flameJet', this.x, this.z)
  }

  /** How far the wings are out: 0 folded away, 1 spread. */
  get wingsOut(): number {
    return this.wingT < 0 ? 0 : Math.min(1, this.wingT / WING_DEPLOY)
  }

  /** The unfold (out of the back, a little overshoot), then the beat: a slow
   *  upstroke and a fast downstroke round the shoulder joints, feathers
   *  trailing, the tip jets flaring as the wings come down and the body
   *  lifting with them; faster while it is busy. The pair banks into the
   *  giant's sway. */
  private stepWings(dt: number): void {
    if (this.wingT < 0) return
    this.wingT += dt
    this.flyT += dt
    const k = this.wingsOut
    const e = 1 - Math.pow(1 - k, 3)
    const out = k < 1 ? e + Math.sin(k * Math.PI) * 0.12 : 1
    const busy = k < 1 || this.sweepT >= 0 || this.chargeT >= 0 || this.state === 'dying'
    this.beatHz += ((busy ? WING_HZ_BUSY : WING_HZ_HOVER) - this.beatHz) * Math.min(1, dt * 3)
    this.beatPh = (this.beatPh + this.beatHz * dt) % 1
    const w = wingStroke(this.beatPh)
    // The stroke's speed (per second): below 0 on the downstroke.
    const vel = dt > 0 ? (w - this.lastStroke) / dt : 0
    this.lastStroke = w
    const down = Math.min(1, Math.max(0, -vel / (Math.PI * this.beatHz / (1 - WING_UP_SHARE))))
    this.hinges.forEach((hinge, i) => {
      const s = i ? 1 : -1
      hinge.scale.setScalar(0.3 + 0.7 * out)
      hinge.rotation.set(0, s * WING_FOLD_Y * (1 - out), s * (WING_FOLD_Z * (1 - out) + out * (WING_BEAT_MID + WING_BEAT_AMP * w)))
      // The feathers lag the beat (up on the way down), the outer ones most,
      // and fan a little wider on the downstroke.
      this.feathers[i]!.forEach((f, n) => {
        f.rotation.z = s * e * (Math.max(-0.12, Math.min(0.3, -vel * 0.04)) * (0.5 + 0.2 * n) + 0.05 * n * down)
      })
    })
    const yawRate = dt > 0 ? (this.root.rotation.y - this.lastYaw) / dt : 0
    this.lastYaw = this.root.rotation.y
    this.wings.rotation.z = -yawRate * 1.8 * e
    this.jets.forEach((j, i) => j.scale.set(1, (0.85 + 0.15 * Math.sin(this.flyT * 37 + i * 2.1)) * (0.3 + 0.7 * e), 1))
    for (const j of this.tipJets) j.scale.y *= 1 + 1.4 * down
    // It drops as the feet go, the wings catch it, then it bobs with each
    // beat: up as the wings come down.
    if (this.state === 'fight' || this.state === 'dying') this.root.position.y = HOVER_Y - 0.9 * (1 - e) - WING_BOB * w
  }

  /** The shoulder joints' beat angle (rad, the right wing's; the left one
   *  mirrors it). Test seam. */
  get wingAngle(): number {
    return this.hinges[1]!.rotation.z
  }

  /** The beam out now (the laser's tell included), or null. Test seam. */
  get beamKind(): 'laser' | 'prism' | null {
    return this.sweepT >= 0 ? this.sweepKind : null
  }

  // ─── The look ──────────────────────────────────────────────────────────────

  /** The glow (vents, rings, halo, bores), the eye and the lens, from the
   *  power, the pulse and the alarm. */
  private setGlow(): void {
    const pulse = 0.82 + 0.18 * Math.sin(this.lookT * 2.4)
    let g = this.power * pulse
    if (this.state === 'dying') g *= 0.35 + 0.65 * Math.abs(Math.sin(this.lookT * 31) * Math.sin(this.lookT * 7))
    this.glowMat.color.setScalar(0.12 + 0.88 * g)
    if (this.visor) this.visor.color.copy(VISOR_OFF).lerp(VISOR_ON, Math.min(1, g * 1.1)).lerp(WHITE, this.alarm * 0.75 * this.power)
    if (this.eye) this.eye.scale.set(1, 1 + 0.5 * this.alarm, 1)
  }

  /** It lives: breathes, sways, looks at Flux, glows; the joints play out
   *  the wind-ups and the kicks. */
  private stepLook(dt: number): void {
    this.lookT += dt
    if (this.state === 'fight') this.power = Math.min(1, this.power + dt / POWER_UP)
    const busy = this.sweepT >= 0 && this.sweepT < (this.sweepKind === 'laser' ? this.tells.laser : 0)
    const wind = busy || this.chargeT >= 0 || this.armNext >= 0 || this.bodyPick !== null ||
      (this.phase === 1 && this.state === 'fight' && this.stompT < this.tells.stomp)
    this.alarm += ((wind ? 1 : 0) - this.alarm) * Math.min(1, dt * (wind ? 6 : 3))
    this.headKick = Math.max(0, this.headKick - dt * 3)
    this.bodyKick = Math.max(0, this.bodyKick - dt * 2.5)
    for (let i = 0; i < 2; i++) if (this.armKick[i]! >= 0) this.armKick[i] = this.armKick[i]! + dt > ARM_KICK_T ? -1 : this.armKick[i]! + dt
    const breath = Math.sin(this.lookT * 1.7)
    const p = this.host.player
    // Body: breathing, rearing for the cannon, kicked back by its beam.
    const body = this.part('body')
    body.pose.scale.set(1 + 0.008 * breath, 1 + 0.014 * breath, 1 + 0.008 * breath)
    const charge = this.chargeT >= 0 ? Math.min(1, this.chargeT / this.tells.prism) : 0
    const dying = this.state === 'dying' ? Math.min(1, this.t / DEATH_S) : 0
    this.rig.rotation.x = -0.08 * charge * charge - 0.06 * this.bodyKick + 0.2 * dying * dying
    this.rig.rotation.z = this.state === 'dying' ? Math.sin(this.lookT * 23) * 0.025 : 0
    // Head: looks at Flux (or along its laser), rears for the laser, kicks.
    const head = this.part('head')
    let look = Math.atan2(p.x - this.x, p.z - this.z) - this.root.rotation.y
    if (this.sweepT >= 0 && this.sweepKind === 'laser') look = this.sweepYaw - this.root.rotation.y
    look = Math.max(-0.45, Math.min(0.45, Math.atan2(Math.sin(look), Math.cos(look))))
    this.headYaw += (look - this.headYaw) * Math.min(1, dt * 4)
    const rear = this.sweepT >= 0 && this.sweepKind === 'laser' && this.sweepT < this.tells.laser ? Math.sin(Math.min(1, this.sweepT / this.tells.laser) * Math.PI / 2) : 0
    head.pose.position.y = head.pivot.y + 0.04 * breath
    head.pose.rotation.set(-0.22 * rear + 0.18 * this.headKick + 0.015 * breath, this.headYaw, 0)
    // Arms: hang and sway; the next to fire draws back, then kicks up.
    for (let i = 0; i < 2; i++) {
      const arm = this.part(i ? 'armR' : 'armL')
      const k = this.armNext === i ? 1 - Math.max(0, this.armT) / this.tells.arm : 0
      const draw = Math.sin(Math.min(1, k) * Math.PI) * 0.28
      arm.pose.position.y = arm.pivot.y + 0.03 * breath
      arm.pose.rotation.set(draw - 0.32 * armKickAt(this.armKick[i]!) + 0.03 * Math.sin(this.lookT * 1.1 + i * 2), 0, (i ? -1 : 1) * 0.02 * breath)
    }
    // Feet: during the hop they hang a little, toes down.
    const hop = this.state === 'fight' && this.phase === 1 ? hopAt(this.stompT * STOMP_TELL / this.tells.stomp) : 0
    for (const id of FEET) this.part(id).pose.rotation.x = Math.max(0, hop) * 0.25
    if (this.state === 'fight' && this.phase <= 1) this.root.position.y = hop * STOMP_HOP
    // The lens: the next attack's colour, the charge's, or its own.
    if (this.chargeT >= 0) this.lensMat.color.copy(ALL_COLORS[Math.floor(this.chargeT * 6) % ALL_COLORS.length]!).lerp(WHITE, charge * 0.5)
    else if (this.bodyPick) this.lensMat.color.set(MASTER_COLOR[this.bodyPick]).lerp(WHITE, 0.3 + 0.3 * Math.sin(this.lookT * 30))
    else this.lensMat.color.copy(LENS_ON).multiplyScalar(0.25 + 0.75 * this.power * (0.85 + 0.15 * Math.sin(this.lookT * 3.1)))
    this.lens.scale.setScalar(1 + 0.12 * charge + (this.bodyPick ? 0.06 : 0))
    // Embers out of the stacks now and then.
    if (this.power > 0.5 && this.state === 'fight' && Math.floor(this.lookT * 5) !== Math.floor((this.lookT - dt) * 5)) {
      const stack = this.part('body')
      if (!stack.gone) {
        for (const s of [-1, 1]) {
          if (this.sculpt) _v.set(s * 1.12, 8, -1.45)
          else _v.set(s * 0.62, 7.75, -1.7)
          _v.sub(stack.pivot)
          this.worldOfLocal(stack, _v)
          this.puff(_v.x, _v.y, _v.z, (Math.random() - 0.5) * 0.6, 2.2, -0.9, '#ff9a4a', 0.32, 0.7)
        }
      }
    }
    this.setGlow()
  }

  /** A point in `part`'s pose frame, to the world (in place). */
  private worldOfLocal(part: Part, v: Vector3): void {
    part.pose.updateMatrix()
    v.applyMatrix4(part.pose.matrix)
    for (let n: Object3D | null = part.root; n && n !== this.root.parent; n = n.parent) {
      n.updateMatrix()
      v.applyMatrix4(n.matrix)
    }
  }

  /** One particle (no allocation: the spec is reused). */
  private puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, color: string | Color, size: number, life: number, drag = 1): void {
    const s = this.spec
    s.x = x; s.y = y; s.z = z; s.vx = vx; s.vy = vy; s.vz = vz
    if (typeof color === 'string') (s.color as Color).set(color)
    else (s.color as Color).copy(color)
    s.size = size; s.sizeEnd = size * 0.2; s.life = life; s.drag = drag; s.gravity = 0
    this.host.fx.emit(s)
  }

  // ─── The state ─────────────────────────────────────────────────────────────

  /** Vex fell (at `x, z`): the button, the rumble, the assembly. */
  start(x: number, z: number): void {
    if (this.state !== 'dormant') return
    this.state = 'intro'
    this.t = 0
    this.button.position.set(x, 0, z)
    this.host.propParent(x, z).add(this.button)
    hud.cineSkip = false
  }

  /** The giant stands, and the fight is on (an intro skipped or played out,
   *  or a retry's). */
  private wake(retry: boolean): void {
    this.root.visible = true
    for (const p of this.parts) {
      p.root.position.set(0, 0, 0)
      p.root.visible = !p.gone
    }
    this.button.visible = false
    hud.cineSkip = false
    hud.bossName = 'boss.grandMaster'
    hud.bossStyle = ''
    hud.bossMarks = this.marks()
    this.syncBar()
    this.phase = this.currentPhase()
    this.state = 'fight'
    this.t = 0
    if (retry) this.power = 1
    else {
      showBanner('grandMaster')
      this.host.sfx('bossIntro')
      this.host.keepRetryPoint()
      // It powers up: a flash from the eye and the core as the glow comes on.
      const eye = this.worldOf(this.eyeAt, _v)
      this.host.fx.flash(eye.x, eye.y, eye.z, MASTER_COLOR.neonMaster, 2.2, 0.35)
      const lens = this.worldOf(this.lensAt, _v)
      this.host.fx.flash(lens.x, lens.y, lens.z, LENS, 2.6, 0.4)
    }
    this.host.say(`hint.gm.${PHASE_LINE[this.phase]}`)
  }

  private currentPhase(): number {
    for (let n = 0; n < GM_PHASES.length; n++) {
      if (GM_PHASES[n]!.some(id => !this.part(id).gone)) return n
    }
    return GM_PHASES.length
  }

  part(id: PartId): Part {
    return this.parts.find(p => p.id === id)!
  }

  /** The boss bar's marks: where each phase's share ends. */
  private marks(): number[] {
    const total = this.parts.reduce((a, p) => a + p.max, 0)
    let left = total
    const out: number[] = []
    for (const set of GM_PHASES.slice(0, -1)) {
      for (const id of set) left -= this.part(id).max
      out.push(left / total)
    }
    return out
  }

  private syncBar(): void {
    const total = this.parts.reduce((a, p) => a + p.max, 0)
    const left = this.parts.reduce((a, p) => a + Math.max(0, p.hp), 0)
    hud.bossHp01 = left / total
  }

  /** The intro holds the stick (the fight leaves it free). */
  locksMove(): boolean {
    return this.state === 'intro' && this.t >= T_JUMP
  }

  /** Blocks the exit until it has fallen. */
  get blocking(): boolean {
    return this.state === 'intro' || this.state === 'fight' || this.state === 'dying'
  }

  // ─── Each step ─────────────────────────────────────────────────────────────

  update(dt: number, _time: number, p: ClimbBody, playing: boolean): void {
    this.drops.update(dt, p, playing)
    this.stepLobs(dt)
    for (const part of this.parts) this.stepFall(part, dt)
    if (this.state === 'intro') this.stepIntro(dt)
    else if (this.state === 'fight' && playing) this.stepFight(dt)
    else if (this.state === 'dying') this.stepDeath(dt)
    if (this.root.visible && (this.state === 'fight' || this.state === 'dying') && (playing || this.state === 'dying')) this.stepLook(dt)
    if (this.state !== 'fight') this.hideTells()
    else if (playing) this.stepTell()
    this.stepWings(dt)
    if (this.sculpt) {
      this.hideBones()
      this.hangThighs(this.sculpt)
    }
    if (this.root.visible) this.keepOff(p)
  }

  /** Flux out of the giant's footprint (plus his own radius): out by the
   *  nearest side, which is never into a wall — the roof is wide, and
   *  behind the heels there is room to stand. */
  private keepOff(p: ClimbBody): void {
    const x0 = this.x - GM_FOOT_X - PLAYER_R
    const x1 = this.x + GM_FOOT_X + PLAYER_R
    const z0 = this.z + GM_FOOT_Z0 - PLAYER_R
    const z1 = this.z + GM_FOOT_Z1 + PLAYER_R
    if (p.x <= x0 || p.x >= x1 || p.z <= z0 || p.z >= z1) return
    const out = Math.min(p.x - x0, x1 - p.x, p.z - z0, z1 - p.z)
    if (out === p.x - x0) p.x = x0
    else if (out === x1 - p.x) p.x = x1
    else if (out === p.z - z0) p.z = z0
    else p.z = z1
  }

  private stepIntro(dt: number): void {
    const h = this.host
    const before = this.t
    this.t += dt
    const t = this.t
    const passed = (at: number) => before < at && t >= at
    // Skippable once the button is pressed (the fight starts as assembled).
    if (t > T_RUMBLE && t < T_ASSEMBLE + DROP_EVERY * ORDER.length && h.pressed()) {
      if (t < T_JUMP) this.jump()
      this.wake(false)
      return
    }
    if (t > T_RUMBLE) hud.cineSkip = true
    if (passed(T_BUTTON)) {
      this.button.visible = true
      h.sfx('alert', this.button.position.x, this.button.position.z)
      h.say('hint.gm.button')
    }
    if (t >= T_RUMBLE && t < T_BLACK) {
      h.shake(0.12)
      const beat = Math.floor((t - T_RUMBLE) / 0.7)
      if (beat !== this.lastBeat) {
        this.lastBeat = beat
        h.sfx(beat % 2 ? 'door' : 'stomp')
      }
    }
    if (t >= T_BLACK && t <= T_JUMP + 0.5) {
      const k = t < T_JUMP ? (t - T_BLACK) / (T_JUMP - T_BLACK) : 1 - (t - T_JUMP) / 0.5
      pushHud({ t: 'flash', color: '#000000', strength: Math.min(1, 0.3 + k) })
    }
    if (passed(T_JUMP)) this.jump()
    if (t >= T_JUMP) this.faceGiant(dt)
    // The assembly: one part every DROP_EVERY, falling DROP_S out of the sky.
    if (t >= T_ASSEMBLE) {
      this.root.visible = true
      ORDER.forEach((id, n) => {
        const part = this.part(id)
        const t0 = T_ASSEMBLE + n * DROP_EVERY
        const k = Math.min(1, Math.max(0, (t - t0) / DROP_S))
        part.root.visible = t >= t0
        part.root.position.y = 30 * (1 - k * k)
        if (passed(t0 + DROP_S)) {
          h.sfx('stomp', this.x, this.z)
          h.sfx('deckLand', this.x, this.z)
          h.shake(0.35)
          h.fx.sparks(this.x + part.wx, part.wy, this.z + 0.5, MASTER_COLOR[part.master], 16, 6, 0.2)
        }
      })
    }
    if (t >= T_ASSEMBLE + DROP_EVERY * ORDER.length + 0.4) this.wake(false)
  }

  /** Where Flux stands to fight it: the roof's south side, facing the giant.
   *  Null until Vex has fallen. Every way back into the run (a respawn, a
   *  retry, a reload) lands him here: Vex's ring has no way up. */
  landing(): { x: number; y: number; z: number; yaw: number } | null {
    if (this.state === 'dormant') return null
    const r = this.roof
    return { x: (r.x0 + r.w / 2) * CELL, y: 0, z: (r.z0 + r.h - 1.2) * CELL, yaw: 0 }
  }

  /** The fall to the roof. */
  private jump(): void {
    const p = this.host.player
    const at = this.landing()!
    p.x = p.px = at.x
    p.z = p.pz = at.z
    p.y = p.py = p.safeY = at.y
    p.vx = p.vz = p.vy = 0
    p.yaw = at.yaw
    this.button.visible = false
  }

  /** Flux is on the roof (or in its doorway). */
  private onRoof(p: { x: number; z: number }): boolean {
    const r = this.roof
    return p.x > (r.x0 - 1) * CELL && p.x < (r.x0 + r.w + 1) * CELL && p.z > (r.z0 - 1) * CELL && p.z < (r.z0 + r.h + 1) * CELL
  }

  private faceGiant(dt: number): void {
    const p = this.host.player
    if (p.pitch !== undefined) p.pitch += (0.32 - p.pitch) * Math.min(1, dt * 3)
  }

  private stepFight(dt: number): void {
    const h = this.host
    const p = h.player
    // The fight is up here: whatever left Flux in another room, he is brought
    // to it (a retry put him in Vex's empty ring for good, owner 2026-12-23).
    if (!this.onRoof(p)) this.jump()
    this.t += dt
    // Atlas's mark on the weak spot to hit (the nearest live one of the set).
    const set = GM_PHASES[this.phase] ?? []
    const target = set.map(id => this.part(id)).filter(q => !q.gone)
      .sort((a, b) => Math.hypot(a.wx - (p.x - this.x), a.wz) - Math.hypot(b.wx - (p.x - this.x), b.wz))[0]
    if (target) {
      this.marker.visible = true
      this.marker.position.set(target.wx, target.wy, target.wz + 0.1)
      this.mark.disc(target.r * (1.2 + 0.1 * Math.sin(this.t * 6))).look('safe', this.markCol.set(MASTER_COLOR[target.master])).set(0, this.t)
    }
    for (const part of this.parts) {
      if (part.flash > 0) {
        part.flash = Math.max(0, part.flash - dt * 5)
        part.root.scale.setScalar(1 + part.flash * 0.04)
      }
    }
    // Its idle: a slow sway.
    this.root.rotation.y = Math.sin(this.t * 0.7) * 0.08
    if (this.sweepT >= 0) this.stepSweep(dt)
    if (this.chargeT >= 0) this.stepCharge(dt)
    const dmg = this.host.dmg
    switch (this.phase) {
      case 0: this.armsAttack(dt, dmg); break
      case 1: this.stompAttack(dt, dmg); break
      case 2: this.laserAttack(dt, dmg); break
      case 3: this.bodyAttack(dt, dmg); break
    }
    if (this.phase >= 2 && this.sweepT < 0 && this.chargeT < 0) {
      this.prismT -= dt
      if (this.prismT <= 0) {
        this.prismT = PRISM_EVERY * (h.pause?.() ?? 1)
        this.tells.prism = this.warned(PRISM_CHARGE)
        this.chargeT = 0
        this.sweepDir = Math.random() < 0.5 ? 1 : -1
        h.sfx('bossWarn', this.x, this.z)
        h.say('hint.gm.prism')
      }
    }
  }

  /** From a part's muzzle (the giant's frame, unturned), aimed at Flux's chest. */
  private fire(lx: number, ly: number, lz: number, speed: number, dmg: number, spread: number, look: BossId): void {
    _o.set(this.x + lx, ly + this.root.position.y, this.z + lz)
    this.fireFrom(_o, speed, dmg, look, spread)
  }

  /** From a point in the world, aimed at Flux's chest. */
  private fireFrom(o: Vector3, speed: number, dmg: number, look: BossId, spread = 0): void {
    const h = this.host
    const p = h.player
    const dx = p.x - o.x
    const dz = p.z - o.z
    const a = (h.aim?.(o.x, o.z, speed) ?? Math.atan2(dx, dz)) + spread
    h.fireEnemyShot(h.vex, o.x, o.y, o.z, Math.sin(a), (p.y + 1.2 - o.y) / Math.max(1, Math.hypot(dx, dz)), Math.cos(a), speed, dmg, THROW[look])
  }

  private warned(s: number): number {
    return this.host.warn?.(s) ?? s
  }

  private armsAttack(dt: number, dmg: number): void {
    this.armT -= dt
    const left = this.part('armL')
    const right = this.part('armR')
    // The wind-up: which arm fires next is known ARM_TELL ahead, and it
    // draws back (`stepLook`) while its bore flares.
    if (this.armT <= this.tells.arm && this.armNext < 0) {
      this.armNext = !left.gone && (right.gone || this.armTurn++ % 2 === 0) ? 0 : right.gone ? -1 : 1
      if (this.armNext >= 0) {
        const m = this.worldOf(this.muzzles[this.armNext]!, _v)
        this.host.fx.flash(m.x, m.y, m.z, this.armNext ? '#bff4ff' : '#ffd35a', 0.9, this.tells.arm)
      }
    }
    if (this.armT > 0) return
    this.armT = ARM_EVERY * (this.host.pause?.() ?? 1)
    this.tells.arm = this.warned(ARM_TELL)
    const use = this.armNext
    this.armNext = -1
    if (use < 0) return
    const arm = use ? right : left
    if (arm.gone) return
    const m = this.worldOf(this.muzzles[use]!, _v)
    if (use === 0) {
      // Blaze's cannon: a fan of three fireballs.
      for (const s of [-0.22, 0, 0.22]) this.fireFrom(m, 9, Math.round(dmg * 0.7), 'blazeMaster', s)
      this.host.sfx('flameJet', this.x + left.wx, this.z)
      this.host.fx.flash(m.x, m.y, m.z, '#ffb347', 1.8, 0.16)
      this.host.fx.sparks(m.x, m.y, m.z, '#ff8a3a', 14, 7, 0.2)
    } else {
      // Frost's lance: one fast spike of ice, as he throws it.
      this.fireFrom(m, 16, Math.round(dmg * 0.9), 'frostMaster')
      this.host.sfx('enemyShot', this.x + right.wx, this.z)
      this.host.fx.flash(m.x, m.y, m.z, '#dff8ff', 1.4, 0.14)
      this.host.fx.sparks(m.x, m.y, m.z, '#bff4ff', 10, 6, 0.16)
    }
    this.armKick[use] = 0
    fightHook.log?.attack()
    this.host.shake(0.08)
  }

  private stompAttack(dt: number, dmg: number): void {
    this.stompT -= dt
    if (this.stompT > 0) return
    this.stompT = STOMP_EVERY * (this.host.pause?.() ?? 1)
    this.tells.stomp = this.warned(STOMP_TELL)
    const h = this.host
    const p = h.player
    for (const id of ['footL', 'footR'] as const) {
      const f = this.part(id)
      if (f.gone) continue
      const x = this.x + f.wx
      const z = this.z + f.wz
      h.spawnWave(h.vex, x, z, p.x - x, p.z - z, 7, 1.2, 22, Math.round(dmg * 1.1), MASTER_COLOR[f.master], f.master)
      // Dust and a ring of the foot's colour where it lands.
      h.fx.riseRing(x, 0.15, z - 0.4, MASTER_COLOR[f.master], 1.4, 18)
      h.fx.sparks(x, 0.3, z - 0.4, '#d9cbb0', 16, 6, 0.26)
      h.fx.flash(x, 0.4, z - 0.4, '#fff1d0', 2.2, 0.16)
    }
    h.sfx('stomp', this.x, this.z)
    fightHook.log?.attack()
    h.shake(0.45)
  }

  private laserAttack(dt: number, _dmg: number): void {
    if (this.sweepT >= 0 || this.chargeT >= 0) return
    this.laserT -= dt
    if (this.laserT > 0) return
    this.laserT = LASER_EVERY * (this.host.pause?.() ?? 1)
    this.tells.laser = this.warned(LASER_TELL)
    this.startSweep('laser')
  }

  private bodyAttack(dt: number, dmg: number): void {
    if (this.sweepT >= 0 || this.chargeT >= 0) return
    this.bodyT -= dt
    // The wind-up: the lens takes the next Master's colour.
    if (this.bodyT <= this.tells.body && !this.bodyPick) this.bodyPick = ALL_MASTERS[Math.floor(Math.random() * ALL_MASTERS.length)]!
    if (this.bodyT > 0) return
    this.bodyT = BODY_EVERY * (this.host.pause?.() ?? 1)
    this.tells.body = this.warned(BODY_TELL)
    const h = this.host
    const p = h.player
    const pick = this.bodyPick ?? ALL_MASTERS[Math.floor(Math.random() * ALL_MASTERS.length)]!
    this.bodyPick = null
    const color = MASTER_COLOR[pick]
    const lens = this.worldOf(this.lensAt, _o)
    h.fx.flash(lens.x, lens.y, lens.z, color, 1.6, 0.18)
    this.bodyKick = Math.max(this.bodyKick, 0.5)
    // (A pull or a gust hurts nobody by itself)
    if (pick !== 'magnetMaster' && pick !== 'galeMaster') fightHook.log?.attack()
    switch (pick) {
      case 'blazeMaster':
        for (const s of [-0.3, -0.1, 0.1, 0.3]) this.fireFrom(lens, 9, Math.round(dmg * 0.6), pick, s)
        break
      case 'frostMaster':
      case 'neonMaster':
        this.fireFrom(lens, 17, Math.round(dmg * 0.8), pick)
        break
      case 'voltMaster':
      case 'drillMaster':
        h.spawnWave(h.vex, this.x, this.z + 1.5, p.x - this.x, p.z - this.z, 7.5, 1.4, 22, dmg, color, pick)
        h.fx.riseRing(this.x, 0.15, this.z + 1.5, color, 1.6, 18)
        break
      case 'scrapper':
      case 'tideMaster':
        // Scrap (or water) flung up out of its core: three marks round Flux.
        for (let k = 0; k < LOB_N; k++) {
          const a = Math.random() * Math.PI * 2
          const d = 0.5 + Math.random() * 2.2
          const x = p.x + Math.cos(a) * d
          const z = p.z + Math.sin(a) * d
          this.lob(pick, k, lens, x, p.y, z)
          this.drops.drop({ x, z, y: p.y, warn: LOB_WARN, fall: LOB_FALL, height: 0, reach: 1, cost: 0.07, lob: true, sound: k ? undefined : 'alert', color })
        }
        break
      case 'magnetMaster':
        h.pull(this.x, this.z + 2, 2.4, 1.4)
        this.fieldT = 1.4
        h.sfx('locate', this.x, this.z)
        this.streaks(color, -1)
        break
      case 'galeMaster':
        h.pull(this.x, this.z + 2, -3.2, 1.2)
        h.sfx('gust', this.x, this.z)
        this.gustT = 1.2
        break
      case 'rotorMaster':
        for (const s of [-0.5, 0.5]) this.fire(s * 4, 6.9, -1, 8, Math.round(dmg * 0.6), s * 0.4, pick)
        break
    }
  }

  /** A pull or a gust you can see: motes streaming between the giant and
   *  Flux (`dir` 1 out toward him, -1 in toward the giant). */
  private streaks(color: string, dir: number, n = 26): void {
    const p = this.host.player
    const dx = p.x - this.x
    const dz = p.z - (this.z + 2)
    const d = Math.max(1, Math.hypot(dx, dz))
    const fast = dir > 0 ? 15 : 9
    for (let k = 0; k < n; k++) {
      const f = Math.random()
      const side = (Math.random() - 0.5) * 5
      const x = this.x + dx * f - dz / d * side
      const z = this.z + 2 + dz * f + dx / d * side
      this.puff(x, 0.4 + Math.random() * 2.4, z, dir * dx / d * fast, 0, dir * dz / d * fast, color, dir > 0 ? 0.24 : 0.3, 0.5, 0.5)
    }
  }

  private startSweep(kind: 'laser' | 'prism'): void {
    const p = this.host.player
    fightHook.log?.attack()
    this.sweepKind = kind
    this.sweepT = 0
    this.sweepHit = false
    const o = this.worldOf(kind === 'laser' ? this.eyeAt : this.lensAt, _o)
    const toFlux = Math.atan2(p.x - o.x, p.z - o.z)
    // (The prism's was settled as it began to charge: its mark is on the roof)
    if (kind === 'laser') this.sweepDir = Math.random() < 0.5 ? 1 : -1
    // It starts off to one side of Flux and sweeps through him.
    this.sweepYaw = toFlux - this.sweepDir * SWEEP_ARC / 2
    if (kind === 'laser') this.host.sfx('bossWarn', this.x, this.z)
  }

  /**
   * The beam this frame, from its emitter (the eye or the lens, as the body
   * stands now) along `yaw`: it dips to Flux's chest height at his range and
   * runs on to the floor or a wall. Draws it (`alpha`, `r`) and returns its
   * reach across the floor (m) — the hit test uses the same origin and line.
   */
  private aimBeam(yaw: number, r: number, color: Color, alpha: number): number {
    const o = this.worldOf(this.sweepKind === 'laser' ? this.eyeAt : this.lensAt, _o)
    const { reach, pitch } = this.beamLine(o, yaw)
    this.beam.fire(o, yaw, pitch, reach / Math.cos(pitch), r, color, alpha, this.lookT)
    return reach
  }

  /** How a beam from `o` along `yaw` runs: its dip, how far over the floor. */
  private beamLine(o: Vector3, yaw: number): { reach: number; pitch: number } {
    const p = this.host.player
    const range = Math.max(4, Math.hypot(p.x - o.x, p.z - o.z))
    const drop = Math.max(0.2, o.y - BEAM_AIM_Y)
    const pitch = Math.atan2(drop, range)
    // Out to the floor, unless a wall of the roof comes first.
    const toFloor = o.y > 0 ? o.y / Math.tan(pitch) : 0
    const sx = Math.sin(yaw)
    const sz = Math.cos(yaw)
    const x0 = this.roof.x0 * CELL
    const x1 = (this.roof.x0 + this.roof.w) * CELL
    const z0 = this.roof.z0 * CELL
    const z1 = (this.roof.z0 + this.roof.h) * CELL
    let toWall = 200
    if (sx > 1e-4) toWall = Math.min(toWall, (x1 - o.x) / sx)
    if (sx < -1e-4) toWall = Math.min(toWall, (x0 - o.x) / sx)
    if (sz > 1e-4) toWall = Math.min(toWall, (z1 - o.z) / sz)
    if (sz < -1e-4) toWall = Math.min(toWall, (z0 - o.z) / sz)
    return { reach: Math.max(1, Math.min(toFloor, toWall)), pitch }
  }

  /** The sweep's way over the roof: all of what it will burn, a line on it
   *  where the beam stands (`k` 0..1), from which side it comes. */
  private markSweep(k: number, width: number, show: number): void {
    const o = this.worldOf(this.sweepKind === 'laser' ? this.eyeAt : this.lensAt, _o)
    const mid = this.sweepYaw + this.sweepDir * SWEEP_ARC / 2
    const m = this.fan
    m.mesh.position.set(o.x, 0.04, o.z)
    m.mesh.rotation.y = mid
    m.cone(Math.max(FAN_FROM + 1, this.beamLine(o, mid).reach), SWEEP_ARC / 2 + width, FAN_FROM, this.sweepDir as 1 | -1)
      .look('danger', TELE_ORANGE).set((width + SWEEP_ARC * k) / (SWEEP_ARC + 2 * width), this.lookT, show, true)
  }

  /** The tell where the next attack leaves the giant: orange, a shield takes
   *  it; red, better out of its way. It closes as the attack comes. */
  private stepTell(): void {
    let from: Object3D | null = null
    let k = 0
    let dur = 1
    let size = 2.4
    let red = false
    if (this.chargeT >= 0) {
      dur = this.tells.prism * 0.6
      k = 1 - (this.tells.prism - this.chargeT) / dur
      if (k >= 0) from = this.lensAt
      size = PRISM_EDGE / TELE_CLOSED
      this.prism.position.copy(this.worldOf(this.lensAt, _v))
      setPrismRing(this.prism, this.chargeT / this.tells.prism, this.lookT)
    } else this.prism.visible = false
    if (this.sweepT >= 0) {
      dur = this.tells.laser
      k = this.sweepT / dur
      if (this.sweepKind === 'laser' && k < 1) from = this.eyeAt
    } else if (this.chargeT < 0) {
      this.fan.hide()
      if (this.armNext >= 0) {
        dur = this.tells.arm
        k = 1 - this.armT / dur
        from = this.muzzles[this.armNext]!
      } else if (this.bodyPick && !HARMLESS.has(this.bodyPick)) {
        dur = this.tells.body
        k = 1 - this.bodyT / dur
        from = this.lensAt
        red = RED.has(this.bodyPick)
      } else if (this.phase === 1 && this.stompT < this.tells.stomp) {
        // (Over what comes down: both feet)
        dur = this.tells.stomp
        k = 1 - this.stompT / dur
        red = true
        _v.set(this.x, this.root.position.y + 1.7, this.z + 1.6)
        this.tell.position.copy(_v)
        setTeleRing(this.tell, k, red, 0, 3)
        return
      }
    }
    if (!from) {
      this.tell.visible = false
      return
    }
    this.tell.position.copy(this.worldOf(from, _v))
    // (What he fires comes a while later: only the prism's own moment turns white)
    setTeleRing(this.tell, k, red, this.chargeT >= 0 ? Math.min(0.5, PARRY_WINDOW / dur) : 0, size)
  }

  private hideTells(): void {
    this.tell.visible = this.prism.visible = false
    this.fan.hide()
  }

  /** Lump `n` of `who`'s leaves the core for its mark at (x, y, z). */
  private lob(who: BossId, n: number, from: Vector3, x: number, y: number, z: number): void {
    const l = this.lobs[(who === 'scrapper' ? LOB_N : 0) + n]!
    l.t = 0
    l.from.copy(from)
    l.to.set(x, y + 0.2, z)
    this.stepLob(l)
  }

  private stepLob(l: Lob): void {
    const k = l.t / (LOB_WARN + LOB_FALL)
    l.prop.root.visible = k < 1
    if (k >= 1) {
      l.t = -1
      return
    }
    const { from: a, to: b } = l
    shellHeading(k, LOB_WARN + LOB_FALL, LOB_ARCH, a.x, a.y, a.z, b.x, b.y, b.z, _head)
    poseShotProp(l.prop, a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k + LOB_ARCH * Math.sin(k * Math.PI), a.z + (b.z - a.z) * k, _head[0]!, _head[1]!, _head[2]!, l.size, l.t)
  }

  private stepLobs(dt: number): void {
    for (const l of this.lobs) {
      if (l.t < 0) continue
      l.t += dt
      this.stepLob(l)
    }
    if (this.fieldT > 0) {
      this.fieldT -= dt
      const p = this.host.player
      this.host.field?.(this.x, this.z + 2, p.x, p.z)
    }
    if (this.gustT > 0) {
      // The gust blows as long as it pushes him
      if (Math.floor(this.gustT * 16) !== Math.floor((this.gustT - dt) * 16)) this.streaks('#5fcfb4', 1, 14)
      this.gustT -= dt
    }
  }

  private stepSweep(dt: number): void {
    const h = this.host
    const p = h.player
    this.sweepT += dt
    const laser = this.sweepKind === 'laser'
    const tell = laser ? this.tells.laser : 0
    const color = laser ? VISOR_ON : ALL_COLORS[Math.floor(this.sweepT * 2.5) % ALL_COLORS.length]!
    if (this.sweepT < tell) {
      // The tell: the head rears (`stepLook`), the eye flares and a faint
      // sight line shows where the sweep begins.
      const k = this.sweepT / tell
      this.markSweep(0, LASER_WIDTH, Math.min(1, this.sweepT / FAN_IN))
      this.aimBeam(this.sweepYaw, 0.05 + 0.04 * k, color, 0.25 + 0.35 * k * (0.6 + 0.4 * Math.sin(this.sweepT * 40)))
      const o = this.beam.origin
      _c.copy(color).lerp(WHITE, 0.5)
      this.beam.charge(o, 0.25 + 0.6 * k, _c, 0.7 + 0.3 * k, this.lookT)
      this.beam.shaft.visible = true
      if (Math.floor(this.sweepT * 12) !== Math.floor((this.sweepT - dt) * 12)) {
        // Motes drawn into the eye.
        for (let n = 0; n < 2; n++) {
          const a = Math.random() * Math.PI * 2
          this.puff(o.x + Math.cos(a) * 1.4, o.y + Math.sin(a) * 1.4, o.z + 0.3, -Math.cos(a) * 3.6, -Math.sin(a) * 3.6, -0.6, color, 0.22, 0.38, 0)
        }
      }
      return
    }
    const k = (this.sweepT - tell) / LASER_SWEEP
    if (k > 1) {
      this.sweepT = -1
      this.beam.hide()
      return
    }
    if (this.sweepT - dt < tell) {
      // It fires: a kick, a flash, a rumble.
      if (laser) this.headKick = 1
      else this.bodyKick = 1
      h.shake(laser ? 0.2 : 0.4)
      h.skyFlash?.(laser ? 0.2 : 0.45)
      if (!laser) pushHud({ t: 'flash', color: '#ffffff', strength: 0.22 })
    }
    const yaw = this.sweepYaw + this.sweepDir * SWEEP_ARC * k
    // In fast, out fast, a flicker in between.
    const ease = Math.min(1, k / 0.06, (1 - k) / 0.08)
    const r = (laser ? LASER_R : PRISM_R) * (0.35 + 0.65 * ease) * (1 + 0.06 * Math.sin(this.lookT * 70))
    this.markSweep(k, laser ? LASER_WIDTH : PRISM_WIDTH, Math.min(1, (1 - k) / 0.12))
    const reach = this.aimBeam(yaw, r, color, 0.6 + 0.4 * ease)
    h.shake(dt * (laser ? 1.95 : 2.3))
    this.sparkT -= dt
    if (this.sparkT <= 0) {
      this.sparkT = 0.05
      const e = this.beam.end
      const hex = laser ? MASTER_COLOR.neonMaster : MASTER_COLOR[ALL_MASTERS[Math.floor(this.sweepT * 2.5) % ALL_MASTERS.length]!]
      h.fx.sparks(e.x, e.y + 0.1, e.z, hex, laser ? 5 : 8, laser ? 6 : 8, laser ? 0.18 : 0.26)
      if (Math.random() < 0.35) h.fx.flash(e.x, e.y + 0.2, e.z, hex, laser ? 1.2 : 2.2, 0.12)
    }
    if (this.sweepHit) return
    // The same line the beam is drawn along: its origin, its yaw, its reach.
    const o = this.beam.origin
    const toFlux = Math.atan2(p.x - o.x, p.z - o.z)
    let d = toFlux - yaw
    d = Math.atan2(Math.sin(d), Math.cos(d))
    const width = laser ? LASER_WIDTH : PRISM_WIDTH
    if (Math.abs(d) < width && p.y < 1.5 && Math.hypot(p.x - o.x, p.z - o.z) <= reach + 0.6) {
      this.sweepHit = true
      const dmg = Math.round(this.host.dmg * (laser ? 1.2 : 1.8))
      h.hitPlayer(h.vex, dmg, { blockable: true, fromX: o.x, fromZ: o.z, kind: 'shot' })
    }
  }

  private stepCharge(dt: number): void {
    this.chargeT += dt
    const k = Math.min(1, this.chargeT / this.tells.prism)
    // The light in the lens runs through the ten colours, ten cells fill round
    // it (`stepTell`), and where the beam will sweep lies on the roof, swinging
    // after Flux until it fires.
    const c = ALL_COLORS[Math.floor(this.chargeT * 2.5) % ALL_COLORS.length]!
    const p = this.host.player
    this.sweepKind = 'prism'
    const from = this.worldOf(this.lensAt, _o)
    this.sweepYaw = Math.atan2(p.x - from.x, p.z - from.z) - this.sweepDir * SWEEP_ARC / 2
    this.markSweep(0, PRISM_WIDTH, Math.min(1, this.chargeT / FAN_IN))
    const o = this.worldOf(this.lensAt, _o)
    this.beam.charge(o, 0.35 + 0.55 * k * k, c, 0.6 + 0.4 * k, this.lookT)
    if (Math.floor(this.chargeT * 20) !== Math.floor((this.chargeT - dt) * 20)) {
      for (let n = 0; n < 3; n++) {
        const a = Math.random() * Math.PI * 2
        const rr = 2.2 + Math.random()
        this.puff(o.x + Math.cos(a) * rr, o.y + Math.sin(a) * rr, o.z + 0.4, -Math.cos(a) * rr * 2.6, -Math.sin(a) * rr * 2.6, -0.8, ALL_COLORS[(n + Math.floor(this.chargeT * 7)) % ALL_COLORS.length]!, 0.3, 0.38, 0)
      }
    }
    this.host.shake(dt * 1.95 * k)
    if (this.chargeT >= this.tells.prism) {
      this.chargeT = -1
      this.beam.hide()
      this.startSweep('prism')
      this.host.sfx('chargeShotBig', this.x, this.z)
    }
  }

  // ─── Hits ──────────────────────────────────────────────────────────────────

  /** A player shot meets the giant: the live part takes it, the others ring. */
  shot(s: Shot): boolean {
    if (s.owner !== 'player' || (this.state !== 'fight' && this.state !== 'intro')) return false
    if (this.state === 'intro' && !this.root.visible) return false
    for (const part of this.parts) {
      if (part.gone || !part.root.visible) continue
      const wx = this.x + part.wx
      const wz = this.z + part.wz
      // (It sinks once its feet are gone: the parts with it.)
      const d = Math.hypot(s.x - wx, s.y - (part.wy + this.root.position.y), s.z - wz)
      const outer = part.r * 1.9 + s.radius
      if (d > outer) continue
      const live = this.state === 'fight' && (GM_PHASES[this.phase] ?? []).includes(part.id)
      if (!live) {
        this.host.fx.sparks(s.x, s.y, s.z, '#ffffff', 6, 4, 0.14)
        pushHud({ t: 'text', x: s.x, y: s.y + 0.3, z: s.z, key: 'combat.tink', color: '#dfe7ff' })
        this.host.sfx('tink', s.x, s.z)
        return true
      }
      const weakSpot = d <= part.r + s.radius
      const weak = !!s.weapon && s.kind === 'special' && s.weapon === part.weakTo
      const dmg = Math.max(1, Math.round(s.dmg * (weakSpot ? WEAK_SPOT_MUL : 1) * (weak ? WEAKNESS_MUL : 1)))
      this.hit(part, dmg, s, weak || weakSpot)
      return true
    }
    return false
  }

  private hit(part: Part, dmg: number, s: Shot, strong: boolean): void {
    const h = this.host
    part.hp -= dmg
    part.flash = 1
    pushHud({ t: 'damage', x: s.x, y: s.y + 0.2, z: s.z, amount: dmg, crit: s.crit, weak: strong, toPlayer: false })
    h.fx.sparks(s.x, s.y, s.z, MASTER_COLOR[part.master], 8, 5, 0.16)
    h.sfx(strong ? 'hitHeavy' : 'hit', s.x, s.z)
    this.syncBar()
    if (part.hp <= 0) this.breakPart(part)
  }

  private breakPart(part: Part): void {
    const h = this.host
    part.hp = 0
    part.gone = true
    part.fallT = 0
    h.fx.orbBurst(this.x + part.wx, part.wy + this.root.position.y, this.z + part.wz, MASTER_COLOR[part.master], 2)
    h.sfx('explode', this.x + part.wx, this.z)
    h.shake(0.5)
    if (part.id === 'armL' || part.id === 'armR') this.armNext = -1
    const next = this.currentPhase()
    if (next >= GM_PHASES.length) {
      this.state = 'dying'
      this.t = 0
      this.marker.visible = false
      this.beam.hide()
      this.hideTells()
      this.sweepT = -1
      this.chargeT = -1
      this.bodyPick = null
      return
    }
    if (next !== this.phase) {
      this.phase = next
      this.sweepT = -1
      this.chargeT = -1
      this.beam.hide()
      this.hideTells()
      h.say(`hint.gm.${PHASE_LINE[next]}`)
      // The body crashes down a little once the feet are gone: the head is in reach.
      if (next === 2) this.root.position.y = HOVER_Y
      // With no legs left, it flies: the wings unfold out of its back.
      if (next >= 2) this.deployWings(false)
    }
  }

  private stepFall(part: Part, dt: number): void {
    if (part.fallT < 0) return
    part.fallT += dt
    const k = part.fallT
    part.root.position.y = -4.9 * k * k
    part.root.rotation.z = (part.wx >= 0 ? -1 : 1) * k * 1.4
    if (k > 1.3) {
      part.root.visible = false
      part.fallT = -1
    }
  }

  private stepDeath(dt: number): void {
    const h = this.host
    const before = this.t
    this.t += dt
    // Chain explosions round the wreck, a flash every third of a second at most.
    if (Math.floor(this.t * 5) !== Math.floor(before * 5)) {
      const part = this.parts[Math.floor(Math.random() * this.parts.length)]!
      h.fx.orbBurst(this.x + part.wx + (Math.random() - 0.5) * 2, part.wy + Math.random() + this.root.position.y, this.z + part.wz, MASTER_COLOR[part.master], 1.6)
      h.sfx('explode', this.x, this.z)
      h.shake(0.3)
    }
    if (Math.floor(this.t * 3) !== Math.floor(before * 3)) pushHud({ t: 'flash', color: '#ffffff', strength: 0.35 })
    if (this.t >= DEATH_S) {
      this.state = 'done'
      this.root.visible = false
      this.beam.hide()
      hud.bossName = ''
      hud.bossMarks = []
      showBanner('bossDown')
      h.onDefeated()
    }
  }

  // ─── The save (the climb's feature slot) ───────────────────────────────────

  save(): unknown {
    if (this.state === 'dormant') return null
    return { s: this.state === 'done' || this.state === 'dying' ? 'done' : 'fight', hp: this.parts.map(p => Math.round(p.hp)) }
  }

  restore(s: unknown): void {
    const o = s as { s?: string; hp?: unknown } | null
    if (!o || typeof o !== 'object') return
    if (Array.isArray(o.hp)) {
      o.hp.forEach((v, i) => {
        const p = this.parts[i]
        if (!p || typeof v !== 'number') return
        p.hp = Math.max(0, Math.min(p.max, v))
        p.gone = p.hp <= 0
      })
    }
    if (o.s === 'done') {
      this.state = 'done'
      this.root.visible = false
      return
    }
    // Back to the fight as it stood: no intro, no second banner.
    if (this.currentPhase() >= 2) {
      this.root.position.y = HOVER_Y
      this.deployWings(true)
    }
    this.wake(true)
  }

  /** Whole again, on its feet, every part at full health: Flux was down and
   *  starts from the checkpoint (owner, 2026-12-25). An ad, a gel or the free
   *  reboot brings him back where he fell instead, and what is broken stays so. */
  mend(): void {
    if (this.state !== 'fight') return
    for (const p of this.parts) {
      p.hp = p.max
      p.gone = false
      p.fallT = -1
      p.flash = 0
      p.root.rotation.z = 0
      p.root.scale.setScalar(1)
    }
    this.wingT = -1
    this.wings.visible = false
    this.root.position.y = 0
    this.sweepT = this.chargeT = this.armNext = -1
    this.armKick.fill(-1)
    this.bodyPick = null
    this.fieldT = this.gustT = 0
    this.armT = ARM_EVERY
    this.stompT = STOMP_EVERY
    this.laserT = LASER_EVERY
    this.prismT = PRISM_EVERY
    this.bodyT = BODY_EVERY
    for (const l of this.lobs) {
      l.t = -1
      l.prop.root.visible = false
    }
    this.drops.clear()
    this.beam.hide()
    this.hideTells()
    this.wake(true)
  }

  dispose(): void {
    this.drops.clear()
    this.root.removeFromParent()
    this.button.removeFromParent()
    this.beam.dispose()
    // (The marks' and the lumps' shapes are shared: they stay)
    this.aids.removeFromParent()
    this.prism.geometry.dispose()
    // (The sculpt's is shared: it stays)
    for (const o of [this.root, this.button]) dropGeometry(o)
    this.sculpt?.material.dispose()
    this.sculpt?.mesh.skeleton.dispose()
    for (const m of this.owned) m.dispose()
  }
}

/** The stomp's hop by the time left before it lands (`stompT`): a crouch,
 *  the rise, the slam; 0 the rest of the time. In hops (×STOMP_HOP). */
const hopAt = (left: number): number => {
  if (left >= STOMP_TELL || left <= 0) return 0
  const crouchEnd = STOMP_TELL - 0.25
  if (left > crouchEnd) return -0.2 * Math.sin((STOMP_TELL - left) / 0.25 * Math.PI / 2)
  if (left > 0.18) {
    const k = (crouchEnd - left) / (crouchEnd - 0.18)
    return -0.2 + 1.2 * (1 - (1 - k) * (1 - k))
  }
  const k = (0.18 - left) / 0.18
  return 1 - k * k
}

/** The wing beat at `ph` (0..1): -1 wings down, +1 up; up slowly over
 *  WING_UP_SHARE of it, then down fast. */
const wingStroke = (ph: number): number => ph < WING_UP_SHARE
  ? -Math.cos(ph / WING_UP_SHARE * Math.PI)
  : Math.cos((ph - WING_UP_SHARE) / (1 - WING_UP_SHARE) * Math.PI)

/** Atlas's line as each phase begins. */
const PHASE_LINE = ['arms', 'feet', 'head', 'body'] as const

/** Test seam: the giant's colours, phase by phase. */
export const __gmColor = (id: PartId): Color => new Color(MASTER_COLOR[PART_OF[id]])
