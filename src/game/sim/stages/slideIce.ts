import type { Group } from 'three'
import { CELL, Cell, Ramp, cellCenter, type MapData, type Terrain } from '../../world/levelGen'
import { floorAt } from '../../world/nav'
import { BLOCK_H, BLOCK_HALF, buildSlideBlocks, buildSlidePlates, type SlidePlates } from '../../models/stageProps/slideIce'
import type { ParticleSpec } from '../../fx/particles'
import { createEnemy } from '../enemies'
import { roomAt } from '../lessons'
import type { ClimbBody, ClimbHost } from '../climb'
import { AtlasCue, type StageFeature } from '../stageFeatures'

/**
 * ─── Slide ice (Glacier Run's puzzle, #245) ──────────────────────────────────
 *
 * On a slide plate (`Terrain.slide`) there is no walking and no steering: a
 * push of the stick (or a dash, or the run-up over the rink's edge) sends Flux
 * straight along the row or the column nearest to it, and he glides until a
 * block, the rink's rim or a wall stops him. There he stands in the middle of
 * the plate and picks the next way. Plain floor (the stairs out) ends the
 * glide and gives him his feet back. Looking and shooting work all the while.
 *
 * `slideFrom` is the whole rule, on cells alone: the sim, the layout's test
 * and the playthrough bot all ask it.
 */

/** Top speed of a glide (m/s) and how fast it gets there (m/s²). */
export const GLIDE_V = 10.5
const GLIDE_A = 30
const START_V = 4.5
/** He runs this far past the plate's middle (m) into what stops him: just
 *  short of its face, then settles back over SETTLE s. */
const CONTACT = 0.8
const SETTLE = 0.16
/** A push this fast (m/s) starts a glide. */
const PUSH_V = 1.2
/** He leaves the ice at this speed (m/s). */
const EXIT_V = 4.5
/** Quiet between two "that way is blocked" ticks (s). */
const BLOCKED_GAP = 0.5

export type Way = readonly [number, number]
export const WAYS: readonly Way[] = [[0, -1], [1, 0], [0, 1], [-1, 0]]

/** May a glide pass from cell `k` to its neighbour (ni, nj)? */
const open = (map: MapData, k: number, ni: number, nj: number, di: number, dj: number): boolean => {
  const t = map.terrain!
  if (ni < 0 || nj < 0 || ni >= map.w || nj >= map.h) return false
  const n = nj * map.w + ni
  if (map.cell[n] === Cell.Void || t.pit[n] || map.navBlock[n]) return false
  if (t.slide![n]) return Math.abs(t.floor[n]! - t.floor[k]!) < 0.01
  // Plain floor: a way out only where it starts level with the ice (a stair's foot).
  if (Math.abs(t.floor[n]! - t.floor[k]!) > 0.01) return false
  return !t.ramp[n] || rampUp(t.ramp[n]!, di, dj)
}
/** A stair entered at its foot: uphill is the way he goes (`Ramp`). */
const rampUp = (r: number, di: number, dj: number): boolean =>
  (r === Ramp.PX && di === 1) || (r === Ramp.NX && di === -1) || (r === Ramp.PZ && dj === 1) || (r === Ramp.NZ && dj === -1)

/**
 * Where a push from slide cell `k` along (di, dj) ends: `to` the cell he stops
 * in, `out` true if that is plain floor past the ice. `to === k`: blocked.
 */
export const slideFrom = (map: MapData, k: number, di: number, dj: number): { to: number; out: boolean } => {
  const t = map.terrain!
  let at = k
  for (;;) {
    const i = at % map.w
    const j = (at - i) / map.w
    if (!open(map, at, i + di, j + dj, di, dj)) return { to: at, out: false }
    at += dj * map.w + di
    if (!t.slide![at]) return { to: at, out: true }
  }
}

interface Glide { di: number; dj: number; to: number; out: boolean; v: number; settle: number }

export class SlideIceFeature implements StageFeature {
  private readonly host: ClimbHost
  private readonly t: Terrain
  private readonly plates: SlidePlates
  private readonly blocks: Group
  private readonly cue: AtlasCue | null = null
  private run: Glide | null = null
  private blockedT = 0
  private trailD = 0
  /** Pushes made since he last stood on plain floor (the bot and the tests read it). */
  pushes = 0
  /** He has slid to the far side once (`t.slideGoal`): the chime comes once. */
  solved = false
  /** The four drones over the ice have come (once a mission). */
  drones = false
  private puff: ParticleSpec = { x: 0, y: 0, z: 0, vx: 0, vy: 0.7, vz: 0, color: '#d6f4ff', size: 0.35, sizeEnd: 0.8, life: 0.45, drag: 2 }

