import { CELL, Cell, Ramp, cellCenter, type MapData, type SecretSpec } from '../levelGen'
import { mulberry32, shuffle } from '../rng'
import { STOREY } from '../climbGen'
import { Builder, finish, mirrorX, YAW_PX, YAW_NX, YAW_PZ, YAW_NZ } from './builder'
import { placeClimbs } from '../climbFeature'

/**
 * ─── Glacier Run (the cryo sector's story stage) ────────────────────────────
 *
 * The Frost Master's plant, a stage about footing: ICE cells (`Terrain.ice`,
 * `sim/stages/ice.ts`) keep Flux sliding once he lets go of the stick and
 * turn him slowly, and the pits under the ice edges hold SPIKES. Frost
 * throwers sweep a lane, ice pillars stand on an ice floor, icicles drop
 * where a shadow grows first.
 *
 *   1 Frozen lobby      the pad, a walled ice patch to learn on (a secret)
 *   2 Ice bridge        an ice walkway over spikes, a stepping stone, a
 *                       one-cell gap to dash-leap; an ice spur to bolts
 *   3 Frost lane        three frost throwers across a lane, safe rows between
 *   4 Light bridge      a spike gap only a bridge of light crosses: the switch
 *                       that flies over it, shot, lights it for four seconds
 *                       (#244, `sim/stages/neon.ts`)
 *   5 Two light bridges two gaps and an island, a faster switch over each,
 *                       three seconds, the second bridge a row aside
 *   6 Pillar hall       an ice floor round a wall of pillars; a cracked one
 *                       shot down is a shortcut
 *   7 Icicle hall       icicles over the walk, a chest by the door
 *   8 Slippery stairs   ice stairs down onto a landing among spikes, a
 *                       shuttle across
 *   9 Snowdrift cliff   a ladder up; a ledge across a spike gap holds the
 *                       borrowed weapon (a dash leap), a side ladder to a
 *                       capsule
 *  10 Slide puzzle      a sunken rink of slide plates (#245,
 *                       `sim/stages/slideIce.ts`): no steering, a push glides
 *                       to the next block; out at the far ledge, an epic cannon
 *                       five levels up in its chest. The way round: three
 *                       guard rooms, a champion Guardroid, an elite Bulwark, a
 *                       champion Glow Stalker, back in past the far ledge
 *                       (Its first step on the ice brings four drones; a crate
 *                       golem sleeps on a block in its middle.)
 *  11 Descent           terraces down to the boss shutter at y = 0; an elite
 *                       Ice Golem holds it shut
 *  12 Arena             the Frost Master
 *
 * Fair ice: nothing on the route asks for a turn on ice over a pit. The ice
 * runs straight at its spikes (the bridge, the stairs), every ice patch ends
 * on plain floor before a gap is leapt, and the pillar hall and the lobby
 * have walls, not pits, round their ice. Floors: the plant's upper level at
 * 9 m, the landing and the cliff's foot at 6, the arena at 0.
 *
 * Deterministic from the seed, which varies the details, never the route: a
 * mirrored layout, the bolts spur, which pillar is cracked, the frost and
 * icicle rhythms, the shuttle's pace, what the side ledge holds, the secret.
 */

const GRID_W = 51
const GRID_H = 40

/**
 * The slide puzzle's boards (blocks, in cells of its 9 × 9 room), found by
 * search and held to the rule by `tests/game/slideIce.test.ts`: six pushes from
 * the stairs, no shorter way from any ledge, one last push that gets out, and
 * from every plate Flux can stop on both stairs are still in reach.
 */
export const SLIDE_BOARDS: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  [[4, 1], [5, 4], [3, 5], [5, 5], [8, 5], [0, 6], [4, 7], [6, 8]],
  [[2, 4], [8, 4], [0, 5], [3, 6], [3, 7], [1, 8], [3, 8], [6, 8]],
  [[5, 3], [5, 4], [8, 4], [0, 5], [2, 5], [2, 7], [6, 7], [0, 8], [6, 8]]
]
/** The top of a block's snow over the plates (m; `models/stageProps/slideIce.ts`). */
export const SLIDE_BLOCK_TOP = 1.32
/** The puzzle's prize: this many item levels over the level's own chests. */
export const SLIDE_PRIZE_UP = 5

