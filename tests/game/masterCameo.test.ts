// #225/#226: the Blaze and Frost Masters caught at work in the first room
// after the beam-in (`sim/stages/masterCameo.ts`): placed in that room on
// every seed and its mirror, clear of the room's puzzle and the walk, landing
// out of sight past the wall, the show's beats in order, the supplies spilled,
// the room's machines held asleep until it leaps.

import { describe, expect, it, vi } from 'vitest'

vi.mock('@/game/fx/markers', async () => {
  const { Mesh } = await import('three')
  return { makeBlobShadow: () => new Mesh(), makeTeleRing: () => new Mesh() }
})

import { Group, Mesh } from 'three'
import { CELL, type MapData } from '@/game/world/levelGen'
import { createNav, isSolidAt } from '@/game/world/nav'
import { generateMeltdown } from '@/game/world/stages/blaze'
import { generateGlacier } from '@/game/world/stages/cryo'
import { THEMES } from '@/game/world/themes'
import { roomAt } from '@/game/sim/lessons'
import {
  MasterCameo, cameoLanding, crateSpots, leverSpot, buildPress, buildFreezer, buildLever, buildIceBlock,
  NOTICE_AT, PANIC_FOR, AWAY_FOR, CROUCH, LEAP, BOLT_V
} from '@/game/sim/stages/masterCameo'
import type { ClimbBody } from '@/game/sim/climb'
import type { Enemy } from '@/game/sim/world'
import { coplanarPairs } from './coplanar'

const STAGES = [
  { name: 'Meltdown Descent', gen: generateMeltdown, boss: 'blazeMaster', theme: THEMES.blaze },
  { name: 'Glacier Run', gen: generateGlacier, boss: 'frostMaster', theme: THEMES.cryo }
] as const

/** Seeds that cover both the plain layout and its mirror. */
const maps = (gen: (s: number) => MapData): MapData[] => {
  const out: MapData[] = []
  for (let s = 1; out.length < 8 && s < 200; s++) out.push(gen(s * 7919))
  return out
}

const floorAt = (m: MapData, x: number, z: number) => m.terrain!.floor[Math.floor(z / CELL) * m.w + Math.floor(x / CELL)]!
const pitAt = (m: MapData, x: number, z: number) => !!m.terrain!.pit[Math.floor(z / CELL) * m.w + Math.floor(x / CELL)]