  constructor(host: ClimbHost, t: Terrain) {
    this.host = host
    this.t = t
    const W = host.map.w
    const cells: Array<{ x0: number; z0: number; y: number }> = []
    for (let k = 0; k < t.slide!.length; k++) if (t.slide![k]) cells.push({ x0: (k % W) * CELL, z0: Math.floor(k / W) * CELL, y: t.floor[k]! })
    this.plates = buildSlidePlates(cells)
    const at = (t.slideBlocks ?? []).map(b => ({ x: cellCenter(b.i), z: cellCenter(b.j), y: t.floor[b.j * W + b.i]! }))
    this.blocks = buildSlideBlocks(at)
    const mid = cells[Math.floor(cells.length / 2)]!
    const room = host.propParent(mid.x0 + CELL / 2, mid.z0 + CELL / 2)
    room.add(this.plates.mesh, this.blocks)
    // (Solid for whoever drops in over one; a glide never touches them.)
    for (const b of at) host.nav.props.push({ x: b.x, z: b.z, r: BLOCK_HALF, active: true })
    if (t.slideFoot) {
      const [i, j] = t.slideFoot
      this.cue = new AtlasCue(host, 'hint.cryo.slide', cellCenter(i), cellCenter(j), t.floor[j * W + i]! + 1.5, 7, 2.5)
    }
  }

  private cellAt(x: number, z: number): number {
    const i = Math.floor(x / CELL)
    const j = Math.floor(z / CELL)
    return i < 0 || j < 0 || i >= this.host.map.w || j >= this.host.map.h ? -1 : j * this.host.map.w + i
  }

  private onIce(p: ClimbBody): boolean {
    const k = this.cellAt(p.x, p.z)
    return k >= 0 && !!this.t.slide![k] && p.ground && p.ladder < 0 && p.plat < 0 && p.mantle <= 0
  }

  locksMove(): boolean { return !!this.run }

  get gliding(): boolean { return !!this.run }

  update(dt: number, time: number, p: ClimbBody, playing: boolean): void {
    this.plates.tick(time)
    this.blockedT = Math.max(0, this.blockedT - dt)
    this.cue?.update(p, playing)
    const k = this.cellAt(p.x, p.z)
    // Off the ice by some other way (a restart at a checkpoint): no glide is left over.
    if (this.run && (k < 0 || !this.t.slide![k])) this.run = null
  }

  carry(p: ClimbBody, out: [number, number], dt: number): boolean {
    if (!this.onIce(p)) return false
    if (!this.drones) this.beamDrones(p)
    const map = this.host.map
    const k = this.cellAt(p.x, p.z)
    const cx = cellCenter(k % map.w)
    const cz = cellCenter(Math.floor(k / map.w))
    const y = floorAt(this.host.nav, p.x, p.z, p.y)
    if (y > -Infinity) p.y = y
    p.vy = 0
    p.air = 0
    p.safeY = p.y
    const ease = Math.min(1, dt * 14)
    if (!this.run) {
      const v = Math.hypot(p.vx, p.vz)
      if (v >= PUSH_V) this.push(p, k, v)
      if (!this.run) {
        // At rest: he stands still in the middle of his plate.
        out[0] = p.x + (cx - p.x) * ease
        out[1] = p.z + (cz - p.z) * ease
        return true
      }
    }
    const g = this.run!
    const ti = g.to % map.w
    const tj = Math.floor(g.to / map.w)
    const tx = cellCenter(ti)
    const tz = cellCenter(tj)
    if (g.settle > 0) {
      const u = Math.min(1, dt / g.settle)
      out[0] = p.x + (tx - p.x) * u
      out[1] = p.z + (tz - p.z) * u
      g.settle -= dt
      p.vx = p.vz = 0
      if (g.settle <= 0) this.run = null
      return true
    }
    g.v = Math.min(GLIDE_V, g.v + GLIDE_A * dt)
    // On his row (or column) within a step or two, wherever he came in.
    let x = g.di ? p.x + g.di * g.v * dt : p.x + (tx - p.x) * ease
    let z = g.dj ? p.z + g.dj * g.v * dt : p.z + (tz - p.z) * ease
    p.vx = g.di * g.v
    p.vz = g.dj * g.v
    if (g.out) {
      // Over the edge onto plain floor: his feet again, at a walk.
      if (this.cellAt(x, z) === g.to) {
        p.vx = g.di * EXIT_V
        p.vz = g.dj * EXIT_V
        const f = floorAt(this.host.nav, x, z, p.y)
        if (f > -Infinity) p.y = f
        this.run = null
        this.pushes = 0
        const goal = this.t.slideGoal
        if (goal && goal[1] * map.w + goal[0] === g.to && !this.solved) {
          this.solved = true
          this.host.sfx('relayChime', x, z)
          this.host.fx.riseRing(x, p.y + 0.1, z, '#9be8ff', 1.2, 22)
        }
      }
    } else {
      const left = (tx - x) * g.di + (tz - z) * g.dj
      if (left <= -CONTACT) {
        x = g.di ? tx + g.di * CONTACT : x
        z = g.dj ? tz + g.dj * CONTACT : z
        this.hit(x + g.di * 0.6, p.y, z + g.dj * 0.6)
        g.settle = SETTLE
        p.vx = p.vz = 0
      }
    }
    out[0] = x
    out[1] = z
    this.spray(p, g, dt)
    return true
  }

