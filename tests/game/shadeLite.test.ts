// @vitest-environment jsdom
// The lighter Shade (owner, 2026-12-22): on a weak device the Shade is a
// low-poly body on Flux's skeleton, at most 5k triangles with its outline
// (the full one is ~41k), posed by the same code in every act.
import { afterEach, describe, expect, it } from 'vitest'
import type { BufferGeometry, Object3D } from 'three'
import { buildShade, poseShade, type ShadeAct } from '@/game/models/newFoes'
import { BASE_COLORS, buildEnemyRig } from '@/game/models/enemies'
import { HERO_LITE_TRIS, heroLiteParts } from '@/game/models/hero'
import { setDeviceTier } from '@/game/engine/sceneTier'
import { coplanarOverlaps } from './coplanar'
import type { Rig } from '@/game/models/kit'

const trisOf = (root: Object3D): number => {
  let n = 0
  root.traverse(o => {
    const g = (o as unknown as { geometry?: BufferGeometry }).geometry
    if (g) n += (g.index ? g.index.count : g.attributes.position!.count) / 3
  })
  return n
}
const motion = () => ({ walk: 0.6, phase: 0.3, speed: 2, turn: 0, air: 0 }) as unknown as Parameters<typeof poseShade>[6]

afterEach(() => setDeviceTier(null))

describe('the lighter Shade', () => {
  it(`stays under ${HERO_LITE_TRIS} triangles, its outline included (the full one is many times that)`, () => {
    const lite = buildShade(BASE_COLORS.shade, true)
    const full = buildShade(BASE_COLORS.shade, false)
    expect(lite.outline).not.toBeNull()
    expect(trisOf(lite.root)).toBeLessThanOrEqual(HERO_LITE_TRIS)
    expect(trisOf(full.root)).toBeGreaterThan(trisOf(lite.root) * 5)
  })

  it('has every bone of the full one, at the same rest places', () => {
    const lite = buildShade(BASE_COLORS.shade, true)
    const full = buildShade(BASE_COLORS.shade, false)
    expect(Object.keys(lite.bones).sort()).toEqual(Object.keys(full.bones).sort())
    for (const k of Object.keys(full.bones)) expect(lite.rest[k]!.p.distanceTo(full.rest[k]!.p)).toBeLessThan(1e-9)
  })

  it('poses in every act like the full one', () => {
    const lite = buildShade(BASE_COLORS.shade, true)
    const full = buildShade(BASE_COLORS.shade, false)
    const pose = (r: Rig, act: ShadeAct) => { poseShade(r, act, 0.5, 0.3, 1, 1.2, motion()); return Object.keys(r.bones).map(k => r.bones[k]!.quaternion.toArray().join()) }
    for (const act of ['idle', 'crouch', 'air', 'windup', 'slash', 'recover'] as ShadeAct[]) {
      expect(pose(lite, act)).toEqual(pose(full, act))
      expect(Number.isFinite(lite.root.scale.y)).toBe(true)
    }
  })

  it('has no two parts lying in one plane (no z-fighting)', () => {
    const b = heroLiteParts({ main: '#2a2a36', accent: '#34343f', buster: '#2a2a36', core: '#ff2a3a' }, { saber: { blade: '#ff3048', hilt: '#9aa3b8' } })
    b.build({ outline: 0.014 })
    expect(coplanarOverlaps(b.partGeometries)).toBe(0)
  })

  it('is the one a weak device gets; the others keep the full Shade', () => {
    setDeviceTier('weak')
    expect(trisOf(buildEnemyRig('shade').root)).toBeLessThanOrEqual(HERO_LITE_TRIS)
    for (const t of ['medium', 'strong'] as const) {
      setDeviceTier(t)
      expect(trisOf(buildEnemyRig('shade').root)).toBeGreaterThan(HERO_LITE_TRIS)
    }
  })
})
