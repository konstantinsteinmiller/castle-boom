import { BufferAttribute, BufferGeometry, Color, Vector3, type Points, type ShaderMaterial } from 'three'
import { sceneQuality } from '../engine/quality'
import { fireMaterial, firePoints } from './fireGlow'
import { noise } from './debris'

/**
 * ─── The fire in the Blaze Master's cannon ───────────────────────────────────
 *
 * It burns there all the time, whatever he does: his own fire's puffs
 * (`fireGlow.ts`), lit all over the muzzle's throat, blown a little way out of
 * it and then climbing, as fire does, whichever way the arm points. It trails
 * behind an arm that swings, and roars up as he glows before an attack. The
 * sculpt's file says where (`extra.fires`); nothing has to drive it.
 */
export interface Fire { x: number; y: number; z: number; r: number; dx: number; dy: number; dz: number; len: number; n: number }

/** A puff's life (s). */
const LIFE = 0.5
/** How fast its trail follows the arm (1/s), and how far behind it may hang (m/s). */
const FOLLOW = 14
const TRAIL = 3.2

const VERT = /* glsl */`
uniform float uTime;
uniform vec4 uAt;    // the throat: middle, radius
uniform vec4 uWay;   // which way, how far
uniform vec3 uMove;  // how the muzzle moves through the world (m/s)
uniform float uRoar; // 1 at rest, more before an attack
attribute vec4 aSeed; // when it is lit, three randoms 0..1
void main() {
  float turn = uTime / (${LIFE.toFixed(2)} * (0.75 + 0.5 * aSeed.w)) + aSeed.x;
  float age = fract(turn);
  // Never the same flame twice
  float n = floor(turn);
  float a = (aSeed.y + fract(n * 0.618)) * 6.2831853;
  float r = sqrt(fract(aSeed.z + n * 0.377));
  float size = length(modelMatrix[1].xyz);
  vec3 d = uWay.xyz;
  vec3 p = normalize(cross(d, abs(d.z) < 0.8 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0)));
  vec3 q = cross(d, p);
  // Tall in the middle, low at the rim; it draws together as it goes
  float tall = uWay.w * uRoar * (1.2 - 0.8 * r) * (0.55 + 0.8 * aSeed.w);
  float wave = sin(uTime * 13.0 + a * 2.0 + age * 5.0) * 0.5 * age;
  vec3 at = uAt.xyz + (p * cos(a) + q * sin(a)) * uAt.w * r * (1.0 - 0.6 * age) + p * wave * uAt.w + d * tall * (1.0 - pow(1.0 - age, 1.8)) * 0.6;
  vec4 w = modelMatrix * vec4(at, 1.0);
  w.y += tall * size * age * (0.35 + 0.95 * age);
  w.xyz -= uMove * age * ${LIFE.toFixed(2)} * 0.5;
  puff(viewMatrix * w, mix(uAt.w * 2.3, uAt.w * 0.6, age) * size * (0.8 + 0.2 * uRoar), age);
}
`

const seeds = (n: number): BufferGeometry => {
  const rnd = noise(41)
  const s = new Float32Array(n * 4)
  for (let k = 0; k < n; k++) s.set([k / n, rnd(), rnd(), rnd()], k * 4)
  const g = new BufferGeometry()
  // (`position` stays zero: the shader puts them all)
  g.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3))
  g.setAttribute('aSeed', new BufferAttribute(s, 4))
  return g
}

const _now = new Vector3()

/** Hang it on the arm's bone. `heat`: how bright he glows now (1 at rest). */
export const buildMuzzleFire = (f: Fire, heat?: () => number): Points => {
  const mat: ShaderMaterial = fireMaterial(VERT, {
    uTime: { value: 0 }, uAt: { value: [f.x, f.y, f.z, f.r] }, uWay: { value: [f.dx, f.dy, f.dz, f.len] },
    uMove: { value: new Vector3() }, uRoar: { value: 1 },
    uColor: { value: new Color('#ff5412') }, uHot: { value: new Color('#ffb03a') }, uCover: { value: 0.68 }
  })
  const points = firePoints(seeds(Math.round(f.n * (sceneQuality() === 'low' ? 0.5 : 1))), mat)
  points.name = 'muzzleFire'
  const draw = points.onBeforeRender
  const was = new Vector3()
  const move = mat.uniforms.uMove!.value as Vector3
  let last = -1
  points.onBeforeRender = (...a) => {
    draw.apply(points, a)
    const t = performance.now() / 1000
    const dt = t - last
    _now.set(f.x, f.y, f.z).applyMatrix4(points.matrixWorld)
    if (last < 0 || dt > 0.25 || _now.distanceTo(was) > 2) move.set(0, 0, 0)
    else if (dt > 1e-4) {
      was.subVectors(_now, was).divideScalar(dt).clampLength(0, TRAIL)
      move.lerp(was, 1 - Math.exp(-FOLLOW * dt))
    }
    if (last < 0 || dt > 1e-4) {
      was.copy(_now)
      last = t
    }
    mat.uniforms.uTime!.value = t % 600
    mat.uniforms.uRoar!.value = Math.min(1.8, Math.max(0.55, 1 + ((heat?.() ?? 1) - 1) * 0.9))
  }
  return points
}
