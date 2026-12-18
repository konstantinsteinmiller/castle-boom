import { afterEach, describe, expect, it } from 'vitest'
import { Mesh } from 'three'
import { setLiteDecor } from '@/game/engine/sceneTier'
import { buildScrapPup, posePup } from '@/game/models/scrapPup'

// The tutorial's pup walks Flux through every room. In 2.6.2 it was 28 draws
// and 29 k triangles (each of its eight wheels two draws of its own): its
// wheels are one mesh now, and a weak device's pup is coarser.
const census = () => {
  const r = buildScrapPup()
  let draws = 0
  let tris = 0
  r.root.traverse(o => {
    if (!(o instanceof Mesh)) return
    draws++
    const g = o.geometry
    tris += (g.index ? g.index.count : g.getAttribute('position').count) / 3
  })
  return { r, draws, tris }
}

describe('the scrap pup draws', () => {
  afterEach(() => setLiteDecor(null))

  it('at most 14 draws, on every device', () => {
    setLiteDecor(false)
    expect(census().draws).toBeLessThanOrEqual(14)
    setLiteDecor(true)
    expect(census().draws).toBeLessThanOrEqual(14)
  })

  it('a weak device\'s pup is under 12 k triangles', () => {
    setLiteDecor(true)
    expect(census().tris).toBeLessThan(12_000)
  })

  it('its wheels still turn as it drives: the merged mesh is rewritten', () => {
    setLiteDecor(false)
    const { r } = census()
    let wheelMesh: Mesh | null = null
    r.turn.traverse(o => { if (o instanceof Mesh && o.renderOrder !== -1 && o.geometry.getAttribute('position').count > 2000) wheelMesh ??= o })
    const before = (wheelMesh!.geometry.getAttribute('position').array as Float32Array).slice()
    posePup(r, 0, 3, 0, 0)
    posePup(r, 0.05, 3, 0, 0)
    const after = wheelMesh!.geometry.getAttribute('position').array as Float32Array
    let moved = 0
    for (let i = 0; i < after.length; i++) moved = Math.max(moved, Math.abs(after[i]! - before[i]!))
    expect(moved).toBeGreaterThan(0.001)
    // …and a turn about its own axle keeps every wheel in its place.
    const box = { min: Infinity, max: -Infinity }
    for (let i = 0; i < after.length; i += 3) { box.min = Math.min(box.min, after[i + 1]!); box.max = Math.max(box.max, after[i + 1]!) }
    expect(box.min).toBeGreaterThan(-0.01)
    expect(box.max).toBeLessThan(0.2)
  })
})
