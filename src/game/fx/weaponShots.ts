import { sceneQuality } from '../engine/quality'
import { IcosahedronGeometry, AdditiveBlending, Color, DoubleSide, Group, Mesh, MeshBasicMaterial, BufferAttribute, BufferGeometry, Vector3 } from 'three'
import { rcyl, rcone, torus, sph, ell, rbox, lathe, xform, paint, merge } from '../models/kit'
import { buildArcs, buildOrb, type Spark } from './arcs'
import { buildFlameShot, tickFlameShot } from './flameShot'
import { buildWaterShot, type WaterShape } from './waterShot'
import { toonVC, glowVC, outlineMat } from '../models/toon'

/**
 * ─── What a copied weapon's shot IS ──────────────────────────────────────────
 *
 * The Core Masters' shots used to be glowing balls in a weapon's colour, told
 * apart only by a particle trail. Each one now flies as a small themed machine
 * part — a drill bit that screws through the air, a horseshoe magnet with red
 * and blue poles, an ice crystal, a scrap shard, a rotor drone, a spinning
 * blade, a bubble, a pair of crossed leaves — the same part for the player's
 * copy and for the Master's own attack.
 *
 * `sim/combat.ts` hangs one prop on a pooled shot (`CombatSystem.setShotStyle`)
 * and poses it every frame (`poseShotProp`); the flame wave and the lightning
 * arc are not here: fire is a wall of real flames, lightning is an instant bolt.
 *
 * Every prop is built once per style (geometry and materials shared) and
 * cloned per pooled shot as a few meshes: a toon body with its ink outline, a
 * glowing part, and for a bubble a see-through shell.
 */

export const SHOT_STYLES = ['scrapBurst', 'iceLance', 'magnetPull', 'drillBomb', 'bubbleLance', 'neonBlade', 'droneSwarm', 'galeGuard'] as const
/** What only a Master throws: the Frost Master's icicles (his mortar and his
 *  homing salvo), the Blaze Master's balls of fire, the Volt Master's orbs of
 *  lightning, the Gale Master's razor feathers and blades of wind, the Magnet
 *  Master's two magnets (his red hand's and his blue one's) and lumps of scrap,
 *  the Tide Master's bubbles and driven drops of water, the Scrapyard Master's
 *  broken crates and junk, the Neon Master's blades of light,
 *  the Rotor Master's little drones and finned bombs, the Drill Master's
 *  boring bombs and the rock his quake brings down, the Burrow Wyrm's molten
 *  rocks, Dr. Vex's skull shells and rockets, the Sentinel Prototype's seekers and shells,
 *  the Warden's slugs.
 *  No copied weapon's. */
export const BOSS_SHOT_STYLES = ['icicle', 'flame', 'voltOrb', 'feather', 'windBlade', 'magnetRed', 'magnetBlue', 'scrapLump', 'waterBall', 'waterDart', 'brokenCrate', 'junk', 'lightCross', 'lightPink', 'lightViolet', 'swarmDrone', 'finBomb', 'boreBomb', 'mineRock', 'moltenRock', 'vexShell', 'vexRocket', 'seeker', 'podShell', 'coreSlug'] as const
export type ShotStyle = (typeof SHOT_STYLES)[number] | (typeof BOSS_SHOT_STYLES)[number]

export const isShotStyle = (id: string): id is ShotStyle => ([...SHOT_STYLES, ...BOSS_SHOT_STYLES] as readonly string[]).includes(id)

interface Spec {
  toon: BufferGeometry[]
  glow: BufferGeometry[]
  /** A see-through shell (additive), in this colour. */
  ghost?: { geo: BufferGeometry[]; color: string; opacity: number }
  /** Drawn as a flame instead of parts. */
  fire?: boolean
  /** Drawn as water: a bubble or a driven drop. */
  water?: WaterShape
  /** Drawn as an orb of lightning: its radius, how far its arcs leap, how many. */
  orb?: [r: number, len: number, n: number]
  /** Arcs crackling off it (in the parts' own frame). */
  sparks?: Spark[]
  /** The geometry's long axis: 'y' is turned onto the flight (+Z), 'z' already is. */
  along: 'y' | 'z'
  /** Tipped off its flight by this much (rad): rolling, it shows its side. */
  tilt?: number
  /** Faces its flight; false: it tumbles where it is. */
  oriented: boolean
  /** Turn rates (rad/s) about the flight axis (or the world's, if not oriented). */
  spin: { x?: number; y?: number; z?: number }
  /** Several fly at once: each turned its own way. */
  any?: boolean
  /** A drone's rotor: its own fast turn about its own up. */
  rotor?: { geo: BufferGeometry; at: [number, number, number]; rate: number }
  /** A bubble's wobble (0: none). */
  pulse?: number
  /** Metres long at size 1 (the player's shot; a Master's is larger). */
  size: number
}

const STEEL = '#c9d3e6'
const WHITE = '#ffffff'

/** Parts of the screw-tipped drill bomb: a banded bore head with a helical
 *  ridge, a dark body with a glowing ring and four fins, a hot exhaust. */
const drillParts = (): Spec => {
  const toon: BufferGeometry[] = []
  const glow: BufferGeometry[] = []
  // Bore head (the cone, tip +Y, base at y 0.06 radius 0.17).
  toon.push(xform(paint(rcone(0.17, 0.02, 0.5, 0.01, 12), '#d7dce8'), [0, 0.31, 0]))
  // The helical ridge: beads climbing the cone, two full turns.
  const beads = 16
  for (let k = 0; k < beads; k++) {
    const t = k / (beads - 1)
    const y = 0.1 + t * 0.4
    const r = 0.17 - (y - 0.06) * 0.3 + 0.014
    const a = t * Math.PI * 4
    glow.push(xform(paint(sph(0.03, 6, 4), '#ffb12a'), [Math.cos(a) * r, y, Math.sin(a) * r]))
  }
  // Body: dark casing, a hot band round it.
  toon.push(xform(paint(rcyl(0.19, 0.3, 0.04, 12), '#6b5a4a'), [0, -0.1, 0]))
  glow.push(xform(paint(torus(0.195, 0.022, 5, 14), '#ffb12a'), [0, -0.1, 0], [Math.PI / 2, 0, 0]))
  // Four tail fins.
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4
    toon.push(xform(paint(rbox(0.14, 0.2, 0.025, 0.3, 6, 4), '#ff7a2a'), [Math.cos(a) * 0.22, -0.26, Math.sin(a) * 0.22], [0, -a, 0]))
  }
  // Exhaust glow.
  glow.push(xform(paint(sph(0.1, 8, 6), '#ffe08a'), [0, -0.32, 0]))
  return { toon, glow, along: 'y', oriented: true, spin: { z: 22 }, size: 0.8 }
}

/** The horseshoe magnet: a steel arch, red and blue poles tipped white,
 *  opening onto its flight so it reaches for its mark. */
