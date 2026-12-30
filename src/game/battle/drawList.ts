import { Frustum, Matrix4, Vector3, type Camera, type InstancedMesh, type Mesh, type Object3D, type WebGLRenderer } from 'three'
import { FORT_Z } from './land'

/**
 * ─── What a frame is made of ─────────────────────────────────────────────────
 *
 * The list behind the localhost readout (`RenderStats.vue`): which kind of thing
 * sends how many triangles to the graphics chip. Every number is what the renderer
 * itself counted for a draw, in the picture and in the shadows' own pass; nothing is
 * estimated but how a pool of parts divides between castle and fort (by its parts).
 */

export const KINDS = [
  'Castle walls', 'Castle battlements, trim', 'Castle roofs', 'Fort (yours)', 'Rooms, furniture', 'Bricks, rubble',
  'Characters', 'Cannons', 'Trees', 'Rocks', 'Mountains', 'Ground, river', 'Sky, clouds', 'Effects, balls'
] as const
export type Kind = typeof KINDS[number]

export interface Row {
  kind: Kind
  /** Things on show: parts, trees, figures. */
  things: number
  /** Triangles in the picture, and once more for the shadows. */
  picture: number
  shadow: number
  /** Of those in the picture: outside the view, a wall that looks the other way, or a place whose part was shot away. */
  unseen: number
  calls: number
}

const ROOFS = /^(roof|cone|dome|gable)$/
const WALLS = /^(face|window|slit|plaster|rock|iron|blind|gate|stone|port)(Side)?$/
/** Parts with a front: seen from behind, they are not seen. */
const FRONTED = /^(face|window|slit|plaster|rock|iron|blind|gate|stone|port|top|swallow|hoard)(Side)?$|^(pennant|banner|buttress)$/
const BY_NAME: Record<string, Kind> = {
  stones: 'Rocks', mountains: 'Mountains', ground: 'Ground, river', river: 'Ground, river', sky: 'Sky, clouds', debris: 'Bricks, rubble', brick: 'Bricks, rubble'
}

const at = new Matrix4()
const spot = new Vector3()
const front = new Vector3()
const eye = new Vector3()
const view = new Frustum()

/** What a part of the building kit counts as. */
export const kindOfPart = (id: string, z: number): Kind =>
  id.startsWith('room') ? 'Rooms, furniture' : id === 'brick' ? 'Bricks, rubble' : z > FORT_Z / 2 ? 'Fort (yours)'
    : ROOFS.test(id) ? 'Castle roofs' : WALLS.test(id) ? 'Castle walls' : 'Castle battlements, trim'

const hidden = (o: Object3D, m: Matrix4, id: string): boolean => {
  spot.setFromMatrixPosition(m)
  if (id && FRONTED.test(id)) {
    front.setFromMatrixColumn(m, 2)
    if (front.dot(eye.clone().sub(spot)) < 0) return true
  }
  // (A part or a figure is at most about this far from its middle.)
  spot.y += 2
  return !o.frustumCulled && view.planes.some(p => p.distanceToPoint(spot) < -4)
}

const corners = [new Vector3(), new Vector3(), new Vector3()] as const
/** Triangles `from`..`to` of a piece of land that lie wholly outside the view. */
const outside = (o: Mesh, from: number, to: number): number => {
  const p = o.geometry.getAttribute('position'), index = o.geometry.getIndex()
  let out = 0
  for (let t = from; t < to; t++) {
    corners.forEach((v, k) => { const n = t * 3 + k; v.fromBufferAttribute(p, index ? index.getX(n) : n).applyMatrix4(o.matrixWorld) })
    if (view.planes.some(q => corners.every(v => q.distanceToPoint(v) < 0))) out++
  }
  return out
}

const ofCannon = (o: Object3D): boolean => {
  for (let p: Object3D | null = o; p; p = p.parent) if (p.userData.cannon) return true
  return false
}

/** The frame being counted. */
export class DrawList {
  private readonly rows = new Map<Kind, Row>()

  private row(kind: Kind): Row {
    let r = this.rows.get(kind)
    if (!r) this.rows.set(kind, r = { kind, things: 0, picture: 0, shadow: 0, unseen: 0, calls: 0 })
    return r
  }

  /** One draw: `triangles` as the renderer counted them. */
  add(o: Object3D, triangles: number, shadow: boolean, camera: Camera): void {
    if (!triangles) return
    const put = (kind: Kind, things: number, n: number, unseen: number, calls: number): void => {
      const r = this.row(kind)
      r.calls += calls
      if (shadow) { r.shadow += n; return }
      r.things += things; r.picture += n; r.unseen += unseen
    }
    if (!shadow) {
      view.setFromProjectionMatrix(at.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
      eye.setFromMatrixPosition(camera.matrixWorld)
    }
    const pool = o as InstancedMesh, part = o.userData.part as string | undefined
    if (pool.isInstancedMesh && part) {
      const each = triangles / pool.count
      const by = new Map<Kind, [number, number]>()
      for (let n = 0; n < pool.count; n++) {
        pool.getMatrixAt(n, at)
        // (A part that was shot away leaves its place empty. It still goes to the chip.)
        const gone = at.elements[0] === 0 && at.elements[5] === 0
        const kind = gone ? kindOfPart(part, 0) : kindOfPart(part, at.elements[14]!)
        const e = by.get(kind) ?? by.set(kind, [0, 0]).get(kind)!
        e[0]++
        if (!shadow && (gone || hidden(o, at, part))) e[1]++
      }
      let first = 1
      for (const [kind, [n, un]] of by) { put(kind, n, n * each, un * each, first); first = 0 }
      return
    }
    const split = (o as Mesh).geometry?.userData[shadow ? 'shadows' : 'split'] as readonly (readonly [Kind, number, number])[] | undefined
    if (split) {
      let from = 0
      split.forEach(([kind, n, things], k) => {
        put(kind, things, n, shadow ? 0 : outside(o as Mesh, from, from + n), k ? 0 : 1)
        from += n
      })
      return
    }
    const named = BY_NAME[o.name]
    const skinned = (o as { isSkinnedMesh?: boolean }).isSkinnedMesh
    const kind: Kind = named ?? (skinned ? 'Characters' : ofCannon(o) ? 'Cannons' : 'Effects, balls')
    const un = shadow ? 0 : skinned ? (hidden(o, o.parent!.matrixWorld, '') ? triangles : 0)
      : named && !pool.isInstancedMesh ? outside(o as Mesh, 0, triangles) : 0
    put(kind, pool.isInstancedMesh ? pool.count : 1, triangles, un, 1)
  }

  /** Every kind there is, the heaviest first. */
  list(): Row[] {
    return KINDS.map(k => this.row(k)).map(r => ({ ...r, picture: Math.round(r.picture), shadow: Math.round(r.shadow), unseen: Math.round(r.unseen) }))
      .sort((a, b) => b.picture + b.shadow - a.picture - a.shadow)
  }
}

/** Counts every draw until the function it gives back is called. */
export const countDraws = (r: WebGLRenderer): (() => Row[]) => {
  const list = new DrawList()
  const own = r.renderBufferDirect
  r.renderBufferDirect = function(this: WebGLRenderer, ...a: Parameters<typeof own>): void {
    const before = r.info.render.triangles
    own.apply(r, a)
    // (The shadows' pass has no scene.)
    list.add(a[4], r.info.render.triangles - before, !a[1], a[0])
  }
  return () => { r.renderBufferDirect = own; return list.list() }
}
