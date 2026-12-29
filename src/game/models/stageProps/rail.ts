import { Box3, Group, Mesh, MeshBasicMaterial, Color, Sphere, type BufferGeometry } from 'three'
import { bcyl, topDisc, rcyl, rbox, sph, torus, xform, paint, paintBy, merge, plate } from '../kit'
import { beamAlong, block, cutSection, stations, thinCourse, type Corner, type P3 } from '../beam'
import { indexRuns, type IndexRuns } from '../../world/indexRuns'
import { toonVC, glowVC, outlineMat } from '../toon'
import type { Theme } from '../../world/themes'
import { PlateMark, skirt } from './plate'

/**
 * The volt stage's props (`sim/stages/rail.ts`, `sim/stages/shock.ts` drive
 * them): the maglev rail, its cart and the electrified floor panels. Cheap
 * on purpose — the whole rail is one merged toon mesh (beams and pylons) and
 * one glow mesh (the live strips, flickered by the sim through its one
 * material), the cart three draw calls and a lamp, a panel a plate and its
 * grid. The sparks are the particle pool's (`fx/particles.ts`).
 */

const DANGER_YELLOW = '#ffc21a'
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

/** A stretch of the track shown or not by itself: its sphere and the points of the course in it. */
export interface RailPiece { x: number; y: number; z: number; r: number; pts: P3[] }

export interface RailMesh {
  root: Group
  /** The live strips along the beam: the sim flickers its colour. */
  stripMat: MeshBasicMaterial
  pieces: RailPiece[]
  /** Draw the pieces `on` and, of those, the cartoon line of the ones `ink`. */
  show(on: (n: number) => boolean, ink: (n: number) => boolean): void
}

/** Pylons stand under the beam about this far apart (m). */
const PYLON_EVERY = 9
/** No pylon this near (m) to a stretch of track under it: the cart's half
 *  width, the pylon's own, and the way between two samples of the course. */
const PYLON_CLEAR = 2.6
/** The beam leaves out points of the course nearer than this to its line (m). */
const COURSE_TOL = 0.09
/** The track is shown and hidden in pieces about this long (m). */
const PIECE = 24

/**
 * The rail along `points` (the cart's floor at each point): a beam just
 * under the deck with two live strips along its top, on pylons down to
 * `bottomAt(x, z)` (a floor under it, or the pit's bottom) where that is
 * more than a metre down. Where the track crosses over itself no pylon stands
 * in the lower stretch's way: it moves on to the next free spot.
 *
 * All straight lines and cut corners (owner, 2026-12-29: 57,000 triangles for
 * the maglev track, now about 5,000), and drawn in pieces: only those in view.
 */
