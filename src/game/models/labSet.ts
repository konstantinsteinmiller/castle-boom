import { BufferGeometry, CylinderGeometry, Float32BufferAttribute, Color, Group, PlaneGeometry, Quaternion, Vector3, Fog, type Scene } from 'three'
import { bbox, bcyl, bhoop, gem8, lathe, merge, paint, ring4, stripUv, tapered, xform, type V3 } from './kit'
import { buildLabFront, C, DOOR_CURTAIN, doorCurtainGeometry, labFloor, labPanel, labStrip, newParts, type Parts } from './hubHall'
import { buildLabConsole } from './labConsole'
import { LightBuilder, LightMaterial, SkinBuilder } from './labSkin'
import { LAB_R } from '../world/hubLayout'

/**
 * ─── Gauss's lab: the round room, and the shapes of light in it and its hall ─
 *
 * The hub bakes the room with its hall into one mesh (`sim/hub.ts`); the films
 * stand in the room alone (`buildLabSet`, `buildLabFrontSet`).
 */

/** The ceiling lamp: its glowing ring (radius, height) round a housing. */
export const LAMP_R = 3.6
export const LAMP_Y = 7.2
/** The gantry the lamp hangs from: its beams' middle height, and its
 *  posts' distance out (behind the back wall's ends and its middle). */
export const GANTRY_Y = 8.6
const GANTRY_OUT = 8.6
const SPOKES = 6

/** A straight member from `a` to `b` (each end set into what it joins). */
export interface LampMount { a: V3; b: V3; r: number }

/** Every member that holds the lamp up, from the ring to the floor: six
 *  spokes ring → housing, a hanger rod housing → gantry, the gantry's two
 *  beams and its three posts down to the floor. The ring used to float at
 *  7.2 m with nothing above it (placement audit 2026-10-12). */
export const labLampMounts = (): LampMount[] => {
  const out: LampMount[] = []
  for (let k = 0; k < SPOKES; k++) {
    const a = (k / SPOKES) * Math.PI * 2 + Math.PI / SPOKES
    out.push({ a: [Math.cos(a) * 1.15, LAMP_Y + 0.38, Math.sin(a) * 1.15], b: [Math.cos(a) * LAMP_R, LAMP_Y, Math.sin(a) * LAMP_R], r: 0.045 })
  }
  // The hanger: from inside the housing's dome up into the cross beam.
  out.push({ a: [0, LAMP_Y + 0.6, 0], b: [0, GANTRY_Y, 0], r: 0.09 })
  // The posts: behind the back wall's two ends and its middle, up into the beams.
  for (const [x, z] of [[-GANTRY_OUT, 0], [GANTRY_OUT, 0], [0, -GANTRY_OUT]] as const) out.push({ a: [x, -0.1, z], b: [x, GANTRY_Y, z], r: 0.28 })
  return out
}

/** The lamp's parts, one geometry each (`tests/game/labLamp.test.ts` checks
 *  them for coplanar faces): the ring, its housing, the members, the beams. */
export const labLampParts = (): { toon: BufferGeometry[]; glow: BufferGeometry[] } => {
  const toon: BufferGeometry[] = []
  const glow: BufferGeometry[] = [xform(paint(ring4(LAMP_R, 0.085, 24), '#bff3ff'), [0, LAMP_Y, 0], [Math.PI / 2, 0, 0])]
  toon.push(xform(paint(tapered(bcyl(1.4, 0.5, 0.18, 12), 0.7), '#2f4580'), [0, LAMP_Y + 0.42, 0]))
  const up = new Vector3(0, 1, 0)
  const dir = new Vector3()
  const q = new Quaternion()
  for (const m of labLampMounts()) {
    dir.set(m.b[0] - m.a[0], m.b[1] - m.a[1], m.b[2] - m.a[2])
    const len = dir.length()
    q.setFromUnitVectors(up, dir.normalize())
    const g = paint(bcyl(m.r, len, m.r * 0.3, m.r > 0.2 ? 6 : 4), m.r > 0.2 ? '#5d6a82' : '#8a97ad')
    g.applyQuaternion(q)
    g.translate((m.a[0] + m.b[0]) / 2, (m.a[1] + m.b[1]) / 2, (m.a[2] + m.b[2]) / 2)
    toon.push(g)
  }
  // The gantry: a beam across the lab over the posts at the wall's ends, and
  // a slimmer one from the back post to it (its faces inside the first's).
  toon.push(xform(paint(bbox(GANTRY_OUT * 2 + 0.8, 0.44, 0.5, 0.06), '#3b4458'), [0, GANTRY_Y + 0.12, 0]))
  toon.push(xform(paint(bbox(0.38, 0.32, GANTRY_OUT + 0.4, 0.05), '#3b4458'), [0, GANTRY_Y + 0.12, -GANTRY_OUT / 2]))
  return { toon, glow }
}

/** The lab: the round platform, the back half of its wall, the consoles, the
 *  ceiling lamp. `screens`: the consoles' live displays (they redraw). */
