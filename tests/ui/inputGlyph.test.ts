// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createI18n } from 'vue-i18n'
import en from '@/i18n/locales/en'
import InputGlyph from '@/components/hud/InputGlyph.vue'
import FireButton from '@/components/battle/FireButton.vue'
import BattleLesson from '@/components/battle/BattleLesson.vue'
import ControlsPanel from '@/components/hud/ControlsPanel.vue'
import {
  FINGERTIP, FINGER_HOLD, HAND, INFINITY, INF_HAND_SCALE, INF_MS, INF_POINTS, INF_SAMPLES, MOUSE_BUTTONS, MOUSE_HOLD, MOUSE_HOLD_R, MOUSE_PRESS, onMouseButton
} from '@/components/hud/glyphGeometry'
import { infinityAt, rideInfinity, streakAt } from '@/components/hud/glyphMotion'
import { device } from '@/game/battle/input'

// (The game itself, renderer and battles, has no business in a glyph test.)
vi.mock('@/game/boot', () => ({ currentBattle: () => null }))
vi.mock('@/game/state/lessons', async () => { const { ref } = await import('vue'); return { lesson: ref(null), flash: ref(0) } })
import { lesson as now } from '@/game/state/lessons'

/**
 * ─── The coach's glyphs must read in one frozen frame ───────────────────────
 *
 * The blind playtest saw the game one still frame at a time, and there two
 * glyphs said nothing. The phone tester never learned to move: the ghost
 * joystick was "a dashed-circle icon", and Slide's arrow looked like "walk".
 * Neither tester ever held fire: the hold glyph's meaning lived in its fill
 * animation, so every still showed a finger (or a mouse) and read as "tap".
 *
 * Now touch "move" is a finger tracing an ∞, and a hold is a timer ring that
 * STANDS three quarters full. jsdom has no layout and runs no animation, which
 * suits the point: what is asserted here is what a frame shows with every
 * animation stopped.
 */

const points = (d: string): Array<[number, number]> =>
  d.replace(/^M/, '').replace(/Z$/, '').split('L').map(p => p.split(' ').map(Number) as [number, number])

