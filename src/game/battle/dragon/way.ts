import { Vector3 } from 'three'

/** A smooth way through a few places, measured in metres: what he flies along. */
const FINE = 14

export class Way {
  private readonly pts: Vector3[] = []
  private readonly run: number[] = []
  /** How far along it each of the places is. */
  readonly marks: number[] = []
  readonly length: number

  constructor(through: readonly Vector3[]) {
    const p = (k: number): Vector3 => through[Math.min(through.length - 1, Math.max(0, k))]!
    let sum = 0
    const put = (v: Vector3): void => {
      const last = this.pts[this.pts.length - 1]
      if (last) sum += last.distanceTo(v)
      this.pts.push(v); this.run.push(sum)
    }
    put(through[0]!.clone())
    this.marks.push(0)
    for (let k = 0; k < through.length - 1; k++) {
      // Centripetal: places near each other and far apart in one way make no loops
      const p0 = p(k - 1), p1 = p(k), p2 = p(k + 1), p3 = p(k + 2)
      const d1 = Math.sqrt(p1.distanceTo(p2)) || 1, d0 = Math.sqrt(p0.distanceTo(p1)) || d1, d2 = Math.sqrt(p2.distanceTo(p3)) || d1
      const m1 = p1.clone().sub(p0).divideScalar(d0).sub(p2.clone().sub(p0).divideScalar(d0 + d1)).add(p2.clone().sub(p1).divideScalar(d1)).multiplyScalar(d1)
      const m2 = p2.clone().sub(p1).divideScalar(d1).sub(p3.clone().sub(p1).divideScalar(d1 + d2)).add(p3.clone().sub(p2).divideScalar(d2)).multiplyScalar(d1)
      for (let n = 1; n <= FINE; n++) {
        const t = n / FINE, t2 = t * t, t3 = t2 * t
        put(new Vector3().addScaledVector(p1, 2 * t3 - 3 * t2 + 1).addScaledVector(m1, t3 - 2 * t2 + t).addScaledVector(p2, -2 * t3 + 3 * t2).addScaledVector(m2, t3 - t2))
      }
      this.marks.push(sum)
    }
    this.length = sum
  }

  at(s: number, out: Vector3): Vector3 {
    const { run, pts } = this
    let a = 0, b = run.length - 1
    while (b - a > 1) { const m = (a + b) >> 1; if (run[m]! <= s) a = m; else b = m }
    const l = run[b]! - run[a]!
    return out.copy(pts[a]!).lerp(pts[b]!, l ? Math.min(1, Math.max(0, (s - run[a]!) / l)) : 0)
  }

  /** Which way it goes there (looked at over a little of it, so that it never jerks). */
  way(s: number, over: number, out: Vector3): Vector3 {
    this.at(Math.min(this.length, s + over), out).sub(this.at(Math.max(0, s - over), tmp))
    return out.lengthSq() > 1e-8 ? out.normalize() : out.set(0, 0, -1)
  }
}
const tmp = new Vector3()
