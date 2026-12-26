import { Group, Mesh, type BufferGeometry, type Object3D } from 'three'
import { buildHoloBossRig, poseBoss } from '../../models/bosses'
import { BOSSES } from '../../data/bosses'
import { dropGeometry, merge, paint, rbox, rcyl, sph, xform, type Rig } from '../../models/kit'
import { buildCrate, type PropMesh } from '../../models/props'
import { glowVC, outlineMat, toonVC } from '../../models/toon'
import { makeBlobShadow } from '../../fx/markers'
import { CELL, WALL_H, type CameoSpec, type MapData, type Terrain } from '../../world/levelGen'
import { hasLineOfSight, isSolidAt, type Nav } from '../../world/nav'
import { roomAt } from '../lessons'
import { CAMEO_CRATES, CAMEO_QUEUE_GAP, MASTER_LEVER, crateSpots, leverLean, leverSpot } from '../../world/cameoSpots'
import { leapTop } from '../scrapperCameo'
import { PoseEase, poseLever, poseMasterScratch, posePanic } from '../../models/cameoPoses'
import { CameoGait, walkEase } from '../cameoGait'
import type { CameoBody } from '../cameoDuel'
import { BOSS_GAIT } from '../../models/motion'
import type { ClimbBody, ClimbHost } from '../climb'
import type { PickupKind } from '../world'
import type { StageFeature } from '../stageFeatures'

/**
 * ─── #225/#226: a Core Master caught at work ─────────────────────────────────
 *
 * The room after the beam-in, on the Blaze and Frost stages. The sector's
 * Master stands at a machine of its own by the way out — the Blaze Master at
 * a press, the Frost Master at a freezer — with a row of supply crates. The
 * moment Flux steps in it gets to work: it pulls the lever, the press slams a
 * crate flat (the freezer blasts one into a block of ice that bursts), and the
 * supplies spill, one crate a second. Three seconds in it notices Flux: turns,
 * waves a hand in a panic for a second and a half, backs off toward the way
 * out for two seconds, never taking its eyes off him (caught, and quietly
 * leaving), then turns, crouches and leaps over the wall into the next room,
 * where it is gone as it lands. A hook to chase it on to its arena, as the
 * Scrapper's is in the tutorial (#224).
 *
 * It hits nothing, but Flux's shots find it (`sim/cameoDuel.ts`, #249). The room's machines are
 * held asleep while it is there (`Enemy.hold`) and let go as it leaps, so the
 * room's fight starts when the show ends. The machine stays, idle. Placed by
 * the stage (`Terrain.cameo`); appended last in the feature list (the
 * snapshot's slots). Once played, or resumed past its room, it is gone.
 */

/** The beats (s from Flux's first step in). */
export const WORK_EVERY = 1
export const WORK_CRATES = CAMEO_CRATES
export const NOTICE_AT = 3
export const PANIC_FOR = 1.5
export const AWAY_FOR = 2
export const CROUCH = 0.3
export const LEAP = 1.1
const QUEUE_GAP = CAMEO_QUEUE_GAP
const CRATE = 1.15
/** The machine's bed: its top over the floor (m). */
const BED_TOP = 0.25
/** What each crate spills: bolt pickups worth BOLT_V each, and a capsule. */
export const BOLT_V = 5
export const DROPS: ReadonlyArray<{ bolts: number; also?: PickupKind }> = [{ bolts: 3, also: 'hp' }, { bolts: 3 }, { bolts: 2, also: 'we' }]
/** Its leap's top over the walls under its arc (m). */
const CLEAR = 1

type Host = Pick<ClimbHost, 'fx' | 'sfx' | 'shake' | 'map' | 'nav' | 'theme' | 'propParent' | 'enemies' | 'spawnPickup'>

const smooth = (u: number): number => {
  const k = Math.max(0, Math.min(1, u))
  return k * k * (3 - 2 * k)
}

const wrap = (a: number): number => {
  let d = a
  while (d > Math.PI) d -= Math.PI * 2
  while (d < -Math.PI) d += Math.PI * 2
  return d
}