export const generateGlacier = (seed: number): MapData => {
  const rng = mulberry32(seed ^ 0xc7e0)
  const b = new Builder(GRID_W, GRID_H)
  const L = (n: number) => n * STOREY
  const half = STOREY / 2
  const TOP = L(3)
  const MID = L(2)

  // ── 1 Frozen lobby ────────────────────────────────────────────────────────
  // The pad, and a patch of ice across the walk to the door, walled all
  // round: the first slide ends on a wall, not a pit. A secret alcove behind
  // the north wall, its buttons on the west wall.
  b.addRoom(2, 2, 6, 5, 'start', 'hall', TOP)
  b.ice(4, 3, 6, 4)
  b.foe('turret', 7, 2, YAW_NX, [7, 2, 7, 2])
  b.foe('ground', 5, 5, YAW_NX, [5, 5, 7, 6])
  b.chest(2, 2, YAW_NX)
  b.checkpoint(3, 5, YAW_PX, [[2, 5], [3, 5], [2, 6], [3, 6]])
  lobbySecret(b, rng)
  // #226: the Frost Master at a freezer in the south-east corner, by the way
  // out, blasting supply crates to ice and shattering them; caught, it backs
  // off toward the corridor and leaps the east wall into the Ice bridge
  // (`sim/stages/masterCameo.ts`).
  b.cameo = {
    boss: 'frostMaster', machine: 'freezer', room: 0, next: 1,
    // North-west of the pad, so from the door Flux sees the pad beside it.
    x: 19.6, z: 17.4,
    bed: { x: 8 * CELL - 2.1, z: cellCenter(6), yaw: -Math.PI / 2 },
    queue: { dx: 0, dz: -1 },
    away: { x: 20.6, z: 15.2 },
    aim: { x: cellCenter(10), z: cellCenter(2) }
  }
  b.corridor(8, 4, 1, 0, 2, TOP)

  // ── 2 Ice bridge ──────────────────────────────────────────────────────────
  // A spike pit across the room; a one-cell ice walkway over it, straight at
  // a stepping stone of plain floor, then a one-cell gap to the far ledge:
  // a slide off the stone leaps it. An ice spur off the walkway to bolts.
  // On the far ledge the first Ice Golem (#246), at the back of it: a leap over
  // always has room to land.
  b.addRoom(10, 2, 7, 5, 'combat', 'spikes', TOP)
  b.pits(11, 2, 14, 6)
  b.pitKind(1, 'spikes')
  for (let i = 11; i <= 13; i++) b.pit[b.k(i, 4)] = 0
  b.ice(11, 4, 12, 4)
  const spur = rng() < 0.5 ? 11 : 12
  b.pit[b.k(spur, 3)] = 0
  b.pit[b.k(spur, 2)] = 0
  b.ice(spur, 3, spur, 3)
  b.rewards.push({ x: cellCenter(spur), z: cellCenter(2), y: TOP, room: 1, kind: 'bolts' })
  b.link([13, 4], [15, 4], 'leap')
  // A crumbling slab in the gap past the stepping stone: a careful walker's
  // bridge, if it is crossed before it drops into the spikes.
  b.crumble(14, 4, TOP, 1, 1)
  b.checkpoint(10, 4, YAW_PX, [[10, 2], [10, 3], [10, 4], [10, 5], [10, 6]])
  b.foe('turret', 16, 6, YAW_NX, [16, 6, 16, 6])
  // A Bulwark stands before the spur with the bolts: past its shield to the
  // reward, or by it along the walkway.
  b.foe('ground', spur, 3, YAW_PZ, [spur, 3, spur, 4], undefined, 'bulwark')
  b.foe('ground', 16, 3, YAW_NX, [16, 2, 16, 5], undefined, 'iceGolem')
  b.corridor(17, 4, 1, 0, 2, TOP)

  // ── 3 Frost lane ──────────────────────────────────────────────────────────
  // Frost throwers on the lane's side walls, each blasting across it on the
  // same period, staggered: between their rows the floor is always safe,
  // and each row is quiet for longer than it takes to cross.
  b.addRoom(19, 3, 9, 3, 'combat', 'frost', TOP)
  const frostPeriod = 3 + rng() * 0.4
  const frostOrder = shuffle(rng, [0, 1, 2])
  const nozzles: Array<[number, number, number]> = [[21, 3, 1], [23, 5, -1], [25, 3, 1]]
  nozzles.forEach(([i, j, dz], n) => b.vents.push({
    i, j, dx: 0, dz, y: TOP + 1, period: frostPeriod, phase: frostOrder[n]! * frostPeriod / 3, on: 1.1, room: 2, kind: 'frost'
  }))
  b.checkpoint(19, 4, YAW_PX, [[19, 3], [19, 4], [19, 5]])
  b.foe('ground', 26, 4, YAW_NX, [26, 3, 27, 5])
  b.corridor(28, 4, 1, 0, 2, TOP)

  lightBridges(b, TOP)

  // ── 6 Pillar hall ─────────────────────────────────────────────────────────
  // All ice but the entry row and the exit column. A wall of pillars splits
  // the hall; the way round is at its far end, past a lone pillar to steer
  // by. One pillar of the wall is cracked: shot down, it is the short way.
  const hall = b.addRoom(22, 8, 7, 6, 'combat', 'ice', TOP).id
  b.ice(23, 9, 28, 13)
  const cracked = 9 + Math.floor(rng() * 3)
  for (let j = 8; j <= 12; j++) b.icePillars.push({ i: 25, j, cracked: j === cracked, room: hall })
  b.icePillars.push({ i: 27, j: rng() < 0.5 ? 10 : 11, cracked: false, room: hall })
  b.icePillars.push({ i: 23, j: 9, cracked: false, room: hall })
  b.rewards.push({ x: cellCenter(22), z: cellCenter(8), y: TOP, room: hall, kind: 'we' })
  b.checkpoint(27, 8, YAW_PZ, [[26, 8], [27, 8], [28, 8]])
  b.foe('flyer', 24, 10, YAW_PX, [22, 8, 28, 13], [TOP, TOP + 3])
  // A Shade among the pillars (owner, 2026-12-21): it leaps them to reach Flux.
  b.foe('ground', 27, 13, YAW_NZ, [22, 8, 28, 13], undefined, 'shade')
  b.foe('ground', 23, 12, YAW_PX, [22, 11, 24, 13])
  b.corridor(21, 11, -1, 0, 2, TOP)

  // ── 7 Icicle hall ─────────────────────────────────────────────────────────
  // Icicles over the walk and to its sides, on one period, staggered: a ring
  // grows on the floor under one before it falls. A chest by the entry.
  const drips = b.addRoom(11, 10, 9, 3, 'combat', 'icicles', TOP).id
  const drip = 2.9 + rng() * 0.5
  const drops: Array<[number, number]> = [[17, 11], [16, 10], [15, 11], [14, 12], [13, 11]]
  const dropOrder = shuffle(rng, [0, 1, 2, 3, 4])
  drops.forEach(([i, j], n) => b.icicles.push({ i, j, y: TOP, period: drip, phase: dropOrder[n]! * drip / 5, room: drips }))
  b.chest(19, 10, YAW_NZ)
  b.checkpoint(19, 11, YAW_NX, [[19, 10], [19, 11], [19, 12]])
  b.foe('turret', 11, 10, YAW_PX, [11, 10, 11, 10])
  b.foe('ground', 14, 12, YAW_PX, [12, 10, 16, 12])
  // A champion Ice Golem at the end of the walk, past the last icicle.
  b.foe('ground', 12, 11, YAW_PX, [11, 10, 12, 12], undefined, 'iceGolem', undefined, undefined, { champion: true, hpMul: 0.72 })
  b.corridor(11, 13, 0, 1, 2, TOP)

  // ── 8 Slippery stairs ─────────────────────────────────────────────────────
  // A shelf, three-wide ice stairs straight down a storey onto a plain
  // landing among spikes, and a shuttle over the spikes to the far ledge.
  const stairs = b.addRoom(9, 15, 7, 6, 'combat', 'lift', MID).id
  b.level(9, 15, 11, 15, TOP)
  for (let i = 9; i <= 11; i++) {
    b.stair(i, 16, Ramp.NZ, MID + half, half)
    b.stair(i, 17, Ramp.NZ, MID, half)
  }
  b.ice(9, 16, 11, 17)
  b.pits(12, 15, 14, 20)
  b.pits(15, 15, 15, 16)
  b.pitKind(stairs, 'spikes')
  const shuttle = 2.3 + rng() * 0.7
  b.lifts.push({
    kind: 'h', hw: 1.46, hd: 1.46, ax: cellCenter(12), ay: MID, az: cellCenter(19), bx: cellCenter(14), by: MID, bz: cellCenter(19),
    travel: shuttle, wait: 1.4, phase: rng() * (shuttle + 1.4) * 2, room: stairs
  })
  b.checkpoint(10, 15, YAW_PZ, [[9, 15], [10, 15], [11, 15]])
  b.checkpoint(10, 19, YAW_PX, [[9, 18], [10, 18], [11, 18], [9, 19], [10, 19], [11, 19], [9, 20], [10, 20], [11, 20]])
  b.foe('flyer', 10, 20, YAW_PX, [9, 15, 15, 20], [MID, TOP])
  b.foe('flyer', 15, 18, YAW_NX, [9, 15, 15, 20], [MID, TOP])
  b.corridor(16, 19, 1, 0, 2, MID)

  // ── 9 Snowdrift cliff ─────────────────────────────────────────────────────
  // The cliff's foot, a ladder up to the upper ledge and the way on. Past a
  // one-cell spike gap off the upper ledge, the harder ledge with the
  // borrowed weapon (a dash leap there; back down is a drop to the foot).
  // A side ladder to a capsule nook over the foot.
  const cliff = b.addRoom(18, 15, 6, 6, 'combat', 'ladder', MID).id
  b.level(21, 17, 23, 20, TOP)
  b.pits(21, 16, 23, 16)
  b.level(21, 15, 23, 15, TOP)
  b.level(18, 15, 18, 15, TOP)
  b.pitKind(cliff, 'spikes')
  b.ladders.push({ i: 20, j: 19, di: 1, dj: 0, y0: MID, y1: TOP, side: false })
  b.ladders.push({ i: 18, j: 16, di: 0, dj: -1, y0: MID, y1: TOP, side: true })
  b.rewards.push({ x: cellCenter(18), z: cellCenter(15), y: TOP, room: cliff, kind: rng() < 0.5 ? 'hp' : 'we' })
  b.rewards.push({ x: cellCenter(22), z: cellCenter(15), y: TOP, room: cliff, kind: 'weapon' })
  b.link([22, 17], [22, 15], 'leap')
  b.checkpoint(18, 19, YAW_PX, [[18, 17], [18, 18], [18, 19], [18, 20]])
  b.foe('flyer', 19, 18, YAW_PX, [18, 15, 23, 20], [MID, TOP])
  b.foe('turret', 23, 20, YAW_NX, [23, 20, 23, 20])
  b.foe('ground', 19, 17, YAW_PX, [18, 16, 20, 18])
  b.corridor(22, 21, 0, 1, 4, TOP)

  // ── 10 Slide puzzle ────────────────────────────────────────────────────────
  slidePuzzle(b, seed, TOP, half)

  // ── 11 Descent ─────────────────────────────────────────────────────────────
  // Terraces a storey apart down to the floor in front of the boss shutter, which
  // stays shut until the elite Ice Golem before it is down.
  const descent = b.addRoom(26, 15, 6, 6, 'combat', 'descent', TOP).id
  b.level(27, 15, 27, 20, L(2))
  b.level(28, 15, 28, 20, L(1))
  b.level(29, 15, 31, 20, L(0))
  b.checkpoint(26, 19, YAW_PX, [[26, 15], [26, 16], [26, 17], [26, 18], [26, 19], [26, 20]])
  b.foe('turret', 27, 15, YAW_PZ, [27, 15, 27, 15])
  b.foe('turret', 28, 20, YAW_NZ, [28, 20, 28, 20])
  b.foe('ground', 30, 17, YAW_NX, [29, 15, 31, 20])
  b.foe('ground', 31, 19, YAW_NX, [29, 15, 31, 20], undefined, 'iceGolem', undefined, true, { hpMul: 0.6 })
  b.bossGuard = { room: descent, kind: 'iceGolem' }
  b.checkpoint(29, 16, YAW_PX, [
    [29, 15], [29, 16], [29, 17], [29, 18], [29, 19], [29, 20], [30, 15], [30, 16], [30, 17], [30, 18], [30, 19], [30, 20]
  ])
  b.corridor(32, 17, 1, 0, 2, L(0), true)

  // ── 12 Arena ──────────────────────────────────────────────────────────────
  b.addRoom(34, 14, 7, 7, 'boss', 'arena', L(0))
  // The Frost Master's arena: two sheets of slick ice and two frost
  // throwers on the walls (they chill Flux, never their master).
  {
    const room = b.rooms.length - 1
    b.ice(35, 15, 36, 16)
    b.ice(38, 18, 39, 19)
    b.vents.push({ i: 36, j: 14, dx: 0, dz: 1, y: L(0) + 1, period: 7, phase: 0, on: 1.1, room, kind: 'frost' })
    b.vents.push({ i: 38, j: 20, dx: 0, dz: -1, y: L(0) + 1, period: 7, phase: 3.5, on: 1.1, room, kind: 'frost' })
  }

  // The beam-in room: below the lobby, the pad out of the machines' sight.
  b.beamRoom(3, 8, 4, 3, 4, 7, 0, -1, 1)
  // Start: in the beam-in room, facing its door.
  const start = { x: cellCenter(4) + CELL / 2, z: cellCenter(9), yaw: YAW_NZ }
  // The weapon lesson room behind the boss, where the grid has room for it.
  // (Past the arena: the bridges of light lie north of it, the way round the
  // slide puzzle south.)
  b.exitRoom([1, 0])
  // In the lobby secret's alcove, beside the Repair Tank and against its end
  // wall: the puzzle's legendary chassis (#115: it was the Blaze level's
  // first chest). Last of the chests, so the others keep their ids.
  b.chest(4, 1, YAW_NX, { rarity: 'legendary', slot: 'chest', key: 'cryo.secret' })
  // Health on the landing before the boss door, for what the golem there took.
  b.rewards.push({ x: cellCenter(29), z: cellCenter(20), y: L(0), room: descent, kind: 'hp' })
  // The challenge room (`sim/challenge.ts`): west off the head of the
  // slippery stairs, its door at the end of the landing Flux steps onto
  // from the icicle hall — in view before he turns down the ice.
  b.challengeRoom(stairs, { mouth: { i: 9, j: 15, di: -1, dj: 0 } })
  slideDetour(b, TOP)
  // The wall climbs (`world/climbFeature.ts`), last: nothing above moves.
  placeClimbs(b, 'cryo', seed)
  const map = finish(b, start, seed)
  return rng() < 0.5 ? mirrorX(map) : map
}

