// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import figures from '@/utils/loaderGame/figures.json'
import { mix, readFigure, rows, spin, tipOf, type FigureData, type FigureName } from '@/utils/loaderGame/figures'
import { advance, newFight, press, release, type Fight } from '@/utils/loaderGame/fight'
import { AUTO, CHARGE, MACHINES, bindInput, machineAt } from '@/utils/loaderGame/logic'
import { AIM, BOLTS, DYING, FEET, FLY, LINE, MUZZLE, VIEW, WIDE, boltAt, breath, cameraAt, heroAt, machineMove, project, shotAt } from '@/utils/loaderGame/stage'
import { mountLoaderGame, isRunning } from '@/utils/loaderGame/index'

// ─── The loading mini-game (#Mini1, #262, utils/loaderGame) ─────────────────

const of = (n: FigureName) => readFigure((figures as unknown as Record<FigureName, FigureData>)[n])
const run = (f: Fight, s: number, d = 1 / 60, each?: () => void): void => { for (let t = 0; t < s - 1e-9; t += d) { advance(f, d); each?.() } }
const tap = (f: Fight): void => { press(f); release(f, true) }

describe('the fight', () => {
  it('rotor drone, hard hat, hornet, mole, guardroid, crate golem, then round again, tougher', () => {
    expect([...Array(12).keys()].map(n => machineAt(n).kind)).toEqual([...MACHINES, ...MACHINES])
    for (let n = 0; n < 6; n++) {
      if (n) expect(machineAt(n).hp).toBeGreaterThan(machineAt(n - 1).hp)
      expect(machineAt(n + 6).hp).toBeGreaterThan(machineAt(n).hp)
    }
  })

  it('a tap is one shot and one point; held and let go, a charged one: three points, half as fast again', () => {
    const f = newFight(5)
    const { hp } = f
    tap(f); run(f, 0.4)
    expect(f.hp).toBe(hp - 1)
    press(f); run(f, CHARGE + 0.05); release(f, true); run(f, 0.4)
    expect(f.hp).toBe(hp - 4)
    expect(FLY[1]).toBeCloseTo(FLY[0] / 1.5)
  })

  it('quick taps are all fired, one after the other', () => {
    const f = newFight(5)
    const { hp } = f
    for (let i = 0; i < 4; i++) tap(f)
    run(f, 0.9)
    expect(f.hp).toBe(hp - 4)
  })

  it('a dropped charge fires nothing', () => {
    const f = newFight(5)
    press(f); run(f, 0.6); release(f, false); run(f, 0.6)
    expect([f.hp, f.shots.length, f.up]).toEqual([machineAt(5).hp, 0, 0])
  })

  it('a dead machine makes room for the next one; a shot that finds nobody does nothing', () => {
    const f = newFight(0)
    for (let i = 0; i < 4; i++) tap(f)
    run(f, 0.1 + 0.11 * 3 + 0.3)
    expect(f.hp).toBeLessThanOrEqual(0)
    run(f, DYING + 0.05)
    expect([f.n, f.kind, f.hp]).toEqual([1, 'hardhat', machineAt(1).hp])
  })

  // Owner, 2026-12-16: left alone, Flux plays by himself.
  it('left alone he charges and fires by himself, machine after machine', () => {
    const f = newFight(0)
    run(f, AUTO - 0.05)
    expect(f.hold).toBe(-1)
    run(f, 0.1)
    expect([f.hold > 0, f.own]).toEqual([true, true])
    run(f, 20)
    expect(f.n).toBeGreaterThan(2)
  })

  it('a press takes over from his own charge and starts the wait over', () => {
    const f = newFight(0)
    run(f, AUTO + 0.1)
    tap(f); run(f, 0.4)
    expect(f.hp).toBe(machineAt(0).hp - 1)
    run(f, AUTO - 0.6)
    expect(f.hold).toBe(-1)
  })
})

describe('the figures', () => {
  it.each(['hero', ...MACHINES] as FigureName[])('%s: whole, posed, small enough for its shader', (n) => {
    const f = of(n)
    expect(f.poses).toHaveLength(n === 'hero' ? 7 : 3)
    expect(f.count / 3).toBeGreaterThan(900)
    expect(f.bones).toBeLessThanOrEqual(25)
    expect(f.corners.every(Number.isFinite)).toBe(true)
  })

  // Owner, 2026-12-29: the crate golem's lid stood open in the game, but was sewn to his box in here.
  it('no triangle of the golem is stretched from one of his parts to another: his lid is open', () => {
    const { corners: c, poses, bones } = of('golem'), m = rows(poses[1]!, new Float32Array(bones * 12))
    const by = (b: number, o: number): number[] => [0, 1, 2].map(r => m[b * 12 + r * 4 + 3]! + [0, 1, 2].reduce((t, k) => t + m[b * 12 + r * 4 + k]! * c[o + k]!, 0))
    let torn = 0
    for (let o = 0; o < c.length; o += 45) {
      // (A corner two parts share, at the hinge: there it is the same place for both.)
      const own = [o, o + 15, o + 30]
      if (own.some(a => own.some((b) => { const p = by(c[a + 9]!, a), q = by(c[b + 9]!, a); return Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!) > 0.05 }))) torn++
    }
    expect(torn).toBe(0)
  })

  it('the cannon\'s mouth is where the shots start', () => {
    const f = of('hero')
    const at = tipOf(rows(f.poses[AIM]!, new Float32Array(f.bones * 12)), f.tip!)
    at.forEach((v, i) => expect(v).toBeCloseTo(MUZZLE[i]!, 1.5))
  })
})

