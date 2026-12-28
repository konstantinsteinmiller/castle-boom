import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, ShaderMaterial, Vector4 } from 'three'
import { sceneQuality } from '../engine/quality'

/**
 * ─── The ring of fire (the Steel Hound's hunt) ───────────────────────────────
 *
 * A wall of flames in a circle on the floor, drawn like the game's other
 * flames in flat colours: dark red tongues, orange ones in them, a yellow
 * heart along the floor, licking up and tearing off at the top. It catches
 * from one side and closes all round, and dies down from the top. Where the
 * room's wall cuts the circle, no flame stands. One mesh, one draw: two
 * bands, one a hand's breadth outside the other, and a scorched rim of light
 * on the floor between them.
 */

/** How high its flames stand (m), and how long it takes to die down (s). */
export const RING_TALL = 1.55
const DIE_S = 0.6

const VERT = /* glsl */`
uniform float uTime;
uniform float uTall;
attribute vec3 aAt; // turn 0..1 from where it caught, height 0..1, band (0, 1; 2: the floor's light)
varying vec3 vAt;
varying vec2 vFloor;
void main() {
  vAt = aAt;
  vec3 p = position;
  if (aAt.z < 1.5) {
    p.y = aAt.y * uTall * (aAt.z > 0.5 ? 1.12 : 0.9);
    // It leans in and out as it burns
    float sway = sin(aAt.x * 97.0 + uTime * 3.1 + aAt.z * 2.0) * 0.12 + sin(aAt.x * 41.0 - uTime * 4.7) * 0.08;
    p.xz *= 1.0 + sway * aAt.y * 0.22;
  }
  vec4 w = modelMatrix * vec4(p, 1.0);
  vFloor = w.xz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`
const FRAG = /* glsl */`
uniform float uTime;
uniform float uLit;
uniform float uLeft;
uniform float uRound; // the ring's length (m): its flames are as wide on any ring
uniform vec4 uBox;
varying vec3 vAt;
varying vec2 vFloor;
float rnd(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// Noise that closes on itself after n steps along x
float soft(vec2 p, float n) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = mod(i.x, n);
  float b = mod(i.x + 1.0, n);
  return mix(mix(rnd(vec2(a, i.y)), rnd(vec2(b, i.y)), f.x), mix(rnd(vec2(a, i.y + 1.0)), rnd(vec2(b, i.y + 1.0)), f.x), f.y);
}
void main() {
  if (vFloor.x < uBox.x || vFloor.y < uBox.y || vFloor.x > uBox.z || vFloor.y > uBox.w) discard;
  // Both ways round from where it caught; the ends burn lower
  float side = 1.0 - abs(vAt.x * 2.0 - 1.0);
  float in1 = uLit * 1.06 - side;
  if (in1 < 0.0) discard;
  float tall = uLeft * smoothstep(0.0, 0.05, in1);
  if (vAt.z > 1.5) {
    // The floor glows under it
    float d = abs(vAt.y * 2.0 - 1.0);
    float a = (1.0 - d) * (1.0 - d) * tall * (0.75 + 0.25 * sin(uTime * 9.0 + vAt.x * 60.0));
    gl_FragColor = vec4(1.0, 0.36, 0.05, a * 0.62);
    #include <colorspace_fragment>
    return;
  }
  float n1 = floor(uRound * 1.5);
  float n2 = floor(uRound * 3.4);
  float x = vAt.x + vAt.z * 0.013;
  float y = vAt.y;
  float up = uTime * 2.6 + vAt.z * 7.0;
  float f = soft(vec2(x * n1, y * 1.5 - up * 0.75), n1) * 0.62 + soft(vec2(x * n2, y * 3.2 - up * 1.5), n2) * 0.38;
  // How much of a flame is here: full at the floor, torn into tongues above
  float heat = f * 1.28 + 0.62 - y * 1.5 / max(0.05, tall);
  if (heat < 0.44) discard;
  vec3 c = vec3(0.62, 0.045, 0.012);
  c = mix(c, vec3(1.0, 0.20, 0.018), step(0.54, heat));
  c = mix(c, vec3(1.0, 0.46, 0.035), step(0.72, heat));
  c = mix(c, vec3(1.0, 0.82, 0.26), step(1.0, heat));
  gl_FragColor = vec4(c, 0.94);
  #include <colorspace_fragment>
}
`

const geometry = (round: number): BufferGeometry => {
  const at: number[] = []
  const pos: number[] = []
  const idx: number[] = []
  // (The flames' outlines are the shader's: a few rows of points are enough to sway by)
  const rows = 3
  for (const [band, r0, r1, n] of [[2, -0.75, 0.75, 1], [0, -0.13, -0.13, rows], [1, 0.13, 0.13, rows]] as const) {
    const base = pos.length / 3
    for (let k = 0; k <= round; k++) {
      const a = (k / round) * Math.PI * 2
      for (let j = 0; j <= n; j++) {
        const v = j / n
        // (Unit radius: `off` is in metres, `RING` metres out)
        const r = 1 + (r0 + (r1 - r0) * v) / RING
        pos.push(Math.sin(a) * r, 0, Math.cos(a) * r)
        at.push(k / round, v, band)
      }
    }
    for (let k = 0; k < round; k++) for (let j = 0; j < n; j++) {
      const p = base + k * (n + 1) + j
      idx.push(p, p + n + 1, p + 1, p + 1, p + n + 1, p + n + 2)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('aAt', new BufferAttribute(new Float32Array(at), 3))
  g.setIndex(idx)
  return g
}
/** The radius its bands' widths are measured on (m): the hunt's own. */
const RING = 5.2

export class FireRing {
  readonly mesh: Mesh
  private readonly mat: ShaderMaterial
  private left = 0
  private dying = false

  constructor() {
    this.mat = new ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uTall: { value: RING_TALL }, uLit: { value: 0 }, uLeft: { value: 0 }, uRound: { value: 1 }, uBox: { value: new Vector4() } },
      vertexShader: VERT, fragmentShader: FRAG, side: DoubleSide, transparent: true, depthWrite: false
    })
    this.mesh = new Mesh(geometry(sceneQuality() === 'low' ? 40 : 80), this.mat)
    this.mesh.name = 'fireRing'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 5
    this.mesh.visible = false
  }

  /** It is to burn round (x, z) on the floor `y`, `r` m out, caught at angle `a`; only within the box (x0, z0)…(x1, z1). */
  lay(x: number, y: number, z: number, r: number, a: number, box: readonly [number, number, number, number]): void {
    this.mesh.position.set(x, y + 0.03, z)
    this.mesh.rotation.y = a
    this.mesh.scale.set(r, 1, r)
    this.mat.uniforms.uRound!.value = Math.PI * 2 * r
    ;(this.mat.uniforms.uBox!.value as Vector4).set(...box)
    this.left = 1
    this.dying = false
    this.lit(0)
  }

  /** So much of it burns (0..1), both ways round from where it caught. */
  lit(k: number): void {
    this.mat.uniforms.uLit!.value = k
  }

  /** It dies down. */
  douse(): void {
    this.dying = true
  }

  clear(): void {
    this.left = 0
    this.mesh.visible = false
  }

  update(dt: number): void {
    if (this.left <= 0) return
    if (this.dying) this.left -= dt / DIE_S
    this.mesh.visible = this.left > 0
    this.mat.uniforms.uLeft!.value = Math.max(0, this.left)
    this.mat.uniforms.uTime!.value += dt
  }
}
