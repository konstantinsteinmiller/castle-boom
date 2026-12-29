import {
  Bone, BoxGeometry, BufferAttribute, BufferGeometry, Color, Group, Matrix4, Quaternion, Skeleton, SkinnedMesh, Sphere, Vector3,
  type Material, type Object3D
} from 'three'
import { skinTwin, toonVC } from '../models/toon'
import { deviceTier } from '../engine/sceneTier'

/**
 * ─── Machines fall apart (#105) ──────────────────────────────────────────────
 *
 * A machine that goes down breaks into the parts of its own model — every
 * limb a piece (its rig is rigidly skinned: one bone, one part), in its own
 * colours — and a few loose blocks of its plating. They tumble, bounce, lie
 * on the floor like spare parts for LIE_FOR, then sink into it over SINK_FOR
 * and are gone. A boss falls apart the same way at the end of its death.
 *
 * `burst(rig root)` reads the live pose: each bone's part starts where the
 * skeleton holds it right now. At most MAX_PIECES lie about; past that the
 * oldest start sinking at once.
 *
 * One draw a broken machine, not one a piece (2026-12-29: a room's worth of
 * broken machines was up to 130 draws): its parts stay one skinned mesh, every
 * part on a bone of its own that flies by itself, over ONE copy of the model's
 * corners for all machines of its kind. The loose blocks of all of them are
 * another. The material is the batched doors' and cranes', so nothing compiles
 * as the first machine breaks.
 */

/** Seconds a piece lies still before it sinks, and the sink itself. */
export const LIE_FOR = 10
export const SINK_FOR = 2
/** A weak device clears up sooner (s). */
export const LIE_FOR_WEAK = 4
/** Pieces in the world at most (a crowded fight sinks its oldest early). */
export const MAX_PIECES = 160
const MAX_PIECES_WEAK = 80
/** Loose blocks in the world at most: past it the oldest one is taken. */
const BLOCKS = 48
const G = 16
const BOUNCE = 0.3

export interface ShatterHost {
  /** The floor's height under (x, z) (m), below a body at `y`. */
  floorAt(x: number, z: number, y: number): number
  /** A wall at (x, z)? (pieces bounce off). Optional. */
  solidAt?(x: number, z: number): boolean
}

/** What the pieces of one burst are drawn as. */
interface Body { mesh: SkinnedMesh; left: number }

interface Piece {
  /** The bone it hangs from, in the world. */
  mesh: Object3D
  /** Its machine (null: a loose block, `slot` of the blocks' mesh). */
  body: Body | null
  slot: number
  vx: number
  vy: number
  vz: number
  /** Spin axis (unit) and rate (rad/s). */
  ax: Vector3
  spin: number
  /** Its half height (how far it sinks, and where it rests on the floor). */
  half: number
  t: number
  rest: boolean
  /** Sinking since `sinkFrom` (the y it lay at). */
  sinking: boolean
  sinkFrom: number
}

const _m = new Matrix4()
const _m2 = new Matrix4()
const _p = new Vector3()
const _q = new Quaternion()
const _s = new Vector3()
const _c = new Vector3()
const _dq = new Quaternion()

export interface RigidParts {
  /** The model's corners again, each wholly on the bone of its part. */
  geo: BufferGeometry
  /** Each part by its bone: its middle in the model and half its height there. */
  parts: Map<number, { centre: Vector3; half: number }>
}

/** A copy of an attribute's values, `at` picking the corners (null: all in turn). */
const copyOf = (a: { count: number; getComponent(i: number, c: number): number } | undefined, size: number, at: readonly number[] | null, n: number, fill = 0): Float32Array => {
  const out = new Float32Array(n * size)
  if (!a) return out.fill(fill)
  for (let k = 0; k < n; k++) for (let c = 0; c < size; c++) out[k * size + c] = a.getComponent(at ? at[k]! : k, c)
  return out
}

/**
 * The merged rig geometry with every triangle wholly on one bone (that of its
 * first corner). Pure: a test can run it on any skinned geometry.
 */
