import { BufferAttribute, BufferGeometry, Color, type Points, type ShaderMaterial } from 'three'
import { FIRE, fireMaterial, firePoints } from './fireGlow'

/**
 * ─── A ball of fire in flight ────────────────────────────────────────────────
 *
 * The Blaze Master's shots: the fire of his wave (`fireGlow.ts`) burning in the
 * air. Its puffs are lit at the ball and left behind as it flies, rising and
 * shrinking, so it is a yellow heart with an orange tail; each is lit again
 * when it has gone out. One geometry and one material for all of them.
 */

/** Puffs a ball, how wide they start round its middle, and how far one falls
 *  behind in its life (m, for a ball of size 1). */
const PUFFS = 24
const WIDE = 0.2
const TAIL = 2.1
/** So many puffs lie over each other in a ball that light alone would add up
 *  to white (#232) on anything but a dark floor. So they hide most of what is
 *  behind them, and show the wave's colours themselves: lit yellow, out orange. */
const HOT = '#ffa22a'
const COOL = '#ff5412'
const COVER = 0.68

const VERT = /* glsl */`
uniform float uTime;
attribute vec2 aLife; // when it is lit, a random 0..1
void main() {
  float size = length(modelMatrix[1].xyz);
  float turn = uTime / ${FIRE.life.toFixed(2)} + aLife.x;
  float age = fract(turn);
  vec4 at = modelMatrix * vec4(position, 1.0);
  at.xyz -= normalize(modelMatrix[2].xyz) * ${TAIL.toFixed(2)} * size * age * (0.7 + 0.3 * aLife.y);
  at.y += (0.35 + 0.65 * aLife.y) * 0.8 * size * age;
  puff(viewMatrix * at, mix(${(FIRE.size * 0.85).toFixed(2)}, ${FIRE.sizeEnd.toFixed(2)}, age) * size, age);
}
`

let geo: BufferGeometry | null = null
let mat: ShaderMaterial | null = null

export const buildFlameShot = (): Points => {
  if (!geo) {
    const pos = new Float32Array(PUFFS * 3)
    const life = new Float32Array(PUFFS * 2)
    let seed = 5
    const rnd = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
    for (let k = 0; k < PUFFS; k++) {
      const a = rnd() * Math.PI * 2
      const r = Math.sqrt(rnd()) * WIDE
      pos.set([Math.cos(a) * r, Math.sin(a) * r, (rnd() - 0.5) * WIDE], k * 3)
      life.set([k / PUFFS, rnd()], k * 2)
    }
    geo = new BufferGeometry()
    geo.setAttribute('position', new BufferAttribute(pos, 3))
    geo.setAttribute('aLife', new BufferAttribute(life, 2))
  }
  mat ??= fireMaterial(VERT, { uTime: { value: 0 }, uColor: { value: new Color(COOL) }, uHot: { value: new Color(HOT) }, uCover: { value: COVER } })
  return firePoints(geo, mat)
}

/** Every flame burns on one clock (s). */
export const tickFlameShot = (time: number): void => {
  if (mat) mat.uniforms.uTime!.value = time
}
