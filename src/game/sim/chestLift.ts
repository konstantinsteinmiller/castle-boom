import { Group, Mesh, type BufferGeometry, type Scene } from 'three'
import { rbox, paint, xform, staticProp } from '../models/kit'
import { toonVC, glowVC } from '../models/toon'
import { CELL, type MapData } from '../world/levelGen'
import { isSolidAt, type Nav } from '../world/nav'
import { roomAt } from './lessons'
import type { Enemy } from './world'

/**
 * ─── The Store room's floor lift (owner, 2026-12-21) ────────────────────────
 *
 * The tutorial's Store room meets its first Bulwark Droid: a hatch frame
 * sits in the floor from the start (hazard stripes, a lamp each corner); when
 * Flux opens the chest, or walks in past the room's entry, the hatch's lamps
 * light, a plate drives up out of the floor with the droid on it and stops
 * a few centimetres proud of the floor, the droid wakes. Under the floor the
 * plate and the droid are hidden by the floor itself (no hole is cut).
 *
 * No coplanar faces: the frame's bars stand 5 cm proud, outside the plate's
 * square (a gap of 4 cm between them), and the plate's top stops 7 cm proud.
 */

/** The plate's half width (m), the frame bars' width, their height. */
const PLATE_HW = 0.78
const BAR_W = 0.16
const BAR_H = 0.05
const GAP = 0.04
const PLATE_H = 0.14
/** The plate's top over the floor at the end (m), and where it starts (under it). */
export const LIFT_TOP = 0.07
export const LIFT_FROM = -2.4
/** The rise (s), after a short warning (the lamps blink). */
export const LIFT_WARN = 0.7
export const LIFT_RISE = 1.4
/** The droid's head is this far over its feet (m): from there it is in play. */
const HEAD_UP = 1.5

/** Where the lift stands: a few metres inside the Store room from its way on,
 *  a little to a side (the old violet drone's spot): in front of a player who
 *  opened the chest and turns for the door. */
export const storeLiftSpot = (map: MapData, nav: Nav, room: number, door: number): [number, number] | null => {
  const r = map.rooms[room]
  const d = map.doors[door]
  if (!r || !d) return null
  const dx = (d.i + 0.5) * CELL
  const dz = (d.j + 0.5) * CELL
  const cx = (r.x0 + r.w / 2) * CELL
  const cz = (r.z0 + r.h / 2) * CELL
  const il = Math.hypot(cx - dx, cz - dz) || 1
  const ix = (cx - dx) / il
  const iz = (cz - dz) / il
  let k0 = -1
  for (let k = 0; k < 16 && k0 < 0; k += 0.5) if (roomAt(map, dx + ix * k, dz + iz * k) === room) k0 = k
  if (k0 < 0) return null
  // The plate's whole square on the floor of the room, nothing solid on it.
  const clear = (x: number, z: number) => {
    for (const ox of [-1, 0, 1]) {
      for (const oz of [-1, 0, 1]) {
        const px = x + ox * (PLATE_HW + BAR_W)
        const pz = z + oz * (PLATE_HW + BAR_W)
        if (roomAt(map, px, pz) !== room || isSolidAt(nav, px, pz)) return false
      }
    }
    return true
  }
  for (const k of [3.2, 2.6, 4, 4.8, 2]) {
    for (const s of [1.8, -1.8, 1, -1, 0]) {
      const x = dx + ix * (k0 + k) - iz * s
      const z = dz + iz * (k0 + k) + ix * s
      if (clear(x, z)) return [x, z]
    }
  }
  return null
}

/** Flux is all the way in: on the room's floor and 2 m in from every edge. */
export const fullyIn = (map: MapData, room: number, x: number, z: number): boolean => {
  const r = map.rooms[room]
  if (!r || roomAt(map, x, z) !== room) return false
  const m = 2
  return x > r.x0 * CELL + m && x < (r.x0 + r.w) * CELL - m && z > r.z0 * CELL + m && z < (r.z0 + r.h) * CELL - m
}

const frameParts = (): { toon: BufferGeometry[]; glow: BufferGeometry[] } => {
  const toon: BufferGeometry[] = []
  const glow: BufferGeometry[] = []
  const o = PLATE_HW + GAP + BAR_W / 2
  const len = 2 * (PLATE_HW + GAP + BAR_W)
  // Four bars round the plate, ink-dark steel with amber stripes laid on
  // their tops as separate raised strips (2 cm proud: no shared plane).
  for (const [x, z, rot] of [[0, o, 0], [0, -o, 0], [o, 0, Math.PI / 2], [-o, 0, Math.PI / 2]] as const) {
    toon.push(xform(paint(rbox(len, BAR_H, BAR_W, 0.2, 8, 6), '#2b2f3c'), [x, BAR_H / 2, z], [0, rot, 0]))
    for (let n = -3; n <= 3; n++) {
      const along = n * (len / 7.5)
      const sx = rot ? x : x + along
      const sz = rot ? z + along : z
      toon.push(xform(paint(rbox(0.12, 0.02, BAR_W * 0.7, 0.2, 4, 3), '#ffb02a'), [sx, BAR_H + 0.01, sz], [0, rot + 0.6, 0]))
    }
  }
  // A lamp on each corner (glow), on a small block.
  for (const [x, z] of [[o, o], [o, -o], [-o, o], [-o, -o]] as const) {
    toon.push(xform(paint(rbox(BAR_W * 1.3, BAR_H + 0.03, BAR_W * 1.3, 0.25, 8, 6), '#3a3f50'), [x, (BAR_H + 0.03) / 2, z]))
    glow.push(xform(paint(rbox(0.1, 0.06, 0.1, 0.4, 6, 4), '#ff6a3a'), [x, BAR_H + 0.03 + 0.03, z]))
  }
  return { toon, glow }
}

