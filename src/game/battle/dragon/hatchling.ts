import { Color, Vector3, type PerspectiveCamera, type Scene } from 'three'
import { sfx } from '../../audio/sfx'
import { DYES, breathAt, buildAt, heatAt, madeOf, shadeAt, wideAt, type Food } from '../../data/dragon'
import { mix, smooth, type Director, type Pose } from '../director'
import type { Fx } from '../fx'
import { EMBER, FROST, type Magic } from '../magic'
import { MOVES } from '../moves'
import type { Rig } from '../rig'
import { U, type Cell, type Structure } from '../structure'
import { Egg, loadEgg, loadNest, makeStack, type Nest } from './nest'
import { DragonRig, type Trick } from './rig'
import { Stroke } from './stroke'
import { Way } from './way'

/**
 * ─── The Hatchling (VITE_APP_DRAGON) ─────────────────────────────────────────
 *
 * He sits by our gun and watches: the balls as they fly, the walls as they come down,
 * the player when nothing happens. Called, he jumps off, climbs over the river, and
 * burns what lies under the line the player drew; then he comes back over our heads
 * and lands where he sat, while the battle has long gone on. Out of the egg he comes
 * in `Hatching`. Nothing here is a recorded clip: he follows `Way`s, and the body
 * (`rig.ts`) does the rest. Without the flag this chunk is never fetched.
 */

/** What he needs of the battle he is in. */
export interface Stage {
  readonly scene: Scene
  readonly camera: PerspectiveCamera
  readonly castle: Structure
  readonly fx: Fx
  readonly magic: Magic
  readonly director: Director
  readonly gunner: Rig
  readonly weak: boolean
  readonly calm: boolean
  readonly rock: string; readonly cap: string
  /** Where the front of our fort is (z). */
  readonly fortZ: number
  /** Where the camera stands when the player aims, for this screen. */
  rest: () => Pose
  lens: (fov: number) => number
  aspect: () => number
  slowDown: (to: number, seconds: number) => void
  pan: (x: number, z: number) => number
  /** His fire is on a storey: it takes `share` of its strength. */
  sear: (c: Cell, share: number, cold: boolean, x: number, y: number, z: number) => void
  /** And on whoever stands near there. */
  singe: (x: number, y: number, reach: number, cold: boolean) => void
  /** How much of the sun he takes away as he passes over (0..1). */
  dim: (k: number) => void
}

export interface Grown { step: number; ate: Record<Food, number> }

const v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3(), v4 = new Vector3()
const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v))
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

/** Dust close to the eye: small, low, off to all sides. */
const poof = (fx: Fx, x: number, y: number, z: number, big: number, tint: string, n: number): void => {
  for (let k = 0; k < n; k++) {
    const a = (k + Math.random()) / n * 6.28, f = (1.6 + Math.random() * 2) * big
    fx.bit(x + Math.cos(a) * 0.4 * big, y, z + Math.sin(a) * 0.4 * big, Math.cos(a) * f, 0.25 + Math.random() * 0.6, Math.sin(a) * f, { life: 0.6 + Math.random() * 0.5, size: (0.32 + Math.random() * 0.3) * big, grow: 2, color: tint, to: '#ddd6d8', drag: 3, fall: -0.3 })
  }
}
const sparks = (fx: Fx, x: number, y: number, z: number, n: number, tint: string): void => {
  for (let k = 0; k < n; k++) {
    const a = Math.random() * 6.28, f = 1.5 + Math.random() * 3.5
    fx.bit(x, y, z, Math.cos(a) * f, 1 + Math.random() * 4, Math.sin(a) * f, { kind: 2, life: 0.35 + Math.random() * 0.4, size: 0.1 + Math.random() * 0.06, grow: 0.3, color: tint, drag: 1.4, fall: 11 })
  }
}

interface Flight {
  way: Way
  s: number
  v: number
  /** How fast, by where he is (m/s). */
  pace: (s: number) => number
  /** Between which marks the fire is on. */
  from: number; to: number
  /** Storeys the fire goes over, by when it does (0..1). */
  due: { u: number; c: Cell; share: number }[]
  lit: boolean
  /** Over: the fire is out. */
  burnt: boolean
  onBurnt: () => void
}

/** What is asked of him when nothing else is. */
const IDLES: readonly Trick[] = ['yawn', 'shake', 'flick', 'nod', 'flick']

export class Hatchling {
  readonly rig: DragonRig
  readonly stroke: Stroke
  readonly wide: number
  readonly cold: boolean
  private readonly size: number
  private readonly heat: number
  private readonly young: boolean
  private readonly stack
  private readonly seat = new Vector3()
  private flight: Flight | null = null
  private yaw = Math.PI
  private bank = 0
  private time = 0
  private bored = 4
  /** What he looks at while he sits (null: about him). */
  private look: Vector3 | null = null
  private lookFor = 0
  private owed = 0
  private gone = false
  /** His meter is full: fire glows in his chest and smoke comes out of his nose. */
  full = false

