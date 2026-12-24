import { Bone, Group, Skeleton, SkinnedMesh, Sphere, Vector3 } from 'three'
import { deviceTier } from '../engine/sceneTier'
import { outlineMat, rigGlow, rigToon } from './toon'
import { usePupSculpt, type PupRig } from './scrapPup'
import { loadSculpt, type SculptData } from './sculpted'
import full from '@/assets/models/pup/scrap-pup.bin?url'
import lite from '@/assets/models/pup/scrap-pup-lite.bin?url'

/**
 * ─── The sculpted scrap pup ──────────────────────────────────────────────────
 *
 * Modelled in Blender (tools/blender/scrap_pup.py) after the one drawn in code
 * (`scrapPup.ts`), in two versions: PUP_TRIS.full triangles at most for a
 * strong device, PUP_TRIS.lite for the rest, the outline counted in. What no
 * player can ever see (undersides, between the wheels, behind the belts) is
 * not in the files.
 *
 * One skinned body and one outline: three draws. The wheels are bones; so are
 * the chains: the belt under the lugs stands still, and each straight run and
 * each end of lugs is one bone that moves on by less than a lug's step and
 * starts over. Nothing is rewritten on the CPU.
 */
export const PUP_TRIS = { full: 8000, lite: 3500 }

const SIDES = [[-1, 'L'], [1, 'R']] as const
/** How far the pup rolls in one turn of a wheel, as a radius (m). */
const SPROCKET_R = 0.068
const ROAD_R = 0.05
/** Half the length of a straight run of lugs (m): the sprockets' distance off the middle. */
const RUN_Z = 0.17
const parentOf = (name: string): string | null =>
  name === 'turn' ? null : name === 'head' || name === 'tail' ? 'body' : name === 'body' ? 'seat' : 'turn'

export const buildPupSculpt = (d: SculptData): PupRig => {
  const rest = new Map(d.bones.map(([n, x, y, z]) => [n, new Vector3(x, y, z)]))
  const bones: Record<string, Bone> = {}
  const list = d.bones.map(([name]) => {
    const b = new Bone()
    b.name = name
    b.position.copy(rest.get(name)!)
    const up = parentOf(name)
    if (up) {
      b.position.sub(rest.get(up)!)
      bones[up]!.add(b)
    }
    return (bones[name] = b)
  })
  const turn = bones.turn!
  turn.updateMatrixWorld(true)
  const skeleton = new Skeleton(list)
  const mat = rigToon()
  const glow = rigGlow()
  const mesh = new SkinnedMesh(d.body, [mat, glow])
  mesh.add(turn)
  mesh.bind(skeleton)
  const outline = new SkinnedMesh(d.hull, outlineMat(d.outline, undefined, true))
  outline.bind(skeleton, mesh.bindMatrix)
  outline.renderOrder = -1
  // It never leaves this ball in any pose: culled by it, never measured.
  for (const m of [mesh, outline]) m.boundingSphere = new Sphere(new Vector3(0, 0.47, 0), 0.66)
  const root = new Group()
  root.add(mesh, outline)

  const wheels: PupRig['wheels'] = SIDES.flatMap(([side, s]) => [
    ...[`sprocketF${s}`, `sprocketB${s}`].map(n => ({ side, g: bones[n]!, r: SPROCKET_R })),
    ...[`roadF${s}`, `roadB${s}`].map(n => ({ side, g: bones[n]!, r: ROAD_R }))
  ])
  const [perRun, perEnd] = d.extra.lugs as [number, number]
  const step = 2 * RUN_Z / perRun
  const setTreads = (left: number, right: number): void => {
    for (const [side, s] of SIDES) {
      const u = (side < 0 ? left : right) / step
      const f = u - Math.floor(u) - 0.5
      bones[`lugsLow${s}`]!.position.z = -f * step
      bones[`lugsTop${s}`]!.position.z = f * step
      bones[`lugsBack${s}`]!.rotation.x = f * Math.PI / perEnd
      bones[`lugsNose${s}`]!.rotation.x = f * Math.PI / perEnd
    }
  }
  setTreads(0, 0)
  return {
    root, turn, body: bones.body!, head: bones.head!, tail: bones.tail!, wheels, setWheels: () => { /* the bones are the wheels */ },
    run: [0, 0], lastT: -1, drawn: [0, 0], drawnT: -1, every: 0, setTreads,
    dispose: () => {
      root.removeFromParent()
      // (The geometry is the file's, shared with the next pup; the GPU's copy goes.)
      d.body.dispose()
      d.hull.dispose()
      skeleton.dispose()
      mat.dispose()
      glow.dispose()
    }
  }
}

/** Fetch this device's pup; from then on `buildScrapPup` hands it out. */
export const loadPupSculpt = async (): Promise<void> => {
  const d = await loadSculpt(deviceTier() === 'strong' ? full : lite)
  usePupSculpt(() => buildPupSculpt(d))
}
