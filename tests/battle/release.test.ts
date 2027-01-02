// @vitest-environment jsdom
// A battle that is over gives back what it alone had on the graphics chip: figures' bones, the king's shield, flags, meadows.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('@/game/engine/renderer', async () => (await import('./headless')).fakeRenderer())
import { Mesh, Skeleton, SkinnedMesh, type BufferGeometry, type Material, type Object3D, type Texture } from 'three'
import { begin, duelWorlds, fakeCanvas } from './headless'
import type { BattleMode } from '@/game/battle/mode'
import { castlePlan } from '@/game/data/castles'
import { cheers } from '@/game/battle/cheerOn'
import { redCoat } from '@/game/duel/plan'
import { modes } from '@/game/battle/carriage'

type Thing = BufferGeometry | Texture | Skeleton
/** All a scene holds that lives on the graphics chip. */
const holds = (root: Object3D): Map<Thing, string> => {
  const all = new Map<Thing, string>()
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return
    const name = `${o.parent?.type}/${o.type} ${o.name}`
    all.set(o.geometry as BufferGeometry, `geometry of ${name} (${(o.geometry as BufferGeometry).type}, ${(o.geometry as BufferGeometry).attributes.position?.count})`)
    for (const m of [o.material].flat() as Material[]) for (const v of [...Object.values(m), ...Object.values((m as { uniforms?: Record<string, { value: unknown }> }).uniforms ?? {}).map(u => u.value)]) {
      if ((v as Texture | null)?.isTexture) all.set(v as Texture, `texture of ${name}`)
    }
    if (o instanceof SkinnedMesh) all.set(o.skeleton, `bones of ${name}`)
  })
  return all
}
/** What only `m` held and has not given back when it is gone. */
const left = (m: BattleMode, other: BattleMode): string[] => {
  const mine = holds(m.scene), shared = holds(other.scene), freed = new Set<unknown>()
  for (const t of mine.keys()) if (!(t instanceof Skeleton)) (t as Texture).addEventListener('dispose', () => { freed.add(t) })
  const spy = vi.spyOn(Skeleton.prototype, 'dispose').mockImplementation(function (this: Skeleton) { freed.add(this) })
  m.dispose()
  spy.mockRestore()
  return [...mine].filter(([t]) => !shared.has(t) && !freed.has(t)).map(([, name]) => name)
}

beforeEach(() => { fakeCanvas() })
afterEach(() => { cheers.on = false; modes.on = false; vi.restoreAllMocks() })

describe('a battle that is over', () => {
  it.each([[1, false], [3, false], [3, true], [5, true], [6, false]])('castle %i (moving: %s) leaves nothing behind', async (n, moving) => {
    modes.on = moving
    cheers.on = true
    const a = (await begin(castlePlan(n), undefined, 'strong')).m, b = (await begin(castlePlan(n), undefined, 'strong')).m
    await vi.waitFor(() => { expect((a as unknown as { cheerers: unknown }).cheerers && (b as unknown as { cheerers: unknown }).cheerers).toBeTruthy() })
    expect([...holds(a.scene).keys()].filter(t => t instanceof Skeleton).length).toBeGreaterThan(7)
    expect(left(a, b)).toEqual([])
    b.dispose()
  }, 30_000)

  it('nor does a round of two players', async () => {
    const first = await duelWorlds(1), second = await duelWorlds(1)
    for (const s of [0, 1] as const) expect(left(first[s], second[s])).toEqual([])
    for (const w of second) w.dispose()
  }, 30_000)

  it("Red's crew is dyed once", () => {
    const f = { bones: [], parts: [] }
    expect(redCoat(f)).toBe(redCoat(f))
  })
})
