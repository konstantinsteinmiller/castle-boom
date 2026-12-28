// @vitest-environment jsdom
// The Neon, Rotor and Fortress challenge mini-bosses (the Glitch Stalker, the
// Saw Gyro, the Sentinel Prototype): nothing lands during the entrance,
// every blow only after a wind-up of over half a second with its area drawn
// on the floor first, every move turns up in a fight, each one's own rule
// (the decoys and the blink, the dizzy spell and the spinning guard, the
// shield drones), and their models' faces (no z-fighting).

import { describe, expect, it, vi } from 'vitest'
import { WALK_SPEED } from '@/game/sim/constants'

// The blob shadow and the telegraph ring draw canvas textures (no 2D canvas
// under jsdom); plain textures stand in.
vi.mock('@/game/world/textures', async (orig) => {
  const { Texture } = await import('three')
  return { ...(await orig<object>()), glowTexture: () => new Texture(), ringTexture: () => new Texture() }
})
import { generateMap, cellCenter, CELL } from '@/game/world/levelGen'
import { steady, tryStun } from '@/game/sim/enemies'
import { wayAt } from '@/game/fx/gyroHeat'
import { createNav } from '@/game/world/nav'
import { createMiniBoss, startMiniBoss, updateMiniBoss, syncMiniBoss } from '@/game/sim/miniBosses'
import type { MiniBossSpec } from '@/game/sim/miniBoss/types'
import { MINI_BOSSES } from '@/game/sim/miniBoss/registry'
import {
  GLITCH_STALKER, INTRO_T as STALKER_INTRO, BLINK_TELE, DECOY_TELE, GRID_TELE, DECOY_AIM, DECOYS, CUT_TELE, CUT_R, RING_LIFE, RAM_TELE, RING_R as CIRCLE_R, RING_FOLLOW, beginStalker, type StalkerMem
} from '@/game/sim/miniBoss/glitchStalker'
import {
  SAW_GYRO, INTRO_T as GYRO_INTRO, RICO_TELE, RICO_SPEED, BLADE_TELE, WHIRL_TELE, WHIRL_ARCS, WHIRL_SPEED, DIZZY_T, beginGyro, planArc, type GyroMem
} from '@/game/sim/miniBoss/sawGyro'
import {
  SENTINEL_PROTOTYPE, INTRO_T as SENTINEL_INTRO, MORTAR_TELE, BEAM_TELE, DRONE_HP, DRONE_BACK, DRONE_ARC, type SentinelMem
} from '@/game/sim/miniBoss/sentinelPrototype'
import { glitchStalkerParts } from '@/game/models/miniBoss/glitchStalker'
import { sawGyroParts, sawBladeParts } from '@/game/models/miniBoss/sawGyro'
import { sentinelParts, RING_R, RING_Y, SENTINEL_SCALE } from '@/game/models/miniBoss/sentinelPrototype'
import { weakSpotOf } from '@/game/data/weakspots'
import type { Enemy, Shot, World } from '@/game/sim/world'
import { coplanarOverlaps } from './coplanar'

interface Hit { t: number; state: string; attack: string; blockable: boolean }

/** Its floor drawings beyond the shared markers: lines, lanes, a path, an arc. */
const floorDrawn = (e: Enemy): boolean => {
  const m = e.challenge!.mem as Partial<StalkerMem & GyroMem & SentinelMem>
  if (m.grid?.length || m.ram) return true
  if (m.ways?.some(q => q)) return true
  return !!m.lie
}

/**
 * Fight `spec` for `secs` in a supply run's challenge room, Flux circling
 * its middle `orbit` m out; `hurt` < 1 sets it to that share of its health
 * once the fight is on (its second phase). Logs every hit, wind-up, floor
 * telegraph (a marker, a line, a lane, an arc), shot and shell.
 */