export const labParts = (): { parts: Parts; screens: Group } => {
  const p = newParts()
  p.plain.push(labFloor())
  for (const r of [3.2, 5.6]) p.plain.push(xform(paint(bhoop(r, 0.13, 0.05, 32), '#3a5a9a'), [0, 0, 0]))
  // Back wall: panels in a half ring behind the pad, a post over each joint
  for (let k = 0; k < 11; k++) {
    const a = Math.PI + (k / 10) * Math.PI
    p.plain.push(xform(labPanel(C.cyanDeep, '#2f4580', '#1c2a50'), [Math.cos(a) * LAB_R, 0, Math.sin(a) * LAB_R], [0, -a - Math.PI / 2, 0]))
    p.glow.push(labStrip(a, 7.9, 3.2, 3.3, k % 2 ? C.cyan : C.yellow))
    const j = a + Math.PI / 20
    p.toon.push(xform(paint(bcyl(0.32, 6.4, 0.08, 6), C.steel), [Math.cos(j) * 8.1, 3.2, Math.sin(j) * 8.1], [0, -j, 0]))
  }
  // Workstations either side (`labConsole.ts`: desks, keyboards, monitors
  // typing code and running a dashboard).
  const screens = new Group()
  for (const s of [-1, 1] as const) screens.add(buildLabConsole(s, p))
  // Ceiling lamp ring, hung from its gantry
  const lamp = labLampParts()
  p.toon.push(...lamp.toon)
  p.glow.push(...lamp.glow)
  return { parts: p, screens }
}

/** The lab's outlines are a little thicker than those of what stands in the hall (m). */
export const LAB_INK = 0.03
export const PROP_INK = 0.022

/** The soft shaft of light down onto the teleporter: its foot at y 0.1. */
export const shaftShape = (): BufferGeometry =>
  tubeShape(1.6, 7, 16, 0.1, 1.2)
export const SHAFT = { color: '#7ff4ff', strength: 0.07 }

/** An open tube of even light: radius at the foot (and the top), height, sides, its foot's height. */
export const tubeShape = (r: number, h: number, segs = 16, y = 0, top = r): BufferGeometry =>
  stripUv(new CylinderGeometry(top, r, h, segs, 1, true)).translate(0, y + h / 2, 0)

/** The lab alone, for the films (`story/intro.ts`, `story/ending.ts`). */
export const buildLabSet = (): Group => {
  const g = new Group()
  const { parts, screens } = labParts()
  const light = new LightMaterial().set(0, new Color(SHAFT.color), SHAFT.strength)
  g.add(new SkinBuilder().parts(parts, LAB_INK).build(), screens, new LightBuilder().add(0, shaftShape()).build(light))
  return g
}

/** The lab's front wall and its door's light curtain, for the films: the
 *  stasis bay's shots look across the lab's side, not at an open stage. */
export const buildLabFrontSet = (): Group => {
  const g = new Group()
  const light = new LightMaterial().set(0, new Color('#7ff4ff'), 0.3)
  g.add(new SkinBuilder().parts(buildLabFront(), LAB_INK).build(), new LightBuilder().add(0, curtainShape()).build(light))
  return g
}

/** The door's curtain of light, where it hangs. */
export const curtainShape = (): BufferGeometry => doorCurtainGeometry().translate(0, DOOR_CURTAIN.h / 2, DOOR_CURTAIN.z)

// ─── Shapes of light (brightness as a vertex colour: `LightBuilder`) ─────────

const shine = (g: BufferGeometry, of: (x: number, y: number, z: number) => number): BufferGeometry => {
  const pos = g.attributes.position!
  const col = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i++) col.fill(of(pos.getX(i), pos.getY(i), pos.getZ(i)), i * 3, i * 3 + 3)
  g.setAttribute('color', new Float32BufferAttribute(col, 3))
  return g
}

/** An open light column with its glow falling off toward the top, so it reads
 *  as a soft beam, not a tube. */
export const beamShape = (r: number, h: number): BufferGeometry => {
  const g = stripUv(new CylinderGeometry(r, r * 1.08, h, 14, 4, true)).translate(0, h / 2, 0)
  // (Its rings closer together at the foot, where the light changes fastest)
  const pos = g.attributes.position!
  for (let i = 0; i < pos.count; i++) pos.setY(i, (pos.getY(i) / h) ** 2 * h)
  return shine(g, (_x, y) => Math.max(0, 1 - y / h) ** 1.6 * Math.min(1, (y / h) * 16))
}

