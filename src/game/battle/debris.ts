import { Color, DynamicDrawUsage, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three'
import { GRAVITY } from './chunks'
import { kitMaterial, part } from './kit'
import type { Structure } from './structure'

/**
 * ─── Bricks and beams in the air ─────────────────────────────────────────────
 *
 * One pool of boxes, one draw. They fly, bounce off the ground, off walls that
 * still stand and off each other's heap (a coarse map of how high the rubble
 * lies), and go to sleep there: a sleeping brick costs nothing but its place.
 * When the pool runs out, the oldest one lying about is taken.
 */

/** The rubble's map: cells of this size (units), over this span. */
const GRID = 2
const SPAN = 128
const N = SPAN / GRID
/** A heap grows no higher than this. */
const HEAP = 3.6

const m = new Matrix4()
const q = new Quaternion()
const spinQ = new Quaternion()
const pos = new Vector3()
const size = new Vector3()

export class Debris {
  readonly mesh: InstancedMesh
  private readonly p: Float32Array
  private readonly v: Float32Array
  private readonly s: Float32Array
  private readonly r: Float32Array
  private readonly w: Float32Array
  /** 0 free, 1 flies, 2 lies. */
  private readonly st: Uint8Array
  /** Lies on a castle that moves: it goes along. */
  private readonly on: Uint8Array
  private readonly born: Float32Array
  private readonly heap = new Float32Array(N * N)
  private next = 0
  private flying = 0
  private clock = 0
  private high = 0
  /** Heaviest landing of the last step (for the sound of it), and where. */
  thud = 0
  thudX = 0

  constructor(readonly max: number, private readonly walls: () => readonly Structure[], lean = false) {
    this.p = new Float32Array(max * 3)
    this.v = new Float32Array(max * 3)
    this.s = new Float32Array(max * 3)
    this.r = new Float32Array(max * 4)
    this.w = new Float32Array(max * 3)
    this.st = new Uint8Array(max)
    this.on = new Uint8Array(max)
    this.born = new Float32Array(max)
    this.mesh = new InstancedMesh(part('brick', lean), kitMaterial(lean), max)
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    this.mesh.frustumCulled = false
    this.mesh.castShadow = this.mesh.receiveShadow = true
    this.mesh.count = 0
    this.mesh.name = 'debris'
    this.mesh.visible = false
    // (The colours' buffer exists from the start, or the first brick would build a new program.)
    this.mesh.setColorAt(0, new Color('#fff'))
  }

  get active(): number { return this.flying }

  private slot(): number {
    for (let t = 0; t < 40; t++) {
      const n = this.next
      this.next = (this.next + 1) % this.max
      if (this.st[n] !== 1) return n
    }
    const n = this.next
    this.next = (this.next + 1) % this.max
    return n
  }

  add(
    x: number, y: number, z: number, vx: number, vy: number, vz: number,
    sx: number, sy: number, sz: number, color: Color, from: Quaternion | null = null, spin = 1
  ): void {
    const n = this.slot(), a = n * 3, b = n * 4
    if (this.st[n] !== 1) this.flying++
    this.st[n] = 1
    this.born[n] = this.clock
    this.p[a] = x; this.p[a + 1] = y; this.p[a + 2] = z
    this.v[a] = vx; this.v[a + 1] = vy; this.v[a + 2] = vz
    this.s[a] = sx; this.s[a + 1] = sy; this.s[a + 2] = sz
    if (from) { this.r[b] = from.x; this.r[b + 1] = from.y; this.r[b + 2] = from.z; this.r[b + 3] = from.w } else {
      this.r[b] = this.r[b + 1] = this.r[b + 2] = 0; this.r[b + 3] = 1
    }
    const f = spin * (2 + Math.hypot(vx, vy, vz) * 0.22)
    this.w[a] = (Math.random() - 0.5) * 2 * f
    this.w[a + 1] = (Math.random() - 0.5) * 2 * f
    this.w[a + 2] = (Math.random() - 0.5) * 2 * f
    this.mesh.setColorAt(n, color)
    this.mesh.instanceColor!.needsUpdate = true
    this.high = Math.max(this.high, n + 1)
    this.mesh.count = this.high
    this.mesh.visible = true
    this.write(n)
  }

  private write(n: number): void {
    const a = n * 3, b = n * 4
    pos.set(this.p[a]!, this.p[a + 1]!, this.p[a + 2]!)
    q.set(this.r[b]!, this.r[b + 1]!, this.r[b + 2]!, this.r[b + 3]!)
    size.set(this.s[a]!, this.s[a + 1]!, this.s[a + 2]!)
    m.compose(pos, q, size)
    m.toArray(this.mesh.instanceMatrix.array, n * 16)
  }

  /** How high the rubble lies there. */
  ground(x: number, z: number): number {
    const i = Math.floor(x / GRID + N / 2), j = Math.floor(z / GRID + N / 2)
    return i < 0 || j < 0 || i >= N || j >= N ? 0 : this.heap[j * N + i]!
  }

  private pile(x: number, z: number, volume: number): void {
    const i = Math.floor(x / GRID + N / 2), j = Math.floor(z / GRID + N / 2)
    if (i < 1 || j < 1 || i >= N - 1 || j >= N - 1) return
    // Loose heaps are half air
    const h = volume * 1.7 / (GRID * GRID)
    const at = j * N + i
    this.heap[at] = Math.min(HEAP, this.heap[at]! + h * 0.6)
    for (const o of [at - 1, at + 1, at - N, at + N]) this.heap[o] = Math.min(HEAP, this.heap[o]! + h * 0.1)
  }

  /** What lay on a wall that is gone falls on. */
  wake(): void {
    for (let n = 0; n < this.high; n++) {
      if (this.st[n] !== 2) continue
      const a = n * 3
      if (this.p[a + 1]! > HEAP + 0.8) { this.st[n] = 1; this.flying++; this.v[a] = this.v[a + 1] = this.v[a + 2] = 0; this.born[n] = this.clock }
    }
  }

  /** The castle under some of them has moved so far. */
  ride(dx: number, dy: number): void {
    let some = false
    for (let n = 0; n < this.high; n++) {
      if (this.st[n] !== 2 || !this.on[n]) continue
      this.p[n * 3]! += dx; this.p[n * 3 + 1]! += dy
      this.write(n)
      some = true
    }
    if (some) this.mesh.instanceMatrix.needsUpdate = true
  }

  step(dt: number): void {
    this.clock += dt
    this.thud = 0
    if (!this.flying) return
    const { p, v, s, r, w } = this
    const walls = this.walls()
    const drag = Math.pow(0.86, dt)
    for (let n = 0; n < this.high; n++) {
      if (this.st[n] !== 1) continue
      const a = n * 3, b = n * 4
      const ox = p[a]!, oy = p[a + 1]!, oz = p[a + 2]!
      v[a + 1]! -= GRAVITY * dt
      v[a]! *= drag; v[a + 2]! *= drag
      let x = ox + v[a]! * dt, y = oy + v[a + 1]! * dt, z = oz + v[a + 2]! * dt
      const small = Math.min(s[a]!, s[a + 1]!, s[a + 2]!) * 0.5
      let lies = false, on = false
      const age = this.clock - this.born[n]!
      if (age > 0.12) {
        for (const wall of walls) {
          if (!wall.cellAt(x, y - small, z) || wall.cellAt(ox, oy - small, oz)) continue
          if (!wall.cellAt(x, oy - small, z)) {
            // Down onto a ledge or a tower's top
            y = oy
            on = !!wall.deck
            if (v[a + 1]! < -5) { v[a + 1] = v[a + 1]! * -0.25; v[a + 2] = v[a + 2]! + wall.face * 1.5 } else lies = Math.hypot(v[a]!, v[a + 2]!) < 1.4
            v[a]! *= 0.6; v[a + 2]! *= 0.6
          } else {
            x = ox; z = oz
            v[a]! *= -0.3; v[a + 2]! *= -0.3
          }
          break
        }
        // Off a roof it bounces and slides
        for (const wall of walls) {
          const cap = wall.capAt(x, y, z)
          if (!cap || wall.capAt(ox, oy, oz)) continue
          const dx = ox - wall.cx(cap), dz = oz - wall.cz(cap), d = Math.max(0.1, Math.hypot(dx, dz))
          x = ox; y = oy; z = oz
          v[a] = v[a]! * 0.3 + dx / d * 3.4; v[a + 2] = v[a + 2]! * 0.3 + dz / d * 3.4
          v[a + 1] = Math.abs(v[a + 1]!) * 0.18
          break
        }
      }
      let floor = this.ground(x, z)
      for (const wall of walls) { const d = wall.deck ? wall.floorAt(x, y, z) : 0; if (d > floor) { floor = d; on = true } }
      floor += small
      if (y < floor) {
        y = floor
        const hit = -v[a + 1]!
        if (hit > 4) {
          v[a + 1] = hit * (0.2 + 0.14 * Math.random())
          const heavy = hit * s[a]! * s[a + 1]! * s[a + 2]!
          if (heavy > this.thud) { this.thud = heavy; this.thudX = x }
          w[a]! *= 0.7; w[a + 1]! *= 0.7; w[a + 2]! *= 0.7
        } else {
          v[a + 1] = 0
          lies = Math.hypot(v[a]!, v[a + 2]!) < 1.2
          w[a]! *= 0.5; w[a + 1]! *= 0.5; w[a + 2]! *= 0.5
        }
        v[a]! *= 0.62; v[a + 2]! *= 0.62
      }
      p[a] = x; p[a + 1] = y; p[a + 2] = z
      q.set(r[b]!, r[b + 1]!, r[b + 2]!, r[b + 3]!)
      const turn = Math.hypot(w[a]!, w[a + 1]!, w[a + 2]!)
      if (turn > 0.01) {
        pos.set(w[a]! / turn, w[a + 1]! / turn, w[a + 2]! / turn)
        q.premultiply(spinQ.setFromAxisAngle(pos, turn * dt)).normalize()
      }
      if (lies || age > 9) {
        this.st[n] = 2
        this.on[n] = on ? 1 : 0
        this.flying--
        if (!on && y < HEAP + 1) this.pile(x, z, s[a]! * s[a + 1]! * s[a + 2]!)
      }
      r[b] = q.x; r[b + 1] = q.y; r[b + 2] = q.z; r[b + 3] = q.w
      this.write(n)
    }
    this.mesh.instanceMatrix.needsUpdate = true
  }

  /** A new battle: nothing lies about. */
  clear(): void {
    this.st.fill(0)
    this.heap.fill(0)
    this.flying = this.high = this.next = 0
    this.mesh.count = 0
    this.mesh.visible = false
  }

  dispose(): void { this.mesh.dispose() }
}