const magnetParts = (): Spec => {
  const R = 0.22
  const toon: BufferGeometry[] = [
    // The arch (an upper half ring turned to open towards +Y).
    xform(paint(torus(R, 0.07, 8, 16, Math.PI), STEEL), [0, 0, 0], [0, 0, Math.PI])
  ]
  const glow: BufferGeometry[] = []
  for (const [s, c] of [[-1, '#ff4a5e'], [1, '#5a8cff']] as const) {
    toon.push(xform(paint(rcyl(0.085, 0.16, 0.01, 10), c), [s * R, 0.08, 0]))
    toon.push(xform(paint(rcyl(0.09, 0.05, 0.01, 10), '#f4f7ff'), [s * R, 0.185, 0]))
  }
  // The field between the poles.
  glow.push(xform(paint(sph(0.04, 8, 6), WHITE), [0, 0.14, 0]))
  return { toon, glow, along: 'y', oriented: true, spin: { z: 5 }, size: 0.75 }
}

/** The ice lance: a faceted crystal with a bright core and three shards at its tail. */
const iceParts = (): Spec => {
  const toon: BufferGeometry[] = [
    xform(paint(lathe([[0, -0.45], [0.09, -0.3], [0.11, -0.05], [0.07, 0.3], [0, 0.55]], 6), '#bff6ff'))
  ]
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2
    toon.push(xform(paint(rcone(0.045, 0.002, 0.24, 0.01, 5), '#8ff2ff'), [Math.cos(a) * 0.13, -0.42, Math.sin(a) * 0.13], [Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5]))
  }
  const glow: BufferGeometry[] = [
    xform(paint(lathe([[0, -0.3], [0.04, -0.05], [0.03, 0.3], [0, 0.45]], 6), WHITE))
  ]
  return { toon, glow, along: 'y', oriented: true, spin: { z: 7 }, size: 0.85 }
}

/** The scrap shard: a bent steel plate with a rivet and a hot edge. It tumbles. */
const scrapParts = (): Spec => {
  const toon: BufferGeometry[] = [
    xform(paint(rbox(0.2, 0.34, 0.07, 0.15, 6, 4), STEEL), [0, 0, 0], [0.2, 0, 0.35]),
    xform(paint(rbox(0.12, 0.14, 0.05, 0.15, 6, 4), '#6f7a90'), [0.1, 0.17, 0.02], [0, 0.3, -0.4]),
    xform(paint(rcyl(0.04, 0.09, 0.01, 8), '#ffb04a'), [0.02, -0.04, 0.05], [0.2, 0, 0.35 + Math.PI / 2])
  ]
  const glow: BufferGeometry[] = [xform(paint(sph(0.035, 6, 4), '#ffb04a'), [-0.09, -0.15, 0])]
  return { toon, glow, along: 'z', oriented: false, spin: { x: 11, z: 7 }, size: 0.7 }
}

/** The rotor drone: a dark pod with a lime eye, a tail fin, a whirling rotor. */
const droneParts = (): Spec => {
  const toon: BufferGeometry[] = [
    xform(paint(ell(0.11, 0.08, 0.17, 10, 8), '#3a3f4f')),
    xform(paint(rcyl(0.02, 0.06, 0.005, 6), STEEL), [0, 0.1, 0]),
    xform(paint(rbox(0.025, 0.11, 0.11, 0.3, 4, 4), '#b8ff5a'), [0, 0.04, -0.2], [0.35, 0, 0])
  ]
  const glow: BufferGeometry[] = [xform(paint(sph(0.045, 8, 6), '#b8ff5a'), [0, 0, 0.15])]
  const rotor = merge([
    paint(rbox(0.46, 0.012, 0.05, 0.4, 8, 3), '#e6ffb0'),
    xform(paint(rbox(0.46, 0.012, 0.05, 0.4, 8, 3), '#e6ffb0'), [0, 0.003, 0], [0, Math.PI / 2, 0])
  ])
  return { toon, glow, rotor: { geo: rotor, at: [0, 0.14, 0], rate: 40 }, along: 'z', oriented: true, spin: {}, size: 0.7 }
}

/** The neon blade: a crescent of light, a cyan edge inside a magenta one, a
 *  white heart. It spins flat, like the boomerang it is. */
const bladeParts = (): Spec => {
  const arc = Math.PI * 1.25
  const glow: BufferGeometry[] = [
    xform(paint(torus(0.32, 0.05, 6, 18, arc), '#ff3fd2'), [0, 0, 0], [Math.PI / 2, 0, 0], [1, 1, 0.5]),
    xform(paint(torus(0.25, 0.026, 6, 18, arc), '#3ff4ff'), [0, 0, 0], [Math.PI / 2, 0, 0], [1, 1, 0.5]),
    xform(paint(sph(0.055, 8, 6), WHITE))
  ]
  const toon: BufferGeometry[] = [xform(paint(rcyl(0.08, 0.05, 0.01, 8), '#2a1840'), [0, -0.05, 0])]
  return { toon, glow, along: 'z', oriented: false, spin: { y: 26 }, size: 0.8 }
}

/** The bubble: a see-through sphere, a small one riding it, a bright glint. */
const bubbleParts = (): Spec => {
  const geo = [
    paint(sph(0.3, 16, 12), WHITE),
    xform(paint(sph(0.11, 10, 8), WHITE), [0.27, 0.2, 0.05])
  ]
  const glow: BufferGeometry[] = [
    xform(paint(sph(0.055, 8, 6), WHITE), [-0.11, 0.13, 0.15]),
    xform(paint(sph(0.025, 6, 4), WHITE), [0.25, 0.22, 0.1])
  ]
  return { toon: [], glow, ghost: { geo, color: '#5fd2ff', opacity: 0.42 }, along: 'z', oriented: false, spin: { y: 2.5 }, pulse: 14, size: 0.9 }
}

/** The gale leaf: two crossed leaves that roll along their flight. */
const leafParts = (): Spec => {
  const toon: BufferGeometry[] = [
    xform(paint(ell(0.1, 0.022, 0.3, 10, 6), '#7fffc8')),
    xform(paint(ell(0.022, 0.1, 0.3, 10, 6), '#bffff2'))
  ]
  const glow: BufferGeometry[] = [xform(paint(sph(0.045, 8, 6), '#e8fff6'))]
  return { toon, glow, along: 'z', oriented: true, spin: { z: 18 }, size: 0.7 }
}

/** An icicle, tip first: a long tapering spike with ice-white ridges, smaller
 *  ones grown round its root, frost where it broke off. */
const icicleParts = (): Spec => {
  const toon: BufferGeometry[] = [
    xform(paint(lathe([[0, -0.44], [0.1, -0.41], [0.15, -0.3], [0.125, -0.08], [0.08, 0.2], [0.04, 0.48], [0, 0.74]], 7), '#8fdcff'))
  ]
  // The ones beside it: each its own length, leaning in towards the tip.
  const side = [[0.34, 0.075, 0.1], [0.5, 0.085, 1.6], [0.28, 0.065, 2.7], [0.42, 0.075, 3.9], [0.3, 0.07, 5.1]] as const
  for (const [len, r, a] of side) {
    toon.push(xform(paint(rcone(r, 0.004, len, 0.012, 5), len > 0.4 ? '#c8f3ff' : '#6fc4f4'),
      [Math.cos(a) * 0.135, -0.36 + len * 0.42, Math.sin(a) * 0.135], [Math.sin(a) * 0.12, 0, -Math.cos(a) * 0.12]))
  }
  // Frost on the broken end.
  for (let k = 0; k < 4; k++) {
    const a = k * 1.57 + 0.4
    toon.push(xform(paint(sph(0.085 - k * 0.008, 7, 5), '#f2fcff'), [Math.cos(a) * 0.075, -0.43 - k * 0.006, Math.sin(a) * 0.075]))
  }
  const glow: BufferGeometry[] = []
  // The light caught along three ridges.
  for (let k = 0; k < 3; k++) {
    const a = k * 2.09 + 0.75
    glow.push(xform(paint(ell(0.013, 0.3, 0.013, 6, 6), '#f4feff'), [Math.cos(a) * 0.098, 0.12, Math.sin(a) * 0.098], [-Math.sin(a) * 0.17, 0, Math.cos(a) * 0.17]))
  }
  return { toon, glow, along: 'y', oriented: true, spin: { z: 3 }, size: 0.95 }
}

