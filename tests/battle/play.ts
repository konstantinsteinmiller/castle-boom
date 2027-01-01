import { Chunk } from '@/game/battle/chunks'
import { collide } from '@/game/battle/collide'
import { FALLS_AT, LANDS, NERVE, ROOF_LANDS, SHOTS, SPREAD, stopsFor } from '@/game/battle/rules'
import type { Cell } from '@/game/battle/structure'
import { castleOf } from '@/game/battle/building'
import type { CastlePlan } from '@/game/data/castles'
import { statOf, strengthOf, type Levels } from '@/game/data/upgrades'
import { mulberry32 } from '@/game/world/rng'

export interface Played { won: boolean; volleys: number; fort01: number; broken: number }

/** A battle without pictures: the same walls, a player who aims about as well as `skill` (0..1) says. */
export const playOut = (plan: CastlePlan, levels: Levels, skill: number, seed: number): Played => {
  const rng = mulberry32(seed)
  const s = castleOf(plan)
  const balls = statOf('balls', levels.balls)
  const power = statOf('powder', levels.powder), reach = statOf('shell', levels.shell)
  const max = strengthOf(levels), guard = statOf('guard', levels.guard)
  let fort = max, volleys = 0, empty = 0
  let posts = plan.shooters.map(p => ({ kind: p.kind, c: s.topOf(p.i, p.j)!, nerve: NERVE, hurt: false }))
  const settle = (): void => {
    for (let round = 0; round < 60; round++) {
      const pieces = s.loosen().map(p => new Chunk(s, p, null, rng()))
      const over = s.overloaded()
      for (const c of over) s.remove(c, 'gone')
      if (!pieces.length && !over.length) return
      for (let t = 0; t < 400 && pieces.some(p => !p.done); t++) {
        for (const p of pieces) if (!p.done) for (const b of p.step(1 / 40)) if (b.onto) s.hurt(b.onto, plan.hp * LANDS * (b.cell.cap ? ROOF_LANDS : 1))
        collide(pieces)
      }
    }
  }
  while (volleys < 60) {
    volleys++
    // At a shooter, or low at a tall tower
    const there = () => posts.filter(p => p.nerve > 0 && p.c.state === 'stands')
    for (const p of posts) p.hurt = false
    const alive = there().map(p => p.c)
    const front = s.cells.filter(c => c.state === 'stands' && c.k < 4).sort((a, b) => s.loadOn(b) - s.loadOn(a))
    const at = alive.length && rng() < 0.35 + 0.3 * skill ? alive[0]! : front[Math.floor(rng() * front.length * (1 - 0.8 * skill))]!
    const off = 5 * (1 - skill)
    const x = s.cx(at) + (rng() - 0.5) * off, y = Math.max(1, s.cy(at) + (rng() - 0.5) * off)
    // (What they shoot down of it: see `BattleMode.pickStops`.)
    const stopped = there().length && (plan.n > 1 || volleys > 1) ? stopsFor(balls, rng(), rng()) : 0
    for (let k = stopped; k < balls; k++) {
      const d = SPREAD[k]!
      const h = s.strike(x + d[0]!, y + d[1]! + 1.5, 20, x + d[0]!, Math.max(0.6, y + d[1]! - 1.5), -20)
      if (h) { s.blast(h.x, h.y, h.z, power, reach); settle(); for (const p of there()) if (Math.hypot(s.cx(p.c) - h.x, s.cy(p.c) + 3 - h.y, s.cz(p.c) - h.z) < reach + 1.4) { p.nerve--; p.hurt = true } }
    }
    if (s.share <= FALLS_AT) return { won: true, volleys, fort01: fort / max, broken: 1 }
    const shots = there().filter(p => !p.hurt)
    if (!there().length && empty++ > 0) {
      empty = 0
      posts = plan.shooters.slice(0, 2).map(p => ({ kind: p.kind, c: s.cells.filter(c => c.state === 'stands').sort((a, b) => b.k - a.k)[0]!, nerve: NERVE, hurt: false }))
    }
    // Wave by wave: every small gun has one ball in each
    for (let w = 0; w < shots.length; w += plan.together) {
      let flak = Array.from({ length: guard }).filter(() => rng() < 0.45 + 0.5 * skill).length
      for (const p of shots.slice(w, w + plan.together)) {
        const how = SHOTS[p.kind]
        if (flak >= how.hits) { flak -= how.hits; continue }
        fort -= plan.bite * (how.bite + how.after)
      }
    }
    if (fort <= 0) return { won: false, volleys, fort01: 0, broken: (1 - s.share) / (1 - FALLS_AT) }
  }
  return { won: false, volleys, fort01: fort / max, broken: 0 }
}