const fight = (spec: MiniBossSpec, secs: number, o: { hurt?: number; orbit?: number; seed?: number; each?: (e: Enemy, w: World, t: number) => void } = {}) => {
  const map = generateMap({ seed: o.seed ?? 4242, rooms: 9, boss: false, challenge: true })
  const ch = map.challenge!
  const room = map.rooms[ch.room]!
  const e = createMiniBoss(spec, 8, cellCenter(ch.at[0]), cellCenter(ch.at[1]), room)
  const hits: Hit[] = []
  const floor: number[] = []
  const markers: Array<{ t: number; x: number; z: number; dur: number }> = []
  const shots: Array<{ t: number; state: string }> = []
  const shells: Array<{ t: number; x: number; z: number; state: string }> = []
  const cx = (room.x0 + room.w / 2) * CELL
  const cz = (room.z0 + room.h / 2) * CELL
  const stub = () => {}
  let t = 0
  const w = {
    map, nav: createNav(map), time: 0,
    player: { x: cx + 3, z: cz, yaw: 0, pitch: 0 },
    combat: {}, enemies: [e],
    fx: { emit: stub, sparks: stub, orbBurst: stub, flash: stub, riseRing: stub },
    markers: { spawn: (x: number, z: number, _r: number, dur: number) => { floor.push(t); markers.push({ t, x, z, dur }) }, aim: () => { floor.push(t) }, keep: () => {} },
    shocks: { spawn: stub, spawnLinear: stub },
    hitPlayer: (_s: Enemy | null, _d: number, h: { blockable: boolean }) => {
      hits.push({ t, state: e.state, attack: e.attack, blockable: h.blockable })
      return 'hit'
    },
    fireEnemyShot: () => shots.push({ t, state: e.state }),
    lobShell: (_e: Enemy, x: number, z: number) => shells.push({ t, x, z, state: e.state }),
    shake: stub, sfx: stub, spawnWave: stub, spawnRing: stub, fireOrb: stub
  } as unknown as World
  startMiniBoss(e)
  const teles: Array<{ attack: string; dur: number; t: number }> = []
  const acts: string[] = []
  let teleFor = 0
  let drawn = false
  let loop: unknown = null
  const dt = 1 / 60
  const orbit = o.orbit ?? 3
  // The Glitch Stalker's circle ends when he dashes out of it: he does after four seconds
  let ringed = 0
  let ox = 0
  for (let k = 0; k < secs / dt; k++) {
    t = k * dt
    w.time = t
    ringed = e.attack === 'circle' && e.state !== 'recover' ? ringed + dt : 0
    ox = ringed > 4 && ringed < 4.28 ? ox - 15 * dt : Math.min(0, ox + 1.5 * dt)
    w.player.x = cx + Math.cos(t * 0.6) * orbit + ox
    w.player.z = cz + Math.sin(t * 0.6) * orbit
    const was = e.state
    updateMiniBoss(w, e, dt)
    syncMiniBoss(e, 1, t)
    o.each?.(e, w, t)
    if (e.state === 'engage' && (o.hurt ?? 1) < 1 && e.hp === e.maxHp) e.hp = Math.round(e.maxHp * o.hurt!)
    if (was === 'tele') teleFor += dt
    if (was !== 'act' && e.state === 'act') {
      teles.push({ attack: e.attack, dur: teleFor, t })
      acts.push(e.attack)
    }
    if (e.state !== 'tele') teleFor = 0
    const on = floorDrawn(e)
    // (The Saw Gyro's whirl: each of its loops is a new one)
    const lies = (e.challenge!.mem as Partial<GyroMem>).next ?? null
    if (on && (!drawn || (lies && lies !== loop))) floor.push(t)
    loop = lies
    drawn = on
  }
  return { e, w, room, hits, teles, acts, floor, markers, shots, shells }
}

/** The rules every mini-boss keeps (`miniBoss/types.ts`). */
const fair = (r: ReturnType<typeof fight>, intro: number) => {
  expect(r.acts.length).toBeGreaterThan(4)
  expect(r.hits.length).toBeGreaterThan(0)
  for (const h of r.hits) {
    expect(h.t).toBeGreaterThan(intro)
    expect(h.state, `${h.attack} at ${h.t.toFixed(2)}`).toBe('act')
    expect(r.floor.some(f => f <= h.t - 0.6 && f >= h.t - 6), `${h.attack} at ${h.t.toFixed(2)}`).toBe(true)
  }
  for (const x of r.teles) expect(x.dur, x.attack).toBeGreaterThanOrEqual(0.6)
}

const shotAt = (x: number, y: number, z: number, kind: Shot['kind'] = 'pellet'): Shot =>
  ({ x, y, z, px: x, py: y, pz: z, radius: 0.12, kind, owner: 'player' }) as unknown as Shot

describe('the registry', () => {
  it('holds the three built for Neon, Rotor and the Fortress, each its own weak spot', () => {
    expect(MINI_BOSSES.neon).toBe(GLITCH_STALKER)
    expect(MINI_BOSSES.rotor).toBe(SAW_GYRO)
    expect(MINI_BOSSES.fortress).toBe(SENTINEL_PROTOTYPE)
    const map = generateMap({ seed: 77, rooms: 9, boss: false, challenge: true })
    for (const spec of [GLITCH_STALKER, SAW_GYRO, SENTINEL_PROTOTYPE] as MiniBossSpec[]) {
      expect(spec.todo).toBeUndefined()
      const e = createMiniBoss(spec, 8, 30, 30, map.rooms[map.challenge!.room]!)
      expect(e.offstage).toBe(true)
      expect(weakSpotOf(e)).toBe(spec.def.weak)
    }
    for (const x of [BLINK_TELE, DECOY_TELE, GRID_TELE, DECOY_AIM, CUT_TELE, RAM_TELE, RICO_TELE, BLADE_TELE, WHIRL_TELE, MORTAR_TELE, BEAM_TELE]) {
      expect(x).toBeGreaterThanOrEqual(0.6)
    }
  })
})