/** A pool of light on the floor: bright in the middle, gone at the rim. */
export const poolShape = (r: number): BufferGeometry => {
  const N = 12
  const pos = [0, 0, 0]
  const idx: number[] = []
  for (const q of [0.5, 1]) for (let k = 0; k < N; k++) {
    const a = ((k + q) / N) * Math.PI * 2
    pos.push(Math.sin(a) * r * q, 0, Math.cos(a) * r * q)
  }
  for (let k = 0; k < N; k++) {
    const n = (k + 1) % N
    idx.push(0, 1 + k, 1 + n, 1 + k, 1 + N + k, 1 + n, 1 + n, 1 + N + k, 1 + N + n)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  return shine(g, (x, _y, z) => Math.max(0, 1 - Math.hypot(x, z) / r) ** 2)
}

/** A flat sheet of light between two points on the floor, `h` high from `y`. */
export const sheetShape = (len: number, h: number, at: V3, yaw: number): BufferGeometry =>
  xform(stripUv(new PlaneGeometry(len, h)), at, [0, yaw, 0])

// ─── Small holograms ─────────────────────────────────────────────────────────

/** A job's sign over its pad: what the job is, as a shape of light. */
export const jobSign = (template: string): BufferGeometry => {
  const parts: BufferGeometry[] = []
  const add = (g: BufferGeometry, p: V3, r: V3 = [0, 0, 0], hex = '#ffffff'): void => { parts.push(xform(paint(g, hex), p, r)) }
  switch (template) {
    case 'climb':
      for (let k = 0; k < 4; k++) add(bbox(0.62 - k * 0.12, 0.3, 0.62 - k * 0.12, 0.05), [0, k * 0.32, 0])
      add(gem8(0.16, 0.2), [0, 1.42, 0])
      break
    case 'supply':
    case 'collect':
      add(bbox(0.8, 0.62, 0.8, 0.07), [0, 0.4, 0])
      add(bbox(0.88, 0.1, 0.88, 0.03), [0, 0.4, 0], [0, 0, 0], '#9a9a9a')
      break
    case 'rescue': {
      // A heart: its outline in twelve points, thick in the middle
      const rim = Array.from({ length: 12 }, (_, k): [number, number] => {
        const t = (k / 12) * Math.PI * 2
        return [0.025 * 16 * Math.sin(t) ** 3, 0.62 + 0.027 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))]
      })
      const pos: number[] = []
      rim.forEach((a, k) => {
        const b = rim[(k + 1) % 12]!
        pos.push(0, 0.62, 0.17, b[0], b[1], 0, a[0], a[1], 0, 0, 0.62, -0.17, a[0], a[1], 0, b[0], b[1], 0)
      })
      const g = new BufferGeometry()
      g.setAttribute('position', new Float32BufferAttribute(pos, 3))
      g.setIndex(Array.from({ length: pos.length / 3 }, (_, i) => i))
      g.computeVertexNormals()
      add(g, [0, 0, 0])
      break
    }
    default:
      // A target's reticle: a ring, a dot and four ticks.
      add(ring4(0.42, 0.05, 16), [0, 0.6, 0])
      add(gem8(0.1), [0, 0.6, 0])
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2
        add(bbox(0.06, 0.2, 0.06, 0.015), [Math.cos(a) * 0.58, 0.6 + Math.sin(a) * 0.58, 0], [0, 0, a + Math.PI / 2])
      }
  }
  return merge(parts)
}

/** The chip lab's floating chip: a dark die on a green board, gold legs all
 *  round, a lit core with its traces. */
export const chipLattice = (): BufferGeometry => {
  const parts: BufferGeometry[] = []
  const add = (g: BufferGeometry, hex: string, p: V3, r: V3 = [0, 0, 0]): void => { parts.push(xform(paint(g, hex), p, r)) }
  add(bbox(0.96, 0.07, 0.96, 0.03), '#1d6a4a', [0, 0, 0])
  add(bbox(0.52, 0.09, 0.52, 0.03), '#3cff9a', [0, 0.06, 0])
  add(gem8(0.13, 0.1), '#ffd84a', [0, 0.16, 0])
  for (let s = 0; s < 4; s++) {
    const a = s * Math.PI / 2
    for (const x of [-0.3, 0, 0.3]) add(bbox(0.07, 0.03, 0.2, 0.01), '#7ff4ff', [Math.cos(a) * x + Math.sin(a) * 0.55, 0, -Math.sin(a) * x + Math.cos(a) * 0.55], [0, a, 0])
  }
  return merge(parts)
}

/** The records terminal's trophy: a cup of light. */
export const trophyCup = (): BufferGeometry => merge([
  paint(lathe([[0, 0], [0.2, 0], [0.2, 0.05], [0.06, 0.1], [0.05, 0.3], [0.28, 0.42], [0.3, 0.7], [0.26, 0.7], [0.0, 0.48]], 8), '#ffd84a'),
  xform(paint(ring4(0.13, 0.03, 6), '#ffd84a'), [0.3, 0.55, 0]),
  xform(paint(ring4(0.13, 0.03, 6), '#ffd84a'), [-0.3, 0.55, 0])
])

/** A lock of light: an offline station's sign. */
export const lockSign = (): BufferGeometry => merge([
  paint(bbox(0.5, 0.42, 0.12, 0.05), '#ffffff'),
  xform(paint(ring4(0.16, 0.05, 6, Math.PI), '#ffffff'), [0, 0.2, 0])
])

/** The lights' fog, as the scene's. */
export const fogLights = (m: LightMaterial, s: Scene): void => { if (s.fog instanceof Fog) m.fogOf(s.fog.near, s.fog.far) }
