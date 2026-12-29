import { AdditiveBlending, CylinderGeometry, Group, Mesh, MeshBasicMaterial, type BufferGeometry } from 'three'
import { buildVexShip, SHIP_SCALE } from '../tutorialOpening'
import { wake } from '../enemies'
import { bareTier } from '../../engine/bareTier'
import type { Enemy, World } from '../world'
import type { Terrain } from '../../world/levelGen'
import type { ClimbBody, ClimbHost } from '../climb'
import type { StageFeature } from '../stageFeatures'

/**
 * ─── Vex's ship drops a machine (owner, 2026-12-21) ──────────────────────────
 *
 * A post marked \`drop: 'ship'\` (\`FoePost\`) is held offstage from the build
 * (\`awaitDrop\`: its room's way on waits for it too). Once every other machine
 * of its room is down and Flux is in that room, Vex's warship crosses the sky
 * over it; overhead it beams the machine down to its post — a red beam, the
 * machine sinking through it to the floor — and flies on. The Blaze level's
 * Shade comes so after the Yard's Guardroid.
 *
 * Saved as 1 once it has dropped: a resume puts the machine straight on its
 * post (dead or alive, the mission's own save says which).
 */

/** The crossing (s), the share of it where the ship is overhead, and how far
 *  either side of the post it comes from (m). */
export const DROP_CROSS = 5
export const DROP_AT = 0.45
const DROP_SPAN = 46
/** Over the room's walls by this much (m). */
const DROP_OVER = 9
/** The beam: how long the machine takes down it (s), and how long it glows after. */
export const DROP_FALL = 0.8
const BEAM_FADE = 0.5
const BEAM_R = 0.9

type DropHost = Pick<ClimbHost, 'scene' | 'fx' | 'sfx' | 'shake' | 'map' | 'enemies'>

export class VexDrop implements StageFeature {
  private readonly ship = new Group()
  private readonly beam: Mesh
  private readonly beamMat: MeshBasicMaterial
  private readonly junk: BufferGeometry[] = []
  private e: Enemy | null = null
  /** -1 waiting; 0.. the crossing's clock (s). */
  private t = -1
  private dropped = false
  /** The room Flux was last in: a doorway or passage off it still counts. */
  private at = -1
  private beamT = -1
  private landed = false
  /** The post's spot and its floor. */
  private x = 0
  private z = 0
  private y0 = 0
  private top = 0
  private dir: [number, number] = [1, 0]

  constructor(private readonly host: DropHost, private readonly terrain: Terrain) {
    // (On the weakest settings no ship: the beam alone brings it)
    if (!bareTier()) {
      const g = buildVexShip()
      g.traverse(o => { if (o instanceof Mesh) this.junk.push(o.geometry) })
      this.ship.add(g)
    }
    this.ship.scale.setScalar(SHIP_SCALE)
    this.ship.visible = false
    host.scene.add(this.ship)
    // Built with the mission, hidden: the loader's precompile links its program.
    this.beamMat = new MeshBasicMaterial({ color: '#ff3048', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false })
    const geo = new CylinderGeometry(BEAM_R * 0.55, BEAM_R, 1, 20, 1, true)
    geo.translate(0, 0.5, 0)
    this.junk.push(geo)
    this.beam = new Mesh(geo, this.beamMat)
    this.beam.visible = false
    this.beam.frustumCulled = false
    host.scene.add(this.beam)
  }

  /** The held machine (found once the cast is in play). */
  private held(): Enemy | null {
    if (this.e) return this.e
    const e = this.host.enemies?.find(o => o.awaitDrop && o.state !== 'dead') ?? null
    if (!e) return null
    this.e = e
    this.x = e.x
    this.z = e.z
    this.y0 = e.floor ?? 0
    this.top = (this.terrain.wallTop[e.room] ?? this.y0 + 6) + DROP_OVER
    // Across the room the long way round its post, from the side away from the pad.
    const a = (e.id * 2.39996) % (Math.PI * 2)
    this.dir = [Math.cos(a), Math.sin(a)]
    return e
  }