export const buildRail = (theme: Theme, points: ReadonlyArray<P3>, bottomAt: (x: number, z: number) => number, mine = false): RailMesh => {
  const st = stations(thinCourse(points, COURSE_TOL))
  const end = st[st.length - 1]?.s ?? 0
  const count = Math.max(1, Math.round(end / PIECE))
  /** The piece a point `s` m along belongs to. */
  const pieceAt = (s: number): number => Math.min(count - 1, Math.floor(s / Math.max(1e-6, end) * count))
  const body: BufferGeometry[][] = Array.from({ length: count }, () => [])
  const line: BufferGeometry[][] = Array.from({ length: count }, () => [])
  const live: BufferGeometry[][] = Array.from({ length: count }, () => [])
  const pts: P3[][] = Array.from({ length: count }, () => [])

  // The beam and its strips: a piece ends at a point both it and the next have
  const beam = cutSection(0.62, 0.34, 0.09, -0.62)
  const strip = (u: number): Corner[] => [[u - 0.05, -0.46, -1, 0], [u - 0.05, -0.395, -1, 0], [u - 0.05, -0.395, 0, 1], [u + 0.05, -0.395, 0, 1], [u + 0.05, -0.395, 1, 0], [u + 0.05, -0.46, 1, 0]]
  for (let from = 0; from < st.length - 1;) {
    const n = pieceAt((st[from]!.s + st[from + 1]!.s) / 2)
    let to = from + 1
    while (to < st.length - 1 && pieceAt((st[to]!.s + st[to + 1]!.s) / 2) === n) to++
    const g = beamAlong(st, from, to, beam, theme.pilaster)
    body[n]!.push(g)
    line[n]!.push(g)
    for (const u of [-0.24, 0.24]) live[n]!.push(beamAlong(st, from, to, strip(u), theme.accent, true))
    from = to
  }

  // The Deep Mine's track (#111): wooden sleepers under two steel rails.
  let tie = 0
  let run = PYLON_EVERY / 2
  let s = 0
  for (let n = 1; n < points.length; n++) {
    const a = points[n - 1]!
    const c = points[n]!
    const dx = c.x - a.x
    const dy = c.y - a.y
    const dz = c.z - a.z
    const h = Math.hypot(dx, dz)
    const len = Math.hypot(h, dy)
    if (len < 1e-4) continue
    s += len
    const piece = pieceAt(s - len / 2)
    pts[piece]!.push(a, { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2, z: (a.z + c.z) / 2 }, c)
    if (mine) {
      const rot: [number, number, number] = [0, Math.atan2(-dz, dx), Math.atan2(dy, h)]
      for (tie += len; tie >= MINE_TIE_EVERY; tie -= MINE_TIE_EVERY) {
        const k = Math.max(0, Math.min(1, 1 - (tie - MINE_TIE_EVERY) / len))
        body[piece]!.push(plate(0.24, 0.14, 1.9, MINE_WOOD, [a.x + dx * k, a.y + dy * k - 0.42, a.z + dz * k], 'xXyYzZ', rot))
      }
    }
    run += len
    if (run >= PYLON_EVERY && !points.some(q => q.y < c.y - 2 && Math.hypot(q.x - c.x, q.z - c.z) < PYLON_CLEAR)) {
      run = 0
      const foot = bottomAt(c.x, c.z)
      const top = c.y - 0.75
      if (top - foot > 1) {
        const hgt = top - foot
        const post = xform(block(0.46, hgt, 0.46, 0.11, theme.pipe), [c.x, foot + hgt / 2, c.z])
        const cap = xform(block(0.9, 0.3, 0.9, 0.14, DANGER_BLACK, 'yY'), [c.x, top, c.z])
        body[piece]!.push(post, cap)
        for (const [sx, sz] of [[0, 1], [1, 0], [0, -1], [-1, 0]] as const) body[piece]!.push(plate(0.36, 0.11, 0.02, DANGER_YELLOW, [c.x + sx * 0.46, top, c.z + sz * 0.46], 'Z', [0, Math.atan2(sx, sz), 0]))
        line[piece]!.push(post, cap)
      }
    }
  }

  const root = new Group()
  const stripMat = new MeshBasicMaterial({ color: new Color(theme.accent), toneMapped: false })
  const pieces = body.map((gs, n): RailPiece => {
    const b = new Box3()
    for (const g of gs) { g.computeBoundingBox(); b.union(g.boundingBox!) }
    const ball = b.getBoundingSphere(new Sphere())
    return { x: ball.center.x, y: ball.center.y, z: ball.center.z, r: b.isEmpty() ? 0 : ball.radius, pts: pts[n]! }
  })
  const all = (list: BufferGeometry[][]): IndexRuns | null => indexRuns(list.map(gs => (gs.length ? merge(gs) : null)))
  const [toon, hull, glow] = [all(body), all(line), all(live)]
  if (toon) root.add(new Mesh(toon.geo, toonVC()))
  if (hull) {
    const o = new Mesh(hull.geo, outlineMat(0.025))
    o.renderOrder = -1
    root.add(o)
  }
  if (glow) root.add(new Mesh(glow.geo, stripMat))
  return {
    root, stripMat, pieces,
    show(on, ink) {
      toon?.show(on)
      glow?.show(on)
      hull?.show(n => on(n) && ink(n))
    }
  }
}

/** Sleepers under the mine track: one every this many metres, in old wood. */
const MINE_TIE_EVERY = 1.2
const MINE_WOOD = '#6b4a2b'
const MINE_IRON = '#59606e'
const MINE_RUST = '#9a5a2a'

export interface CartMesh {
  root: Group
  /** The magnet pads under the deck: bright while it rides. */
  padMat: MeshBasicMaterial
  /** Its walls' inner faces (m off the middle: across, along) and outer ones. */
  inner: readonly [number, number]
  side: number
  end: number
  /** The gates at its back and its front: 0 down in the deck .. 1 up. */
  setGates(back: number, front: number): void
  /** A quadcopter's four rotors (spun by the ride), none on a cart. */
  rotors?: Group[]
}

