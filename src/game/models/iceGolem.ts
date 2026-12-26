import { Color } from 'three'
import { RigBuilder, ell, rcone, stone, type Rig } from './kit'
import type { EnemyColors } from './enemies'
import type { SculptData } from './sculpted'
import { repainted } from './wardenPaint'

/**
 * ─── The Ice Golem (#246) ────────────────────────────────────────────────────
 *
 * The Icebreaker Brute's frame and moves (`models/miniBoss/icebreakerBrute.ts`
 * poses it), grown out of the glacier: nothing on it but ice. Hewn blocks on
 * darker old ice, snow frozen on top of them, crystals out of its shoulders and
 * down its back, a crown of them, a heart alight in its chest and a bare one on
 * its back (its weak spot). The boulder and the shield it carries now and then are
 * at their full size here; the pose folds them away.
 *
 * Drawn in code here; sculpted in `tools/blender/ice_golem.py`.
 */

/** `main` its blocks, `deep` the old ice they turn on, `accent` the snow on top, `eye` all that glows. */
export const ICE_GOLEM_COLORS: EnemyColors = { main: '#7cc0f0', deep: '#1f4f9c', accent: '#e4f6ff', eye: '#9cf2ff', metal: '#4696dc' }
/** An elite's snow is gold, its light warm: it stands out from the first glance. */
export const ICE_GOLEM_ELITE: EnemyColors = { ...ICE_GOLEM_COLORS, accent: '#ffc94a', eye: '#ffe9a0' }

/** It is drawn this much over its build size. */
export const ICE_GOLEM_SCALE = 1.2

export const buildIceGolem = (c: EnemyColors = ICE_GOLEM_COLORS): Rig => {
  const rig = iceGolemParts(c).build({ outline: 0.022, height: 2.46 * ICE_GOLEM_SCALE })
  rig.root.scale.setScalar(ICE_GOLEM_SCALE)
  return rig
}

