import {
  BufferAttribute, CanvasTexture, CylinderGeometry, DoubleSide, Group, Mesh, MeshLambertMaterial, PlaneGeometry, SphereGeometry, SRGBColorSpace, Vector3
} from 'three'
import { getRenderer } from '../engine/renderer'
import { sfx } from '../audio/sfx'
import { FLAG_AT } from './cheerOn'
import { mix, smooth, type Pose as Shot } from './director'
import { MOVES } from './moves'
import { Rig, type Figure } from './rig'

/**
 * ─── Somebody who cheers (VITE_APP_CHEER) ────────────────────────────────────
 *
 * The castle is down: our own people run in over the rubble, the first one rams
 * our flag into the top of it, and they cheer round it. Made behind the loading
 * screen, drawn only at the end; not on weak devices.
 */

/** How fast they run (m/s). */
const PACE = 7.6
const HIGH = 7.4

/** Who runs where: beside the flag, before it, how much later, how big. The first one carries it. */
const WHO = [
  { x: 0, z: 0, late: 0.1, size: 2.7, tint: null },
  { x: -3.1, z: 1.7, late: 0, size: 2.55, tint: '#b9d2ff' },
  { x: 3.2, z: 1.2, late: 0.22, size: 2.6, tint: '#cfe0ff' },
  { x: -5.1, z: 3.4, late: 0.3, size: 2.45, tint: '#dbe7ff' },
  { x: 5.3, z: 3.7, late: 0.42, size: 2.5, tint: '#b9d2ff' }
] as const

interface Runner { rig: Rig; from: Vector3; to: Vector3; late: number; there: boolean }

/** Ours: a golden cannon on our colour, between two cream bands. */
const cloth = (color: string): CanvasTexture => {
  const cv = document.createElement('canvas')
  cv.width = 384; cv.height = 256
  const c = cv.getContext('2d')!
  c.fillStyle = color; c.fillRect(0, 0, 384, 256)
  c.fillStyle = '#fff2dc'; c.fillRect(0, 18, 384, 20); c.fillRect(0, 218, 384, 20)
  c.lineJoin = c.lineCap = 'round'
  const blob = (fill: string, draw: () => void): void => { c.beginPath(); draw(); c.closePath(); c.lineWidth = 12; c.strokeStyle = '#1c2348'; c.stroke(); c.fillStyle = fill; c.fill() }
  c.save(); c.translate(184, 132); c.rotate(-0.42)
  blob('#ffcf3a', () => { c.moveTo(-76, -30); c.quadraticCurveTo(-98, 0, -76, 30); c.lineTo(78, 21); c.lineTo(78, 29); c.lineTo(98, 29); c.lineTo(98, -29); c.lineTo(78, -29); c.lineTo(78, -21) })
  c.restore()
  blob('#fff2dc', () => { c.arc(164, 168, 34, 0, 7) })
  blob('#ffcf3a', () => { c.arc(164, 168, 10, 0, 7) })
  const map = new CanvasTexture(cv)
  map.colorSpace = SRGBColorSpace
  map.anisotropy = getRenderer().capabilities.getMaxAnisotropy()
  return map
}

export class Cheerers {
  readonly root = new Group()
  private readonly runners: Runner[]
  private readonly pole = new Group()
  private readonly flag: Mesh<PlaneGeometry, MeshLambertMaterial>
  private readonly at = new Vector3()
  private t = -1
  private planted = false
  private readonly hand = new Vector3()

  constructor(figure: Figure, color: string, private readonly ground: (x: number, z: number) => number, private readonly dust: (x: number, y: number, z: number) => void) {
    this.runners = WHO.map((w, n) => {
      const rig = new Rig(figure, MOVES.run, w.size, n * 0.23, w.tint)
      if (!n) rig.bones.weapon?.scale.setScalar(0.001)
      this.root.add(rig.root)
      return { rig, from: new Vector3(), to: new Vector3(), late: w.late, there: false }
    })
    const wood = new MeshLambertMaterial({ color: '#8a5a33' }), gold = new MeshLambertMaterial({ color: '#ffcf3a' })
    const staff = new Mesh(new CylinderGeometry(0.1, 0.13, HIGH, 7), wood), knob = new Mesh(new SphereGeometry(0.26, 8, 6), gold)
    staff.position.y = HIGH / 2
    knob.position.y = HIGH + 0.12
    this.flag = new Mesh(new PlaneGeometry(4.2, 2.8, 12, 3), new MeshLambertMaterial({ map: cloth(color), side: DoubleSide }))
    this.flag.position.set(0.1, HIGH - 1.65, 0)
    this.pole.add(staff, knob, this.flag)
    for (const m of [staff, knob, this.flag]) m.castShadow = true
    this.root.add(this.pole)
    this.root.visible = false
  }

  get runs(): boolean { return this.t >= 0 }
  /** The flag stands, and has been seen. */
  get waves(): boolean { return this.t > FLAG_AT + 0.7 }