  update(dt: number, _time: number, p: ClimbBody, playing: boolean): void {
    const e = this.held()
    if (!e || this.dropped && this.beamT < 0 && this.t < 0) return
    if (this.t < 0) {
      if (!playing || this.dropped) return
      const map = this.host.map
      const k = Math.floor(p.z / 3) * map.w + Math.floor(p.x / 3)
      // (Standing at its shut way out he is in no room: the ship never came,
      // and the door waited for it for good. 2026-12-28)
      const r = map.room[k] ?? -1
      if (r >= 0) this.at = r
      if (this.at !== e.room) return
      // Everything else of its room is down.
      if (this.host.enemies?.some(o => o !== e && o.room === e.room && o.state !== 'dead' && !o.offstage)) return
      this.t = 0
      this.host.sfx('droneArrive', this.x, this.z)
    }
    this.t += dt
    this.ship.visible = !bareTier()
    const u = this.t / DROP_CROSS
    // Eased in and out: it slows over the room.
    const s = (u - DROP_AT) * DROP_SPAN * (1 + 0.6 * Math.abs(u - DROP_AT))
    const [dx, dz] = this.dir
    this.ship.position.set(this.x + dx * s, this.top + Math.abs(u - DROP_AT) * 6, this.z + dz * s)
    this.ship.rotation.set(0, Math.atan2(-dz, dx), 0)
    if (!this.dropped && u >= DROP_AT) this.beamDown(e)
    if (this.beamT >= 0) this.stepBeam(e, dt)
    if (u >= 1) {
      this.ship.visible = false
      this.t = -1
    }
  }

  /** Overhead: the beam, and the machine starts down it. */
  private beamDown(e: Enemy): void {
    this.dropped = true
    this.beamT = 0
    e.offstage = false
    e.awaitDrop = false
    e.x = e.px = this.x
    e.z = e.pz = this.z
    e.y = e.py = this.top - this.y0 - 2
    this.beam.position.set(this.x, this.y0, this.z)
    this.beam.scale.set(1, this.top - this.y0 - 1.5, 1)
    this.beam.visible = true
    this.host.sfx('beamIn', this.x, this.z)
  }

  private stepBeam(e: Enemy, dt: number): void {
    this.beamT += dt
    const k = Math.min(1, this.beamT / DROP_FALL)
    // Down the beam, slowing to a stand.
    if (e.state !== 'dead') e.y = (1 - k) * (1 - k) * (this.top - this.y0 - 2)
    this.beamMat.opacity = 0.55 * Math.min(1, this.beamT / 0.12) * (this.beamT < DROP_FALL ? 1 : Math.max(0, 1 - (this.beamT - DROP_FALL) / BEAM_FADE))
    if (k >= 1 && !this.landed) {
      this.landed = true
      e.y = 0
      this.host.fx.riseRing(this.x, this.y0 + 0.1, this.z, '#ff3048', 0.9, 18)
      this.host.fx.sparks(this.x, this.y0 + 0.4, this.z, '#ff8a90', 12, 5, 0.2)
      this.host.shake(0.2)
      this.host.sfx('deckLand', this.x, this.z)
      e.hold = false
      wake(this.host as unknown as World, e, false)
    }
    if (this.beamT >= DROP_FALL + BEAM_FADE) {
      this.beam.visible = false
      this.beamT = -1
    }
  }

  save(): unknown {
    return this.dropped ? 1 : 0
  }

  restore(s: unknown): void {
    if (s !== 1) return
    const e = this.held()
    this.dropped = true
    this.landed = true
    if (!e) return
    e.offstage = false
    e.awaitDrop = false
    e.hold = false
    e.y = 0
  }

  dispose(): void {
    this.ship.removeFromParent()
    this.beam.removeFromParent()
    for (const g of this.junk) g.dispose()
    this.beamMat.dispose()
  }
}
