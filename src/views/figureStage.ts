/**
 * DEV-ONLY: those of the boss lab who are no Core Master — the Crimson, Flux
 * and the mini-bosses — each doing what it does in the game, by the game's own
 * code: the Crimson his attacks on a hound, Flux his walk, run, hop and salute, a mini-boss its AI.
 */
import { Group, Mesh, type Scene, type Vector3 } from 'three'
import type { Rig } from '@/game/models/kit'
import { BASE_COLORS, buildEnemyRig, buildStalker, buildWarden, type EnemyKind } from '@/game/models/enemies'
import { buildBulwark } from '@/game/models/newFoes'
import type { Particles } from '@/game/fx/particles'
import { buildRival, easeRival, newRivalPose, poseRival, type RivalPose } from '@/game/models/rival'
import { buildHero, easeHero, animateHeroHop, animateHeroIdle, animateHeroVictory, animateHeroWalk } from '@/game/models/hero'
import { HERO_GAIT, JOG_BOB, JOG_GAIT, cycleLen, newMotion } from '@/game/models/motion'
import { Crimson, type CrimsonArm } from '@/game/sim/crimson'
import { createMiniBoss, syncMiniBoss } from '@/game/sim/miniBosses'
import { CELL } from '@/game/world/levelGen'
import { buildSteelHound } from '@/game/models/miniBoss/steelHound'
import { buildIcebreakerBrute } from '@/game/models/miniBoss/icebreakerBrute'
import { buildArcSpider } from '@/game/models/miniBoss/arcSpider'
import { buildLodestoneGolem } from '@/game/models/miniBoss/lodestoneGolem'
import { buildBurrowWyrm } from '@/game/models/miniBoss/burrowWyrm'
import { buildPufferMatriarch } from '@/game/models/miniBoss/pufferMatriarch'
import { buildGlitchStalker } from '@/game/models/miniBoss/glitchStalker'
import { buildSawGyro } from '@/game/models/miniBoss/sawGyro'
import { buildSentinelPrototype } from '@/game/models/miniBoss/sentinelPrototype'
import { STEEL_HOUND, beginHound, type HoundMem } from '@/game/sim/miniBoss/steelHound'
import { ICEBREAKER_BRUTE, beginBrute, type BruteMem } from '@/game/sim/miniBoss/icebreakerBrute'
import { ARC_SPIDER, beginSpider, type SpiderMem } from '@/game/sim/miniBoss/arcSpider'
import { LODESTONE_GOLEM, beginGolem, type LodeMem } from '@/game/sim/miniBoss/lodestoneGolem'
import { BURROW_WYRM, beginWyrm, type WyrmMem } from '@/game/sim/miniBoss/burrowWyrm'
import { HOVER, PUFFER_MATRIARCH, beginPuffer, type PufferMem } from '@/game/sim/miniBoss/pufferMatriarch'
import { GLITCH_STALKER, beginStalker, type StalkerMem } from '@/game/sim/miniBoss/glitchStalker'
import { SAW_GYRO, beginGyro, type GyroMem } from '@/game/sim/miniBoss/sawGyro'
import { SENTINEL_PROTOTYPE, beginSentinel, type SentinelMem } from '@/game/sim/miniBoss/sentinelPrototype'
import type { MiniBossSpec } from '@/game/sim/miniBoss/types'
import type { Enemy, World } from '@/game/sim/world'
import type { Room } from '@/game/world/levelGen'
import type { CombatHost, CombatSystem } from '@/game/sim/combat'
import { rigGlow, rigToon } from '@/game/models/toon'
import { GIANT_MOVES, GIANT_PLAYS, giant } from './giantStage'

export type FigureId = 'crimson' | 'flux' | 'steelHound' | 'icebreakerBrute' | 'arcSpider' | 'lodestoneGolem' | 'burrowWyrm' | 'pufferMatriarch' | 'glitchStalker' | 'sawGyro' | 'sentinelPrototype' | 'warden' | 'bulwark' | 'stalker' | 'iceGolem' | 'grandMaster'

export interface FigurePlay {
  rig: Rig
  start(what: string): void
  tick(dt: number, fx: Particles): void
  /** Where he is, for the camera. */
  at(out: Vector3): Vector3
  /** The clip has played out: the next loop starts. */
  over(): boolean
  /** It fires at Flux, this far off (m): the lab runs its shots and waves. */
  sim?: boolean
  flux?: number
  /** A figure of more than its rig: what all of it comes to. */
  count?(): { body: number; hull: number; verts: number; calls: number }
}

