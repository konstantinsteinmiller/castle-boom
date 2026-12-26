import { SRGBColorSpace, WebGLRenderTarget, type RenderTargetOptions } from 'three'
import { perfFlag } from '@/use/perfVariants'

/** Baseline arm (`?perf=twinwarm-legacy`): off-screen draws in linear colour,
 *  mini-bosses' effects made as the fight begins (to 2026-12-26). */
export const TWIN_WARM_LEGACY = perfFlag('twinwarm-legacy')

/**
 * An off-screen target that is drawn with the SCREEN's shader programs.
 *
 * three.js links a second program for every material drawn into a render
 * target: a target takes linear colour, the canvas sRGB. So each draw that
 * only means to upload something (`Mission.warmUp`, a room built during play,
 * the boss before his door) linked twins nobody ever sees: half of all the
 * programs in the loader, and a stall of its own in the room before a boss
 * (4–8 links in a frame or two, 2026-12-26). The one kind of target three
 * gives the canvas's programs is its XR one: so this says it is one, and
 * nothing else about it changes.
 */
export const screenTarget = (w: number, h: number, o?: RenderTargetOptions): WebGLRenderTarget => {
  // (RGBA8 by name: the shader has encoded the colour, the target must not again)
  const rt = new WebGLRenderTarget(w, h, TWIN_WARM_LEGACY ? o : { ...o, internalFormat: 'RGBA8' })
  if (TWIN_WARM_LEGACY) return rt
  rt.texture.colorSpace = SRGBColorSpace
  ;(rt as { isXRRenderTarget?: boolean }).isXRRenderTarget = true
  return rt
}