describe('the Glitch Stalker', () => {
  it('lands nothing during its entrance, every blow after a wind-up with its area on the floor', () => {
    fair(fight(GLITCH_STALKER as MiniBossSpec, 50), STALKER_INTRO)
    fair(fight(GLITCH_STALKER as MiniBossSpec, 50, { hurt: 0.4, seed: 777 }), STALKER_INTRO)
  })

  it('blinks, splits into decoys and lays its laser grid; from half health the grid crosses', () => {
    const r = fight(GLITCH_STALKER as MiniBossSpec, 60)
    expect(r.acts).toContain('blink')
    expect(r.acts).toContain('decoys')
    expect(r.acts).toContain('grid')
    let crossed = false
    fight(GLITCH_STALKER as MiniBossSpec, 60, {
      hurt: 0.4,
      each: (e) => {
        const m = e.challenge!.mem as StalkerMem
        if (m.grid.some(g => g.alongX) && m.grid.some(g => !g.alongX)) crossed = true
      }
    })
    expect(crossed).toBe(true)
  })

  it('comes back on the ring it marked, and is not there to be shot while gone', () => {
    let checked = 0
    const r = fight(GLITCH_STALKER as MiniBossSpec, 60, {
      each: (e, w) => {
        const m = e.challenge!.mem as StalkerMem
        if (m.gone) {
          expect(GLITCH_STALKER.behaviour.shot!(w, e, m, shotAt(e.x, 1.2, e.z))).toBe('pass')
          expect(e.rig.root.visible).toBe(false)
          checked++
        }
      }
    })
    expect(checked).toBeGreaterThan(0)
    // Every blink's ring went down as its wind-up began, where it came back.
    const blinks = r.teles.filter(x => x.attack === 'blink')
    for (const b of blinks) {
      const ring = r.markers.find(mk => Math.abs(mk.t - (b.t - b.dur)) < 0.05)
      expect(ring, `blink at ${b.t.toFixed(2)}`).toBeDefined()
    }
  })

  it('its decoys: see-through, no outline, a shot only after a raised blade, popped by one hit', () => {
    let seen = false
    let popped = false
    let aimed = 0
    const r = fight(GLITCH_STALKER as MiniBossSpec, 60, {
      each: (e, w) => {
        const m = e.challenge!.mem as StalkerMem
        const live = m.decoys.filter(d => d.alive)
        if (live.length === DECOYS && !seen) {
          seen = true
          // The real one keeps its outline (and its shadow); a decoy has neither.
          expect(e.rig.outline?.visible ?? true).toBe(true)
          for (const d of live) expect(d.rig.outline?.visible ?? false).toBe(false)
        }
        if (live.length > 0 && !popped && seen) {
          const d = live[0]!
          expect(GLITCH_STALKER.behaviour.shot!(w, e, m, shotAt(d.x, 1.2, d.z))).toBe('catch')
          expect(d.alive).toBe(false)
          popped = true
        }
        for (const d of live) if (d.fire <= 0.02 && d.pose.aim > 0.9) aimed++
      }
    })
    expect(seen).toBe(true)
    expect(popped).toBe(true)
    // Decoy shots came, each from a blade raised over its wind-up.
    expect(r.shots.length).toBeGreaterThan(0)
    expect(aimed).toBeGreaterThan(0)
  })
})