describe('the Master cameos: where they stand', () => {
  for (const st of STAGES) {
    it(`${st.name}: in the first room after the beam-in, every seed and mirror`, () => {
      const xs = new Set<number>()
      for (const m of maps(st.gen)) {
        const c = m.terrain!.cameo!
        expect(c.boss).toBe(st.boss)
        xs.add(Math.round(c.x))
        // The beam-in room's door opens into the cameo's room.
        const beam = m.rooms.find((r, id) => r.role === 'start' && id !== c.room && m.doors.some(d => (d.from === id && d.to === c.room) || (d.to === id && d.from === c.room)))
        expect(beam, 'beam-in room next to it').toBeTruthy()
        const nav = createNav(m)
        const lv = leverSpot(c)
        const spots: Array<[string, number, number]> = [['master', c.x, c.z], ['bed', c.bed.x, c.bed.z], ['away', c.away.x, c.away.z], ['lever', lv.x, lv.z], ...crateSpots(c).map(([x, z], n) => [`crate ${n}`, x, z] as [string, number, number])]
        const y = floorAt(m, c.x, c.z)
        for (const [what, x, z] of spots) {
          expect(roomAt(m, x, z), what).toBe(c.room)
          expect(isSolidAt(nav, x, z), what).toBe(false)
          expect(pitAt(m, x, z), what).toBe(false)
          expect(floorAt(m, x, z), what).toBe(y)
        }
        // The machine's back at a wall: a step behind the bed is solid.
        const back = [c.bed.x - Math.sin(c.bed.yaw) * 2.2, c.bed.z - Math.cos(c.bed.yaw) * 2.2]
        expect(isSolidAt(nav, back[0]!, back[1]!), 'machine against a wall').toBe(true)
        // Clear of the room's checkpoint cells, its foes' posts and the secret's buttons and panel.
        const t = m.terrain!
        for (const cp of t.checkpoints.filter(q => q.room === c.room)) {
          for (const k of cp.cells) {
            const cx = (k % m.w + 0.5) * CELL
            const cz = (Math.floor(k / m.w) + 0.5) * CELL
            expect(Math.hypot(cx - c.bed.x, cz - c.bed.z), 'bed off the checkpoint').toBeGreaterThan(2.5)
          }
        }
        for (const s of t.secrets?.filter(q => q.room === c.room) ?? []) {
          for (const b of [...s.buttons, s.panel]) expect(Math.hypot(b.x - c.bed.x, b.z - c.bed.z), 'bed off the secret').toBeGreaterThan(3)
        }
        for (const f of t.foes.filter(q => q.room === c.room)) {
          expect(Math.hypot(f.x - c.x, f.z - c.z), 'master off a foe').toBeGreaterThan(2.5)
          expect(Math.hypot(f.x - c.away.x, f.z - c.away.z), 'away off a foe').toBeGreaterThan(2)
        }
        for (const ch of t.chests?.filter(q => q.room === c.room) ?? []) expect(Math.hypot(ch.x - c.bed.x, ch.z - c.bed.z)).toBeGreaterThan(3)
        // The lorry's slot (Meltdown): the way back toward the corridor keeps off the rail.
        for (const r of t.rails ?? []) {
          const p0 = r.points[0]!
          expect(Math.abs(c.away.z - p0.z), 'away off the lorry').toBeGreaterThan(1.8)
        }
      }
      expect(xs.size, 'both a layout and its mirror').toBe(2)
    })

    it(`${st.name}: it lands out of sight past the wall, and its leap clears the walls`, () => {
      for (const m of maps(st.gen)) {
        const c = m.terrain!.cameo!
        const nav = createNav(m)
        const land = cameoLanding(m, nav, c)
        expect(land).not.toBeNull()
        const [lx, lz] = land!
        expect(roomAt(m, lx, lz)).toBe(c.next)
        expect(pitAt(m, lx, lz)).toBe(false)
        // The leap, as the feature flies it: no wall cell under the arc above it.
        const scene = new Group()
        const f = new MasterCameo(hostFor(m, scene, []).host, c, m.terrain!)
        const y0 = floorAt(m, c.away.x, c.away.z)
        const y1 = floorAt(m, lx, lz)
        const top = (f as unknown as { top: number }).top
        const wall = Math.max(m.terrain!.wallTop[c.room]!, m.terrain!.wallTop[c.next]!)
        for (let k = 1; k < 64; k++) {
          const u = k / 64
          const x = c.away.x + (lx - c.away.x) * u
          const z = c.away.z + (lz - c.away.z) * u
          if (!isSolidAt(nav, x, z)) continue
          expect(y0 + (y1 - y0) * u + top * 4 * u * (1 - u), `over the wall at u ${u.toFixed(2)}`).toBeGreaterThan(wall + 0.5)
        }
        f.dispose()
      }
    })
  }
})

type Pick = { kind: string; value: number }
const hostFor = (map: MapData, scene: Group, picks: Pick[], enemies: Enemy[] = []) => {
  const noop = () => {}
  const sfx: string[] = []
  const host = {
    map, nav: createNav(map), theme: map.terrain!.cameo!.boss === 'frostMaster' ? THEMES.cryo : THEMES.blaze,
    fx: { sparks: noop, riseRing: noop, emit: noop, orbBurst: noop },
    sfx: (n: string) => { sfx.push(n) },
    shake: noop,
    propParent: () => scene,
    enemies,
    spawnPickup: (kind: string, value: number) => { picks.push({ kind, value }) }
  } as never
  return { host, sfx }
}

const body = (x: number, z: number): ClimbBody => ({ x, z, y: 0, vx: 0, vz: 0, vy: 0, yaw: 0, ground: true } as ClimbBody)

