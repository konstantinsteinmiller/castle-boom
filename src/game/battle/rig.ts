import {
  Bone, BufferAttribute, BufferGeometry, Euler, Group, Matrix4, MeshLambertMaterial, Quaternion, Skeleton, SkinnedMesh, Vector3, type Object3D
} from 'three'
import { CH, CHANNELS, LEAD, type Move } from './moves'

/**
 * ─── A figure and its body ───────────────────────────────────────────────────
 *
 * Loads a sculpted figure (Blender, `tools/sculpt`) and moves it as a body moves:
 * a move says where the hips, chest, head, hands and feet are; knees and elbows
 * follow from that (two bones each), so a planted foot stays planted while the
 * weight shifts over it. Hips lead, the chest follows, hands come last; hair,
 * plume and cape swing after. On top: breath, blinks, glances, and blows that
 * push the whole body.
 */

export interface Figure { parts: BufferGeometry[]; bones: { name: string; parent: number; at: [number, number, number] }[] }

const sizes = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 } as const
interface Gltf {
  nodes: { name: string; translation?: [number, number, number]; children?: number[]; skin?: number }[]
  skins: { joints: number[] }[]
  meshes: { primitives: { attributes: Record<string, number>; indices: number; material: number }[] }[]
  materials: { name: string }[]
  accessors: { bufferView: number; byteOffset?: number; componentType: number; count: number; type: keyof typeof sizes; normalized?: boolean }[]
  bufferViews: { byteOffset?: number; byteLength: number }[]
}

/** What glows and what is lit, in one mesh: one draw a figure (`glow` per corner says which). */
const oneDraw = (parts: { geo: BufferGeometry; glow: boolean }[]): BufferGeometry => {
  const geo = new BufferGeometry()
  const counts = parts.map(p => p.geo.attributes.position!.count)
  const total = counts.reduce((a, b) => a + b, 0)
  for (const name of Object.keys(parts[0]!.geo.attributes)) {
    const all = parts.map(p => p.geo.attributes[name] as BufferAttribute)
    const first = all[0]!
    const out = new (first.array.constructor as new (n: number) => Float32Array)(total * first.itemSize)
    let at = 0
    for (const a of all) { out.set(a.array, at); at += a.array.length }
    geo.setAttribute(name, new BufferAttribute(out, first.itemSize, first.normalized))
  }
  const lit = new Uint8Array(total), idx: number[] = []
  let from = 0
  parts.forEach((p, n) => {
    if (p.glow) lit.fill(1, from, from + counts[n]!)
    for (const k of p.geo.index!.array) idx.push(k + from)
    from += counts[n]!
  })
  geo.setAttribute('glow', new BufferAttribute(lit, 1))
  geo.setIndex(idx)
  return geo
}

/** The few things our own exports hold: one skinned mesh and its bones. */
export const readFigure = (buf: ArrayBuffer): Figure => {
  const dv = new DataView(buf)
  const len = dv.getUint32(12, true)
  const j = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, len))) as Gltf
  const bin = 20 + len + 8
  const array = (n: number): BufferAttribute => {
    const a = j.accessors[n]!, v = j.bufferViews[a.bufferView]!
    const at = bin + (v.byteOffset ?? 0) + (a.byteOffset ?? 0)
    const count = a.count * sizes[a.type]
    const make = { 5126: Float32Array, 5123: Uint16Array, 5121: Uint8Array, 5120: Int8Array, 5125: Uint32Array }[a.componentType as 5126]
    const bytes = count * make.BYTES_PER_ELEMENT
    return new BufferAttribute(new make(buf.slice(at, at + bytes)), sizes[a.type], a.normalized ?? false)
  }
  const parts = j.meshes[0]!.primitives.map(p => {
    const geo = new BufferGeometry()
    for (const [from, to] of [['POSITION', 'position'], ['NORMAL', 'normal'], ['COLOR_0', 'color'], ['JOINTS_0', 'skinIndex'], ['WEIGHTS_0', 'skinWeight']] as const) {
      geo.setAttribute(to, array(p.attributes[from]!))
    }
    geo.setIndex(array(p.indices))
    return { geo, glow: j.materials[p.material]!.name === 'glow' }
  })
  const joints = j.skins[0]!.joints
  const bones = joints.map(n => ({
    name: j.nodes[n]!.name,
    parent: joints.findIndex(o => j.nodes[o]!.children?.includes(n)),
    at: j.nodes[n]!.translation ?? [0, 0, 0] as [number, number, number]
  }))
  return { parts: [oneDraw(parts)], bones }
}