describe('the ∞ the move finger traces', () => {
  const [dash, gap] = INFINITY.dashArray.split(' ').map(Number) as [number, number]
  const loop = dash + gap

  it('is one closed loop, from its resting point and back', () => {
    expect(points(INFINITY.d)).toHaveLength(INF_SAMPLES)
    expect(INFINITY.d.endsWith('Z')).toBe(true)
    for (const list of [INFINITY.ride, INFINITY.dashOffsets]) expect(list).toHaveLength(INF_SAMPLES + 1)
    expect(INFINITY.ride[0]).toEqual([0, 0])
    expect(INFINITY.ride.at(-1)).toEqual([0, 0])
    expect(infinityAt(INF_MS)).toEqual([0, 0])
  })

  it('keeps the streak\'s head under the fingertip the whole way round', () => {
    // The dash covers [s − streak, s] when its offset is streak − s.
    let s = 0
    const at = INFINITY.ride.map(([x, y], i) => {
      if (i) s += Math.hypot(x - INFINITY.ride[i - 1]![0], y - INFINITY.ride[i - 1]![1])
      return s
    })
    at.forEach((d, i) => { expect(Math.abs(INFINITY.dashOffsets[i]! - (INFINITY.dashRest - d))).toBeLessThan(0.3) })
    // Painted in steps, it is never further from the finger's middle than the
    // finger is wide (the drawn hand, outline included), give or take two
    // units of the drawing: half a pixel on a phone.
    const finger = (HAND[0]!.width / 2 + 4.5) * INF_HAND_SCALE
    for (let t = 0; t < INF_MS; t += 7) {
      const f = (t / INF_MS) * INF_SAMPLES
      const i = Math.floor(f)
      const real = at[i]! + (at[i + 1]! - at[i]!) * (f - i)
      expect(Math.abs((INFINITY.dashRest - streakAt(t)) - real), `at ${t} ms`).toBeLessThan(finger + 2)
    }
    // A streak, not the whole loop lit.
    expect(dash / loop).toBeGreaterThan(0.15)
    expect(dash / loop).toBeLessThan(0.35)
  })

  it('moves the finger along the ∞ itself, measured from where it rests', () => {
    const loopPts = points(INFINITY.d)
    const [rx, ry] = INF_POINTS[0]!
    INFINITY.ride.slice(0, INF_SAMPLES).forEach(([x, y], i) => {
      expect(x + rx).toBeCloseTo(loopPts[i]![0], 1)
      expect(y + ry).toBeCloseTo(loopPts[i]![1], 1)
    })
    // The hand's own transform holds the fingertip at rest; the motion adds the rest.
    expect(INFINITY.hand).toBe(`translate(${rx} ${ry}) scale(${INF_HAND_SCALE}) translate(${-FINGERTIP.x} ${-FINGERTIP.y})`)
    expect(INFINITY.viewBox).toBe(`0 0 ${INFINITY.w} ${INFINITY.h}`)
  })

  it('rests at the bottom of the right loop, where the hand hangs below the ∞', () => {
    const [rx, ry] = INF_POINTS[0]!
    const xs = INF_POINTS.map(p => p[0])
    const mid = (Math.min(...xs) + Math.max(...xs)) / 2
    expect(rx).toBeGreaterThan(mid)
    for (const [, y] of INF_POINTS) expect(ry).toBeGreaterThanOrEqual(y)
  })

  it('eases through the crossing and swings round the loop ends', () => {
    // Key times are even, so a segment's length is the finger's speed there.
    const xs = INF_POINTS.map(p => p[0])
    const lo = Math.min(...xs)
    const hi = Math.max(...xs)
    const mid = (lo + hi) / 2
    const speed = INF_POINTS.map((p, i) => {
      const q = INF_POINTS[(i + 1) % INF_SAMPLES]!
      return { x: (p[0] + q[0]) / 2, v: Math.hypot(q[0] - p[0], q[1] - p[1]) }
    })
    const mean = (vs: number[]) => vs.reduce((a, b) => a + b, 0) / vs.length
    const crossing = mean(speed.filter(s => Math.abs(s.x - mid) < (hi - lo) * 0.08).map(s => s.v))
    const ends = mean(speed.filter(s => Math.abs(s.x - mid) > (hi - lo) * 0.44).map(s => s.v))
    expect(crossing).toBeLessThan(ends * 0.8)
  })

  it('never lets the hand leave the glyph\'s box', () => {
    // The hand's outline (stroke 9) round its rounded rects, thumb rotated.
    const out = 4.5
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
    for (const r of HAND) {
      const rad = r.rx + out
      let cs: Array<[number, number]> = [[r.x + r.rx, r.y + r.rx], [r.x + r.width - r.rx, r.y + r.height - r.rx]]
      cs = [cs[0]!, cs[1]!, [cs[0]![0], cs[1]![1]], [cs[1]![0], cs[0]![1]]]
      const m = r.transform?.match(/rotate\((-?[\d.]+) ([\d.]+) ([\d.]+)\)/)
      if (m) {
        const a = (Number(m[1]) * Math.PI) / 180
        const [ox, oy] = [Number(m[2]), Number(m[3])]
        cs = cs.map(([x, y]) => [ox + (x - ox) * Math.cos(a) - (y - oy) * Math.sin(a), oy + (x - ox) * Math.sin(a) + (y - oy) * Math.cos(a)])
      }
      for (const [x, y] of cs) {
        x0 = Math.min(x0, x - rad); x1 = Math.max(x1, x + rad)
        y0 = Math.min(y0, y - rad); y1 = Math.max(y1, y + rad)
      }
    }
    const [, , w, h] = INFINITY.viewBox.split(' ').map(Number) as [number, number, number, number]
    const s = INF_HAND_SCALE
    // Between two samples the fingertip is on the chord, so the samples bound it.
    for (const [x, y] of INF_POINTS) {
      expect(x + (x0 - FINGERTIP.x) * s).toBeGreaterThanOrEqual(0)
      expect(x + (x1 - FINGERTIP.x) * s).toBeLessThanOrEqual(w)
      expect(y + (y0 - FINGERTIP.y) * s).toBeGreaterThanOrEqual(0)
      expect(y + (y1 - FINGERTIP.y) * s).toBeLessThanOrEqual(h)
    }
  })
})

