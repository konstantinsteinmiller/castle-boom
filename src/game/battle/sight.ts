import { Frustum, Matrix4, Vector3, type Camera } from 'three'

/**
 * ─── What the camera sees ────────────────────────────────────────────────────
 *
 * The castle, the fort, the rocks and the trees are drawn many to a draw, so the
 * renderer cannot leave one out by itself. Before every picture `PartPool` and `Land`
 * ask here which of theirs are in view, and send the graphics chip no others.
 */

/** `skip: false` draws everything, seen or not: to compare pictures and costs (`?cull=off`). */
export const unseen = { skip: typeof location === 'undefined' || !/[?&]cull=off/.test(location.search) }

/** What the camera sees now: its planes, its place. */
export class Sight {
  readonly planes = new Frustum()
  readonly eye = new Vector3()
  private readonly m = new Matrix4()
  from(camera: Camera): this {
    camera.updateMatrixWorld()
    this.planes.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    this.eye.setFromMatrixPosition(camera.matrixWorld)
    return this
  }

  private other: Sight | null = null
  /** The same view as a thing sees it that stands so far aside and so high (a castle that moves). */
  off(x: number, y: number): Sight {
    if (!x && !y) return this
    const o = this.other ??= new Sight()
    o.eye.set(this.eye.x - x, this.eye.y - y, this.eye.z)
    this.planes.planes.forEach((p, n) => { const q = o.planes.planes[n]!.copy(p); q.constant += p.normal.x * x + p.normal.y * y })
    return o
  }
}

/** A ball that is at least partly in view. */
export const inView = (s: Sight, x: number, y: number, z: number, r: number): boolean => {
  for (const { normal: q, constant } of s.planes.planes) if (q.x * x + q.y * y + q.z * z + constant < -r) return false
  return true
}