/** A ball of fire is no machine part: a living flame (`fx/flameShot.ts`). */
const flameParts = (): Spec => ({ toon: [], glow: [], fire: true, along: 'z', oriented: true, spin: {}, size: 0.7 })

/** An orb of lightning (`fx/arcs.ts`). */
const voltParts = (): Spec => ({
  toon: [], glow: [], orb: [0.29, 0.5, 11],
  along: 'z', oriented: false, spin: {}, pulse: 23, size: 0.9
})

/** The razor feather: a broad white vane in overlapping barbs that lie back
 *  from a green quill, darker towards it, the quill bare behind. A second,
 *  narrower one stands across it, so it shows from any side. It drills through
 *  the air tip first. */
const featherParts = (): Spec => {
  // (Fifteen fly at once in his storm: few triangles each, fewer on a weak device)
  const N = sceneQuality() === 'low' ? 5 : 8
  // (Brighter than white paint: it flies past white walls)
  const white = new Color('#ffffff').multiplyScalar(1.4)
  const mint = new Color('#b5efdc').multiplyScalar(1.25)
  const toon: BufferGeometry[] = []
  for (let k = 0; k < N; k++) {
    const t = k / (N - 1)
    // Long in the middle, short at both ends, two of them broken off shorter
    const len = (0.17 + 0.15 * Math.sin(Math.PI * (0.18 + 0.72 * t))) * (N === 8 && (k === 2 || k === 5) ? 0.78 : 1)
    const y = -0.3 + 0.68 * t
    const lean = 0.62 - 0.36 * t
    for (const s of [-1, 1]) {
      toon.push(xform(paint(ell(0.046 * 8 / N, len, 0.014 + 0.016 * t, 5, 4), k % 2 ? white : mint),
        [s * Math.sin(lean) * len * 0.72, y - Math.cos(lean) * len * 0.35, 0], [0, 0, s * lean]))
    }
  }
  // The one across, and the tip
  toon.push(xform(paint(ell(0.016, 0.46, 0.11, 6, 6), mint), [0, -0.06, 0]))
  toon.push(xform(paint(ell(0.055, 0.2, 0.03, 6, 6), white), [0, 0.5, 0]))
  return {
    toon,
    glow: [xform(paint(lathe([[0, -0.72], [0.02, -0.68], [0.034, -0.35], [0.03, 0.25], [0, 0.6]], 6), '#2fe0b0'))],
    along: 'y', oriented: true, spin: { z: 7 }, size: 0.95
  }
}

/** A blade of wind: two crescents about one middle, white at the cutting
 *  edge, deep green inside, spinning flat. */
const windBladeParts = (): Spec => {
  const R = 0.3
  const ARC = Math.PI * 0.86
  const crescent = (turn: number): BufferGeometry => {
    const g = torus(R, 0.13, 6, 20, ARC)
    const p = g.attributes.position!
    const col = new Float32Array(p.count * 3)
    const inner = new Color('#1aa286')
    const outer = new Color('#ffffff')
    const c = new Color()
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getY(i), p.getX(i))
      const k = Math.max(0.02, Math.sin(Math.PI * Math.min(1, Math.max(0, a / ARC)))) ** 0.8
      const o = Math.hypot(p.getX(i), p.getY(i)) - R
      const r = R + o * k
      p.setXYZ(i, Math.cos(a) * r, Math.sin(a) * r, p.getZ(i) * 0.28 * k)
      c.copy(inner).lerp(outer, Math.min(1, Math.max(0, 0.45 + o / 0.2)))
      col.set([c.r, c.g, c.b], i * 3)
    }
    g.setAttribute('color', new BufferAttribute(col, 3))
    // (Off the middle: together they are the two arms of one blade.)
    return xform(g, [0, 0, 0], [Math.PI / 2, 0, turn])
  }
  return {
    toon: [], glow: [crescent(0), crescent(Math.PI), xform(paint(sph(0.07, 8, 6), '#c9fff0'), [0, 0, 0], [0, 0, 0], [1, 0.6, 1])],
    along: 'z', oriented: false, spin: { y: 21 }, size: 1
  }
}

/** The Magnet Master's own horseshoe, square in section like his hands: one
 *  pole's colour, steel ends, an arc alive between them. It rolls as it
 *  flies, its open end leading but tipped aside. */
const squareMagnet = (paintIt: string, deep: string) => (): Spec => {
  const low = sceneQuality() === 'low'
  const R = 0.23
  const T = 0.085
  const bend = torus(R, T, 8, low ? 10 : 16, Math.PI)
  const p = bend.attributes.position!
  for (let i = 0; i < p.count; i++) {
    // The round tube squared off, its corners left a little soft
    const a = Math.atan2(p.getY(i), p.getX(i))
    const o = (Math.hypot(p.getX(i), p.getY(i)) - R) / T
    const z = p.getZ(i) / T
    const k = T * 0.96 / Math.max(Math.abs(o), Math.abs(z)) ** 0.75
    p.setXYZ(i, Math.cos(a) * (R + o * k), Math.sin(a) * (R + o * k), z * k)
  }
  bend.computeVertexNormals()
  const toon: BufferGeometry[] = [xform(paint(bend, paintIt), [0, -0.1, 0], [0, 0, Math.PI])]
  for (const s of [-1, 1]) {
    toon.push(xform(paint(rbox(T * 1.92, 0.24, T * 1.98, 0.18, 8, 6), paintIt), [s * R, -0.01, 0]))
    toon.push(xform(paint(rbox(T * 2.12, 0.15, T * 2.16, 0.18, 8, 6), '#e4e9f4'), [s * R, 0.16, 0]))
  }
  // The clamp it was held by
  toon.push(xform(paint(rbox(0.16, 0.12, T * 2.4, 0.2, 8, 6), '#4a5163'), [0, -0.33, 0]))
  toon.push(xform(paint(rbox(0.09, 0.05, T * 2.62, 0.2, 8, 6), deep), [0, -0.33, 0]))
  const n = low ? 2 : 3
  return {
    toon, glow: [],
    sparks: [-1, 1].map(s => ({ x: s * (R - 0.08), y: 0.2, z: 0, r: 0.03, dx: -s * 3, dy: 0.7, dz: 0, len: 0.42, n })),
    // (Straight on, Flux would see two grey ends and no colour.)
    along: 'y', tilt: 0.95, oriented: true, spin: { z: 6 }, size: 0.95
  }
}

/** A lump of scrap torn off the floor: plates, a cog, a pipe and a nut
 *  pressed into one; `field`: sparks of the one that holds it. It tumbles. */