/** The floor's height under a point (m). */
const floorY = (map: MapData, x: number, z: number): number => {
  const i = Math.floor(x / CELL)
  const j = Math.floor(z / CELL)
  return map.terrain?.floor[j * map.w + i] ?? 0
}

/**
 * Where it comes down (pure, tests): of room `next`'s floor cells — not a
 * pit, not solid — the nearest to the aim that no cell of the cameo's room
 * can see (it lands, and goes, behind the walls). Null if none is hidden.
 */
export const cameoLanding = (map: MapData, nav: Nav, c: CameoSpec): [number, number] | null => {
  const t = map.terrain
  const from = map.rooms[c.room]
  const to = map.rooms[c.next]
  if (!t || !from || !to) return null
  const eyes: Array<[number, number]> = []
  for (let j = from.z0; j < from.z0 + from.h; j++) {
    for (let i = from.x0; i < from.x0 + from.w; i++) {
      const x = (i + 0.5) * CELL
      const z = (j + 0.5) * CELL
      if (roomAt(map, x, z) === c.room && !isSolidAt(nav, x, z)) eyes.push([x, z])
    }
  }
  let best: [number, number] | null = null
  let bd = Infinity
  for (let j = to.z0; j < to.z0 + to.h; j++) {
    for (let i = to.x0; i < to.x0 + to.w; i++) {
      const x = (i + 0.5) * CELL
      const z = (j + 0.5) * CELL
      if (roomAt(map, x, z) !== c.next || t.pit[j * map.w + i] || isSolidAt(nav, x, z)) continue
      const d = (x - c.aim.x) ** 2 + (z - c.aim.z) ** 2
      if (d >= bd || eyes.some(([ex, ez]) => hasLineOfSight(nav, ex, ez, x, z))) continue
      bd = d
      best = [x, z]
    }
  }
  return best
}

export { crateSpots, leverSpot }

// ─── The machines ─────────────────────────────────────────────────────────────

interface Machine {
  root: Group
  /** The part that works (the press's head; the freezer's nozzle glow). */
  head: Group
  parts: BufferGeometry[]
}

const HAZARD = '#f2b51f'
const DARK = '#2b2f3a'
const STEEL = '#7a8396'

/** A C-frame press, its column at the wall behind the bed and its arm over it
 *  (the head hangs from the arm on a telescoping rod; local +z into the room). */
export const buildPress = (): Machine => {
  const parts: BufferGeometry[] = [
    // Bed plate, sunk a little into the floor (no face on the floor's plane).
    xform(paint(rbox(1.6, BED_TOP + 0.05, 1.6, 0.06), DARK), [0, (BED_TOP - 0.05) / 2, 0]),
    xform(paint(rbox(1.3, 0.06, 1.3, 0.03), HAZARD), [0, BED_TOP + 0.02, 0]),
    // Column against the wall, arm out over the bed.
    xform(paint(rbox(1.0, 3.95, 0.7, 0.12), '#a8452a'), [0, 3.95 / 2 - 0.05, -1.15]),
    xform(paint(rbox(0.9, 0.5, 1.95, 0.12), '#a8452a'), [0, 3.7, -0.3]),
    xform(paint(rbox(1.05, 0.12, 0.75, 0.05), HAZARD), [0, 3.0, -1.15]),
    // Hydraulic cylinder on the arm, over the head.
    xform(paint(rcyl(0.3, 0.45, 0.05, 14), STEEL), [0, 4.12, 0])
  ]
  const headParts: BufferGeometry[] = [
    xform(paint(rbox(1.35, 0.6, 1.35, 0.1), '#c9572e'), [0, 0.3, 0]),
    xform(paint(rbox(1.42, 0.14, 1.42, 0.05), HAZARD), [0, 0.12, 0]),
    // The rod: up from the head into the arm (it slides in the arm's sleeve).
    xform(paint(rcyl(0.18, 2.4, 0.02, 12), STEEL), [0, 0.6 + 1.2, 0])
  ]
  return machine(parts, headParts, [xform(paint(sph(0.14, 10, 8), '#ff5a2a'), [0.3, 3.7, 0.69])])
}

/** A freezer cabinet against the wall, its nozzle out over the bed (a pad on
 *  the floor) at a crate's height; local +z into the room. */