/** Every corner (and its ink) of a figure as the picture shows it: does it stay inside? */
const outside = (n: FigureName, m: Float32Array, at: { x: number, y?: number, size?: number, lean?: number }, eye: [number, number]): string | null => {
  const { corners } = of2(n)
  const W = VIEW * WIDE / 2, lo = -FEET * VIEW, hi = lo + VIEW, c = Math.cos(at.lean ?? 0), s = Math.sin(at.lean ?? 0), size = at.size ?? 1
  for (let o = 0; o < corners.length; o += 15 * 7) {
    const q = [0, 0, 0]
    const b = corners[o + 9]! * 12
    for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) q[r]! += m[b + r * 4 + k]! * (k < 3 ? corners[o + k]! + corners[o + 6 + k]! * LINE : 1)
    const x = q[0]! * size, y = q[1]! * size
    const [px, py] = project(x * c - y * s + at.x, x * s + y * c + (at.y ?? 0), q[2]! * size, ...eye)
    if (Math.abs(px) > W || py < lo || py > hi) return `${n} at ${px.toFixed(2)}, ${py.toFixed(2)}`
  }
  return null
}
const kept = new Map<FigureName, ReturnType<typeof of>>()
const of2 = (n: FigureName) => { let f = kept.get(n); if (!f) kept.set(n, f = of(n)); return f }

describe('nothing ever leaves the picture', () => {
  it.each(MACHINES.map((k, n) => [k, n] as const))('%s: shot at, charged at, thrown back, blown up', (kind, n) => {
    const hero = of2('hero'), them = of2(kind)
    const pose = new Float32Array(hero.poses[0]!), still = new Float32Array(pose.length), m1 = new Float32Array(hero.bones * 12), m2 = new Float32Array(them.bones * 12), at = new Float32Array(them.poses[0]!.length)
    const f = newFight(n)
    // (Each at another moment of the camera's sway)
    f.t = n * 1.7; f.bornAt = f.t
    const W = VIEW * WIDE / 2, top = VIEW * (1 - FEET), d = 1 / 60
    const wrong: string[] = []
    let i = 0
    while (f.n === n && i < 60 * 14) {
      const k = i++ % 75
      if (k === 10 || k === 20) tap(f)
      if (k === 30) press(f)
      if (k === 65) release(f, true)
      advance(f, d)
      const h = heroAt(f), [a, b, u] = breath(f.t)
      mix(pose, h.pose < 0 ? mix(hero.poses[a]!, hero.poses[b]!, u, still) : hero.poses[h.pose]!, 1 - Math.exp(-d * h.rate), pose)
      if (i % 3) continue
      const move = machineMove(f), eye = cameraAt(f, move.back, false)
      // (The farthest the camera sways, now to one side, now to the other)
      eye[0] += (i % 2 ? 1 : -1) * 0.05
      const [c, e, v] = breath(f.t + 0.67)
      rows(mix(them.poses[c]!, them.poses[e]!, v, at), m2)
      them.spins.forEach(s => spin(m2, s, f.t * 8))
      for (const w of [outside('hero', rows(pose, m1), { x: h.x }, eye), outside(kind, m2, move, eye)]) if (w) wrong.push(`${w} (${f.t.toFixed(2)} s)`)
      for (const s of f.shots) { const p = shotAt(f, s, ...eye); if (p.x + 0.17 * p.alpha > W || p.y + 0.17 > top) wrong.push(`shot at ${p.x.toFixed(2)}`) }
      if (f.hp <= 0) for (let j = 0; j < BOLTS; j++) { const p = boltAt(f, j, f.t - f.deadAt); if (Math.abs(p.x) + p.r * 1.4 > W || p.y + p.r * 1.4 > top || p.y - p.r * 1.4 < -FEET * VIEW) wrong.push(`bolt at ${p.x.toFixed(2)}, ${p.y.toFixed(2)}`) }
    }
    expect([...new Set(wrong)].slice(0, 6)).toEqual([])
    expect(f.n).toBe(n + 1)
  })
})