describe('the hold ring', () => {
  const ring = (paths: typeof FINGER_HOLD) => Object.fromEntries(paths.map(p => [p.cls, p]))

  it('finger: stands three quarters full, from twelve clockwise, with a tick at twelve', () => {
    const [cx, cy, r] = [70, 16, 28]
    const p = ring(FINGER_HOLD)
    // 270° clockwise: large arc + sweep flags, twelve o'clock to nine.
    expect(p['hold-arc']!.d).toBe(`M${cx} ${cy - r}A${r} ${r} 0 1 1 ${cx - r} ${cy}`)
    expect(p['hold-edge']!.d).toBe(p['hold-arc']!.d)
    // The tick stands on the ring at twelve, outside it (a stopwatch's crown).
    expect(p['hold-tick']!.d).toBe(`M${cx} ${cy - r - 9}V${cy - r + 1}`)
    // What fills in motion is a drawing of its own (`SweepRing`), never one of these.
    expect(FINGER_HOLD.map(q => q.cls)).toEqual(['hold-track', 'hold-edge', 'hold-arc', 'hold-tick-edge', 'hold-tick'])
  })

  it.each([['left', 0, 70 + 54], ['right', 1, 70 - 54]] as const)(
    'mouse, %s button: fills from twelve TOWARD the lit side, and stands on that side when still',
    (side, sweep, endX) => {
      const [cx, cy, r] = [70, 58, 54]
      const p = ring([...MOUSE_HOLD[side].timer, ...MOUSE_HOLD[side].stand])
      // The old ring always hugged the right half, its only gap over the lit
      // LEFT button: the eye read "right". Now the 3/4 rest pose runs from
      // twelve through the lit side and leaves its gap over the other button.
      expect(p['hold-arc']!.d).toBe(`M${cx} ${cy - r}A${r} ${r} 0 1 ${sweep} ${endX} ${cy}`)
      expect(p['hold-edge']!.d).toBe(p['hold-arc']!.d)
      expect(p['hold-tick']!.d).toBe(`M${cx} ${cy - r - 9}V${cy - r + 1}`)
      // The fill: a ring from twelve, first half toward the lit side (it is
      // drawn clockwise, and mirrored for the left button).
      const w = mount(InputGlyph, { props: { kind: 'mouse', button: side, hold: true } })
      expect(w.find('.m-fill').classes().includes('mirror')).toBe(side === 'left')
      expect(MOUSE_HOLD_R).toBe(r)
    })

  it('is wider than the finger, which hides only its bottom', () => {
    // The old ring (r 20) sat inside the finger's outline: a still showed a
    // cyan sliver over the fingertip, nothing more.
    const finger = HAND[0]!
    expect(28 - 5.5).toBeGreaterThan(finger.width / 2 + 4.5)
  })
})