  /** On the stones, not among them. */
  private top(x: number, z: number): number { const h = this.ground(x, z); return h * 0.9 + 0.45 * Math.min(1, h) }

  /** Off they go, to the top of what is left at this place. */
  start(x: number, z: number): void {
    this.t = 0
    this.root.visible = true
    this.at.set(x, 0, z)
    this.runners.forEach((r, n) => {
      const w = WHO[n]!
      r.to.set(x + w.x, 0, z + w.z)
      // (All there shortly before the flag goes in, whoever started later.)
      r.from.set(x + w.x * 0.75 + 1.5, 0, z + w.z + PACE * (FLAG_AT - 0.35))
      r.rig.root.position.copy(r.from)
      r.rig.play(MOVES.run, 0, null, n * 0.13)
    })
    this.update(0)
  }

  update(dt: number): void {
    if (this.t < 0) return
    this.t += dt
    for (const r of this.runners) {
      const p = r.rig.root.position, way = Math.hypot(r.to.x - r.from.x, r.to.z - r.from.z)
      const k = Math.min(1, Math.max(0, this.t - r.late) * PACE * (1 + r.late * 0.25) / way)
      p.x = mix(r.from.x, r.to.x, k); p.z = mix(r.from.z, r.to.z, k)
      // Up over the stones, a little smoother than they lie
      const y = this.top(p.x, p.z)
      p.y = this.t === 0 ? y : p.y + (y - p.y) * Math.min(1, dt * 9)
      if (!r.there) {
        r.rig.root.rotation.y = Math.atan2(r.to.x - r.from.x, r.to.z - r.from.z)
        if (k === 1) {
          r.there = true
          if (r !== this.runners[0]) r.rig.play(MOVES.cheer, 0.18)
        }
      } else {
        // Round to us, the short way
        const to = r.to.x < this.at.x ? 2 * Math.PI + 0.3 : 0.1, a = r.rig.root.rotation
        if (a.y < 0) a.y += 2 * Math.PI
        a.y += ((to > Math.PI ? to : 0.25) - a.y) * Math.min(1, dt * 7)
      }
      r.rig.update(dt)
    }
    this.carry()
  }

  private carry(): void {
    const first = this.runners[0]!, feet = first.rig.root.position
    const k = smooth((this.t - FLAG_AT + 0.22) / 0.22)
    first.rig.at('handR', this.hand)
    // In the hand and leaning forward while he runs; upright and in the ground after
    const top = this.at.x - 0.9, rise = 1.3 * smooth((this.t - FLAG_AT + 0.55) / 0.3) * (1 - k)
    this.pole.position.set(mix(this.hand.x, top, k), mix(this.hand.y - 2.1, this.top(top, this.at.z) - 0.6, k) + rise, mix(this.hand.z + 0.5, this.at.z, k))
    this.pole.rotation.set(mix(-0.24, 0, k), 0, mix(0.1, -0.03, k) + (this.planted ? Math.exp(-(this.t - FLAG_AT) * 4) * Math.sin(this.t * 26) * 0.05 : 0))
    if (!this.planted && this.t >= FLAG_AT) {
      this.planted = true
      first.rig.play(MOVES.cheer, 0.15)
      this.dust(top - 0.5, this.pole.position.y + 0.5, this.at.z - 0.6)
      sfx('thud', 0, 0.9)
      sfx('hurray', 0, 1)
    }
    // The cloth: blown to the right, more the further it is from the pole
    const pos = this.flag.geometry.attributes.position as BufferAttribute, wind = this.planted ? 1 : 1.5
    for (let n = 0; n < pos.count; n++) {
      const u = (n % 13) / 12, v = Math.floor(n / 13) / 3
      const a = u * 5.2 - this.t * 7.5 + v * 0.5
      pos.setXYZ(n, 4.2 * u * (0.97 - 0.02 * Math.sin(a)), 1.4 - 2.8 * v - 0.16 * u * u + 0.12 * u * Math.sin(a * 0.9), 0.42 * wind * u * Math.sin(a))
    }
    pos.needsUpdate = true
    this.flag.geometry.computeVertexNormals()
  }

  /** Behind them as they run, then round to the front and up to the flag. */
  shot(t: number, p: Shot): void {
    const e = smooth((t - 0.5) / 2.4), { x, z } = this.at, top = this.top(x, z)
    p.px = x + mix(8.5, 6.2, e) - Math.max(0, t - 2.9) * 0.5; p.py = mix(3.4, top + 3.2, e); p.pz = z + mix(25, 16.5, e)
    p.lx = x + mix(1, 0.6, e); p.ly = mix(2.6, top + 4.4, e); p.lz = z + mix(9, 0, e)
  }

  dispose(): void {
    for (const m of this.runners) m.rig.dispose()
    this.flag.material.map?.dispose()
    this.pole.traverse(o => { if (o instanceof Mesh) { (o.geometry as PlaneGeometry).dispose(); (o.material as MeshLambertMaterial).dispose() } })
  }
}