export interface FigureSpec {
  budget: number
  light: number
  /** The sector whose light it stands in. */
  theme: string
  drawn: () => Rig
  plays: Array<[id: string, note: string]>
  moves: string[]
  /** Who else is in it (the show's hound), as drawn or sculpted as himself. */
  foe?: FigureId
  /** A mini-boss: its AI, a move of it by name, and what its last scratch
   *  record leaves to the next (`old` → `mem`; the world's things put away). */
  mini?: {
    spec: MiniBossSpec<never>
    /** How high it hangs (m): every move but the entrance starts there. */
    hover?: number
    begin: (w: World, e: Enemy, what: string, room: Room) => void
    again: (w: World, old: unknown, mem: unknown, what: string) => void
    /** What it sent out is still at it: the lab waits with the next loop. */
    busy?: (mem: unknown) => boolean
    /** A move that goes on for as long as Flux lets it: shown this long (s). */
    until?: Partial<Record<string, number>>
  }
  /** An ordinary machine: its kind, run by the enemies' own AI. */
  unit?: EnemyKind
  play?: (scene: Scene, rigOf: () => Rig, x: number, z: number, foeOf: (() => Rig) | undefined, h: CombatHost, sys: () => CombatSystem) => FigurePlay
  /** So many times as large as the others: the cameras stand back. */
  zoom?: number
}

const bell = (u: number): number => Math.sin(Math.PI * Math.max(0, Math.min(1, u))) ** 2
const ramp = (t: number, a: number, b: number): number => { const u = Math.max(0, Math.min(1, (t - a) / (b - a))); return u * u * (3 - 2 * u) }
const hold = (t: number, a: number, b: number, e = 0.2): number => Math.min(ramp(t, a, a + e), 1 - ramp(t, b - e, b))

// ─── The Crimson ─────────────────────────────────────────────────────────────

/** His attacks by the game's own code (`sim/crimson.ts`), on a hound that stands still: how long each runs (s). */
const PLAYS: Record<string, [arm: CrimsonArm | 'giga' | 'enter' | 'bow', len: number, note: string]> = {
  'plasma lasso': ['lasso', 2.6, 'signature: every third attack'],
  'buster burst': ['burst', 1.8, 'answers a quick shot'],
  'charged shot': ['charged', 2.2, 'answers a charged shot'],
  'flame arm': ['flame', 2, 'answers a special weapon'],
  'giga shot': ['giga', 2.6, 'ends the duel'],
  'drops in': ['enter', 2, 'beside Flux'],
  'salute and off': ['bow', 5.8, 'the fight won']
}
/** One move at a time, on bare floor: how long, and his channels at `t`. */
const MOVES: Record<string, [number, (t: number, p: RivalPose) => number]> = {
  idle: [6, () => 0],
  run: [4, (t, p) => { p.run = 1; p.phase = t * 11; return 0 }],
  jump: [1.5, (t, p) => {
    const u = (t - 0.35) / 0.75
    p.crouch = 0.75 * bell((t - 0.05) / 0.36) + 0.8 * bell((t - 1.05) / 0.36)
    p.jump = Math.min(1, 1.6 * bell(u))
    p.thrust = bell((t - 0.3) / 0.6)
    return u > 0 && u < 1 ? 1.5 * 4 * u * (1 - u) : 0
  }],
  aim: [2.4, (t, p) => { p.aim = hold(t, 0.2, 2.2, 0.25); return 0 }],
  shoot: [2.2, (t, p) => {
    p.aim = hold(t, 0.1, 2.1, 0.2)
    for (const s of [0.5, 0.68, 0.86, 1.3]) if (t > s) p.recoil = Math.max(p.recoil, Math.exp(-(t - s) / 0.14) * (s > 1 ? 1 : 0.5))
    return 0
  }],
  charge: [2.6, (t, p) => {
    p.aim = hold(t, 0.1, 2.5, 0.2)
    p.charge = t < 1.8 ? ramp(t, 0.2, 1.7) : 0
    p.recoil = t > 1.8 ? 1.2 * Math.exp(-(t - 1.8) / 0.16) : 0
    return 0
  }],
  guard: [1.6, (t, p) => { p.guard = hold(t, 0.15, 1.35, 0.16); return 0 }],
  dash: [1.3, (t, p) => { p.dash = hold(t, 0.2, 0.95, 0.12); p.thrust = p.dash; return 0 }],
  somersault: [1.4, (t, p) => {
    const u = (t - 0.3) / 0.8
    p.jump = Math.min(1, 1.5 * bell(u))
    p.crouch = 0.7 * bell((t - 0.02) / 0.34) + 0.8 * bell((t - 1.02) / 0.36)
    p.flip = Math.PI * 2 * ramp(t, 0.4, 1)
    return u > 0 && u < 1 ? 1.9 * 4 * u * (1 - u) : 0
  }],
  salute: [2.6, (t, p) => { p.triumph = hold(t, 0.2, 2.4, 0.4); return 0 }]
}

