// @vitest-environment jsdom
// Weak devices build the kit's round primitives at ~0.6x segments. The same
// geometry guards hold there too: run the geometry suites with
// `VITE_KIT_DETAIL=0.6 npx vitest run <suites>` (PERF-LEDGER, 2026-12-04).
import { describe, expect, it } from 'vitest'
import { kitDetail, setKitDetail, sph, rbox, rcyl, bbox, bcyl, bdisc } from '@/game/models/kit'

setKitDetail(0.6)

describe('kit at weak detail', () => {
  it('builds round parts with about a third of the triangles', () => {
    expect(kitDetail()).toBe(0.6)
    const t = (g: { index: { count: number } | null }) => g.index!.count / 3
    setKitDetail(1); const full = t(sph(1)) + t(rbox(1, 1, 1)) + t(rcyl(1, 1)); setKitDetail(0.6)
    const weak = t(sph(1)) + t(rbox(1, 1, 1)) + t(rcyl(1, 1))
    expect(weak / full).toBeLessThan(0.45)
  })
  it('bevelled pieces are the same on every device: already as few as they can be', () => {
    const n = (g: { index: { count: number } | null }) => g.index!.count / 3
    expect([n(bbox(1, 1, 1)), n(bcyl(1, 1, 0.1, 14)), n(bdisc(1, 0.1, 0.05, 14))]).toEqual([44, 108, 52])
  })
})
