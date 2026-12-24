import { Color, CustomBlending, OneFactor, OneMinusSrcAlphaFactor, Points, ShaderMaterial, Vector2, type BufferGeometry, type IUniform } from 'three'
import { glowTexture } from '../world/textures'

/**
 * ─── The Blaze Master's fire ─────────────────────────────────────────────────
 *
 * One look for all of it (owner, 2026-12-23: his fire wave's): soft glowing
 * puffs that leap up orange, add up to a yellow heart where they are thick, and
 * shrink away within a third of a second. The fire wave throws them as
 * particles (`sim/combat.ts`); his rings and blasts (`fireWave.ts`) and his
 * shots (`flameShot.ts`) are far too many for the pool, so their puffs live
 * these same lives in a vertex shader.
 */
export const FIRE = {
  color: '#ff7a2a',
  /** A puff's size as it is lit and as it goes out (m), and its life (s). */
  size: 0.7, sizeEnd: 0.1, life: 0.35,
  /** Where it starts over the floor (m), and how fast it rises (m/s): from, and up to so much more. */
  y: 0.2, ySpread: 0.4, rise: 2, riseSpread: 2
} as const

const FRAG = /* glsl */`
uniform sampler2D uMap;
uniform vec3 uColor;
uniform vec3 uHot;
uniform float uCover;
varying float vAlpha;
varying float vHot;
void main() {
  if (vAlpha <= 0.0) discard;
  vec4 t = texture2D(uMap, gl_PointCoord);
  gl_FragColor = vec4(mix(uColor, uHot, vHot) * t.rgb, 1.0);
  #include <colorspace_fragment>
  float a = t.a * vAlpha;
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * uCover);
}
`
/** For the vertex shaders: a puff at `age` 0..1 of its life (outside: none), as `Particles` draws one. */
const PUFF = /* glsl */`
uniform float uScale;
varying float vAlpha;
varying float vHot;
void puff(vec4 mv, float size, float age) {
  bool lit = age >= 0.0 && age < 1.0;
  vAlpha = !lit ? 0.0 : age < 0.15 ? 1.0 : pow(1.0 - (age - 0.15) / 0.85, 1.3);
  vHot = clamp(1.0 - age * 1.8, 0.0, 1.0);
  gl_PointSize = lit ? clamp(size * uScale / max(0.05, -mv.z), 0.0, 256.0) : 0.0;
  gl_Position = lit ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
}
`

export const fireMaterial = (vertex: string, uniforms: Record<string, IUniform>): ShaderMaterial => new ShaderMaterial({
  uniforms: { uMap: { value: null }, uScale: { value: 600 }, uColor: { value: new Color(FIRE.color) }, uHot: { value: new Color(FIRE.color) }, uCover: { value: 0 }, ...uniforms },
  vertexShader: PUFF + vertex,
  fragmentShader: FRAG,
  transparent: true,
  depthWrite: false,
  // Light added to the picture; with `uCover` it also hides a share of what is behind.
  // (`uHot`: its colour as it is lit, where the heap of them alone would not say so.)
  blending: CustomBlending,
  blendSrc: OneFactor,
  blendDst: OneMinusSrcAlphaFactor
})

const _size = new Vector2()

/** The puffs as one draw, sized for whatever it is drawn to. */
export const firePoints = (geo: BufferGeometry, mat: ShaderMaterial): Points => {
  const p = new Points(geo, mat)
  // (The shader moves them: its box says nothing.)
  p.frustumCulled = false
  p.renderOrder = 5
  p.onBeforeRender = (r, _scene, camera) => {
    mat.uniforms.uMap!.value ??= glowTexture()
    const h = r.getRenderTarget()?.height ?? r.getDrawingBufferSize(_size).y
    mat.uniforms.uScale!.value = (h * camera.projectionMatrix.elements[5]!) / 2
    mat.uniformsNeedUpdate = true
  }
  return p
}
