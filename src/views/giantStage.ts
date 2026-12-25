/**
 * DEV-ONLY: the Grand Master Bot in the boss lab, by the game's own class
 * (`sim/grandMaster.ts`): every attack is started by its own timers, on parts
 * that are there or gone as they are in that phase. A sculpt's skeleton goes
 * into the class; the drawn giant builds itself.
 */
import { Bone, Group, Mesh, type Object3D, type Scene } from 'three'
import type { Rig } from '@/game/models/kit'
import { GrandMaster, GM_PHASES, type GmHost, type PartId } from '@/game/sim/grandMaster'
import type { BossId } from '@/game/models/bosses'
import type { CombatHost, CombatSystem } from '@/game/sim/combat'
import type { Room } from '@/game/world/levelGen'
import { hud } from '@/game/state/hud'
import type { FigurePlay } from './figureStage'

const CORE: Array<[string, BossId, string]> = [
  ['core: blaze', 'blazeMaster', 'four flames'], ['core: frost', 'frostMaster', 'one fast lance of ice'], ['core: volt', 'voltMaster', 'a fence of bolts'],
  ['core: drill', 'drillMaster', 'broken ground'], ['core: tide', 'tideMaster', 'three water balls round Flux'], ['core: scrap', 'scrapper', 'three lumps round Flux'],
  ['core: neon', 'neonMaster', 'one fast blade of light'], ['core: magnet', 'magnetMaster', 'pulls Flux in'], ['core: gale', 'galeMaster', 'blows Flux away'], ['core: rotor', 'rotorMaster', 'two drones off its wings']
]
export const GIANT_PLAYS: Array<[string, string]> = [
  ['fire fan', 'left arm: three flames'], ['ice lance', 'right arm: one fast lance of ice'], ['stomp', 'left foot: broken ground, right foot: a breaker'], ['eye laser', 'flying: sweeps the roof'], ['prism cannon', 'the core: ten colours'],
  ...CORE.map(([id, , note]): [string, string] => [id, note])
]
export const GIANT_MOVES = ['idle', 'hover', 'assembly', 'hit', 'lose the arms', 'lose the feet', 'lose the head', 'defeat']
/** How long each is shown (s). */
const LONG: Record<string, number> = { 'fire fan': 2.8, 'ice lance': 2.6, stomp: 3.4, 'eye laser': 3.6, 'prism cannon': 4.6, idle: 6, hover: 6, assembly: 8, hit: 0.7, 'lose the arms': 2.4, 'lose the feet': 3.4, 'lose the head': 2.6, defeat: 3.2 }

/** What the lab sets on the giant: its clocks. */
interface Clocks {
  t: number; sweepT: number; chargeT: number; armT: number; armTurn: number; stompT: number; laserT: number; prismT: number; bodyT: number; bodyPick: BossId | null; lookT: number; power: number
  breakPart(p: unknown): void
}
const NEVER = 1e6