  constructor(nest: Nest, readonly grown: Grown, private readonly o: Stage) {
    const { step } = grown, b = buildAt(step), made = madeOf(grown)
    this.rig = new DragonRig(nest.fig, nest.paint)
    this.rig.mesh.name = 'dragon'
    this.rig.grow({ ...b, wing: b.wing * (made.food === 'iron' ? 1 + 0.08 * made.much : 1), horn: b.horn * (made.food === 'iron' ? 1 + 0.35 * made.much : 1) })
    this.rig.dye(made.food ? new Color(DYES[made.food]) : null, 0.72 * made.much, shadeAt(step))
    this.size = b.size
    this.young = step < 5
    this.cold = made.food === 'ice'
    this.heat = heatAt(step, grown)
    this.wide = wideAt(step, grown)
    this.stroke = new Stroke(this.wide, breathAt(step), this.cold)
    this.stack = makeStack(o.rock, o.cap)
    o.scene.add(this.stack, this.rig.root, this.stroke.mesh)
    this.rig.onBeat = () => { if (this.near() < 70) sfx('wingBeat', o.pan(this.rig.root.position.x, this.rig.root.position.z), clamp(0.25 + this.size * 0.6, 0.2, 1) * clamp(1.3 - this.near() / 70, 0.15, 1)) }
    this.place()
    this.sit()
  }

  private near(): number { return this.rig.root.position.distanceTo(this.o.camera.position) }

  /**
   * Where he sits: on a rock of his own between us and the river, so that he is in the picture
   * whatever the screen: beside the barrel on a wide one, between gun and gunner on an upright one.
   */
  place(): void {
    const { o, size } = this, asp = o.aspect(), p = o.rest(), eye = v1.set(p.px, p.py, p.pz), far = 8.5 + 13.5 * size
    const ahead = v2.set(p.lx, p.ly, p.lz).sub(eye).normalize(), right = v3.crossVectors(ahead, v4.set(0, 1, 0)).normalize(), up = v4.crossVectors(right, ahead)
    const t = Math.tan(p.fov * Math.PI / 360), wide = smooth((asp - 0.75) / 0.6)
    this.seat.copy(eye).addScaledVector(ahead, far).addScaledVector(up, -t * far * mix(0.70, 0.93, wide)).addScaledVector(right, t * asp * far * mix(0.12, -0.46, wide))
    this.seat.y = Math.max(1, this.seat.y)
    const r = 0.95 + 1.7 * size
    this.stack.scale.set(r, this.seat.y, r * 1.2)
    this.stack.position.set(this.seat.x, 0, this.seat.z)
    if (!this.flight && !this.gone) this.sit()
  }
  private sit(): void {
    this.rig.root.position.copy(this.seat)
    this.yaw = Math.PI - clamp(this.seat.x * 0.02, -0.5, 0.5)
    this.rig.root.rotation.y = this.yaw
  }

  get sits(): boolean { return !this.flight && !this.gone }

  // ─── What he does by himself ───────────────────────────────────────────────

  /** Something worth looking at. */
  watch(x: number, y: number, z: number, seconds = 1.2): void {
    (this.look ??= new Vector3()).set(x, y, z)
    this.lookFor = seconds
  }
  /** That was a good one. */
  cheer(much: number): void {
    if (!this.sits || this.rig.busy) return
    if (much > 0.7) { this.rig.do('roar'); this.voice(0.8) } else this.rig.do(much > 0.35 ? 'flick' : 'nod')
    this.bored = 5
  }
  duck(): void { if (this.sits) { this.rig.wish.crouch = 1; this.low = 0.7 } }
  private low = 0
  private voice(gain: number): void { sfx(this.young ? 'dragonPeep' : 'dragonRoar', this.o.pan(this.rig.root.position.x, this.rig.root.position.z), gain) }

  /** The player wants him: he gets up and looks where the line will be. */
  ready(): void {
    this.rig.do('roar')
    this.voice(1)
    Object.assign(this.rig.wish, { crouch: 0.25, spread: 0.5 })
    this.stroke.clear()
  }
  calmDown(): void {
    this.stroke.clear()
    Object.assign(this.rig.wish, { crouch: 0, spread: 0 })
  }

  // ─── The flight ────────────────────────────────────────────────────────────

