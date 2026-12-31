import { Color, Group, Quaternion, Vector3, type Camera, type Object3D } from 'three'
import { FloorTell } from './floorTell'
import { MOST_SHOOTERS, type ShooterKind } from '../data/castles'
import { makeTeleRing, setTeleRing, TELE_GOLD, TELE_RED } from './teleRing'

/**
 * ─── The battle's marks ──────────────────────────────────────────────────────
 * One language (GDD, "What the marks say"): teeth pointing in = this will hit;
 * thin turning arcs = tap here; three guards closing, then gold = strike it back.
 * All made once, before the first shot.
 */
const COUNT = MOST_SHOOTERS
/** The marks' pen is in metres; a man here is about twice that. */
const PEN = 1.9
const FIRE = new Color('#ff5a1f')
const ICE = new Color('#1f7fff')
const TAP = new Color('#35e0ff')
const flat = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2)

/** The reach of an enemy shot on the fort (units): its mark, and its blast. */
export const BITE_R = 2.3

export class Marks {
  readonly root = new Group()
  readonly rings: Object3D[] = []
  readonly lands: FloorTell[] = []
  readonly taps: FloorTell[] = []
  /** Round the shot that can be struck back. */
  readonly back = makeTeleRing()
  /** A second ring round what takes two hits. */
  readonly twice: FloorTell[] = []
  /** Round the tower the harpoon is for. */
  readonly hook = new FloorTell()

  constructor() {
    this.root.add(this.back, this.hook.mesh)
    this.hook.mesh.material.depthTest = false
    this.hook.mesh.renderOrder = 18
    for (let k = 0; k < COUNT; k++) {
      const r = makeTeleRing()
      this.rings.push(r)
      this.root.add(r)
      for (const list of [this.lands, this.taps, this.twice]) {
        const t = new FloorTell()
        t.mesh.scale.setScalar(PEN)
        // Drawn over the battlements, or they would hide what matters most
        t.mesh.material.depthTest = false
        t.mesh.renderOrder = 18
        list.push(t)
        this.root.add(t.mesh)
      }
    }
  }

  /** Over a shooter: `k` 0..1 to the shot. */
  ring(n: number, at: Vector3, k: number): void {
    const r = this.rings[n]
    if (!r) return
    r.position.copy(at)
    setTeleRing(r, k, true, 0, 5.2)
  }

  /** Round the shot that comes at the gunner: `k` 0..1 to the blow, gold in the last `now` of it. A tap too soon makes it shiver. */
  strike(at: Vector3, k: number, now: number, size: number, shiver: number): void {
    this.back.position.copy(at)
    this.back.position.x += Math.sin(shiver * 40) * shiver * 1.6
    setTeleRing(this.back, k, false, now, size, TELE_GOLD)
  }

  /** On the fort: where it comes down, `k` 0..1 to the blow. */
  land(n: number, x: number, y: number, z: number, k: number, time: number, kind: ShooterKind, show = 1): void {
    const t = this.lands[n]
    if (!t) return
    t.mesh.position.set(x, y, z)
    t.disc(BITE_R / PEN).look('danger', kind === 'fire' ? FIRE : kind === 'ice' ? ICE : TELE_RED).set(k, time, show)
  }

  /** Round a shot in the air that can be shot down: a ring for each hit it still takes. */
  tap(n: number, at: Vector3, time: number, cam: Camera, hits = 1): void {
    this.round(this.taps[n], 1, at, time, cam)
    if (hits > 1) this.round(this.twice[n], 1.42, at, -time, cam); else this.twice[n]?.hide()
  }

  /** Round the storey the harpoon has to hit. */
  weak(at: Vector3, time: number, cam: Camera): void { this.round(this.hook, 1.25, at, time, cam) }

  private round(t: FloorTell | undefined, r: number, at: Vector3, time: number, cam: Camera): void {
    if (!t) return
    t.mesh.position.copy(at)
    t.mesh.quaternion.copy(cam.quaternion).multiply(flat)
    const d = at.distanceTo(cam.position)
    t.mesh.scale.setScalar(Math.max(PEN, d * 0.055))
    t.disc(r * (1 + 0.08 * Math.sin(Math.abs(time) * 7))).look('safe', TAP).set(0, time, 1, true)
  }

  hide(n: number, what: 'ring' | 'land' | 'tap'): void {
    if (what === 'ring') { if (this.rings[n]) this.rings[n]!.visible = false } else {
      (what === 'land' ? this.lands : this.taps)[n]?.hide()
      if (what === 'tap') this.twice[n]?.hide()
    }
  }

  clear(): void { this.back.visible = false; this.hook.hide(); for (let k = 0; k < COUNT; k++) { this.hide(k, 'ring'); this.hide(k, 'land'); this.hide(k, 'tap') } }
}