const lumpParts = (field: boolean) => (): Spec => {
  const RUST = '#a5603a'
  const DARK = '#4d5468'
  const toon: BufferGeometry[] = [
    xform(paint(rbox(0.36, 0.3, 0.32, 0.2, 8, 6), DARK), [0, 0, 0], [0.3, 0.4, 0.1]),
    xform(paint(rbox(0.44, 0.34, 0.05, 0.15, 8, 6), STEEL), [0.05, 0.08, 0.19], [0.25, -0.35, 0.5]),
    xform(paint(rbox(0.36, 0.4, 0.05, 0.15, 8, 6), RUST), [-0.15, -0.05, -0.17], [-0.3, 0.5, -0.35]),
    xform(paint(rbox(0.3, 0.05, 0.34, 0.15, 8, 6), '#d9a53a'), [0.02, -0.2, 0.05], [0.2, 0.7, -0.2]),
    xform(paint(rcyl(0.055, 0.62, 0.01, 8), '#8791a8'), [0.1, 0.06, -0.06], [0.7, 0.2, 0.95]),
    xform(paint(torus(0.13, 0.05, 6, 12), '#8791a8'), [-0.2, 0.17, 0.1], [0.5, 0.9, 0])
  ]
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2
    toon.push(xform(xform(paint(rbox(0.06, 0.07, 0.06, 0.2, 4, 4), '#8791a8'), [Math.cos(a) * 0.19, Math.sin(a) * 0.19, 0], [0, 0, a]), [-0.2, 0.17, 0.1], [0.5, 0.9, 0]))
  }
  return {
    toon, glow: [],
    ...(field && { sparks: [{ x: 0, y: 0, z: 0, r: 0.26, dx: 0, dy: 0, dz: 0, len: 0.26, n: sceneQuality() === 'low' ? 3 : 6 }] }),
    along: 'z', oriented: false, spin: { x: 6, z: 4.3 }, size: 1
  }
}

/** A small crate, stove in: its lid gone, boards snapped or hanging, a cog
 *  and a pipe sticking out of it. */
const crateParts = (): Spec => {
  const WOOD = ['#c68a3e', '#b37a33', '#d29a50'] as const
  const TRIM = '#5f4630'
  const board = (w: number, h: number, d: number, c: string): BufferGeometry => paint(rbox(w, h, d, 0.12, 4, 4), c)
  const toon: BufferGeometry[] = [
    // The dark inside of it, and its floor
    xform(board(0.31, 0.27, 0.31, '#3b2a1c'), [0, -0.055, 0]),
    xform(board(0.37, 0.05, 0.37, WOOD[1]), [0, -0.205, 0])
  ]
  // Four posts, two of them snapped
  for (const [x, z, h] of [[-1, -1, 0.44], [1, -1, 0.3], [1, 1, 0.44], [-1, 1, 0.37]] as const) toon.push(xform(board(0.062, h, 0.062, TRIM), [x * 0.185, -0.22 + h / 2, z * 0.185]))
  // Three boards a side: [which row, its length, off the middle, its slant]
  const SIDES = [
    [[0, 0.33, 0, 0], [1, 0.33, 0, 0.03], [2, 0.2, -0.07, 0.22]],
    [[0, 0.33, 0, 0], [1, 0.19, 0.08, -0.25]],
    [[0, 0.33, 0, 0.02], [1, 0.33, 0, -0.04], [2, 0.33, 0.01, 0.1]],
    [[0, 0.24, 0.05, -0.12], [1, 0.33, 0, 0], [2, 0.16, 0.09, -0.4]]
  ] as const
  SIDES.forEach((rows, k) => rows.forEach(([row, l, off, slant], j) => {
    toon.push(xform(xform(board(l, 0.105, 0.04, WOOD[(k + j) % 3]!), [off, -0.13 + row * 0.128, 0.188 + j * 0.004], [0, 0, slant]), [0, 0, 0], [0, (k * Math.PI) / 2, 0]))
  }))
  // What was in it
  toon.push(xform(paint(rcyl(0.035, 0.42, 0.01, 8), '#8791a8'), [0.05, 0.16, -0.04], [0.35, 0, -0.5]))
  toon.push(xform(paint(torus(0.1, 0.04, 6, 12), '#d9a53a'), [-0.05, 0.14, 0.06], [0.3, 0.5, 0]))
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2
    toon.push(xform(xform(paint(rbox(0.05, 0.055, 0.05, 0.2, 4, 4), '#d9a53a'), [Math.cos(a) * 0.148, Math.sin(a) * 0.148, 0], [0, 0, a]), [-0.05, 0.14, 0.06], [0.3, 0.5, 0]))
  }
  return { toon, glow: [], along: 'z', oriented: false, spin: { x: 5, z: 3.4 }, size: 1 }
}

/** A blade of light as the Neon Master wears them, its root at y 0: a flat
 *  edge in its colour, a white heart standing out of both its sides. */
const lightBlade = (long: number, color: string): BufferGeometry[] => [
  xform(paint(rcone(0.075, 0.012, long, 0.01, 8), color), [0, long / 2, 0], [0, 0, 0], [1, 1, 0.3]),
  xform(paint(rcone(0.034, 0.006, long * 0.86, 0.004, 8), WHITE), [0, long * 0.46, 0])
]
/** Two of them crossed, whirling flat: out past Flux and back. */
const lightCrossParts = (): Spec => {
  const glow = ['#ff3fd2', '#8a4cff', '#ff3fd2', '#8a4cff'].flatMap((c, k) => lightBlade(0.5, c).map(g => xform(xform(g, [0, 0.05, 0]), [0, 0, 0], [Math.PI / 2, 0, 0])).map(g => xform(g, [0, 0, 0], [0, (k * Math.PI) / 2, 0])))
  return { toon: [paint(rcyl(0.095, 0.1, 0.02, 12), '#171226')], glow, along: 'z', oriented: false, spin: { y: 26 }, size: 0.85 }
}
/** One, thrown point first out of a black grip. */
const lightParts = (color: string) => (): Spec => ({
  toon: [xform(paint(rcyl(0.05, 0.16, 0.015, 8), '#171226'), [0, -0.3, 0]), xform(paint(rcyl(0.095, 0.045, 0.012, 10), '#2a2140'), [0, -0.2, 0])],
  glow: lightBlade(0.72, color).map(g => xform(g, [0, -0.18, 0])), along: 'y', oriented: true, spin: { z: 12 }, size: 0.8
})

/** One of the Rotor Master's own: a small helicopter in his colours. A round
 *  lime cowl over a dark belly, one glowing eye, his rotor on top in its
 *  guard ring, a boom with a tail fin, two skids. It flies nose down. */