  /**
   * Along the line. The body goes past the castle in one long bow, whatever was drawn;
   * the head follows the line, as a hose does. `onBurnt`: the fire is out.
   */
  fly(onBurnt: () => void): void {
    const { o, stroke, size } = this, { castle } = o, line = stroke.line
    const a = line[0]!, z = line[line.length - 1]!
    const dir = z.x >= a.x ? 1 : -1, wide = Math.max(Math.abs(z.x - a.x), 12 + 7 * size), mx = (a.x + z.x) / 2
    let top = 0, front = -99
    for (const p of line) { top = Math.max(top, p.y); front = Math.max(front, p.z) }
    const out = front + 8 + 8.5 * size, lead = 5 + 5 * size
    const xa = mx - dir * (wide / 2 + lead), xb = mx + dir * (wide / 2 - lead * 0.2), high = Math.max(7, (a.y + top) / 2 + 2 + 3.5 * size)
    const s = this.rig.root.position.clone(), side = Math.sign(this.seat.x) || -1
    const mid = v1.lerpVectors(s, v2.set(xa, high, out), 0.55)
    const fort = o.fortZ
    const through = [
      s, new Vector3(mix(s.x, mid.x, 0.35), s.y + 3 + 3.5 * size, s.z - 6 - 5 * size),
      new Vector3(mid.x - dir * 7, Math.max(high + 3 + 2 * size, s.y + 5), mix(s.z, out, 0.66) + 5),
      // Fire from here...
      new Vector3(xa, high + 1, out + 1.5), new Vector3((xa + xb) / 2, high, out - 1),
      // ...to here, and up and away, round and back over our heads
      new Vector3(xb, high + 1.2, out + 1.5), new Vector3(xb + dir * (13 + 8 * size), high + 7 + 3 * size, out + 12 + 5 * size),
      new Vector3(xb * 0.4 + dir * (17 + 9 * size), fort > 0 ? high + 9 + 5 * size : high, mix(out, fort, 0.62)),
      new Vector3(mix(dir * 15, this.seat.x, 0.35) * 0.9, this.seat.y + 13 + 6 * size, fort + 24 + 6 * size),
      new Vector3(this.seat.x + side * (3 + size), this.seat.y + 9 + 4 * size, fort + 15 + 4 * size),
      new Vector3(this.seat.x + side * 0.6, this.seat.y + 2.4 + 2 * size, this.seat.z + 5 + 6 * size), this.seat.clone()
    ]
    const way = new Way(through), from = way.marks[3]!, to = way.marks[5]!, over = way.length
    const quick = (madeOf(this.grown).food === 'gold' ? 1.25 : 1)
    const cruise = (19 + 11 * Math.sqrt(size)) * quick, burn = clamp((to - from) / clamp(stroke.length / 14, 1.3, 2.7), 7, cruise)
    const due: Flight['due'] = []
    for (const c of castle.cells) {
      if (c.state !== 'stands') continue
      const x = castle.cx(c), y = castle.cy(c)
      let best = 99, u = 0
      line.forEach((p, k) => {
        const d = Math.hypot(Math.max(0, Math.abs(p.x + castle.x - x) - U / 2), Math.max(0, Math.abs(p.y + castle.y - y) - U / 2))
        if (d < best - 0.01) { best = d; u = k / (line.length - 1) }
      })
      // (What stands behind something that still stands is only half in it.)
      if (best < this.wide * 0.7) due.push({ u, c, share: this.heat * (1 - 0.45 * best / this.wide) * (castle.get(c.i, c.j - 1, c.k) ? 0.45 : 1) })
    }
    due.sort((p, q) => p.u - q.u)
    this.flight = {
      way, s: 0, v: 3, from, to, due, lit: false, burnt: false, onBurnt,
      pace: (at) => at < from - 9 ? cruise : at < to ? burn : mix(cruise * 1.3, 2.4 + 2 * size, smooth((at - (over - 16 - 13 * size)) / (15 + 12 * size)))
    }
    Object.assign(this.rig.wish, { crouch: 1, spread: 0, yaw: 0, pitch: 0.2 })
    this.leap = 0.34
    this.low = 0
    this.shoot(mx, high, out, dir, top)
  }
  private leap = 0

  /** The camera: at his feet as he jumps, on his tail over the river, before him as he comes with the fire. */
  private shoot(mx: number, high: number, out: number, dir: number, top: number): void {
    const { director, lens } = this.o, { size } = this, root = this.rig.root, f = this.flight!
    const s = root.position.clone(), beside = s.x < 0 ? 1 : -1
    const past = (k: number): boolean => f.s >= k || this.flight !== f
    let runAt = -1
    director.go((t, p) => {
      const at = root.position
      if (!past(f.from - 12 - 8 * size)) {
        const k = smooth((t - 0.55) / 0.9), back = 7 + 12 * size
        // (Beside him on the ground, then up behind him: he leaves the picture's middle to where he goes.)
        p.px = mix(s.x + beside * (3 + 6 * size), at.x + beside * (1 + 2 * size), k); p.py = mix(s.y + 1.2 + 1.2 * size, at.y + 2 + 3 * size, k); p.pz = mix(s.z - 1 - 4 * size, at.z + back, k)
        p.lx = mix(at.x, mix(at.x, mx, 0.4), k); p.ly = mix(at.y + 1.3 * size + 0.3, at.y - 1, k); p.lz = mix(at.z, at.z - 14, k)
        p.fov = lens(mix(46, 54, k))
        return
      }
      if (runAt < 0) runAt = t
      const e = t - runAt
      // Low, before the far end of the line: he comes at us with the fire going past him into the wall
      const by = clamp(0.8 - e * 0.14, 0.3, 0.8) * (f.burnt ? 0.4 : 1)
      p.px = mx + dir * (9 + 7 * size - e * 0.8); p.py = Math.max(3.5, high * 0.5 + e * 0.8); p.pz = out + 10 + 6 * size
      p.lx = mix(mx, at.x, by); p.ly = mix(top * 0.8, at.y, by * 0.75); p.lz = mix(1, at.z, by * 0.7)
      p.fov = lens(54)
    }, 0.35)
  }

