import { BufferAttribute, BufferGeometry, Color, Group, Mesh, ShaderMaterial, UniformsLib, type IUniform } from 'three'
import { TELL_GLSL } from '../../fx/floorTell'
import { CELL } from '../../world/levelGen'
import { merge, paint, rbox, xform } from '../kit'
import { glowVC, outlineMat, toonVC } from '../toon'

/**
 * Glacier Run's slide puzzle (`sim/stages/slideIce.ts`): its floor and its
 * blocks. The level's own ice is a pale sheet with a glint; this one is
 * deep-blue glass laid in framed plates, each with four arrow heads, one to a
 * side: "from here it goes that way until something stops you".
 *
 * The plates ARE the floor there (`climbMesh.ts` lays none under them), so
 * nothing lies in their plane. All plates are one mesh, all blocks another.
 */

const VERT = /* glsl */`
#include <common>
#include <fog_pars_vertex>
attribute vec2 cell;
varying vec2 vP;
varying vec2 vW;
void main() {
  vP = cell;
  vW = position.xz;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`
const FRAG = /* glsl */`
#include <common>
#include <fog_pars_fragment>
uniform float uTime;
varying vec2 vP; // metres from the plate's middle
varying vec2 vW; // metres over the rink
${TELL_GLSL}
const vec3 DEEP = vec3(0.010, 0.115, 0.330);
const vec3 GLASS = vec3(0.022, 0.300, 0.640);
const vec3 RIM = vec3(0.330, 0.800, 1.000);
const vec3 SHINE = vec3(0.500, 0.880, 1.000);
void main() {
  vec2 a = abs(vP);
  float e = max(a.x, a.y);                    // 0 in the middle .. half at the seam
  float d = ${(CELL / 2).toFixed(2)} - e;                     // how far in from the seam
  float px = max(max(fwidth(vP.x), fwidth(vP.y)), 0.0005) * 0.7;
  vec3 c = mix(GLASS, DEEP, smoothstep(0.1, 1.5, e));
  // Two bands of light deep in the glass, one sheen that wanders over the rink
  float s = vP.x + vP.y * 0.8;
  float inner = tellCover(0.34 - d, px);
  float band = tellCover(abs(s - 0.55) - 0.16, px * 1.4) + tellCover(abs(s - 0.95) - 0.05, px * 1.4);
  c = mix(c, SHINE, 0.30 * band * inner);
  float w = fract((vW.x + vW.y * 0.6) / 26.0 - uTime * 0.05);
  c = mix(c, SHINE, 0.22 * smoothstep(0.07, 0.0, abs(w - 0.5)) * inner);
  // One arrow head to each side
  bool alongX = a.x > a.y;
  vec2 q = alongX ? vec2(a.x, a.y) : vec2(a.y, a.x);
  float head = max(abs(q.x + q.y * 0.9 - 1.04) - 0.075, q.y - 0.30) * 0.75;
  c = mix(c, TELL_INK, tellCover(head - 0.035, px) * 0.75);
  c = mix(c, RIM, tellCover(head, px));
  // The frame, and the ink seam between the plates
  float frame = max(d - 0.24, 0.10 - d);
  c = mix(c, RIM, tellCover(frame, px) * 0.92);
  c = mix(c, TELL_INK, tellCover(d - 0.07, px) * 0.85);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`

export interface SlidePlates { mesh: Mesh<BufferGeometry, ShaderMaterial>; tick(time: number): void }

/** The plates over `cells` (their corners' x, z, and the floor's y), one mesh. */
export const buildSlidePlates = (cells: ReadonlyArray<{ x0: number; z0: number; y: number }>): SlidePlates => {
  const pos = new Float32Array(cells.length * 12)
  const cell = new Float32Array(cells.length * 8)
  const nor = new Float32Array(cells.length * 12)
  const idx = new Uint16Array(cells.length * 6)
  const h = CELL / 2
  cells.forEach((c, n) => {
    ;([[0, 0], [0, 1], [1, 1], [1, 0]] as const).forEach(([u, v], m) => {
      pos.set([c.x0 + u * CELL, c.y, c.z0 + v * CELL], n * 12 + m * 3)
      nor.set([0, 1, 0], n * 12 + m * 3)
      cell.set([u * CELL - h, v * CELL - h], n * 8 + m * 2)
    })
    idx.set([0, 1, 2, 0, 2, 3].map(k => k + n * 4), n * 6)
  })
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(pos, 3))
  g.setAttribute('normal', new BufferAttribute(nor, 3))
  g.setAttribute('cell', new BufferAttribute(cell, 2))
  g.setIndex(new BufferAttribute(idx, 1))
  const u: Record<string, IUniform> = {
    ...UniformsLib.fog,
    fogColor: { value: new Color() }, fogNear: { value: 1 }, fogFar: { value: 2000 }, fogDensity: { value: 0 },
    uTime: { value: 0 }
  }
  const mesh = new Mesh(g, new ShaderMaterial({ uniforms: u, vertexShader: VERT, fragmentShader: FRAG, toneMapped: false, fog: true }))
  mesh.name = 'slidePlates'
  return { mesh, tick: time => { u.uTime!.value = time % 1000 } }
}

/** A block of the puzzle: chest high, so the rink can be read over it. */
export const BLOCK_H = 1.15
/** Half its width (m): it all but fills its cell. */
export const BLOCK_HALF = 1.3

/** Every block of a rink, one toon mesh with its ink line and its glints. */
export const buildSlideBlocks = (at: ReadonlyArray<{ x: number; y: number; z: number }>): Group => {
  const root = new Group()
  root.name = 'slideBlocks'
  if (!at.length) return root
  const W = BLOCK_HALF * 2
  const toon: BufferGeometry[] = []
  const glow: BufferGeometry[] = []
  at.forEach((p, n) => {
    const yaw = (n % 4) * Math.PI / 2
    // Sunk a little, so no face lies in the plates' plane.
    toon.push(xform(paint(rbox(W, BLOCK_H + 0.1, W, 0.16, 5, 3), '#8fd6f7'), [p.x, p.y + BLOCK_H / 2 - 0.05, p.z]))
    // Its cap of snow, wider than the block.
    toon.push(xform(paint(rbox(W + 0.12, 0.34, W + 0.12, 0.45, 5, 3), '#f7fcff'), [p.x, p.y + BLOCK_H, p.z]))
    toon.push(xform(paint(rbox(0.9, 0.3, 0.7, 0.5, 5, 3), '#ffffff'), [p.x + Math.cos(yaw) * 0.5, p.y + BLOCK_H + 0.2, p.z + Math.sin(yaw) * 0.5], [0, yaw, 0]))
    // A streak of light on each side.
    for (let k = 0; k < 4; k++) {
      const r = k * Math.PI / 2
      glow.push(xform(paint(rbox(0.1, 0.55, 0.04, 0.5, 3, 2), '#e9fbff'), [p.x + Math.sin(r) * (BLOCK_HALF + 0.005) + Math.cos(r) * 0.75, p.y + 0.48, p.z + Math.cos(r) * (BLOCK_HALF + 0.005) - Math.sin(r) * 0.75], [0, r, 0.32]))
    }
  })
  const g = merge(toon)
  root.add(new Mesh(g, toonVC()))
  const o = new Mesh(g, outlineMat(0.035))
  o.renderOrder = -1
  root.add(o)
  root.add(new Mesh(merge(glow), glowVC()))
  return root
}
