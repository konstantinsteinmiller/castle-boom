import { Matrix4, Quaternion, Vector3 } from 'three'
import { MASTER_LEVER, leverTip } from '../world/cameoSpots'
import { BOSSES } from '../data/bosses'
import { pose, type Rig } from './kit'

/**
 * ─── A Core Master at work and caught (#225/#226) ────────────────────────────
 *
 * The poses of the Master cameos, on top of the standing gait. The working hand
 * is the `L` one: the Blaze Master's fist (his other arm is a flamethrower),
 * the Frost Master's claws. It is placed by where it has to BE — round the
 * lever's bar, on the helmet's shell — and the arm's two bones follow
 * (`reachArm`), so it holds what it holds and never goes through the head.
 * All in rig units (a Master is drawn ×1.35).
 */

export type CameoMaster = 'blazeMaster' | 'frostMaster'

/** A working hand, in its forearm's own frame. */
interface Hand {
  /** The middle of its grip. */
  at: Vector3
  /** The way a bar lies in that grip, and the way the palm looks. */
  bar: Vector3
  palm: Vector3
  /** What it scratches with, and where on the shell of its helmet (from the head bone). */
  tip: Vector3
  scratch: Vector3
  /** Where its elbow goes at the lever. */
  elbow: Vector3
}
const HANDS: Record<CameoMaster, Hand> = {
  // A fist of blocks: the fingers fold back on its +x side.
  blazeMaster: { at: new Vector3(0.03, -0.3, 0), bar: new Vector3(0, 0, -1), palm: new Vector3(1, 0, 0), tip: new Vector3(0.09, -0.33, 0), scratch: new Vector3(-0.31, 0.27, -0.1), elbow: new Vector3(-0.55, -1, -0.25) },
  // Three long claws, hooked toward −z.
  frostMaster: { at: new Vector3(0, -0.31, -0.09), bar: new Vector3(-1, 0, 0), palm: new Vector3(0, 0, -1), tip: new Vector3(0, -0.6, -0.16), scratch: new Vector3(-0.28, 0.28, -0.08), elbow: new Vector3(-1, 0.5, -0.2) }
}

const _chest = new Matrix4()
const _inv = new Matrix4()
const _one = new Vector3(1, 1, 1)
const _m = new Matrix4()
const _m2 = new Matrix4()
const _t = new Vector3()
const _w = new Vector3()
const _pole = new Vector3()
const _el = new Vector3()
const _a = new Vector3()
const _b = new Vector3()
const _c = new Vector3()
const _qs = new Quaternion()
const _q = new Quaternion()
const DOWN = new Vector3(0, -1, 0)

/** A bone's place in the rig's own frame (bones only; no world update). */
const frameOf = (rig: Rig, name: string, out: Matrix4): Matrix4 => {
  out.identity()
  for (let b = rig.bones[name] as { position: Vector3; quaternion: Quaternion; parent: unknown } | undefined; b && 'isBone' in b; b = b.parent as typeof b) {
    out.premultiply(_m2.compose(b.position, b.quaternion, _one))
  }
  return out
}

/** The turn that lays `x` along `x2` and `y` as near along `y2` as it goes. */
const align = (x: Vector3, y: Vector3, x2: Vector3, y2: Vector3, out: Quaternion): Quaternion => {
  const basis = (u: Vector3, v: Vector3, m: Matrix4): Matrix4 => {
    _a.copy(u).normalize()
    _c.crossVectors(_a, v).normalize()
    _b.crossVectors(_c, _a)
    return m.makeBasis(_a, _b, _c)
  }
  const from = basis(x, y, _m2).transpose()
  _m.copy(from)
  return out.setFromRotationMatrix(basis(x2, y2, _m2).multiply(_m))
}

/**
 * Put the working hand's `at` (forearm frame) at `to`, its elbow toward `pole`, and turn it so
 * that its own `axis` lies along `along` (all rig frame). Returns how far it
 * misses a place out of its reach.
 */
