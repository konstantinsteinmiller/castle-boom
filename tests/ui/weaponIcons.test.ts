// The special weapons' emblems: one for every weapon, inside its box, none a
// twin of another.
import { describe, expect, it } from 'vitest'
import { WEAPON_IDS } from '@/game/data/weapons'
import { WEAPON_SHAPES } from '@/components/icons/weaponIcons'

describe('weapon emblems', () => {
  it('every weapon has its own, in several tones, within the picture', () => {
    const seen = new Set<string>()
    for (const id of WEAPON_IDS) {
      const s = WEAPON_SHAPES[id]
      expect(new Set(s.map(q => q.f)).size, id).toBeGreaterThanOrEqual(3)
      expect(s.some(q => q.ink !== false), id).toBe(true)
      for (const q of s) {
        expect(q.d, id).not.toMatch(/NaN|undefined/)
        // (Polygons: every corner is a coordinate)
        if (!/[aAC]/.test(q.d)) for (const c of q.d.match(/-?\d+(\.\d+)?/g)!) { expect(+c, `${id} ${q.d}`).toBeGreaterThanOrEqual(0); expect(+c, `${id} ${q.d}`).toBeLessThanOrEqual(48) }
      }
      seen.add(s.map(q => q.d).join())
    }
    expect(seen.size).toBe(WEAPON_IDS.length)
  })
})
