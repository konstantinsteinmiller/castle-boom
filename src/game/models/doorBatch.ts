import {
  Bone, Float32BufferAttribute, Group, Matrix4, Mesh, MeshBasicMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute,
  type BufferGeometry, type Color, type ShaderMaterial
} from 'three'
import { DOOR_PART, type DoorMesh } from './props'
import { glowVC, outlineMat, skinTwin, toonVC, OUTLINE_COLOR } from './toon'
import { IndexRuns, indexRuns } from '../world/indexRuns'
import { WALL_H } from '../world/levelGen'

/**
 * ─── Every plain door in four draw calls (2026-12-21) ────────────────────────
 *
 * A plain door was four draw calls (its halves' body, outline and glow, and
 * its lamp), and a room shows several. Batched, ALL plain doors share one
 * skinned body, its outline and its glow, and one mesh of lamps:
 * - each door's halves hang from two bones under the door's own \`panels\`
 *   group, so the mission's opening pose (the group lifted and squashed, its
 *   judder) moves them as before, and \`part\` slides the bones apart where a
 *   morph target did;
 * - a door is drawn while its \`root\` is visible (\`sync\`, \`IndexRuns\`), as
 *   portal culling decides;
 * - its lamp keeps its own \`lampMat\`: \`sync\` copies the colour the mission
 *   sets on it into that lamp's vertices.
 * Boss, challenge and training doors keep their own meshes.
 */
export interface DoorBatch {
  root: Group
  /** Draw the doors whose roots are visible, with their lamps' colours now. */
  sync(): void
}

/** How far a door's halves reach past their shut place (parted, lifted). */
const LIFT_PAD = WALL_H

/** A plain door: its halves are one morphing group, it has no beacons. */
const plainDoor = (d: DoorMesh): boolean => !d.boss && !d.warn && d.beacon === undefined && d.panels.length === 1

/** A copy of `g` placed by `m`, every vertex on bone `left` or `right` by
 *  the side of x = 0 it lies on (in the door's own frame), no morph. */
const skinned = (g: BufferGeometry, m: Matrix4, left: number, right: number): BufferGeometry => {
  const c = g.clone()
  c.morphAttributes = {}
  c.morphTargetsRelative = false
  const pos = c.attributes.position!
  const n = pos.count
  const idx = new Uint16Array(n * 4)
  const w = new Float32Array(n * 4)
  for (let i = 0; i < n; i++) {
    idx[i * 4] = pos.getX(i) < 0 ? left : right
    w[i * 4] = 1
  }
  c.applyMatrix4(m)
  c.setAttribute('skinIndex', new Uint16BufferAttribute(idx, 4))
  c.setAttribute('skinWeight', new Float32BufferAttribute(w, 4))
  return c
}

export const batchDoors = (doors: readonly DoorMesh[]): DoorBatch | null => {
  const plain = doors.filter(plainDoor)
  if (!plain.length) return null
  const bones: Bone[] = []
  const body: Array<BufferGeometry | null> = []
  const glow: Array<BufferGeometry | null> = []
  const lamps: Array<BufferGeometry | null> = []
  let thickness = 0.025
  for (const [n, d] of plain.entries()) {
    d.root.updateMatrixWorld(true)
    const pn = d.panels[0]!
    const L = new Bone()
    const R = new Bone()
    let b: BufferGeometry | null = null
    let gl: BufferGeometry | null = null
    for (const c of [...pn.children]) {
      const m = c as Mesh
      if (!m.isMesh) continue
      const mat = m.material as ShaderMaterial & { isMeshToonMaterial?: boolean }
      if (mat.uniforms?.uThickness) thickness = mat.uniforms.uThickness.value as number
      else if (mat.isMeshToonMaterial) b = skinned(m.geometry, m.matrixWorld, n * 2, n * 2 + 1)
      else gl = skinned(m.geometry, m.matrixWorld, n * 2, n * 2 + 1)
      pn.remove(m)
    }
    pn.add(L, R)
    bones.push(L, R)
    body.push(b)
    glow.push(gl)
    d.part = (k: number): void => {
      L.position.x = -DOOR_PART * k
      R.position.x = DOOR_PART * k
    }
    // The lamp, placed where it stood, in its colour.
    const lg = d.lamp.geometry.clone().applyMatrix4(d.lamp.matrixWorld)
    const col = new Float32Array(lg.attributes.position!.count * 3)
    lg.setAttribute('color', new Float32BufferAttribute(col, 3))
    for (const k of Object.keys(lg.attributes)) if (k !== 'position' && k !== 'color') lg.deleteAttribute(k)
    lamps.push(lg)
    d.root.remove(d.lamp)
    d.root.updateMatrixWorld(true)
  }
  const root = new Group()
  root.name = 'doorBatch'
  const skeleton = new Skeleton(bones)
  // Bounds around the shown doors, padded for halves parted and lifted into
  // the lintel: off screen, the batch is culled as each door was.
  const bodyRuns = indexRuns(body, LIFT_PAD)
  const glowRuns = indexRuns(glow, LIFT_PAD)
  const lampRuns = indexRuns(lamps)
  const skin = (runs: IndexRuns | null, mat: ConstructorParameters<typeof SkinnedMesh>[1], order = 0): void => {
    if (!runs) return
    const m = new SkinnedMesh(runs.geo, mat)
    m.bind(skeleton, new Matrix4())
    m.boundingSphere = runs.bounds
    m.renderOrder = order
    root.add(m)
  }
  skin(bodyRuns, skinTwin(toonVC()))
  // (The same corners, an index of its own: a door far away has no line)
  const inkRuns = bodyRuns && bodyRuns.twin()
  skin(inkRuns, outlineMat(thickness, OUTLINE_COLOR, true), -1)
  skin(glowRuns, skinTwin(glowVC()))
  let lampCol: Float32BufferAttribute | null = null
  // Each door's lamp vertices in the merged mesh: [first, count].
  const lampVerts: Array<[number, number]> = []
  if (lampRuns) {
    const m = new Mesh(lampRuns.geo, new MeshBasicMaterial({ vertexColors: true, toneMapped: false }))
    m.matrixAutoUpdate = false
    root.add(m)
    lampCol = lampRuns.geo.attributes.color as Float32BufferAttribute
    let at = 0
    for (const g of lamps) {
      const c = g?.attributes.position!.count ?? 0
      lampVerts.push([at, c])
      at += c
    }
  }
  /** Each lamp's colour as last written (r, g, b; NaN: never). */
  const shown = new Float32Array(plain.length * 3).fill(Number.NaN)
  const on = (n: number): boolean => plain[n]!.root.visible
  const paint = (n: number, c: Color): void => {
    const [s, k] = lampVerts[n]!
    for (let i = s; i < s + k; i++) lampCol!.setXYZ(i, c.r, c.g, c.b)
    lampCol!.addUpdateRange(s * 3, k * 3)
    lampCol!.needsUpdate = true
  }
  const sync = (): void => {
    bodyRuns?.show(on)
    inkRuns?.show(n => on(n) && plain[n]!.ink !== false)
    glowRuns?.show(on)
    lampRuns?.show(on)
    if (!lampCol) return
    for (let n = 0; n < plain.length; n++) {
      const c = plain[n]!.lampMat.color
      if (shown[n * 3] === c.r && shown[n * 3 + 1] === c.g && shown[n * 3 + 2] === c.b) continue
      shown[n * 3] = c.r
      shown[n * 3 + 1] = c.g
      shown[n * 3 + 2] = c.b
      paint(n, c)
    }
  }
  sync()
  return { root, sync }
}