export const reachArm = (rig: Rig, at: Vector3, to: Vector3, pole: Vector3, axis: Vector3, along: Vector3): number => {
  const sh = rig.bones.shoulderL!
  const el = rig.bones.elbowL!
  _inv.copy(frameOf(rig, 'chest', _chest)).invert()
  _t.copy(to).applyMatrix4(_inv).sub(sh.position)
  const l1 = el.position.length()
  const l2 = at.length()
  const far = _t.length()
  const d = Math.max(Math.abs(l1 - l2) * 1.001, Math.min(far, (l1 + l2) * 0.999))
  _t.multiplyScalar(d / far)
  _w.copy(_t).normalize()
  _pole.copy(pole).transformDirection(_inv)
  _pole.addScaledVector(_w, -_pole.dot(_w)).normalize()
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
  _el.copy(_w).multiplyScalar(a).addScaledVector(_pole, Math.sqrt(Math.max(0, l1 * l1 - a * a)))
  _qs.setFromUnitVectors(DOWN, _a.copy(_el).normalize())
  _w.copy(_t).sub(_el)
  _pole.copy(along).transformDirection(_inv)
  align(at, axis, _w, _pole, _q)
  sh.quaternion.copy(_qs)
  el.quaternion.copy(_qs.invert().multiply(_q))
  return Math.abs(far - d)
}

const _to = new Vector3()
const _p = new Vector3()
const _al = new Vector3()

/**
 * Its hand on the lever, pulled by k (0 away from it … 1 at its side): it
 * reaches out with the whole shoulder, and hauls back with it.
 */
export const poseLever = (rig: Rig, id: CameoMaster, k: number): number => {
  pose(rig, 'spine', 0.16 - 0.24 * k, 0, 0)
  pose(rig, 'chest', 0.08 - 0.06 * k, 0.42 - 0.6 * k, 0)
  pose(rig, 'head', -0.12 + 0.1 * k, -0.3 + 0.55 * k, 0)
  const s = BOSSES[id].scale
  const [y, z] = leverTip(k)
  _to.set(-MASTER_LEVER.side / s, y / s, z / s)
  // The bar runs across the grip, the palm over it.
  return reachArm(rig, HANDS[id].at, _to, HANDS[id].elbow, HANDS[id].bar, _al.set(-1, 0, 0))
}

/** Caught: sheepish, it scratches the side of its helmet, the elbow well out.
 *  `into`: how long it has been at it (s); the hand comes in from the side. */
export const poseMasterScratch = (rig: Rig, id: CameoMaster, t: number, into = 1): void => {
  const s = Math.sin(t * 14)
  pose(rig, 'spine')
  pose(rig, 'chest', 0.02, 0.06, -0.05)
  pose(rig, 'head', 0.12, 0.12, 0.2)
  const h = HANDS[id]
  const head = frameOf(rig, 'head', new Matrix4())
  _to.copy(h.scratch)
  _to.x -= 0.2 * Math.max(0, 1 - into / 0.45)
  _to.y += s * 0.022
  _to.z += Math.cos(t * 14) * 0.022
  _to.applyMatrix4(head)
  _al.set(0, 0.16, 0).applyMatrix4(head).sub(_to)
  reachArm(rig, h.tip, _to, _p.set(-1, 0.1, -0.15), h.palm, _al)
}

/** A panicked wave: the open hand high beside the head, the head shaking. */
export const posePanic = (rig: Rig, id: CameoMaster, t: number): void => {
  const s = Math.sin(t * 20)
  pose(rig, 'spine')
  pose(rig, 'chest', -0.08, Math.sin(t * 13) * 0.08, 0)
  pose(rig, 'head', 0.05, Math.sin(t * 13) * 0.3, 0)
  pose(rig, 'shoulderR', 0.3, 0, 0.5)
  const h = HANDS[id]
  _to.set(-0.56 + s * 0.09, 1.36 - Math.abs(s) * 0.02, 0.1)
  reachArm(rig, h.at, _to, _p.set(-1, -0.5, 0), h.palm, _al.set(0, 0, 1))
}

/** The bones the cameo's own poses turn over the gait. */
const OWN = ['spine', 'chest', 'head', 'shoulderL', 'elbowL', 'shoulderR', 'elbowR'] as const

/** From one pose into the next without a snap: `cut` where a new one starts,
 *  `ease` after posing, every frame. */
export class PoseEase {
  private readonly from = OWN.map(() => new Quaternion())
  private left = 0
  private secs = 1

  cut(rig: Rig, secs: number): void {
    OWN.forEach((n, i) => this.from[i]!.copy(rig.bones[n]!.quaternion))
    this.left = this.secs = secs
  }

  ease(rig: Rig, dt: number): void {
    if (this.left <= 0) return
    this.left = Math.max(0, this.left - dt)
    const u = 1 - this.left / this.secs
    const k = u * u * (3 - 2 * u)
    OWN.forEach((n, i) => {
      const q = rig.bones[n]!.quaternion
      _q.copy(q)
      q.copy(this.from[i]!).slerp(_q, k)
    })
  }
}