export const rigidParts = (geo: BufferGeometry): RigidParts => {
  const pos = geo.attributes.position!
  const skin = geo.attributes.skinIndex
  const index = geo.index
  const corners = index ? index.count : pos.count
  const vert = (k: number): number => (index ? index.getX(k) : k)
  const boneOf = (k: number): number => (skin ? skin.getX(vert(k - (k % 3))) : 0)
  // A corner that triangles of two parts share is split; a rig of parts has none
  let shared = false
  for (let k = 0; k < corners && !shared; k++) shared = !!skin && skin.getX(vert(k)) !== boneOf(k)
  const at = shared ? Array.from({ length: corners }, (_, k) => vert(k)) : null
  const n = at ? corners : pos.count
  const out = new BufferGeometry()
  out.setAttribute('position', new BufferAttribute(copyOf(pos, 3, at, n), 3))
  out.setAttribute('normal', new BufferAttribute(copyOf(geo.attributes.normal, 3, at, n), 3))
  out.setAttribute('color', new BufferAttribute(copyOf(geo.attributes.color, 3, at, n, 1), 3))
  const bone = new Uint16Array(n * 4)
  const weight = new Float32Array(n * 4)
  for (let k = 0; k < n; k++) {
    bone[k * 4] = at ? boneOf(k) : skin ? skin.getX(k) : 0
    weight[k * 4] = 1
  }
  out.setAttribute('skinIndex', new BufferAttribute(bone, 4))
  out.setAttribute('skinWeight', new BufferAttribute(weight, 4))
  if (!at && index) out.setIndex(new BufferAttribute(index.array.slice(), 1))
  // Each part's box, over the corners its triangles use
  const box = new Map<number, [Vector3, Vector3]>()
  for (let k = 0; k < corners; k++) {
    const b = boneOf(k)
    let e = box.get(b)
    if (!e) box.set(b, (e = [new Vector3(Infinity, Infinity, Infinity), new Vector3(-Infinity, -Infinity, -Infinity)]))
    _p.fromBufferAttribute(pos as BufferAttribute, vert(k))
    e[0].min(_p)
    e[1].max(_p)
  }
  const parts = new Map([...box].map(([b, [lo, hi]]) => [b, { centre: lo.clone().add(hi).multiplyScalar(0.5), half: (hi.y - lo.y) / 2 }] as const))
  return { geo: out, parts }
}

/** The copy of each model's geometry, made as the first of its kind breaks. */
const rigid = new WeakMap<BufferGeometry, RigidParts>()
const rigidOf = (geo: BufferGeometry): RigidParts => {
  let r = rigid.get(geo)
  if (!r) {
    const made = r = rigidParts(geo)
    rigid.set(geo, r)
    geo.addEventListener('dispose', () => made.geo.dispose())
  }
  return r
}

/** `n` colours off a geometry's vertex colours (spread through it). */
export const sampleColors = (geo: BufferGeometry, n: number): string[] => {
  const col = geo.attributes.color
  if (!col || !col.count) return []
  const out: string[] = []
  const c = new Color()
  for (let k = 0; k < n; k++) {
    const v = Math.floor(((k + 0.5) / n) * col.count)
    out.push(`#${c.setRGB(col.getX(v), col.getY(v), col.getZ(v)).getHexString()}`)
  }
  return out
}

/** The loose blocks: one box a bone, all in one mesh, a free one squeezed to nothing. */
const buildBlocks = (mat: Material): SkinnedMesh => {
  const box = new BoxGeometry(1, 1, 1)
  const [bp, bn] = [box.attributes.position!, box.attributes.normal!]
  const v = bp.count
  const n = v * BLOCKS
  const g = new BufferGeometry()
  const [pos, nor, bone, weight, idx] = [new Float32Array(n * 3), new Float32Array(n * 3), new Uint16Array(n * 4), new Float32Array(n * 4), [] as number[]]
  for (let b = 0; b < BLOCKS; b++) {
    pos.set(bp.array, b * v * 3)
    nor.set(bn.array, b * v * 3)
    for (let k = 0; k < v; k++) { bone[(b * v + k) * 4] = b; weight[(b * v + k) * 4] = 1 }
    for (const i of box.index!.array) idx.push(b * v + i)
  }
  g.setAttribute('position', new BufferAttribute(pos, 3))
  g.setAttribute('normal', new BufferAttribute(nor, 3))
  g.setAttribute('color', new BufferAttribute(new Float32Array(n * 3), 3))
  g.setAttribute('skinIndex', new BufferAttribute(bone, 4))
  g.setAttribute('skinWeight', new BufferAttribute(weight, 4))
  g.setIndex(idx)
  box.dispose()
  const m = new SkinnedMesh(g, mat)
  const bones = Array.from({ length: BLOCKS }, () => { const b = new Bone(); b.scale.setScalar(0); return b })
  m.add(...bones)
  m.bind(new Skeleton(bones, bones.map(() => new Matrix4())), new Matrix4())
  m.boundingSphere = new Sphere()
  m.visible = false
  m.name = 'loose blocks'
  return m
}

export class Shatter {
  readonly root = new Group()
  readonly pieces: Piece[] = []
  private readonly mat: Material = skinTwin(toonVC())
  private readonly bodies: Body[] = []
  private blocks: SkinnedMesh | null = null
  private readonly blockUsed: Array<Piece | null> = new Array<Piece | null>(BLOCKS).fill(null)
  private readonly lie = deviceTier() === 'weak' ? LIE_FOR_WEAK : LIE_FOR
  private readonly most = deviceTier() === 'weak' ? MAX_PIECES_WEAK : MAX_PIECES