const swarmDroneParts = (): Spec => {
  const low = sceneQuality() === 'low'
  const LIME = '#8fd61e'
  const DARK = '#2b303c'
  const nose = (g: BufferGeometry): BufferGeometry => xform(g, [0, 0, 0], [0.16, 0, 0])
  const r = low ? 10 : 14
  const toon: BufferGeometry[] = [
    xform(paint(ell(0.17, 0.125, 0.21, r, 8), DARK), [0, -0.015, 0]),
    // (Tipped a little with few segments: two of its flat sides lay in the body's own)
    xform(paint(ell(0.178, 0.115, 0.2, r, 8), LIME), [0, 0.04, -0.045], [low ? 0.1 : 0, 0, 0]),
    // The rim round the eye, the mast, the boom and its fin
    xform(paint(torus(0.078, 0.022, 6, r), STEEL), [0, -0.005, 0.185]),
    xform(paint(rcyl(0.028, 0.12, 0.006, 8), STEEL), [0, 0.19, 0]),
    xform(paint(rcone(0.045, 0.02, 0.26, 0.01, 7), DARK), [0, 0.03, -0.31], [-Math.PI / 2, 0, 0]),
    xform(paint(rbox(0.022, 0.17, 0.09, 0.3, 6, 4), LIME), [0, 0.1, -0.42], [-0.4, 0, 0]),
    xform(paint(rbox(0.18, 0.02, 0.06, 0.3, 6, 4), LIME), [0, 0.035, -0.4]),
    // The guard ring and the two struts that carry it
    xform(paint(torus(0.33, 0.021, 6, low ? 18 : 28), LIME), [0, 0.2, 0], [Math.PI / 2, 0, 0])
  ]
  for (const s of [-1, 1]) {
    toon.push(xform(paint(rcyl(0.016, 0.27, 0.004, 6), STEEL), [s * 0.235, 0.125, 0], [0, 0, -s * 0.97]))
    // The skids
    toon.push(xform(paint(rcyl(0.017, 0.34, 0.012, 6), STEEL), [s * 0.12, -0.19, 0.01], [Math.PI / 2, 0, 0]))
    toon.push(xform(paint(rcyl(0.012, 0.1, 0.003, 5), STEEL), [s * 0.11, -0.145, 0.05], [0, 0, s * 0.3]))
  }
  const blade = (turn: number, y: number): BufferGeometry => xform(paint(rbox(0.29, 0.014, 0.055, 0.4, 6, 3), '#f2ffd0'), [0.155 * Math.cos(turn), y, -0.155 * Math.sin(turn)], [0.12, turn, 0])
  return {
    toon: toon.map(nose),
    glow: [xform(paint(sph(0.062, 10, 8), '#ff9a2a'), [0, -0.005, 0.185]), xform(paint(sph(0.022, 6, 4), '#d4ff7a'), [0, 0.16, -0.47])].map(nose),
    rotor: { geo: merge([0, 1, 2].map(k => blade((k * Math.PI * 2) / 3, 0))), at: [0, 0.235, 0.036], rate: 37 },
    // (Small: five of them come straight at Flux's eyes, his Master behind them)
    along: 'z', oriented: true, spin: {}, size: 0.6
  }
}

/** A bomb as he drops them: fat, blunt, a lime band and a yellow nose, four
 *  fins in a ring at its tail. Two dozen fall at once: few triangles. */
const finBombParts = (): Spec => {
  const n = sceneQuality() === 'low' ? 8 : 11
  const toon: BufferGeometry[] = [
    xform(paint(lathe([[0, -0.3], [0.06, -0.29], [0.135, -0.12], [0.175, 0.08], [0.165, 0.2], [0.13, 0.29]], n), '#3d4636')),
    xform(paint(lathe([[0.134, 0.28], [0.118, 0.325], [0.07, 0.375], [0, 0.395]], n), '#ffc62a')),
    xform(paint(torus(0.168, 0.02, 4, n), '#a6ea2c'), [0, 0.02, 0], [Math.PI / 2, 0, 0]),
    xform(paint(torus(0.165, 0.016, 4, n), '#a6ea2c'), [0, -0.35, 0], [Math.PI / 2, 0, 0])
  ]
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2
    toon.push(xform(paint(rbox(0.13, 0.2, 0.02, 0.2, 4, 3), '#c9d3e6'), [Math.cos(a) * 0.1, -0.31, Math.sin(a) * 0.1], [0, -a, 0]))
  }
  return { toon, glow: [], along: 'y', oriented: true, spin: { z: 3 }, size: 0.95 }
}

/** The Drill Master's bomb, in his own brass and steel: a fat riveted body with
 *  a lit band, four fins, and in front the drill off his arm, which turns as
 *  the rest flies steady. His salvo's are the same, small. */
const boreBombParts = (): Spec => {
  const low = sceneQuality() === 'low'
  const n = low ? 9 : 13
  const BRASS = '#d08a2c'
  const DARK = '#4a3a2e'
  const toon: BufferGeometry[] = [
    xform(paint(lathe([[0, -0.31], [0.1, -0.3], [0.155, -0.2], [0.17, 0.02], [0.15, 0.08], [0, 0.08]], n), BRASS)),
    // The steel collar the drill turns in, a dark ring at the tail
    xform(paint(rcyl(0.175, 0.07, 0.015, n), STEEL), [0, 0.09, 0]),
    xform(paint(torus(0.13, 0.026, 5, n), DARK), [0, -0.28, 0], [Math.PI / 2, 0, 0])
  ]
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4
    toon.push(xform(paint(rbox(0.13, 0.19, 0.026, 0.25, 4, 3), DARK), [Math.cos(a) * 0.2, -0.24, Math.sin(a) * 0.2], [0, -a, 0]))
  }
  // The drill: a cone, its one thread wound up it in steps, bright at the edge
  // and dark in the groove (that is what shows it turning)
  const rows = low ? 13 : 24
  const bit = lathe(Array.from({ length: rows + 1 }, (_, k) => [0.158 * (1 - k / rows) + 0.004, 0.12 + (0.44 * k) / rows] as [number, number]), low ? 9 : 14)
  const p = bit.attributes.position!
  const winding = (i: number): number => {
    const v = ((p.getY(i) - 0.12) / 0.44) * 4.5 + Math.atan2(p.getZ(i), p.getX(i)) / (Math.PI * 2)
    return v - Math.floor(v)
  }
  const wind = Array.from({ length: p.count }, (_, i) => winding(i))
  wind.forEach((v, i) => {
    const edge = 1.14 - 0.3 * v
    p.setX(i, p.getX(i) * edge)
    p.setZ(i, p.getZ(i) * edge)
  })
  bit.computeVertexNormals()
  const steel = paint(bit, '#cfd6e4')
  const c = steel.attributes.color!
  wind.forEach((v, i) => {
    const k = v > 0.7 ? 0.25 : 1 - 0.35 * v
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k)
  })
  return {
    toon,
    glow: [xform(paint(torus(0.17, 0.02, 5, n), '#ffb12a'), [0, -0.07, 0], [Math.PI / 2, 0, 0]), xform(paint(sph(0.085, 8, 6), '#ffd27a'), [0, -0.32, 0])],
    rotor: { geo: steel, at: [0, 0, 0], rate: -24 },
    along: 'y', oriented: true, spin: {}, size: 0.95
  }
}

/** Rock out of the mine's roof: brown, cornered, ore glinting in it. */
const mineRockParts = (): Spec => {
  const low = sceneQuality() === 'low'
  // (Its corners pushed about, every side flat)
  const lump = (r: number, c: string, seed: number): BufferGeometry => {
    const g = new IcosahedronGeometry(r, low ? 0 : 1)
    const p = g.attributes.position!
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)]
      const k = 0.86 + 0.3 * Math.abs(Math.sin(x * 23 + seed) * Math.cos(y * 19 - seed) + 0.4 * Math.sin(z * 31 + seed * 2))
      p.setXYZ(i, x * k, y * k * 0.86, z * k)
    }
    g.computeVertexNormals()
    g.setIndex(Array.from({ length: p.count }, (_, i) => i))
    return paint(g, c)
  }
  const toon = [lump(0.29, '#8a6242', 0.3), xform(lump(0.13, '#6d4a30', 1.9), [0.2, 0.14, 0.08]), xform(lump(0.11, '#a67c52', 4.2), [-0.17, -0.16, 0.12])]
  const glow = ([[0.03, 0.22, 0.12], [-0.21, 0.08, 0.14], [0.13, -0.13, 0.2]] as const).map(([x, y, z], k) => xform(paint(ell(0.055, 0.055, 0.055, 5, 3), '#ffb02e'), [x, y, z], [k, k * 2, 0]))
  return { toon, glow, along: 'z', oriented: false, spin: { x: 3.4, z: 2.2 }, size: 1 }
}