describe('the Glitch Stalker on its wheel', () => {
  /** It alone with Flux in its room, `at` moving him each tick (s since the start). */
  const ride = (attack: 'circle' | 'ram', secs: number, at: (t: number, p: { x: number; z: number }, m: StalkerMem) => void, o: { answer?: string; corner?: boolean } = {}) => {
    const r = fight(GLITCH_STALKER as MiniBossSpec, 0.02)
    const { e, w, room } = r
    const [cx, cz] = [(room.x0 + room.w / 2) * CELL, (room.z0 + room.h / 2) * CELL]
    const m = e.challenge!.mem as StalkerMem
    const p = w.player as { x: number; z: number }
    Object.assign(p, o.corner ? { x: room.x0 * CELL + 0.8, z: room.z0 * CELL + 0.8 } : { x: cx, z: cz })
    const hits: Array<{ t: number; dmg: number; blockable: boolean; parryable?: boolean }> = []
    let t = 0
    w.hitPlayer = ((_e: Enemy, dmg: number, h: { blockable: boolean; parryable?: boolean }) => { hits.push({ t, dmg, ...h }); return o.answer ?? 'hit' }) as World['hitPlayer']
    Object.assign(e, { state: 'engage', x: cx + 4, z: cz + 1, px: cx + 4, pz: cz + 1, st: 0 })
    if (o.answer === 'parry') w.hitPlayer = ((_e: Enemy, dmg: number, h: { blockable: boolean }) => { hits.push({ t, dmg, ...h }); Object.assign(e, { state: 'stun', st: 0, stunT: 1.6 }); return 'parry' }) as World['hitPlayer']
    beginStalker(w, e, m, attack, room)
    const log: Array<{ t: number; state: string; attack: string; d: number; step: number; a: number }> = []
    for (let k = 0; k < secs * 60; k++) {
      t = k / 60
      w.time = t
      at(t, p, m)
      updateMiniBoss(w, e, 1 / 60)
      syncMiniBoss(e, 1, t)
      log.push({ t, state: e.state, attack: e.attack, d: Math.hypot(e.x - p.x, e.z - p.z), step: Math.hypot(e.x - e.px, e.z - e.pz), a: Math.atan2(e.x - p.x, e.z - p.z) })
    }
    return { e, m, hits, log, room }
  }
  const circling = (l: { state: string; attack: string }): boolean => l.attack === 'circle' && l.state !== 'recover'

  it('rides round and round a Flux who stands, cutting in time and again, never still, never through him', () => {
    const { hits, log } = ride('circle', RING_LIFE - 0.05, () => {})
    expect(log.every(circling)).toBe(true)
    let turned = 0
    for (let k = 90; k < log.length; k++) turned += Math.abs(Math.atan2(Math.sin(log[k]!.a - log[k - 1]!.a), Math.cos(log[k]!.a - log[k - 1]!.a)))
    expect(turned / (Math.PI * 2)).toBeGreaterThan(1.5)
    expect(hits.length).toBeGreaterThanOrEqual(3)
    expect(hits.length).toBeLessThanOrEqual(5)
    for (const h of hits) {
      expect(h.blockable && h.parryable).toBe(true)
      expect(h.dmg).toBeLessThanOrEqual(Math.round(GLITCH_STALKER.def.dmg * 2))
    }
    const riding = log.slice(90)
    expect(Math.min(...riding.map(l => l.d))).toBeGreaterThan(1.2)
    expect(Math.max(...riding.map(l => l.d))).toBeLessThan(CIRCLE_R + 1)
    // Moving nearly all the time, and never a jump
    expect(riding.filter(l => l.step * 60 > 3).length / riding.length).toBeGreaterThan(0.85)
    expect(Math.max(...riding.map(l => l.step * 60))).toBeLessThan(12)
  })

  it('comes along when he walks; a dash gets him out, it stands open, and does something else', () => {
    expect(RING_FOLLOW).toBeGreaterThan(WALK_SPEED)
    // (until its first cut is over: walking may dodge that one)
    const walked = ride('circle', 1.6, (t, p) => { p.x += Math.cos(t * 1.4) * WALK_SPEED / 60; p.z += Math.sin(t * 1.4) * WALK_SPEED / 60 })
    expect(walked.log.every(circling)).toBe(true)
    const dashed = ride('circle', 9, (t, p) => { if (t > 3 && t < 3.28) p.x -= 15 / 60 })
    const free = dashed.log.find(l => !circling(l))!
    expect(free.t).toBeGreaterThan(3)
    expect(free.t).toBeLessThan(4.2)
    expect(free.state).toBe('recover')
    const next = dashed.log.find(l => l.t > free.t && l.state === 'tele')!
    expect(next.attack).not.toBe('circle')
  })

  it('rides for eight seconds at the most, its last cut over by then, and stands open', () => {
    const { hits, log } = ride('circle', 12, () => {})
    const free = log.find(l => !circling(l))!
    expect(RING_LIFE).toBe(8)
    expect(free.t).toBeGreaterThan(RING_LIFE - 0.1)
    expect(free.t).toBeLessThan(RING_LIFE + 0.1)
    expect(free.state).toBe('recover')
    expect(Math.max(...hits.filter(h => h.t <= free.t).map(h => h.t))).toBeLessThan(RING_LIFE - 0.25)
    expect(log.find(l => l.t > free.t && l.state === 'tele')!.attack).not.toBe('circle')
  })

  it.each([
    ['stepped out of', 'hit', true], ['slid through', 'miss', false]
  ] as const)('a cut that is %s ends the ride', (_, answer, step) => {
    const first = ride('circle', 4, () => {}).hits[0]!.t
    const { hits, log } = ride('circle', 5, (t, p, m) => {
      // Straight away from the mark, at a walk
      if (!step || !m.marked || t > first) return
      const l = Math.hypot(p.x - m.bx, p.z - m.bz)
      p.x += ((p.x - m.bx) / l) * WALK_SPEED / 60
      p.z += ((p.z - m.bz) / l) * WALK_SPEED / 60
    }, { answer })
    const free = log.find(l => !circling(l))!
    expect(hits.filter(h => h.t < free.t)).toHaveLength(step ? 0 : 1)
    expect(free.t).toBeGreaterThan(first)
    expect(free.t).toBeLessThan(first + 0.5)
    expect(free.state).toBe('recover')
  })

  it('a perfect block ends the ride: after the stun it does something else', () => {
    const { log } = ride('circle', 9, () => {}, { answer: 'parry' })
    const stun = log.find(l => l.state === 'stun')!
    expect(stun.t).toBeLessThan(3)
    const next = log.find(l => l.t > stun.t && l.state === 'tele')!
    expect(next.attack).not.toBe('circle')
  })

  it('stays in front of him in a corner, out of the walls', () => {
    const { log, e, room } = ride('circle', RING_LIFE - 0.05, () => {}, { corner: true })
    expect(log.every(circling)).toBe(true)
    expect(Math.min(...log.slice(90).map(l => l.d))).toBeGreaterThan(1.2)
    expect(e.x).toBeGreaterThan(room.x0 * CELL + 0.5)
  })

  it('marks a cut before it lands, and a step out of the mark is enough', () => {
    const { hits } = ride('circle', 10, (t, p) => { p.x += Math.sin(t * 2) * 0.001 })
    expect(hits.length).toBeGreaterThan(0)
    // He sees the mark go down and walks straight away from it
    let was = false
    let away: [number, number] = [0, 0]
    const r = fight(GLITCH_STALKER as MiniBossSpec, 0.02)
    const { e, w, room } = r
    const m = e.challenge!.mem as StalkerMem
    const p = w.player as { x: number; z: number }
    Object.assign(p, { x: (room.x0 + room.w / 2) * CELL, z: (room.z0 + room.h / 2) * CELL })
    let hit = 0
    w.hitPlayer = (() => { hit++; return 'hit' }) as unknown as World['hitPlayer']
    Object.assign(e, { state: 'engage', x: p.x + 3, z: p.z, px: p.x + 3, pz: p.z })
    beginStalker(w, e, m, 'circle', room)
    for (let k = 0; k < 95; k++) {
      if (m.marked && !was) away = [(p.x - m.bx) / Math.hypot(p.x - m.bx, p.z - m.bz), (p.z - m.bz) / Math.hypot(p.x - m.bx, p.z - m.bz)]
      was = m.marked
      if (m.marked && e.state === 'tele') { p.x += away[0] * WALK_SPEED / 60; p.z += away[1] * WALK_SPEED / 60 }
      updateMiniBoss(w, e, 1 / 60)
    }
    expect(was).toBe(true)
    expect(CUT_R).toBeLessThan(2.2)
    expect(hit).toBe(0)
  })

  it('a perfect block of its cut or its ram stuns it', () => {
    for (const a of ['circle', 'ram'] as const) {
      const { hits, log } = ride(a, 3, () => {}, { answer: 'parry' })
      expect(hits.length, a).toBeGreaterThan(0)
      expect(log.some(l => l.state === 'stun'), a).toBe(true)
    }
  })

  it('rams: back a little first, then down its line, one light blow; a sidestep is enough', () => {
    const { hits, log } = ride('ram', 2.2, () => {})
    const tele = log.filter(l => l.state === 'tele')
    expect(tele[tele.length - 1]!.d - tele[0]!.d).toBeGreaterThan(1)
    expect(log.filter(l => l.attack === 'ram' && l.state === 'act').every(l => l.step * 60 < 15.5)).toBe(true)
    expect(hits.length).toBe(1)
    expect(hits[0]!.t).toBeGreaterThanOrEqual(RAM_TELE - 0.02)
    expect(hits[0]!.dmg).toBeLessThan(ride('circle', 3, () => {}).hits[0]!.dmg + 1)
    const aside = ride('ram', 2.2, (t, p) => { if (t > 0.5 && t < 1.05) p.z += WALK_SPEED / 60 })
    expect(aside.hits.length).toBe(0)
  })

  it('goes round all it can: every move comes, none of its own twice running but the ram', () => {
    for (let n = 0; n < 4; n++) {
      const { teles } = fight(GLITCH_STALKER as MiniBossSpec, 110)
      const seq = teles.map(x => x.attack).filter((a, k, l) => a !== 'circle' || l[k - 1] !== 'circle')
      expect(new Set(seq)).toEqual(new Set(['blink', 'grid', 'decoys', 'ram', 'circle']))
      // (It shows its holograms before it rides its first ring)
      expect(seq.indexOf('decoys')).toBeLessThan(seq.indexOf('circle'))
    }
  })

  it('does not stand about while its holograms are out: it drives at him, more than once', () => {
    let rams = 0
    let live = 0
    let was = ''
    fight(GLITCH_STALKER as MiniBossSpec, 60, {
      each: (e) => {
        const m = e.challenge!.mem as StalkerMem
        if (m.decoys.some(d => d.alive)) live++
        const now = `${e.attack} ${e.state}`
        if (now !== was && now === 'ram act') rams++
        was = now
      }
    })
    expect(live).toBeGreaterThan(0)
    expect(rams).toBeGreaterThanOrEqual(2)
  })
})