  /** The line's place on the castle now (it may have moved on under it). */
  private aimAt(u: number, out: Vector3): Vector3 {
    this.stroke.at(u, out)
    out.x += this.o.castle.x; out.y += this.o.castle.y
    return out
  }

  private puff = 0
  private air(dt: number, f: Flight): void {
    const { rig, o, size } = this, w = rig.wish, root = rig.root
    if (this.leap > 0) {
      // Down on his haunches first
      this.leap -= dt
      if (this.leap <= 0) { Object.assign(w, { crouch: 0, air: 1, beat: 1 }); poof(o.fx, root.position.x, root.position.y + 0.2, root.position.z, 0.5 + 1.4 * size, '#e9e2d6', o.weak ? 5 : 9); o.director.kick(0.12 * size); sfx('wingBeat', o.pan(root.position.x, root.position.z), 0.5 + 0.5 * size) }
      return
    }
    const left = f.way.length - f.s, goal = f.pace(f.s)
    f.v += (goal - f.v) * (1 - Math.exp(-dt * (goal < f.v ? 2.6 : 1.9)))
    f.s = Math.min(f.way.length, f.s + Math.max(1.2, f.v) * dt)
    f.way.at(f.s, root.position)
    f.way.way(f.s, 1.2 + size * 1.6, v1)
    const flat = Math.hypot(v1.x, v1.z), climb = Math.atan2(v1.y, flat), landing = smooth(1 - left / (9 + 12 * size))
    // The nose comes round to where he goes; just before he sits, to where he will look
    const to = landing > 0.55 ? Math.PI - clamp(this.seat.x * 0.02, -0.5, 0.5) : Math.atan2(v1.x, v1.z), was = this.yaw
    this.yaw += wrap(to - this.yaw) * (1 - Math.exp(-dt * 7))
    const turn = wrap(this.yaw - was) / Math.max(dt, 1e-4)
    this.bank += (clamp(-turn * f.v * 0.045, -1.05, 1.05) * (1 - landing) - this.bank) * (1 - Math.exp(-dt * 3.4))
    root.rotation.y = this.yaw
    rig.bank = this.bank
    rig.climb += (clamp(climb, -0.6, 0.75) * (1 - landing) - rig.climb) * (1 - Math.exp(-dt * 5))
    // He beats to climb and to brake, and glides where the way goes down
    const burning = f.s > f.from && f.s < f.to
    w.beat = clamp(0.34 + climb * 1.7 + (goal - f.v) * 0.05, 0.06, 1)
    if (burning) w.beat = 0.28
    w.flare = landing
    if (landing > 0.2) w.beat = Math.max(w.beat, 0.85 * smooth(left / (1.2 + 2 * size)))
    if (left < 0.5 + 0.5 * size) w.air = 0
    // His shadow goes over us
    o.dim(this.size > 0.8 && f.s > f.to ? clamp(1 - Math.hypot(root.position.x - o.camera.position.x, root.position.z - o.camera.position.z) / (14 * size), 0, 1) * 0.4 : 0)

    this.breathe(dt, f, burning)
    if (f.s < f.way.length - 0.02) return
    this.flight = null
    o.dim(0)
    Object.assign(w, { air: 0, beat: 0, flare: 0, crouch: 0.6 })
    this.low = 0.35
    rig.bank = rig.climb = this.bank = 0
    root.position.copy(this.seat)
    poof(o.fx, this.seat.x, this.seat.y + 0.2, this.seat.z, 0.5 + 1.4 * size, '#e9e2d6', o.weak ? 5 : 9)
    sfx('thud', o.pan(this.seat.x, this.seat.z), 0.3 + 0.5 * size)
    this.bored = 1.5
  }

  /** A flame on the wall there; where nothing stands, nothing burns. */
  private kindle(x: number, y: number): void {
    const { castle, magic } = this.o
    let front: Cell | null = null
    for (const c of castle.cells) if (c.state === 'stands' && Math.abs(castle.cx(c) - x) < U * 0.42 && Math.abs(castle.cy(c) - y) < U / 2 && (!front || c.j < front.j)) front = c
    if (front) magic.burn(x, y - 0.8, castle.cz(front) + U / 2 + 0.25, 0.8 + this.wide * 0.4, 2 + Math.random())
  }

