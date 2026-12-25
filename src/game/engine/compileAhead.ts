import type { Camera, Object3D, Scene, WebGLRenderer } from 'three'
import { perfFlag } from '@/use/perfVariants'
import { onePass, TWOPASS_LEGACY } from './visibleMatrices'

/** Baseline arm (`?perf=bosswarm-legacy`): nothing readied ahead of the boss
 *  door, a shared sculpt freed by whoever is done with it (to 2026-12-24). */
export const BOSS_WARM_LEGACY = perfFlag('bosswarm-legacy')

interface Program { isReady(): boolean; getUniforms(): unknown }
const programs = (r: WebGLRenderer): Program[] => (r.info.programs ?? []) as unknown as Program[]
const nextFrame = (): Promise<void> => new Promise(res => requestAnimationFrame(() => res()))

/**
 * Shader programs for something built while the game runs (a room, a boss's
 * effects), before it is seen. Drawing it off screen is not enough: a render
 * target's programs are another variant than the screen's, so the screen's
 * were linked in the first frame that showed it (three in Gale's boss room,
 * 0.03 s each on a slow phone, 2026-12-24).
 *
 * See-through double-sided materials are set to their one pass first (`onePass`,
 * else done as each is first seen: the other shader then).
 *
 * The links run beside the game where the driver can; a program's first use,
 * which reads back from the GPU, is paid here too, one a frame. Nothing new to
 * link costs only the walk over the materials.
 */
export const compileAhead = async (r: WebGLRenderer, root: Object3D, camera: Camera, scene: Scene, stop: () => boolean = () => false): Promise<number> => {
  if (BOSS_WARM_LEGACY || r.getRenderTarget()) return 0
  if (!TWOPASS_LEGACY) root.traverse(onePass)
  const had = new Set(programs(r))
  r.compile(root, camera, scene)
  const made = programs(r).filter(p => !had.has(p))
  const until = performance.now() + 4000
  for (const p of made) {
    do await nextFrame(); while (!stop() && !p.isReady() && performance.now() < until)
    if (stop()) break
    // (One dropped again in the meantime has nothing to read)
    if (programs(r).includes(p)) p.getUniforms()
  }
  return made.length
}