const plateParts = (): { toon: BufferGeometry[]; glow: BufferGeometry[] } => {
  const toon: BufferGeometry[] = []
  const glow: BufferGeometry[] = []
  const w = PLATE_HW * 2
  toon.push(xform(paint(rbox(w, PLATE_H, w, 0.12, 8, 6), '#4a5266'), [0, -PLATE_H / 2, 0]))
  // The ram under it, long enough to fill the hatch all the way down.
  toon.push(xform(paint(rbox(0.5, 2.6, 0.5, 0.2, 8, 6), '#30364a'), [0, -PLATE_H - 1.3, 0]))
  // A glowing ring inset in the plate's top, 1.5 cm proud.
  for (const [x, z, a] of [[0, PLATE_HW * 0.62, 0], [0, -PLATE_HW * 0.62, 0], [PLATE_HW * 0.62, 0, Math.PI / 2], [-PLATE_HW * 0.62, 0, Math.PI / 2]] as const) {
    glow.push(xform(paint(rbox(PLATE_HW * 1.3, 0.03, 0.07, 0.3, 4, 3), '#ff6a3a'), [x, 0.015, z], [0, a, 0]))
  }
  return { toon, glow }
}

export class ChestLift {
  private readonly frame: Group
  private readonly plate: Group
  private readonly junk: BufferGeometry[] = []
  private e: Enemy | null = null
  /** Up: the droid stands on the plate's top while it is over it. */
  private rider: Enemy | null = null
  /** -1 waiting; then the clock since it started (s). */
  private t = -1
  private lampsLit = false

  constructor(
    private readonly scene: Scene,
    readonly x: number,
    readonly z: number,
    readonly floorY: number,
    private readonly sfx: (name: string, x?: number, z?: number) => void,
    /** The droid is up: wake it. */
    private readonly onUp: (e: Enemy) => void
  ) {
    const f = frameParts()
    this.frame = staticProp(f.toon, f.glow, toonVC(), glowVC(), 0.02)
    const p = plateParts()
    this.plate = staticProp(p.toon, p.glow, toonVC(), glowVC(), 0.02)
    for (const g of [this.frame, this.plate]) {
      g.traverse(o => { if (o instanceof Mesh) this.junk.push(o.geometry) })
      scene.add(g)
    }
    this.frame.position.set(x, floorY, z)
    this.plate.position.set(x, floorY + LIFT_FROM, z)
    // Its lamps dark until the lift runs.
    this.setLamps(false)
  }

  get started(): boolean { return this.t >= 0 }

  /** Drawn only while its room is (`Mission.updateRoomCulling`): it stands at
   *  the scene root, and it was drawn from every room of the tutorial (2.8.3
   *  frame-rate pass: ~28k triangles with its outline, on every frame). */
  show(on: boolean): void {
    if (this.frame.visible === on) return
    this.frame.visible = on
    this.plate.visible = on
  }

  private setLamps(on: boolean): void {
    this.lampsLit = on
    const glow = this.frame.children.find(o => o instanceof Mesh && o.material === glowVC())
    if (glow) glow.visible = on
  }

  /** The droid rides it up (it stands on the plate, under the floor). */
  start(e: Enemy): void {
    if (this.t >= 0) return
    this.e = e
    this.t = 0
    e.x = e.px = this.x
    e.z = e.pz = this.z
    e.y = e.py = LIFT_FROM
    // Out of play (no health bar, no lock-on, no shots) until its head clears the floor.
    e.offstage = true
    this.setLamps(true)
    this.sfx('alert', this.x, this.z)
  }

  update(dt: number, time: number): void {
    const r = this.rider
    if (r) {
      if (r.state === 'dead') this.rider = null
      else if (r.awake) r.y = Math.abs(r.x - this.x) < PLATE_HW && Math.abs(r.z - this.z) < PLATE_HW ? LIFT_TOP : 0
    }
    if (this.t < 0 || !this.e) return
    this.t += dt
    const e = this.e
    // The lamps blink through the warning, then hold.
    if (this.t < LIFT_WARN) {
      const on = Math.sin(time * 18) > 0
      if (on !== this.lampsLit) this.setLamps(on)
      return
    }
    if (!this.lampsLit) this.setLamps(true)
    const k = Math.min(1, (this.t - LIFT_WARN) / LIFT_RISE)
    // Eased: fast off the bottom, slowing into the stop.
    const u = 1 - (1 - k) * (1 - k)
    const y = LIFT_FROM + (LIFT_TOP - LIFT_FROM) * u
    this.plate.position.y = this.floorY + y
    if (e && e.state !== 'dead' && e.hold) {
      e.y = e.py = y
      if (e.offstage && y > -HEAD_UP) e.offstage = false
    }
    if (k >= 1 && e) {
      this.e = null
      this.sfx('deckLand', this.x, this.z)
      e.offstage = false
      if (e.state !== 'dead') {
        e.y = e.py = LIFT_TOP
        this.rider = e
        this.onUp(e)
      }
    }
  }

  dispose(): void {
    this.frame.removeFromParent()
    this.plate.removeFromParent()
    for (const g of this.junk) g.dispose()
  }
}