/**
 * The bridges of light (#244): two rooms east of the Frost lane. A flying switch
 * drifts over each gap; hit, it lights the bridge for a few seconds. The first
 * room gives four and one gap to learn it, the second three, two gaps, a quicker
 * switch over each and its second bridge two rows aside, so it must be shot from
 * where the bridge starts. Too wide for a dash leap; hit from either side.
 */
const lightBridges = (b: Builder, top: number): void => {
  const one = b.addRoom(30, 1, 13, 5, 'combat', 'islands', top).id
  b.pits(33, 1, 35, 5)
  b.pitKind(one, 'spikes')
  b.bridge(33, 3, top, 3, 2, { fly: b.flySwitch([34, 1], [34, 4], top, [2.1, 2.5], 6.5, one), on: 4 })
  b.link([32, 4], [36, 4], 'bridge')
  b.link([36, 4], [32, 4], 'bridge')
  b.checkpoint(31, 4, YAW_PX, [[30, 1], [30, 2], [30, 3], [30, 4], [30, 5], [31, 1], [31, 2], [31, 3], [31, 4], [31, 5]])
  b.checkpoint(37, 4, YAW_PX, [[36, 1], [36, 2], [36, 3], [36, 4], [36, 5], [37, 1], [37, 2], [37, 3], [37, 4], [37, 5]])
  b.foe('ground', 40, 2, YAW_NX, [38, 1, 42, 5], undefined, 'trooper')
  b.corridor(41, 6, 0, 1, 1, top)

  const two = b.addRoom(30, 7, 13, 6, 'combat', 'islands', top).id
  b.pits(38, 7, 40, 12)
  b.pits(33, 7, 35, 12)
  b.pitKind(two, 'spikes')
  b.bridge(38, 8, top, 3, 2, { fly: b.flySwitch([39, 7], [39, 12], top, [2.1, 2.9], 5, two), on: 3 })
  b.bridge(33, 10, top, 3, 2, { fly: b.flySwitch([34, 12], [34, 7], top, [2.2, 3.2], 4.4, two), on: 3 })
  b.link([41, 9], [37, 9], 'bridge')
  b.link([37, 9], [41, 9], 'bridge')
  b.link([36, 10], [32, 10], 'bridge')
  b.link([32, 10], [36, 10], 'bridge')
  b.checkpoint(41, 8, YAW_NX, [[41, 7], [42, 7], [41, 8], [42, 8], [41, 9], [42, 9]])
  b.checkpoint(37, 10, YAW_NX, [[36, 7], [36, 8], [36, 9], [36, 10], [36, 11], [36, 12], [37, 7], [37, 8], [37, 9], [37, 10], [37, 11], [37, 12]])
  b.foe('ground', 31, 11, YAW_PX, [30, 9, 32, 12], undefined, 'hardhat')
  b.rewards.push({ x: cellCenter(42), z: cellCenter(12), y: top, room: two, kind: 'bolts' })
  b.rewards.push({ x: cellCenter(36), z: cellCenter(7), y: top, room: two, kind: 'we' })
  b.corridor(29, 8, -1, 0, 1, top)
}