describe('the Saw Gyro', () => {
  it('lands nothing during its entrance, every blow after a wind-up with its path on the floor', () => {
    fair(fight(SAW_GYRO as MiniBossSpec, 50), GYRO_INTRO)
    fair(fight(SAW_GYRO as MiniBossSpec, 50, { hurt: 0.4, seed: 777 }), GYRO_INTRO)
  })

  it('ricochets and throws blades: two lanes, three from half health', () => {
    const lanes = (hurt: number) => {
      let most = 0
      const r = fight(SAW_GYRO as MiniBossSpec, 60, {
        hurt,
        each: (e) => {
          const m = e.challenge!.mem as GyroMem
          if (e.state === 'tele' && e.attack === 'blades') most = Math.max(most, m.blades.filter(b => b.len > 0).length)
        }
      })
      expect(r.acts).toContain('ricochet')
      expect(r.acts).toContain('blades')
      return most
    }
    expect(lanes(1)).toBe(2)
    expect(lanes(0.4)).toBe(3)
  })

  it('a blade is a shot: it breaks on a held shield, and a perfect block rolls it home into the Gyro', () => {
    for (const answer of ['block', 'parry'] as const) {
      const said: Array<{ kind: string; blockable: boolean }> = []
      const struck: number[] = []
      let live = 0
      fight(SAW_GYRO as MiniBossSpec, 180, {
        each: (e, w) => {
          const m = e.challenge!.mem as GyroMem
          const at = e.attack
          w.hitPlayer = ((_e: Enemy | null, _d: number, h: { blockable: boolean; kind: string }) => {
            if (at !== 'blades') return 'hit'
            said.push(h)
            return answer
          }) as World['hitPlayer']
          w.strikeBack = (of, dmg) => { expect(of).toBe(e); struck.push(dmg) }
          live = m.blades.filter(b => b.live && b.hit && !b.back).length
          expect(live).toBe(0)
        }
      })
      expect(said.length).toBeGreaterThan(0)
      for (const h of said) expect(h).toMatchObject({ kind: 'shot', blockable: true })
      if (answer === 'parry') expect(struck.length).toBeGreaterThan(0)
      else expect(struck).toEqual([])
    }
  })

  it('ricochets a third faster than it did, and still shows both legs first', () => {
    expect(RICO_SPEED).toBeCloseTo(12.5 * 1.3, 5)
    let fastest = 0
    fight(SAW_GYRO as MiniBossSpec, 60, {
      each: (e) => {
        const m = e.challenge!.mem as GyroMem
        if (e.attack !== 'ricochet') return
        if (e.state === 'tele') { expect(m.way).toBeTruthy(); expect(m.next).toBeTruthy() }
        if (e.state === 'act') fastest = Math.max(fastest, Math.hypot(e.x - e.px, e.z - e.pz) * 60)
      }
    })
    expect(fastest).toBeGreaterThan(15.5)
    // (A graze of the pillar nudges it a few cm in one tick)
    expect(fastest).toBeLessThan(18)
  })

  /** One whirl at a Flux who stands, or walks by `walk`. */
  const whirl = (o: { hurt?: boolean; walk?: (t: number, e: Enemy, w: World) => void; seed?: number; answer?: 'hit' | 'parry' } = {}) => {
    const f = fight(SAW_GYRO as MiniBossSpec, 0.05, { seed: o.seed })
    const { e, w, room } = f
    const m = e.challenge!.mem as GyroMem
    const hits: Array<{ blockable: boolean; parryable?: boolean }> = []
    w.hitPlayer = ((_e: Enemy, _d: number, h: { blockable: boolean }) => { hits.push(h); return o.answer ?? 'hit' }) as World['hitPlayer']
    e.y = 0
    e.state = 'engage'
    m.phase2 = !!o.hurt
    if (o.hurt) e.hp = e.maxHp * 0.4
    beginGyro(w, e, m, 'whirl', room)
    const at: Array<{ x: number; z: number; d: number; run: number; arcs: number; next: boolean }> = []
    let tele = 0
    for (let k = 0; k < 60 * 14 && (e.state === 'tele' || e.state === 'act'); k++) {
      w.time += 1 / 60
      o.walk?.(k / 60, e, w)
      if (e.state === 'tele') tele += 1 / 60
      updateMiniBoss(w, e, 1 / 60)
      syncMiniBoss(e, 1, k / 60)
      if (e.state === 'act') at.push({ x: e.x, z: e.z, d: Math.hypot(e.x - w.player.x, e.z - w.player.z), run: m.run, arcs: m.arcs, next: !!m.next })
    }
    return { e, w, m, room, hits, at, tele }
  }

  it('whirls at him in loops: half ellipses over where he stands, each on the floor before it is on it', () => {
    for (const hurt of [false, true]) {
      const r = whirl({ hurt })
      expect(r.tele).toBeGreaterThanOrEqual(0.6)
      expect(r.e.state).toBe('recover')
      expect(new Set(r.at.map(p => p.arcs)).size).toBe(WHIRL_ARCS + (hurt ? 2 : 0))
      // The second half of each has the next one on the floor
      for (const p of r.at) if (p.arcs > 0 && p.run > 0.55 && p.run < 1) expect(p.next).toBe(true)
      // At a steady speed, never a jump
      for (let k = 1; k < r.at.length; k++) expect(Math.hypot(r.at[k]!.x - r.at[k - 1]!.x, r.at[k]!.z - r.at[k - 1]!.z) * 60).toBeLessThan(WHIRL_SPEED * (hurt ? 1.12 : 1) * 1.55)
      // It can be blocked
      for (const h of r.hits) expect(h.blockable).toBe(true)
    }
  })

  it('is never cut short, wherever the two stand: always bent, never twice in one pass', () => {
    let seed = 0x9a7
    const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647
    let hit = 0
    const ways = new Set<NonNullable<GyroMem['way']>>()
    for (let n = 0; n < 45; n++) {
      const { e, w, room } = fight(SAW_GYRO as MiniBossSpec, 0.05, { seed: [4242, 77, 910][n % 3] })
      const m = e.challenge!.mem as GyroMem
      const [x0, z0, x1, z1] = [room.x0 * CELL, room.z0 * CELL, (room.x0 + room.w) * CELL, (room.z0 + room.h) * CELL]
      const p = w.player as { x: number; z: number }
      p.x = x0 + 0.6 + rnd() * (x1 - x0 - 1.2)
      p.z = z0 + 0.6 + rnd() * (z1 - z0 - 1.2)
      e.x = e.px = x0 + 1.6 + rnd() * (x1 - x0 - 3.2)
      e.z = e.pz = z0 + 1.6 + rnd() * (z1 - z0 - 3.2)
      // (Neither of them in the cover pillar)
      for (const post of w.map.pillars) {
        for (const [q, r] of [[p, 0.35], [e, e.def.radius]] as const) {
          const d = Math.hypot(q.x - post.x, q.z - post.z)
          const out = post.r + r + 0.05
          if (d >= out) continue
          q.x = post.x + ((q.x - post.x) / (d || 1)) * out
          q.z = post.z + ((q.z - post.z) / (d || 1)) * out
        }
      }
      e.px = e.x
      e.pz = e.z
      let t = 0
      let last = -9
      w.hitPlayer = (() => {
        expect(t - last, `case ${n}`).toBeGreaterThan(0.6)
        last = t
        hit++
        return 'hit'
      }) as World['hitPlayer']
      e.y = 0
      e.state = 'engage'
      beginGyro(w, e, m, 'whirl', room)
      while ((e.state as string) !== 'recover' && t < 20) {
        ways.add(m.way!)
        updateMiniBoss(w, e, 1 / 60)
        t += 1 / 60
      }
      expect(t, `case ${n}`).toBeGreaterThan(3)
      expect(t, `case ${n}`).toBeLessThan(9)
    }
    // (Straight only where the pillar leaves no room for a bend)
    const flat = [...ways].filter(q => Math.hypot(q.vx, q.vz) <= 0.4).length
    expect(flat / ways.size).toBeLessThan(0.05)
    // One who just stands there is caught most of the loops
    expect(hit / 45).toBeGreaterThan(2)
  })

  it('bends its way: well off the straight line, on one side then the other of it, and inside its room', () => {
    for (const seed of [4242, 77, 910]) {
      const r = fight(SAW_GYRO as MiniBossSpec, 0.05, { seed })
      const m = r.e.challenge!.mem as GyroMem
      const way = planArc(r.w, r.e, m, r.room, r.e.x, r.e.z)
      expect(Math.hypot(way.vx, way.vz), `seed ${seed}`).toBeGreaterThan(0.5)
      expect(Math.abs(way.ux * way.vx + way.uz * way.vz)).toBeLessThan(1e-6)
      // He is on it, wherever he stands (near a wall as well, as near as it gets)
      let least = 9
      for (let s = 0; s <= 1; s += 0.01) { const [x, z] = wayAt(way, s); least = Math.min(least, Math.hypot(x - r.w.player.x, z - r.w.player.z)) }
      expect(least).toBeLessThan(0.15)
      const run = whirl({ seed })
      for (const p of run.at) {
        expect(p.x).toBeGreaterThan(r.room.x0 * CELL)
        expect(p.x).toBeLessThan((r.room.x0 + r.room.w) * CELL)
        expect(p.z).toBeGreaterThan(r.room.z0 * CELL)
        expect(p.z).toBeLessThan((r.room.z0 + r.room.h) * CELL)
      }
    }
  })

  it('cannot be stunned while it whirls, by nothing; before and after it can', () => {
    const { e, w, m, room } = whirl()
    expect(steady(e)).toBe(false)
    expect(tryStun(e, 1).dur).toBeGreaterThan(0)
    e.stunN = 0
    e.state = 'engage'
    beginGyro(w, e, m, 'whirl', room)
    let tried = 0
    for (let k = 0; k < 60 * 12 && (e.state === 'tele' || e.state === 'act'); k++) {
      const was = e.state
      expect(steady(e)).toBe(true)
      expect(tryStun(e, 1)).toEqual({ dur: 0, resisted: true })
      expect(e.state).toBe(was)
      // It takes hits all the same
      expect(SAW_GYRO.behaviour.guarded!(e, m, 0, 0)).toBe(false)
      tried++
      updateMiniBoss(w, e, 1 / 60)
    }
    expect(tried).toBeGreaterThan(120)
    expect(e.state).toBe('recover')
    beginGyro(w, e, m, 'ricochet', room)
    expect(steady(e)).toBe(false)
  })

  it('misses one who steps out of its loops', () => {
    // At a walk's pace, away from the way that lies there
    let least = 99
    for (const seed of [4242, 77, 910]) {
      const f = whirl({
        seed,
        walk: (_t, e, w) => {
          const m = e.challenge!.mem as GyroMem
          const p = w.player as { x: number; z: number }
          const way = m.run > 0.5 && m.next ? m.next : m.way
          if (!way) return
          // Off its line, to the side it does not bulge to
          const l = Math.hypot(way.vx, way.vz) || 1
          p.x -= (way.vx / l) * 5 / 60
          p.z -= (way.vz / l) * 5 / 60
        }
      })
      least = Math.min(least, f.hits.length)
    }
    expect(least).toBe(0)
  })

  it('does all three, never one twice running', () => {
    // (It rolls real dice: a dozen attacks can leave one out, so up to three fights)
    const seen = new Set<string>()
    for (let n = 0; n < 3 && seen.size < 3; n++) {
      const r = fight(SAW_GYRO as MiniBossSpec, 90)
      for (const a of r.acts) seen.add(a)
      for (let k = 1; k < r.acts.length; k++) expect(r.acts[k]).not.toBe(r.acts[k - 1])
    }
    expect([...seen].sort()).toEqual(['blades', 'ricochet', 'whirl'])
  })

  it('turns shots while it spins up and runs; a big ricochet leaves it dizzy, its core bare', () => {
    let guarded = 0
    let dizzyFor = 0
    let opened = 0
    fight(SAW_GYRO as MiniBossSpec, 60, {
      each: (e) => {
        const m = e.challenge!.mem as GyroMem
        if (e.attack === 'ricochet' && (e.state === 'tele' || e.state === 'act')) {
          expect(SAW_GYRO.behaviour.guarded!(e, m, 0, 0)).toBe(true)
          guarded++
        }
        if (e.state === 'stun') {
          dizzyFor += 1 / 60
          opened = Math.max(opened, m.pose.dizzy)
        }
        if (e.state === 'engage') expect(SAW_GYRO.behaviour.guarded!(e, m, 0, 0)).toBe(false)
      }
    })
    expect(guarded).toBeGreaterThan(0)
    expect(dizzyFor).toBeGreaterThan(DIZZY_T * 0.9)
    // The petals fall open (the pose's dizzy channel).
    expect(opened).toBeGreaterThan(0.8)
  })
})