  /** His first step on the ice (#246): four drones beam in over the rink, one of
   *  each: the blue one shields the rest, the green one mends them, the red one
   *  and the violet one shoot. They hang on the far side, so the first push is
   *  his. */
  private beamDrones(p: ClimbBody): void {
    this.drones = true
    const { host, t } = this
    const W = host.map.w
    let x0 = Infinity, z0 = Infinity, x1 = 0, z1 = 0
    for (let k = 0; k < t.slide!.length; k++) {
      if (!t.slide![k]) continue
      x0 = Math.min(x0, (k % W) * CELL)
      x1 = Math.max(x1, (k % W + 1) * CELL)
      z0 = Math.min(z0, Math.floor(k / W) * CELL)
      z1 = Math.max(z1, (Math.floor(k / W) + 1) * CELL)
    }
    const fy = p.y
    // Down the room from the stairs: the shooters in front, the helpers behind.
    const kinds = [{ armored: true }, {}, { burst: true }, { repair: true }]
    const spots = [[0.5, 0.45], [0.18, 0.6], [0.82, 0.6], [0.5, 0.85]]
    kinds.forEach((opt, n) => {
      const x = x0 + (x1 - x0) * spots[n]![0]!
      const z = z0 + (z1 - z0) * spots[n]![1]!
      const room = roomAt(host.map, x, z)
      const e = createEnemy('heli', host.enemyLevel, x, z, room, { element: host.encounters.element, ...opt })
      e.floor = fy
      e.hover = [fy, fy + 3]
      e.leash = [x0 + 1, z0 + 1, x1 - 1, z1 - 1]
      e.awake = true
      e.state = 'alert'
      e.st = 0
      e.yaw = Math.atan2(p.x - x, p.z - z)
      host.addEnemy(e)
      host.fx.riseRing(x, fy + 1.4, z, '#ffe13d', 0.8, 12)
    })
    host.sfx('alert', p.x, p.z)
  }

  /** The stick's way, snapped to the nearest of the four. */
  private push(p: ClimbBody, k: number, v: number): void {
    const alongX = Math.abs(p.vx) >= Math.abs(p.vz)
    const di = alongX ? Math.sign(p.vx) : 0
    const dj = alongX ? 0 : Math.sign(p.vz)
    const s = slideFrom(this.host.map, k, di, dj)
    p.path = null
    if (s.to === k) {
      p.vx = p.vz = 0
      if (this.blockedT <= 0) {
        this.blockedT = BLOCKED_GAP
        this.host.sfx('tink', p.x, p.z)
      }
      return
    }
    this.run = { di, dj, to: s.to, out: s.out, v: Math.min(GLIDE_V, Math.max(START_V, v)), settle: 0 }
    this.pushes++
    this.trailD = 0
    this.host.sfx('slide', p.x, p.z)
  }

  private hit(x: number, y: number, z: number): void {
    this.host.sfx('bonk', x, z)
    this.host.shake(0.08)
    this.host.fx.sparks(x, y + 0.7, z, '#e4f8ff', 10, 4, 0.2)
  }

  private spray(p: ClimbBody, g: Glide, dt: number): void {
    this.trailD += g.v * dt
    if (this.trailD < 0.8) return
    this.trailD = 0
    const s = this.puff
    s.x = p.x - g.di * 0.3
    s.y = p.y + 0.1
    s.z = p.z - g.dj * 0.3
    s.vx = -g.di * 1.5
    s.vz = -g.dj * 1.5
    this.host.fx.emit(s)
  }

  /** A shot that meets a block stops on it. */
  shotHits(x: number, y: number, z: number, r: number, _charge: number): boolean {
    for (const b of this.t.slideBlocks ?? []) {
      const fy = this.t.floor[b.j * this.host.map.w + b.i]!
      if (y < fy - 0.2 || y > fy + BLOCK_H + 0.15 + r) continue
      if (Math.abs(x - cellCenter(b.i)) > BLOCK_HALF + r || Math.abs(z - cellCenter(b.j)) > BLOCK_HALF + r) continue
      this.host.sfx('tink', x, z)
      return true
    }
    return false
  }

  save(): unknown {
    return { cue: this.cue?.said ? 1 : 0, solved: this.solved ? 1 : 0, drones: this.drones ? 1 : 0 }
  }

  restore(s: unknown): void {
    const o = s as { cue?: unknown; solved?: unknown; drones?: unknown } | null
    if (!o || typeof o !== 'object') return
    if (this.cue) this.cue.said = o.cue === 1
    this.solved = o.solved === 1
    this.drones = o.drones === 1
  }

  dispose(): void {
    this.plates.mesh.geometry.dispose()
    this.plates.mesh.material.dispose()
  }
}