const crimson: NonNullable<FigureSpec['play']> = (scene, rigOf, x, z, foeOf, h) => {
  const rig = rigOf()
  rig.root.position.set(x, 0, z)
  scene.add(rig.root)
  const i0 = Math.floor(x / CELL) - 4
  const j0 = Math.floor(z / CELL) - 4
  const room = { id: 0, x0: i0, z0: j0, w: 9, h: 9, role: 'combat', spots: [] } as unknown as Room
  const w = Object.assign(Object.create(h) as World, { shots: [] })
  const he = new Crimson(w, room, scene, { hit: () => {}, rng: () => 0.5, rig: rigOf() })
  const e = createMiniBoss({ ...STEEL_HOUND, ...(foeOf ? { build: foeOf } : {}) }, 1, x + 4.2, z + 0.8, room)
  scene.add(e.root, e.shadow)
  Object.assign(e, { offstage: false, awake: true, state: 'engage', yaw: Math.PI })
  let what = 'idle'
  let t = 0
  const p = newRivalPose()
  let clock = 0
  let y = 0
  const seek = (dt: number): void => {
    const s = PLAYS[what]
    rig.root.visible = !s
    he.group.visible = e.root.visible = e.shadow.visible = !!s
    clock += dt
    if (s) {
      e.px = e.x
      e.pz = e.z
      e.anim += dt
      he.update(dt)
      he.sync(1, dt, clock)
      syncMiniBoss(e, 1, clock)
      return
    }
    Object.assign(p, newRivalPose(), { time: clock })
    y = MOVES[what]![1](t, p)
    rig.root.position.y = y
    poseRival(rig, p)
    easeRival(rig, dt)
  }
  return {
    rig,
    start: (id) => {
      what = PLAYS[id] || MOVES[id] ? id : 'idle'
      t = 0
      const s = PLAYS[what]
      if (s) {
        if (s[0] === 'enter') he.enter(x, z)
        else he.stand(he.nearest(x, z))
        he.foe = e
        he.owed = 0
        he.finish = false
        if (s[0] === 'bow') he.bow()
        else if (s[0] === 'giga') {
          he.begin(e, 'lasso')
          he.finish = true
          he.begin(e)
        } else if (s[0] !== 'enter') he.begin(e, s[0])
      }
      seek(0)
    },
    tick: (dt) => { t += dt; seek(dt) },
    at: out => (PLAYS[what] ? out.set(he.x, he.y, he.z) : out.set(x, y, z)),
    over: () => t >= (PLAYS[what]?.[1] ?? MOVES[what]![0])
  }
}

// ─── Flux ────────────────────────────────────────────────────────────────────

const flux = (scene: Scene, rigOf: () => Rig, x: number, z: number): FigurePlay => {
  const rig = rigOf()
  rig.root.position.set(x, 0, z)
  scene.add(rig.root)
  const m = newMotion(1)
  let what = 'idle'
  let t = 0
  let clock = 0
  const LEN: Record<string, number> = { idle: 6, walk: 4, jog: 4, hop: 1.5, victory: 3 }
  const step = (dt: number): void => {
    clock += dt
    let y = 0
    if (what === 'walk' || what === 'jog') {
      const g = what === 'walk' ? HERO_GAIT : JOG_GAIT
      m.walk = 1
      m.fwd = 1
      m.side = 0
      m.phase += dt * Math.PI * 2 * (what === 'walk' ? 1.5 : 4.2) / cycleLen(g, g.A)
      animateHeroWalk(rig, m, clock, g, what === 'walk' ? 1 : JOG_BOB)
    } else if (what === 'hop') {
      const u = (t - 0.35) / 0.7
      if (u > 0 && u < 1) y = 1.1 * 4 * u * (1 - u)
      animateHeroHop(rig, Math.max(bell((t - 0.02) / 0.42), bell((t - 1) / 0.36)), Math.min(1, 1.4 * bell(u)), clock)
    } else if (what === 'victory') animateHeroVictory(rig, t)
    else animateHeroIdle(rig, clock)
    easeHero(rig, dt)
    rig.root.position.y = y
  }
  return {
    rig,
    start: (w) => {
      what = LEN[w] ? w : 'idle'
      t = 0
      for (const n in rig.bones) { rig.bones[n]!.position.copy(rig.rest[n]!.p); rig.bones[n]!.quaternion.copy(rig.rest[n]!.q) }
      step(0)
    },
    tick: (dt) => { t += dt; step(dt) },
    at: out => out.set(x, rig.root.position.y, z),
    over: () => t >= LEN[what]!
  }
}