describe('the Master cameos: the show', () => {
  for (const st of STAGES) {
    it(`${st.name}: waits for Flux, works three crates, panics, backs off, leaps and is gone; the room's machines wait`, () => {
      const m = st.gen(7919)
      const c = m.terrain!.cameo!
      const scene = new Group()
      const picks: Pick[] = []
      const guard = { room: c.room, awake: false, state: 'idle', boss: false, hold: false } as unknown as Enemy
      const { host, sfx } = hostFor(m, scene, picks, [guard])
      const f = new MasterCameo(host, c, m.terrain!)
      const actor = (f as unknown as { actor: Group }).actor
      // Flux in the beam-in room: nothing yet, the room's machine held.
      const beam = m.rooms.findIndex((r, id) => r.role === 'start' && id !== c.room)
      const br = m.rooms[beam]!
      const out = body((br.x0 + br.w / 2) * CELL, (br.z0 + br.h / 2) * CELL)
      for (let k = 0; k < 30; k++) f.update(0.1, k * 0.1, out, true)
      expect(f.started).toBe(false)
      expect(guard.hold).toBe(true)
      expect(picks.length).toBe(0)
      // Flux steps in.
      const r = m.rooms[c.room]!
      const inside = body((r.x0 + 1.5) * CELL, (r.z0 + r.h - 1.5) * CELL)
      expect(roomAt(m, inside.x, inside.z)).toBe(c.room)
      const step = (s: number) => { for (let k = 0; k < Math.round(s / (1 / 60)); k++) f.update(1 / 60, 0, inside, true) }
      step(0.1)
      expect(f.started).toBe(true)
      step(NOTICE_AT - 0.1)
      // Three crates done: 40 bolts, a repair and a weapon capsule.
      expect(picks.filter(p => p.kind === 'bolt').reduce((a, p) => a + p.value, 0)).toBe(8 * BOLT_V)
      expect(picks.map(p => p.kind).filter(k => k !== 'bolt').sort()).toEqual(['hp', 'we'])
      expect(sfx.filter(n => n === (c.machine === 'press' ? 'hitHeavy' : 'freeze')).length).toBe(3)
      // It turns to Flux.
      step(PANIC_FOR * 0.6)
      const toFlux = Math.atan2(inside.x - actor.position.x, inside.z - actor.position.z)
      expect(Math.abs(Math.atan2(Math.sin(actor.rotation.y - toFlux), Math.cos(actor.rotation.y - toFlux)))).toBeLessThan(0.15)
      expect(guard.hold).toBe(true)
      step(PANIC_FOR * 0.4 + AWAY_FOR)
      // Backed off to its spot by the way out, still held room.
      expect(Math.hypot(actor.position.x - c.away.x, actor.position.z - c.away.z)).toBeLessThan(0.05)
      expect(guard.hold).toBe(true)
      step(CROUCH + 0.1)
      // Up and away: the room's machine is let go.
      expect(guard.hold).toBe(false)
      expect(actor.position.y).toBeGreaterThan(floorAt(m, c.x, c.z) + 0.3)
      step(LEAP)
      expect(f.done).toBe(true)
      expect(actor.parent).toBeNull()
      // The machine and its lever stay.
      let meshes = 0
      scene.traverse(o => { if ((o as Mesh).isMesh) meshes++ })
      expect(meshes).toBeGreaterThan(0)
      expect(f.save()).toBe(1)
      f.dispose()
    })

    it(`${st.name}: resumed past its room, or restored after it played, it is gone and lets the room go`, () => {
      const m = st.gen(7919)
      const c = m.terrain!.cameo!
      const guard = { room: c.room, awake: false, state: 'idle', boss: false, hold: false } as unknown as Enemy
      const a = new MasterCameo(hostFor(m, new Group(), [], [guard]).host, c, m.terrain!)
      a.restore(1)
      expect(a.done).toBe(true)
      expect(guard.hold).toBe(false)
      const b = new MasterCameo(hostFor(m, new Group(), []).host, c, m.terrain!)
      const n = m.rooms[c.next]!
      b.update(0.1, 0, body((n.x0 + n.w / 2) * CELL, (n.z0 + n.h / 2) * CELL), true)
      expect(b.done).toBe(true)
      a.dispose()
      b.dispose()
    })
  }
})

