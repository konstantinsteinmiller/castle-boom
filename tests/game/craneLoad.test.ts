// A room crane's hanging crate (#134): nearly every playtester shot at it
// and wondered why a charged shot did nothing. A shot finds it where it
// hangs; it breaks once, leaves the hook empty, and stays gone after a
// delivery.
import { describe, expect, it } from 'vitest'
import { Group } from 'three'
import { RoomCrane, SHOW_TRAVEL, type RoomCraneHost } from '@/game/sim/roomCrane'
import { THEMES } from '@/game/world/themes'
import { planDecor, type CraneSpot } from '@/game/world/decor'
import { generateWakeUpCall } from '@/game/world/stages/tutorial'
import { createNav, isSolidAt } from '@/game/world/nav'
import { EYE_H, PITCH_MAX } from '@/game/sim/constants'

const spot = (carry: CraneSpot['carry']): CraneSpot =>
  ({ room: 0, x0: 0, z0: 0, x1: 16, z1: 12, alongX: true, y: 5.35, floor: 0, carry })

const makeHost = (): RoomCraneHost & { sounds: string[] } => {
  const sounds: string[] = []
  const parent = new Group()
  return {
    sounds,
    propParent: () => parent,
    sfx: (n: string) => { sounds.push(n) },
    fx: { sparks: () => {}, emit: () => {}, riseRing: () => {} } as unknown as RoomCraneHost['fx'],
    shake: () => {},
    player: { x: 0, z: 0 }
  }
}