/** What the Burrow Wyrm spits: a white-hot stone in a crust that has burst into
 *  plates, light between them; two plates have come off. */
const moltenRockParts = (): Spec => {
  const low = sceneQuality() === 'low'
  const core = new IcosahedronGeometry(0.215, low ? 0 : 1)
  const crust: BufferGeometry[] = []
  const ico = new IcosahedronGeometry(1, 0).attributes.position!
  const [a, b, c, mid] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()]
  // (Its corners pushed about, each the same way on every plate it belongs to)
  const push = (v: Vector3): Vector3 => {
    const q = (k: number): number => Math.abs(Math.sin(v.x * 37.1 + v.y * 71.7 + v.z * 113.5 + k * 9.7) * 4375.85) % 1 - 0.5
    return v.set(v.x + q(1) * 0.55, v.y + q(2) * 0.55, v.z + q(3) * 0.55).setLength(1.04 + q(4) * 0.16)
  }
  for (let f = 0; f < 20; f++) {
    if (f === 4 || f === 13) continue
    a.fromBufferAttribute(ico, f * 3)
    b.fromBufferAttribute(ico, f * 3 + 1)
    c.fromBufferAttribute(ico, f * 3 + 2)
    push(a)
    push(b)
    push(c)
    mid.copy(a).add(b).add(c).divideScalar(3)
    // (Each its own size and thickness)
    const odd = Math.abs(Math.sin(f * 12.9898) * 43758.5) % 1
    const at = (v: Vector3, r: number, k: number): number[] => v.clone().lerp(mid, k).multiplyScalar(r).toArray()
    const r = 0.285 + 0.055 * odd
    const top = [a, b, c].map(v => at(v, r, 0.17 + 0.13 * odd))
    const foot = [a, b, c].map(v => at(v, 0.19 + 0.02 * odd, 0.1 + 0.07 * odd))
    const tri: number[] = [...top[0]!, ...top[1]!, ...top[2]!]
    for (let k = 0; k < 3; k++) {
      const n = (k + 1) % 3
      tri.push(...foot[k]!, ...foot[n]!, ...top[n]!, ...foot[k]!, ...top[n]!, ...top[k]!)
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(tri), 3))
    g.computeVertexNormals()
    g.setAttribute('uv', new BufferAttribute(new Float32Array(tri.length / 3 * 2), 2))
    g.setIndex(Array.from({ length: tri.length / 3 }, (_, i) => i))
    crust.push(paint(g, ['#4b3a36', '#362b2c', '#5f4840'][f % 3]!))
  }
  core.setIndex(Array.from({ length: core.attributes.position!.count }, (_, i) => i))
  const heart = paint(core, '#ff9a24')
  // (Hotter here, cooler there)
  const [hot, cool] = [new Color('#ffd24a'), new Color('#ff6a12')]
  const tint = heart.attributes.color!
  for (let i = 0; i < tint.count; i++) {
    const q = hot.clone().lerp(cool, 0.5 + 0.5 * Math.sin(core.attributes.position!.getX(i) * 31 + core.attributes.position!.getY(i) * 23 + 1))
    tint.setXYZ(i, q.r, q.g, q.b)
  }
  return { toon: crust, glow: [heart], along: 'z', oriented: false, spin: { x: 5.2, y: 1.7, z: 3.1 }, any: true, size: 1 }
}

/** Dr. Vex's mortar shell: an iron ball with his own skull for a nose, a crimson
 *  band, four fins. (Nose up +Y; its brow towards -Z: that is up in flight.) */
const vexShellParts = (): Spec => {
  const low = sceneQuality() === 'low'
  const n = low ? 9 : 13
  const [IRON, RED, BONE] = ['#3a3f4c', '#c81e30', '#e6dccb']
  const toon: BufferGeometry[] = [
    xform(paint(sph(0.21, n, low ? 7 : 10), IRON)),
    xform(paint(torus(0.208, 0.03, 5, n + 3), RED), [0, -0.05, 0], [Math.PI / 2, 0, 0]),
    xform(paint(ell(0.17, 0.13, 0.175, n, low ? 6 : 9), BONE), [0, 0.13, -0.015]),
    // The jaw, and its teeth in two blocks
    xform(paint(rbox(0.17, 0.1, 0.075, 0.25, 6, 4), BONE), [0, 0.175, 0.125]),
    xform(paint(rbox(0.012, 0.1, 0.05, 0.2, 4, 3), '#2a1c20'), [0, 0.186, 0.125]),
    xform(paint(rcyl(0.075, 0.1, 0.012, n), IRON), [0, -0.23, 0])
  ]
  for (const s of [-1, 1]) {
    toon.push(xform(paint(ell(0.055, 0.03, 0.055, 8, 6), '#1c1216'), [s * 0.068, 0.238, -0.025]))
    toon.push(xform(paint(rbox(0.012, 0.1, 0.05, 0.2, 4, 3), '#2a1c20'), [s * 0.045, 0.184, 0.125]))
  }
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4
    toon.push(xform(paint(rbox(0.13, 0.14, 0.022, 0.2, 4, 3), RED), [Math.cos(a) * 0.13, -0.24, Math.sin(a) * 0.13], [0, -a, 0]))
  }
  const glow = [-1, 1].map(s => xform(paint(ell(0.03, 0.022, 0.03, 7, 5), '#ff3a2a'), [s * 0.066, 0.258, -0.022]))
  glow.push(xform(paint(ell(0.05, 0.05, 0.05, 7, 5), '#ffb060'), [0, -0.29, 0]))
  return { toon, glow, along: 'y', oriented: true, spin: {}, size: 1 }
}

/** Dr. Vex's rocket: slim and crimson, his skull for a nose (what Flux sees of
 *  it), steel collars, three fins and the fire behind it. */
