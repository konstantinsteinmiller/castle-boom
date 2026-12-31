import { BufferAttribute, BufferGeometry, DoubleSide, Group, Matrix4, Mesh, MeshLambertMaterial, Quaternion, Vector3 } from 'three'
import { Shape, type RGB } from './shape'
import { U, type Cell, type Structure } from './structure'

/**
 * ─── Rip it out (VITE_APP_RIP_OUT) ───────────────────────────────────────────
 *
 * After the enemy's last shot our gunner has one harpoon, and a moment to aim it:
 * at a tower that stands on a storey shot half to pieces, or hangs on its
 * neighbours since its foot is gone. It bites, the rope goes tight, and the tower
 * is torn out towards us. That tower sways and creaks through all of the enemy's
 * turn, so the player has seen it coming. A frame that would have given way after
 * the volley waits for the harpoon too (one of them, `waits`), and falls by itself
 * when nobody pulls. No such tower: no harpoon.
 */
const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('rip')
/** (`?rip=on|off` pins it for a look.) */
export const rips = { on: asked ? asked === 'on' : import.meta.env.VITE_APP_RIP_OUT === 'true' }

/** The first castle it comes to: the ones before it teach to aim, to fire and to parry. */
export const RIP_FROM = 3
/** Seconds (real ones) to aim, and while it is being learned. */
export const RIP_TIME = 3.4
export const RIP_LEARNING = 12
/** The first moment of it takes no shot: a tap meant for the enemy's last ball must not cost the harpoon. */
export const RIP_WAIT = 0.4
/** How slow the battle runs meanwhile. */
export const RIP_SLOW = 0.3
/** The smoke clears so much faster than the battle runs. */
export const RIP_CLEARS = 9
/** How fast it flies (m/s), and how long the gunner heaves (s) until the tower gives. */
export const RIP_SPEED = 72
export const RIP_HEAVE = 0.85
/** The wall round the hole takes this share of a cannonball when it tears. */
export const RIP_BLOW = 0.7

/** So little left of a storey (share), with so many on top of it, is a weak one. */
const WEAK = 0.62
const OVER = 2

export interface Weak { cell: Cell; falls: Cell[] }

/**
 * The tower the harpoon is for: of all that stand on a weak storey, or hang, the one that
 * brings most down with it. `seen`: whether the storey can be hit from where the gun stands.
 */
export const weakest = (s: Structure, seen: (c: Cell) => boolean): Weak | null => {
  let best: Weak | null = null
  for (const c of s.cells) {
    if (c.state !== 'stands' || (c.hp > c.max * WEAK && !s.hangs(c))) continue
    if (s.loadOn(c) < OVER || !seen(c)) continue
    const falls = s.fallsWith(c, true)
    if (!best || falls.length > best.falls.length) best = { cell: c, falls }
  }
  return best
}

// ─── A tower that sways ──────────────────────────────────────────────────────

/** How far a swaying tower's top goes (m), and how far it leans under the rope before it tears. */
const SWAY = 0.24
const HEAVE = 1.5
const X = new Vector3(1, 0, 0), Z = new Vector3(0, 0, 1)
const q1 = new Quaternion(), v1 = new Vector3()

export class Sway {
  readonly matrix = new Matrix4()
  readonly turn = new Quaternion()
  readonly foot = new Vector3()
  readonly cells: Cell[]
  private readonly tall: number

  constructor(s: Structure, readonly cell: Cell, falls: readonly Cell[]) {
    this.cells = [...falls]
    for (const c of falls) { const cap = s.capOn(c); if (cap) this.cells.push(cap) }
    this.tall = Math.max(1, ...this.cells.map(c => c.k - cell.k + 1)) * U
    this.foot.set(s.cx(cell), cell.k * U, s.cz(cell) + s.face * U / 2)
  }

  /** `heave` 0..1: how far the rope has it. */
  at(time: number, heave: number, calm: boolean): void {
    const a = (calm ? 0.4 : 1) * SWAY / this.tall
    this.turn.setFromAxisAngle(X, a * (0.8 + Math.sin(time * 2.3)) + heave * HEAVE / this.tall)
    q1.setFromAxisAngle(Z, a * 0.8 * Math.sin(time * 3.1) + heave * 0.012 * Math.sin(time * 41))
    this.turn.multiply(q1)
    this.matrix.makeRotationFromQuaternion(this.turn)
    v1.copy(this.foot).applyQuaternion(this.turn)
    this.matrix.setPosition(this.foot.x - v1.x, this.foot.y - v1.y, this.foot.z - v1.z)
  }

  still(): void { this.matrix.identity(); this.turn.identity() }
}

// ─── The harpoon and its rope ────────────────────────────────────────────────

