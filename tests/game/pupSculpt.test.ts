// The sculpted scrap pup (models/pupSculpt.ts, tools/blender/scrap_pup.py):
// what each version may cost, that it moves like the one drawn in code, that
// what nobody sees is not in the file, and that a failed download still
// leaves a pup.
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Mesh, SkinnedMesh, Vector3, type BufferGeometry } from 'three'
import { setDeviceTier } from '@/game/engine/sceneTier'
import { parseSculpt } from '@/game/models/sculpted'
import { buildPupSculpt, PUP_TRIS } from '@/game/models/pupSculpt'
import { buildScrapPup, posePup, usePupSculpt, type PupRig } from '@/game/models/scrapPup'
import { coplanarPairs } from './coplanar'

const bin = (name: string): ArrayBuffer => {
  const f = readFileSync(`src/assets/models/pup/${name}.bin`)
  return f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) as ArrayBuffer
}
const FILES = { full: 'scrap-pup', lite: 'scrap-pup-lite' } as const
const KINDS = ['full', 'lite'] as const
const load = (k: keyof typeof FILES) => parseSculpt(bin(FILES[k]))

const drawn = (r: PupRig): { draws: number; tris: number } => {
  let draws = 0
  let tris = 0
  r.root.traverse((o) => {
    if (!(o instanceof Mesh)) return
    const g = o.geometry as BufferGeometry
    draws += g.groups.length || 1
    tris += g.index!.count / 3
  })
  return { draws, tris }
}
/** Every vertex of the lit body where the pose puts it. */
const posed = (r: PupRig): Vector3[] => {
  const m = r.root.children.find(o => o instanceof SkinnedMesh) as SkinnedMesh
  r.root.updateMatrixWorld(true)
  m.skeleton.update()
  return Array.from({ length: m.geometry.getAttribute('position').count }, (_, i) => m.getVertexPosition(i, new Vector3()))
}

afterEach(() => {
  usePupSculpt(null)
  setDeviceTier(null)
  vi.unstubAllGlobals()
})

describe.each(KINDS)('the sculpted pup (%s)', (kind) => {
  it('stays in its budget, outline and all, in three draws', () => {
    const { draws, tris } = drawn(buildPupSculpt(load(kind)))
    expect(tris).toBeLessThanOrEqual(PUP_TRIS[kind])
    expect(draws).toBeLessThanOrEqual(3)
  })

  it('stands on the floor, as tall as the drawn one', () => {
    const v = posed(buildPupSculpt(load(kind)))
    const ys = v.map(p => p.y)
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(-0.002)
    expect(Math.min(...ys)).toBeLessThan(0.02)
    expect(Math.max(...ys)).toBeGreaterThan(0.84)
    expect(Math.max(...ys)).toBeLessThan(1)
  })

  it('has no underside: nothing low lies flat to the floor', () => {
    const d = load(kind)
    const p = d.body.getAttribute('position')
    const ix = d.body.index!
    const [a, b, c, n] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()]
    let under = 0
    for (let i = 0; i < ix.count; i += 3) {
      a.fromBufferAttribute(p, ix.getX(i))
      b.fromBufferAttribute(p, ix.getX(i + 1))
      c.fromBufferAttribute(p, ix.getX(i + 2))
      n.subVectors(b, a).cross(c.clone().sub(a))
      if (n.length() > 1e-7 && n.normalize().y < -0.99 && (a.y + b.y + c.y) / 3 < 0.12) under++
    }
    expect(under).toBe(0)
  })

  it('no two parts share a plane', () => {
    const d = load(kind)
    let at = 0
    const parts = d.parts.map(([, n]) => {
      const g = d.body.clone()
      g.setIndex(Array.from(d.body.index!.array.slice(at * 3, (at + n) * 3)))
      at += n
      return g
    })
    expect(at * 3).toBe(d.body.index!.count)
    expect(coplanarPairs(parts, 0.002).map(q => `${d.parts[q.a]![0]} / ${d.parts[q.b]![0]}`)).toEqual([])
  })

  it('drives: wheels turn, the lugs run on without a jump and never leave the belt', () => {
    const r = buildPupSculpt(load(kind))
    const low = r.root.getObjectByName('lugsLowL')!
    const seen: number[] = []
    let t = 0
    for (let i = 0; i < 90; i++) {
      posePup(r, t += 1 / 60, 1, 0, 0)
      seen.push(low.position.z)
      for (const p of posed(r).filter(q => q.y < 0.03)) {
        expect(p.y).toBeGreaterThan(-0.012)
        expect(Math.abs(p.z)).toBeLessThan(0.27)
      }
    }
    // Ahead moves the lower run backwards; it starts over by exactly one lug's step.
    const [perRun] = load(kind).extra.lugs!
    const step = 0.34 / perRun!
    const moves = seen.slice(1).map((z, i) => z - seen[i]!)
    for (const m of moves) expect(Math.min(Math.abs(m + 1 / 60), Math.abs(m + 1 / 60 - step))).toBeLessThan(1e-6)
    expect(moves.some(m => m > 0)).toBe(true)
    for (const w of r.wheels) expect(w.g.rotation.x).toBeGreaterThan(5)
  })

  it('sits, tilts its head, wags and spins like the drawn one', () => {
    const r = buildPupSculpt(load(kind))
    const d = buildScrapPup()
    for (const x of [r, d]) posePup(x, 1.3, 2, 0.4, 0.6, 1)
    for (const k of ['turn', 'body', 'head', 'tail'] as const) {
      expect(r[k].rotation.toArray().slice(0, 3)).toEqual(d[k].rotation.toArray().slice(0, 3))
    }
  })
})

describe('which pup a device gets', () => {
  const answer = (b: ArrayBuffer) => ({ ok: true, arrayBuffer: async () => b }) as Response

  it.each([['strong', 'full'], ['medium', 'lite'], ['weak', 'lite']] as const)('%s: the %s one, and only that file', async (tier, kind) => {
    vi.resetModules()
    const f = vi.fn(async (_url: string) => answer(bin(FILES[kind])))
    vi.stubGlobal('fetch', f)
    ;(await import('@/game/engine/sceneTier')).setDeviceTier(tier)
    await (await import('@/game/models/bossModels')).pupReady()
    expect(f.mock.calls).toHaveLength(1)
    expect(f.mock.calls[0]![0]).toMatch(new RegExp(`${FILES[kind]}\\.bin`))
    const { tris } = drawn((await import('@/game/models/scrapPup')).buildScrapPup())
    expect(tris).toBeLessThanOrEqual(PUP_TRIS[kind])
  })

  it('a download that fails leaves the pup drawn in code', async () => {
    vi.resetModules()
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404 }) as Response))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await (await import('@/game/models/bossModels')).pupReady()
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
    const m = await import('@/game/models/scrapPup')
    expect(m.hasPupSculpt()).toBe(false)
    expect(m.buildScrapPup().body.children.length).toBeGreaterThan(0)
  })
})