  private breathe(dt: number, f: Flight, burning: boolean): void {
    const { rig, o, size, cold } = this, w = rig.wish, u = clamp((f.s - f.from) / (f.to - f.from), 0, 1), first = f.v * 0.75
    const before = f.from - f.s
    if (before > 0) {
      // He draws breath: neck back, and the glow climbs up his throat
      if (before < first) { w.draw = 1; rig.fire = cold ? -1 : smooth(1 - before / first); this.face(this.aimAt(0, v2)) }
      return
    }
    if (burning) {
      if (!f.lit) {
        f.lit = true
        w.draw = 0; w.jaw = 1
        o.slowDown(0.55, 1.1)
        o.director.kick(0.25 + 0.3 * size)
        this.voice(1)
        sfx('dragonFire', o.pan(rig.root.position.x, rig.root.position.z), clamp(0.45 + 0.5 * size, 0.4, 1))
      }
      rig.fire = cold ? -1 : 1
      rig.heat += ((cold ? 0 : 1) - rig.heat) * Math.min(1, dt * 14)
      this.aimAt(u, v2)
      this.face(v2)
      rig.mouth(v1, v3)
      const d = v1.distanceTo(v2), life = 0.62, speed = d / (life * 0.62)
      v3.copy(v2).sub(v1).divideScalar(d || 1)
      this.puff += dt * o.magic.breathMax / (life * 1.12)
      while (this.puff >= 1) {
        this.puff--
        const j = 0.05 + 0.02 * size, e = Math.random() * dt
        const vx = v3.x * speed + (Math.random() - 0.5) * speed * j * 2, vy = v3.y * speed + (Math.random() - 0.5) * speed * j * 2, vz = v3.z * speed + (Math.random() - 0.5) * speed * j
        o.magic.breathe(v1.x + vx * e, v1.y + vy * e, v1.z + vz * e, vx, vy, vz, this.wide * (0.95 + 0.6 * Math.random()), life * (0.9 + 0.35 * Math.random()), v2.z + 0.5, cold)
      }
      if (Math.random() < dt * (o.weak ? 22 : 60)) {
        o.fx.bit(v2.x + (Math.random() - 0.5) * this.wide * 2, v2.y + (Math.random() - 0.5) * this.wide, v2.z + 1, (Math.random() - 0.5) * 9, 3 + Math.random() * 7, 2 + Math.random() * 6,
          { kind: 2, life: 0.6 + Math.random() * 0.7, size: 0.26, grow: 0.2, color: cold ? FROST : EMBER, to: cold ? '#ffffff' : '#c02808', drag: 1.2, fall: cold ? 9 : -2 })
      }
      if (Math.random() < dt * 9) cold ? o.magic.mist(v2.x, v2.y, v2.z + 1.2, this.wide * 1.3) : this.kindle(v2.x + (Math.random() - 0.5) * this.wide, v2.y)
      o.singe(v2.x, v2.y, this.wide + 1.1, cold)
    }
    while (f.due.length && (f.due[0]!.u <= u)) {
      const { c, share } = f.due.shift()!
      if (c.state === 'stands') o.sear(c, share, cold, this.aimAt(u, v2).x, v2.y, v2.z)
    }
    this.stroke.set(u, this.time, 1, f.burnt ? 0 : 1 - smooth((u - 0.86) / 0.14))
    if (burning || f.burnt) { if (!burning) this.cool() ; return }
    f.burnt = true
    w.jaw = 0; w.yaw = w.pitch = 0
    this.stroke.clear()
    f.onBurnt()
  }
  private cool(): void { this.rig.heat *= 0.9; this.rig.fire = this.rig.fire > 0.02 ? this.rig.fire * 0.88 : -1 }

  /** His head goes to a place. */
  private face(to: Vector3): void {
    const { rig } = this, p = rig.root.position, dx = to.x - p.x, dz = to.z - p.z, dy = to.y - (p.y + 1.6 * this.size)
    rig.wish.yaw = clamp(wrap(Math.atan2(dx, dz) - this.yaw), -1.5, 1.5)
    rig.wish.pitch = clamp(Math.atan2(dy, Math.hypot(dx, dz)), -0.9, 0.9)
  }

  /** Our fort is lost: up and away with him. */
  flee(): void {
    if (this.gone || !this.sits) return
    const s = this.rig.root.position.clone(), side = Math.sign(s.x) || -1, k = 1 + this.size
    const way = new Way([s, new Vector3(s.x + side * 4 * k, s.y + 6 * k, s.z - 9 * k), new Vector3(s.x + side * 24 * k, s.y + 15 * k, s.z - 5 * k), new Vector3(s.x + side * 60, s.y + 34, s.z + 40)])
    this.gone = true
    this.leap = 0.2
    this.rig.wish.crouch = 1
    this.flight = { way, s: 0, v: 5, from: 1e9, to: 1e9, due: [], lit: false, burnt: true, onBurnt: () => {}, pace: () => 15 + 10 * this.size }
    this.voice(0.8)
  }

