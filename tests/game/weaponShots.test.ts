// @vitest-environment jsdom
// #167: a copied weapon's shot flies as its own part (a drill bit, a horseshoe
// magnet, a crystal…), for Flux's copy and for the Master's own attack, not a
// round coloured orb. Fire and lightning keep their effects.

import { describe, expect, it, vi } from 'vitest'
import { Vector3, type Mesh } from 'three'
import { BOSS_SHOT_STYLES, SHOT_STYLES, buildShotProp, poseShotProp, shellHeading, shotPropParts, isShotStyle } from '@/game/fx/weaponShots'
import { WEAPON_IDS } from '@/game/data/weapons'
import { coplanarOverlaps } from './coplanar'

describe('themed weapon shots', () => {
  it('every copied weapon but fire and lightning has a body of its own', () => {
    const without = WEAPON_IDS.filter(id => !isShotStyle(id)).sort()
    expect(without).toEqual(['flameWave', 'thunderArc'])
    expect([...SHOT_STYLES].sort()).toEqual(WEAPON_IDS.filter(isShotStyle).sort())
  })

  for (const id of [...SHOT_STYLES, ...BOSS_SHOT_STYLES]) {
    it(`${id}: builds, and no two of its flat faces share a plane`, () => {
      const p = buildShotProp(id)
      expect(p.root.visible).toBe(false)
      expect(p.size).toBeGreaterThan(0)
      const { toon, glow, ghost } = shotPropParts(id)
      // (The ball of fire is a flame, the orb of lightning a shader's, not parts.)
      if (!['flame', 'voltOrb', 'waterBall', 'waterDart'].includes(id)) expect(toon.length + glow.length + ghost.length).toBeGreaterThan(0)
      expect(coplanarOverlaps([...toon, ...glow, ...ghost])).toBe(0)
    })
  }

  // The weak tier's shapes have fewer segments: other faces, checked on their own.
  it('no two flat faces share a plane on a weak device either', async () => {
    vi.resetModules()
    vi.doMock('@/use/deviceProfile', async orig => ({ ...(await orig<object>()), deviceClass: () => 'weak' }))
    try {
      const weak = await import('@/game/fx/weaponShots')
      const quality = await import('@/game/engine/quality')
      expect(quality.sceneQuality()).toBe('low')
      for (const id of [...SHOT_STYLES, ...BOSS_SHOT_STYLES]) {
        const { toon, glow, ghost } = weak.shotPropParts(id)
        expect(coplanarOverlaps([...toon, ...glow, ...ghost]), id).toBe(0)
      }
    } finally {
      vi.doUnmock('@/use/deviceProfile')
      vi.resetModules()
    }
  })

  it('a straight flyer turns its nose onto its flight; a tumbling one stays put', () => {
    const drill = buildShotProp('drillBomb')
    poseShotProp(drill, 1, 2, 3, 4, 0, 0, 1, 0.5)
    const nose = new Vector3(0, 0, 1).applyQuaternion(drill.root.quaternion)
    expect(nose.x).toBeCloseTo(1, 5)
    expect(drill.root.position.toArray()).toEqual([1, 2, 3])
    const blade = buildShotProp('neonBlade')
    poseShotProp(blade, 0, 0, 0, 4, 0, 0, 1, 0.5)
    expect(blade.root.quaternion.w).toBeCloseTo(1, 5)
    expect(blade.spin.rotation.y).not.toBe(0)
  })

  // The Frost Master's mortar (owner, 2026-12-23): tip up on the way up, down
  // on the way down, turning over smoothly as it starts to fall.
  it.each([[0, 0], [0.2, -0.1], [3, 5], [-4, -9], [12, 0]])('an icicle lobbed %d, %d m away noses along its arc without a jerk or a roll', (tx, tz) => {
    const p = buildShotProp('icicle')
    const DUR = 0.95
    const N = 57
    let was: Vector3 | null = null
    let side: Vector3 | null = null
    for (let i = 0; i <= N; i++) {
      const k = i / N
      const [vx, vy, vz] = shellHeading(k, DUR, 4.5, 0, 1, 0, tx, 0, tz, [0, 0, 0])
      poseShotProp(p, 0, 0, 0, vx!, vy!, vz!, 1, 0)
      const nose = new Vector3(0, 0, 1).applyQuaternion(p.root.quaternion)
      const across = new Vector3(1, 0, 0).applyQuaternion(p.root.quaternion)
      if (k < 0.4) expect(nose.y).toBeGreaterThan(0.25)
      if (k > 0.6) expect(nose.y).toBeLessThan(-0.25)
      // At most 12 degrees a tick, over its nose and never about it.
      if (was) expect(nose.angleTo(was)).toBeLessThan(0.21)
      if (side) expect(across.angleTo(side)).toBeLessThan(1e-3)
      was = nose
      side = across
    }
  })

  it('a Gale Master\'s feather stays cheap: fifteen of them fly at once', () => {
    let n = 0
    buildShotProp('feather').root.traverse(o => { const g = (o as Mesh).geometry; if (g) n += (g.index?.count ?? g.attributes.position!.count) / 3 })
    expect(n).toBeGreaterThan(100)
    expect(n).toBeLessThan(1500)
  })

  it('the Magnet Master\'s magnets and scrap stay cheap: eight of them fly at once', () => {
    for (const id of ['magnetRed', 'magnetBlue', 'scrapLump'] as const) {
      let n = 0
      buildShotProp(id).root.traverse(o => { const g = (o as Mesh).geometry; if (g) n += (g.index?.count ?? g.attributes.position!.count) / 3 })
      expect(n, id).toBeGreaterThan(100)
      expect(n, id).toBeLessThan(4000)
    }
  })

  it('the Tide Master\'s bubbles and drops stay cheap: seven of them fly at once', () => {
    for (const id of ['waterBall', 'waterDart'] as const) {
      let n = 0
      buildShotProp(id).root.traverse(o => { const g = (o as Mesh).geometry; if (g) n += g.index!.count / 3 })
      expect(n, id).toBeGreaterThan(100)
      expect(n, id).toBeLessThan(1000)
    }
  })

  it('the Scrapyard Master\'s crates and junk and the Neon Master\'s blades stay cheap: five of them fly at once', () => {
    for (const id of ['brokenCrate', 'junk', 'lightCross', 'lightPink', 'lightViolet'] as const) {
      let n = 0
      buildShotProp(id).root.traverse(o => { const g = (o as Mesh).geometry; if (g) n += (g.index?.count ?? g.attributes.position!.count) / 3 })
      expect(n, id).toBeGreaterThan(100)
      expect(n, id).toBeLessThan(5000)
    }
  })

  it('the Rotor Master\'s drones and bombs, and the Drill Master\'s bombs and rocks, stay cheap: up to two dozen of them fly at once', () => {
    for (const [id, most] of [['swarmDrone', 5500], ['finBomb', 1400], ['boreBomb', 3500], ['mineRock', 700], ['moltenRock', 400], ['seeker', 2500], ['podShell', 2500], ['coreSlug', 2500]] as const) {
      let n = 0
      buildShotProp(id).root.traverse(o => { const g = (o as Mesh).geometry; if (g) n += (g.index?.count ?? g.attributes.position!.count) / 3 })
      expect(n, id).toBeGreaterThan(100)
      expect(n, id).toBeLessThan(most)
    }
  })

  it('a bigger shot is a bigger part', () => {
    const p = buildShotProp('magnetPull')
    poseShotProp(p, 0, 0, 0, 0, 0, 1, 1, 0)
    const a = p.root.scale.x
    poseShotProp(p, 0, 0, 0, 0, 0, 1, 2, 0)
    expect(p.root.scale.x).toBeCloseTo(a * 2, 6)
  })
})
