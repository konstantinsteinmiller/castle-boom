import {
  BackSide, BoxGeometry, BufferGeometry, Color, ConeGeometry, DynamicDrawUsage, Euler, Group, InstancedMesh, Matrix4, MeshBasicMaterial, Quaternion, SphereGeometry, Vector3
} from 'three'
import { merge, paint, paintBy, stripUv, xform } from '../kit'
import { sceneQuality } from '../../engine/quality'
import { OUTLINE_COLOR, toonVC } from '../toon'

/**
 * The Tidewater Locks' mechanical piranhas (`sim/stages/piranhas.ts`): a
 * steel body with a red belly, an underbite of white teeth, a red fin that
 * cuts the surface and two hot eyes. Under a hundred triangles each; a whole
 * school is one instanced mesh and its ink another, so it costs two draws.
 * Nose along +z, about 0.7 m long, its middle at the origin.
 */

const STEEL = '#62748f'
const BELLY = '#e2402f'
const DARK = '#2a3348'
const FIN = '#ff5a3c'

let geo: BufferGeometry | null = null
let hull: BufferGeometry | null = null

const cone = (r: number, h: number, sides: number): BufferGeometry => stripUv(new ConeGeometry(r, h, sides))
const ball = (r: number, a: number, b: number): BufferGeometry => stripUv(new SphereGeometry(r, a, b))

export const piranhaParts = (): BufferGeometry[] => [
  xform(paintBy(xform(ball(0.2, 7, 5), [0, 0, 0], [0, 0, 0], [0.62, 0.98, 1.45]), (_x, y) => (y < -0.03 ? BELLY : STEEL)), [0, 0, 0]),
  // The underbite, and its teeth
  xform(paint(stripUv(new BoxGeometry(0.17, 0.07, 0.17)), DARK), [0, -0.075, 0.245], [-0.18, 0, 0]),
  ...[-0.055, 0, 0.055].map(x => xform(paint(cone(0.026, 0.085, 3), '#ffffff'), [x, -0.005, 0.312])),
  // Its fin and its tail, flat
  xform(paint(cone(0.13, 0.24, 4), FIN), [0, 0.235, -0.05], [-0.35, 0, 0], [0.22, 1, 1]),
  xform(paint(cone(0.17, 0.25, 4), FIN), [0, 0, -0.36], [Math.PI / 2, 0, 0], [0.2, 1, 1.15]),
  ...[-1, 1].map(s => xform(paint(ball(0.042, 5, 3), '#ffd23a'), [s * 0.1, 0.065, 0.185]))
]

const bodyGeo = (): BufferGeometry => (geo ??= merge(piranhaParts()))

/** The ink: the big shapes only, a finger wider all round. */
const hullGeo = (): BufferGeometry => (hull ??= merge([
  xform(ball(0.2, 7, 5), [0, 0, 0], [0, 0, 0], [0.76, 1.12, 1.56]),
  xform(cone(0.17, 0.32, 4), [0, 0.235, -0.05], [-0.35, 0, 0], [0.36, 1, 1]),
  xform(cone(0.21, 0.32, 4), [0, 0, -0.36], [Math.PI / 2, 0, 0], [0.34, 1, 1.15])
]))

const CALM = new Color(1, 1, 1)
/** About to bite: it glows. */
const HOT = new Color(2.6, 1.15, 0.9)
const _m = new Matrix4()
const _p = new Vector3()
const _q = new Quaternion()
const _e = new Euler(0, 0, 0, 'YXZ')
const _s = new Vector3()
const _c = new Color()

export class PiranhaSchool {
  readonly root = new Group()
  private readonly body: InstancedMesh
  private readonly ink: InstancedMesh | null

  constructor(readonly n: number) {
    this.root.name = 'piranha school'
    this.body = new InstancedMesh(bodyGeo(), toonVC(), n)
    this.body.instanceMatrix.setUsage(DynamicDrawUsage)
    for (let i = 0; i < n; i++) this.body.setColorAt(i, CALM)
    this.body.instanceColor!.setUsage(DynamicDrawUsage)
    this.ink = sceneQuality() === 'low' ? null : new InstancedMesh(hullGeo(), new MeshBasicMaterial({ color: OUTLINE_COLOR, side: BackSide }), n)
    if (this.ink) {
      this.ink.instanceMatrix = this.body.instanceMatrix
      this.ink.renderOrder = -1
    }
    for (const m of [this.body, this.ink]) {
      if (!m) continue
      // (They roam over a whole pool; its room's culling hides them)
      m.frustumCulled = false
      this.root.add(m)
    }
  }

  /** Fish `i`: where, which way (`yaw` as atan2(dx, dz)), nose up by `pitch`,
   *  how `hot` (0..1); `size` 0: gone. */
  set(i: number, x: number, y: number, z: number, yaw: number, pitch: number, hot: number, size = 1): void {
    _e.set(-pitch, yaw, 0)
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e), _s.setScalar(size))
    this.body.setMatrixAt(i, _m)
    this.body.setColorAt(i, _c.copy(CALM).lerp(HOT, hot))
  }

  flush(): void {
    this.body.instanceMatrix.needsUpdate = true
    this.body.instanceColor!.needsUpdate = true
  }
}
