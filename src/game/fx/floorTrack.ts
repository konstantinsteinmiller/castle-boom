import { Mesh, Vector3, type IUniform, type ShaderMaterial } from 'three'
import { lightMaterial, sheet, ticking } from './neonWave'

/**
 * What runs over the floor and leaves a line on it: the Glitch Stalker's wheel
 * (light), the Saw Gyro's point (a hot cut). A ribbon through the last `points`
 * places it has been, each going out by itself; one draw, and only a uniform
 * changes. `frag` paints it: `vAt` is across (−1..1), how brightly it still
 * glows (0..1), how far back along it (0..1).
 */
const vert = (n: number, half: number): string => /* glsl */`
uniform vec3 uAt[${n}]; // x, z, how brightly it glows
attribute vec4 aCut;
varying vec3 vAt;
void main() {
  int i = int(aCut.x * ${(n - 1).toFixed(1)} + 0.5);
  int a = max(0, i - 1);
  int b = min(${n - 1}, i + 1);
  vec3 p = uAt[i];
  vec2 d = uAt[a].xy - uAt[b].xy;
  d = d / max(length(d), 0.001);
  float s = aCut.y * 2.0 - 1.0;
  vec2 at = p.xy + vec2(-d.y, d.x) * s * ${half.toFixed(3)};
  vAt = vec3(s, p.z, aCut.x);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(at.x, 0.035, at.y, 1.0);
}
`

export class FloorTrack {
  readonly mesh: Mesh
  readonly mat: ShaderMaterial
  private readonly points: Vector3[]

  /** `gap`: how far apart its points lie (m), `life`: how long one glows (s). */
  constructor(o: { points: number; gap: number; life: number; half: number }, frag: string, own: Record<string, IUniform> = {}) {
    this.gap = o.gap
    this.life = o.life
    this.points = Array.from({ length: o.points }, () => new Vector3())
    this.mat = lightMaterial(vert(o.points, o.half), `varying vec3 vAt;\n${frag}`, { uAt: { value: this.points }, ...own })
    this.mesh = ticking(new Mesh(sheet([{ u: o.points - 1, v: 1 }]), this.mat), this.mat, 3)
    this.mesh.visible = false
  }

  private readonly gap: number
  private readonly life: number

  /** It stands at (x, z), running this hard (0..1): said every tick. */
  say(x: number, z: number, hard: number): void {
    const p = this.points
    const gone = Math.hypot(x - p[1]!.x, z - p[1]!.y)
    // (Somewhere else at once, it starts a new one)
    if (gone > 1.5) for (const q of p) q.set(x, z, 0)
    else if (gone > this.gap) {
      const last = p.pop()!
      p.splice(1, 0, last.copy(p[0]!))
    }
    p[0]!.set(x, z, Math.max(hard, p[0]!.z))
    if (hard > 0.05) this.mesh.visible = true
  }

  /** How much of it glows (0..1, its brightest). */
  get lit(): number {
    return this.mesh.visible ? Math.max(...this.points.map(q => q.z)) : 0
  }

  update(dt: number): void {
    if (!this.mesh.visible) return
    let left = 0
    for (const q of this.points) left = Math.max(left, q.z = Math.max(0, q.z - dt / this.life))
    this.mesh.visible = left > 0
  }
}