/** A gate goes this far down: its rim just under the deck (m). */
const GATE_DROP = 0.74

/** A cart's two gates, across its back (+Z) and its front: a panel between the
 *  side walls, ribs and a rim on it. `at`: their middle, `h`: over the deck. */
const addGates = (root: Group, w: number, h: number, at: number, panel: string, rim: string): CartMesh['setGates'] => {
  const g = merge([
    xform(paint(rbox(w, h - 0.06, 0.12, 0.2, 8, 4), panel), [0, h / 2 - 0.04, 0]),
    xform(paint(rbox(w - 0.04, 0.1, 0.18, 0.4, 8, 4), rim), [0, h - 0.05, 0]),
    ...[-0.5, 0, 0.5].map(x => xform(paint(rbox(0.12, h - 0.16, 0.17, 0.3, 4, 4), rim), [x * w * 0.6, h / 2 - 0.06, 0]))
  ])
  const ink = outlineMat(0.025)
  const gates = [at, -at].map(z => {
    const m = new Mesh(g, toonVC())
    const o = new Mesh(g, ink)
    o.renderOrder = -1
    m.add(o)
    m.position.z = z
    root.add(m)
    return m
  })
  return (back, front) => [back, front].forEach((k, n) => {
    // (Down in the floor nothing of it shows)
    gates[n]!.visible = k > 0
    gates[n]!.position.y = k > 0 ? -GATE_DROP * (1 - k * k * (3 - 2 * k)) : 0
  })
}

/** The quadcopter's landing skids: their soles this far under its deck top
 *  (m). At rest it stands on them, its deck a step over the floor
 *  (`sim/stages/rail.ts` REST_LIFT). */
export const QUAD_SKID = 0.45
/** Its rotors' height over the deck top (m): up on their motor posts, clear
 *  of the floor it rests on. */
export const QUAD_ROTOR_Y = 0.32

/**
 * The Rotor Run's ride: a cargo quadcopter, its deck top at the group's
 * origin (the cart's footprint, so the ride carries Flux the same way),
 * facing −Z: a railed deck on four arms, a rotor in a ring up on a motor
 * post at each corner, two landing skids under it (it rests on them in its
 * slot; its rotors used to sit under the boarding island's floor), running
 * lights (the "pads": bright while it flies).
 */
export const buildQuadcopter = (theme: Theme): CartMesh => {
  const { toon, glow: glowG } = quadcopterParts(theme)
  const rotors: Group[] = []
  const root = new Group()
  const body = assemble(toon, glowG)
  root.add(body)
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    const g = new Group()
    g.position.set(sx * 2.05, QUAD_ROTOR_Y + 0.02, sz * 2.05)
    const blade = merge([
      xform(paint(rbox(1.3, 0.03, 0.16, 0.5, 6, 2), '#e8ecf4'), [0, 0, 0]),
      xform(paint(rbox(0.16, 0.03, 1.3, 0.5, 6, 2), '#e8ecf4'), [0, 0, 0]),
      xform(paint(rcyl(0.1, 0.12, 0.03, 10), DANGER_YELLOW), [0, 0, 0])
    ])
    g.add(new Mesh(blade, toonVC()))
    rotors.push(g)
    root.add(g)
  }
  const padMat = new MeshBasicMaterial({ color: new Color(theme.pipe), toneMapped: false })
  // The running lights: along the deck's sides, under its rim.
  const pads = merge([-1, 1].map(sx => xform(rbox(0.08, 0.08, 1.7, 0.5, 8, 4), [sx * 1.26, -0.13, 0])))
  root.add(new Mesh(pads, padMat))
  return { root, padMat, rotors, inner: [1.14, 1.16], side: 1.26, end: 1.32, setGates: addGates(root, 2.3, 0.5, 1.23, theme.pilaster, DANGER_YELLOW) }
}

/** The quadcopter's body, one geometry per part (`tests/game/rotorRun.test.ts`
 *  checks them for coplanar faces): the merged toon and glow of its frame. */