export const buildFreezer = (): Machine => {
  const parts: BufferGeometry[] = [
    xform(paint(rbox(1.6, BED_TOP + 0.05, 1.6, 0.06), '#33475e'), [0, (BED_TOP - 0.05) / 2, 0]),
    xform(paint(rbox(1.3, 0.06, 1.3, 0.03), '#bfe9ff'), [0, BED_TOP + 0.02, 0]),
    // The cabinet at the wall behind the pad: housing, frosted lid, coils.
    xform(paint(rbox(1.8, 2.5, 0.9, 0.14), '#4f6d8f'), [0, 1.25, -1.55]),
    xform(paint(rbox(1.9, 0.22, 1.0, 0.1), '#e8f6ff'), [0, 2.6, -1.55]),
    ...[-0.55, 0, 0.55].map(x => xform(paint(rcyl(0.07, 2.0, 0.02, 8), '#8fc7ef'), [x, 1.2, -1.07])),
    // The nozzle arm, out over the pad at a crate's height.
    xform(paint(rbox(0.5, 0.5, 0.9, 0.12), '#33475e'), [0, 2.05, -0.75])
  ]
  const headParts: BufferGeometry[] = [
    xform(paint(rcyl(0.24, 0.55, 0.05, 14), STEEL), [0, 0, 0], [Math.PI / 2 + 0.6, 0, 0])
  ]
  const m = machine(parts, headParts, [xform(paint(sph(0.12, 10, 8), '#7ae8ff'), [0.6, 2.2, -1.08])])
  m.head.position.set(0, 2.0, -0.4)
  return m
}

const machine = (parts: BufferGeometry[], headParts: BufferGeometry[], glow: BufferGeometry[]): Machine => {
  const root = new Group()
  const body = merge(parts)
  const line = new Mesh(body, outlineMat(0.03))
  line.renderOrder = -1
  root.add(new Mesh(body, toonVC()), line, new Mesh(merge(glow), glowVC()))
  const head = new Group()
  const hg = merge(headParts)
  const hl = new Mesh(hg, outlineMat(0.03))
  hl.renderOrder = -1
  head.add(new Mesh(hg, toonVC()), hl)
  root.add(head)
  return { root, head, parts: [...parts, ...headParts] }
}

/** A floor lever: a base, and a yoke with a bar across it for a Master's big
 *  hand, which swings toward its puller. */
export const buildLever = (): { root: Group; handle: Group; parts: BufferGeometry[] } => {
  const { pivot, len } = MASTER_LEVER
  const parts = [
    xform(paint(rbox(0.66, 0.35, 0.42, 0.08), DARK), [0, 0.15, 0]),
    xform(paint(rbox(0.56, 0.06, 0.3, 0.02), HAZARD), [0, 0.33, 0])
  ]
  const handleParts = [
    ...[-0.245, 0.245].map(x => xform(paint(rbox(0.06, len + 0.06, 0.085, 0.02), STEEL), [x, len / 2, 0])),
    // The bar, a little past the yoke at both ends.
    xform(paint(rcyl(0.042, 0.6, 0.012, 12), '#e0322a'), [0, len, 0], [0, 0, Math.PI / 2])
  ]
  const root = new Group()
  const g = merge(parts)
  const l = new Mesh(g, outlineMat(0.02))
  l.renderOrder = -1
  root.add(new Mesh(g, toonVC()), l)
  const handle = new Group()
  handle.position.y = pivot
  handle.rotation.x = leverLean(0)
  const hg = merge(handleParts)
  const hl = new Mesh(hg, outlineMat(0.02))
  hl.renderOrder = -1
  handle.add(new Mesh(hg, toonVC()), hl)
  root.add(handle)
  return { root, handle, parts: [...parts, ...handleParts] }
}

/** An ice block round a crate (the freezer's work): opaque, a size over it. */
export const buildIceBlock = (): { mesh: Mesh; geo: BufferGeometry } => {
  const geo = merge([
    xform(paint(rbox(CRATE + 0.22, CRATE + 0.16, CRATE + 0.22, 0.18), '#bfe9ff'), [0, (CRATE + 0.16) / 2, 0]),
    xform(paint(rbox(0.5, 0.08, 0.3, 0.04), '#ffffff'), [-0.25, CRATE + 0.18, 0.2])
  ])
  return { mesh: new Mesh(geo, toonVC()), geo }
}

