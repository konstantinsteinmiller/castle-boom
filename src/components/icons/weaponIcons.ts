import type { WeaponId } from '@/game/data/weapons'

/**
 * ─── The special weapons' emblems ────────────────────────────────────────────
 *
 * One 48 × 48 picture per copied weapon: what it throws, in three or four flat
 * tones of its Master's colours with one ink line round the lot, the way the
 * game's own models are drawn. (Before, they shared the menu's one-colour
 * glyphs, a dark speck on a bright ball; owner, 2026-12-25.)
 *
 * Read at 40 px on a phone: big simple masses, nothing thinner than ~2 units,
 * a white glint for the shine. `ink: false`: a mark ON a shape, not part of
 * the outline.
 */
export interface WeaponShape { d: string; f: string; ink?: boolean }

const n = (v: number): string => String(Math.round(v * 100) / 100)
type P = readonly [number, number]
const poly = (p: readonly P[]): string => `M${p.map(q => `${n(q[0])} ${n(q[1])}`).join('L')}Z`
const at = (cx: number, cy: number, r: number, a: number): P => [cx + Math.sin(a) * r, cy - Math.cos(a) * r]
const TAU = Math.PI * 2
const disc = (cx: number, cy: number, r: number): string =>
  `M${n(cx - r)} ${n(cy)}a${n(r)} ${n(r)} 0 1 1 ${n(r * 2)} 0a${n(r)} ${n(r)} 0 1 1 ${n(-r * 2)} 0Z`
const hole = (cx: number, cy: number, r: number): string =>
  `M${n(cx - r)} ${n(cy)}a${n(r)} ${n(r)} 0 1 0 ${n(r * 2)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-r * 2)} 0Z`
const cog = (cx: number, cy: number, r: number, teeth: number, turn = 0): string => {
  const p: P[] = []
  for (let k = 0; k < teeth; k++) {
    const a = turn + (k / teeth) * TAU
    const t = TAU / teeth
    p.push(at(cx, cy, r * 0.76, a - t * 0.32), at(cx, cy, r, a - t * 0.2), at(cx, cy, r, a + t * 0.2), at(cx, cy, r * 0.76, a + t * 0.32))
  }
  return poly(p)
}
/** An arc's band, thickest in its middle: a sweep, a trail. Angles in turns from the top. */
const sweep = (cx: number, cy: number, r: number, from: number, to: number, w: number): string => {
  const a: P[] = []
  const b: P[] = []
  for (let k = 0; k <= 14; k++) {
    const t = from + (to - from) * (k / 14)
    const h = Math.sin((k / 14) * Math.PI) * w / 2
    a.push(at(cx, cy, r + h, t * TAU))
    b.unshift(at(cx, cy, r - h, t * TAU))
  }
  return poly([...a, ...b])
}
/** A gust of wind, out round the middle from `turn`; `part` of its width, along its outer edge. */
const gust = (turn: number, part: number): string => {
  const a: P[] = []
  const b: P[] = []
  for (let k = 0; k <= 18; k++) {
    const t = k / 18
    const r = 10.5 + 9.5 * t
    const w = Math.sin(Math.PI * Math.pow(t, 0.62)) * 10.5
    const g = (turn + t * 0.37) * TAU
    a.push(at(24, 24, r + w * 0.38, g))
    b.unshift(at(24, 24, r + w * (0.38 - part), g))
  }
  return poly([...a, ...b])
}
/** A point (u along, v across) of something that flies up to the right. */
const fly = (u: number, v: number): P => [24 + (u + v) * Math.SQRT1_2, 24 + (v - u) * Math.SQRT1_2]
const flying = (p: readonly P[]): string => poly(p.map(q => fly(q[0], q[1])))

/** A little drone, seen from the front. */
const drone = (x: number, y: number, s: number, body: string, dark: string): WeaponShape[] => {
  const q = (p: readonly P[]): string => poly(p.map(([a, b]) => [x + a * s, y + b * s] as const))
  return [
    { d: q([[-11, -7], [-2, -7], [-2, -4.6], [-11, -4.6]]), f: '#f4ffe6' },
    { d: q([[2, -7], [11, -7], [11, -4.6], [2, -4.6]]), f: '#f4ffe6' },
    { d: q([[-7.6, -5], [-5.4, -5], [-3, 0], [-6, 1]]), f: dark },
    { d: q([[5.4, -5], [7.6, -5], [6, 1], [3, 0]]), f: dark },
    { d: q([[-6, -2.5], [6, -2.5], [7.5, 2], [4, 7], [-4, 7], [-7.5, 2]]), f: body },
    { d: q([[-7.5, 2], [7.5, 2], [4, 7], [-4, 7]]), f: dark, ink: false },
    { d: disc(x, y + 2 * s, 3.3 * s), f: '#0c1230', ink: false },
    { d: disc(x, y + 2 * s, 2 * s), f: '#ff5a4a', ink: false }
  ]
}

