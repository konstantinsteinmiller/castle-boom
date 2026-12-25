import { CircleGeometry, Color, Group, Mesh, MeshBasicMaterial, NormalBlending } from 'three'
import { glowTexture } from '../world/textures'
import { FloorRing, FloorTell, type TellKind } from './floorTell'
import { TELE_ORANGE, TELE_RED } from './teleRing'

/**
 * Telegraph rings (over an attacking enemy: `teleRing.ts`), floor markers (where
 * a leap / shell will land), shock rings (a landing's shockwave) and the
 * enemies' blob shadows. All pooled.
 */

export { TELE_ORANGE, TELE_RED, TELE_WHITE, makeTeleRing, setTeleRing } from './teleRing'

/** A cancelled marker's fade-out (s): gone promptly, but not in a snap. */
export const MARKER_FADE = 0.18

interface Mark {
  tell: FloorTell
  t: number
  dur: number
  hold: number
  active: boolean
  owner: object | null
  fade: number
  /** The floor under it (m). */
  floor: number
}
/** `kind`: what the mark says (orange: `block`, else `danger`). `hold`: the
 *  strike lasts this long (s) at the end of `dur`: the mark is full by then.
 *  `blast`: a disc with arrows out of its middle. */
export interface MarkOpts { kind?: TellKind; hold?: number; blast?: boolean }

/** A mark's place in the drawing order while it lies on water. */
const AFLOAT = 6

/** The marks where something will strike (`floorTell.ts`): discs and lanes. */
export class FloorMarkers {
  readonly root = new Group()
  /** `owner`: the machine whose wind-up it marks, while the strike is still
   *  its to cancel (null once launched, or for a hazard nobody owns).
   *  `fade` > 0: cancelled, fading out over that many seconds. */
  private pool: Mark[] = []
  /** The climb: the floor height under a marker (a ledge, a walkway). Null
   *  on a flat map, where every marker lies at y = 0. */
  floorY: ((x: number, z: number) => number) | null = null

  /** How deep water stands on the floor (height `y`) at (x, z) (m; 0: dry): a mark lies on it. */
  water: ((x: number, y: number, z: number) => number) | null = null

  constructor() {
    // One from the start: its shader is built behind the loading screen.
    this.grow()
  }

  private grow(): Mark {
    const m: Mark = { tell: new FloorTell(), t: 0, dur: 1, hold: 0, active: false, owner: null, fade: 0, floor: 0 }
    this.root.add(m.tell.mesh)
    this.pool.push(m)
    return m
  }

  private start(x: number, z: number, yaw: number, dur: number, owner: object | null, color: Color, o?: MarkOpts): FloorTell {
    const m = this.pool.find(p => !p.active) ?? this.grow()
    m.active = true
    m.owner = owner
    m.fade = 0
    m.t = 0
    m.dur = dur
    m.hold = o?.hold ?? 0
    // A Master's charged blast (#188) wears its element; every other, red.
    m.tell.look(o?.kind ?? (color === TELE_ORANGE ? 'block' : 'danger'), color)
    m.floor = this.floorY ? Math.max(-60, this.floorY(x, z)) : 0
    m.tell.mesh.position.set(x, m.floor + 0.03, z)
    this.lift(m)
    m.tell.mesh.rotation.y = yaw
    m.tell.set(0, 0)
    return m.tell
  }

  /** `owner`: the machine winding up the strike it marks. If it dies or is
   *  stunned before the strike leaves (`cancelIf`), the marker fades out;
   *  `release` hands it over to the shell in flight, which still lands. */
  spawn(x: number, z: number, r: number, dur: number, owner: object | null = null, color: Color = TELE_RED, o?: MarkOpts): void {
    this.start(x, z, 0, dur, owner, color, o).disc(r, o?.blast)
  }

  /** A lane from (x0, z0) to (x1, z1), `half` m to each side (`halfEnd` at its end). */
  lane(x0: number, z0: number, x1: number, z1: number, half: number, dur: number, owner: object | null = null, color: Color = TELE_RED, o?: MarkOpts & { halfEnd?: number }): void {
    const mark = this.start((x0 + x1) / 2, (z0 + z1) / 2, Math.atan2(x1 - x0, z1 - z0), dur, owner, color, o).lane(Math.max(0.3, Math.hypot(x1 - x0, z1 - z0)), half, o?.halfEnd)
    // (It lies as high as the floor half way down it)
    mark.mesh.position.x = x0
    mark.mesh.position.z = z0
  }