const vexRocketParts = (): Spec => {
  const n = sceneQuality() === 'low' ? 8 : 12
  const [RED, BONE, IRON] = ['#c81e30', '#e6dccb', '#3a3f4c']
  const toon: BufferGeometry[] = [
    xform(paint(lathe([[0, -0.21], [0.07, -0.21], [0.085, -0.15], [0.085, 0.13], [0, 0.13]], n), RED)),
    xform(paint(ell(0.105, 0.13, 0.1, n, 8), BONE), [0, 0.17, -0.02]),
    xform(paint(rbox(0.1, 0.12, 0.06, 0.25, 6, 4), BONE), [0, 0.185, 0.07]),
    xform(paint(rbox(0.075, 0.03, 0.014, 0.2, 4, 3), '#1c1216'), [0, 0.238, 0.078]),
    xform(paint(rcyl(0.096, 0.035, 0.008, n), STEEL), [0, 0.11, 0]),
    xform(paint(rcyl(0.093, 0.045, 0.008, n), IRON), [0, -0.12, 0]),
    xform(paint(rcone(0.085, 0.055, 0.07, 0.008, n), IRON), [0, -0.235, 0], [Math.PI, 0, 0])
  ]
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + Math.PI / 2
    toon.push(xform(paint(rbox(0.12, 0.14, 0.02, 0.2, 4, 3), IRON), [Math.cos(a) * 0.12, -0.17, Math.sin(a) * 0.12], [0, -a, 0]))
  }
  for (const s of [-1, 1]) toon.push(xform(paint(ell(0.034, 0.028, 0.034, 8, 6), '#1c1216'), [s * 0.045, 0.27, -0.03]))
  return {
    toon,
    glow: [...[-1, 1].map(s => xform(paint(ell(0.019, 0.018, 0.019, 7, 5), '#ff3a2a'), [s * 0.044, 0.288, -0.029])), xform(paint(ell(0.055, 0.15, 0.055, 8, 6), '#ffb24a'), [0, -0.36, 0]), xform(paint(ell(0.03, 0.09, 0.03, 7, 5), '#fff2c8'), [0, -0.31, 0])],
    along: 'y', oriented: true, spin: {}, size: 1.1
  }
}

/** The Sentinel Prototype's seeker: a stubby gunmetal missile with its maker's
 *  red eye for a nose, two violet rings, four rusty fins and a small burner. */
const seekerParts = (): Spec => {
  const low = sceneQuality() === 'low'
  const n = low ? 8 : 12
  const [GUN, DARK, RUST] = ['#6d7386', '#2f3340', '#9a5630']
  const toon: BufferGeometry[] = [
    xform(paint(lathe([[0, -0.24], [0.075, -0.24], [0.11, -0.17], [0.115, 0.14], [0.1, 0.2], [0, 0.2]], n), GUN)),
    // The eye's collar, a belt with the seam of its warhead, the burner's bell
    xform(paint(torus(0.088, 0.026, 5, n), DARK), [0, 0.2, 0], [Math.PI / 2, 0, 0]),
    xform(paint(rcyl(0.124, 0.05, 0.01, n), DARK), [0, 0.02, 0]),
    xform(paint(rcone(0.082, 0.05, 0.07, 0.008, n), DARK), [0, -0.262, 0], [Math.PI, 0, 0])
  ]
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4
    toon.push(xform(paint(rbox(0.13, 0.15, 0.022, 0.2, 4, 3), RUST), [Math.cos(a) * 0.15, -0.165, Math.sin(a) * 0.15], [0, -a, 0]))
  }
  const glow = [
    xform(paint(ell(0.074, 0.06, 0.074, n, low ? 5 : 7), '#ff2d3f'), [0, 0.215, 0]),
    xform(paint(ell(0.03, 0.02, 0.03, 7, 5), '#ffd6da'), [0, 0.268, 0]),
    ...[0.095, -0.06].map(y => xform(paint(torus(0.113, 0.011, 4, n), '#a46bff'), [0, y, 0], [Math.PI / 2, 0, 0])),
    xform(paint(ell(0.045, 0.12, 0.045, 7, 6), '#ff9a3a'), [0, -0.36, 0])
  ]
  return { toon, glow, along: 'y', oriented: true, spin: { z: 1.4 }, size: 1 }
}

/** The shell out of its pod: short and fat, a dark nose with a red fuse, one
 *  violet ring, hazard yellow round its waist and a ring of small fins. */
const podShellParts = (): Spec => {
  const low = sceneQuality() === 'low'
  const n = low ? 8 : 12
  const [GUN, DARK, RUST] = ['#6d7386', '#2f3340', '#9a5630']
  const toon: BufferGeometry[] = [
    xform(paint(lathe([[0, -0.22], [0.1, -0.22], [0.165, -0.1], [0.17, 0.06], [0.155, 0.1], [0, 0.1]], n), GUN)),
    xform(paint(lathe([[0.152, 0.09], [0.135, 0.18], [0.085, 0.255], [0, 0.28]], n), DARK)),
    xform(paint(torus(0.168, 0.018, 4, n), '#d8962a'), [0, -0.055, 0], [Math.PI / 2, 0, 0]),
    xform(paint(rcyl(0.07, 0.07, 0.01, n), DARK), [0, -0.25, 0])
  ]
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4
    toon.push(xform(paint(rbox(0.12, 0.13, 0.024, 0.2, 4, 3), RUST), [Math.cos(a) * 0.13, -0.24, Math.sin(a) * 0.13], [0, -a, 0]))
  }
  const glow = [
    xform(paint(torus(0.166, 0.013, 4, n), '#a46bff'), [0, 0.045, 0], [Math.PI / 2, 0, 0]),
    xform(paint(ell(0.04, 0.03, 0.04, 7, 5), '#ff2d3f'), [0, 0.285, 0]),
    xform(paint(ell(0.045, 0.05, 0.045, 7, 5), '#ff9a3a'), [0, -0.3, 0])
  ]
  return { toon, glow, along: 'y', oriented: true, spin: {}, size: 1 }
}

/** A Warden's round: a red-hot core in a black cage of three ribs, a steel nose. */
const coreSlugParts = (): Spec => {
  const low = sceneQuality() === 'low'
  const n = low ? 6 : 9
  const toon: BufferGeometry[] = [
    xform(paint(rcone(0.1, 0.012, 0.16, 0.008, n), '#7a8094'), [0, 0.24, 0]),
    xform(paint(rcyl(0.11, 0.06, 0.012, n), '#2a2d38'), [0, 0.145, 0]),
    xform(paint(rcyl(0.11, 0.06, 0.012, n), '#2a2d38'), [0, -0.17, 0])
  ]
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2
    toon.push(xform(paint(rbox(0.045, 0.3, 0.03, 0.2, 3, 3), '#3a3e4c'), [Math.cos(a) * 0.115, -0.01, Math.sin(a) * 0.115], [0, -a, 0]))
  }
  return { toon, glow: [xform(paint(ell(0.088, 0.16, 0.088, n, 6), '#ff7a4a')), xform(paint(ell(0.05, 0.09, 0.05, n, 5), '#ffd9a0'), [0, -0.22, 0])], along: 'y', oriented: true, spin: { z: 7 }, size: 1 }
}

/** Water in flight (`fx/waterShot.ts`). */
const waterParts = (water: WaterShape) => (): Spec => ({
  toon: [], glow: [], water, along: 'z',
  ...(water === 'ball' ? { oriented: false, spin: { y: 1.6 }, pulse: 9, size: 0.95 } : { oriented: true, spin: { z: 5 }, size: 1.05 })
})

const BUILD: Record<ShotStyle, () => Spec> = {
  swarmDrone: swarmDroneParts,
  finBomb: finBombParts,
  boreBomb: boreBombParts,
  mineRock: mineRockParts,
  moltenRock: moltenRockParts,
  vexShell: vexShellParts,
  vexRocket: vexRocketParts,
  seeker: seekerParts,
  podShell: podShellParts,
  coreSlug: coreSlugParts,
  waterBall: waterParts('ball'),
  waterDart: waterParts('dart'),
  magnetRed: squareMagnet('#e2283c', '#ff8a96'),
  magnetBlue: squareMagnet('#2f86e8', '#9fd4ff'),
  scrapLump: lumpParts(true),
  junk: lumpParts(false),
  brokenCrate: crateParts,
  lightCross: lightCrossParts,
  lightPink: lightParts('#ff3fd2'),
  lightViolet: lightParts('#8a4cff'),
  feather: featherParts,
  windBlade: windBladeParts,
  voltOrb: voltParts,
  icicle: icicleParts,
  flame: flameParts,
  drillBomb: drillParts,
  magnetPull: magnetParts,
  iceLance: iceParts,
  scrapBurst: scrapParts,
  droneSwarm: droneParts,
  neonBlade: bladeParts,
  bubbleLance: bubbleParts,
  galeGuard: leafParts
}