  // ─── Every step ────────────────────────────────────────────────────────────

  step(dt: number): void {
    const { rig, o } = this, w = rig.wish
    this.time += dt
    if (this.flight) { this.air(dt, this.flight); rig.step(dt); if (this.gone && !this.flight) rig.root.visible = false; return }
    if (this.gone) return
    if (this.low > 0 && (this.low -= dt) <= 0) w.crouch = 0
    if (this.look && (this.lookFor -= dt) <= 0) this.look = null
    if (this.look) this.face(this.look)
    else {
      // About him: slowly, and now and then at the player
      const t = this.time * 0.31
      w.yaw = Math.sin(t) * 0.45 + Math.sin(t * 2.7) * 0.2
      w.pitch = 0.05 + Math.sin(t * 1.9) * 0.12
    }
    if ((this.bored -= dt) < 0 && !rig.busy) {
      this.bored = (this.young ? 3.5 : 6) + Math.random() * 6
      const sneeze = this.young && Math.random() < 0.3
      rig.do(sneeze ? 'sneeze' : IDLES[Math.floor(Math.random() * IDLES.length)]!)
      if (sneeze) this.sneezes = 0.82
    }
    if (this.sneezes > 0 && (this.sneezes -= dt) <= 0) this.spark(0.5)
    if (this.full && !this.cold) {
      rig.fire = 0.12 + 0.16 * (0.5 + 0.5 * Math.sin(this.time * 3.2))
      if (Math.random() < dt * 5) { rig.mouth(v1, v2); o.fx.bit(v1.x, v1.y + 0.12 * this.size, v1.z, v2.x * 1.5, 1 + Math.random(), v2.z * 1.5, { kind: 0, life: 0.8, size: 0.09 + 0.2 * this.size, grow: 2, color: '#7d7a86', to: '#c9c6d2', drag: 1.4, fall: -1.4 }) }
    } else if (rig.fire > 0) this.cool()
    // (Out of the picture he need not move as often.)
    this.owed += dt
    v1.copy(rig.root.position).setY(rig.root.position.y + 2 * this.size).project(o.camera)
    if ((v1.z > 1 || Math.abs(v1.x) > 1.5 || Math.abs(v1.y) > 1.6) && this.owed < 0.2) return
    rig.step(Math.min(this.owed, 0.1))
    this.owed = 0
  }
  private sneezes = 0

  /** A sneeze, and what comes with it. */
  spark(k: number): void {
    const { rig, o } = this
    rig.mouth(v1, v2)
    if (this.cold) o.magic.mist(v1.x + v2.x, v1.y + v2.y, v1.z + v2.z, 1.2 * k + this.size)
    else o.magic.explode(v1.x + v2.x * 0.9, v1.y + v2.y * 0.9 - 0.3, v1.z + v2.z * 0.9, 0.2 + 0.3 * k * (0.5 + this.size))
    sparks(o.fx, v1.x + v2.x * 0.4, v1.y + v2.y * 0.4, v1.z + v2.z * 0.4, 9, this.cold ? FROST : EMBER)
    sfx('dragonPeep', o.pan(v1.x, v1.z), 0.5 + 0.4 * k)
  }

  dispose(): void {
    this.stroke.dispose()
    this.stack.geometry.dispose()
    this.rig.dispose()
  }
}

// ─── Out of the egg ──────────────────────────────────────────────────────────

/**
 * The first castle is down, and something comes flying out of its rubble: it lands on
 * our wall, rolls against the gunner's boot, cracks. Two yellow eyes, one sneeze with a
 * spark in it, and he falls over backwards from it.
 */
export class Hatching {
  private readonly egg: Egg
  private readonly rig: DragonRig
  private t = -1
  private readonly done = new Set<string>()
  private readonly boot = new Vector3()
  private readonly from = new Vector3()
  private readonly rest = new Vector3()
  private roll = 0
  private onDone: (() => void) | null = null

  private constructor(nest: Nest, egg: Awaited<ReturnType<typeof loadEgg>>, private readonly o: Stage) {
    this.egg = new Egg(egg, 1.35)
    this.rig = new DragonRig(nest.fig, nest.paint)
    this.rig.mesh.name = 'dragon'
    this.rig.grow(buildAt(1))
    this.rig.dye(null, 0, shadeAt(1))
    this.egg.root.visible = this.rig.root.visible = false
    o.scene.add(this.egg.root, this.rig.root)
  }

  static async load(o: Stage, rich: boolean): Promise<Hatching> {
    const [nest, egg] = await Promise.all([loadNest(o.weak, rich), loadEgg()])
    return new Hatching(nest, egg, o)
  }
  get parts() { return [this.egg.root, this.rig.root] }
  get plays(): boolean { return this.t >= 0 && !!this.onDone }

