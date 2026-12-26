// @vitest-environment jsdom
// Every mini-boss's effects are made with the mission, hidden, so the loading
// screen links their shaders and not the frame its door shuts (#242).
import { describe, expect, it, vi } from 'vitest'
import { Scene, type Material, type Mesh, type Object3D } from 'three'

vi.mock('@/game/world/textures', async (orig) => {
  const { Texture } = await import('three')
  return { ...(await orig<object>()), glowTexture: () => new Texture(), ringTexture: () => new Texture() }
})
import { generateMap, cellCenter } from '@/game/world/levelGen'
import { createNav } from '@/game/world/nav'
import { createMiniBoss, dressMiniBoss, startMiniBoss, updateMiniBoss } from '@/game/sim/miniBosses'
import { MINI_BOSSES } from '@/game/sim/miniBoss/registry'
import type { World } from '@/game/sim/world'
import { screenTarget } from '@/game/engine/screenTarget'

const looks = (scene: Scene): Set<Material> => {
  const out = new Set<Material>()
  scene.traverse((o: Object3D) => {
    const m = (o as Mesh).material
    if (m) for (const k of Array.isArray(m) ? m : [m]) out.add(k)
  })
  return out
}

describe('a mini-boss\'s effects are ready before its door shuts', () => {
  for (const [sector, spec] of Object.entries(MINI_BOSSES)) {
    it(`${sector}: ${spec.id}`, () => {
      const map = generateMap({ seed: 4242, rooms: 9, boss: false, challenge: true })
      const ch = map.challenge!
      const e = createMiniBoss(spec, 8, cellCenter(ch.at[0]), cellCenter(ch.at[1]), map.rooms[ch.room]!)
      const scene = new Scene()
      scene.add(e.root, e.shadow, e.ring)
      const any: unknown = new Proxy(() => {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : any), apply: () => 0 })
      const w = {
        map, nav: createNav(map), time: 0, player: { x: e.x + 5, z: e.z, yaw: 0, pitch: 0 }, combat: {}, enemies: [e],
        fx: any, markers: any, waves: any, rings: any, shocks: any, sfx: any, shake: any, shots: [], hitPlayer: any, spawnEnemyShot: any, lobShell: any
      } as unknown as World
      const before = new Set(scene.children)
      expect(spec.behaviour.dress).toBeTypeOf('function')
      dressMiniBoss(w, e)
      // Hidden till then…
      for (const o of scene.children) if (!before.has(o)) expect(o.visible).toBe(false)
      const dressed = looks(scene)
      startMiniBoss(e)
      for (const o of scene.children) if (!before.has(o)) expect(o.visible).toBe(true)
      // …and its first second brings no new material into the scene.
      for (let k = 0; k < 30; k++) updateMiniBoss(w, e, 1 / 30)
      expect([...looks(scene)].filter(m => !dressed.has(m)).map(m => m.type)).toEqual([])
    })
  }
})

it('an off-screen draw takes the screen\'s own programs', () => {
  const rt = screenTarget(8, 8) as unknown as { isXRRenderTarget?: boolean; texture: { colorSpace: string; internalFormat: string } }
  expect(rt.isXRRenderTarget).toBe(true)
  expect(rt.texture.colorSpace).toBe('srgb')
  expect(rt.texture.internalFormat).toBe('RGBA8')
})
