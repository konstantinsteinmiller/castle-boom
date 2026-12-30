/**
 * ─── Geometry for the control coach's wordless glyphs ────────────────────────
 *
 * The drawings `InputGlyph.vue` puts on screen, as numbers and SVG path data,
 * computed once at import. No DOM here, so the tests can check the geometry
 * itself: where the fingertip is at each moment, that the streak behind it
 * keeps up, that the hand never leaves its box.
 */

/** The hand every finger glyph draws, pointing up, in a 140 × 130 box. */
export const HAND = [
  { x: 60, y: 8, width: 20, height: 62, rx: 10 },
  { x: 78, y: 46, width: 17, height: 30, rx: 8.5 },
  { x: 93, y: 54, width: 15, height: 28, rx: 7.5 },
  { x: 48, y: 60, width: 60, height: 52, rx: 18 },
  { x: 32, y: 70, width: 20, height: 34, rx: 10, transform: 'rotate(-32 42 87)' }
]
/** Where the hand touches the glass. */
export const FINGERTIP = { x: 70, y: 14 } as const

const r2 = (v: number): number => Math.round(v * 100) / 100
const r4 = (v: number): number => Math.round(v * 10000) / 10000

// ── Touch move: a finger tracing an ∞ ────────────────────────────────────────
// It replaces a ghost joystick (a dashed circle and a knob) that a playtester
// read as a meaningless icon, in still frames, while the Slide button's arrow
// passed for "walk". A fingertip drawing an ∞ on the left of the screen says
// "drag here, any way you like" in every frame.
//
// The curve is a lemniscate of Bernoulli made 1.25× taller (the pure one is a
// flat bow tie at HUD size), sampled at even steps of its parameter. The
// finger reaches sample i at time i/N, and that parameter eases through the
// crossing and swings round the loop ends, the way a hand draws it. The loop
// starts, and the reduced-motion still rests, at the bottom of the right
// loop: there the hand hangs below the ∞ and hides none of it.

const INF_A = 92
const INF_B = INF_A * 1.25
const INF_CX = 134
const INF_CY = 51
/** Samples round the loop: a polyline this fine is smooth at HUD size. */
export const INF_SAMPLES = 48
/** The hand is drawn smaller here, so that the ∞ stays the bigger shape. */
export const INF_HAND_SCALE = 0.9
/** Share of the loop lit up behind the fingertip. */
const INF_STREAK = 0.24
/** The lowest point of the right loop, where sin²t = 1/3. */
const T0 = Math.asin(1 / Math.sqrt(3))

/** Sample i of the loop, i = 0 being the resting point. */
export const INF_POINTS: ReadonlyArray<readonly [number, number]> = Array.from({ length: INF_SAMPLES }, (_, i) => {
  const t = T0 + (i / INF_SAMPLES) * Math.PI * 2
  const k = 1 + Math.sin(t) ** 2
  return [r2(INF_CX + (INF_A * Math.cos(t)) / k), r2(INF_CY + (INF_B * Math.sin(t) * Math.cos(t)) / k)] as const
})

/** Distance along the closed loop to sample i (entry N: the whole loop). */
const dist: number[] = [0]
for (let i = 1; i <= INF_SAMPLES; i++) {
  const [x0, y0] = INF_POINTS[i - 1]!
  const [x1, y1] = INF_POINTS[i % INF_SAMPLES]!
  dist.push(dist[i - 1]! + Math.hypot(x1 - x0, y1 - y0))
}
const loop = dist[INF_SAMPLES]!
const streak = loop * INF_STREAK
const [restX, restY] = INF_POINTS[0]!
const polyline = (dx: number, dy: number): string =>
  `M${INF_POINTS.map(([x, y]) => `${r2(x - dx)} ${r2(y - dy)}`).join('L')}Z`

/** One round of the ∞ (ms). */
export const INF_MS = 2400
/** The streak is painted every so many samples; its head then jumps by less
 *  than the finger's own width, which covers it. */
export const INF_STREAK_STEP = 2