/** The slide puzzle's room: its top left cell. Nine cells each way. */
const SX = 20
const SZ = 25

/**
 * The slide puzzle (#245). A ledge at the way in looks down on a rink a half
 * storey deep, stairs lead onto it; across a gap no leap carries, in plain
 * sight, the far ledge with the chest, half a storey higher. From there the way
 * on drops back down: nobody who took the way round climbs up to the chest.
 */
const slidePuzzle = (b: Builder, seed: number, top: number, half: number): void => {
  const low = top - half
  const high = top + half
  const room = b.addRoom(SX, SZ, 9, 9, 'combat', 'slide', top).id
  b.level(SX, SZ + 3, SX + 8, SZ + 8, low)
  b.level(SX + 3, SZ, SX + 5, SZ + 2, low)
  b.slide(SX, SZ + 3, SX + 8, SZ + 8)
  b.slide(SX + 3, SZ, SX + 5, SZ + 2)
  b.level(SX + 6, SZ, SX + 8, SZ + 2, high)
  b.stair(SX + 1, SZ + 2, Ramp.NZ, low, half)
  b.stair(SX + 7, SZ + 2, Ramp.NZ, low, half)
  b.stair(SX + 7, SZ + 1, Ramp.NZ, top, half)
  // (A roll of its own: the rest of the level keeps its dice.)
  const board = SLIDE_BOARDS[Math.floor(mulberry32((seed ^ 0x51de) >>> 0)() * SLIDE_BOARDS.length)]!
  for (const [i, j] of board) b.slideBlocks.push({ i: SX + i, j: SZ + j, room })
  // An elite crate golem asleep on the block nearest the rink's middle: shot at, it
  // wakes, and from up there it throws at whoever glides below.
  const [gi, gj] = [...board].sort((p, q) => Math.hypot(p[0] - 4, p[1] - 5) - Math.hypot(q[0] - 4, q[1] - 5))[0]!
  b.foe('ground', SX + gi, SZ + gj, YAW_NZ, [SX + gi, SZ + gj, SX + gi, SZ + gj], undefined, 'golem', undefined, true, { perch: SLIDE_BLOCK_TOP })
  b.slideFoot = [SX + 1, SZ + 3]
  b.slideGoal = [SX + 7, SZ + 2]
  b.checkpoint(SX + 1, SZ + 1, YAW_PZ, [[SX, SZ], [SX + 1, SZ], [SX + 2, SZ], [SX, SZ + 1], [SX + 1, SZ + 1], [SX + 2, SZ + 1]])
  b.checkpoint(SX + 7, SZ, YAW_NZ, [[SX + 6, SZ], [SX + 7, SZ], [SX + 8, SZ]])
  b.chest(SX + 8, SZ, YAW_NZ, { rarity: 'prototype', slot: 'buster', key: 'cryo.slide', up: SLIDE_PRIZE_UP })
  // Out: down a lip in the passage (the room's own cells: the way round ends
  // in them), to the Descent's door.
  for (let j = SZ - 3; j < SZ; j++) {
    const k = b.k(SX + 6, j)
    b.cell[k] = Cell.Room
    b.room[k] = room
    b.floor[k] = j === SZ - 3 ? top : high
  }
  b.corridor(SX + 6, SZ - 4, 0, -1, 1, top)
}

