// @vitest-environment jsdom
// What weak devices get instead: smaller castles, few shooters, big bricks, thin figures.
import { readFileSync, statSync } from 'node:fs'
import { beforeAll, describe, expect, it, vi } from 'vitest'
vi.mock('@/game/engine/renderer', async () => (await import('./headless')).fakeRenderer())
import { fakeCanvas } from './headless'
import { FEW_SHOOTERS, castlePlan, type CastlePlan } from '@/game/data/castles'
import { payFor } from '@/game/data/pay'
import { UPGRADES, noLevels, upgradePrice } from '@/game/data/upgrades'
import { Building, castleOf, lookOf, type AnyPart } from '@/game/battle/building'
import { PARTS, models, part, type PartId } from '@/game/battle/kit'
import { readFigure } from '@/game/battle/rig'
import { DIFFICULTIES, type Difficulties } from '@/utils/enums'
import { playOut } from './play'

const small = (n: number, d: Difficulties = 'medium', lost = 0) => castlePlan(n, lost, d, true)
const tris = (p: CastlePlan, lean: boolean): number => {
  const need = new Map<AnyPart, number>()
  Building.need(castleOf(p), lookOf(p), need, lean)
  return [...need].filter(([id]) => id !== 'banner' && !id.startsWith('room')).reduce((a, [id, k]) => a + k * part(id as PartId, lean).getIndex()!.count / 3, 0)
}

beforeAll(() => { fakeCanvas(); models.painted = true })

describe('small castles', () => {
  it('stand by themselves and hardly grow; the first five are the same ones', () => {
    for (let n = 1; n <= 60; n++) {
      const p = small(n), s = castleOf(p)
      expect(s.loosen(), `castle ${n}`).toHaveLength(0)
      expect(s.overloaded(), `castle ${n}`).toHaveLength(0)
      // (The first five are the same everywhere.)
      if (n <= 5) expect(p.heights).toEqual(castlePlan(n).heights)
      expect(s.cells.length, `castle ${n}`).toBeLessThanOrEqual(n <= 5 ? 100 : 80)
      expect(s.cells.length, `castle ${n}`).toBeGreaterThan(30)
      expect(s.caps, `castle ${n}`).toHaveLength(p.roofs.length)
      expect(s.topOf(...p.king), `castle ${n}`).toBeTruthy()
    }
  })
  it('no more than four people on one, the king among them, and all three magics from the third on', () => {
    for (const d of DIFFICULTIES) for (let n = 1; n <= 40; n++) {
      const { shooters } = small(n, d)
      expect(shooters.length).toBeLessThanOrEqual(FEW_SHOOTERS)
      expect(FEW_SHOOTERS + 1).toBe(4)
      if (shooters.length === 3 && n >= 3) expect(new Set(shooters.map(s => s.kind)).size, `castle ${n}`).toBe(3)
    }
  })
  it('pay the same', () => { for (let n = 1; n <= 30; n++) expect(small(n).coins).toBe(castlePlan(n).coins) })
  it('never more than a third of the triangles from the second on', () => {
    for (let n = 2; n <= 20; n++) expect(tris(small(n), true), `castle ${n}`).toBeLessThan(tris(castlePlan(n), false) / 3)
  })
  it.each([[0.25, 'easy'], [0.25, 'medium'], [0.6, 'medium'], [0.6, 'hard'], [0.8, 'hard']] as const)('are won and stay a fight: skill %f on %s', (skill, d) => {
    const lv = noLevels(), out: { tries: number; volleys: number; fort01: number }[] = []
    let coins = 0, played = 0
    for (let n = 1; n <= 20; n++) for (let tries = 1; ; tries++) {
      const r = playOut(small(n, d, tries - 1), lv, skill, ++played * 31 + n)
      coins += payFor({ difficulty: d, won: r.won, castle: n, broken: Math.min(1, r.broken) }, lv)
      for (;;) {
        const u = UPGRADES.filter(u => lv[u.id] < u.max).sort((a, b) => upgradePrice(a.id, lv[a.id]) - upgradePrice(b.id, lv[b.id]))[0]
        if (!u || upgradePrice(u.id, lv[u.id]) > coins) break
        coins -= upgradePrice(u.id, lv[u.id]); lv[u.id]++
      }
      if (r.won) { out.push({ tries, volleys: r.volleys, fort01: r.fort01 }); break }
      expect(tries, `castle ${n}`).toBeLessThan(8)
    }
    const mean = (f: (x: typeof out[number]) => number) => out.reduce((a, x) => a + f(x), 0) / out.length
    expect(out[0]!.tries).toBe(1)
    expect(mean(x => x.volleys)).toBeGreaterThan(7)
    expect(mean(x => x.volleys)).toBeLessThan(16)
    expect(mean(x => x.fort01)).toBeLessThan(0.9)
  }, 30_000)
})

describe('big bricks', () => {
  it('six planes to a brick, and no part heavier than the full kit\'s', () => {
    expect(part('brick', true).getIndex()!.count).toBe(36)
    for (const id of Object.keys(PARTS) as PartId[]) {
      const lean = part(id, true).getIndex()!.count, full = part(id).getIndex()!.count
      expect(lean, id).toBeLessThanOrEqual(full)
    }
  })
  it('no plane without a direction (it would be black)', () => {
    for (const id of Object.keys(PARTS) as PartId[]) for (const lean of [true, false]) {
      const n = part(id, lean).attributes.normal!
      for (let k = 0; k < n.count; k++) if (Math.hypot(n.getX(k), n.getY(k), n.getZ(k)) < 0.9) throw Error(`${id} ${lean ? 'big' : 'full'}: corner ${k}`)
    }
  })
})

describe('holes in the walls', () => {
  it('every other block has a window or a loop, on every device', () => {
    for (let n = 1; n <= 12; n++) {
      const p = castlePlan(n), need = new Map<AnyPart, number>()
      if (p.style.wall === 'plaster') continue
      Building.need(castleOf(p), lookOf(p), need)
      let open = 0, all = 0
      for (const [id, k] of need) {
        if (/^(window|slit|rock|iron)/.test(id)) open += k
        if (/^(window|slit|rock|iron|face|stone|blind)/.test(id)) all += k
      }
      expect(open / all, `castle ${n}`).toBeGreaterThan(0.4)
      expect(open / all, `castle ${n}`).toBeLessThan(0.62)
    }
  })
})

describe('thin figures', () => {
  it.each(['gunner', 'cannoneer', 'mage', 'king'])('%s: the same bones, under half the triangles, a third of the download', (who) => {
    const read = (dir: string) => { const b = readFileSync(`src/assets/models/${dir}cast-${who}.glb`); return readFigure(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer) }
    const full = read(''), lean = read('lean/')
    expect(lean.bones).toEqual(full.bones)
    const count = (f: typeof full) => f.parts[0]!.getIndex()!.count
    expect(count(lean)).toBeLessThan(count(full) / 2)
    expect(statSync(`src/assets/models/lean/cast-${who}.glb`).size * 3).toBeLessThan(statSync(`src/assets/models/cast-${who}.glb`).size)
    const w = lean.parts[0]!.attributes.skinWeight!
    for (let k = 0; k < w.count; k++) expect(w.getX(k) + w.getY(k) + w.getZ(k) + w.getW(k)).toBeCloseTo(1, 3)
  })
})