/** Its rig, not yet built (the z-fighting test reads its parts). */
export const iceGolemParts = (c: EnemyColors = ICE_GOLEM_COLORS): RigBuilder => {
  const b = new RigBuilder()
  b.bone('hips', null, [0, 1.0, 0])
    .bone('chest', 'hips', [0, 0.38, 0])
    .bone('head', 'chest', [0, 0.48, 0.06])
    .bone('shoulderL', 'chest', [-0.62, 0.22, 0])
    .bone('elbowL', 'shoulderL', [0, -0.42, 0])
    .bone('shoulderR', 'chest', [0.62, 0.22, 0])
    .bone('elbowR', 'shoulderR', [0, -0.42, 0])
    .bone('hipL', 'hips', [-0.22, -0.08, 0])
    .bone('kneeL', 'hipL', [0, -0.42, 0])
    .bone('hipR', 'hips', [0.22, -0.08, 0])
    .bone('kneeR', 'hipR', [0, -0.42, 0])
    .bone('boulder', 'chest', [0, 1.38, 0.12])
    .bone('shield', 'chest', [0, -0.05, 0.78])
    .bone('jaw', 'head', [0, 0.03, 0.02])
  const shard = (bone: string, p: [number, number, number], r: [number, number, number], w: number, h: number): void => {
    b.part(bone, rcone(w, 0.006, h, 0.01, 4), c.eye, { p, r, glow: true, outline: false })
  }
  b.part('hips', stone(0.34, 3), c.deep, { s: [1.05, 0.72, 0.85] })
  b.part('chest', stone(0.52, 5), c.main, { p: [0, 0.08, 0], s: [1.08, 0.86, 0.78] })
  b.part('chest', ell(0.1, 0.13, 0.07), c.eye, { p: [0, 0.08, 0.42], glow: true, outline: false })
  b.part('chest', ell(0.17, 0.17, 0.1), c.eye, { p: [0, 0.145, -0.44], glow: true, outline: false })
  for (let k = 0; k < 5; k++) shard('chest', [(k - 2) * 0.15, 0.5 - Math.abs(k - 2) * 0.07, -0.26], [-0.6, 0, (k - 2) * -0.26], 0.075, 0.44 - Math.abs(k - 2) * 0.06)
  b.part('head', stone(0.2, 7), c.main, { p: [0, 0.14, 0], s: [1, 0.86, 1] })
  b.part('head', stone(0.19, 9), c.accent, { p: [0, 0.235, 0.06], s: [1.1, 0.4, 0.95] })
  b.part('head', ell(0.05, 0.022, 0.025), c.eye, { p: [-0.08, 0.155, 0.19], r: [0, 0, -0.25], glow: true, outline: false })
  b.part('head', ell(0.05, 0.022, 0.025), c.eye, { p: [0.08, 0.155, 0.19], r: [0, 0, 0.25], glow: true, outline: false })
  b.part('jaw', stone(0.13, 13), c.deep, { p: [0, -0.04, 0.1], s: [1.05, 0.55, 0.95] })
  for (let k = 0; k < 5; k++) shard('head', [(k - 2) * 0.075, 0.36 - Math.abs(k - 2) * 0.035, -0.02], [-0.12, 0, (k - 2) * -0.3], 0.05, 0.3 - Math.abs(k - 2) * 0.05)
  b.mirror((s, t) => {
    const n = s > 0 ? 1 : 0
    b.part(`shoulder${t}`, stone(0.3, 17 + n), c.main, { p: [s * 0.08, 0.06, 0], s: [1.05, 0.85, 1.1] })
    b.part(`shoulder${t}`, stone(0.24, 27 + n), c.accent, { p: [s * 0.09, 0.27, 0], s: [1.05, 0.42, 1.1] })
    b.part(`shoulder${t}`, stone(0.17, 37 + n), c.deep, { p: [0, -0.24, 0], s: [1, 1.2, 1] })
    shard(`shoulder${t}`, [s * 0.1, 0.5, 0.02], [0, 0, -s * 0.16], 0.075, 0.42)
    shard(`shoulder${t}`, [s * 0.25, 0.4, -0.08], [-0.25, 0, -s * 0.6], 0.065, 0.36)
    shard(`shoulder${t}`, [s * 0.22, 0.38, 0.12], [0.3, 0, -s * 0.55], 0.055, 0.3)
    b.part(`elbow${t}`, stone(0.23, 47 + n), c.main, { p: [s * 0.01, -0.16, 0], s: [1, 1.1, 1] })
    b.part(`elbow${t}`, stone(0.26, 57 + n), c.accent, { p: [0, -0.44, 0.03], s: [1, 0.9, 1] })
    shard(`elbow${t}`, [s * 0.24, -0.06, 0], [0, 0, -s * 0.75], 0.055, 0.34)
    shard(`elbow${t}`, [s * 0.24, -0.2, -0.08], [-0.2, 0, -s * 0.8], 0.05, 0.28)
    b.part(`hip${t}`, stone(0.19, 67 + n), c.main, { p: [0, -0.2, 0], s: [0.95, 1.2, 1] })
    b.part(`knee${t}`, stone(0.17, 77 + n), c.deep, { p: [0, -0.1, 0], s: [1, 1.1, 1] })
    b.part(`knee${t}`, stone(0.12, 87 + n), c.accent, { p: [0, 0, 0.14], s: [1.05, 1.1, 0.6] })
    b.part(`knee${t}`, stone(0.24, 97 + n), c.main, { p: [0, -0.4, 0.07], s: [0.9, 0.7, 1.2] })
  })
  b.part('boulder', stone(0.5, 7), c.main)
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + 0.4
    shard('boulder', [Math.sin(a) * 0.5, 0.12 - (k % 2) * 0.24, Math.cos(a) * 0.5], [Math.cos(a) * 1.3, 0, -Math.sin(a) * 1.3], 0.08, 0.3)
  }
  b.part('shield', stone(0.82, 3), c.main, { s: [1.05, 1.15, 0.24] })
  b.part('shield', ell(0.24, 0.3, 0.06), c.eye, { p: [0, 0.08, 0.21], glow: true, outline: false })
  return b
}

/** Pieces with snow frozen on them, and those that burn (tools/blender/ice_golem.py). */
const SNOW = /^(trap|brow|cap|cuff|kneecap|cod)/
const LIGHT = /^(heart|core|eye|maw|crown|fan|spines)/
const lum = (c: Color): number => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b
const WHITE = new Color('#ffffff')

/** The sculpt in an elite's colours: gold on its snow, warm light in its crystals. */
export const paintIceGolem = (d: SculptData, c: EnemyColors, base: EnemyColors): SculptData => {
  if (c.accent === base.accent && c.eye === base.eye) return d
  const [snow, light] = [new Color(c.accent), new Color('#ffb52e')]
  return repainted(d, (name) => {
    const to = SNOW.test(name) ? snow : LIGHT.test(name) ? light : null
    return to && ((q) => {
      // Its shading stays: dark at the foot, white where it was white
      const l = lum(q)
      q.copy(to).multiplyScalar(0.35 + 0.75 * Math.min(1, l)).lerp(WHITE, Math.max(0, l - 0.72) * 2)
    })
  })
}
