import { cx, cz, type Step, cellOf } from './cryo-nav'
import type { Ctx, Task } from '../ctx'
import { BotStuck } from '../ctx'
import { slideFrom, WAYS, type SlideIceFeature, type Way } from '../../sim/stages/slideIce'

/** The first push of the shortest way from plate `k` to the far stairs. */
const nextPush = (c: Ctx, k: number): Way | null => {
  const map = c.m.map
  const g = map.terrain!.slideGoal!
  const goal = g[1] * map.w + g[0]
  const first = new Map<number, Way>()
  const q = [k]
  for (let n = 0; n < q.length; n++) {
    for (const w of WAYS) {
      const s = slideFrom(map, q[n]!, w[0], w[1])
      if (s.to === k || first.has(s.to)) continue
      first.set(s.to, q[n] === k ? w : first.get(q[n]!)!)
      if (s.to === goal) return first.get(goal)!
      if (!s.out) q.push(s.to)
    }
  }
  return null
}

/** The slide puzzle: onto the ice, then push by push to the far stairs. */
export function* hopSlide(c: Ctx, step: Step): Task {
  const f = (c.m.climb as unknown as { features: object[] }).features.find((x): x is SlideIceFeature => 'gliding' in x)!
  const slide = c.m.map.terrain!.slide!
  const W = c.m.map.w
  const end = c.m.time + 60
  while (c.m.time < end) {
    const here = cellOf(c)
    if (f.gliding || !c.p.ground) { c.stop(); yield; continue }
    if (!slide[here]) {
      if (here !== step.from) break // Off the ice again.
      c.face(cx(c, step.to), cz(c, step.to))
      c.steer(cx(c, step.to), cz(c, step.to))
      yield
      continue
    }
    const w = nextPush(c, here)
    if (!w) throw new BotStuck(`slide puzzle: no way out from ${here % W},${Math.floor(here / W)}`)
    const to = here + w[1] * W + w[0]
    c.face(cx(c, to), cz(c, to))
    c.steer(cx(c, to), cz(c, to))
    yield
  }
  c.stop()
  c.log(`slide puzzle: out at ${cellOf(c) % W},${Math.floor(cellOf(c) / W)}`)
}