/** The giant in the middle of the floor, facing Flux (`flux`: how far off). */
export const giant = (scene: Scene, rigOf: () => Rig, x: number, z: number, h: CombatHost, sys: () => CombatSystem, flux: number): FigurePlay => {
  const rig = rigOf()
  const sculpt = rig.bones.giant ? rig : null
  const roof = { id: 0, x0: x / 3 - 6, w: 12, z0: z / 3 - 1.1, h: 12 } as unknown as Room
  const none = (): void => {}
  const player = Object.assign(h.player, { x, z: z + flux, y: 0, px: x, pz: z + flux, py: 0, vx: 0, vz: 0, vy: 0, yaw: Math.PI, pitch: 0, safeY: 0, ground: true, ladder: -1 })
  const props = new Group()
  scene.add(props)
  const host = {
    player, dmg: 10, combat: h.combat, markers: h.markers, shocks: h.shocks, fx: h.fx,
    vex: { maxHp: 1000, dmg: 10, kind: 'boss', x, z, rig },
    propParent: () => props, sfx: none, say: none, shake: none, pull: none, hurtMachines: none, keepRetryPoint: none, onDefeated: none,
    pressed: () => false, hitPlayer: () => 'hit',
    fireEnemyShot: (...a: Parameters<GmHost['fireEnemyShot']>) => {
      const [e, x, y, z, dx, dy, dz, speed, dmg, look] = a
      const s = sys().spawnEnemyShot(e, x, y, z, dx, dy, dz, speed, dmg)
      if (look) sys().setShotStyle(s, ...look)
    },
    field: (x: number, z: number, px: number, pz: number) => h.magnet?.pull(x, z, px, pz),
    spawnWave: (...a: Parameters<CombatSystem['spawnWave']>) => { sys().spawnWave(...a) }
  } as unknown as GmHost
  let gm: GrandMaster | null = null
  let was = ''
  let what = 'idle'
  let t = 0

  /** A giant with these parts gone, everything else as new. */
  const make = (gone: PartId[]): GrandMaster => {
    const key = gone.join()
    const c = gm as unknown as Clocks | null
    if (gm && c && was === key && gm.state === 'fight' && c.sweepT < 0 && c.chargeT < 0) return gm
    gm?.dispose()
    if (sculpt) {
      // Its skeleton is used again: what the last one hung on it goes
      for (const [name, b] of Object.entries(sculpt.bones)) {
        for (const c of [...b.children]) if (!(c instanceof Bone)) b.remove(c)
        const r = sculpt.rest[name]!
        b.position.copy(r.p)
        b.quaternion.copy(r.q)
        b.scale.setScalar(1)
        b.visible = true
      }
    }
    gm = new GrandMaster(host, roof, sculpt)
    was = key
    if (gone.length < 9) gm.restore({ s: 'fight', hp: gm.parts.map(p => (gone.includes(p.id) ? 0 : p.max)) })
    return gm
  }
  const [arms, feet, head] = GM_PHASES as [PartId[], PartId[], PartId[], PartId[]]

  const start = (id: string): void => {
    what = id
    t = 0
    const core = CORE.find(c => c[0] === id)
    const phase = core || id === 'prism cannon' || id === 'defeat' ? 3 : id === 'eye laser' || id === 'hover' || id === 'lose the head' ? 2 : id === 'stomp' || id === 'lose the feet' ? 1 : 0
    if (id === 'assembly') {
      was = ''
      const g = make([])
      gm = null
      g.dispose()
      was = '-'
      gm = new GrandMaster(host, roof, sculpt)
      gm.start(x, z)
      ;(gm as unknown as Clocks).t = 8.5
      return
    }
    const g = make([[], arms, [...arms, ...feet], [...arms, ...feet, ...head]][phase]!)
    const c = g as unknown as Clocks
    Object.assign(c, { armT: NEVER, stompT: NEVER, laserT: NEVER, prismT: NEVER, bodyT: NEVER, bodyPick: null })
    if (id === 'fire fan' || id === 'ice lance') Object.assign(c, { armT: 0.8, armTurn: id === 'fire fan' ? 0 : 1 })
    else if (id === 'stomp') c.stompT = 1.3
    else if (id === 'eye laser') c.laserT = 0.4
    else if (id === 'prism cannon') c.prismT = 0.4
    else if (core) Object.assign(c, { bodyT: 0.6, bodyPick: core[1] })
    else if (id === 'hit') for (const p of g.parts) p.flash = 1
  }
  /** Broken off a moment after the start. */
  const BREAK: Record<string, [PartId, number][]> = {
    'lose the arms': [['armL', 0.4], ['armR', 0.9]], 'lose the feet': [['footL', 0.4], ['footR', 0.8]], 'lose the head': [['head', 0.4]], defeat: [['body', 0.4]]
  }
  start('idle')
  return {
    rig, start, sim: true, flux,
    tick(dt) {
      const g = gm!
      const before = t
      t += dt
      for (const [id, at] of BREAK[what] ?? []) if (before < at && t >= at) {
        was = '-'
        ;(g as unknown as Clocks).breakPart(g.part(id))
      }
      // Each attack once: the next one's clock stands still
      const c = g as unknown as Clocks
      if (t > 1.2) c.armT = NEVER
      if (t > 1.6) c.stompT = NEVER
      if (t > 1) Object.assign(c, { laserT: NEVER, prismT: NEVER })
      if (t > 0.9) c.bodyT = NEVER
      g.update(dt, t, player as never, true)
      hud.bossName = ''
      hud.cineSkip = false
      Object.assign(player, { x, z: z + flux, px: x, pz: z + flux })
    },
    at: out => out.set(gm!.root.position.x, 0, gm!.root.position.z),
    over: () => t > (LONG[what] ?? 3),
    /** All it is made of: the drawn one's parts are many meshes. */
    count() {
      const n = { body: 0, hull: 0, verts: 0, calls: 0 }
      const walk = (o: Object3D): void => {
        if (!o.visible) return
        const m = o as Mesh
        if (m.isMesh && !(Array.isArray(m.material) ? m.material[0]! : m.material).transparent) {
          const tris = (m.geometry.index?.count ?? m.geometry.attributes.position!.count) / 3
          if (m.renderOrder === -1) n.hull += tris
          else n.body += tris
          n.verts += m.geometry.attributes.position!.count
          n.calls += Math.max(1, m.geometry.groups.length)
        }
        for (const c of o.children) walk(c)
      }
      const g = make([])
      walk(g.root)
      return n
    }
  }
}