  constructor(parent: Object3D, private readonly host: ShatterHost) {
    parent.add(this.root)
  }

  /**
   * Break the model under `model` (every skinned mesh in it) into its parts
   * where it stands now, plus `blocks` loose blocks in its `colors`; they fly
   * out from `from` (the hit's origin pushes them away a little).
   */
  burst(model: Object3D, colors: readonly string[] = [], blocks = 5, from?: { x: number; z: number }, power = 1): void {
    model.updateMatrixWorld(true)
    const meshes: SkinnedMesh[] = []
    model.traverse((o) => {
      const sm = o as SkinnedMesh
      if (sm.isSkinnedMesh && sm.visible && sm.renderOrder >= 0) meshes.push(sm)
    })
    _c.set(0, 0, 0)
    let count = 0
    const spawned: Piece[] = []
    for (const sm of meshes) {
      const { geo, parts } = rigidOf(sm.geometry)
      const inv = sm.skeleton.boneInverses
      const idle = new Bone()
      const bones: Bone[] = sm.skeleton.bones.map(() => idle)
      const back = bones.map(() => new Matrix4())
      const mesh = new SkinnedMesh(geo, this.mat)
      const body: Body = { mesh, left: 0 }
      // (A part whose bone the rig lost, or of no bone at all, stays a point)
      idle.scale.setScalar(0)
      mesh.add(idle)
      for (const [b, part] of parts) {
        const bone = sm.skeleton.bones[b]
        if (!bone) continue
        // Rigid skinning: world = mesh · bindInv · bone · boneInv · bind.
        _m.copy(sm.matrixWorld).multiply(sm.bindMatrixInverse).multiply(bone.matrixWorld).multiply(inv[b]!).multiply(sm.bindMatrix)
        _m2.makeTranslation(part.centre.x, part.centre.y, part.centre.z)
        _m.multiply(_m2).decompose(_p, _q, _s)
        const own = bones[b] = new Bone()
        own.position.copy(_p)
        own.quaternion.copy(_q)
        own.scale.copy(_s)
        back[b]!.makeTranslation(-part.centre.x, -part.centre.y, -part.centre.z)
        mesh.add(own)
        spawned.push(this.add(own, Math.max(0.05, part.half * _s.y), body, -1))
        body.left++
        _c.add(_p)
        count++
      }
      if (!body.left) continue
      mesh.bind(new Skeleton(bones, back), new Matrix4())
      mesh.boundingSphere = new Sphere()
      this.root.add(mesh)
      this.bodies.push(body)
    }
    if (!count) model.getWorldPosition(_c)
    else _c.multiplyScalar(1 / count)
    // No colours given: the plating's own, sampled off the model.
    if (!colors.length && meshes[0]) colors = sampleColors(meshes[0].geometry, 3)
    // Loose plating blocks in its own colours.
    for (let k = 0; k < blocks && colors.length; k++) spawned.push(this.block(0.12 + Math.random() * 0.14, colors[k % colors.length]!))
    // Out from the middle, away from the hit, up, spinning.
    for (const pc of spawned) {
      let dx = pc.mesh.position.x - _c.x
      let dz = pc.mesh.position.z - _c.z
      if (from) {
        const fl = Math.hypot(_c.x - from.x, _c.z - from.z) || 1
        dx += ((_c.x - from.x) / fl) * 0.4
        dz += ((_c.z - from.z) / fl) * 0.4
      }
      const l = Math.hypot(dx, dz) || 1
      const sp = (1.5 + Math.random() * 2.5) * power
      pc.vx = (dx / l) * sp + (Math.random() - 0.5)
      pc.vz = (dz / l) * sp + (Math.random() - 0.5)
      pc.vy = (2.5 + Math.random() * 3) * power
    }
    // Over the cap: the oldest start sinking now.
    const over = this.pieces.length - this.most
    for (let k = 0; k < over; k++) {
      const pc = this.pieces[k]!
      if (pc.t < this.lie) pc.t = this.lie
    }
    this.bounds()
  }

  /** A loose block `s` wide near the burst's middle (`_c`), on a free bone or the oldest block's. */
  private block(s: number, hex: string): Piece {
    if (!this.blocks) this.root.add(this.blocks = buildBlocks(this.mat))
    let slot = this.blockUsed.indexOf(null)
    if (slot < 0) {
      const old = this.pieces.find(p => p.slot >= 0)!
      slot = old.slot
      this.drop(old)
    }
    const bone = this.blocks.skeleton.bones[slot]!
    bone.scale.setScalar(s)
    bone.quaternion.identity()
    bone.position.set(_c.x + (Math.random() - 0.5) * 0.5, _c.y + (Math.random() - 0.3) * 0.6, _c.z + (Math.random() - 0.5) * 0.5)
    const col = this.blocks.geometry.attributes.color as BufferAttribute
    const c = new Color(hex)
    const v = col.count / BLOCKS
    for (let k = slot * v; k < (slot + 1) * v; k++) col.setXYZ(k, c.r, c.g, c.b)
    col.needsUpdate = true
    return this.blockUsed[slot] = this.add(bone, s / 2, null, slot)
  }

