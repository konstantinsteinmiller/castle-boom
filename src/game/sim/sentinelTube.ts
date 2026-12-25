import { Vector3 } from 'three'
import type { Enemy } from './world'

const _from = new Vector3()
const _way = new Vector3()

/** Where the Sentinel Prototype's tube `k` (0–3) ends as its pod stands now,
 *  and which way it points (shared vectors). */
export const sentinelTube = (e: Enemy, k: number): { from: Vector3; way: Vector3 } => {
  const b = e.rig.bones.mortar!
  const sculpt = !!e.rig.bones.beltFL
  const [sx, sz] = [k % 2 ? 1 : -1, k % 4 === 0 || k % 4 === 3 ? 1 : -1]
  e.root.updateMatrixWorld(true)
  _from.set(sx * (sculpt ? 0.152 : 0.2), sculpt ? 0.42 : 0.6, sz * (sculpt ? 0.122 : 0.11))
  b.localToWorld(_from)
  _way.set(sx * 0.22, 1, 0).transformDirection(b.matrixWorld)
  // (It is drawn a moment behind where it is)
  _from.sub(e.root.position)
  _from.set(_from.x + e.x, _from.y + e.y + (e.floor ?? 0), _from.z + e.z)
  return { from: _from, way: _way }
}