export const FIGURES: Record<FigureId, FigureSpec> = {
  crimson: {
    budget: 15000, light: 9000, theme: 'scrapyard', drawn: () => buildRival(), play: crimson, foe: 'steelHound',
    plays: Object.entries(PLAYS).map(([id, s]) => [id, s[2]]), moves: Object.keys(MOVES)
  },
  flux: {
    budget: 20000, light: 9000, theme: 'scrapyard', drawn: () => buildHero(), play: flux,
    plays: [], moves: ['idle', 'walk', 'jog', 'hop', 'victory']
  },
  steelHound: {
    budget: 15000, light: 9000, theme: 'blaze', drawn: () => buildSteelHound(),
    plays: [['lunge', 'red: dodge'], ['pounce', 'block it or slide out'], ['breath', 'block it'], ['howl', 'from half health'], ['hunt', 'step off its lanes, or behind the pillar']], moves: ['idle', 'walk', 'entrance', 'hit', 'stun', 'defeat'],
    mini: {
      spec: STEEL_HOUND as unknown as MiniBossSpec<never>,
      begin: (w, e, what, room) => beginHound(w, e, e.challenge!.mem as HoundMem, what as 'lunge', room),
      again: (w, old, mem) => {
        const m = old as HoundMem
        if (m.cone) m.cone.visible = false
        m.fire?.ground.clear()
        m.fire?.ring.clear()
        Object.assign(mem as HoundMem, { cone: m.cone, mark: m.mark, fire: m.fire, fx: w.fx, drawn: m.drawn })
      }
    }
  },
  icebreakerBrute: {
    budget: 20000, light: 9000, theme: 'cryo', drawn: () => buildIcebreakerBrute(),
    plays: [['slam', 'red: dodge'], ['boulder', 'red: leave the ring'], ['shield', 'walk round it'], ['breath', 'red: out of the cone'], ['rink', 'slides you; let it skate into the wall']], moves: ['idle', 'walk', 'entrance', 'hit', 'stun', 'defeat'],
    mini: {
      spec: ICEBREAKER_BRUTE as unknown as MiniBossSpec<never>,
      begin: (w, e, what, room) => beginBrute(w, e, e.challenge!.mem as BruteMem, what as 'slam', room),
      again: (_w, old, mem) => {
        const m = old as BruteMem
        if (m.rock) m.rock.visible = false
        if (m.frost.mark) m.frost.mark.mesh.visible = false
        m.rink.ice?.clear()
        Object.assign((mem as BruteMem).rink, { ice: m.rink.ice })
        Object.assign(mem as BruteMem, { frost: m.frost, layer: m.layer, ice: m.ice, rock: m.rock, drawn: m.drawn })
      }
    }
  },
  arcSpider: {
    budget: 20000, light: 9000, theme: 'volt', drawn: () => buildArcSpider(),
    plays: [['pylons', 'red: off the lines'], ['web', 'block it'], ['dash', 'red: away from the wall'], ['reel', 'block the thread, or the bite'], ['hang', 'off its rings; shoot it down'], ['brood', 'shoot them on their threads']], moves: ['idle', 'walk', 'entrance', 'hit', 'stun', 'defeat'],
    mini: {
      spec: ARC_SPIDER as unknown as MiniBossSpec<never>,
      begin: (w, e, what, room) => beginSpider(w, e, e.challenge!.mem as SpiderMem, what as 'pylons', room),
      again: (_w, old, mem) => {
        const m = old as SpiderMem
        m.volt?.clear()
        Object.assign(mem as SpiderMem, { layer: m.layer, volt: m.volt, drawn: m.drawn })
      }
    }
  },
  lodestoneGolem: {
    budget: 20000, light: 9000, theme: 'magnet', drawn: () => buildLodestoneGolem(),
    plays: [['pull', 'red: run or slide out, then the slam'], ['slam', 'red: out of the ring'], ['fling', 'red: leave the rings'], ['mortar', 'red: run out of the disc'], ['flip', 'block it, or walk the wrong way']], moves: ['idle', 'walk', 'entrance', 'hit', 'stun', 'defeat'],
    mini: {
      spec: LODESTONE_GOLEM as unknown as MiniBossSpec<never>,
      begin: (w, e, what, room) => beginGolem(w, e, e.challenge!.mem as LodeMem, what as 'pull', room),
      again: (_w, old, mem) => {
        const m = old as LodeMem
        m.field?.clear()
        Object.assign(mem as LodeMem, { layer: m.layer, field: m.field, drawn: m.drawn })
      }
    }
  },
  burrowWyrm: {
    budget: 20000, light: 9000, theme: 'drill', drawn: () => buildBurrowWyrm(),
    plays: [['dive', 'red: out of the ring it comes up in'], ['spit', 'block it']], moves: ['idle', 'walk', 'entrance', 'hit', 'stun', 'defeat'],
    mini: {
      spec: BURROW_WYRM as unknown as MiniBossSpec<never>,
      begin: (w, e, what) => beginWyrm(w, e, e.challenge!.mem as WyrmMem, what as 'dive'),
      again: (_w, old, mem, what) => {
        const m = mem as WyrmMem
        const o = old as WyrmMem
        o.earth?.clear()
        Object.assign(m, { fan: o.fan, layer: o.layer, earth: o.earth, drawn: o.drawn })
        if (m.fan) m.fan.visible = false
        if (what === 'entrance') return
        // Up on the floor, its body in a bend behind it
        const [x, z] = [m.path[0]!, m.path[2]!]
        Object.assign(m, { depth: 0, rear: 1, pitch: 0.1, path: [] })
        for (let k = 0; k < 60; k++) m.path.push(x - 1.5 * Math.sin(k * 0.09), 0, z - k * 0.09)
      }
    }
  },
  pufferMatriarch: {
    budget: 20000, light: 9000, theme: 'tide', drawn: () => buildPufferMatriarch(),
    plays: [['bounce', 'red: off its path'], ['mines', 'red: pop them or leave the rings'], ['jet', 'block it'], ['blowUp', 'red: out of the ring; she stays this big'], ['spikeRelease', 'block it, or behind a pillar']], moves: ['idle', 'walk', 'entrance', 'hit', 'stun', 'defeat'],
    mini: {
      spec: PUFFER_MATRIARCH as unknown as MiniBossSpec<never>, hover: HOVER,
      begin: (w, e, what, room) => beginPuffer(w, e, e.challenge!.mem as PufferMem, what as 'bounce', room),
      again: (_w, old, mem) => {
        const m = old as PufferMem
        const spare = [...m.spare, ...m.mines.map(q => q.rig)]
        for (const r of spare) r.root.visible = false
        if (m.arc) m.arc.visible = false
        m.water?.clear()
        m.volley?.clear()
        Object.assign(mem as PufferMem, { spare, arc: m.arc, mark: m.mark, layer: m.layer, water: m.water, volley: m.volley, drawn: m.drawn })
      }
    }
  },
  glitchStalker: {
    budget: 20000, light: 9000, theme: 'neon', drawn: () => buildGlitchStalker(),
    plays: [['blink', 'red: out of the ring'], ['decoys', 'the one with a shadow is real'], ['grid', 'red: between the lines'], ['circle', 'block its cuts; a dash gets out'], ['ram', 'block or sidestep']], moves: ['idle', 'walk', 'entrance', 'hit', 'stun', 'defeat'],
    mini: {
      spec: GLITCH_STALKER as unknown as MiniBossSpec<never>,
      until: { circle: 9 },
      busy: mem => (mem as StalkerMem).decoys.some(d => d.alive && d.t < 5.5),
      begin: (w, e, what, room) => {
        // (chosen while it was gone in a blink)
        e.rig.root.visible = true
        beginStalker(w, e, e.challenge!.mem as StalkerMem, what as 'blink', room)
      },
      again: (_w, old, mem) => {
        const m = old as StalkerMem
        for (const d of m.decoys) { d.alive = false; d.popT = 9; d.rig.root.visible = false }
        m.neon?.clear()
        Object.assign(mem as StalkerMem, { decoys: m.decoys, layer: m.layer, floor: m.floor, neon: m.neon, drawn: m.drawn })
      }
    }
  },
  sawGyro: {
    budget: 20000, light: 9000, theme: 'rotor', drawn: () => buildSawGyro(),
    plays: [['ricochet', 'red: off its path; then it is dizzy'], ['blades', 'red: between the lanes'], ['whirl', 'orange: block, or out of its loops; nothing stuns it']], moves: ['idle', 'walk', 'entrance', 'hit', 'stun', 'defeat'],
    mini: {
      spec: SAW_GYRO as unknown as MiniBossSpec<never>,
      begin: (w, e, what, room) => beginGyro(w, e, e.challenge!.mem as GyroMem, what as 'ricochet', room),
      again: (_w, old, mem) => {
        const m = old as GyroMem
        for (const q of m.blades) { q.live = false; q.rig.root.visible = false }
        m.hot?.clear()
        Object.assign(mem as GyroMem, { layer: m.layer, blades: m.blades, floor: m.floor, hot: m.hot, drawn: m.drawn })
      }
    }
  },
  sentinelPrototype: {
    budget: 20000, light: 9000, theme: 'fortress', drawn: () => buildSentinelPrototype(),
    plays: [['mortar', 'red: out of the rings'], ['beam', 'red: slide under it, or behind cover'], ['seekers', 'orange: block, or slide through them']], moves: ['idle', 'walk', 'entrance', 'hit', 'stun', 'defeat'],
    mini: {
      spec: SENTINEL_PROTOTYPE as unknown as MiniBossSpec<never>,
      begin: (w, e, what, room) => beginSentinel(w, e, e.challenge!.mem as SentinelMem, what as 'beam', room),
      again: (_w, old, mem) => {
        const m = old as SentinelMem
        m.fire?.clear()
        Object.assign(mem as SentinelMem, { floor: m.floor, fire: m.fire, drawn: m.drawn })
      }
    }
  },
  warden: {
    budget: 5000, light: 2500, theme: 'fortress', drawn: () => buildWarden(),
    plays: [['cannon', 'three rounds swept across him: block, or slide'], ['slam', 'red, up close: out of the ring'], ['brood', 'its core is bare while the crawlers climb out']], moves: ['idle', 'walk', 'hit', 'stun', 'defeat'],
    unit: 'warden'
  },
  bulwark: {
    budget: 5000, light: 2500, theme: 'volt', drawn: () => buildBulwark(BASE_COLORS.bulwark),
    plays: [['shot', 'one shot: block, or slide'], ['parry', 'its shield throws his shot back: get close, or a copied weapon']], moves: ['idle', 'walk', 'hit', 'stun', 'defeat'],
    unit: 'bulwark'
  },
  stalker: {
    budget: 5000, light: 2500, theme: 'neon', drawn: () => buildStalker(),
    plays: [['lunge', 'it whines, then darts at him: a parry stops it cold']], moves: ['idle', 'walk', 'hit', 'stun', 'defeat'],
    unit: 'stalker'
  },
  iceGolem: {
    budget: 15000, light: 5500, theme: 'cryo', drawn: () => buildEnemyRig('iceGolem'),
    plays: [['slam', 'red, spikes out of the floor: out of the lane'], ['boulder', 'a boulder of ice: off its landing spot'], ['shield', 'an ice shield: get behind it, or a full charge'], ['breath', 'frost in a cone before it: out to the side']], moves: ['idle', 'walk', 'hit', 'stun', 'defeat'],
    unit: 'iceGolem'
  },
  grandMaster: {
    budget: 40000, light: 15000, theme: 'fortress', zoom: 3.6,
    // (The drawn one builds itself: only a sculpt has a rig to give it)
    drawn: () => ({ root: new Group(), mesh: new Mesh(), outline: null, bones: {}, rest: {}, material: rigToon(), glowMaterial: rigGlow(), height: 9 }) as unknown as Rig,
    plays: GIANT_PLAYS, moves: GIANT_MOVES,
    play: (scene, rigOf, x, z, _foe, h, sys) => giant(scene, rigOf, x, z, h, sys, 14)
  }
}
export const isFigure = (id: string): id is FigureId => id in FIGURES
