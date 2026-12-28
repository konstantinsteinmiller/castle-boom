import { RigBuilder, sph, ell, cap, torus, rcyl, rcone, xform, type Rig, pose, poseAdd, nudge } from './kit'
import { buildHero, buildHeroLite, animateHeroWalk, animateHeroHop, VEX_VISOR, FLUX_HEAD, type HeroBuildOpts } from './hero'
import { lightModels } from '@/game/engine/lightModels'
import { perfFlag } from '@/use/perfVariants'
import { fluxSculpt } from './figureRigs'
import type { EnemyColors } from './enemies'
import { JOG_GAIT, JOG_BOB, gaitAmp, type EnemyMotion } from './motion'
import { legL } from './gait'

/**
 * ─── The Shade and the Bulwark (owner, 2026-12-21) ──────────────────────────
 *
 * Two machines of Vex's that answer Flux's own moves:
 *
 *  - The SHADE is Flux in black: his rig (`buildHero`), graphite where he is
 *    pearl, a red visor and red eyes, and a laser saber in the fist where his
 *    cannon is. It leaps at him and slashes, squashing on every landing.
 *  - The BULWARK is a red guard droid on the Shield Trooper's skeleton (the
 *    same bones and legs, so it walks and guards with the Trooper's animation,
 *    `poseTrooper`), behind a hexagonal energy shield that parries his shots
 *    back at him.
 */

/** The Shade's eye: white-hot, then red to its rim (Flux's lens, recoloured). */
const SHADE_LENS: Array<[number, string]> = [
  [0, '#fff4f2'], [0.3, '#ffd6d2'], [0.42, '#ff8a80'], [0.55, '#ff4a44'], [0.7, '#f0222e'], [0.86, '#c8101e'], [1, '#a00a18']
]
const SHADE_HALO: Array<[number, string]> = [[0, '#5c0612'], [0.64, '#5c0612'], [0.76, '#42040c'], [0.88, '#24020a']]
/** The saber: its blade, and the hilt it comes out of. */
export const SHADE_BLADE = '#ff3048'
const SHADE_HILT = '#9aa3b8'

/** Baseline arm (`?perf=shade-legacy`): the full Shade on a weak device too. */
const SHADE_LEGACY = perfFlag('shade-legacy')

/** The Shade: Flux's rig in black (~41k triangles with its outline), and on a
 *  weak device, or a medium one that struggles (`lightModels.ts`), a low-poly
 *  one on the same bones, at most 5k (owner, 2026-12-22). `lite` forces either (tests). With Flux's sculpt here, his body
 *  in its colours (`fluxPaint.ts`), the lightest one there. */
export const buildShade = (c: EnemyColors, lite = lightModels() && !SHADE_LEGACY): Rig => {
  const colors = { main: c.main, accent: c.accent, buster: c.main, core: c.eye }
  const o: HeroBuildOpts = { saber: { blade: SHADE_BLADE, hilt: SHADE_HILT }, head: { main: c.main, visor: VEX_VISOR, lens: SHADE_LENS, halo: SHADE_HALO, glass: FLUX_HEAD.glass }, gloss: false }
  return fluxSculpt('shade')?.(colors, o) ?? (lite ? buildHeroLite(colors, o) : buildHero(colors, o))
}

/** The one that fights as Flux does (`miniBoss/mirrorShade.ts`): the same dark body with Flux's
 *  cannon on its arm, in a red that stands out on the black Fortress. */
export const buildShadeGunner = (lite = lightModels()): Rig => {
  const colors = { main: '#3b3b50', accent: '#a3152a', buster: '#d02038', core: '#ff5a4a' }
  const o: HeroBuildOpts = { head: { main: colors.main, visor: VEX_VISOR, lens: SHADE_LENS, halo: SHADE_HALO, glass: FLUX_HEAD.glass }, gloss: false }
  return fluxSculpt('shade')?.(colors, o) ?? (lite ? buildHeroLite(colors, o) : buildHero(colors, o))
}

