import { Group, type Mesh, type Points } from 'three'
import { HoloMaterial, holoFrontOnly } from '../fx/holoMaterial'
import { buildHoloBossRig, hasHoloRig, isHdBoss, poseBoss, type BossId } from './bosses'
import { buildDiorama, type Diorama } from './diorama'
import type { Rig } from './kit'
import { BOSSES } from '../data/bosses'

/**
 * ─── The hall's holograms (#173) ─────────────────────────────────────────────
 *
 * The Masters over their pedestals and the valley over the briefing table:
 * their models live with the missions and the films, so the hub fetches this
 * module once its hall is up (`lazy.ts`) and they flicker on — the hall
 * itself never waits for them.
 */

export interface MasterHolo {
  root: Group
  rig: Rig
  mat: HoloMaterial
  /** Its height once scaled (m). */
  height: number
}

/** From the middle of Dr. Vex's pod down to the tips of its flames, and the air under them (m). */
const HOVER_UNDER = 1.45

/** A Master as a hologram: its own model, every part in light of `tint`. */
export const buildMasterHolo = (id: BossId, tint: string, height: number): MasterHolo => {
  const mat = new HoloMaterial(tint, 0.85)
  const rig = buildHoloBossRig(id)
  rig.root.traverse((o) => {
    const m = o as Mesh
    if (m.isMesh) m.material = mat
    // (Real fire is no light show)
    else if ((o as Points).isPoints) o.visible = false
  })
  if (rig.outline) rig.outline.visible = false
  if (hasHoloRig(id) || isHdBoss(id)) holoFrontOnly(rig.mesh)
  // Hanging, his magnet is lost behind his leg: he holds it up, and the hammer.
  // (Dr. Vex at rest wears the damage of his second phase)
  if (id === 'scrapper' || id === 'vexMk1') poseBoss(rig, id, 0.3, 'idle', 0)
  const root = new Group()
  const k = height / Math.max(0.5, rig.height)
  rig.root.scale.setScalar(k)
  // A pod that hovers has its middle at its root, not its feet
  if (BOSSES[id].fly) rig.root.position.y = HOVER_UNDER * k
  root.add(rig.root)
  return { root, rig, mat, height }
}

/** The valley as the briefing table's hologram (the intro's Pip hologram). */
export const buildValleyHolo = (low: boolean): Diorama => buildDiorama({ holo: true, low })
