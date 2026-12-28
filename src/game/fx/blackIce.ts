import { Mesh, PlaneGeometry, ShaderMaterial, Vector2 } from 'three'
import { sceneQuality } from '../engine/quality'

/**
 * ─── Black ice (the Icebreaker Brute's rink) ─────────────────────────────────
 *
 * A sheet of dark ice that runs out over a room's floor from where the Brute
 * beats it: a white, jagged rim of frost at the front, behind it clear dark
 * ice, deep cracks frozen into it, scratches and a light that wanders over it
 * with the eye. Later it dulls and melts away. One quad and one draw, a decal
 * on the floor (no depth of its own).
 */

/** How fast it runs out (m/s), how long it takes to melt (s), how high it lies (m). */
export const ICE_RUN = 17
const MELT_S = 1.3
const UP = 0.028

const VERT = /* glsl */`
varying vec2 vAt;
varying vec3 vEye;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vAt = w.xz;
  vEye = cameraPosition - w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`
const FRAG = /* glsl */`
uniform vec2 uFrom;
uniform float uFront;
uniform float uMelt;
varying vec2 vAt;
varying vec3 vEye;
float rnd(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 rnd2(vec2 p) { return vec2(rnd(p), rnd(p + 17.3)); }
float soft(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(rnd(i), rnd(i + vec2(1.0, 0.0)), f.x), mix(rnd(i + vec2(0.0, 1.0)), rnd(i + vec2(1.0)), f.x), f.y);
}
#ifndef LOW
// How far the nearest crack is: the seams between scattered plates
float seam(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  float a = 9.0;
  float b = 9.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 d = g + 0.12 + 0.76 * rnd2(i + g) - f;
    float q = dot(d, d);
    if (q < a) { b = a; a = q; } else if (q < b) b = q;
  }
  return sqrt(b) - sqrt(a);
}
#endif
void main() {
  float far = length(vAt - uFrom);
  float jag = (soft(vAt * 2.1) - 0.5) * 1.5 + (soft(vAt * 7.0) - 0.5) * 0.5;
  float in1 = uFront - far + jag;
  if (in1 < 0.0) discard;
  vec3 eye = normalize(vEye);
  float flat1 = 1.0 - eye.y;
  // Dark and deep underfoot, sky on it further off
  float cloud = soft(vAt * 0.45) * 0.6 + soft(vAt * 1.3 + 9.0) * 0.4;
  vec3 c = mix(vec3(0.008, 0.030, 0.075), vec3(0.022, 0.095, 0.185), cloud);
  c = mix(c, vec3(0.20, 0.46, 0.68), flat1 * flat1 * flat1 * 0.5);
#ifndef LOW
  // Two layers of cracks, the lower one shifted by the eye: it has depth
  vec2 deep = vAt - eye.xz / max(0.25, eye.y) * 0.10;
  // (Straight breaks, sharp to the pixel, and only here and there: ice, not ripples)
  float s1 = seam(vAt * 0.42);
  float s2 = seam(deep * 0.9 + 5.0);
  float w1 = fwidth(vAt.x) + fwidth(vAt.y);
  float here = smoothstep(0.38, 0.62, soft(vAt * 0.33 + 3.0));
  c += vec3(0.60, 0.84, 1.0) * (1.0 - smoothstep(0.006, 0.010 + w1 * 0.45, s1)) * (0.18 + 0.5 * here);
  c += vec3(0.05, 0.17, 0.28) * (1.0 - smoothstep(0.0, 0.07, s2));
  // A plate here and there is milky with trapped air
  c += vec3(0.10, 0.22, 0.30) * smoothstep(0.55, 0.85, soft(floor(vAt * 0.42) * 7.3 + 1.7)) * smoothstep(0.0, 0.5, s1) * 0.4;
#else
  float s1 = abs(soft(vAt * 0.8) - 0.5);
  c += vec3(0.55, 0.82, 1.0) * (1.0 - smoothstep(0.006, 0.028, s1)) * 0.5;
#endif
  // Long scratches, and a light that lies on it across the view
  float cut = soft(vec2(vAt.x * 0.35 + vAt.y * 0.9, (vAt.x * 0.9 - vAt.y * 0.35) * 16.0));
  c += vec3(0.5, 0.75, 0.9) * smoothstep(0.88, 0.97, cut) * 0.16;
  float glint = soft(vAt * 0.7 + eye.xz * 6.0);
  c += vec3(0.75, 0.93, 1.0) * smoothstep(0.66, 0.95, glint) * (0.05 + 0.30 * flat1);
  // The frost it runs out with
  float rim = 1.0 - smoothstep(0.0, 1.1, in1);
  c = mix(c, vec3(0.90, 0.97, 1.0), rim * 0.92);
  // It melts in patches, white first
  float left = uMelt > 0.0 ? smoothstep(uMelt * 1.35 - 0.35, uMelt * 1.35, soft(vAt * 1.6) * 0.75 + soft(vAt * 5.0) * 0.25) : 1.0;
  if (left < 0.01) discard;
  c = mix(vec3(0.86, 0.95, 1.0), c, left);
  gl_FragColor = vec4(c, mix(0.9, 0.97, rim) * left);
  #include <colorspace_fragment>
}
`

export class BlackIce {
  readonly mesh: Mesh
  private readonly mat: ShaderMaterial
  private front = 0
  private melt = 0
  private state: 'off' | 'on' | 'melt' = 'off'

  constructor() {
    this.mat = new ShaderMaterial({
      uniforms: { uFrom: { value: new Vector2() }, uFront: { value: 0 }, uMelt: { value: 0 } }, vertexShader: VERT, fragmentShader: FRAG,
      defines: sceneQuality() === 'low' ? { LOW: 1 } : {},
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
    })
    this.mesh = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), this.mat)
    this.mesh.name = 'blackIce'
    this.mesh.renderOrder = 0
    this.mesh.visible = false
  }

  /** There at all (it still melts). */
  get there(): boolean {
    return this.state !== 'off'
  }

  /** It runs out from (x, z) over the floor `y` of the box (x0, z0)…(x1, z1). */
  spread(x: number, y: number, z: number, box: readonly [number, number, number, number]): void {
    const [x0, z0, x1, z1] = box
    this.mesh.position.set((x0 + x1) / 2, y + UP, (z0 + z1) / 2)
    this.mesh.scale.set(x1 - x0, 1, z1 - z0)
    ;(this.mat.uniforms.uFrom!.value as Vector2).set(x, z)
    this.front = 0.3
    this.melt = 0
    this.state = 'on'
    this.set()
  }

  /** It goes. */
  thaw(): void {
    if (this.state === 'on') this.state = 'melt'
  }

  clear(): void {
    this.state = 'off'
    this.mesh.visible = false
  }

  update(dt: number): void {
    if (this.state === 'off') return
    this.front = Math.min(60, this.front + ICE_RUN * dt)
    if (this.state === 'melt' && (this.melt += dt / MELT_S) >= 1) return this.clear()
    this.set()
  }

  private set(): void {
    this.mesh.visible = true
    this.mat.uniforms.uFront!.value = this.front
    this.mat.uniforms.uMelt!.value = this.melt
  }
}