/** What the Shade is doing, for its pose. */
/** (`air` is a plain jump; `strike` the leap that comes down on Flux with
 *  the saber.) */
export type ShadeAct = 'idle' | 'crouch' | 'air' | 'strike' | 'windup' | 'slash' | 'recover' | 'draw' | 'dash'

/** The strike leap: the saber comes down over this last share of the flight. */
const STRIKE_DOWN = 0.24

/**
 * The Shade's pose. `k` 0..1 runs through the act (the crouch's depth, the
 * wind-up's draw, the slash's swing); `squash` 0..1 the squishy squash and
 * stretch the sim springs on a landing (the root's scale: wider and lower);
 * `base` the rig's own scale (an elite's ×1.18).
 */
export const poseShade = (rig: Rig, act: ShadeAct, k: number, squash: number, base: number, t: number, m: EnemyMotion): void => {
  if (act === 'crouch') animateHeroHop(rig, k, 0, t)
  else if (act === 'air') animateHeroHop(rig, 0, Math.min(1, k * 2), t)
  else if (act === 'strike') animateHeroHop(rig, 0, Math.min(1, k * 2.5, (1 - k) / 0.3), t)
  else {
    animateHeroWalk(rig, m, t, JOG_GAIT, JOG_BOB)
    // Leaning into its run, as Flux does through the Lab.
    poseAdd(rig, 'spine', 0.12 * m.walk, 0, 0)
  }
  // The saber arm (R: the cannon's arm, mirrored onto his right by the rig)
  if (act === 'draw') {
    // Low on its legs, the saber drawn back to the hip, its point on him.
    const u = Math.min(1, k * 2.2)
    nudge(rig, 'hips', 0, -0.1 * u, 0)
    poseAdd(rig, 'spine', 0.3 * u, 0, 0)
    pose(rig, 'shoulderR', 0.7 * u, 0, 0.25)
    pose(rig, 'elbowR', -0.95 * u, 0, 0)
    pose(rig, 'chest', 0, 0.5 * u, 0)
    pose(rig, 'shoulderL', -0.9 * u, 0, -0.3)
  } else if (act === 'dash') {
    // Laid into the run, the arm stretched out, the blade level ahead.
    const u = Math.min(1, k * 5)
    nudge(rig, 'hips', 0, -0.07 * u, 0.12 * u)
    pose(rig, 'hips', 0.6 * u, 0, 0)
    pose(rig, 'spine', 0.35 * u, 0, 0)
    pose(rig, 'chest', 0.05 * u, -0.3 * u, 0)
    pose(rig, 'head', -0.75 * u, 0.3 * u, 0)
    // (The blade leaves the fist square to the forearm: with the body laid
    // forward the arm hangs ahead of it, and the blade points down the lane.)
    pose(rig, 'shoulderR', -1.25 * u, 0.3 * u, 0.12)
    pose(rig, 'elbowR', 0.15 * u, 0, 0)
    pose(rig, 'shoulderL', 0.75 * u, 0, -0.5)
    pose(rig, 'hipL', -1.35 * u, 0, 0)
    pose(rig, 'kneeL', 0.8 * u, 0, 0)
    pose(rig, 'hipR', 0.35 * u, 0, 0)
    pose(rig, 'kneeR', 0.5 * u, 0, 0)
  } else if (act === 'windup') {
    // Drawn up and back over the shoulder, the body turned into it.
    pose(rig, 'shoulderR', -2.5 * k, 0.4 * k, 0.55 * k)
    pose(rig, 'elbowR', -0.7 * k - 0.2, 0, 0)
    pose(rig, 'chest', 0.05, 0.45 * k, 0)
    pose(rig, 'shoulderL', -0.4 * k, 0, -0.5 * k)
  } else if (act === 'strike') {
    // Up over the shoulder through the flight, down as it lands (the
    // slash's own swing: `recover` takes over from its end).
    const up = Math.min(1, k * 3)
    const dn = Math.max(0, (k - 1 + STRIKE_DOWN) / STRIKE_DOWN)
    const u = 1 - (1 - dn) * (1 - dn)
    pose(rig, 'shoulderR', -0.55 - 1.95 * up + 2.1 * u, -0.2 + 0.6 * up - 0.9 * u, 0.25 + 0.3 * up - 1.1 * u)
    pose(rig, 'elbowR', -0.6 - 0.3 * up + 0.6 * u, 0, 0)
    pose(rig, 'chest', -0.12 * up + 0.24 * u, 0.45 * up - 0.95 * u, 0)
    pose(rig, 'shoulderL', -0.4 * up, 0, -0.5 * up)
  } else if (act === 'slash') {
    // Down and across: from over the shoulder to low at the other hip.
    const u = 1 - (1 - k) * (1 - k)
    pose(rig, 'shoulderR', -2.5 + 2.1 * u, 0.4 - 0.9 * u, 0.55 - 1.1 * u)
    pose(rig, 'elbowR', -0.9 + 0.6 * u, 0, 0)
    pose(rig, 'chest', 0.12 * u, 0.45 - 0.95 * u, 0)
    pose(rig, 'shoulderL', -0.4, 0, -0.5)
  } else if (act === 'recover') {
    pose(rig, 'shoulderR', -0.4 * (1 - k), -0.5 * (1 - k), -0.55 * (1 - k) + 0.25 * k)
    pose(rig, 'elbowR', -0.3 - 0.3 * k, 0, 0)
  } else if (act === 'air') {
    // The saber held out ahead over the leap.
    pose(rig, 'shoulderR', -1.6, 0.2, 0.3)
    pose(rig, 'elbowR', -0.3, 0, 0)
  } else if (act === 'idle' || act === 'crouch') {
    // Saber low and forward, ready; a bounce on its toes when it stands.
    // (On the run the arm swings against the leg, like the other one.)
    const swing = act === 'idle' ? (legL.th / JOG_GAIT.A) * 0.35 * gaitAmp(m.walk) : 0
    pose(rig, 'shoulderR', -0.55 - swing, -0.2, 0.25)
    pose(rig, 'elbowR', -0.6, 0, 0)
    if (act === 'idle') nudge(rig, 'hips', 0, -0.012 * (1 - m.walk) * (0.5 + 0.5 * Math.sin(t * 7)), 0)
  }
  // Squishy: a landing squashes it wide and low, then it springs back.
  const s = squash
  rig.root.scale.set(base * (1 + 0.16 * s), base * (1 - 0.24 * s), base * (1 + 0.16 * s))
}