/**
 * The way round it: west off the first ledge, three rooms one after the other
 * under and past the rink, each shut until its machine is down, back in below
 * the far ledge. After every other room, so no room's number moves.
 */
const slideDetour = (b: Builder, top: number): void => {
  const from = b.rooms.findIndex((_, id) => b.sections[id] === 'slide')
  const way = (cells: Array<[number, number]>, from: number, to: number, second = false): void => {
    for (const [i, j] of cells) {
      const k = b.k(i, j)
      b.cell[k] = Cell.Corridor
      b.floor[k] = top
    }
    const [i, j] = cells[cells.length - 1]!
    const [pi, pj] = cells[cells.length - 2]!
    b.doors.push({
      id: b.doors.length, i, j, axis: i !== pi ? 'x' : 'z', dir: (i !== pi ? i - pi : j - pj) as 1 | -1, from, to, boss: false,
      ...(second ? { shortcut: true } : {})
    })
  }
  const brute = b.sideRoom(12, 23, 6, 7, 'hall', top)
  const bulwark = b.sideRoom(15, 35, 17, 4, 'hall', top)
  const stalker = b.sideRoom(30, 22, 6, 7, 'hall', top)
  way([[19, 25], [18, 25]], from, brute)
  way([[16, 30], [16, 31], [16, 32], [16, 33], [16, 34]], brute, bulwark)
  way([[31, 34], [31, 33], [31, 32], [31, 31], [31, 30], [31, 29]], bulwark, stalker)
  way([[29, 22], [28, 22], [27, 22]], stalker, from, true)
  b.guards.push(brute, bulwark, stalker)
  b.detours.push(brute, bulwark, stalker)
  b.checkpoint(17, 25, YAW_NX, [[16, 24], [16, 25], [16, 26], [17, 24], [17, 25], [17, 26]])
  b.checkpoint(16, 35, YAW_PZ, [[15, 35], [16, 35], [17, 35]])
  b.checkpoint(31, 28, YAW_NZ, [[30, 28], [31, 28], [32, 28]])
  b.foe('ground', 14, 27, YAW_PX, [12, 23, 17, 29], undefined, 'brute', undefined, undefined, { champion: true })
  b.foe('ground', 25, 36, YAW_NX, [18, 35, 31, 38], undefined, 'bulwark', undefined, true)
  b.foe('ground', 33, 24, YAW_PZ, [30, 22, 35, 28], undefined, 'stalker', undefined, undefined, { champion: true })
  b.coverPillar(21, 36, 0.8)
  b.coverPillar(28, 37, 0.8)
  b.rewards.push({ x: cellCenter(31), z: cellCenter(37), y: top, room: bulwark, kind: 'hp' })
}

