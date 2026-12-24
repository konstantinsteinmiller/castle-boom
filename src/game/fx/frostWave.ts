import { BackSide, BufferAttribute, BufferGeometry, Color, DoubleSide, ShaderMaterial, type IUniform } from 'three'
import { sceneQuality } from '../engine/quality'
import { GroundWave } from './groundWave'
import type { Particles } from './particles'

/**
 * ─── The frost wave (all the Frost Master sends outwards) ────────────────────
 *
 * Ice bursting out of the floor in a ring that runs outwards from him: every
 * spike shoots up as the front passes it, stands a moment and sinks back, so
 * the wave is a wall of ice with a wake behind it, and snow is thrown up
 * along its crest. Where the front is drawn is where it hits (`front`).
 *
 * All spikes are ONE geometry that never changes (`groundWave.ts`); the vertex
 * shader does the growing. Two draws a wave (body, ink line).
 */

/** How fast Absolute Zero runs out (m/s), and how far a wave can (m). */
export const FROST_SPEED = 20
export const FROST_REACH = 24
/** Metres behind the front at which a spike has sunk back. */
const WAKE = 7
/** Metres behind the front at which it stands full. */
const RISE = 0.9

const VERT = /* glsl */`
uniform float uFront;
uniform float uReach;
uniform float uLine;
attribute vec4 aRoot; // the spike's foot (x, z), its distance out, a random 0..1
varying vec3 vN;
varying float vUp;
void main() {
  float behind = uFront - aRoot.z;
  // Up with a little overshoot, then a slow sink.
  float up = clamp(behind / ${RISE.toFixed(1)}, 0.0, 1.0);
  up = up * (3.0 - 2.0 * up);
  float gone = smoothstep(${(WAKE * 0.35).toFixed(2)}, ${WAKE.toFixed(1)} * (0.75 + 0.25 * aRoot.w), behind);
  float k = behind <= 0.0 || aRoot.z > uReach ? 0.0 : up * (1.0 - gone);
  vec3 p = position;
  vUp = position.y;
  vN = normalize(normalMatrix * normal);
  p.xz = aRoot.xy + (p.xz - aRoot.xy) * (0.35 + 0.65 * k) * step(0.001, k);
  p.y = p.y * k - 0.05;
  p += normal * uLine * step(0.001, k);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`
const FRAG = /* glsl */`
uniform float uLine;
uniform vec3 uInk;
uniform vec3 uDeep;
uniform vec3 uIce;
uniform vec3 uTip;
varying vec3 vN;
varying float vUp;
void main() {
  if (uLine > 0.0) {
    gl_FragColor = vec4(uInk, 1.0);
  } else {
    // Two flat tones a facet, white at the tips, deep blue at the foot.
    float lit = step(0.15, dot(normalize(vN), normalize(vec3(0.45, 0.6, 0.65))));
    vec3 c = mix(uDeep, uIce, 0.35 + 0.65 * lit);
    c = mix(c, uDeep, 0.55 * (1.0 - smoothstep(0.0, 0.55, vUp)));
    c = mix(c, uTip, smoothstep(0.75, 1.5, vUp) * (0.5 + 0.5 * lit));
    gl_FragColor = vec4(c, 1.0);
  }
  #include <colorspace_fragment>
}
`

/** Each spike's foot, for the test: evenly spread rings, none on the caster. */
export const frostSpikes = (gap: number): Array<{ x: number; z: number; d: number; h: number; r: number; rnd: number }> => {
  // Fixed noise: the same wave every time.
  let seed = 7
  const rnd = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  const out = []
  for (let ring = 1.7; ring < FROST_REACH; ring += gap) {
    const n = Math.round((Math.PI * 2 * ring) / gap)
    for (let k = 0; k < n; k++) {
      const a = ((k + rnd() * 0.7) / n) * Math.PI * 2 + ring
      const d = ring + (rnd() - 0.5) * gap * 0.8
      out.push({ x: Math.sin(a) * d, z: Math.cos(a) * d, d, h: 0.7 + rnd() * 1.05, r: 0.17 + rnd() * 0.2, rnd: rnd() })
    }
  }
  return out
}

/** Facets of a spike. */
const SIDES = 4

const build = (gap: number): BufferGeometry => {
  const pos: number[] = []
  const nor: number[] = []
  const root: number[] = []
  for (const s of frostSpikes(gap)) {
    const out = [s.x / s.d, s.z / s.d] as const
    // It leans the way the wave runs.
    const tip = [s.x + out[0] * s.h * 0.35, s.h, s.z + out[1] * s.h * 0.35] as const
    for (let k = 0; k < SIDES; k++) {
      const at = (i: number) => {
        const a = (i / SIDES) * Math.PI * 2 + s.rnd * 6
        return [s.x + Math.cos(a) * s.r, 0, s.z + Math.sin(a) * s.r] as const
      }
      const a = at(k + 1)
      const b = at(k)
      const mid = ((k + 0.5) / SIDES) * Math.PI * 2 + s.rnd * 6
      const up = s.r / s.h
      const l = Math.hypot(1, up)
      for (const v of [a, b, tip]) {
        pos.push(...v)
        nor.push(Math.cos(mid) / l, up / l, Math.sin(mid) / l)
        root.push(s.x, s.z, s.d, s.rnd)
      }
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3))
  g.setAttribute('aRoot', new BufferAttribute(new Float32Array(root), 4))
  return g
}

/** Its ice (or, `line` m out from it, its ink), its spikes stood by `vertexShader`. */
export const frostMaterial = (vertexShader: string, line: number, uniforms: Record<string, IUniform> = {}): ShaderMaterial => new ShaderMaterial({
  uniforms: {
    ...uniforms,
    uLine: { value: line },
    uInk: { value: new Color('#10254a') },
    uDeep: { value: new Color('#3f9be8') },
    uIce: { value: new Color('#a6ecff') },
    uTip: { value: new Color('#ffffff') }
  },
  vertexShader,
  fragmentShader: FRAG,
  side: line ? BackSide : DoubleSide
})

const material = (line: number): ShaderMaterial => frostMaterial(VERT, line, { uFront: { value: 0 }, uReach: { value: FROST_REACH } })

/** A puff of the snow it throws up, flying (vx, vz) m/s: the big ones hang, the small ones fall. */
export const snow = (fx: Pick<Particles, 'emit'>, x: number, y: number, z: number, vx: number, vz: number, big: boolean): void => fx.emit({
  x, y, z, vx, vz, vy: 1 + Math.random() * 2.5,
  color: big ? '#5fb4e8' : '#d8f6ff', size: big ? 1.1 : 0.3, sizeEnd: big ? 0.3 : 0.05, life: big ? 0.4 : 0.6, gravity: big ? 0 : 5
})

export class FrostWave extends GroundWave {
  constructor() {
    super(build(sceneQuality() === 'low' ? 1.5 : 0.95), () => [material(0), material(0.035)], FROST_REACH, WAKE)
  }

  /** Snow off the crest: thicker the longer the front is. */
  protected crest(x: number, z: number, r: number, _speed: number, fx: Pick<Particles, 'emit'>): void {
    const n = (this.low ? 4 : 8) + Math.min(this.low ? 3 : 8, r * 0.6)
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2
      const [s, c] = [Math.sin(a), Math.cos(a)]
      snow(fx, x + s * r, 0.2 + Math.random() * 1.1, z + c * r, s * 6, c * 6, k % 3 === 0)
    }
  }
}
