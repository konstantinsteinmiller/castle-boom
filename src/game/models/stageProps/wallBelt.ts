import { BoxGeometry, BufferAttribute, BufferGeometry, Color, Mesh, ShaderMaterial, UniformsLib, Vector2, type IUniform } from 'three'
import { TELL_GLSL } from '../../fx/floorTell'
import type { WallBelt } from '../../world/levelGen'
import { WALL_BELT_OFF, WALL_BELT_TOP, WALL_BELT_W, runLines, type RunLine } from '../../world/wallBelts'
import { bbox, bcyl, merge, openPost, paint, stripUv, xform } from '../kit'

/**
 * A conveyor along a wall (#259, `sim/stages/wallBelts.ts`). Its frame and its
 * hatches are part of the room's own mesh (`climbMesh.ts`): no draw of their
 * own. The hatches are closed: a frame on the wall and a strip curtain the
 * loads poke through, no hole, so nothing behind the wall is ever drawn for it.
 */

const YELLOW = '#e0a21a'
const DARK = '#2a2d36'
const STEEL = '#6b7389'
const IRON = '#3a3f4a'
/** Each hatch's opening (m). */
const HATCH_W = 1.16
const HATCH_H = 1.04
/** Legs this far apart, about (m). */
const LEG_EVERY = 3

/** A closed hatch on a wall, at the belt's height: local +z into the room, the
 *  wall's plane at z = 0, the floor at y = 0. */
const hatchParts = (): BufferGeometry[] => {
  const y = WALL_BELT_TOP - 0.06 + HATCH_H / 2
  const w = HATCH_W / 2 + 0.09
  const out: BufferGeometry[] = [
    // Its frame, half in the wall: striped lintel, two posts
    ...[-1, 1].map(s => xform(paint(bbox(0.18, HATCH_H + 0.14, 0.4, 0.04), YELLOW), [s * w, y + 0.04, 0])),
    xform(paint(bbox(HATCH_W + 0.5, 0.26, 0.46, 0.05), IRON), [0, y + HATCH_H / 2 + 0.16, 0]),
    ...[-0.42, 0, 0.42].map(x => xform(paint(bbox(0.2, 0.14, 0.05, 0.015), YELLOW), [x, y + HATCH_H / 2 + 0.16, 0.24]))
  ]
  // The curtain: overlapping rubber strips, the outer ones a hand further out
  for (let q = 0; q < 5; q++) {
    out.push(xform(paint(stripUv(new BoxGeometry(HATCH_W / 5 + 0.03, HATCH_H + 0.04, 0.04)), q % 2 ? '#12151c' : '#20242e'), [(q - 2) * HATCH_W / 5, y, 0.07 + (q % 2) * 0.05]))
  }
  return out
}

/** The standing parts of one run, in the map's own metres: `last`: the belt's last one. */
export const wallBeltFrame = (b: WallBelt, l: RunLine, last: boolean): BufferGeometry[] => {
  const { run, dx, dz, len } = l
  // Local +x along the run, +z the way (dz, −dx) turned: its right
  const yaw = Math.atan2(-dz, dx)
  const parts: BufferGeometry[] = []
  const short = last && !!b.out
  const end = short ? len - 0.12 : len
  for (const s of [-1, 1]) parts.push(xform(paint(bbox(end, 0.2, 0.1, 0.03), STEEL), [end / 2, WALL_BELT_TOP - 0.05, s * (WALL_BELT_W / 2 + 0.05)]))
  // The belt's way back under it, dark
  parts.push(xform(paint(stripUv(new BoxGeometry(end, 0.16, WALL_BELT_W)), '#171a22'), [end / 2, WALL_BELT_TOP - 0.22, 0]))
  const n = Math.max(2, Math.round(len / LEG_EVERY))
  for (let k = 0; k < n; k++) {
    const x = (k + 0.5) * len / n
    for (const s of [-1, 1]) parts.push(xform(paint(openPost(0.11, WALL_BELT_TOP - 0.1, 0.11), DARK), [x, (WALL_BELT_TOP - 0.1) / 2, s * (WALL_BELT_W / 2 + 0.03)]))
    parts.push(xform(paint(openPost(0.07, WALL_BELT_W, 0.07), DARK), [x, 0.26, 0], [Math.PI / 2, 0, 0]))
  }
  if (short) {
    // The end: a striped stop, and the ram's box that pushes the loads aside
    parts.push(xform(paint(bbox(0.2, 0.42, WALL_BELT_W + 0.24, 0.05), YELLOW), [len, WALL_BELT_TOP + 0.02, 0]))
    parts.push(xform(paint(bcyl(0.09, 0.34, 0.03, 8), STEEL), [len - 0.42, WALL_BELT_TOP + 0.02, sideOf(b, l) * -(WALL_BELT_W / 2 + 0.2)], [Math.PI / 2, 0, 0]))
  }
  const placed = parts.map(g => xform(g, [run.x0, b.y, run.z0], [0, yaw, 0]))
  const hatch = (x: number, z: number, nx: number, nz: number): void => {
    placed.push(...hatchParts().map(g => xform(g, [x, b.y, z], [0, Math.atan2(nx, nz), 0])))
  }
  hatch(run.x0, run.z0, dx, dz)
  if (!short) hatch(run.x1, run.z1, -dx, -dz)
  else hatch(run.x1 - dx * 0.42 + b.wall[0] * WALL_BELT_OFF, run.z1 - dz * 0.42 + b.wall[1] * WALL_BELT_OFF, -b.wall[0], -b.wall[1])
  return placed
}

