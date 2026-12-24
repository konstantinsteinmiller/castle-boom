/**
 * DEV-ONLY: those of the boss lab who are no Core Master — the Crimson, Flux
 * and the mini-bosses — each doing what it does in the game, by the game's own
 * code: the Crimson the window show's fight (`WindowShow`, a stretch of its
 * loop at a time), Flux his walk, run, hop and salute, a mini-boss its AI.
 */
import { Group, type Scene, type Vector3 } from 'three'
import type { Rig } from '@/game/models/kit'
import type { Particles } from '@/game/fx/particles'
import { buildRival, easeRival, newRivalPose, poseRival, type RivalPose } from '@/game/models/rival'
import { buildHero, easeHero, animateHeroHop, animateHeroIdle, animateHeroVictory, animateHeroWalk } from '@/game/models/hero'
import { HERO_GAIT, JOG_BOB, JOG_GAIT, cycleLen, newMotion } from '@/game/models/motion'
import { WindowShow } from '@/game/sim/stages/windowShow'
import type { ClimbHost } from '@/game/sim/climb'
import type { Terrain } from '@/game/world/levelGen'
import { SHOW_LEN } from '@/game/world/showFight'
import { buildSteelHound } from '@/game/models/miniBoss/steelHound'
import { buildIcebreakerBrute } from '@/game/models/miniBoss/icebreakerBrute'
import { buildArcSpider } from '@/game/models/miniBoss/arcSpider'
import { STEEL_HOUND, beginHound, type HoundMem } from '@/game/sim/miniBoss/steelHound'
import { ICEBREAKER_BRUTE, beginBrute, type BruteMem } from '@/game/sim/miniBoss/icebreakerBrute'
import { ARC_SPIDER, beginSpider, type SpiderMem } from '@/game/sim/miniBoss/arcSpider'
import type { MiniBossSpec } from '@/game/sim/miniBoss/types'
import type { Enemy, World } from '@/game/sim/world'
import type { Room } from '@/game/world/levelGen'

export type FigureId = 'crimson' | 'flux' | 'steelHound' | 'icebreakerBrute' | 'arcSpider'

export interface FigurePlay {
  rig: Rig
  start(what: string): void
  tick(dt: number, fx: Particles): void
  /** Where he is, for the camera. */
  at(out: Vector3): Vector3
  /** The clip has played out: the next loop starts. */
  over(): boolean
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
    begin: (w: World, e: Enemy, what: string, room: Room) => void
    again: (w: World, old: unknown, mem: unknown) => void
  }
  play?: (scene: Scene, rigOf: () => Rig, x: number, z: number, foeOf?: () => Rig) => FigurePlay
}

const bell = (u: number): number => Math.sin(Math.PI * Math.max(0, Math.min(1, u))) ** 2
const ramp = (t: number, a: number, b: number): number => { const u = Math.max(0, Math.min(1, (t - a) / (b - a))); return u * u * (3 - 2 * u) }
const hold = (t: number, a: number, b: number, e = 0.2): number => Math.min(ramp(t, a, a + e), 1 - ramp(t, b - e, b))

// ─── The Crimson ─────────────────────────────────────────────────────────────

