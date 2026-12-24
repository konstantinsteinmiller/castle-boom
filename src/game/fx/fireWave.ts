import { BufferAttribute, BufferGeometry } from 'three'
import { sceneQuality } from '../engine/quality'
import { FIRE, fireMaterial, firePoints } from './fireGlow'
import { GroundWave } from './groundWave'

/**
 * ─── The fire wave (all the Blaze Master sends outwards) ─────────────────────
 *
 * The frost wave's twin: a ring of fire that leaps up as the front passes and
 * burns down behind it, puff for puff what his fire wave along the floor is
 * (`fireGlow.ts`). Every puff has its place; the front lights it.
 */

/** How far a wave can run (m). */
export const FIRE_REACH = 13
/** A wave this fast or slower lights every puff; a faster one a share, or it
 *  would be a wall of light (m/s). */
const FULL = 8

const VERT = /* glsl */`
uniform float uFront;
uniform float uReach;
uniform float uWake; // how far the front runs in a puff's life
attribute vec4 aLife; // its distance out, three randoms 0..1
void main() {
  float age = (uFront - aLife.x) / uWake;
  if (aLife.x > uReach || aLife.w * uWake > ${(FULL * FIRE.life).toFixed(3)}) age = -1.0;
  vec3 p = position;
  p.y = ${FIRE.y.toFixed(2)} + ${FIRE.ySpread.toFixed(2)} * aLife.y + (${FIRE.rise.toFixed(1)} + ${FIRE.riseSpread.toFixed(1)} * aLife.z) * ${FIRE.life.toFixed(2)} * age;
  puff(modelViewMatrix * vec4(p, 1.0), mix(${FIRE.size.toFixed(2)}, ${FIRE.sizeEnd.toFixed(2)}, age), age);
}
`

/** Every puff's place, `per` a square metre: evenly thick at any distance. */
export const fireFeet = (per: number): Array<{ x: number; z: number; d: number }> => {
  // Fixed noise: the same wave every time.
  let seed = 11
  const rnd = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  const n = Math.round(Math.PI * FIRE_REACH * FIRE_REACH * per)
  return Array.from({ length: n }, (_, k) => {
    // A sunflower's spacing, shaken: no gaps, no pattern.
    const d = Math.min(FIRE_REACH, FIRE_REACH * Math.sqrt((k + 0.5) / n) + (rnd() - 0.5) * 0.3)
    const a = k * 2.39996 + rnd() * 0.4 / Math.max(0.3, d)
    return { x: Math.sin(a) * d, z: Math.cos(a) * d, d: Math.abs(d) }
  })
}

const build = (per: number): BufferGeometry => {
  const feet = fireFeet(per)
  const pos = new Float32Array(feet.length * 3)
  const life = new Float32Array(feet.length * 4)
  let seed = 23
  const rnd = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  feet.forEach((f, i) => {
    pos.set([f.x, 0, f.z], i * 3)
    life.set([f.d, rnd(), rnd(), rnd()], i * 4)
  })
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(pos, 3))
  g.setAttribute('aLife', new BufferAttribute(life, 4))
  return g
}

export class FireWave extends GroundWave {
  constructor() {
    super(build(sceneQuality() === 'low' ? 5 : 11), () => [
      fireMaterial(VERT, { uFront: { value: 0 }, uReach: { value: FIRE_REACH }, uWake: { value: 1 } })
    ], FIRE_REACH, 0, firePoints)
  }

  protected crest(): void { /* the puffs are all there is */ }
}
