import { BufferAttribute, Color, CustomBlending, IcosahedronGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, Vector3, type BufferGeometry } from 'three'

/**
 * ─── The charged blast's shield (#188) ───────────────────────────────────────
 *
 * A shell of hexagonal cells round a Master while his blast builds: they light
 * from his feet up, and the last one lights as it bursts, so it says how long
 * is left. A shot against it rings through the cells round the place. In the
 * marks' own manner (`floorTell.ts`): flat colour, white seams, an ink line
 * round it, no glow (a plain see-through ball before; owner, 2026-12-25).
 *
 * One ball of 500 triangles, one draw, no texture. The cells are the dual of
 * its triangles: a corner's cell is where that corner is the nearest of three.
 */
const VERT = /* glsl */`
attribute vec3 aBary;
attribute vec3 aCell; // the three corners' own numbers, 0..1
attribute vec3 aHigh; // and how high each stands, 0 at the foot
varying vec3 vBary;
varying vec3 vCell;
varying vec3 vHigh;
varying vec3 vC;
varying vec3 vV;
varying vec3 vO;
void main() {
  vBary = aBary; vCell = aCell; vHigh = aHigh;
  vO = position;
  // (A hair wide: the round edge is cut in the pixels)
  vec4 p = modelViewMatrix * vec4(position * 1.025, 1.0);
  float size = length(modelViewMatrix[1].xyz);
  vC = modelViewMatrix[3].xyz / size;
  vV = p.xyz / size;
  gl_Position = projectionMatrix * p;
}
`
const FRAG = /* glsl */`
uniform vec3 uColor;
uniform float uK;    // 0..1: how near the burst is
uniform float uTime;
uniform vec4 uHit;   // where a shot struck (own frame), and how long ago (s)
varying vec3 vBary;
varying vec3 vCell;
varying vec3 vHigh;
varying vec3 vC;
varying vec3 vV;
varying vec3 vO;
const vec3 INK = vec3(0.007, 0.010, 0.033);
void main() {
  // The nearest corner's cell, and how far off its seam
  vec3 b = vBary;
  float hi = max(b.x, max(b.y, b.z));
  float lo = min(b.x, min(b.y, b.z));
  float seam = hi - (b.x + b.y + b.z - hi - lo);
  float id = hi == b.x ? vCell.x : hi == b.y ? vCell.y : vCell.z;
  float high = hi == b.x ? vHigh.x : hi == b.y ? vHigh.y : vHigh.z;
  float px = max(fwidth(seam), 0.0005);
  // How far off its middle the eye's line passes: 1 at the edge of a true ball
  float off = length(cross(normalize(vV), vC));
  float po = max(fwidth(off), 0.0005);
  float cut = smoothstep(1.0 + po * 0.5, 1.0 - po * 0.5, off);
  if (cut < 0.004) discard;
  float face = sqrt(max(0.0, 1.0 - off * off));
  float edge = 1.0 - face;

  float lit = smoothstep(-0.02, 0.05, uK * 1.08 - high - 0.05 * id);
  float beat = uK > 0.8 ? 0.5 + 0.5 * sin(uTime * 26.0) : 0.0;
  float wink = pow(0.5 + 0.5 * sin(uTime * (1.4 + 2.0 * id) + id * 40.0), 8.0);
  // A shot against it: a ring of cells, out from the place
  float far = distance(normalize(vO), normalize(uHit.xyz + 0.0001));
  float ring = max(0.0, 1.0 - abs(far - uHit.w * 3.2) * 4.0) * max(0.0, 1.0 - uHit.w * 2.4);

  float w = 0.075 + 0.05 * lit;
  float line = smoothstep(w + px, w - px, seam);
  float rim = smoothstep(0.62, 0.70, edge);
  float ink = smoothstep(0.984 - po, 0.984 + po, off);
  float fill = 0.07 + 0.17 * lit + 0.10 * wink + 0.16 * beat * lit + 0.55 * ring + 0.20 * edge * edge;
  vec3 c = mix(uColor, vec3(1.0), 0.10 + 0.35 * beat * lit + 0.6 * ring);
  float a = fill;
  float l = line * (0.16 + 0.50 * lit + 0.6 * ring) * (0.55 + 0.45 * edge);
  c = mix(c, mix(uColor, vec3(1.0), 0.55), clamp(l / max(a + l, 0.001), 0.0, 1.0));
  a = min(1.0, a + l);
  a = mix(a, 0.80, rim);
  c = mix(c, mix(uColor, vec3(1.0), 0.28 + 0.4 * beat), rim);
  c = mix(c, INK, ink * 0.9);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  a *= cut;
  gl_FragColor = vec4(gl_FragColor.rgb * a, a);
}
`

let geo: BufferGeometry | null = null
const shell = (): BufferGeometry => {
  if (geo) return geo
  geo = new IcosahedronGeometry(1, 4)
  const p = geo.getAttribute('position')
  const n = p.count
  const bary = new Float32Array(n * 3)
  const cell = new Float32Array(n * 3)
  const high = new Float32Array(n * 3)
  const hash = (k: number): number => {
    const s = Math.sin(Math.round(p.getX(k) * 500) * 12.9898 + Math.round(p.getY(k) * 500) * 78.233 + Math.round(p.getZ(k) * 500) * 37.719) * 43758.5453
    return s - Math.floor(s)
  }
  for (let k = 0; k < n; k++) {
    bary[k * 3 + (k % 3)] = 1
    const t = k - (k % 3)
    for (let c = 0; c < 3; c++) {
      cell[k * 3 + c] = hash(t + c)
      high[k * 3 + c] = p.getY(t + c) * 0.5 + 0.5
    }
  }
  geo.setAttribute('aBary', new BufferAttribute(bary, 3))
  geo.setAttribute('aCell', new BufferAttribute(cell, 3))
  geo.setAttribute('aHigh', new BufferAttribute(high, 3))
  return geo
}

export type BossShield = Mesh<BufferGeometry, ShaderMaterial>

export const makeBossShield = (color: string): BossShield => {
  const m = new Mesh(shell(), new ShaderMaterial({
    uniforms: { uColor: { value: new Color(color) }, uK: { value: 0 }, uTime: { value: 0 }, uHit: { value: [0, 1, 0, 9] } },
    vertexShader: VERT, fragmentShader: FRAG,
    transparent: true, depthWrite: false, toneMapped: false,
    blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor
  }))
  m.renderOrder = 5
  return m
}

/** `k` 0..1: how near the burst is; `time`: any steady clock (s). */
export const setBossShield = (m: BossShield, k: number, time: number): void => {
  const u = m.material.uniforms
  const was = u.uTime!.value as number
  u.uK!.value = Math.min(1, Math.max(0, k))
  u.uTime!.value = time
  const hit = u.uHit!.value as number[]
  hit[3] = Math.min(9, hit[3]! + Math.min(0.1, Math.max(0, time - was)))
}

const _p = new Vector3()
/** A shot struck it at (x, y, z). */
export const hitBossShield = (m: BossShield, x: number, y: number, z: number): void => {
  m.worldToLocal(_p.set(x, y, z))
  m.material.uniforms.uHit!.value = [_p.x, _p.y, _p.z, 0]
}
