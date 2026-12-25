import { Color, CustomBlending, Mesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, ShaderMaterial } from 'three'
import { TELE_CAP, TELE_TOP } from './teleRing'

/**
 * ─── The Prism Cannon's charge ───────────────────────────────────────────────
 *
 * Ten cells on an ink band round the giant's lens, one for each Core Master in
 * that Master's colour: they fill one after the other, and it fires as the last
 * one is full (owner, 2026-12-25: the gold ring it had was the one circle still
 * in the old look). The guards of the tell (`teleRing.ts`) close on its rim.
 * Turned to the eye, flat colour on ink, one draw.
 */
export const PRISM_R = 1.42
/** Half the band's width, and the ink round it (m). */
const HALF = 0.15
const RIM = 0.06
/** Its outer edge: where the tell closes. */
export const PRISM_EDGE = PRISM_R + HALF + RIM

const VERT = /* glsl */`
varying vec2 vP;
void main() {
  vP = position.xy * ${(PRISM_EDGE + 0.05).toFixed(3)};
  vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float up = projectionMatrix[1][1] / max(0.3, -mv.z);
  // (As small, close up, and as far in view as the tell round it)
  float size = min(1.0, ${TELE_CAP.toFixed(2)} / up / ${PRISM_EDGE.toFixed(3)});
  if (mv.z < 0.0) mv.y = min(mv.y, (${TELE_TOP.toFixed(2)} / up) - size * ${PRISM_EDGE.toFixed(3)});
  mv.xy += vP * size;
  gl_Position = projectionMatrix * mv;
}
`
const FRAG = /* glsl */`
#define TAU 6.2831853
uniform vec3 uCells[10];
uniform float uK;
uniform float uHot;
varying vec2 vP;
void main() {
  float r = length(vP);
  float px = max(fwidth(r), 0.0005) * 0.6;
  // Clockwise from the top
  float at = fract(atan(vP.x, vP.y) / TAU) * 10.0;
  float n = min(9.0, floor(at));
  float f = at - n;
  float arc = TAU * r / 10.0;
  float band = abs(r - ${PRISM_R.toFixed(2)}) - ${HALF.toFixed(2)};
  float cell = max(band, 0.045 - min(f, 1.0 - f) * arc);
  float full = smoothstep(px, -px, (f - (uK * 10.0 - n)) * arc);
  vec3 hue = uCells[int(n)];
  float body = smoothstep(px, -px, cell);
  float ink = smoothstep(px, -px, band - ${RIM.toFixed(2)});
  // Dark glass until it is lit, white-edged where the light runs in
  float line = smoothstep(px, -px, abs((f - (uK * 10.0 - n)) * arc) - 0.03) * step(uK, 0.995);
  vec3 lit = mix(hue, vec3(1.0), max(0.08 + 0.5 * uHot, line));
  vec3 c = mix(vec3(0.007, 0.010, 0.033), mix(hue * 0.14, lit, max(full, line)), body);
  float cover = max(ink * 0.85, body * 0.97);
  if (cover < 0.004) discard;
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * cover, cover);
}
`

export type PrismRing = Mesh<PlaneGeometry, ShaderMaterial>

export const makePrismRing = (colors: readonly Color[]): PrismRing => {
  const m: PrismRing = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
    uniforms: { uCells: { value: colors.map(c => c.clone()) }, uK: { value: 0 }, uHot: { value: 0 } },
    vertexShader: VERT, fragmentShader: FRAG,
    transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor
  }))
  m.frustumCulled = false
  m.renderOrder = 19
  m.visible = false
  return m
}

/** `k` 0 → 1 of its charge; it beats in the last fifth. `time`: any steady clock (s). */
export const setPrismRing = (m: PrismRing, k: number, time: number): void => {
  const at = Math.min(1, Math.max(0, k))
  m.material.uniforms.uK!.value = at
  m.material.uniforms.uHot!.value = at > 0.8 ? 0.5 + 0.5 * Math.sin(time * 26) : 0
  m.visible = true
}