describe('the Sentinel Prototype', () => {
  it('lands nothing during its entrance; its beam only after a wind-up with its arc on the floor', () => {
    // (long: a Flux who circles is hit about three times a minute, in some minutes never)
    fair(fight(SENTINEL_PROTOTYPE as MiniBossSpec, 150, { orbit: 4 }), SENTINEL_INTRO)
    fair(fight(SENTINEL_PROTOTYPE as MiniBossSpec, 150, { orbit: 4, hurt: 0.4, seed: 777 }), SENTINEL_INTRO)
  })

  it('sweeps its beam and fires a creeping barrage, every shell into a ring marked a wind-up before', () => {
    // (Long enough for its dice: a minute without the beam came once in a hundred or so)
    const r = fight(SENTINEL_PROTOTYPE as MiniBossSpec, 120, { orbit: 4 })
    expect(r.acts).toContain('beam')
    expect(r.acts).toContain('mortar')
    expect(r.shells.length).toBeGreaterThanOrEqual(9)
    for (const s of r.shells) {
      expect(s.state).toBe('act')
      const ring = r.markers.find(mk => mk.x === s.x && mk.z === s.z && mk.t <= s.t - 0.6)
      expect(ring, `shell at ${s.t.toFixed(2)}`).toBeDefined()
    }
  })

  it('its drones catch shots from their side, break, come back; all three down overloads it', () => {
    const r = fight(SENTINEL_PROTOTYPE as MiniBossSpec, 4, { orbit: 4 })
    const { e, w } = r
    const m = e.challenge!.mem as SentinelMem
    const ai = SENTINEL_PROTOTYPE.behaviour
    const R = RING_R * SENTINEL_SCALE
    const y = RING_Y * SENTINEL_SCALE
    const at = (a: number, r0 = R) => shotAt(e.x + Math.sin(a) * r0, y, e.z + Math.cos(a) * r0)
    // A gap between two drones lets a shot by; a drone's side catches it.
    expect(ai.shot!(w, e, m, at(m.ringA + Math.PI / 3))).toBeUndefined()
    expect(ai.shot!(w, e, m, at(m.ringA + DRONE_ARC * 0.8))).toBe('catch')
    expect(m.droneHp[0]).toBe(DRONE_HP - 1)
    // Far from the ring (inside it, over it) is not the drones' business.
    expect(ai.shot!(w, e, m, at(m.ringA, R - 1.2))).toBeUndefined()
    expect(ai.shot!(w, e, m, shotAt(e.x + Math.sin(m.ringA) * R, y + 2, e.z + Math.cos(m.ringA) * R))).toBeUndefined()
    // A charged shot breaks one at once; then the ring has a hole there.
    expect(ai.shot!(w, e, m, { ...at(m.ringA), kind: 'charge1' } as Shot)).toBe('catch')
    expect(m.droneHp[0]).toBe(0)
    expect(ai.shot!(w, e, m, at(m.ringA))).toBeUndefined()
    // It comes back DRONE_BACK later.
    for (let k = 0; k < (DRONE_BACK + 0.2) * 60 && m.droneHp[0] === 0; k++) {
      if (e.state === 'stun') break
      updateMiniBoss(w, e, 1 / 60)
    }
    expect(m.droneHp[0]).toBe(DRONE_HP)
    // All three broken: an overload stun.
    for (let k = 0; k < 3; k++) {
      const a = m.ringA + (k / 3) * Math.PI * 2
      expect(ai.shot!(w, e, m, { ...at(a), kind: 'charge2' } as Shot)).toBe('catch')
    }
    expect(e.state).toBe('stun')
  })
})

describe('the new models: no two parts in one plane', () => {
  it('the Glitch Stalker', () => {
    const b = glitchStalkerParts()
    b.build()
    expect(coplanarOverlaps(b.partGeometries)).toBe(0)
  })

  it('the Saw Gyro and its blade', () => {
    for (const b of [sawGyroParts(), sawBladeParts()]) {
      b.build()
      expect(coplanarOverlaps(b.partGeometries)).toBe(0)
    }
  })

  it('the Sentinel Prototype', () => {
    const b = sentinelParts()
    b.build()
    expect(coplanarOverlaps(b.partGeometries)).toBe(0)
  })
})