  private add(mesh: Object3D, half: number, body: Body | null, slot: number): Piece {
    const ax = new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize()
    const pc: Piece = { mesh, body, slot, vx: 0, vy: 0, vz: 0, ax, spin: 4 + Math.random() * 8, half, t: 0, rest: false, sinking: false, sinkFrom: 0 }
    this.pieces.push(pc)
    return pc
  }

  /** A piece is gone; with a machine's last one its mesh. */
  private drop(pc: Piece): void {
    const k = this.pieces.indexOf(pc)
    if (k >= 0) this.pieces.splice(k, 1)
    pc.mesh.scale.setScalar(0)
    if (!pc.body) { this.blockUsed[pc.slot] = null; return }
    if (--pc.body.left > 0) return
    this.free(pc.body)
    this.bodies.splice(this.bodies.indexOf(pc.body), 1)
  }

  /** (The corners stay: the next machine of its kind breaks into the same ones) */
  private free(b: Body): void {
    b.mesh.removeFromParent()
    b.mesh.skeleton.dispose()
  }

  /** The balls the meshes are culled by, round their pieces as they lie now. */
  private bounds(): void {
    const fit = (m: SkinnedMesh, mine: (p: Piece) => boolean): number => {
      let n = 0
      _p.set(0, 0, 0)
      for (const p of this.pieces) if (mine(p)) { _p.add(p.mesh.position); n++ }
      const ball = m.boundingSphere!
      ball.center.copy(_p.multiplyScalar(1 / Math.max(1, n)))
      let r = 0
      for (const p of this.pieces) if (mine(p)) r = Math.max(r, ball.center.distanceTo(p.mesh.position))
      ball.radius = r + 1.5
      return n
    }
    for (const b of this.bodies) fit(b.mesh, p => p.body === b)
    if (this.blocks) this.blocks.visible = fit(this.blocks, p => p.slot >= 0) > 0
  }

  /** One step: tumble and bounce, lie, sink, go. */
  update(dt: number): void {
    if (!this.pieces.length) return
    const h = this.host
    let moved = false
    for (let k = this.pieces.length - 1; k >= 0; k--) {
      const pc = this.pieces[k]!
      pc.t += dt
      const m = pc.mesh
      if (pc.t >= this.lie) {
        if (!pc.sinking) { pc.sinking = true; pc.rest = true; pc.sinkFrom = m.position.y }
        const s = (pc.t - this.lie) / SINK_FOR
        m.position.y = pc.sinkFrom - s * (pc.half * 2 + 0.1)
        moved = true
        if (s >= 1) this.drop(pc)
        continue
      }
      if (pc.rest) continue
      moved = true
      pc.vy -= G * dt
      const nx = m.position.x + pc.vx * dt
      const nz = m.position.z + pc.vz * dt
      if (h.solidAt?.(nx, m.position.z)) pc.vx *= -BOUNCE
      else m.position.x = nx
      if (h.solidAt?.(m.position.x, nz)) pc.vz *= -BOUNCE
      else m.position.z = nz
      m.position.y += pc.vy * dt
      _dq.setFromAxisAngle(pc.ax, pc.spin * dt)
      m.quaternion.premultiply(_dq)
      const floor = h.floorAt(m.position.x, m.position.z, m.position.y + pc.half) + pc.half
      if (m.position.y <= floor) {
        m.position.y = floor
        if (Math.abs(pc.vy) < 1.2) {
          pc.vy = 0
          pc.vx *= 0.6
          pc.vz *= 0.6
          pc.spin *= 0.5
          if (Math.hypot(pc.vx, pc.vz) < 0.15) pc.rest = true
        } else {
          pc.vy = -pc.vy * BOUNCE
          pc.vx *= 0.75
          pc.vz *= 0.75
          pc.spin *= 0.7
        }
      }
      // Fell into a pit: gone after its rest, like the rest.
      if (m.position.y < -60) pc.rest = true
    }
    if (moved) this.bounds()
  }

  clear(): void {
    for (const b of this.bodies) this.free(b)
    this.bodies.length = 0
    this.pieces.length = 0
    this.blockUsed.fill(null)
    if (this.blocks) {
      this.blocks.removeFromParent()
      this.blocks.geometry.dispose()
      this.blocks.skeleton.dispose()
      this.blocks = null
    }
  }

  dispose(): void {
    this.clear()
    this.root.removeFromParent()
  }
}