// ─── The feature ──────────────────────────────────────────────────────────────

export class MasterCameo implements StageFeature {
  private readonly rig: Rig
  private readonly actor = new Group()
  private readonly shade: Mesh
  private readonly mach: Machine
  private readonly lever: ReturnType<typeof buildLever>
  private readonly crates: Array<{ p: PropMesh; x: number; z: number; ice: Mesh | null; gone: boolean }> = []
  private readonly land: [number, number] | null
  private readonly y0: number
  private readonly y1: number
  private readonly top: number
  private readonly face: number
  private t = 0
  private idleT = 0
  private yaw: number
  private leapt = false
  private worked = -1
  /** Flux is in: the show runs. */
  started = false
  /** It has left; its actor and crates are gone (the machine stays). */
  done = false
  private released = false
  /** Its legs, stepped by how far it really goes (`CameoGait`). */
  private readonly gait: CameoGait
  private readonly ease = new PoseEase()

  constructor(private readonly h: Host, private readonly c: CameoSpec, t: Terrain) {
    this.found.boss = c.boss
    this.land = cameoLanding(h.map, h.nav, c)
    this.y0 = floorY(h.map, c.x, c.z)
    this.y1 = this.land ? floorY(h.map, this.land[0], this.land[1]) : this.y0
    const wallTop = Math.max(t.wallTop[c.room] ?? this.y0 + WALL_H, t.wallTop[c.next] ?? this.y1 + WALL_H)
    const solid = (x: number, z: number) => isSolidAt(h.nav, x, z)
    // `leapTop` measures from a floor at 0: the walls over the higher end.
    this.top = this.land ? leapTop([c.away.x, c.away.z], this.land, wallTop - Math.min(this.y0, this.y1) + CLEAR - 0.8, solid) : 0
    const parent = h.propParent(c.x, c.z)
    // The machine and its lever.
    this.mach = c.machine === 'press' ? buildPress() : buildFreezer()
    this.mach.root.position.set(c.bed.x, floorY(h.map, c.bed.x, c.bed.z), c.bed.z)
    this.mach.root.rotation.y = c.bed.yaw
    parent.add(this.mach.root)
    const lv = leverSpot(c)
    this.face = lv.face
    this.lever = buildLever()
    this.lever.root.position.set(lv.x, floorY(h.map, lv.x, lv.z), lv.z)
    this.lever.root.rotation.y = lv.face
    parent.add(this.lever.root)
    // The crates, the first on the bed.
    crateSpots(c).forEach(([x, z], n) => {
      const p = buildCrate(h.theme)
      p.root.position.set(x, floorY(h.map, x, z) + (n === 0 ? BED_TOP : 0), z)
      p.root.rotation.y = c.bed.yaw
      parent.add(p.root)
      let ice: Mesh | null = null
      if (c.machine === 'freezer') {
        ice = buildIceBlock().mesh
        ice.visible = false
        p.root.add(ice)
      }
      this.crates.push({ p, x, z, ice, gone: false })
    })
    // The Master, by his light sculpt on every device (`cameosReady`).
    this.rig = buildHoloBossRig(c.boss)
    this.rig.root.scale.setScalar(BOSSES[c.boss].scale)
    this.gait = new CameoGait(BOSS_GAIT[c.boss]!, BOSSES[c.boss].speed, BOSSES[c.boss].scale)
    this.actor.add(this.rig.root)
    this.actor.position.set(c.x, this.y0, c.z)
    this.yaw = lv.face
    this.actor.rotation.y = this.yaw
    this.gait.place(c.x, c.z, this.yaw)
    this.shade = makeBlobShadow(1.3)
    this.shade.position.set(c.x, this.y0 + 0.02, c.z)
    parent.add(this.actor, this.shade)
    poseBoss(this.rig, c.boss, 0, 'idle', 0, this.gait.m)
    poseLever(this.rig, c.boss, 0)
    this.pose(0)
  }