export const quadcopterParts = (theme: Theme): { toon: BufferGeometry[]; glow: BufferGeometry[] } => {
  const toon: BufferGeometry[] = []
  const glowG: BufferGeometry[] = []
  toon.push(xform(paint(rbox(2.5, 0.2, 2.6, 0.2), DANGER_BLACK), [0, -0.12, 0]))
  toon.push(skirt(1.262, 1.312, -0.18, -0.06))
  toon.push(xform(paint(rbox(2.2, 0.05, 2.3, 0.2), '#2a2d3e'), [0, 0.0, 0]))
  for (const sx of [-1, 1]) toon.push(xform(paint(rbox(0.12, 0.5, 2.5, 0.3), theme.pilaster), [sx * 1.2, 0.25, 0]))
  // The cargo pod between the skids, clear of the floor.
  toon.push(xform(paint(rbox(0.9, 0.16, 0.8, 0.3), theme.pilaster), [0, -0.27, 0]))
  // The skids: a tube each side on two struts set up into the deck.
  for (const sx of [-0.85, 0.85]) {
    toon.push(xform(paint(rcyl(0.055, 2.3, 0.02, 8), DANGER_BLACK), [sx, -QUAD_SKID + 0.055, 0], [Math.PI / 2, 0, 0]))
    for (const sz of [-0.7, 0.7]) toon.push(xform(paint(rcyl(0.04, 0.36, 0.01, 6), theme.pilaster), [sx, -0.24, sz]))
  }
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    toon.push(xform(paint(rbox(1.1, 0.12, 0.16, 0.3), theme.pilaster), [sx * 1.55, -0.12, sz * 1.55], [0, sx * sz > 0 ? -Math.PI / 4 : Math.PI / 4, 0]))
    // The motor post up from the arm's end to the rotor's ring.
    toon.push(xform(paint(rcyl(0.11, QUAD_ROTOR_Y + 0.14, 0.03, 10), theme.pilaster), [sx * 2.05, (QUAD_ROTOR_Y - 0.18) / 2 + 0.02, sz * 2.05]))
    toon.push(xform(paint(torus(0.75, 0.08, 6, 24), DANGER_BLACK), [sx * 2.05, QUAD_ROTOR_Y - 0.03, sz * 2.05], [Math.PI / 2, 0, 0]))
    glowG.push(xform(paint(sph(0.1, 8, 6), sz < 0 ? '#ff4a4a' : '#5dff8a'), [sx * 2.05, QUAD_ROTOR_Y + 0.07, sz * 2.05 + sz * 0.78]))
  }
  return { toon, glow: glowG }
}

/**
 * The maglev cart, its deck top at the group's origin, facing −Z (the game's
 * forward at yaw 0): a hazard-striped deck with low side walls, a black
 * bumper with a lamp at the front, magnet pads glowing underneath.
 */
export const buildCart = (theme: Theme): CartMesh => {
  const toon: BufferGeometry[] = []
  const glowG: BufferGeometry[] = []
  toon.push(xform(paint(rbox(2.5, 0.36, 2.6, 0.25), DANGER_BLACK), [0, -0.2, 0]))
  toon.push(skirt(1.262, 1.312, -0.31, -0.09))
  toon.push(xform(paint(rbox(2.2, 0.05, 2.3, 0.2), '#2a2d3e'), [0, 0.0, 0]))
  for (const sx of [-1, 1]) {
    toon.push(xform(paint(rbox(0.2, 0.62, 2.5, 0.3), DANGER_YELLOW), [sx * 1.18, 0.25, 0]))
    toon.push(xform(paint(rbox(0.26, 0.12, 2.6, 0.4), DANGER_BLACK), [sx * 1.18, 0.6, 0]))
  }
  toon.push(xform(paint(rbox(2.5, 0.3, 0.28, 0.35), DANGER_BLACK), [0, -0.12, -1.34]))
  toon.push(xform(paint(rbox(1.4, 0.3, 0.9, 0.35), theme.pilaster), [0, -0.52, 0]))
  glowG.push(xform(paint(sph(0.14, 10, 6), '#fff6c0'), [0.8, -0.1, -1.5]))
  glowG.push(xform(paint(sph(0.14, 10, 6), '#fff6c0'), [-0.8, -0.1, -1.5]))
  glowG.push(xform(paint(rbox(2.1, 0.05, 0.08, 0.5, 6, 4), theme.accent), [0, -0.05, 1.33]))
  const root = assemble(toon, glowG)
  const padMat = new MeshBasicMaterial({ color: new Color(theme.pipe), toneMapped: false })
  const pads = merge([-0.75, 0.75].map(sz => xform(rbox(1.7, 0.1, 0.5, 0.5, 8, 4), [0, -0.72, sz])))
  root.add(new Mesh(pads, padMat))
  return { root, padMat, inner: [1.08, 1.13], side: 1.31, end: 1.3, setGates: addGates(root, 2.2, 0.62, 1.2, DANGER_YELLOW, DANGER_BLACK) }
}