  play(onDone: () => void): void {
    const g = this.o.gunner.root.position
    this.onDone = onDone
    this.t = 0
    this.from.set(this.o.castle.x + 2, 13, 3)
    this.rest.set(g.x + 1.75, g.y, g.z + 0.55)
    this.boot.set(g.x + 3.6, g.y, g.z - 0.9)
    this.egg.root.visible = true
    this.o.director.go((_t, p) => {
      // The two of them; the egg; him, eye to eye; and the two of them again
      const { t } = this, k = smooth((t - 2.7) / 1.1), near = smooth((t - 6.0) / 1.0) * (1 - smooth((t - 9.7) / 0.6)), narrow = this.o.aspect() < 1 ? 1 : 0
      const e = this.rest, sway = Math.sin(t * 0.35) * 0.25
      p.px = mix(mix(e.x + 0.6, e.x + mix(1.9, 0.7, narrow), k), e.x + 0.95, near) + sway; p.py = mix(mix(e.y + 3.8, e.y + 1.75, k), e.y + 0.85, near); p.pz = mix(mix(e.z + 10.5, e.z + 5.6 + narrow * 1.4, k), e.z + 3.5 + narrow, near)
      p.lx = mix(mix(e.x - 0.8, e.x - mix(0.35, 0.15, narrow), k), e.x, near); p.ly = mix(mix(e.y + 2.6, e.y + 0.95, k), e.y + 0.62, near); p.lz = mix(e.z - 2, e.z, k)
      p.fov = this.o.lens(mix(46, 38, k))
    }, 0.8)
  }
  /** On with it. */
  skip(): void { if (this.t > 0.6) this.end() }
  private end(): void { const f = this.onDone; this.onDone = null; f?.() }

  private once(key: string, at: number, run: () => void): void { if (this.t < at || this.done.has(key)) return; this.done.add(key); run() }

