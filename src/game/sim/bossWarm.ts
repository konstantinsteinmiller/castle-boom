import type { Camera, Mesh, Object3D, Scene } from 'three'

/**
 * ─── The boss, on the graphics card before his door opens ────────────────────
 *
 * three.js sends a geometry to the GPU the first time it is drawn. The loading
 * screen draws everything once, but the boss stands unseen until his entrance,
 * and what the card dropped in the meantime (or what was hidden in the loading
 * screen's pass: his effects) went up in the very frame he appeared: about
 * 1 MB with a sculpted Master, a hitch on a phone. So the first time Flux
 * comes near the boss door, he and his effects are drawn off screen, one mesh
 * a frame (`Mission.stepBossWarm`). What is still there costs next to nothing.
 */

/** This near (m) to the boss door it begins: some four seconds at a run. */
export const BOSS_WARM_R = 30

type Drawable = Object3D & Pick<Mesh, 'geometry'>
const draws = (o: Object3D): o is Drawable => !!(o as Mesh).geometry

/** What to draw, one entry a geometry: the biggest first, so what weighs most
 *  is there even for someone who runs straight through. */
export const bossDrawables = (roots: ReadonlyArray<Object3D | null | undefined>): Object3D[] => {
  const by = new Map<string, Drawable>()
  for (const root of roots) root?.traverse((o) => { if (draws(o) && !by.has(o.geometry.uuid)) by.set(o.geometry.uuid, o) })
  const size = (o: Drawable): number => o.geometry.getAttribute('position')?.count ?? 0
  return [...by.values()].sort((a, b) => size(b) - size(a))
}

/** Run `render` with this one object in the scene and nothing else (the
 *  lights stay: without them it would be another program), then put every flag
 *  back. False when it is not in the scene any more. */
export const drawAlone = (scene: Scene, o: Object3D, camera: Camera, render: (scene: Scene, camera: Camera) => void): boolean => {
  const chain: Object3D[] = []
  for (let q: Object3D | null = o; q && q !== scene; q = q.parent) chain.push(q)
  const top = chain[chain.length - 1]
  if (!top || top.parent !== scene) return false
  const shown = new Map<Object3D, boolean>()
  const show = (q: Object3D, on: boolean): void => { shown.set(q, q.visible); q.visible = on }
  const masks = new Map<Object3D, number>()
  for (const q of scene.children) if (q !== top && !(q as { isLight?: boolean }).isLight) show(q, false)
  for (const q of chain) show(q, true)
  // (Its relatives by their layer: a hidden one would hide its children too)
  top.traverse((q) => { if (q !== o && draws(q)) { masks.set(q, q.layers.mask); q.layers.mask = 0 } })
  const mask = o.layers.mask
  const culled = o.frustumCulled
  o.layers.mask = 1
  o.frustumCulled = false
  try {
    render(scene, camera)
  } finally {
    o.layers.mask = mask
    o.frustumCulled = culled
    for (const [q, m] of masks) q.layers.mask = m
    for (const [q, on] of shown) q.visible = on
  }
  return true
}