/** Which side of the run its wall is on: +1 to its local +z. */
const sideOf = (b: WallBelt, l: RunLine): number => Math.sign(b.wall[0] * -l.dz + b.wall[1] * l.dx) || 1

const VERT = /* glsl */`
#include <common>
#include <fog_pars_vertex>
attribute vec2 lay;
varying vec2 vLay;
void main() {
  vLay = lay;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`
const FRAG = /* glsl */`
#include <common>
#include <fog_pars_fragment>
uniform vec2 uRun;       // metres run (x)
varying vec2 vLay;       // along the belt, across it (m)
${TELL_GLSL}
void main() {
  float py = max(max(abs(dFdx(vLay.x)), abs(dFdy(vLay.x))), 0.0005) * 0.7;
  float px = max(max(abs(dFdx(vLay.y)), abs(dFdy(vLay.y))), 0.0005) * 0.7;
  float s = vLay.x - uRun.x;
  float x = abs(vLay.y);
  // Ribs, gone where they are finer than a pixel; a pale seam every load's length
  float rib = abs(fract(s / 0.375) - 0.5) * 0.375;
  vec3 c = mix(vec3(0.030, 0.034, 0.055), vec3(0.075, 0.084, 0.125), mix(0.5, tellCover(rib - 0.07, py), clamp(1.6 - py * 14.0, 0.0, 1.0)));
  float seam = abs(fract((s + x * 0.5) / 1.5) - 0.5) * 1.5 - 0.045;
  c = mix(c, vec3(0.46, 0.33, 0.10), tellCover(seam, max(px, py)) * 0.75);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`

let mat: ShaderMaterial | null = null
/** Metres every belt has run (they all run alike). */
export const wallBeltRun = new Vector2()

const material = (): ShaderMaterial => {
  const u: Record<string, IUniform> = {
    ...UniformsLib.fog,
    fogColor: { value: new Color() }, fogNear: { value: 1 }, fogFar: { value: 2000 }, fogDensity: { value: 0 },
    uRun: { value: wallBeltRun }
  }
  return (mat ??= new ShaderMaterial({ uniforms: u, vertexShader: VERT, fragmentShader: FRAG, toneMapped: false, fog: true }))
}

/** One run's belt: a strip of rubber between the rails, one draw. */
export const buildWallBeltTop = (b: WallBelt, l: RunLine, last: boolean): Mesh => {
  const { run, dx, dz } = l
  const len = last && b.out ? l.len - 0.1 : l.len
  const h = WALL_BELT_W / 2
  const pos: number[] = []
  const lay: number[] = []
  for (const [u, v] of [[0, -1], [0, 1], [1, 1], [1, -1]] as const) {
    pos.push(run.x0 + dx * u * len - dz * v * h, b.y + WALL_BELT_TOP, run.z0 + dz * u * len + dx * v * h)
    lay.push(l.s0 + u * len, v * h)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('normal', new BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3))
  g.setAttribute('lay', new BufferAttribute(new Float32Array(lay), 2))
  g.setIndex([0, 1, 2, 0, 2, 3])
  const m = new Mesh(g, material())
  m.name = 'wallBelt'
  return m
}

/** A supply crate on the belt (origin: its foot). */
export const beltCrate = (): BufferGeometry => merge([
  xform(paint(bbox(0.8, 0.66, 0.8, 0.07), '#c98a4a'), [0, 0.35, 0]),
  xform(paint(bbox(0.86, 0.12, 0.86, 0.04), '#6b4a2c'), [0, 0.12, 0]),
  xform(paint(bbox(0.86, 0.12, 0.86, 0.04), '#6b4a2c'), [0, 0.6, 0]),
  xform(paint(bbox(0.2, 0.3, 0.88, 0.03), '#ffc93a'), [0, 0.36, 0]),
  xform(paint(bbox(0.88, 0.3, 0.2, 0.03), '#ffc93a'), [0, 0.36, 0])
])

/** A heap of scrap: a gear, a pipe, a plate, a dented box (origin: its foot). */
export const beltScrap = (): BufferGeometry => merge([
  xform(paint(bbox(0.56, 0.34, 0.5, 0.06), '#8b5a44'), [-0.12, 0.17, 0.08], [0.08, 0.5, 0.1]),
  xform(paint(bcyl(0.3, 0.12, 0.03, 8), '#8c96a8'), [0.17, 0.42, -0.02], [0.9, 0.3, 0.2]),
  xform(paint(bcyl(0.09, 0.86, 0.02, 6), '#4f8f94'), [0.05, 0.3, 0.27], [0.1, 0.4, 1.35]),
  xform(paint(bbox(0.5, 0.05, 0.42, 0.02), '#5a6278'), [0.22, 0.14, -0.24], [0.35, 0.8, 0.25]),
  xform(paint(bbox(0.22, 0.2, 0.22, 0.04), '#c43a2a'), [-0.24, 0.44, -0.1], [0.5, 0.2, 0.5])
])
