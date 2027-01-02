import type { BufferAttribute } from 'three'
import type { Figure } from '../battle/rig'
import { FORT_COLOR, castlePlan, type CastlePlan } from '../data/castles'
import { FIRST_BALLS, noLevels, type Levels } from '../data/upgrades'
import { DUEL_BALLS, type Side } from './state'

/** Whose walls are whose. */
export const SIDE_COLORS: readonly { wall: string; roof: string }[] = [
  { wall: FORT_COLOR, roof: '#2f56b8' },
  { wall: '#ea6a5c', roof: '#a82a3c' }
]

/**
 * How strong the five castles are for a duel (of the campaign's strength): each falls to
 * four or five good volleys. The same for both, and no coin changes it.
 */
const STRENGTH = [1, 1.2, 1.1, 0.95, 1]

/** The castle of one of the two: the campaign's own, in the player's colours. */
export const duelPlan = (n: number, side: Side): CastlePlan => {
  const p = castlePlan(n, 0, 'medium'), c = SIDE_COLORS[side]!
  return {
    ...p, color: c.wall, style: { ...p.style, roof: c.roof }, girt: 0, hp: Math.round(p.hp * STRENGTH[n - 1]!),
    // Blue has ice, Red has fire
    shooters: p.shooters.map((s, k) => ({ ...s, kind: k % 2 ? side ? 'fire' as const : 'ice' as const : 'cannon' as const }))
  }
}

/** Both have the same gun. */
export const DUEL_LEVELS: Levels = { ...noLevels(), balls: DUEL_BALLS - FIRST_BALLS, powder: 2, shell: 1, fort: 2 }

/** Red's own crew: what is blue on ours is red on theirs. Dyed once. */
const coats = new WeakMap<Figure, Figure>()
export const redCoat = (f: Figure): Figure => {
  let red = coats.get(f)
  if (!red) coats.set(f, red = dyed(f))
  return red
}
const dyed = (f: Figure): Figure => ({
  bones: f.bones,
  parts: f.parts.map(g => {
    const geo = g.clone(), c = geo.attributes.color as BufferAttribute
    for (let n = 0; n < c.count; n++) {
      const r = c.getX(n), b = c.getZ(n)
      if (b > r * 1.3) c.setXYZ(n, b, c.getY(n) * 0.5, r)
    }
    return geo
  })
})
