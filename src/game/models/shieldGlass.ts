import { AdditiveBlending, CircleGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshBasicMaterial, type BufferGeometry } from 'three'
import { stripUv } from './kit'

let geo: BufferGeometry | null = null
let mat: MeshBasicMaterial | null = null
/** The see-through pane in a Sentinel drone's hexagonal shield, on its drone
 *  bone: pale at the rim, clear in the middle (shared, never disposed). A
 *  weak device's drones carry the frame alone. */
export const shieldGlass = (): Mesh => {
  if (!geo) {
    geo = stripUv(new CircleGeometry(0.47, 6))
    geo.translate(0, 0, 0.368)
    const c: number[] = []
    const mid = new Color('#0d3f5a')
    const rim = new Color('#2f9fce')
    for (let i = 0; i < geo.attributes.position!.count; i++) (i === 0 ? mid : rim).toArray(c, i * 3)
    geo.setAttribute('color', new Float32BufferAttribute(c, 3))
  }
  mat ??= new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false, side: DoubleSide, forceSinglePass: true, blending: AdditiveBlending })
  const m = new Mesh(geo, mat)
  m.name = 'shieldGlass'
  m.renderOrder = 2
  return m
}