describe('InputGlyph in a frozen frame', () => {
  const classes = (w: ReturnType<typeof mount>) => w.findAll('[class]').flatMap(e => e.classes())

  it('draws touch "move" as a finger on an ∞, one drawing that moves and rests', () => {
    const w = mount(InputGlyph, { props: { kind: 'infinity' } })
    for (const svg of w.findAll('svg')) expect(svg.attributes('viewBox')).toBe(INFINITY.viewBox)
    expect(w.find('path.inf-guide').attributes('d')).toBe(INFINITY.d)
    // At rest: the finger on the ∞, the streak behind it.
    const hand = w.find('.inf-ride')
    expect(hand.find('g[transform]').attributes('transform')).toBe(INFINITY.hand)
    expect(hand.findAll('.hand-fill rect')).toHaveLength(HAND.length)
    expect(w.findAll('path.inf-streak')).toHaveLength(1)
    // No SMIL: its clock repainted the whole HUD every frame, even hidden.
    expect(w.findAll('animate, animateMotion, animateTransform')).toHaveLength(0)
    // Not the dashed circle the playtest could not read.
    expect(w.find('.stick-rim').exists()).toBe(false)
  })

  it('rides by transform alone, repaints the streak only in steps, and stops where it rested', () => {
    let frame: FrameRequestCallback = () => {}
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => { frame = f; return 1 })
    vi.stubGlobal('cancelAnimationFrame', () => { frame = () => {} })
    const hand = document.createElement('div')
    const streak = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    const paints = vi.spyOn(streak, 'setAttribute')
    const t0 = performance.now()
    const stop = rideInfinity(hand, streak)
    const seen = new Set<string>()
    for (let t = 0; t < INF_MS; t += 1000 / 60) { frame(t0 + t); seen.add(hand.style.transform) }
    expect(seen.size).toBeGreaterThan(120)
    expect(paints.mock.calls.length).toBeLessThanOrEqual(INF_SAMPLES / 2 + 1)
    stop()
    expect(hand.style.transform).toBe('')
    expect(Number(streak.getAttribute('stroke-dashoffset'))).toBe(INFINITY.dashRest)
    // Reduced motion: never started.
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    frame = () => { throw new Error('moved') }
    rideInfinity(hand, streak)
    expect(hand.style.transform).toBe('')
    vi.unstubAllGlobals()
  })

  it('shows a hold as a standing timer ring, and a tap never does', () => {
    const hold = classes(mount(InputGlyph, { props: { kind: 'finger', mode: 'hold' } }))
    const tap = classes(mount(InputGlyph, { props: { kind: 'finger', mode: 'tap' } }))
    for (const c of ['hold-track', 'hold-arc', 'hold-tick']) {
      expect(hold).toContain(c)
      expect(tap).not.toContain(c)
    }
    expect(hold).toContain('hold-press')
    expect(tap).toContain('ripple')
    expect(hold).not.toContain('ripple')
  })

  it('does the same for the mouse: hold to charge vs click to shoot', () => {
    const hold = classes(mount(InputGlyph, { props: { kind: 'mouse', button: 'left', hold: true } }))
    const click = classes(mount(InputGlyph, { props: { kind: 'mouse', button: 'left', click: true } }))
    for (const c of ['hold-arc', 'hold-tick']) {
      expect(hold).toContain(c)
      expect(click).not.toContain(c)
    }
    expect(click).toContain('m-ripple')
  })

  it('draws a finger that taps or holds, never one swaying left and right: dragging is the ∞\'s', () => {
    for (const mode of ['tap', 'hold'] as const) {
      const c = classes(mount(InputGlyph, { props: { kind: 'finger', mode } }))
      expect(c, mode).not.toContain('sway')
      expect(c, mode).not.toContain('arrow')
    }
    // The desktop camera keeps its swaying mouse, captured or dragged.
    for (const props of [{ button: 'none', move: true }, { button: 'left', drag: true }] as const) {
      const c = classes(mount(InputGlyph, { props: { kind: 'mouse', ...props } }))
      expect(c).toContain('sway')
      expect(c).toContain('arrow')
    }
  })

  it('still draws the old joystick for any caller that asks for it', () => {
    expect(mount(InputGlyph, { props: { kind: 'joystick' } }).find('.stick-knob').exists()).toBe(true)
  })

  it('never animates the standing ring', () => {
    // No CSS engine in jsdom: the contract is read off the stylesheet itself.
    const src = readFileSync(resolve(__dirname, '../../src/components/hud/InputGlyph.vue'), 'utf8').replace(/\r\n/g, '\n')
    const rule = (sel: string) => src.match(new RegExp(`\\n${sel.replace('.', '\\.')}\\n((?:  .*\\n)+)`))?.[1] ?? ''
    for (const sel of ['.hold-arc', '.hold-edge', '.hold-tick', '.hold-track']) {
      expect(rule(sel), sel).not.toMatch(/animation/)
    }
  })
})

/**
 * ─── The mouse must say WHICH button ────────────────────────────────────────
 *
 * The developer read the old left-button glyph as the right one, and its
 * click as a middle click: the lit half pulsed to a near white, the hold
 * ring's full three quarters hugged the right side with its gap over the lit
 * button, and the ripple was centred on the seam, over the wheel (70, 30).
 */