const IRON: RGB = [0.24, 0.27, 0.36], EDGE: RGB = [0.62, 0.68, 0.78], SHAFT: RGB = [0.46, 0.27, 0.13], GOLD: RGB = [0.95, 0.66, 0.16]
/** From the rope's ring to the tip (m); it points along -z, its tip in the middle. */
const HARPOON_LONG = 4.4
const spear = (): BufferGeometry => {
  const s = new Shape(), L = HARPOON_LONG
  s.box(0, 0, L * 0.58, 0.3, 0.3, L * 0.84, SHAFT)
  for (const z of [L * 0.3, L * 0.9]) s.box(0, 0, z, 0.42, 0.42, 0.22, GOLD)
  // Four flat faces to a point, and four barbs that hold it in the wall
  const tip: RGB = [0, 0, 0], w = 0.42, z = 1.15
  const ring: RGB[] = [[-w, -w, z], [w, -w, z], [w, w, z], [-w, w, z]]
  for (let k = 0; k < 4; k++) s.quad(ring[(k + 1) % 4]!, ring[k]!, tip, tip, k === 2 ? EDGE : IRON, EDGE)
  s.quad(ring[0]!, ring[1]!, ring[2]!, ring[3]!, IRON)
  for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    const o = 0.14, a: RGB = [x * 0.2, y * 0.2, 0.75], b: RGB = [x * 1.05, y * 1.05, 1.95], c: RGB = [x * 0.2, y * 0.2, 1.45]
    const side = (p: RGB, d: number): RGB => [p[0] + y * d, p[1] + x * d, p[2]]
    for (const d of [o, -o]) s.quad(side(a, d), side(b, d), side(c, d), side(c, d), IRON, EDGE)
    s.quad(side(a, o), side(b, o), side(b, -o), side(a, -o), EDGE)
  }
  return s.build()
}

/** (Bigger than a real one: it has to be seen from across the river.) */
const SIZE = 1.35
/** Rings along the rope, and corners to a ring. */
const RINGS = 28
const CORNERS = 5
const THICKNESS = 0.19
const rope = (): BufferGeometry => {
  const n = RINGS * CORNERS, col = new Float32Array(n * 3), idx: number[] = []
  for (let r = 0; r < RINGS; r++) {
    for (let c = 0; c < CORNERS; c++) {
      // (Twisted: light and dark strands run round it.)
      const v = (r + c) % CORNERS < 2 ? 0.62 : 1
      col.set([0.86 * v, 0.7 * v, 0.44 * v], (r * CORNERS + c) * 3)
      if (r === RINGS - 1) continue
      const a = r * CORNERS + c, b = r * CORNERS + (c + 1) % CORNERS
      idx.push(a, a + CORNERS, b, b, a + CORNERS, b + CORNERS)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3))
  g.setAttribute('normal', new BufferAttribute(new Float32Array(n * 3), 3))
  g.setAttribute('color', new BufferAttribute(col, 3))
  g.setIndex(idx)
  return g
}

const way = new Vector3(), side = new Vector3(), up = new Vector3(), UP = new Vector3(0, 1, 0), AHEAD = new Vector3(0, 0, -1)

export class Harpoon {
  readonly root = new Group()
  private readonly paint = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide })
  private readonly spear = new Mesh(spear(), this.paint)
  private readonly rope = new Mesh(rope(), this.paint)
  /** Its tip. */
  readonly tip = new Vector3()
  private readonly tail = new Vector3()

  constructor() {
    this.root.name = 'harpoon'
    this.rope.frustumCulled = false
    this.spear.castShadow = true
    this.spear.scale.setScalar(SIZE)
    this.root.add(this.spear, this.rope)
    this.root.visible = false
  }

  /** Its tip at a point, on its way along `dir`; the rope runs back to `from` and hangs `sag` m through. */
  put(tip: Vector3, dir: Vector3, from: Vector3, sag: number): void {
    this.root.visible = true
    this.tip.copy(tip)
    this.spear.position.copy(tip)
    this.spear.quaternion.setFromUnitVectors(AHEAD, way.copy(dir).normalize())
    this.tail.copy(tip).addScaledVector(way, -HARPOON_LONG * SIZE)
    this.rope.visible = this.tail.distanceTo(from) > 0.5 && this.tail.z < from.z
    if (!this.rope.visible) return
    const pos = this.rope.geometry.getAttribute('position') as BufferAttribute, nor = this.rope.geometry.getAttribute('normal') as BufferAttribute
    way.copy(this.tail).sub(from).normalize()
    side.crossVectors(way, UP).normalize()
    up.crossVectors(side, way)
    for (let r = 0; r < RINGS; r++) {
      const k = r / (RINGS - 1)
      v1.copy(from).lerp(this.tail, k)
      v1.y -= sag * 4 * k * (1 - k)
      for (let c = 0; c < CORNERS; c++) {
        const a = c / CORNERS * Math.PI * 2, x = Math.cos(a), y = Math.sin(a), n = r * CORNERS + c
        nor.setXYZ(n, side.x * x + up.x * y, side.y * x + up.y * y, side.z * x + up.z * y)
        pos.setXYZ(n, v1.x + nor.getX(n) * THICKNESS, v1.y + nor.getY(n) * THICKNESS, v1.z + nor.getZ(n) * THICKNESS)
      }
    }
    pos.needsUpdate = nor.needsUpdate = true
  }

  hide(): void { this.root.visible = false }
  dispose(): void { this.spear.geometry.dispose(); this.rope.geometry.dispose(); this.paint.dispose() }
}
