import type { Group, Scene } from 'three'
import type { MapData } from '@/game/world/levelGen'
import { createNav, type Nav } from '@/game/world/nav'
import type { ClimbBody, ClimbHost } from '@/game/sim/climb'

/** A `ClimbHost` with nothing behind it but the map, and a body to drive over it. */
export const levelBlueprint = (theme: ClimbHost['theme'], encounters: ClimbHost['encounters'], scene: () => Scene, group: () => Group) => ({
  hostFor: (map: MapData): ClimbHost & { nav: Nav } => {
    const s = scene()
    const noop = () => {}
    return {
      nav: createNav(map), map, theme,
      combat: { maxHp: 100 } as ClimbHost['combat'],
      fx: { sparks: noop, riseRing: noop, emit: noop } as unknown as ClimbHost['fx'],
      markers: { spawn: noop, lane: noop, aim: noop, keep: noop } as unknown as ClimbHost['markers'],
      shocks: { spawn: noop } as unknown as ClimbHost['shocks'],
      hitPlayer: () => 'hit', sfx: noop, shake: noop, onPickup: noop, propParent: () => s,
      scene: s, time: 0, level: { root: group(), rooms: [], sky: null as never, bounds: [], owner: new Int16Array(0) },
      enemyLevel: 1, encounters, addEnemy: noop, say: noop
    }
  },
  body: (x: number, z: number, y = 0): ClimbBody => ({
    x, z, y, vx: 0, vz: 0, vy: 0, yaw: 0, ground: true, ladder: -1, plat: -1, air: 0, safeY: y, mantle: 0, mx: 0, mz: 0, path: null
  })
})
