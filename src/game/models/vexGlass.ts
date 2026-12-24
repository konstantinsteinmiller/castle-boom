import { Mesh, MeshToonMaterial, SphereGeometry, type BufferGeometry } from 'three'
import { stripUv } from './kit'
import { toonRamp } from './toon'

let glassGeo: BufferGeometry | null = null
let glassMat: MeshToonMaterial | null = null
/** Dr. Vex's cockpit glass: a pale-blue see-through bubble on his dome bone, for
 *  the drawn pod and the sculpted one (shared, never disposed). */
export const cockpitGlass = (): Mesh => {
  if (!glassGeo) {
    glassGeo = stripUv(new SphereGeometry(0.45, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2))
    glassGeo.scale(1, 1.1, 1)
    glassGeo.translate(0, 0.08, 0)
    glassGeo.computeVertexNormals()
  }
  glassMat ??= new MeshToonMaterial({ color: '#9fe6ff', gradientMap: toonRamp(), transparent: true, opacity: 0.22, depthWrite: false })
  const m = new Mesh(glassGeo, glassMat)
  m.name = 'vexGlass'
  m.renderOrder = 2
  return m
}