/**
 * Everything the ∞ glyph binds, and what `glyphMotion.ts` moves it by: the
 * finger rides from sample to sample at even times, and the streak's dash is
 * measured to the same samples, so its head stays under the fingertip for the
 * whole loop, eased or not. Dash lengths are real lengths, not `pathLength`
 * units, so no browser's scaling of the dash offset can put the two out of
 * step. Unanimated (reduced motion, a still panel), the finger rests at
 * sample 0 with the streak behind it.
 */
export const INFINITY = {
  viewBox: '0 0 265 184',
  /** The ∞: the guide, its halo, and the streak's track. */
  d: polyline(0, 0),
  w: 265,
  h: 184,
  /** The finger's way round, from its resting point (sample 0) and back. */
  ride: Array.from({ length: INF_SAMPLES + 1 }, (_, i): readonly [number, number] => {
    const [x, y] = INF_POINTS[i % INF_SAMPLES]!
    return [r2(x - restX), r2(y - restY)]
  }),
  /** The streak's dash offset with its head at sample i. */
  dashOffsets: dist.map(d => r2(streak - d)),
  /** At rest: one dash ending at the fingertip. */
  dashArray: `${r2(streak)} ${r2(loop - streak)}`,
  dashRest: r2(streak),
  hand: `translate(${restX} ${restY}) scale(${INF_HAND_SCALE}) translate(${-FINGERTIP.x} ${-FINGERTIP.y})`
} as const

// ── Hold: a timer ring, three quarters full ──────────────────────────────────
// The hold used to live only in a ring filling up, so a still frame showed a
// finger (or a mouse) and nothing else: "tap". The ring now stands three
// quarters full with a tick at twelve, a stopwatch at a glance, and the fill
// still sweeps round it in motion.

export interface GlyphPath {
  /** Class, in draw order. */
  cls: string
  d: string
}

/** A whole ring from twelve o'clock, clockwise. */
const ringPath = (cx: number, cy: number, r: number): string =>
  `M${cx} ${cy - r}A${r} ${r} 0 1 1 ${cx} ${cy + r}A${r} ${r} 0 1 1 ${cx} ${cy - r}`

/** The faint track, the 3/4 arc (a navy edge under the cyan) and the tick
 *  sitting on the ring at twelve. (What fills in motion is `SweepRing.vue`.) */
const holdRing = (cx: number, cy: number, r: number): GlyphPath[] => {
  const arc = `M${cx} ${cy - r}A${r} ${r} 0 1 1 ${cx - r} ${cy}`
  const tick = `M${cx} ${cy - r - 9}V${cy - r + 1}`
  return [
    { cls: 'hold-track', d: ringPath(cx, cy, r) },
    { cls: 'hold-edge', d: arc },
    { cls: 'hold-arc', d: arc },
    { cls: 'hold-tick-edge', d: tick },
    { cls: 'hold-tick', d: tick }
  ]
}
/** Round the fingertip, behind the hand: the finger hides its bottom. */
export const FINGER_HOLD = holdRing(70, 16, 28)

// ── The mouse: WHICH button, and click or hold ───────────────────────────────
// The developer himself misread the old mouse: its lit half pulsed to a near
// white that matched the other button, the hold ring's filled three quarters
// hugged the RIGHT side with its only gap over the lit LEFT button, and the
// click ripple sat on the seam, over the wheel — a middle-button click. Now
// only the button to press is coloured (solid, never pulsing), a press pushes
// it into a dark well, its ripple starts at its own centre, a click throws
// marks off its outer corner, and a hold ring fills from twelve toward the
// lit side.

export type MouseSide = 'left' | 'right'
export const MOUSE_SIDES: readonly MouseSide[] = ['left', 'right']
/** The body, in the mouse glyph's 140 × 112 box. */
export const MOUSE_BODY = { x: 41, y: 12, width: 58, height: 92, rx: 29 } as const
/** Its centre (the hold ring's). */
export const MOUSE_MID = { x: 70, y: 58 } as const
/** A pressed button sinks this far (under the seam line at y 52). */
export const MOUSE_PRESS = 3

export interface MouseButton {
  /** The button's face: a quarter of the rounded top, down to the seam. */
  d: string
  /** Where its press starts: the face's own centre (the ripple's origin). */
  cx: number
  cy: number
  /** Click marks: three short strokes off the face's outer top corner. */
  marks: string
}