export const WEAPON_SHAPES: Record<WeaponId, readonly WeaponShape[]> = {
  // A cog and the scrap that bursts off it
  scrapBurst: [
    { d: cog(18.5, 29.5, 14, 8, 0.2), f: '#ffb52e' },
    { d: disc(18.5, 29.5, 8.4), f: '#ffdf7a', ink: false },
    { d: disc(18.5, 29.5, 4.4), f: '#33405e', ink: false },
    { d: poly([[31, 5], [42.5, 7], [39, 17], [30.5, 14.5]]), f: '#c3cde2' },
    { d: poly([[31, 5], [42.5, 7], [30.5, 14.5]]), f: '#f3f7ff', ink: false },
    { d: poly([[36, 22.5], [44, 21.5], [43, 30], [36.5, 30.5]]), f: '#ff8a3a' },
    { d: poly([[15.5, 5], [23, 4], [24, 11], [17.5, 12]]), f: '#ff8a3a' },
    { d: disc(35, 38, 3.6) + hole(35, 38, 1.4), f: '#c3cde2' }
  ],
  // A roller of fire
  flameWave: [
    { d: 'M24 3C26 11 37 15.5 38.5 27.5C40 25.5 40.2 22.5 39.6 20C45.5 26.5 46 45 24 45C2 45 2.5 27 8.4 20C8 23 8.4 25.5 10 27.5C11 17 21.5 13.5 24 3Z', f: '#ff4a2a' },
    { d: 'M24 14C25.5 20.5 33.5 24 33.8 32.5C34 40.5 29.5 43.5 24 43.5C18.5 43.5 14 40.5 14.2 32.5C14.5 24 22.5 20.5 24 14Z', f: '#ff9a2a', ink: false },
    { d: 'M24 26C25 30 29 32 29 36.6C29 40.8 26.8 42.6 24 42.6C21.2 42.6 19 40.8 19 36.6C19 32 23 30 24 26Z', f: '#ffe884', ink: false }
  ],
  // A spear of ice, splinters breaking off it
  iceLance: [
    { d: flying([[29, 0], [12, 7], [5, 5], [-17, 4.4], [-25, 0], [-17, -4.4], [5, -5], [12, -7]]), f: '#6fcfff' },
    { d: flying([[29, 0], [12, -7], [5, -5], [-17, -4.4], [-25, 0]]), f: '#e9fbff', ink: false },
    { d: flying([[12, 7], [5, 5], [-17, 4.4], [-25, 0], [10, 2.4]]), f: '#3a90e6', ink: false },
    { d: flying([[8, 11.5], [-4, 15.4], [-11, 11.6], [-3, 9]]), f: '#8edbff' },
    { d: flying([[8, -11.5], [-4, -15.4], [-11, -11.6], [-3, -9]]), f: '#e9fbff' }
  ],
  // The bolt, and the arcs that leap off it
  thunderArc: [
    { d: poly([[29, 3], [10.5, 26.5], [21.5, 26.5], [16.5, 45], [38, 19.5], [26.5, 19.5]]), f: '#ffd23a' },
    { d: poly([[29, 3], [10.5, 26.5], [16.5, 26.5], [27, 10.5]]), f: '#fff6b8', ink: false },
    { d: poly([[21.5, 26.5], [16.5, 45], [38, 19.5], [32, 19.5], [22.5, 32]]), f: '#ff9f1f', ink: false },
    { d: poly([[34, 28], [42.5, 27], [38.5, 32.5], [44, 33], [34.5, 42], [37, 35], [32.5, 34.6]]), f: '#b78bff' },
    { d: poly([[5, 7], [13.5, 5.5], [10.8, 11], [15, 11.6], [5.5, 20.5], [7.6, 13.8], [3.6, 13]]), f: '#b78bff' }
  ],
  // Three blades of wind about a calm eye
  galeGuard: [
    ...[0, 1, 2].map((k): WeaponShape => ({ d: gust(k / 3, 1), f: '#35d6a6' })),
    ...[0, 1, 2].map((k): WeaponShape => ({ d: gust(k / 3, 0.5), f: '#d6fff0', ink: false })),
    { d: disc(24, 24, 5.4), f: '#ffffff' },
    { d: disc(24, 24, 2.7), f: '#1f9a7a', ink: false }
  ],
  // The horseshoe, pulling
  magnetPull: [
    { d: `M${[fly(13, -15), fly(13, -7), fly(-3, -7)].map(q => q.map(n).join(' ')).join('L')}A7 7 0 0 0 ${fly(-3, 7).map(n).join(' ')}L${[fly(13, 7), fly(13, 15), fly(-3, 15)].map(q => q.map(n).join(' ')).join('L')}A15 15 0 0 1 ${fly(-3, -15).map(n).join(' ')}Z`, f: '#ff4b5c' },
    { d: `M${fly(-18, 0).map(n).join(' ')}L${fly(-10, 0).map(n).join(' ')}A7 7 0 0 0 ${fly(-3, 7).map(n).join(' ')}L${[fly(13, 7), fly(13, 15), fly(-3, 15)].map(q => q.map(n).join(' ')).join('L')}A15 15 0 0 1 ${fly(-18, 0).map(n).join(' ')}Z`, f: '#3f7dff', ink: false },
    { d: flying([[6.5, -15], [13, -15], [13, -7], [6.5, -7]]), f: '#ffffff', ink: false },
    { d: flying([[6.5, 7], [13, 7], [13, 15], [6.5, 15]]), f: '#ffffff', ink: false },
    { d: flying([[17, -13.5], [23.5, -9], [19, -7.5], [24, -3], [16, -6.6], [19.6, -8.8]]), f: '#ffe884' },
    { d: flying([[17, 13.5], [23.5, 9], [19, 7.5], [24, 3], [16, 6.6], [19.6, 8.8]]), f: '#ffe884' }
  ],
  // The bit, boring on
  drillBomb: [
    { d: flying([[27, 0], [2, 13], [2, -13]]), f: '#ffc24a' },
    { d: flying([[27, 0], [2, -13], [2, -5]]), f: '#ffeab0', ink: false },
    { d: flying([[20.2, 3.5], [22.2, -2.5], [18.4, -4.5], [14.2, 6.7]]), f: '#b8651e', ink: false },
    { d: flying([[10.6, 8.5], [14.6, -6.4], [10.6, -8.5], [4.6, 11.6]]), f: '#b8651e', ink: false },
    { d: flying([[2, -14.5], [2, 14.5], [-4, 14.5], [-4, -14.5]]), f: '#dfe6f5' },
    { d: flying([[-4, -10], [-4, 10], [-15, 7.5], [-15, -7.5]]), f: '#7a5236' },
    { d: flying([[-4, -10], [-4, -3.5], [-15, -2.5], [-15, -7.5]]), f: '#a8764f', ink: false },
    { d: flying([[-15, -5], [-24, 0], [-15, 5], [-17.5, 0]]), f: '#ff5a2a' }
  ],
  // The great bubble and its small ones
  bubbleLance: [
    { d: disc(27, 20.5, 16.5), f: '#2f9dff' },
    { d: disc(27, 20.5, 13.2), f: '#7fd4ff', ink: false },
    { d: disc(28.6, 22.4, 11.4), f: '#4bb4ff', ink: false },
    { d: sweep(27, 20.5, 10.6, -0.27, -0.02, 4.6), f: '#ffffff', ink: false },
    { d: disc(35.4, 27.6, 2.2), f: '#ffffff', ink: false },
    { d: disc(11, 34.5, 6.4), f: '#7fd4ff' },
    { d: disc(9.4, 32.6, 2), f: '#ffffff', ink: false },
    { d: disc(22, 42, 3.4), f: '#c6efff' }
  ],
  // The boomerang of light, turning
  neonBlade: [
    { d: sweep(22, 22, 21, 0.27, 0.48, 4.6), f: '#3ff4ff' },
    { d: sweep(22, 22, 12.6, 0.29, 0.46, 3.6), f: '#3ff4ff' },
    { d: 'M43.5 12.5C33 5 18.5 3.2 9.8 9.8C3.2 18.5 5 33 12.5 43.5C16.5 45 19 42 18.6 38C17.8 31 18.4 25.4 21.9 21.9C25.4 18.4 31 17.8 38 18.6C42 19 45 16.5 43.5 12.5Z', f: '#ff3fb4' },
    { d: 'M39.5 12.3C30 6.8 18.8 6.6 12.6 12.6C6.6 18.8 6.8 30 12.3 39.5C10.6 28.8 11.6 21.4 16.5 16.5C21.4 11.6 28.8 10.6 39.5 12.3Z', f: '#ffe3f6', ink: false },
    { d: disc(16.6, 16.6, 2.9), f: '#3ff4ff', ink: false }
  ],
  // Three of them, one in front
  droneSwarm: [
    ...drone(12, 14, 0.66, '#7fd43a', '#3f8a24'),
    ...drone(36.5, 14, 0.66, '#7fd43a', '#3f8a24'),
    ...drone(24, 31, 1.42, '#a6f04a', '#55a82a')
  ]
}