const specs = new Map<ShotStyle, Spec>()
const specOf = (id: ShotStyle): Spec => {
  let s = specs.get(id)
  if (!s) { s = BUILD[id](); specs.set(id, s) }
  return s
}

/** Each prop's separate parts, for the z-fighting guard (`tests/game/weaponShots.test.ts`). */
export const shotPropParts = (id: ShotStyle): { toon: BufferGeometry[]; glow: BufferGeometry[]; ghost: BufferGeometry[] } => {
  const s = specOf(id)
  return { toon: s.toon, glow: s.glow, ghost: s.ghost?.geo ?? [] }
}

// ─── One prop on one pooled shot ─────────────────────────────────────────────

export interface ShotProp {
  /** Position, scale and (if it flies straight) heading. */
  root: Group
  /** The turning part inside `root`. */
  spin: Group
  style: ShotStyle
  oriented: boolean
  rates: { x: number; y: number; z: number }
  /** Where in its turn this one started (s). */
  phase: number
  pulse: number
  rotor: Mesh | null
  rotorRate: number
  /** Metres long at size 1. */
  size: number
}

const ghostMats = new Map<string, MeshBasicMaterial>()
const ghostMat = (color: string, opacity: number): MeshBasicMaterial => {
  const key = `${color}|${opacity}`
  let m = ghostMats.get(key)
  if (!m) {
    m = new MeshBasicMaterial({
      color: new Color(color), transparent: true, opacity, blending: AdditiveBlending,
      depthWrite: false, side: DoubleSide, toneMapped: false
    })
    ghostMats.set(key, m)
  }
  return m
}

interface Built { toon: BufferGeometry | null; glow: BufferGeometry | null; ghost: BufferGeometry | null; rotor: BufferGeometry | null }
const built = new Map<ShotStyle, Built>()
const builtOf = (id: ShotStyle): Built => {
  let b = built.get(id)
  if (!b) {
    const s = specOf(id)
    b = {
      toon: s.toon.length ? merge(s.toon) : null,
      glow: s.glow.length ? merge(s.glow) : null,
      ghost: s.ghost ? merge(s.ghost.geo) : null,
      rotor: s.rotor?.geo ?? null
    }
    built.set(id, b)
  }
  return b
}

/** Each style's arcs, built once. */
const arcsOf = new Map<ShotStyle, Mesh>()

export const buildShotProp = (id: ShotStyle): ShotProp => {
  const s = specOf(id)
  const b = builtOf(id)
  const root = new Group()
  const spin = new Group()
  const frame = new Group()
  if (s.along === 'y') frame.rotation.x = Math.PI / 2 - (s.tilt ?? 0)
  root.rotation.order = 'YXZ'
  spin.add(frame)
  root.add(spin)
  if (b.toon) {
    frame.add(new Mesh(b.toon, toonVC()))
    // (Two dozen bombs at once: a weak device draws each of them once)
    if (id !== 'finBomb' || sceneQuality() !== 'low') {
      const line = new Mesh(b.toon, outlineMat(0.018))
      line.renderOrder = -1
      frame.add(line)
    }
  }
  if (b.glow) {
    const g = new Mesh(b.glow, glowVC())
    g.renderOrder = 6
    frame.add(g)
  }
  if (b.ghost && s.ghost) {
    const g = new Mesh(b.ghost, ghostMat(s.ghost.color, s.ghost.opacity))
    g.renderOrder = 6
    frame.add(g)
  }
  if (s.fire) root.add(buildFlameShot())
  if (s.water) frame.add(buildWaterShot(s.water))
  if (s.orb) root.add(buildOrb(...s.orb))
  if (s.sparks) {
    let a = arcsOf.get(id)
    if (!a) { a = buildArcs(s.sparks); arcsOf.set(id, a) }
    // (The clock is set as it is drawn, by a hook a clone does not carry over.)
    const m = a.clone()
    m.onBeforeRender = a.onBeforeRender
    frame.add(m)
  }
  let rotor: Mesh | null = null
  if (b.rotor && s.rotor) {
    rotor = new Mesh(b.rotor, toonVC())
    rotor.position.set(...s.rotor.at)
    frame.add(rotor)
  }
  root.visible = false
  return {
    root, spin, style: id, oriented: s.oriented,
    rates: { x: s.spin.x ?? 0, y: s.spin.y ?? 0, z: s.spin.z ?? 0 },
    phase: s.any ? Math.random() * 40 : 0, pulse: s.pulse ?? 0, rotor, rotorRate: s.rotor?.rate ?? 0, size: s.size
  }
}

/** A lobbed shell turns over at the top of its arc no faster than one flying
 *  this far across a second would: thrown almost straight up, it would snap. */
const TURN_OVER = 5

/**
 * Which way a lobbed shell flies at share `k` of its arc (`dur` s from (sx,
 * sy, sz) to (tx, ty, tz), `rise` m of arch): up on the way up, over the top,
 * down on the way down, without a step. Into `out` as (vx, vy, vz).
 */
export const shellHeading = (
  k: number, dur: number, rise: number, sx: number, sy: number, sz: number, tx: number, ty: number, tz: number, out: number[]
): number[] => {
  const vx = (tx - sx) / dur
  const vz = (tz - sz) / dur
  const flat = Math.hypot(vx, vz)
  const w = Math.max(flat, TURN_OVER)
  out[0] = flat > 0.01 ? (vx / flat) * w : 0
  out[1] = (ty - sy + rise * Math.PI * Math.cos(k * Math.PI)) / dur
  out[2] = flat > 0.01 ? (vz / flat) * w : w
  return out
}

/**
 * Place a prop at (x, y, z) flying along (vx, vy, vz). `size`: a multiplier on
 * its own length; `clock`: any steadily growing time (s), which turns it.
 */
export const poseShotProp = (p: ShotProp, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, clock: number): void => {
  p.root.position.set(x, y, z)
  p.root.scale.setScalar(size * p.size)
  // Heading, then pitch, never a roll: one that turns over at the top of its
  // arc tips over its nose, whichever way it flies.
  if (p.oriented && vx * vx + vy * vy + vz * vz > 1e-6) p.root.rotation.set(-Math.atan2(vy, Math.hypot(vx, vz)), Math.atan2(vx, vz), 0)
  else if (!p.oriented) p.root.quaternion.identity()
  const turn = clock + p.phase
  p.spin.rotation.set(p.rates.x * turn, p.rates.y * turn, p.rates.z * turn)
  if (p.style === 'flame') tickFlameShot(clock + 100)
  if (p.pulse) {
    const w = Math.sin(clock * p.pulse) * 0.09
    p.spin.scale.set(1 + w, 1 - w, 1 + w)
  }
  if (p.rotor) p.rotor.rotation.y = clock * p.rotorRate
}