  step(dt: number): void {
    if (this.t < 0) return
    this.t += dt
    const { t, egg, rig, o, rest, boot } = this, e = egg.root, p = rig.root, { gunner } = o, r = 0.46 * egg.scale
    egg.step(dt)
    // Through the air, two jumps, and a roll that ends at his boot
    const FLY = 1.5, HOP = 2.05, LOW = 2.35, STOP = 2.95
    if (t < STOP) {
      const c = v1
      if (t < FLY) {
        const k = t / FLY
        c.lerpVectors(this.from, boot, k).setY(mix(this.from.y, boot.y, k) + Math.sin(k * Math.PI) * 13)
        if (Math.random() < dt * 40) o.fx.bit(c.x, c.y, c.z, (Math.random() - 0.5) * 2, 0.5, (Math.random() - 0.5) * 2, { kind: 0, life: 0.7, size: 0.5, grow: 1.8, color: '#e8dccb', to: '#d9d0cc', drag: 2 })
      } else {
        const [a, b, h] = t < HOP ? [FLY, HOP, 1.15] : t < LOW ? [HOP, LOW, 0.3] : [LOW, STOP, 0], k = (t - a) / (b - a)
        const along = smoothOut((t - FLY) / (STOP - FLY))
        c.lerpVectors(boot, rest, along).setY(boot.y + Math.sin(k * Math.PI) * h)
      }
      this.roll += dt * mix(9, 3.4, smooth(t / STOP))
      // (It turns about its own middle, not its foot.)
      e.rotation.set(0, 0.5, 0)
      e.rotateX(this.roll)
      v2.set(0, 0.5 * egg.scale, 0).applyEuler(e.rotation)
      e.position.set(c.x - v2.x, c.y + r - v2.y + 0.1 * Math.abs(Math.cos(this.roll)), c.z - v2.z)
      gunner.look = v3.set(c.x, c.y + 0.4, c.z).clone()
    } else {
      // Upright again like a skittle, rocking less and less
      const k = t - STOP, up = Math.exp(-k * 5), near = Math.round(this.roll / (Math.PI * 2)) * Math.PI * 2
      this.roll += (near - this.roll) * (1 - Math.exp(-dt * 9))
      let lean = Math.sin(k * 15) * 0.32 * up
      for (const [at, much] of [[3.7, 0.13], [4.5, 0.2], [5.2, 0.3]] as const) { const h = t - at; if (h > 0 && h < 0.55) lean += Math.sin(h * 42) * much * (1 - h / 0.55) }
      e.rotation.set(0, 0.5, 0)
      e.rotateX(this.roll - near)
      e.rotateZ(lean)
      e.position.copy(rest)
      e.position.x += lean * 0.25
      egg.crack(smooth((t - 3.7) / 0.2) * 0.34 + smooth((t - 4.5) / 0.2) * 0.33 + smooth((t - 5.2) / 0.3) * 0.33, t)
    }
    const thud = (g: number) => () => { sfx('thud', 0.1, g); poof(o.fx, e.position.x, rest.y + 0.05, e.position.z + 0.2, 0.55 * g + 0.15, '#efe6d6', 3 + Math.round(5 * g)) }
    this.once('hit', FLY, () => { thud(1)(); o.director.kick(0.3); gunner.play(MOVES.stagger, 0.08, MOVES.gunnerIdle) })
    this.once('hop', HOP, thud(0.6))
    this.once('low', LOW, thud(0.35))
    this.once('boot', STOP, () => { sfx('thud', 0.1, 0.4); gunner.shove(0.5, 0.3, -0.6) })
    for (const [n, at] of [3.7, 4.5, 5.2].entries()) this.once(`crack${n}`, at, () => { sfx('eggCrack', 0.1, 0.6 + n * 0.2); sparks(o.fx, rest.x, rest.y + 0.75, rest.z + 0.35, 5 + n * 4, '#ffd98a') })
    this.once('open', 5.75, () => {
      egg.open()
      sfx('eggCrack', 0.1, 1)
      sparks(o.fx, rest.x, rest.y + 0.7, rest.z, 26, '#ffd98a')
      poof(o.fx, rest.x, rest.y + 0.1, rest.z, 0.6, '#fff3da', 7)
      o.director.kick(0.25)
      gunner.play(MOVES.duck, 0.1, MOVES.gunnerIdle)
      p.visible = true
      p.position.copy(rest)
      p.rotation.set(0, 0.35, 0)
      Object.assign(rig.now, { crouch: 1, yaw: 0, pitch: -0.4 })
      Object.assign(rig.wish, { crouch: 1, yaw: 0, pitch: -0.2 })
    })
    if (!p.visible) return
    const h = t - 5.75, w = rig.wish
    // Out he comes: too big for it at once
    rig.root.scale.setScalar(buildAt(1).size * (h < 0.4 ? mix(0.5, 1.1, smooth(h / 0.28)) : 1 + 0.1 * Math.exp(-(h - 0.4) * 9)))
    this.once('rise', 6.25, () => { w.crouch = 0; w.pitch = 0.1; rig.do('shake') })
    this.once('him', 7.2, () => { w.yaw = -1.1; w.pitch = 0.65 })
    this.once('me', 8.1, () => { w.yaw = 0.62; w.pitch = 0.12 })
    this.once('nose', 8.75, () => rig.do('sneeze'))
    this.once('spark', 9.55, () => {
      rig.mouth(v1, v2)
      o.magic.explode(v1.x + v2.x * 0.8, v1.y + v2.y * 0.8 - 0.3, v1.z + v2.z * 0.8, 0.09)
      sparks(o.fx, v1.x + v2.x * 0.3, v1.y, v1.z + v2.z * 0.3, 14, EMBER)
      sfx('dragonPeep', 0.1, 0.9)
      gunner.play(MOVES.stagger, 0.08, MOVES.gunnerIdle)
      Object.assign(w, { spread: 1 })
    })
    // Over he goes, legs in the air, and with a roll he is up again
    const fall = t - 9.62
    if (fall > 0) {
      const down = smooth(fall / 0.3), up = smooth((fall - 1.05) / 0.4), a = down * (1 - up)
      p.rotation.set(0, 0.35, 0)
      p.rotateX(-1.35 * a + 0.12 * Math.sin(fall * 21) * a)
      p.position.copy(rest)
      p.position.y += 0.3 * a + 0.35 * Math.sin(Math.PI * clamp((fall - 1.05) / 0.4, 0, 1))
      p.position.z -= 0.25 * a
      w.air = a > 0.5 ? 0.75 : 0
      w.beat = a > 0.5 ? 0.5 : 0
    }
    this.once('flat', 9.9, () => { sfx('thud', 0.1, 0.3); poof(o.fx, rest.x, rest.y + 0.1, rest.z - 0.5, 0.35, '#efe6d6', 6) })
    this.once('up', 11.0, () => { w.spread = 0; rig.do('shake') })
    this.once('proud', 11.9, () => { w.pitch = 0.3; rig.do('roar'); sfx('dragonPeep', 0.1, 1); gunner.play(MOVES.cheer, 0.25) })
    if (t > 13.6) this.end()
    rig.step(dt)
    this.puffs(dt)
  }
  private puffs(dt: number): void {
    if (this.t < 9.6 || this.t > 11 || Math.random() > dt * 14) return
    this.rig.mouth(v1, v2)
    this.o.fx.bit(v1.x, v1.y + 0.1, v1.z, 0, 0.8, 0, { kind: 0, life: 0.9, size: 0.18, grow: 2, color: '#8a8792', to: '#d5d2dc', drag: 1, fall: -1 })
  }

  dispose(): void { this.egg.dispose(); this.rig.dispose() }
}
const smoothOut = (k: number): number => 1 - (1 - clamp(k, 0, 1)) ** 2

export const loadHim = async (o: Stage, grown: Grown, rich: boolean): Promise<Hatchling> => new Hatchling(await loadNest(o.weak, rich), grown, o)