/** The Bulwark's energy shield: the hex's flat-to-flat radius, and how far it
 *  stands out in front of the forearm (the elbowL bone's frame). */
const SHIELD_R = 0.52
const SHIELD_AT: [number, number, number] = [0.02, -0.18, 0.22]

export const buildBulwark = (c: EnemyColors): Rig => {
  const b = new RigBuilder()
  // The Shield Trooper's skeleton, bone for bone (its gait and its acting).
  b.bone('hips', null, [0, 0.72, 0])
    .bone('chest', 'hips', [0, 0.26, 0])
    .bone('head', 'chest', [0, 0.28, 0])
    .bone('shoulderL', 'chest', [-0.3, 0.12, 0])
    .bone('elbowL', 'shoulderL', [0, -0.24, 0])
    .bone('shoulderR', 'chest', [0.3, 0.12, 0])
    .bone('elbowR', 'shoulderR', [0, -0.24, 0])
    .bone('hipL', 'hips', [-0.13, -0.06, 0])
    .bone('kneeL', 'hipL', [0, -0.3, 0])
    .bone('hipR', 'hips', [0.13, -0.06, 0])
    .bone('kneeR', 'hipR', [0, -0.3, 0])
  // A barrel chest, a dark belly plate with an amber stripe, a power pack on
  // its back (its weak spot, glowing).
  b.part('hips', ell(0.24, 0.15, 0.18), c.deep)
  b.part('chest', ell(0.31, 0.27, 0.24, 18, 12), c.main, { p: [0, 0.03, 0] })
  b.part('chest', ell(0.2, 0.11, 0.07), c.deep, { p: [0, -0.07, 0.2] })
  b.part('chest', ell(0.13, 0.025, 0.03), c.accent, { p: [0, -0.07, 0.265], outline: false })
  b.part('chest', rcyl(0.15, 0.2, 0.05, 14), c.metal, { p: [0, 0.06, -0.24], r: [Math.PI / 2, 0, 0] })
  b.part('chest', sph(0.09, 12, 8), c.eye, { p: [0, 0.06, -0.33], glow: true, outline: false })
  // A squat dome helmet, a dark visor band with one glowing slit, two fins.
  b.part('head', sph(0.2, 18, 12), c.main, { p: [0, 0.1, 0] })
  b.part('head', ell(0.19, 0.065, 0.11), '#1a1214', { p: [0, 0.09, 0.11] })
  b.part('head', ell(0.13, 0.022, 0.03), c.eye, { p: [0, 0.09, 0.215], glow: true, outline: false })
  b.mirror((s, t) => {
    b.part('head', rcone(0.06, 0.015, 0.16, 0.012, 8), c.accent, { p: [s * 0.13, 0.25, -0.02], r: [0, 0, -s * 0.45] })
    // Broad pauldrons over dark ball joints.
    b.part(`shoulder${t}`, sph(0.11, 12, 8), c.deep)
    b.part(`shoulder${t}`, ell(0.17, 0.1, 0.16), c.main, { p: [s * 0.03, 0.05, 0] })
    b.part(`shoulder${t}`, cap(0.07, 0.12), c.metal, { p: [0, -0.12, 0] })
    b.part(`hip${t}`, cap(0.085, 0.16), c.main, { p: [0, -0.14, 0] })
    b.part(`knee${t}`, cap(0.08, 0.12), c.metal, { p: [0, -0.1, 0] })
    b.part(`knee${t}`, ell(0.14, 0.1, 0.2), c.deep, { p: [0, -0.3, 0.04] })
  })
  // Left: the hexagonal energy shield — a dark frame, the red-orange energy
  // face standing well proud of it front and back (never coplanar), a boss.
  b.part('elbowL', cap(0.08, 0.1), c.deep, { p: [0, -0.08, 0] })
  b.part('elbowL', xform(rcyl(SHIELD_R, 0.07, 0.025, 6), [0, 0, 0], [Math.PI / 2, 0, 0]), c.deep, { p: SHIELD_AT })
  b.part('elbowL', xform(rcyl(SHIELD_R * 0.84, 0.13, 0.03, 6), [0, 0, 0], [Math.PI / 2, 0, 0]), '#ff6a3a', { p: SHIELD_AT, glow: true, outline: false })
  b.part('elbowL', xform(torus(SHIELD_R * 0.42, 0.022, 6, 6), [0, 0, 0], [0, 0, Math.PI / 6]), c.accent, { p: [SHIELD_AT[0], SHIELD_AT[1], SHIELD_AT[2] + 0.1], outline: false })
  b.part('elbowL', ell(0.1, 0.1, 0.05), c.main, { p: [SHIELD_AT[0], SHIELD_AT[1], SHIELD_AT[2] + 0.1] })
  // Right: a stubby arm blaster, one shot at a time.
  b.part('elbowR', rcyl(0.085, 0.3, 0.03, 14), c.metal, { p: [0, -0.12, 0] })
  b.part('elbowR', torus(0.075, 0.022, 6, 14), c.accent, { p: [0, -0.27, 0], r: [Math.PI / 2, 0, 0] })
  b.part('elbowR', sph(0.05, 10, 8), c.eye, { p: [0, -0.29, 0], glow: true, outline: false })
  return b.build({ outline: 0.018, height: 1.7 })
}