describe('a room crane\'s hanging crate', () => {
  it('is hit where it hangs, not above or beside it', () => {
    const c = new RoomCrane(makeHost(), spot('crate'), THEMES.scrapyard)
    const at = c.loadAt()!
    expect(at.y).toBeGreaterThan(2)
    expect(c.shotHitsLoad(at.x, at.y, at.z, 0.2)).toBe(true)
    expect(c.shotHitsLoad(at.x, at.y + 2, at.z, 0.2)).toBe(false)
    expect(c.shotHitsLoad(at.x + 2, at.y, at.z, 0.2)).toBe(false)
    expect(c.shotHitsLoad(at.x, 1, at.z, 0.2)).toBe(false)
  })

  it('breaks once and leaves the hook empty, even after a delivery', () => {
    const host = makeHost()
    const c = new RoomCrane(host, spot('crate'), THEMES.scrapyard)
    const at = c.loadAt()!
    expect(c.breakLoad()).toEqual(at)
    expect(host.sounds).toContain('bonk')
    expect(c.loadAt()).toBeNull()
    expect(c.shotHitsLoad(at.x, at.y, at.z, 0.2)).toBe(false)
    expect(c.breakLoad()).toBeNull()
    // A delivery comes and goes: the broken crate does not come back.
    const box = new Group()
    c.deliver(box, 8, 6, 0, 1.15)
    for (let k = 0; k < 400; k++) c.update(1 / 60, k / 60)
    expect(c.loadAt()).toBeNull()
  })

  // The owner, 2026-12-15: a supply crate popping back onto the hook out of
  // nowhere read as bad design. Once a crane's crate is down, it stays down.
  it('never puts a new crate on its hook: after a supply drop, after a delivery', () => {
    const dropped = new RoomCrane(makeHost(), spot('crate'), THEMES.scrapyard)
    let landed = false
    expect(dropped.dropLoad(8, 6, 0, () => { landed = true })).toBe(true)
    for (let k = 0; k < 60 * 60; k++) dropped.update(1 / 60, k / 60)
    expect(landed).toBe(true)
    expect(dropped.loadAt()).toBeNull()
    expect(dropped.canDrop).toBe(false)
    // A delivery (the crate lesson) hands the hook's own crate down: none left on it.
    const delivering = new RoomCrane(makeHost(), spot('crate'), THEMES.scrapyard)
    delivering.deliver(new Group(), 8, 6, 0, 1.15)
    for (let k = 0; k < 60 * 60; k++) delivering.update(1 / 60, k / 60)
    expect(delivering.loadAt()).toBeNull()
  })

  // (Owner, 2026-12-26) The tutorial's first crane was "hard to notice at
  // all": as Flux walks in it rolls to the far side and sets its crate down.
  it('the training pad\'s crane shows its crate all the way across, to open floor by the wall opposite', () => {
    for (const seed of [1, 2, 3, 7]) {
      const map = generateWakeUpCall(seed)
      const show = map.craneShow!
      const sp = planDecor(map, 'scrapyard').cranes.find(c => c.room === show.room)!
      expect(sp.carry, `seed ${seed}`).toBe('crate')
      const host = makeHost()
      const blinks: Array<{ x: number; z: number }> = []
      host.fx = { ...host.fx, emit: (o: { x: number; z: number }) => { blinks.push({ x: o.x, z: o.z }) } } as unknown as RoomCraneHost['fx']
      const c = new RoomCrane(host, sp, THEMES.scrapyard)
      expect(c.covers(...show.from)).toBe(true)
      expect(c.covers(...show.to)).toBe(true)
      expect(Math.hypot(show.from[0] - show.to[0], show.from[1] - show.to[1])).toBeGreaterThan(8)
      const nav = createNav(map)
      for (let a = 0; a < 8; a++) expect(isSolidAt(nav, show.to[0] + Math.cos(a * Math.PI / 4) * 0.8, show.to[1] + Math.sin(a * Math.PI / 4) * 0.8)).toBe(false)
      c.park(...show.from)
      for (let k = 0; k < 600; k++) c.update(1 / 60, k / 60)
      c.unpark()
      let landed = -1
      expect(c.dropLoad(show.to[0], show.to[1], 0, () => { landed = 1 }, true)).toBe(true)
      let t = 0
      for (; landed < 0 && t < 10; t += 1 / 60) c.update(1 / 60, t)
      expect(t).toBeGreaterThan(SHOW_TRAVEL)
      expect(t).toBeLessThan(SHOW_TRAVEL + 1.5)
      // It blinks and clacks on the way, from the one side to the other.
      expect(host.sounds.filter(n => n === 'trapClick').length).toBeGreaterThanOrEqual(5)
      expect(Math.hypot(blinks[0]!.x - blinks.at(-1)!.x, blinks[0]!.z - blinks.at(-1)!.z)).toBeGreaterThan(5)
    }
  })

  it('stands still while its room is hidden, but never in the middle of a delivery', () => {
    const c = new RoomCrane(makeHost(), spot('crate'), THEMES.scrapyard)
    const room = c['crane'].root.parent!
    expect(c.resting).toBe(false)
    room.visible = false
    expect(c.resting).toBe(true)
    c.dropLoad(8, 6, 0, () => {})
    expect(c.resting).toBe(false)
  })

  it('a crane with nothing on its hook has nothing to hit', () => {
    const c = new RoomCrane(makeHost(), spot('none'), THEMES.scrapyard)
    expect(c.loadAt()).toBeNull()
    expect(c.breakLoad()).toBeNull()
  })

  it('the tutorial crane crate is in a shot\'s reach from the room floor', () => {
    for (const seed of [1, 2, 3, 7]) {
      const m = generateWakeUpCall(seed)
      const sp = planDecor(m, 'scrapyard').cranes.find(c => c.carry === 'crate')
      if (!sp) continue
      const at = new RoomCrane(makeHost(), sp, THEMES.scrapyard).loadAt()!
      // Standing a room's width off, the look's top still reaches it.
      const run = Math.max(sp.x1 - sp.x0, sp.z1 - sp.z0) / 2
      expect(Math.atan2(at.y - (sp.floor + EYE_H), run), `seed ${seed}`).toBeLessThan(PITCH_MAX)
    }
  })
})