/**
 * The Deep Mine's ride (#111): an iron ore tub on four wheels, rust-streaked,
 * a lamp at the front. Same footprint as the maglev cart (deck top at the
 * group's origin, facing −Z), so the ride carries Flux the same way; the
 * "pads" are the axle glow.
 */
export const buildMineCart = (theme: Theme): CartMesh => {
  const toon: BufferGeometry[] = []
  const glowG: BufferGeometry[] = []
  toon.push(paintBy(xform(rbox(2.3, 0.3, 2.5, 0.25), [0, -0.18, 0]), (_x, y, z) => (Math.floor((z + y) * 2.2) & 1 ? MINE_IRON : MINE_RUST)))
  toon.push(xform(paint(rbox(2.0, 0.05, 2.2, 0.2), '#2a2420'), [0, 0, 0]))
  for (const sx of [-1, 1]) {
    toon.push(xform(paint(rbox(0.16, 0.72, 2.4, 0.3), MINE_IRON), [sx * 1.12, 0.3, 0]))
    toon.push(xform(paint(rbox(0.22, 0.1, 2.5, 0.4), MINE_RUST), [sx * 1.12, 0.68, 0]))
  }
  for (const sx of [-0.85, 0.85]) {
    for (const sz of [-0.8, 0.8]) {
      toon.push(xform(paint(bcyl(0.32, 0.22, 0.05, 10), '#2b2f38'), [sx, -0.52, sz], [0, 0, Math.PI / 2]))
      toon.push(xform(paint(torus(0.3, 0.05, 4, 12), theme.accent), [sx * 1.06, -0.52, sz], [0, Math.PI / 2, 0]))
    }
  }
  // The lamp on the front lip, low: the rider's view clears it.
  glowG.push(xform(paint(sph(0.09, 10, 6), '#ffe0a0'), [0, -0.12, -1.3]))
  const root = assemble(toon, glowG)
  const padMat = new MeshBasicMaterial({ color: new Color(theme.pipe), toneMapped: false })
  const pads = merge([-0.8, 0.8].map(sz => xform(rcyl(0.07, 1.9, 0.02, 8), [0, -0.52, sz], [0, 0, Math.PI / 2])))
  root.add(new Mesh(pads, padMat))
  return { root, padMat, inner: [1.04, 1.11], side: 1.24, end: 1.28, setGates: addGates(root, 2.12, 0.66, 1.19, MINE_IRON, MINE_RUST) }
}

export interface ShockPanelMesh {
  root: Group
  /** The grid's colour: dark at rest, amber in the warning, white-hot live. */
  mat: { color: Color }
  mark: PlateMark
}

/**
 * An electrified floor panel filling a cell (`size` m square), its top a
 * few centimetres over the floor at the group's origin: a dark plate, its mark
 * on it (`plate.ts`): a striped rim with teeth, a bolt, the fill that closes in
 * before it goes live.
 */
export const buildShockPanel = (size: number): ShockPanelMesh => {
  // (Inside its cell: two panels side by side never share a plane.)
  const s = size - 0.14
  const root = assemble([
    xform(block(s, 0.1, s, 0.1, '#1d2038', 'Y'), [0, 0, 0]),
    ...([[-1, -1], [1, -1], [-1, 1], [1, 1]] as const).map(([x, z]) =>
      xform(paint(topDisc(0.07, 0.05, 6), '#8d95a6'), [x * (s / 2 - 0.15), 0.035, z * (s / 2 - 0.15)]))
  ], [], 0.015)
  const mark = new PlateMark('shock', s - 0.06, s - 0.06, '#5a7bff')
  mark.mesh.position.y = 0.062
  root.add(mark.mesh)
  return { root, mat: mark, mark }
}