/** Stretches of the show's loop (s). */
const SHOW: Record<string, [number, number, string]> = {
  'charged shot': [0.3, 3.1, 'window show'],
  'shield parry': [3.1, 4.65, 'window show'],
  'buster burst': [4.4, 5.45, 'window show'],
  'beam clash': [5.2, 7.5, 'window show'],
  'dash and wall kicks': [7.4, 9.8, 'window show'],
  'ice lance and buster': [8.8, 11.4, 'window show'],
  'thunder leap': [12, 14.6, 'window show'],
  'flame wave': [14.4, 15.8, 'window show'],
  'giga charge': [15.7, 19.8, 'window show'],
  victory: [19.5, 22, 'window show'],
  'whole fight': [0, SHOW_LEN, 'window show']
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

const crimson = (scene: Scene, rigOf: () => Rig, x: number, z: number, foeOf?: () => Rig): FigurePlay => {
  const rig = rigOf()
  rig.root.position.set(x, 0, z)
  scene.add(rig.root)
  // The show in its own arena, as the tutorial hangs it behind the window.
  const parent = new Group()
  scene.add(parent)
  let fx: Particles | null = null
  const cell = 20
  const host = {
    map: { w: 40, h: 40 }, propParent: () => parent,
    fx: { emit: (o: never) => fx?.emit(o), sparks: (...a: Parameters<Particles['sparks']>) => fx?.sparks(...a) }
  } as unknown as ClimbHost
  const show = new WindowShow(host, { windows: [{ i: cell, j: cell, side: 'n', room: 0 }], floor: new Float32Array(1600) } as unknown as Terrain, { rival: rigOf(), hound: foeOf?.() })
  let what = 'idle'
  let t = 0
  const p = newRivalPose()
  let clock = 0
  let y = 0
  const seek = (dt: number): void => {
    const s = SHOW[what]
    rig.root.visible = !s
    parent.visible = !!s
    if (s) {
      show.seek(s[0] + t)
      return
    }
    clock += dt
    Object.assign(p, newRivalPose(), { time: clock })
    y = MOVES[what]![1](t, p)
    rig.root.position.y = y
    poseRival(rig, p)
    easeRival(rig, dt)
  }
  return {
    rig,
    start: (w) => { what = SHOW[w] || MOVES[w] ? w : 'idle'; t = 0; seek(0) },
    tick: (dt, f) => { fx = f; t += dt; seek(dt) },
    at: out => (SHOW[what] ? show.where(out) : out.set(x, y, z)),
    over: () => t >= (SHOW[what] ? SHOW[what]![1] - SHOW[what]![0] : MOVES[what]![0])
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
    plays: Object.entries(SHOW).map(([id, s]) => [id, s[2]]), moves: Object.keys(MOVES)
  },
  flux: {
    budget: 20000, light: 9000, theme: 'scrapyard', drawn: () => buildHero(), play: flux,
    plays: [], moves: ['idle', 'walk', 'jog', 'hop', 'victory']
  },
  steelHound: {
    budget: 15000, light: 9000, theme: 'blaze', drawn: () => buildSteelHound(),
    plays: [['lunge', 'red: dodge'], ['breath', 'block it'], ['howl', 'from half health']], moves: ['idle', 'walk', 'entrance', 'hit', 'stun', 'defeat'],
    mini: {
      spec: STEEL_HOUND as unknown as MiniBossSpec<never>,
      begin: (w, e, what, room) => beginHound(w, e, e.challenge!.mem as HoundMem, what as 'lunge', room),
      again: (w, old, mem) => {
        const m = old as HoundMem
        if (m.cone) m.cone.visible = false
        m.fire?.ground.clear()
        Object.assign(mem as HoundMem, { cone: m.cone, fire: m.fire, fx: w.fx, drawn: m.drawn })
      }
    }
  },
  icebreakerBrute: {
    budget: 20000, light: 9000, theme: 'cryo', drawn: () => buildIcebreakerBrute(),
    plays: [['slam', 'red: dodge'], ['boulder', 'red: leave the ring'], ['shield', 'walk round it']], moves: ['idle', 'walk', 'entrance', 'hit', 'stun', 'defeat'],
    mini: {
      spec: ICEBREAKER_BRUTE as unknown as MiniBossSpec<never>,
      begin: (w, e, what, room) => beginBrute(w, e, e.challenge!.mem as BruteMem, what as 'slam', room),
      again: (_w, old, mem) => {
        const m = old as BruteMem
        if (m.rock) m.rock.visible = false
        Object.assign(mem as BruteMem, { layer: m.layer, ice: m.ice, rock: m.rock, drawn: m.drawn })
      }
    }
  },
  arcSpider: {
    budget: 20000, light: 9000, theme: 'volt', drawn: () => buildArcSpider(),
    plays: [['pylons', 'red: off the lines'], ['web', 'block it'], ['dash', 'red: away from the wall']], moves: ['idle', 'walk', 'entrance', 'hit', 'stun', 'defeat'],
    mini: {
      spec: ARC_SPIDER as unknown as MiniBossSpec<never>,
      begin: (w, e, what, room) => beginSpider(w, e, e.challenge!.mem as SpiderMem, what as 'pylons', room),
      again: (_w, old, mem) => {
        const m = old as SpiderMem
        m.volt?.clear()
        Object.assign(mem as SpiderMem, { layer: m.layer, volt: m.volt, drawn: m.drawn })
      }
    }
  }
}
export const isFigure = (id: string): id is FigureId => id in FIGURES
