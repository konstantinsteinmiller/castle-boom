import { BufferAttribute, BufferGeometry, Group, Mesh, Vector3, type Object3D, type SkinnedMesh } from 'three'
import { FigureHoloMaterial, HoloMaterial } from '../fx/holoMaterial'
import { buildHallRig, hasHallRig, poseBoss, type BossId } from './bosses'
import { buildDiorama, type Diorama } from './diorama'
import { atDetail, dropGeometry } from './kit'
import { BOSSES } from '../data/bosses'

/**
 * ─── The hall's holograms (#173) ─────────────────────────────────────────────
 *
 * The Masters over their pedestals and the valley over the briefing table:
 * their models live with the missions and the films, so the hub fetches this
 * module once its hall is up (`lazy.ts`) and they flicker on — the hall
 * itself never waits for them.
 *
 * A Master's figure never moves a limb, so it is stood in its pose once and
 * kept as a plain mesh: no skeleton, no second pass, one draw (owner,
 * 2026-12-27). The hub shows only those that can be seen into (`sim/hubSight.ts`).
 */

export interface MasterHolo {
  root: Group
  mat: HoloMaterial
  /** What is see-through on him (Dr. Vex's cockpit): light alone. */
  glass: HoloMaterial | null
  /** Its height once scaled (m). */
  height: number
}

/** From the middle of Dr. Vex's pod down to the tips of its flames, and the air under them (m). */
const HOVER_UNDER = 1.45
/** The models drawn in code are rounder than a hologram needs. */
const DRAWN_DETAIL = 0.5

/** A figure as it stands: its body, and what is see-through on it. */
interface Figure { body: BufferGeometry; glass: BufferGeometry | null; height: number }
const figures = new Map<string, Figure>()

/** Every corner where its pose puts it (metres, the rig's root at the origin). */
const stand = (list: Mesh[]): BufferGeometry | null => {
  const pos: number[] = []
  const idx: number[] = []
  const v = new Vector3()
  for (const m of list) {
    const p = m.geometry.attributes.position!
    const o = pos.length / 3
    for (let i = 0; i < p.count; i++) {
      m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld)
      pos.push(v.x, v.y, v.z)
    }
    const x = m.geometry.index
    for (let i = 0; i < (x ? x.count : p.count); i++) idx.push(o + (x ? x.getX(i) : i))
  }
  if (!pos.length) return null
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  // (Kept for the next visit)
  g.userData.shared = true
  return g
}

export const masterFigure = (id: BossId): Figure => {
  const key = `${id}:${hasHallRig(id)}`
  const hit = figures.get(key)
  if (hit) return hit
  const rig = hasHallRig(id) ? buildHallRig(id) : atDetail(DRAWN_DETAIL, () => buildHallRig(id))
  // Hanging, his magnet is lost behind his leg: he holds it up, and the hammer.
  // (Dr. Vex at rest wears the damage of his second phase)
  if (id === 'scrapper' || id === 'vexMk1') poseBoss(rig, id, 0.3, 'idle', 0)
  rig.root.updateMatrixWorld(true)
  const extra: Mesh[] = []
  rig.root.traverseVisible((o: Object3D) => {
    const m = o as Mesh
    if (m.isMesh && m !== rig.mesh && m !== rig.outline && m.geometry.attributes.position) extra.push(m)
  })
  const f: Figure = { body: stand([rig.mesh as SkinnedMesh])!, glass: stand(extra), height: rig.height }
  dropGeometry(rig.root)
  for (const m of [rig.material, rig.glowMaterial]) m.dispose()
  figures.set(key, f)
  return f
}

/** A Master as a hologram: his own shape, all of it in light of `tint`. */
export const buildMasterHolo = (id: BossId, tint: string, height: number): MasterHolo => {
  const f = masterFigure(id)
  const mat = new FigureHoloMaterial(tint, 0.85)
  const glass = f.glass ? new HoloMaterial(tint, 0.85) : null
  const root = new Group()
  const k = height / Math.max(0.5, f.height)
  const add = (g: BufferGeometry, m: HoloMaterial): void => {
    const mesh = new Mesh(g, m)
    mesh.scale.setScalar(k)
    // A pod that hovers has its middle at its root, not its feet
    if (BOSSES[id].fly) mesh.position.y = HOVER_UNDER * k
    root.add(mesh)
  }
  add(f.body, mat)
  if (f.glass && glass) add(f.glass, glass)
  return { root, mat, glass, height }
}

/** The valley as the briefing table's hologram (the intro's Pip hologram). */
export const buildValleyHolo = (): Diorama => buildDiorama({ holo: true, table: true })