/** The figures' paint, seen through a colour (a mage of another school); what glows keeps its own and no shade. */
const robes = new Map<string, MeshLambertMaterial>()
const robe = (color: string): MeshLambertMaterial => {
  let m = robes.get(color)
  if (m) return m
  m = new MeshLambertMaterial({ vertexColors: true, color })
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float glow;\nvarying float vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow;')
      .replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, vColor.rgb, vGlow);\n#include <opaque_fragment>')
  }
  m.customProgramCacheKey = () => 'figure'
  robes.set(color, m)
  return m
}

const qh = new Quaternion(), qt = new Quaternion(), qa = new Quaternion(), qb = new Quaternion(), qc = new Quaternion()
const e = new Euler()
const S = new Vector3(), T = new Vector3(), D = new Vector3(), P = new Vector3(), E = new Vector3(), X = new Vector3(), Y = new Vector3(), Z = new Vector3()
const ph = new Vector3(), pt = new Vector3()
const basis = new Matrix4()

/** A turn whose down is `dir` and whose bend axis is `x`. */
const aim = (dir: Vector3, x: Vector3, out: Quaternion): Quaternion => {
  Y.copy(dir).negate().normalize()
  Z.crossVectors(x, Y).normalize()
  P.crossVectors(Y, Z)
  const m00 = P.x, m01 = Y.x, m02 = Z.x, m10 = P.y, m11 = Y.y, m12 = Z.y, m20 = P.z, m21 = Y.z, m22 = Z.z
  const tr = m00 + m11 + m22
  if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1); out.set((m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s) }
  else if (m00 > m11 && m00 > m22) { const s = 2 * Math.sqrt(1 + m00 - m11 - m22); out.set(0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s) }
  else if (m11 > m22) { const s = 2 * Math.sqrt(1 + m11 - m00 - m22); out.set((m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s) }
  else { const s = 2 * Math.sqrt(1 + m22 - m00 - m11); out.set((m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s) }
  return out.normalize()
}

const N = CHANNELS.length

/** Smooth through every key: eased where it turns, never past a key it rests on. */
const sample = (move: Move, t: number, out: Float32Array): void => {
  for (let c = 0; c < N; c++) {
    let at = t + LEAD[c]! * (move.dur < 1 ? 0.5 : 1)
    if (move.loop) at = ((at % move.dur) + move.dur) % move.dur
    else at = Math.min(move.dur, Math.max(0, at))
    const k = move.keys
    let n = 0
    while (n < k.length - 2 && k[n + 1]!.t <= at) n++
    const a = k[n]!, b = k[n + 1] ?? a
    const span = b.t - a.t
    const y0 = a.v[c]!, y1 = b.v[c]!
    if (span <= 0) { out[c] = y1; continue }
    const prev = n > 0 ? k[n - 1]! : move.loop ? k[k.length - 2]! : a
    const next = n + 2 < k.length ? k[n + 2]! : move.loop ? k[1]! : b
    const pd = n > 0 ? a.t - prev.t : move.loop ? move.dur - prev.t : 0
    const nd = n + 2 < k.length ? next.t - b.t : move.loop ? next.t : 0
    const slope = (l: number, m: number, r: number, dl: number, dr: number): number => {
      if (dl <= 0 || dr <= 0) return 0
      const p = (m - l) / dl, q = (r - m) / dr
      return p * q <= 0 ? 0 : 2 * p * q / (p + q)
    }
    const m0 = slope(prev.v[c]!, y0, y1, pd, span), m1 = slope(y0, y1, next.v[c]!, span, nd)
    const u = (at - a.t) / span, u2 = u * u, u3 = u2 * u
    out[c] = (2 * u3 - 3 * u2 + 1) * y0 + (u3 - 2 * u2 + u) * span * m0 + (-2 * u3 + 3 * u2) * y1 + (u3 - u2) * span * m1
  }
}

/** Where a limb's end is from its start, and how it bends. */
const limb = (from: Vector3, to: Vector3, l1: number, l2: number, pole: Vector3, sign: number, parent: Quaternion, a: Bone, b: Bone, world: Quaternion): void => {
  D.subVectors(to, from)
  const most = l1 + l2
  const far = D.length()
  // A little give: a drawn arm reaches further than a real one
  const give = Math.min(1.16, Math.max(1, far / (most * 0.995)))
  const p1 = l1 * give, p2 = l2 * give
  const d = Math.min(far, (p1 + p2) * 0.9995)
  D.normalize()
  X.crossVectors(D, pole).normalize()
  E.crossVectors(X, D).normalize()
  const cos = Math.min(1, Math.max(-1, (p1 * p1 + d * d - p2 * p2) / (2 * p1 * d)))
  const sin = Math.sqrt(1 - cos * cos)
  const kx = D.x * p1 * cos + E.x * p1 * sin, ky = D.y * p1 * cos + E.y * p1 * sin, kz = D.z * p1 * cos + E.z * p1 * sin
  const ex = D.x * d - kx, ey = D.y * d - ky, ez = D.z * d - kz
  // (Bend axis along +x at rest: elbows point back, knees forward)
  X.multiplyScalar(sign)
  const ax = X.clone()
  aim(E.set(kx, ky, kz), ax, qa)
  aim(E.set(ex, ey, ez), ax, qb)
  a.quaternion.copy(qc.copy(parent).invert()).multiply(qa)
  b.quaternion.copy(qc.copy(qa).invert()).multiply(qb)
  b.position.y = -p1
  world.copy(qb)
}

export class Rig {
  readonly root = new Group()
  readonly bones: Record<string, Bone> = {}
  /** Where a held thing hangs. */
  readonly grip: Object3D
  readonly meshes: SkinnedMesh[] = []
  private readonly rest: Record<string, Vector3> = {}
  private move: Move
  private t = 0
  private readonly now = new Float32Array(N)
  private readonly was = new Float32Array(N)
  private readonly pose = new Float32Array(N)
  private fade = 1
  private fadeFor = 0.2
  private queue: Move | null = null
  private clock: number
  private blink = 1
  /** The body pushed off its balance (m, and m/s): back, down, to the side. */
  private readonly push = new Vector3()
  private readonly pushV = new Vector3()
  /** Look here (model space, about 1 = a man's height); null: as the move says. */
  look: Vector3 | null = null
  private lookYaw = 0
  private lookPitch = 0
  private readonly fore = new Quaternion()
  private readonly swing = new Vector3()
  private readonly swingV = new Vector3()
  private lastYaw = 0
  private lastTilt = 0
  speed = 1
  onEnd: (() => void) | null = null
  /** The cape and hair in a breeze. */
  wind = 1

  constructor(fig: Figure, first: Move, readonly scale = 2.5, seed = Math.random(), tint: string | null = null) {
    const list = fig.bones.map(b => {
      const bone = new Bone()
      bone.name = b.name
      bone.position.set(...b.at)
      this.bones[b.name] = bone
      this.rest[b.name] = new Vector3(...b.at)
      return bone
    })
    fig.bones.forEach((b, n) => { if (b.parent >= 0) list[b.parent]!.add(list[n]!) })
    const top = list.find((_, n) => fig.bones[n]!.parent < 0)!
    this.root.add(top)
    this.root.updateMatrixWorld(true)
    const skeleton = new Skeleton(list)
    for (const geo of fig.parts) {
      const mesh = new SkinnedMesh(geo, robe(tint ?? '#ffffff'))
      mesh.bind(skeleton, mesh.matrixWorld)
      mesh.castShadow = true
      mesh.receiveShadow = false
      mesh.frustumCulled = false
      this.root.add(mesh)
      this.meshes.push(mesh)
    }
    this.root.scale.setScalar(scale)
    this.grip = this.bones.weapon ?? this.bones.handR!
    this.move = first
    this.clock = seed * 50
    this.t = first.loop ? seed * first.dur : 0
    sample(first, this.t, this.now)
    this.update(0)
  }

  /** Its bones are a texture of its own on the graphics chip. (The body is shared.) */
  dispose(): void { this.meshes[0]?.skeleton.dispose() }

  get playing(): Move { return this.move }
  get time(): number { return this.t }

  /** Go over into a move, from wherever the body is now. `then`: what follows it. */
  play(move: Move, fade = 0.2, then: Move | null = null, at = 0): void {
    this.was.set(this.now)
    this.move = move
    this.queue = then
    this.t = at
    this.fade = fade > 0 ? 0 : 1
    this.fadeFor = fade
  }

  /** A blow through the whole body: back (+), down (+), sideways. */
  shove(back: number, down = 0, side = 0): void {
    this.pushV.x += side; this.pushV.y -= down; this.pushV.z -= back
  }

  update(dt: number): void {
    this.clock += dt
    this.t += dt * this.speed
    if (!this.move.loop && this.t >= this.move.dur) {
      const end = this.onEnd
      if (this.queue) { const q = this.queue; this.play(q, 0.35) }
      if (end) { this.onEnd = null; end() }
    }
    sample(this.move, this.t, this.pose)
    this.fade = Math.min(1, this.fade + dt / Math.max(0.001, this.fadeFor))
    const f = this.fade * this.fade * (3 - 2 * this.fade)
    for (let c = 0; c < N; c++) this.now[c] = this.was[c]! + (this.pose[c]! - this.was[c]!) * f
    // The push springs back, a little past its place
    for (const k of ['x', 'y', 'z'] as const) {
      this.pushV[k] += (-170 * this.push[k] - 15 * this.pushV[k]) * dt
      this.push[k] = Math.max(-0.16, Math.min(0.16, this.push[k] + this.pushV[k] * dt))
    }
    this.solve(dt)
  }

  private solve(dt: number): void {
    const v = this.now, b = this.bones, r = this.rest, c = this.clock
    const breath = Math.sin(c * 1.9), sway = Math.sin(c * 0.53) + 0.5 * Math.sin(c * 0.91 + 1)
    const { push } = this
    // Hips
    const hy = v[CH.hy]! + push.y - Math.abs(push.z) * 0.25
    ph.set(v[CH.hx]! + push.x + sway * 0.0035, r.hips!.y + hy + breath * 0.0014, v[CH.hz]! + push.z)
    b.hips!.position.copy(ph)
    qh.setFromEuler(e.set(v[CH.hrx]! + push.z * -0.9, v[CH.hry]!, v[CH.hrz]! - push.x * 1.2, 'YXZ'))
    b.hips!.quaternion.copy(qh)
    // Chest
    pt.copy(r.torso!).applyQuaternion(qh).add(ph)
    qa.setFromEuler(e.set(v[CH.trx]! - breath * 0.016 - push.z * -2.2, v[CH.try]!, v[CH.trz]! + push.x * 1.6 + sway * 0.006, 'YXZ'))
    b.torso!.quaternion.copy(qa)
    qt.copy(qh).multiply(qa)
    const lift = 1 + breath * 0.008
    b.torso!.scale.set(lift, 1, lift)
    // Head: what the move says, eased towards what there is to look at
    let yaw = 0, pitch = 0, w = 0
    if (this.look) {
      T.copy(this.look).sub(pt)
      T.y -= 0.6
      T.applyQuaternion(qb.copy(qt).invert())
      yaw = Math.max(-1.1, Math.min(1.1, Math.atan2(T.x, T.z)))
      pitch = Math.max(-0.6, Math.min(0.6, -Math.atan2(T.y, Math.hypot(T.x, T.z))))
      w = 1
    }
    const k = 1 - Math.exp(-dt * 7)
    this.lookYaw += (yaw * w - this.lookYaw) * k
    this.lookPitch += (pitch * w - this.lookPitch) * k
    const keep = 1 - 0.7 * w
    const hx = v[CH.nrx]! * keep + this.lookPitch + push.z * -1.4, hyaw = v[CH.nry]! * keep + this.lookYaw, hz = v[CH.nrz]!
    b.neck!.quaternion.setFromEuler(e.set(hx * 0.35, hyaw * 0.35, hz * 0.4, 'YXZ'))
    b.head!.quaternion.setFromEuler(e.set(hx * 0.65 + breath * 0.008, hyaw * 0.65, hz * 0.6, 'YXZ'))
    // Arms: hands are placed in the chest's space
    for (const s of ['R', 'L'] as const) {
      const o = s === 'R' ? CH.Rx : CH.Lx, sg = s === 'R' ? 1 : -1
      S.copy(r['arm' + s]!)
      const reach = T.set(sg * v[o]!, v[o + 1]!, v[o + 2]!)
      const el = v[o + 6]!
      const pole = new Vector3(sg * (0.55 + el), -0.45 - 0.2 * el, -0.75 + 0.6 * Math.max(0, el)).applyQuaternion(qt)
      S.applyQuaternion(qt).add(pt)
      reach.applyQuaternion(qt).add(pt)
      const fore = this.fore
      limb(S, reach, -r['fore' + s]!.y, -r['hand' + s]!.y, pole, 1, qt, b['arm' + s]!, b['fore' + s]!, fore)
      const hand = b['hand' + s]!
      if (s === 'L') { hand.quaternion.setFromEuler(e.set(v[o + 3]!, sg * v[o + 4]!, sg * v[o + 5]!, 'YXZ')); continue }
      // The R hand holds something: the move says which way it points (in the figure's space)
      Z.set(v[o + 3]!, v[o + 4]!, v[o + 5]!)
      if (Z.lengthSq() < 0.05) { hand.quaternion.identity(); continue }
      Z.normalize()
      // The wrist turns as little as it can
      Y.set(0, 1, 0).applyQuaternion(fore)
      Y.addScaledVector(Z, -Y.dot(Z))
      if (Y.lengthSq() < 0.02) Y.set(0, 1, 0).addScaledVector(Z, -Z.y)
      Y.normalize()
      E.crossVectors(Y, Z)
      hand.quaternion.setFromRotationMatrix(basis.makeBasis(E, Y, Z)).premultiply(fore.invert())
    }
    // Legs: feet are placed on the ground
    for (const s of ['R', 'L'] as const) {
      const o = s === 'R' ? CH.RFx : CH.LFx, sg = s === 'R' ? 1 : -1
      S.copy(r['leg' + s]!).applyQuaternion(qh).add(ph)
      const fyaw = sg * v[o + 3]!
      T.set(sg * v[o]!, 0.055 + v[o + 1]!, v[o + 2]!)
      const pole = new Vector3(Math.sin(fyaw) + sg * 0.12, 0, Math.cos(fyaw))
      const shin = new Quaternion()
      limb(S, T, -r['shin' + s]!.y, -r['foot' + s]!.y, pole, -1, qh, b['leg' + s]!, b['shin' + s]!, shin)
      b['foot' + s]!.quaternion.copy(shin.invert()).multiply(qa.setFromEuler(e.set(v[o + 4]!, fyaw, 0, 'YXZ')))
    }
    // Face
    this.blink = c % 3.7 < 0.13 || c % 9.1 < 0.12 ? 0.12 : 1
    if (b.lids) b.lids.scale.set(1, this.blink < 1 ? 0.92 : 0.17, 0.5)
    if (b.mouth) b.mouth.scale.set(1, 0.32 + v[CH.mouth]! * 0.9, 1)
    for (const s of ['R', 'L'] as const) {
      const bone = b['brow' + s]
      if (!bone) continue
      bone.position.y = r['brow' + s]!.y + v[CH.brow]! * 0.01
      bone.quaternion.setFromEuler(e.set(0, 0, (s === 'R' ? -1 : 1) * v[CH.brow]! * 0.12))
    }
    // What hangs swings after
    const turn = hyaw + v[CH.try]! + v[CH.hry]!, tilt = v[CH.hrx]! + v[CH.trx]! + push.z * 3
    if (dt > 0) {
      const ay = (turn - this.lastYaw) / dt, ax = (tilt - this.lastTilt) / dt
      const drive = this.wind
      this.swingV.x += ((-60 * this.swing.x) - 7 * this.swingV.x - ax * 5 + drive * (2.4 * Math.sin(c * 2.1) + 1.8 * Math.sin(c * 3.7))) * dt
      this.swingV.y += ((-60 * this.swing.y) - 7 * this.swingV.y - ay * 5 + drive * 2.2 * Math.sin(c * 1.6 + 2)) * dt
      this.swing.addScaledVector(this.swingV, dt)
      this.swing.clampScalar(-0.5, 0.5)
    }
    this.lastYaw = turn
    this.lastTilt = tilt
    const sx = this.swing.x, sy = this.swing.y
    // (A cape hangs down whatever the back does.)
    b.cape?.quaternion.setFromEuler(e.set(Math.max(-0.05, 0.1 - tilt * 0.8 + sx * 0.5 + 0.05 * this.wind), sy * 0.2, sy * 0.4))
    b.cape2?.quaternion.setFromEuler(e.set(0.1 + sx * 0.8 + 0.08 * this.wind * (1 + Math.sin(c * 2.6)), 0, sy * 0.4))
    b.hairB?.quaternion.setFromEuler(e.set(sx * 0.7 - hx * 0.5, sy * 0.5, sy * 0.5))
    b.hairF?.quaternion.setFromEuler(e.set(sx * 0.4, 0, sy * 0.35))
  }

  /** The point of a bone in the world. */
  at(bone: string, out: Vector3, off: Vector3 | null = null): Vector3 {
    const o = this.bones[bone]!
    o.updateWorldMatrix(true, false)
    return (off ? out.copy(off) : out.set(0, 0, 0)).applyMatrix4(o.matrixWorld)
  }
}