describe('the mouse says which button, and click or hold', () => {
  /** Every x a path visits (its M/L/A end points and H targets). */
  const pathXs = (d: string): number[] => {
    const out: number[] = []
    for (const m of d.matchAll(/([MLAHVZ])([^MLAHVZ]*)/g)) {
      const n = m[2]!.trim().split(/[ ,]+/).filter(Boolean).map(Number)
      if (m[1] === 'M' || m[1] === 'L') out.push(n[0]!)
      else if (m[1] === 'A') out.push(n[5]!)
      else if (m[1] === 'H') out.push(n[0]!)
    }
    return out
  }
  const glyph = (props: Record<string, unknown>) => mount(InputGlyph, { props: { kind: 'mouse', ...props } })
  const other = { left: 'right', right: 'left' } as const

  it.each(['left', 'right'] as const)('%s: the lit face is on the %s, the other one and the wheel stay neutral', (side) => {
    for (const mode of [{ click: true }, { hold: true }]) {
      const w = glyph({ button: side, ...mode })
      const hot = w.findAll('path.hot')
      expect(hot).toHaveLength(1)
      expect(hot[0]!.attributes('data-button')).toBe(side)
      expect(hot[0]!.attributes('d')).toBe(MOUSE_BUTTONS[side].d)
      // Every point of the lit face lies on its side of the seam (x 70).
      for (const x of pathXs(MOUSE_BUTTONS[side].d)) {
        if (side === 'left') expect(x).toBeLessThanOrEqual(70)
        else expect(x).toBeGreaterThanOrEqual(70)
      }
      expect(pathXs(MOUSE_BUTTONS[side].d).some(x => side === 'left' ? x < 50 : x > 90)).toBe(true)
      // The other face is plain body, and the wheel is never lit.
      expect(w.find(`path[data-button="${other[side]}"]`).classes()).toEqual(['btn'])
      expect(w.find('.wheel').classes()).not.toContain('hot')
      expect(w.find('.glyph').attributes('data-lit')).toBe(side)
    }
  })

  it.each(['left', 'right'] as const)('%s: the press ripple starts at that button\'s own centre, off the seam and the wheel', (side) => {
    for (const mode of [{ click: true }, { hold: true }]) {
      const c = glyph({ button: side, ...mode }).find('.m-ripple circle')
      const cx = Number(c.attributes('cx'))
      const cy = Number(c.attributes('cy'))
      expect(onMouseButton(side, cx, cy)).toBe(true)
      expect(onMouseButton(other[side], cx, cy)).toBe(false)
      // Clear of the wheel (x 67.5–72.5) by more than its own radius at rest.
      expect(Math.abs(cx - 70)).toBeGreaterThan(10)
      // …and it is the face's centre, well inside it.
      expect(onMouseButton(side, cx + (side === 'left' ? -10 : 10), cy)).toBe(true)
      expect(onMouseButton(side, cx, cy - 12)).toBe(true)
      expect(onMouseButton(side, cx, cy + 12)).toBe(true)
    }
    // The old origin sat on the seam (70, 30): a hair to either side of it
    // is already the other button.
    expect(onMouseButton('left', 71, 30)).toBe(false)
    expect(onMouseButton('right', 69, 30)).toBe(false)
  })

  it.each(['left', 'right'] as const)('%s click: marks fly off that button\'s outer corner, outside the mouse', (side) => {
    const w = glyph({ button: side, click: true })
    expect(w.find('.m-marks path').attributes('d')).toBe(MOUSE_BUTTONS[side].marks)
    const pts = [...MOUSE_BUTTONS[side].marks.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map(m => [Number(m[1]), Number(m[2])] as const)
    expect(pts).toHaveLength(6)
    for (const [x, y] of pts) {
      if (side === 'left') expect(x).toBeLessThan(70)
      else expect(x).toBeGreaterThan(70)
      // Beyond the body's rounded top (r 29 round (70, 41), outline 2).
      expect(Math.hypot(x - 70, y - 41)).toBeGreaterThan(31)
      expect(y).toBeLessThan(41)
    }
  })

  it('a hold shows the ring, the glow and the stopwatch tick, and no click marks; a click no ring', () => {
    for (const side of ['left', 'right'] as const) {
      const hold = glyph({ button: side, hold: true })
      const click = glyph({ button: side, click: true })
      expect(hold.find('.glyph').classes()).toContain('m-hold')
      expect(click.find('.glyph').classes()).toContain('m-click')
      for (const sel of ['.m-fill', '.m-glow', '.hold-track', '.hold-tick']) {
        expect(hold.find(sel).exists(), sel).toBe(true)
        expect(click.find(sel).exists(), sel).toBe(false)
      }
      expect(hold.find('.m-marks').exists()).toBe(false)
      expect(click.find('.m-marks').exists()).toBe(true)
    }
  })

  it('moving the captured mouse lights no button: no fill, no ripple, no ring, just the sway', () => {
    const w = glyph({ button: 'none', move: true })
    expect(w.find('.glyph').attributes('data-lit')).toBe('none')
    expect(w.findAll('path.hot')).toHaveLength(0)
    expect(w.findAll('path.btn')).toHaveLength(2)
    for (const sel of ['.m-ripple', '.m-marks', '.m-fill', '.well']) expect(w.find(sel).exists(), sel).toBe(false)
    expect(w.find('.sway').exists()).toBe(true)
    // Even with a button prop left over, `move` wins.
    expect(glyph({ button: 'left', move: true }).findAll('path.hot')).toHaveLength(0)
  })

  it('the lit colour holds: no pulse toward white, a press only darkens it; the stylesheet agrees', () => {
    const src = readFileSync(resolve(__dirname, '../../src/components/hud/InputGlyph.vue'), 'utf8').replace(/\r\n/g, '\n')
    expect(src).not.toMatch(/hot-pulse/)
    expect(src).not.toMatch(/#fff3a8/i)
    // The top-level .hot rule is not animated…
    const hot = src.match(/\n\.hot\n((?:  .*\n)+)/)?.[1] ?? ''
    expect(hot).toMatch(/fill: #f7b52c/)
    expect(hot).not.toMatch(/animation/)
    // …and the press keyframes only move between the lit gold and its darker press.
    for (const name of ['m-click', 'm-hold']) {
      const kf = src.match(new RegExp(`@keyframes ${name}\\n((?:  .*\\n)+)`))?.[1] ?? ''
      expect(kf, name).toMatch(/translateY\(2\.68%\)/)
      expect(kf, name).not.toMatch(/fill/)
    }
    // (3 of the drawing's 112 units, under the seam line; the darker face fades in over it)
    expect(Math.abs(2.68 - (MOUSE_PRESS / 112) * 100)).toBeLessThan(0.01)
    expect(src.match(/\n\.hot-dark\n((?:  .*\n)+)/)?.[1]).toMatch(/fill: #d8881c/)
    // At rest (reduced motion, or a weak device after its five seconds) the
    // plain style shows: a hold keeps the button down inside the standing ring.
    const hold = src.match(/\n\.m-hold\n((?:  .*\n)+)/)?.[1] ?? ''
    expect(hold).toMatch(/\.m-press\n\s+transform: translateY\(2\.68%\)/)
    expect(hold).toMatch(/\.m-dark\n\s+opacity: 1/)
    expect(hold).not.toMatch(/\.m-stand\n\s+opacity: 0/)
    expect(src).toMatch(/\n\.m-click\n(?:  .*\n)*?  \.m-ripple\n\s+transform: scale\(0\.9\)\n\s+opacity: 0\.8/)
  })

  it('reduced motion stills the mouse\'s press cycles too, at the weight they are set with', () => {
    // The cycles are set under `.m-click` / `.m-hold` (two classes); a flat
    // `.hot { animation: none }` loses to them, and the pause legend kept
    // clicking and holding with reduced motion on.
    const src = readFileSync(resolve(__dirname, '../../src/components/hud/InputGlyph.vue'), 'utf8').replace(/\r\n/g, '\n')
    const at = src.indexOf('@media (prefers-reduced-motion: reduce)')
    const before = src.slice(0, at)
    const reduced = src.slice(at)
    const stilled = reduced.match(/\n  \.m-click, \.m-hold\n    ([^\n]+)\n      animation: none/)?.[1]?.split(', ') ?? []
    for (const mode of ['m-click', 'm-hold']) {
      const block = '\n' + (before.match(new RegExp(`\\n\\.${mode}\\n((?:  .*\\n)+)`))?.[1] ?? '')
      const animated = [...block.matchAll(/\n  (\.[^\n]+)\n(?:    (?!animation)[^\n]+\n)*    animation: /g)].flatMap(m => m[1]!.split(', '))
      expect(animated.length, mode).toBeGreaterThan(0)
      for (const sel of animated) expect(stilled, `${mode} ${sel}`).toContain(sel)
    }
  })
})

describe('where the lessons and the controls panel draw it', () => {
  const i18n = () => createI18n({ legacy: false, locale: 'en', fallbackLocale: 'en', messages: { en } })
  const panel = (d: 'touch' | 'mouse') => { device.value = d; return mount(ControlsPanel, { global: { plugins: [i18n()] } }) }
  const button = (id: 'aim' | 'fire') => { device.value = 'touch'; (now as unknown as { value: string }).value = id; return mount(FireButton, { global: { plugins: [i18n()] } }) }
  const lesson = (d: 'touch' | 'mouse', id: 'aim' | 'fire' | 'guard' | 'return') => { device.value = d; (now as unknown as { value: string }).value = id; return mount(BattleLesson, { global: { plugins: [i18n()], stubs: { Transition: false } } }) }
  const kinds = (w: { findAllComponents: (c: typeof InputGlyph) => { props: () => { kind: string } }[] }) => w.findAllComponents(InputGlyph).map(g => g.props().kind)

  it('a finger: ∞ to aim, a tap on the cannon\'s button to fire, a tap on the shot that comes', () => {
    expect(kinds(lesson('touch', 'aim'))).toEqual(['infinity'])
    // (On the button itself, and nowhere else.)
    expect(kinds(lesson('touch', 'fire'))).toEqual([])
    expect(kinds(button('fire'))).toEqual(['finger'])
    expect(kinds(button('aim'))).toEqual([])
    expect(button('fire').attributes('aria-label')).toBe(en.lesson.fire)
    expect(button('aim').attributes('aria-label')).toBe(en.pause.label.fire)
    expect(button('aim').text(), 'a cannon, no word').toBe('')
    for (const id of ['guard', 'return'] as const) {
      const on = lesson('touch', id)
      expect(kinds(on)).toEqual(['finger'])
      expect(on.find('.on-shot .glyph').exists()).toBe(true)
    }
  })

  it('a mouse: moved to aim (no button lit), clicked left to fire', () => {
    const aim = lesson('mouse', 'aim')
    expect(aim.find('.sway').exists()).toBe(true)
    expect(aim.find('.glyph').attributes('data-lit')).toBe('none')
    const fire = lesson('mouse', 'fire').find('.glyph')
    expect(fire.attributes('data-lit')).toBe('left')
    expect(fire.classes()).toContain('m-click')
  })

  it('the space bar beside the mouse is drawn, inside its key and inside the glyph, and the card holds the glyph', () => {
    const w = lesson('mouse', 'fire'), key = w.find('.m-key')
    expect(key.find('text').exists()).toBe(false)
    const bar = key.find('.spacebar'), [x, wide] = ['x', 'width'].map(a => Number(bar.attributes(a)))
    const right = Math.max(...[...key.find('.cap').attributes('d')!.matchAll(/H([\d.]+)/g)].map(m => Number(m[1])))
    expect(x).toBeGreaterThan(10)
    expect(x! + wide!).toBeLessThan(right - 10)
    const [vx, , vw] = w.find('.m-press').attributes('viewBox')!.split(' ').map(Number)
    expect(134 + right).toBeLessThanOrEqual(vx! + vw!)
    // (jsdom lays nothing out: a grid row without a floor of 0 grows with the glyph, and the key stuck out of the card.)
    expect(readFileSync(resolve('src/components/battle/BattleLesson.vue'), 'utf8')).toMatch(/grid-template: minmax\(0, 1fr\) \/ minmax\(0, 1fr\)/)
  })

  it('a lesson shows no word, but says one to who cannot see it', () => {
    for (const id of ['aim', 'guard', 'return'] as const) {
      const w = lesson('touch', id)
      expect(w.text()).toBe('')
      expect(w.find('[role=img]').attributes('aria-label')).toBe(en.lesson[id])
    }
  })

  it('the controls panel draws the same glyphs, each with its name; keys for the mouse too', () => {
    expect(kinds(panel('touch'))).toEqual(['infinity', 'finger'])
    expect(panel('touch').find('.trigger .game-icon').exists(), 'a small copy of the button').toBe(true)
    const m = panel('mouse')
    expect(kinds(m)).toEqual(['mouse', 'wasd', 'mouse', 'key', 'mouse', 'key'])
    expect(m.findAll('.name').map(n => n.text())).toEqual([en.pause.label.aim, en.pause.label.fire, en.pause.label.guard])
  })
})
