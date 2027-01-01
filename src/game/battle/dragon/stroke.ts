import {
  BufferAttribute, BufferGeometry, Color, CustomBlending, DoubleSide, DynamicDrawUsage, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, Vector3
} from 'three'
import { TELL_GLSL } from '../floorTell'

/**
 * ─── The line he will burn ───────────────────────────────────────────────────
 * Drawn over the castle with a finger, in the marks' own pen (`floorTell.ts`): a
 * lane exactly as wide as his fire, arrows running the way he flies, and as he
 * does the front that fills it is where the fire is. One draw.
 */
const MOST = 96
/** So far apart are its points (m). */
const STEP = 0.6
/** Room for the ink. */
const PAD = 0.09
export const FLAME = new Color('#ff5a1f'), CHILL = new Color('#1f8fff')

export class Stroke {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>
  /** As drawn, and with the hand's shake taken out of it. */
  private readonly raw: Vector3[] = []
  readonly line: Vector3[] = []
  length = 0
  private readonly pos = new BufferAttribute(new Float32Array(MOST * 6), 3)
  private readonly q = new BufferAttribute(new Float32Array(MOST * 4), 2)

  constructor(readonly wide: number, readonly most: number, cold: boolean) {
    const geo = new BufferGeometry(), index: number[] = []
    for (let k = 0; k < MOST - 1; k++) index.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2)
    geo.setIndex(index)
    this.pos.setUsage(DynamicDrawUsage); this.q.setUsage(DynamicDrawUsage)
    geo.setAttribute('position', this.pos); geo.setAttribute('aQ', this.q)
    this.mesh = new Mesh(geo, new ShaderMaterial({
      uniforms: { uColor: { value: cold ? CHILL : FLAME }, uWide: { value: wide }, uLong: { value: 1 }, uK: { value: 0 }, uHot: { value: 0 }, uTime: { value: 0 }, uShow: { value: 1 } },
      vertexShader: 'attribute vec2 aQ; varying vec2 vQ; void main() { vQ = aQ; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 uColor; uniform float uWide, uLong, uK, uHot, uTime, uShow; varying vec2 vQ;
${TELL_GLSL}
void main() { vec4 c = tellLane(uColor, vQ, uWide, uLong, uK, uHot, uTime, 0.0); c.a *= uShow; tellOut(c); }`,
      transparent: true, depthTest: false, depthWrite: false, toneMapped: false, side: DoubleSide, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor
    }))
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 6
    this.mesh.name = 'stroke'
    this.clear()
  }

  clear(): void {
    this.raw.length = this.line.length = 0
    this.length = 0
    this.mesh.visible = false
    this.mesh.geometry.setDrawRange(0, 0)
  }

  /** On to there; false once his breath reaches no further. */
  add(x: number, y: number, z: number): boolean {
    const { raw } = this
    if (!raw.length) { raw.push(new Vector3(x, y, z)); return true }
    for (let k = 0; k < MOST; k++) {
      const last = raw[raw.length - 1]!, d = Math.hypot(x - last.x, y - last.y)
      if (d < STEP) break
      if (this.length + STEP > this.most || raw.length >= MOST) { this.lay(); return false }
      const e = STEP / d
      raw.push(new Vector3(last.x + (x - last.x) * e, last.y + (y - last.y) * e, last.z + (z - last.z) * Math.min(1, e * 2)))
      this.length += STEP
    }
    this.lay()
    return true
  }

  private lay(): void {
    const { raw, line } = this
    for (let k = line.length; k < raw.length; k++) line.push(new Vector3())
    line.forEach((p, k) => p.copy(raw[k]!))
    for (let round = 0; round < 5; round++) {
      for (let k = 1; k < line.length - 1; k++) line[k]!.multiplyScalar(2).add(line[k - 1]!).add(line[k + 1]!).multiplyScalar(0.25)
    }
    let long = 0
    for (let k = 1; k < line.length; k++) long += Math.hypot(line[k]!.x - line[k - 1]!.x, line[k]!.y - line[k - 1]!.y)
    if (line.length < 2) return
    const w = this.wide + PAD
    let run = 0
    line.forEach((p, k) => {
      const a = line[Math.max(0, k - 1)]!, b = line[Math.min(line.length - 1, k + 1)]!, l = Math.hypot(b.x - a.x, b.y - a.y) || 1
      const dx = (b.x - a.x) / l, dy = (b.y - a.y) / l
      if (k) run += Math.hypot(p.x - line[k - 1]!.x, p.y - line[k - 1]!.y)
      // (The ends reach a little further, for their own rim.)
      const more = k === 0 ? -PAD : k === line.length - 1 ? PAD : 0, x = p.x + dx * more, y = p.y + dy * more
      this.pos.setXYZ(k * 2, x - dy * w, y + dx * w, p.z + 0.3); this.pos.setXYZ(k * 2 + 1, x + dy * w, y - dx * w, p.z + 0.3)
      this.q.setXY(k * 2, -w, run + more); this.q.setXY(k * 2 + 1, w, run + more)
    })
    this.pos.needsUpdate = this.q.needsUpdate = true
    this.mesh.geometry.setDrawRange(0, (line.length - 1) * 6)
    this.mesh.material.uniforms.uLong!.value = long
    this.mesh.visible = true
  }

  /** Where the fire is at a share of the way. */
  at(u: number, out: Vector3): Vector3 {
    const f = Math.min(1, Math.max(0, u)) * (this.line.length - 1), k = Math.min(this.line.length - 2, Math.floor(f))
    return out.copy(this.line[k]!).lerp(this.line[k + 1]!, f - k)
  }

  /** `k` 0..1: how far the fire has come. */
  set(k: number, time: number, hot: number, show: number): void {
    const u = this.mesh.material.uniforms
    u.uK!.value = k; u.uTime!.value = time; u.uHot!.value = hot; u.uShow!.value = show
    this.mesh.visible = show > 0.01 && this.line.length > 1
  }

  dispose(): void { this.mesh.geometry.dispose(); this.mesh.material.dispose() }
}