  /** The strike at (x, z) has left its owner (a shell launched): its marker
   *  is no longer the owner's to cancel. The owned marker nearest the spot. */
  release(owner: object, x: number, z: number): void {
    let best: Mark | null = null
    let bd = 1
    for (const m of this.pool) {
      if (!m.active || m.owner !== owner) continue
      const p = m.tell.mesh.position
      const d = Math.hypot(p.x - x, p.z - z)
      if (d < bd) { bd = d; best = m }
    }
    if (best) best.owner = null
  }

  /** Cancel the owned markers whose owner `gone` says will never strike
   *  (dead, stunned, removed): each fades out over MARKER_FADE. */
  cancelIf(gone: (owner: object) => boolean): void {
    for (const m of this.pool) {
      if (!m.active || !m.owner || m.fade > 0 || !gone(m.owner)) continue
      m.owner = null
      m.fade = MARKER_FADE
    }
  }

  /** Markers still showing (fading ones included): for tests. */
  get live(): number {
    return this.pool.filter(m => m.active).length
  }

  /** On the water, over the water (which hides nothing by depth). */
  private lift(m: Mark): void {
    if (!this.water) return
    const p = m.tell.mesh.position
    const deep = this.water(p.x, m.floor, p.z)
    p.y = m.floor + (deep > 0.01 ? deep + 0.06 : 0.03)
    m.tell.mesh.renderOrder = deep > 0.01 ? AFLOAT : 1
  }

  update(dt: number, time: number): void {
    for (const m of this.pool) {
      if (!m.active) continue
      this.lift(m)
      if (m.fade > 0) m.fade -= dt
      else m.t += dt
      const faded = m.owner === null && m.fade < 0
      if (faded || m.t >= m.dur) {
        this.end(m)
        continue
      }
      // It opens in a blink, not in a snap
      const show = m.fade > 0 ? m.fade / MARKER_FADE : Math.min(1, 0.35 + m.t * 8)
      m.tell.set(m.t / Math.max(0.05, m.dur - m.hold), time, show)
    }
  }

  private end(m: Mark): void {
    m.active = false
    m.owner = null
    m.fade = 0
    m.tell.hide()
  }

  clear(): void {
    for (const m of this.pool) this.end(m)
  }
}

export class ShockRings {
  readonly root = new Group()
  private pool: Array<{ ring: FloorRing; t: number; dur: number; r: number; active: boolean; linear: boolean }> = []

  constructor() {
    // One from the start: its shader is built behind the loading screen, not
    // by the first ring of a fight.
    this.grow()
  }

  private grow(): (typeof this.pool)[number] {
    const m = { ring: new FloorRing(), t: 0, dur: 0, r: 0, active: false, linear: false }
    this.root.add(m.ring.mesh)
    this.pool.push(m)
    return m
  }

  spawn(x: number, y: number, z: number, r: number, color: string, dur = 0.45, linear = false): void {
    const m = this.pool.find(p => !p.active) ?? this.grow()
    m.ring.look(color, linear)
    m.active = true
    m.linear = linear
    m.t = 0
    m.dur = dur
    m.r = r
    m.ring.mesh.position.set(x, y, z)
    m.ring.set(0.2, 0)
    m.ring.mesh.visible = true
  }

  /** A ring that expands at a CONSTANT speed — drawn exactly where the boss
   *  hazard it represents is, so dodging reads truthfully. */
  spawnLinear(x: number, z: number, speed: number, maxR: number, color: string): void {
    this.spawn(x, 0.06, z, maxR, color, maxR / speed, true)
  }

  update(dt: number): void {
    for (const m of this.pool) {
      if (!m.active) continue
      m.t += dt
      const k = m.t / m.dur
      if (k >= 1) {
        m.active = false
        m.ring.mesh.visible = false
        continue
      }
      m.ring.set(m.r * (m.linear ? k : 1 - Math.pow(1 - k, 2)) + (m.linear ? 0 : 0.2), k)
    }
  }
}

let shadowMat: MeshBasicMaterial | null = null
let shadowGeo: CircleGeometry | null = null
/** Soft blob shadow under a character (no shadow maps anywhere). */
export const makeBlobShadow = (r: number): Mesh => {
  if (!shadowMat) {
    shadowMat = new MeshBasicMaterial({
      map: glowTexture(), color: new Color('#000000'), transparent: true, opacity: 0.32,
      depthWrite: false, blending: NormalBlending, toneMapped: false
    })
    shadowGeo = new CircleGeometry(1, 20)
  }
  const m = new Mesh(shadowGeo!, shadowMat)
  m.rotation.x = -Math.PI / 2
  m.position.y = 0.02
  m.scale.setScalar(r)
  m.renderOrder = 1
  return m
}