  /** Struck: it lights up. */
  private flash = 0

  /** What a shot finds (`CameoDuel`); null once it is gone. */
  get cameo(): CameoBody | null {
    if (this.done) return null
    const p = this.actor.position
    const b = this.found
    b.x = p.x
    b.y = p.y
    b.z = p.z
    return b
  }

  private readonly found = {
    boss: '', x: 0, y: 0, z: 0,
    struck: () => { this.flash = 1 },
    fall: (apart: (model: Object3D) => void) => {
      if (this.done) return
      // What is left of the supplies spills, his body falls apart.
      this.crates.forEach((_, n) => this.burst(n, this.c.machine === 'press' ? '#ffb04a' : '#bfe9ff'))
      apart(this.actor)
      this.finish()
    }
  }

  update(dt: number, _time: number, p: ClimbBody, playing: boolean): void {
    if (this.done) return
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 8)
      this.rig.material.emissive.setScalar(this.flash * 0.5)
    }
    this.hold()
    if (!playing) return
    if (!this.started) {
      const here = roomAt(this.h.map, p.x, p.z)
      // Resumed or arrived past its room: it is not waiting any more.
      if (here > this.c.room && here !== -1 && this.h.map.rooms[here]?.role !== 'start') {
        this.finish()
        return
      }
      this.idleT += dt
      this.gait.step(this.actor.position.x, this.actor.position.z, this.yaw, dt)
      poseBoss(this.rig, this.c.boss, this.idleT, 'idle', 0, this.gait.m)
      poseLever(this.rig, this.c.boss, 0)
      this.pose(0)
      if (here === this.c.room) this.started = true
      return
    }
    this.step(dt, p)
  }

  /** The room's machines asleep while it is there. */
  private hold(): void {
    if (this.released) return
    for (const e of this.h.enemies ?? []) {
      if (e.room === this.c.room && !e.awake && e.state !== 'dead' && !e.boss) e.hold = true
    }
  }

  private release(): void {
    if (this.released) return
    this.released = true
    for (const e of this.h.enemies ?? []) if (e.room === this.c.room && e.hold && !e.awake) e.hold = false
  }

  private step(dt: number, p: ClimbBody): void {
    const t0 = this.t
    this.t += dt
    const t = this.t
    const r = this.actor
    const id = this.c.boss
    const m = this.gait.m
    if (t < NOTICE_AT) {
      // At work: one crate a second.
      const n = Math.floor(t / WORK_EVERY)
      const u = (t % WORK_EVERY) / WORK_EVERY
      this.gait.step(r.position.x, r.position.z, this.yaw, dt)
      poseBoss(this.rig, id, t, 'idle', 0, m)
      // A haul, a moment held, and pushed back up.
      const pull = n < WORK_CRATES ? smooth(u / 0.25) * (1 - smooth((u - 0.4) / 0.35)) : 0
      poseLever(this.rig, id, pull)
      this.lever.handle.rotation.x = leverLean(pull)
      if (n < WORK_CRATES) this.work(n, u)
      if (n !== this.worked && n < WORK_CRATES) {
        this.worked = n
        this.h.sfx('trapClick', this.c.x, this.c.z)
      }
      return
    }
    this.pose(0)
    this.lever.handle.rotation.x = leverLean(0)
    const next = (at: number, secs: number): void => { if (t0 < at) this.ease.cut(this.rig, secs) }
    if (t < NOTICE_AT + PANIC_FOR) {
      next(NOTICE_AT, 0.22)
      // It turns to Flux and waves, panicked.
      this.turnTo(Math.atan2(p.x - r.position.x, p.z - r.position.z), dt, 9)
      // Turning on the spot: the feet shuffle round with it.
      this.gait.step(r.position.x, r.position.z, this.yaw, dt)
      poseBoss(this.rig, id, t, 'idle', 0, m)
      posePanic(this.rig, id, t)
      this.ease.ease(this.rig, dt)
      if (t0 < NOTICE_AT) {
        this.h.sfx('alert', r.position.x, r.position.z)
        this.h.fx.sparks(r.position.x, this.y0 + 2.9, r.position.z, '#ffe27a', 8, 3, 0.16)
      }
      return
    }
    const awayEnd = NOTICE_AT + PANIC_FOR + AWAY_FOR
    if (t < awayEnd) {
      // Caught: it backs off toward the way out, its eyes on Flux.
      next(NOTICE_AT + PANIC_FOR, 0.3)
      const u = (t - NOTICE_AT - PANIC_FOR) / AWAY_FOR
      // Steps off, keeps a pace, stops: the legs step by the distance covered.
      const e = walkEase(u)
      r.position.x = this.c.x + (this.c.away.x - this.c.x) * e
      r.position.z = this.c.z + (this.c.away.z - this.c.z) * e
      this.shade.position.set(r.position.x, this.y0 + 0.02, r.position.z)
      this.turnTo(Math.atan2(p.x - r.position.x, p.z - r.position.z), dt, 8)
      this.gait.step(r.position.x, r.position.z, this.yaw, dt)
      poseBoss(this.rig, id, t, 'idle', 0, m)
      poseMasterScratch(this.rig, id, t, t - NOTICE_AT - PANIC_FOR)
      this.ease.ease(this.rig, dt)
      return
    }
    // The turn, the crouch, the leap over the wall.
    const land = this.land
    if (!land) {
      this.finish()
      return
    }
    next(awayEnd, 0.2)
    const [bx, bz] = [this.c.away.x, this.c.away.z]
    this.turnTo(Math.atan2(land[0] - bx, land[1] - bz), dt, 12)
    const s = t - awayEnd
    if (s < CROUCH) {
      this.gait.step(bx, bz, this.yaw, dt)
      poseBoss(this.rig, id, t, 'tele', s / CROUCH, m)
      this.ease.ease(this.rig, dt)
      return
    }
    if (!this.leapt) {
      this.leapt = true
      this.h.sfx('jump', bx, bz)
      this.h.shake(0.25)
      this.h.fx.riseRing(bx, this.y0 + 0.1, bz, id === 'blazeMaster' ? '#ff7a2a' : '#8fe3ff', 1.6, 24)
      this.shade.visible = false
      // The fight starts as it goes.
      this.release()
    }
    const u = Math.min(1, (s - CROUCH) / LEAP)
    // Off the ground: legs tucked (the arc's distance is no walk).
    this.gait.air(1, dt)
    this.gait.place(r.position.x, r.position.z, this.yaw)
    poseBoss(this.rig, id, t, 'air', 1, m)
    r.position.set(bx + (land[0] - bx) * u, this.y0 + (this.y1 - this.y0) * u + this.top * 4 * u * (1 - u), bz + (land[1] - bz) * u)
    if (u >= 1) {
      this.h.sfx('stomp', land[0], land[1])
      this.h.shake(0.3)
      this.finish()
    }
  }

  private turnTo(want: number, dt: number, rate: number): void {
    this.yaw += wrap(want - this.yaw) * Math.min(1, dt * rate)
    this.actor.rotation.y = this.yaw
  }

  /** The machine's working part at rest (0) or down on its crate (1). */
  private pose(k: number): void {
    if (this.c.machine === 'press') this.mach.head.position.y = BED_TOP + CRATE * 0.18 + (1 - k) * (2.4 - BED_TOP - CRATE * 0.18)
  }

  /** Crate n's second at the machine: u 0..1. */
  private work(n: number, u: number): void {
    const c = this.crates[n]
    if (!c || c.gone) return
    const bed = this.crates[0]!
    if (this.c.machine === 'press') {
      // Down 0.25..0.42 (the crate squashed under it), the burst, up again.
      const down = u < 0.25 ? 0 : u < 0.42 ? (u - 0.25) / 0.17 : u < 0.8 ? 1 - (u - 0.42) / 0.38 : 0
      this.pose(down)
      const headY = this.mach.head.position.y - BED_TOP
      c.p.root.scale.y = Math.max(0.15, Math.min(1, headY / CRATE))
      if (u >= 0.42) this.burst(n, '#ffb04a')
    } else {
      // The blast 0.25..0.5 (ice grows round the crate), the burst at 0.62.
      const ice = c.ice!
      if (u >= 0.25 && u < 0.62) {
        ice.visible = true
        ice.scale.setScalar(Math.max(0.02, Math.min(1, (u - 0.25) / 0.25)))
        if (u < 0.5) this.frost(bed.x, bed.z)
      }
      if (u >= 0.62) this.burst(n, '#bfe9ff')
    }
    // The next crate slides onto the bed.
    const next = this.crates[n + 1]
    if (next && !next.gone && u >= 0.55) {
      const k = Math.min(1, (u - 0.55) / 0.3)
      // Every waiting crate moves up one place; the front one climbs the bed.
      this.crates.forEach((q, m) => {
        if (m <= n || q.gone) return
        const from = m - n
        const x0 = bed.x + this.c.queue.dx * QUEUE_GAP * from
        const z0 = bed.z + this.c.queue.dz * QUEUE_GAP * from
        q.p.root.position.x = x0 - this.c.queue.dx * QUEUE_GAP * k
        q.p.root.position.z = z0 - this.c.queue.dz * QUEUE_GAP * k
        if (m === n + 1) q.p.root.position.y = this.y0 + BED_TOP * Math.min(1, k * 1.5)
        q.x = q.p.root.position.x
        q.z = q.p.root.position.z
      })
    }
  }

  private frost(x: number, z: number): void {
    const a = this.c.bed.yaw
    // From the nozzle, down onto the pad.
    const nx = x - Math.sin(a) * 0.4
    const nz = z - Math.cos(a) * 0.4
    this.h.fx.emit({ x: nx, y: this.y0 + 2.0, z: nz, vx: Math.sin(a) * 1.5 + (Math.random() - 0.5), vy: -3.5, vz: Math.cos(a) * 1.5 + (Math.random() - 0.5), color: '#dff6ff', size: 0.3, sizeEnd: 0.6, life: 0.45, gravity: 2 })
  }

  private burst(n: number, color: string): void {
    const c = this.crates[n]
    if (!c || c.gone) return
    c.gone = true
    c.p.root.visible = false
    const h = this.h
    const x = this.crates[0]!.x
    const z = this.crates[0]!.z
    const y = this.y0 + BED_TOP + 0.5
    h.fx.sparks(x, y, z, color, 18, 7, 0.2)
    h.fx.orbBurst(x, y, z, color, 1)
    for (let k = 0; k < 10; k++) {
      h.fx.emit({ x, y, z, vx: (Math.random() - 0.5) * 6, vy: 2 + Math.random() * 3, vz: (Math.random() - 0.5) * 6, color: this.c.machine === 'freezer' ? '#e8f8ff' : '#8a5b3a', size: 0.26, sizeEnd: 0.08, life: 0.9, gravity: 9 })
    }
    h.sfx(this.c.machine === 'freezer' ? 'freeze' : 'hitHeavy', x, z)
    h.shake(this.c.machine === 'press' ? 0.22 : 0.12)
    const d = DROPS[n]
    if (!d || !h.spawnPickup) return
    for (let k = 0; k < d.bolts; k++) h.spawnPickup('bolt', BOLT_V, x, y, z)
    if (d.also) h.spawnPickup(d.also, 0, x, y, z)
  }

  /** Gone: its actor, its crates (the machine and the lever stay). */
  private finish(): void {
    if (this.done) return
    this.done = true
    this.release()
    this.pose(0)
    this.actor.removeFromParent()
    this.shade.removeFromParent()
    this.shade.geometry.dispose()
    dropGeometry(this.rig.root)
    this.rig.material.dispose()
    this.rig.glowMaterial.dispose()
    for (const c of this.crates) {
      c.p.root.removeFromParent()
      c.p.root.traverse(o => { if ((o as Mesh).isMesh) (o as Mesh).geometry.dispose() })
    }
  }

  save(): unknown {
    return this.started || this.done ? 1 : 0
  }

  restore(s: unknown): void {
    if (s) this.finish()
  }

  dispose(): void {
    this.finish()
    for (const o of [this.mach.root, this.lever.root] as Object3D[]) {
      o.removeFromParent()
      o.traverse(m => { if ((m as Mesh).isMesh) (m as Mesh).geometry.dispose() })
    }
  }
}