describe('the input: anywhere in the window, one press at a time', () => {
  let undo = (): void => {}
  const heard: string[] = []
  const start = (): HTMLElement => {
    const place = document.createElement('div')
    document.body.appendChild(place)
    heard.length = 0
    undo = bindInput(window, () => place, () => heard.push('down'), s => heard.push(s ? 'shoot' : 'drop'))
    return place
  }
  afterEach(() => { undo(); document.body.innerHTML = '' })
  const pe = (type: string, o: Record<string, unknown> = {}): Event => Object.assign(new Event(type, { bubbles: true, cancelable: true }), { pointerId: 1, button: 0, ...o })
  const on = (e: Event, el: EventTarget = document.body): Event => { el.dispatchEvent(e); return e }

  it('a button still gets its click, even one that swallows its events; only the place itself is prevented', () => {
    const place = start()
    const btn = document.createElement('button')
    let clicks = 0
    btn.addEventListener('pointerdown', e => e.stopPropagation())
    btn.addEventListener('click', () => clicks++)
    document.body.appendChild(btn)
    expect(on(pe('pointerdown'), btn).defaultPrevented).toBe(false)
    on(pe('pointerup'), btn); btn.click()
    expect([clicks, heard]).toEqual([1, ['down', 'shoot']])
    expect(on(pe('pointerdown'), place).defaultPrevented).toBe(true)
    on(pe('pointerup'), place)
    // (A press sent to the window itself, as some portals' frames do, is a press too.)
    on(pe('pointerdown'), window)
    expect(heard).toHaveLength(5)
  })

  it('a held key is one charge; a shortcut is none', () => {
    start()
    const key = (type: string, o: object = {}): Event => on(new KeyboardEvent(type, { key: 'a', ...o }), window)
    key('keydown'); key('keydown', { repeat: true }); key('keydown', { repeat: true }); key('keyup')
    key('keydown', { ctrlKey: true }); key('keyup')
    expect(heard).toEqual(['down', 'shoot'])
  })

  it('a second finger neither fires nor breaks the charge; a scroll is held off only while it is held', () => {
    start()
    on(pe('pointerdown', { pointerId: 8 })); on(pe('pointerdown', { pointerId: 9 })); on(pe('pointerup', { pointerId: 9 }))
    expect(heard).toEqual(['down'])
    expect(on(new Event('touchmove', { cancelable: true, bubbles: true })).defaultPrevented).toBe(true)
    on(new Event('mousedown', { bubbles: true })); on(new Event('mouseup', { bubbles: true }))
    on(pe('pointerup', { pointerId: 8 }))
    expect(heard).toEqual(['down', 'shoot'])
    expect(on(new Event('touchmove', { cancelable: true, bubbles: true })).defaultPrevented).toBe(false)
  })

  it('a cancelled press or a lost focus drops the charge; a right click is none', () => {
    start()
    on(pe('pointerdown')); on(pe('pointercancel')); on(pe('pointerup'))
    on(pe('pointerdown')); on(new Event('blur'), window); on(pe('pointerup'))
    on(pe('pointerdown', { button: 2 })); on(pe('pointerup', { button: 2 }))
    expect(heard).toEqual(['down', 'drop', 'down', 'drop'])
  })

  it('its removal takes every listener with it', () => {
    const add = vi.spyOn(window, 'addEventListener'), rem = vi.spyOn(window, 'removeEventListener')
    start(); undo()
    expect(rem.mock.calls).toEqual(add.mock.calls)
    add.mockRestore(); rem.mockRestore()
  })
})

describe('who gets it', () => {
  afterEach(() => { vi.unstubAllGlobals(); document.documentElement.className = ''; document.body.innerHTML = '' })

  it.each([['two cores', { hardwareConcurrency: 2 }], ['2 GB', { hardwareConcurrency: 8, deviceMemory: 2 }]])('a weak device (%s) gets nothing: no canvas, its place folded away, at once', (_, nav) => {
    vi.stubGlobal('navigator', nav)
    const host = document.body.appendChild(document.createElement('div'))
    mountLoaderGame(host)
    expect([host.childElementCount, isRunning(), document.documentElement.classList.contains('no-play')]).toEqual([0, false, true])
  })

  it('no graphics chip (no context to be had): the same, and nothing on the loading screen starts to move', async () => {
    vi.stubGlobal('navigator', { hardwareConcurrency: 8 })
    const none = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const host = document.body.appendChild(document.createElement('div'))
    mountLoaderGame(host)
    await vi.waitFor(() => expect(document.documentElement.classList.contains('no-play')).toBe(true))
    expect([host.childElementCount, isRunning(), document.documentElement.classList.contains('lively')]).toEqual([0, false, false])
    none.mockRestore()
  })
})
