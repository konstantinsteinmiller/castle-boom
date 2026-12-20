import { DoubleSide, Object3D, type Material } from 'three'
import { perfFlag } from '@/use/perfVariants'

/**
 * ─── World matrices for what is drawn, not for everything ───────────────────
 *
 * three.js brings every object's world matrix up to date before each render,
 * hidden ones too: a mission holds ~1,600 objects (every room's props, the
 * pooled effects, the culled machines' bones), most of them hidden at any
 * moment, and each one with `matrixAutoUpdate` recomposes its matrix and
 * multiplies it out every frame (#perf-Analysis 2026-12-19: 5.7 s of an 88 s
 * profile on a weak phone, the biggest single function after the draw calls).
 *
 * `updateVisibleWorld` does three's own update but stops at a hidden object.
 * The hidden one is marked out of date, so the frame it shows again it
 * recomputes itself and everything under it, before it is drawn. Code that
 * reads a hidden object's world matrix must bring it up to date itself (as
 * `getWorldPosition` does, and the shatter and rig bake do).
 *
 * `?perf=matrix-legacy`: three's own update, every object every frame.
 */
export const MATRIX_LEGACY = perfFlag('matrix-legacy')

const BASE_UPDATE = Object3D.prototype.updateMatrixWorld

/**
 * ─── One pass for see-through double-sided materials ────────────────────────
 *
 * three.js draws a transparent DoubleSide material in TWO passes (back faces,
 * then front) unless `forceSinglePass`, and flags the material for an update
 * before each: every such draw re-resolves its program (`getProgram`,
 * `getParameters`) and re-uploads all its uniforms, twice a frame. The beams,
 * glows, rings and holograms are all of that kind (#perf-Analysis 2026-12-20:
 * up to 22 program look-ups a frame on a weak phone, the bulk of `setProgram`).
 * Effects and ghosts read the same in one pass, so every visible one is set
 * to it here as the walk meets it, whoever made it and whenever.
 * `?perf=twopass-legacy`: three's two passes.
 */
export const TWOPASS_LEGACY = perfFlag('twopass-legacy')

const onePassOf = (m: Material): void => {
  if (m.transparent && m.side === DoubleSide && !m.forceSinglePass) m.forceSinglePass = true
}
/** Set an object's see-through double-sided materials to one pass. */
export const onePass = (o: Object3D): void => {
  const m = (o as Object3D & { material?: Material | Material[] }).material
  if (!m) return
  if (Array.isArray(m)) for (let i = 0; i < m.length; i++) onePassOf(m[i]!)
  else onePassOf(m)
}

const walk = (o: Object3D, force: boolean): void => {
  const kids = o.children
  for (let i = 0; i < kids.length; i++) {
    const c = kids[i]!
    if (!c.visible) {
      c.matrixWorldNeedsUpdate = true
      continue
    }
    if (!TWOPASS_LEGACY) onePass(c)
    if (!c.matrixWorldAutoUpdate && !force) continue
    // Its own update (a camera's inverse, a skinned mesh's bind inverse):
    // that, as three would call it.
    if (c.updateMatrixWorld !== BASE_UPDATE) {
      c.updateMatrixWorld(force)
      continue
    }
    if (c.matrixAutoUpdate) c.updateMatrix()
    if (c.matrixWorldNeedsUpdate || force) {
      c.matrixWorld.multiplyMatrices(o.matrixWorld, c.matrix)
      c.matrixWorldNeedsUpdate = false
      walk(c, true)
    } else walk(c, false)
  }
}

/** Bring the world matrices of `root` and every VISIBLE object under it up
 *  to date (a scene root: no parent). */
export const updateVisibleWorld = (root: Object3D): void => {
  if (root.matrixAutoUpdate) root.updateMatrix()
  let force = false
  if (root.matrixWorldNeedsUpdate) {
    if (root.parent) root.matrixWorld.multiplyMatrices(root.parent.matrixWorld, root.matrix)
    else root.matrixWorld.copy(root.matrix)
    root.matrixWorldNeedsUpdate = false
    force = true
  }
  walk(root, force)
}