/**
 * The lobby's secret: three buttons on the west wall, the false wall on the
 * north wall, a Repair Tank in the alcove behind it. The seed picks the
 * puzzle and its answer (never the all-off start, never the all-red one).
 */
const lobbySecret = (b: Builder, rng: () => number): void => {
  const kinds: Array<SecretSpec['kind']> = ['lights', 'color', 'cycle']
  const kind = kinds[Math.floor(rng() * 3)]!
  const buttons: Array<[number, number, 'w', number]> = [[2, 3, 'w', 0], [2, 4, 'w', 1], [2, 5, 'w', 2]]
  let target: number[] = []
  let key: number | undefined
  if (kind === 'lights') {
    const pick = 1 + Math.floor(rng() * 6)
    target = [pick & 1, (pick >> 1) & 1, (pick >> 2) & 1]
  } else if (kind === 'cycle') {
    target = [0, 0, 0].map(() => Math.floor(rng() * 4))
    if (!target.some(c => c > 0)) target[1] = 1 + Math.floor(rng() * 3)
  } else {
    // Two of one colour, one of another: the key is the pair's colour.
    key = Math.floor(rng() * 4)
    const other = (key + 1 + Math.floor(rng() * 3)) % 4
    const odd = Math.floor(rng() * 3)
    buttons.forEach((bt, n) => { bt[3] = n === odd ? other : key! })
  }
  b.secret(0, kind, [4, 1, 5, 1], { i: 5, j: 1, axis: 'z' }, buttons, target, 'tank', key)
}