describe('the loader and the crane feed the machine (#258)', () => {
  for (const st of STAGES) {
    it(`${st.name}: no crate moves by itself; the ram shoves it, the hook lets it fall; mirrored too`, () => {
      for (const m of maps(st.gen)) {
        const c = m.terrain!.cameo!
        const scene = new Group()
        const f = new MasterCameo(hostFor(m, scene, []).host, c, m.terrain!)
        type In = { crates: Array<{ p: { root: Group }; gone: boolean }>; mach: { ram: Group; hook: Group; head: Group; root: Group }; y0: number; t: number }
        const s = f as unknown as In
        const r = m.rooms[c.room]!
        const inside = body((r.x0 + 1.5) * CELL, (r.z0 + r.h - 1.5) * CELL)
        const at = (k: number) => s.crates[k]!.p.root.position
        const along = (k: number) => (at(k).x - c.bed.x) * c.queue.dx + (at(k).z - c.bed.z) * c.queue.dz
        // One on the bed, one on the loader, one on the hook over it
        expect([along(0), along(1), along(2)].map(v => +v.toFixed(2))).toEqual([0, 1.6, 1.6])
        expect([0, 1, 2].map(k => at(k).y - s.y0 > 1)).toEqual([false, false, true])
        // The machine's own x runs the way the crates come from, mirrored or not
        const ramWay = Math.sign(-(c.queue.dx * Math.cos(c.bed.yaw) - c.queue.dz * Math.sin(c.bed.yaw)))
        const was = [along(0), along(1), along(2)]
        const tops = [at(0).y, at(1).y, at(2).y]
        for (let n = 0; n < 60 * NOTICE_AT + 30; n++) {
          f.update(1 / 60, 0, inside, true)
          const out = s.mach.ram.position.x * ramWay
          expect(out).toBeGreaterThanOrEqual(0)
          for (let k = 0; k < 3; k++) {
            const q = s.crates[k]!
            if (q.gone) continue
            const moved = was[k]! - along(k)
            expect(moved, 'only ever toward the bed').toBeGreaterThanOrEqual(-1e-6)
            if (moved > 1e-6) {
              // …with the ram behind it, and it lies on the rollers
              expect(1.6 - along(k)).toBeCloseTo(out, 1)
              expect(at(k).y - s.y0).toBeCloseTo(0.25, 5)
            }
            expect(at(k).y).toBeLessThanOrEqual(tops[k]! + 1e-6)
            // Never two crates in one another
            for (let o = k + 1; o < 3; o++) if (!s.crates[o]!.gone) expect(Math.abs(along(k) - along(o)) > 1.1 || Math.abs(at(k).y - at(o).y) > 1.1, `crates ${k}/${o} at ${s.t.toFixed(2)}`).toBe(true)
            // …nor one under the press while its head is down
            if (c.machine === 'press' && moved > 1e-6) expect(along(k) > 1.25 || s.mach.head.position.y > 1.45, `head up at ${s.t.toFixed(2)}`).toBe(true)
            was[k] = along(k)
            tops[k] = at(k).y
          }
        }
        expect(s.crates.every(q => q.gone)).toBe(true)
        expect(s.mach.ram.position.x).toBeCloseTo(0, 5)
        f.dispose()
      }
    })
  }
})

describe('the Master cameos: models', () => {
  it('no two faces of a machine, its lever or an ice block fight in one plane', () => {
    for (const m of [buildPress(), buildPress(-1), buildFreezer(), buildFreezer(-1), buildLever()]) expect(coplanarPairs(m.parts)).toEqual([])
    const ice = buildIceBlock()
    expect(coplanarPairs([ice.geo])).toEqual([])
  })
})
