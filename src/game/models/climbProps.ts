import { Group, Mesh, MeshBasicMaterial, Color, type BufferGeometry } from 'three'
import { bbox, rcone, rcyl, rbox, sph, topDisc, torus, tube, xform, paint, paintBy, merge } from './kit'
import { block } from './beam'
import { toonVC, glowVC, outlineMat } from './toon'
import type { Theme } from '../world/themes'
import { PlateMark, skirt } from './stageProps/plate'

/**
 * The climb's moving props (`sim/climb.ts` drives them): lifts, crusher
 * pistons, scrap balls and the warning lamps. Static meshes, three draw calls
 * at most each (toon body, outline, glow) plus a lamp whose colour the sim
 * sets every frame — the lamps are the telegraphs, so each owns its material.
 */

const DANGER_BLACK = '#1b1d24'

const assemble = (toonParts: BufferGeometry[], glowParts: BufferGeometry[], outline = 0.03): Group => {
  const root = new Group()
  if (toonParts.length) {
    const g = merge(toonParts)
    root.add(new Mesh(g, toonVC()))
    const o = new Mesh(g, outlineMat(outline))
    o.renderOrder = -1
    root.add(o)
  }
  if (glowParts.length) root.add(new Mesh(merge(glowParts), glowVC()))
  return root
}

const lampMaterial = (hex: string): MeshBasicMaterial =>
  new MeshBasicMaterial({ color: new Color(hex), toneMapped: false })

