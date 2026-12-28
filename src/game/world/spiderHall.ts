import { roofOfRoom, type MapData } from './levelGen'

/**
 * ─── The Arc Spider's hall (owner, 2026-12-28) ───────────────────────────────
 *
 * Her challenge room has walls three times as high as any other's, and a
 * ceiling: she walks up them and rests under it (`sim/miniBoss/arcSpider.ts`).
 * The mesh is `climbMesh.ts`'s, and no shot leaves the hall upwards
 * (`combat.ts`). A flat labyrinth has no such hall: there she takes to her thread.
 */

/** An ordinary room's walls over its floor (m), and how many times that hers are. */
const WALLS = 5
export const HALL_TIMES = 3
/** The ceiling's underside lies this far under the walls' tops (m): never in their plane. */
export const ROOF_IN = 0.3

export const raiseSpiderHall = (map: MapData): MapData => {
  const t = map.terrain
  const id = map.challenge?.room
  if (!t || id === undefined || Number.isFinite(roofOfRoom(map, id))) return map
  const r = map.rooms[id]!
  const floor = t.floor[r.z0 * map.w + r.x0]!
  const top = floor + WALLS * HALL_TIMES
  t.wallTop[id] = top
  t.roofs = [...(t.roofs ?? []), { room: id, y: top - ROOF_IN }]
  return map
}