const mouseButton = (s: -1 | 1): MouseButton => {
  const { x, y, width, rx } = MOUSE_BODY
  const mid = x + width / 2
  // The face ends at 50.5, so a press of 3 hides its foot under the seam
  // (stroke 3 at y 52) instead of showing a sliver below it.
  const d = `M${mid} ${y}A${rx} ${rx} 0 0 ${s < 0 ? 0 : 1} ${mid + s * rx} ${y + rx}V50.5H${mid}Z`
  // Centroid of the face (a quarter disc over a strip), rounded.
  const quarter = (Math.PI * rx * rx) / 4
  const strip = rx * (50.5 - (y + rx))
  const off = (4 * rx) / (3 * Math.PI)
  const cx = mid + s * ((quarter * off + strip * (rx / 2)) / (quarter + strip))
  const cy = (quarter * (y + rx - off) + strip * ((y + rx + 50.5) / 2)) / (quarter + strip)
  // Marks at the 45° point of the face's curve, pointing away from the body.
  const base = s < 0 ? 225 : 315
  const marks = [-24, 0, 24].map((da) => {
    const a = ((base + da) * Math.PI) / 180
    const c = Math.cos(a)
    const n = Math.sin(a)
    return `M${r2(mid + c * 35)} ${r2(y + rx + n * 35)}L${r2(mid + c * 43)} ${r2(y + rx + n * 43)}`
  }).join('')
  return { d, cx: r2(cx), cy: r2(cy), marks }
}
export const MOUSE_BUTTONS: Record<MouseSide, MouseButton> = { left: mouseButton(-1), right: mouseButton(1) }

/** A whole ring from twelve o'clock, turning toward `side` first. */
const ringToward = (cx: number, cy: number, r: number, side: MouseSide): string => {
  const f = side === 'left' ? 0 : 1
  return `M${cx} ${cy - r}A${r} ${r} 0 1 ${f} ${cx} ${cy + r}A${r} ${r} 0 1 ${f} ${cx} ${cy - r}`
}

/**
 * The mouse's hold: a faint track with a stopwatch tick at twelve (`timer`);
 * a fill that sweeps from twelve toward the lit side while the button stays
 * down (`SweepRing.vue`); and at rest, the fill standing three quarters round
 * on that same side (`stand`) — its gap over the button NOT pressed.
 */
export interface MouseHold { timer: GlyphPath[]; stand: GlyphPath[] }
export const MOUSE_HOLD_R = 54
const mouseHold = (side: MouseSide): MouseHold => {
  const { x: cx, y: cy } = MOUSE_MID
  const r = MOUSE_HOLD_R
  const s = side === 'left' ? -1 : 1
  const arc = `M${cx} ${cy - r}A${r} ${r} 0 1 ${side === 'left' ? 0 : 1} ${cx - s * r} ${cy}`
  const tick = `M${cx} ${cy - r - 9}V${cy - r + 1}`
  return {
    timer: [
      { cls: 'hold-track', d: ringPath(cx, cy, r) },
      { cls: 'hold-tick-edge', d: tick },
      { cls: 'hold-tick', d: tick }
    ],
    stand: [
      { cls: 'hold-edge', d: arc },
      { cls: 'hold-arc', d: arc }
    ]
  }
}
/** Round the whole mouse, clear of its body, per lit side. */
export const MOUSE_HOLD: Record<MouseSide, MouseHold> = { left: mouseHold('left'), right: mouseHold('right') }

/** Is (px, py) on a button's face? (Tests: the ripple starts on the lit one.) */
export const onMouseButton = (side: MouseSide, px: number, py: number): boolean => {
  const { x, y, width, rx } = MOUSE_BODY
  const mid = x + width / 2
  const s = side === 'left' ? -1 : 1
  const dx = (px - mid) * s
  if (dx < 0 || dx > rx || py < y || py > 50.5) return false
  // Above the curve's end the face is a quarter disc round (mid, y + rx).
  return py >= y + rx || dx * dx + (py - y - rx) ** 2 <= rx * rx
}