const CORNERS = [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const

export interface LiftMesh {
  root: Group
  /** Corner lamps: green at rest, amber blinking on the move. */
  lampMat: MeshBasicMaterial
  /** A vertical lift's piston, drawn from the platform down (unit length,
   *  scaled in y by the sim to reach the shaft floor); null for a shuttle. */
  column: Mesh | null
  /** Its deck's mark: brackets and arrows in the lamps' colour (`set` copies it). */
  mark: PlateMark
}

/**
 * A lift platform, its top at the group's origin: a steel deck with a
 * hazard-striped skirt, a lamp stud at each corner and its way in arrows on top. A vertical lift stands on a
 * piston; a shuttle has glowing thrusters underneath; a ferry (`raft`: the
 * water this far under its deck) stands on struts on two striped floats.
 */
export const buildLift = (theme: Theme, hw: number, hd: number, vertical: boolean, raft = 0): LiftMesh => {
  const toon: BufferGeometry[] = []
  const glowG: BufferGeometry[] = []
  toon.push(xform(paint(bbox(hw * 2, 0.34, hd * 2, 0.06), theme.pilaster), [0, -0.17, 0]))
  toon.push(xform(block(hw * 1.8, 0.26, hd * 1.8, 0.2, DANGER_BLACK, 'y'), [0, -0.42, 0]))
  toon.push(skirt(hw + 0.012, hd + 0.012, -0.3, -0.12))
  toon.push(xform(block(hw * 1.4, 0.05, hd * 1.4, 0.1, theme.crateTrim, 'Y'), [0, 0.005, 0]))
  for (const [sx, sz] of CORNERS) toon.push(xform(paint(topDisc(0.14, 0.05, 8, 0.015), DANGER_BLACK), [sx * (hw - 0.19), -0.013, sz * (hd - 0.19)]))
  if (raft) {
    // Half of each float in the water, its struts up into the deck's keel
    for (const s of [-1, 1]) {
      toon.push(xform(paint(rcyl(0.29, hd * 2, 0.02, 8, 1), theme.pipe), [s * hw * 0.62, -raft, 0], [Math.PI / 2, 0, 0]))
      for (const z of [-1, 1]) toon.push(xform(paint(rcyl(0.33, 0.42, 0.12, 8, 1), '#ffb02a'), [s * hw * 0.62, -raft, z * hd], [Math.PI / 2, 0, 0]))
      for (const z of [-0.6, 0.6]) toon.push(xform(paint(rbox(0.16, raft - 0.45, 0.16, 0.2, 2, 2), DANGER_BLACK), [s * hw * 0.62, -(raft + 0.45) / 2, z * hd]))
    }
  } else if (!vertical) {
    for (const [sx, sz] of CORNERS) {
      toon.push(xform(paint(tube(0.22, 0.32, 0.4, 8), theme.pipe), [sx * hw * 0.55, -0.7, sz * hd * 0.55]))
      glowG.push(xform(paint(sph(0.2, 8, 4), theme.accent), [sx * hw * 0.55, -0.95, sz * hd * 0.55]))
    }
  }
  const root = assemble(toon, glowG)
  const lampMat = lampMaterial('#8dff7a')
  // Lamp studs, low and flat, each in its collar
  const lampG = merge(CORNERS.map(([sx, sz]) => xform(topDisc(0.085, 0.09, 8, 0.03), [sx * (hw - 0.19), 0.005, sz * (hd - 0.19)])))
  root.add(new Mesh(lampG, lampMat))
  const mark = new PlateMark('move', hw * 1.4, hd * 1.4, '#8dff7a')
  mark.mesh.position.y = 0.035
  root.add(mark.mesh)
  let column: Mesh | null = null
  if (vertical) {
    // Unit length from y = 0 down to y = −1 under the deck.
    const g = merge(Array.from({ length: 6 }, (_, k) => xform(block(0.9, 1 / 6, 0.9, 0.24, k & 1 ? theme.pipe : theme.pilaster), [0, -(k + 0.5) / 6, 0])))
    column = new Mesh(g, toonVC())
    column.position.y = -0.5
    root.add(column)
  }
  return { root, lampMat, column, mark }
}

export interface CrusherMesh {
  root: Group
  /** The piston head; its local y = 0 is the head's underside. */
  head: Group
  /** The rod from the head up into the beam: unit length from y = 0 up,
   *  set each frame to span the gap (it telescopes). */
  rod: Mesh
  /** The warning lamp on the gantry beam. */
  lampMat: MeshBasicMaterial
}

/**
 * A piston crusher hanging from a gantry beam (the beam itself is level
 * geometry): a heavy striped head with teeth under it and the rod above it.
 * `beamY` is the beam's height over the head's rest (the group's origin is the
 * walkway floor under the head).
 */
export const buildCrusher = (theme: Theme, size: number, beamY: number): CrusherMesh => {
  const toon: BufferGeometry[] = []
  toon.push(xform(paint(bbox(size, 1.0, size, 0.16), '#3a3f4e'), [0, 0.62, 0]))
  toon.push(skirt(size / 2 + 0.012, size / 2 + 0.012, 0.4, 0.84, 0.42))
  toon.push(xform(block(size * 0.8, 0.3, size * 0.8, 0.16, theme.crateTrim, 'Y'), [0, 1.25, 0]))
  // Teeth: blunt square studs under the head, so it reads as a crusher.
  for (const [a, b] of [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    toon.push(xform(block(0.24, 0.2, 0.24, 0.05, '#3a3f4e', 'y', 2.2), [a * size * 0.3, 0.05, b * size * 0.3]))
  }
  const head = assemble(toon, [xform(paint(rcyl(0.15, 0.08, 0.03, 14, 2), '#ff3a2a'), [0, 0.62, size / 2 + 0.05], [Math.PI / 2, 0, 0])])
  const root = new Group()
  root.add(head)
  const rod = new Mesh(xform(block(0.44, 1, 0.44, 0.12, theme.pipe), [0, 0.5, 0]), toonVC())
  root.add(rod)
  const lampMat = lampMaterial('#ffb02a')
  const lamp = new Mesh(merge([xform(sph(0.24, 12, 8), [0, beamY + 0.55, 0])]), lampMat)
  root.add(lamp)
  return { root, head, rod, lampMat }
}

export interface BallMesh {
  root: Group
  /** The ball itself, spun about its axle by the sim as it rolls. */
  spin: Group
}

/** A scrap ball: a dented steel sphere with two bands and blunt spikes. */
export const buildScrapBall = (theme: Theme, r: number): BallMesh => {
  const toon: BufferGeometry[] = []
  toon.push(paint(sph(r, 16, 12), '#5d6272'))
  toon.push(xform(paint(torus(r * 1.0, r * 0.12, 6, 20), theme.hazard), [0, 0, 0]))
  toon.push(xform(paint(torus(r * 1.0, r * 0.12, 6, 20), theme.hazard), [0, 0, 0], [Math.PI / 2, 0, 0]))
  const dirs: Array<[number, number, number]> = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]
  for (const [x, y, z] of dirs) {
    const rot: [number, number, number] = y ? (y > 0 ? [0, 0, 0] : [Math.PI, 0, 0]) : x ? [0, 0, x > 0 ? -Math.PI / 2 : Math.PI / 2] : [z > 0 ? Math.PI / 2 : -Math.PI / 2, 0, 0]
    toon.push(xform(paint(rcone(r * 0.26, r * 0.06, r * 0.4), DANGER_BLACK), [x * r * 1.05, y * r * 1.05, z * r * 1.05], rot))
  }
  const spin = assemble(toon, [], 0.03)
  const root = new Group()
  root.add(spin)
  return { root, spin }
}

/**
 * An ember barrel (the blaze sector's scrap ball): a charred drum with glowing
 * seams and hot end caps, its axis along the axle it rolls about — X for a
 * lane along Z (`axleX`), else Z — so the sim spins it like the ball.
 */
export const buildEmberBarrel = (theme: Theme, r: number, axleX: boolean): BallMesh => {
  const toon: BufferGeometry[] = []
  const glowG: BufferGeometry[] = []
  const len = r * 2.1
  toon.push(paint(rcyl(r, len, r * 0.25, 18), '#3a2a26'))
  for (const s of [-0.3, 0.3]) toon.push(xform(paint(torus(r, r * 0.09, 6, 20), theme.pilaster), [0, s * len, 0], [Math.PI / 2, 0, 0]))
  for (const s of [-0.08, 0.08]) glowG.push(xform(paint(torus(r * 0.99, r * 0.05, 6, 20), '#ff7a1a'), [0, s * len, 0], [Math.PI / 2, 0, 0]))
  for (const s of [-1, 1]) glowG.push(xform(paint(rcyl(r * 0.55, 0.04, 0.01, 14), '#ffb04a'), [0, s * (len / 2 + 0.005), 0]))
  // Built along Y; laid along the axle.
  const drum = assemble(toon, glowG, 0.03)
  drum.rotation.set(axleX ? 0 : Math.PI / 2, 0, axleX ? Math.PI / 2 : 0)
  const spin = new Group()
  spin.add(drum)
  const root = new Group()
  root.add(spin)
  return { root, spin }
}

/** A lane's release lamp (under the hatch gantry): dark, amber, then red. */
export const buildLaneLamp = (): { root: Mesh; mat: MeshBasicMaterial } => {
  const mat = lampMaterial('#3a2a18')
  const root = new Mesh(sph(0.2, 12, 8), mat)
  return { root, mat }
}
