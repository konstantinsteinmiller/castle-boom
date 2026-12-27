import {
  AdditiveBlending, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, Matrix4, Mesh, MeshBasicMaterial, RingGeometry, ShaderMaterial, Vector4, type Material
} from 'three'
import { bar, block, column, crag, cupola, gem, hoop, lampMaterial, line, PANE_GLSL, Part, Soup, strip, windows } from './cityKit'
import { dome } from './kit'
import { toonVC, outlineMat } from './toon'
import { SECTORS } from '../data/regions'
import type { SectorId } from '../world/themes'
import { SECTOR_COLOR } from '../data/signature'

/**
 * ─── The valley diorama ──────────────────────────────────────────────────────
 *
 * Cyber City in miniature (`story-arc.md` § 1 and § 3): a bowl of android
 * city ringing Gauss's cyan lab dome, each sector glowing in its own colour at
 * its `regions.ts` map spot — the Scrapyard crane, the Refinery's three
 * chimneys, the Cryo Plant's white domes, the Volt Tower spire with its coil,
 * the Sky Docks' floating pads and airships — relay beams hopping round the
 * ring, and the Control Spire white on the north-west cliff.
 *
 * Two looks from one build:
 * - SOLID (the intro's shot 1): toon city under neon. `setSignal` rolls the
 *   Red Signal out from the Spire: every lamp the ring passes flips to red.
 * - HOLO (Pip's projection, shot 4): the same shapes as cyan light, five
 *   sectors red, the Fortress inside a red shield, the Scrapyard's relay
 *   blinking cyan (`setHolo`). One draw for all of it (`HoloCity`), each
 *   corner told which lamp it belongs to and what carries it about.
 *
 * Cut from flat faces (`cityKit.ts`), windows and all: about a third of the
 * triangles of the rounded boxes and spheres it was first built of.
 *
 * Every glowing part belongs to a LAMP: a group with its own material, a base
 * colour and its distance from the Spire, which is what the ring reads.
 */

/** Sector colours as the story's palette gives them (§ 3: a sector's own
 *  colour means it is free). */
export const SECTOR_GLOW: Record<Exclude<SectorId, 'fortress'>, string> = (({ fortress: _, ...free }) => free)(SECTOR_COLOR)
const LAB_CYAN = '#4fd8ff'
const SPIRE_WHITE = '#f4f7ff'
const VEX_RED = '#ff2d3f'

/** The diorama's radius (m): the city ring's outer edge. */
export const DIORAMA_R = 14

interface Lamp {
  mat: { color: Color }
  base: Color
  /** Distance from the Spire (m). */
  dist: number
  /** The sector it lights, if any. */
  sector: SectorId | 'lab' | 'spire' | 'relay'
}

export interface Diorama {
  root: Group
  /** Where things stand (diorama space, before `root`'s transform). */
  spire: { x: number; y: number; z: number }
  /** The Spire's tip (for Vex's hologram and bubble). */
  spireTip: { x: number; y: number; z: number }
  scrapyard: { x: number; y: number; z: number }
  /** The skyscrapers outside the bowl: middle and width of each (diorama space). */
  skyline: ReadonlyArray<readonly [x: number, z: number, w: number]>
  /** Solid look: the Red Signal. `reach` 0..1 of the ring's roll; `flash`
   *  0..1 the Spire tip's red flash. */
  setSignal(reach: number, flash: number): void
  /** The ending (#102): from a fully red valley, a WHITE ring rolls out from
   *  the Spire and every lamp it passes comes home to its own colour; the
   *  Spire burns white. `k` 0..1 of the roll. */
  setFreed(k: number): void
  /** Idle motion: the coil turns, airships drift, beams hop (s). */
  animate(t: number): void
  /** Holo look: `scrapBlink` 0..1 (the Scrapyard relay pulses cyan). */
  setHolo(t: number, scrapBlink: number): void
  /** The farthest a lamp stands from the Spire (m): the ring's full reach. */
  reach: number
  /** A sector's place in the valley (diorama space, on the ground): where a camera looks. */
  sectorPos(id: SectorId): { x: number; y: number; z: number }
  /** How high a sector's landmark stands (diorama space, over y 0): a hologram over it floats above this. */
  sectorTop(id: SectorId): number
  /**
   * The story so far (the debrief, #119): every freed sector glows the one
   * cleared blue (CLEARED_BLUE: "safe" at a glance, a playtest ask), the next
   * target pulses in Vex's red, the rest stay a dim red; `hot` (the one just
   * freed) flares white and settles into the blue. `t` in s.
   */
  setProgress(freed: ReadonlySet<SectorId>, hot: SectorId | null, next: SectorId | null, t: number): void
}

/** A freed sector in the debrief's valley: cleared, safe. */
export const CLEARED_BLUE = '#3aa8ff'

const at = (mx: number, my: number): [number, number] => [(mx - 0.5) * 2 * DIORAMA_R * 0.85, (my - 0.5) * 2 * DIORAMA_R * 0.85]

/** A tiny seeded RNG (the city is the same every time). */
const lcg = (seed: number) => {
  let s = seed >>> 0 || 1
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296)
}

/** A plinth's height: a landmark's ground (m). */
const FLOOR = 0.14
/** The ring road's radius (m). */
const RING_ROAD = DIORAMA_R * 0.55
/** The relays' lamps, and how far an arc climbs between two (m). */
const HOP_Y = 1.7
const HOP_UP = 0.9

const scaled = (p: Part, k: number): Part => {
  for (let n = 0; n < p.pos.length; n++) p.pos[n]! *= k
  return p
}

/** How strongly the hologram's walls shine: they add up, house behind house. */
const HOLO_BODY = 0.13
/** How strongly its window panes do (`lampMaterial`'s `panes`). */
const HOLO_PANES = 0.4

/** Lamps, and things that move, one hologram may have. */
const HOLO_LAMPS = 96
const HOLO_MOVERS = 4

/** The hologram: every part of it in one mesh of light. */
class HoloCity {
  private readonly pos: number[] = []
  private readonly win: number[] = []
  private readonly tag: number[] = []
  private readonly idx: number[] = []
  /** Each lamp's colour and strength; each mover's place and turn. */
  readonly lamps = Array.from({ length: HOLO_LAMPS }, () => new Vector4())
  readonly movers = Array.from({ length: HOLO_MOVERS }, () => new Vector4())
  private readonly colors: Color[] = []
  readonly strength: number[] = []

  /** `least`: faces smaller than this (m²) are left out, and those that look
   *  down: light has no holes, and at a fourteenth of its size nobody misses them. */
  constructor(private readonly least = 0) {}

  /** A new lamp: it shines in `color` as it stands at the draw. */
  lamp(color: Color, strength = 1): number {
    if (this.colors.length >= HOLO_LAMPS) throw new Error('[diorama] more lamps than the hologram has')
    this.strength.push(strength)
    return this.colors.push(color) - 1
  }

  add(g: BufferGeometry, lamp: number, mover = -1, m: Matrix4 | null = null, both = false): void {
    if (m) g.applyMatrix4(m)
    const p = g.attributes.position!
    const w = g.attributes.aWin
    const o = this.pos.length / 3
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i))
      this.win.push(w ? w.getX(i) : -1, w ? w.getY(i) : -1)
      this.tag.push(lamp, mover + 1)
    }
    const x = g.index!
    for (let i = 0; i < x.count; i += 3) {
      const [a, b, c] = [o + x.getX(i), o + x.getX(i + 1), o + x.getX(i + 2)]
      if (this.least && !this.worth(a, b, c)) continue
      this.idx.push(a, b, c)
      if (both) this.idx.push(a, c, b)
    }
    g.dispose()
  }

  private worth(a: number, b: number, c: number): boolean {
    const at = (i: number, k: number): number => this.pos[i * 3 + k]!
    const [ux, uy, uz, vx, vy, vz] = [at(b, 0) - at(a, 0), at(b, 1) - at(a, 1), at(b, 2) - at(a, 2), at(c, 0) - at(a, 0), at(c, 1) - at(a, 1), at(c, 2) - at(a, 2)]
    const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
    const twice = Math.hypot(nx, ny, nz)
    return twice > this.least * 2 && ny > -0.5 * twice
  }

  build(): Mesh {
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3))
    g.setAttribute('aWin', new Float32BufferAttribute(this.win, 2))
    g.setAttribute('aTag', new Float32BufferAttribute(this.tag, 2))
    g.setIndex(this.idx)
    const mat = new ShaderMaterial({
      uniforms: { uLamp: { value: this.lamps }, uMove: { value: this.movers } },
      vertexShader: /* glsl */`
        attribute vec2 aWin;
        attribute vec2 aTag;
        uniform vec4 uLamp[${HOLO_LAMPS}];
        uniform vec4 uMove[${HOLO_MOVERS}];
        varying vec2 vWin;
        varying vec4 vLamp;
        void main() {
          vWin = aWin;
          vLamp = uLamp[int(aTag.x + 0.5)];
          vec3 p = position;
          if (aTag.y > 0.5) {
            vec4 m = uMove[int(aTag.y + 0.5) - 1];
            float c = cos(m.w), s = sin(m.w);
            p = vec3(p.x * c + p.z * s, p.y, p.z * c - p.x * s) + m.xyz;
          }
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */`
        varying vec2 vWin;
        varying vec4 vLamp;
        ${PANE_GLSL}
        void main() {
          vec3 c = vLamp.rgb;
          if (vWin.x > -0.5) c = paneColor(c, vWin, ${HOLO_PANES.toFixed(2)});
          gl_FragColor = vec4(c, vLamp.a);
          #include <colorspace_fragment>
        }`,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      toneMapped: false
    })
    const mesh = new Mesh(g, mat)
    // (What moves on it leaves its box; on the table that is nothing)
    mesh.frustumCulled = this.least > 0
    mesh.onBeforeRender = () => {
      this.colors.forEach((c, k) => this.lamps[k]!.set(c.r, c.g, c.b, this.strength[k]!))
    }
    return mesh
  }
}

/** `table`: the hologram over the hub's briefing table, a rough
 *  shape of it, under 5,000 triangles (nobody stops to look at it there; the debriefing has the whole one). */
export const buildDiorama = (opts: { holo?: boolean; low?: boolean; table?: boolean } = {}): Diorama => {
  const holo = !!opts.holo
  const table = !!opts.table
  // `low` (budget phones, `engine/quality.ts`): under half the city's towers
  // and fewer hills; the landmarks and the relay ring all stay.
  const low = !!opts.low || table
  const root = new Group()
  const toon = new Soup()
  const lampGeos = new Map<string, { soup: Soup; color: string; sector: Lamp['sector']; cx: number; cz: number; n: number }>()

  const pos: Record<SectorId, [number, number]> = {} as Record<SectorId, [number, number]>
  for (const s of SECTORS) pos[s.id] = at(s.mapPos[0], s.mapPos[1])
  const [sx, sz] = pos.fortress
  const cliffH = 2.4
  const spire = { x: sx, y: cliffH, z: sz }
  const spireTip = { x: sx, y: cliffH + 5.2, z: sz }

  /** How high each sector's landmark stands (a hologram over it starts above). */
  const tops = {} as Record<SectorId, number>
  for (const s of SECTORS) tops[s.id] = s.id === 'fortress' ? spireTip.y : 0
  let here: SectorId | null = null
  const note = (p: Part): void => {
    if (!here) return
    const [x, z] = pos[here]
    for (let k = 0; k < p.pos.length; k += 3) {
      if ((p.pos[k]! - x) ** 2 + (p.pos[k + 2]! - z) ** 2 < 2.2 * 2.2) tops[here] = Math.max(tops[here], p.pos[k + 1]!)
    }
  }
  const lamp = (key: string, color: string, sector: Lamp['sector'], g: Part, x: number, z: number): void => {
    let e = lampGeos.get(key)
    if (!e) lampGeos.set(key, (e = { soup: new Soup(), color, sector, cx: 0, cz: 0, n: 0 }))
    e.soup.add(g, '#ffffff', 1)
    e.cx += x
    e.cz += z
    e.n++
    note(g)
  }

  // ── Ground: the valley floor, the rim of hills, the Spire's cliff ──
  toon.add(column(48, DIORAMA_R * 1.3, DIORAMA_R * 1.3, 0.4).at(0, -0.4, 0), '#1c2450')
  const rr = lcg(99)
  // Every hill and mountain (its middle, half its width and depth, its
  // height, its turn), for what may stand where. (Owner, 2026-12-26:
  // skyscrapers stuck out of the mountains' flanks, their lower floors cut off.)
  const stood: Array<[number, number, number]> = []
  const slopes: Array<{ x: number; z: number; rx: number; rz: number; h: number; c: number; s: number }> = []
  const slope = (a: number, r: number, foot: number, wide: number, h: number): void => {
    // (A crag's foot reaches at most 1.1 × its radius, `crag`)
    slopes.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, rx: foot * wide * 1.1, rz: foot * 1.1, h, c: Math.cos(a), s: Math.sin(a) })
  }
  /** How high the slopes climb round (x, z), under a building `half` a
   *  diagonal wide (m): 0 where it stands clear of every foot. */
  const slopeAt = (x: number, z: number, half: number): number => {
    let top = 0
    for (const h of slopes) {
      const dx = x - h.x
      const dz = z - h.z
      const q = Math.hypot((dx * h.c + dz * h.s) / (h.rx + half), (dz * h.c - dx * h.s) / (h.rz + half))
      // (A crag's flank: foot, shoulder, summit)
      if (q < 1) top = Math.max(top, h.h * (q > 0.55 ? (1 - q) * 0.8 : 0.36 + (0.55 - q) * 1.17))
    }
    return top
  }
  const hills = table ? 9 : low ? 14 : 24
  for (let k = 0; k < hills; k++) {
    const a = (k / hills) * Math.PI * 2 + rr() * 0.16
    const r = DIORAMA_R * (1.16 + rr() * 0.12)
    // Low hills to the south (the camera's side), higher to the north.
    const north = Math.max(0, -Math.sin(a))
    const foot = (2.1 + rr() * 1.1) * (24 / hills)
    const rise = 0.7 + north * 2.6 + rr() * 0.8
    slope(a, r, foot, 1.25, rise)
    toon.add(crag(k + 3, foot, rise, 8, 1.25).at(Math.cos(a) * r, -0.05, Math.sin(a) * r, -a), rr() < 0.5 ? '#3c4580' : '#343c74', 0.45)
  }
  toon.add(column(9, 3.5, 2.0, cliffH).at(sx, 0, sz), '#3a4276', 0.45)
  for (let k = 0; k < 6; k++) {
    const a = k * 1.05 + 0.3
    toon.add(crag(k + 60, 1.25, 1.5 + (k % 3) * 0.5, 6).at(sx + Math.cos(a) * 2.9, 0, sz + Math.sin(a) * 2.9), '#343c74', 0.45)
  }

  // ── The lab dome in the middle: light under a ribbed shell, on its plaza ──
  toon.add(column(24, 2.35, 2.2, 0.16).at(0, 0, 0), '#4a5684')
  toon.add(column(16, 1.72, 1.62, 0.34).at(0, 0.16, 0), '#8b97b8')
  lamp('lab', LAB_CYAN, 'lab', cupola(16, 5, 1.45).at(0, 0.48, 0), 0, 0)
  lamp('lab', LAB_CYAN, 'lab', hoop(32, 2.12, 0.07, 0.05).at(0, 0.17, 0), 0, 0)
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2
    toon.add(line([0, 1, 2, 3, 4].map(j => {
      const b = (j / 4) * 1.32
      return [Math.sin(a) * Math.cos(b) * 1.5, 0.48 + Math.sin(b) * 1.5, Math.cos(a) * Math.cos(b) * 1.5] as const
    }), 0.07), '#dfe7f7', 0.8)
  }
  toon.add(column(8, 0.42, 0.34, 0.16).at(0, 1.9, 0), '#dfe7f7')
  toon.add(bar([0, 2.05, 0], [0, 2.9, 0], 0.07, 0.02), '#dfe7f7')
  lamp('lab', LAB_CYAN, 'lab', gem(0.09).at(0, 2.95, 0), 0, 0)

  // ── The Control Spire: white and calm (its tip is its own lamp) ──
  toon.add(column(12, 1.75, 1.6, 0.22).at(sx, cliffH - 0.02, sz), '#8b97b8')
  toon.add(column(6, 1.0, 0.72, 1.5).at(sx, cliffH + 0.2, sz), SPIRE_WHITE)
  toon.add(column(6, 0.86, 0.86, 0.12).at(sx, cliffH + 1.7, sz), '#aab6d2')
  toon.add(column(6, 0.66, 0.4, 1.6).at(sx, cliffH + 1.82, sz), SPIRE_WHITE)
  toon.add(column(6, 0.52, 0.52, 0.1).at(sx, cliffH + 3.42, sz), '#aab6d2')
  toon.add(column(6, 0.32, 0.05, 1.45).at(sx, cliffH + 3.52, sz), SPIRE_WHITE)
  for (let k = 0; k < 6; k++) {
    // Buttresses, and a slit of light between each two
    const a = (k / 6) * Math.PI * 2
    const [ux, uz] = [Math.sin(a), Math.cos(a)]
    toon.add(bar([sx + ux * 1.5, cliffH + 0.1, sz + uz * 1.5], [sx + ux * 0.62, cliffH + 2.6, sz + uz * 0.62], 0.2, 0.07), '#c6d0e6', 0.8)
    const b = a + Math.PI / 6
    lamp('spire', SPIRE_WHITE, 'spire', bar([sx + Math.sin(b) * 0.86, cliffH + 0.5, sz + Math.cos(b) * 0.86], [sx + Math.sin(b) * 0.7, cliffH + 1.5, sz + Math.cos(b) * 0.7], 0.07), sx, sz)
  }
  lamp('spire', SPIRE_WHITE, 'spire', gem(0.26, 0.8).at(sx, spireTip.y, sz), sx, sz)
  lamp('spire', SPIRE_WHITE, 'spire', hoop(20, 0.82, 0.07, 0.06).at(sx, cliffH + 3.1, sz), sx, sz)
  lamp('spire', SPIRE_WHITE, 'spire', hoop(20, 1.68, 0.06, 0.05).at(sx, cliffH + 0.21, sz), sx, sz)

  const moving: { coil: Group | null; ships: Group[] } = { coil: null, ships: [] }

  // ── The landmarks, each on its own lit plinth ──
  /** Opens sector `id`: its plinth, and pens that draw from its middle. */
  const district = (id: Exclude<SectorId, 'fortress'>): {
    put(p: Part, c: string, x?: number, y?: number, z?: number, yaw?: number, foot?: number): void
    glow(p: Part, x?: number, y?: number, z?: number, yaw?: number, c?: string): void
  } => {
    here = id
    const [x0, z0] = pos[id]
    const c0 = SECTOR_GLOW[id]
    const floor = new Color('#2f3868').lerp(new Color(c0), 0.12)
    toon.add(column(8, 2.5, 2.38, FLOOR).at(x0, 0, z0), floor)
    const glow = (p: Part, x = 0, y = 0, z = 0, yaw = 0, c = c0): void => lamp(id, c, id, p.at(x0 + x, FLOOR + y, z0 + z, yaw), x0, z0)
    glow(hoop(8, 2.3, 0.07, 0.04))
    return { put: (p, c, x = 0, y = 0, z = 0, yaw = 0, foot) => { const q = p.at(x0 + x, FLOOR + y, z0 + z, yaw); note(q); toon.add(q, c, foot) }, glow }
  }
  const STEEL = '#8d99b8'
  const DARK = '#3b4468'
  {
    // The Scrapyard (#112: it has to read as one from the air): a gantry crane
    // with a crushed car on its magnet, stacks of crushed cars, junk heaps, a
    // conveyor.
    const { put, glow } = district('scrapyard')
    const Y = '#e0b02c'
    for (const s of [-1, 1]) {
      for (const q of [-1, 1]) put(bar([s * 1.5, 0, q * 0.85], [s * 1.3, 2.6, q * 0.42], 0.17, 0.13), Y)
      put(bar([s * 1.4, 1.1, -0.68], [s * 1.4, 1.1, 0.68], 0.1), Y)
      put(bar([s * 1.45, 0.3, -0.8], [s * 1.38, 1.1, 0.66], 0.07), Y)
      glow(gem(0.12), s * 1.3, 2.98, 0)
    }
    for (const q of [-1, 1]) {
      put(bar([-1.75, 2.66, q * 0.36], [1.75, 2.66, q * 0.36], 0.18), Y)
      for (let k = 0; k < 6; k++) put(bar([-1.5 + k * 0.5, 2.7, -0.36 * q], [-1.25 + k * 0.5, 2.7, 0.36 * q], 0.05), Y)
    }
    put(block(0.5, 0.3, 0.95), DARK, 0.45, 2.72)
    put(bar([0.45, 1.62, 0], [0.45, 2.72, 0], 0.05), '#c6d0e6')
    put(column(10, 0.34, 0.34, 0.12), STEEL, 0.45, 1.52)
    glow(hoop(10, 0.36, 0.05, 0.04), 0.45, 1.5)
    const cars = ['#b0573f', '#4d7fb5', '#9a9a5e', '#8a5aa0', '#4f9a80']
    put(block(0.5, 0.22, 0.32, 0.92), cars[1]!, 0.45, 1.28, 0, 0.4)
    for (let k = 0; k < 11; k++) {
      const col = k % 4
      put(block(0.52, 0.19, 0.34, 0.94), cars[k % 5]!, -1.15 + col * 0.6, Math.floor(k / 4) * 0.2, 1.4, ((k * 7) % 5 - 2) * 0.05)
    }
    for (let k = 0; k < 4; k++) put(crag(k + 11, 0.52, 0.42 + (k % 2) * 0.25, 7), k % 2 ? '#8a7a62' : '#96643c', -1.45 + k * 0.92, 0, -1.4 + (k % 2) * 0.25)
    put(bar([1.75, 0.15, 1.1], [0.95, 0.85, -0.95], 0.24), DARK)
    for (const f of [0.2, 0.6]) put(bar([1.75 - 0.8 * f, 0, 1.1 - 2.05 * f], [1.75 - 0.8 * f, 0.12 + 0.7 * f, 1.1 - 2.05 * f], 0.06), Y)
  }
  {
    // The Refinery: three banded stacks with flames, a hall with a saw-tooth
    // roof, a tank, pipes between them.
    const { put, glow } = district('blaze')
    for (let k = 0; k < 3; k++) {
      const x = -1.0 + k * 0.95
      const h = 2.3 + (k === 1 ? 0.8 : 0)
      put(column(10, 0.36, 0.23, h), '#a5644a', x, 0, -0.5)
      for (const f of [0.45, 0.72]) put(column(10, 0.345 - 0.13 * f, 0.345 - 0.13 * f, 0.1), '#f0e2d2', x, h * f, -0.5)
      put(column(10, 0.29, 0.29, 0.12), DARK, x, h - 0.02, -0.5)
      glow(column(5, 0.18, 0, 0.62), x, h + 0.1, -0.5, k)
      glow(gem(0.09, 0.3), x + 0.17, h + 0.55, -0.45)
    }
    for (let k = 0; k < 4; k++) put(block(0.62, 0.72, 0.95, 1, 0.24), '#7c5247', -1.05 + k * 0.62, 0, 0.75)
    glow(windows(2.44, 0.7, 0.95, 5), -0.12, 0, 0.75)
    put(column(10, 0.42, 0.42, 0.55), '#c9b29c', 1.62, 0, 0.1)
    put(cupola(10, 2, 0.42, 0.5), '#e4d3c0', 1.62, 0.55, 0.1)
    put(line([[-1.0, 0.9, -0.2], [-1.0, 0.9, 0.3], [1.62, 0.9, 0.3], [1.62, 0.5, 0.2]], 0.09), '#d08a50')
    glow(bar([-1.7, 0.03, 1.55], [1.4, 0.03, 1.55], 0.12))
  }
  {
    // The Cryo Plant: white ribbed domes in ice-blue hoops, a stand of ice.
    const { put, glow } = district('cryo')
    for (const [x, z, r] of [[-0.25, -0.3, 1.15], [1.2, 0.55, 0.72], [-1.25, 0.95, 0.62]] as const) {
      put(column(12, r * 1.06, r * 1.02, 0.18), '#9fb4d6', x, 0, z)
      put(cupola(12, 4, r, 0.92), '#eef6ff', x, 0.18, z, 0, 0.72)
      glow(hoop(12, r * 1.07, 0.05, 0.05), x, 0.18, z)
      put(column(6, r * 0.24, r * 0.18, 0.14), '#9fb4d6', x, 0.18 + r * 0.9, z)
      glow(gem(0.08), x, 0.48 + r * 0.92, z)
    }
    put(line([[0.4, 0.3, 0.1], [0.75, 0.3, 0.35]], 0.28), '#c6d6ee')
    for (let k = 0; k < 7; k++) {
      const a = k * 2.4
      const h = 0.5 + (k % 3) * 0.32
      put(column(5, 0.11, 0, h), k % 2 ? '#9fdcff' : '#d7f1ff', 1.35 + Math.cos(a) * 0.32, 0, -1.0 + Math.sin(a) * 0.32, a, 0.8)
    }
    put(block(0.5, 0.4, 0.3), '#c6d6ee', -0.25, 0, 0.92)
    glow(block(0.26, 0.26, 0.04), -0.25, 0.03, 1.08)
  }
  const coilAt: [number, number, number] = [pos.volt[0], FLOOR + 3.3, pos.volt[1]]
  {
    // The Volt Tower: a lattice mast up to a great electrode, the coil turning
    // round it (`coil`), transformers at its foot.
    const { put, glow } = district('volt')
    const M = '#97a2c4'
    const leg = (y: number): number => 0.95 - 0.21 * y
    put(block(2.3, 0.22, 2.3, 0.94), DARK)
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      put(bar([a * leg(0), 0.2, b * leg(0)], [a * leg(3.9), 3.9, b * leg(3.9)], 0.13, 0.08), M)
      for (let k = 0; k < 4; k++) {
        const [y0, y1] = [0.25 + k * 0.9, 1.15 + k * 0.9]
        // (a turn on: the next leg)
        const [c, d] = [-b, a]
        put(bar([a * leg(y0), y0, b * leg(y0)], [c * leg(y1), y1, d * leg(y1)], 0.055), M)
        put(bar([a * leg(y1), y1, b * leg(y1)], [c * leg(y1), y1, d * leg(y1)], 0.055), M)
      }
      put(block(0.42, 0.42, 0.42, 0.85), '#6d78a0', a * 1.42, 0, b * 1.42)
      glow(gem(0.09), a * 1.42, 0.56, b * 1.42)
    }
    glow(bar([0, 0.3, 0], [0, 3.9, 0], 0.1))
    put(column(10, 0.26, 0.56, 0.24), '#c6d0e6', 0, 3.9)
    put(column(10, 0.56, 0.3, 0.24), '#c6d0e6', 0, 4.14)
    glow(hoop(10, 0.6, 0.06, 0.06), 0, 4.11)
    glow(gem(0.2, 0.7), 0, 4.75)
  }
  {
    // The Sky Docks: pads afloat over a hangar, their keels lit, a mast.
    const { put, glow } = district('gale')
    for (const [x, y, z, r] of [[-0.1, 2.1, 0, 0.92], [1.35, 2.85, 0.5, 0.66], [-1.35, 2.7, -0.45, 0.66]] as const) {
      put(column(8, r * 0.94, r, 0.16), '#dfe7f7', x, y, z)
      put(column(8, 0.05, r * 0.82, 0.6), '#7f8db2', x, y - 0.6, z)
      glow(hoop(8, r + 0.02, 0.06, 0.05), x, y + 0.13, z)
      glow(bar([-0.14, 0, -0.18], [-0.14, 0, 0.18], 0.05), x, y + 0.17, z)
      glow(bar([0.14, 0, -0.18], [0.14, 0, 0.18], 0.05), x, y + 0.17, z)
      glow(bar([-0.14, 0, 0], [0.14, 0, 0], 0.05), x, y + 0.17, z)
      glow(gem(0.09, 0.34), x, y - 0.72, z)
    }
    put(block(1.7, 0.5, 1.0), '#5d6b98', -0.6, 0, 0.9)
    put(block(1.7, 0.2, 1.0, 0.7), '#9aa7c8', -0.6, 0.5, 0.9)
    glow(windows(1.7, 0.5, 1.0, 9), -0.6, 0, 0.9)
    put(bar([1.3, 0, -0.9], [1.3, 1.7, -0.9], 0.14, 0.06), STEEL)
    put(bar([1.3, 1.6, -0.9], [0.75, 1.85, -0.9], 0.1, 0.24), '#ff9a5a')
  }
  {
    // Polarity Works: a giant horseshoe magnet over the foundry, one leg red,
    // one blue, its poles lit.
    const { put, glow } = district('magnet')
    put(block(2.7, 0.62, 1.5, 0.94), '#5f6a94')
    glow(windows(2.7, 0.55, 1.5, 3))
    put(block(2.0, 0.22, 1.0, 0.9), '#8d99b8', 0, 0.62)
    for (const s of [-1, 1]) {
      const c = s < 0 ? '#e04457' : '#3f74e8'
      const arc = Array.from({ length: 6 }, (_, k): readonly [number, number, number] => {
        const a = (k / 5) * (Math.PI / 2)
        return [s * Math.cos(a) * 0.8, 2.35 + Math.sin(a) * 0.8, 0]
      })
      put(line([[s * 0.8, 1.5, 0], ...arc], 0.44), c, 0, 0, 0, 0, 0.8)
      glow(block(0.46, 0.34, 0.46), s * 0.8, 1.16, 0, 0, s < 0 ? undefined : '#5a8cff')
      put(bar([s * 1.05, 0.7, 0], [s * 1.02, 2.2, 0], 0.09), STEEL)
      put(column(8, 0.2, 0.15, 0.85), '#7c87ac', s * 1.75, 0, -0.75)
      glow(hoop(8, 0.18, 0.04, 0.05), s * 1.75, 0.85, -0.75)
    }
  }
  {
    // The Deep Mine: a headframe over the shaft, its wheel lit, a great drill
    // bit planted beside it, ore.
    const { put, glow } = district('drill')
    const W = '#a5815c'
    for (const s of [-1, 1]) {
      for (const q of [-1, 1]) put(bar([s * 0.75 - 0.4, 0, q * 0.6], [s * 0.2 - 0.4, 2.7, q * 0.28], 0.13, 0.1), W)
      put(bar([s * 0.55 - 0.4, 1.0, -0.48], [s * 0.55 - 0.4, 1.0, 0.48], 0.08), W)
      put(bar([-0.95, 1.0, s * 0.48], [0.15, 1.0, s * 0.48], 0.08), W)
      put(bar([-0.95, 1.0, s * 0.48], [-0.2, 2.6, s * 0.29], 0.06), W)
    }
    put(block(0.72, 0.14, 0.8), DARK, -0.4, 2.68)
    // The wheel stands on edge: a ring of bars, its spokes
    const rim = Array.from({ length: 13 }, (_, k): readonly [number, number, number] => [Math.cos(k * Math.PI / 6) * 0.42, 3.2 + Math.sin(k * Math.PI / 6) * 0.42, 0])
    glow(line(rim, 0.09), -0.4)
    for (let k = 0; k < 3; k++) put(bar([Math.cos(k * 1.05) * 0.4, 3.2 + Math.sin(k * 1.05) * 0.4, 0], [-Math.cos(k * 1.05) * 0.4, 3.2 - Math.sin(k * 1.05) * 0.4, 0], 0.05), W, -0.4)
    put(bar([-0.4, 0.1, 0], [-0.4, 2.7, 0], 0.05), '#c6d0e6')
    put(block(0.9, 0.5, 0.9, 0.9), '#6d5644', -0.4)
    glow(block(0.5, 0.36, 0.04), -0.4, 0.02, 0.47)
    // The bit: stepped cutters, each turned on from the one under it
    for (let k = 0; k < 5; k++) {
      const r = 0.12 + k * 0.115
      put(column(6, r, r + 0.17, 0.27), k & 1 ? '#c9932a' : '#f0c04a', 1.25, 0.05 + k * 0.27, 0.35, k * 0.42)
    }
    put(column(8, 0.36, 0.36, 0.3), STEEL, 1.25, 1.4, 0.35)
    glow(hoop(8, 0.4, 0.05, 0.05), 1.25, 1.5, 0.35)
    for (let k = 0; k < 4; k++) put(crag(k + 31, 0.42, 0.42, 6), k & 1 ? '#7a6450' : '#8f7456', -1.5 + k * 0.75, 0, 1.45 - (k % 2) * 0.25)
    for (let k = 0; k < 3; k++) glow(gem(0.09, 0.3), -1.15 + k * 0.75, 0.42, 1.4)
  }
  {
    // The Tidewater Locks: a striped lighthouse by a lock gate and its basin.
    const { put, glow } = district('tide')
    put(column(10, 0.8, 0.62, 0.35), '#6d78a0', -0.6, 0, -0.5)
    for (let k = 0; k < 5; k++) put(column(10, 0.5 - k * 0.05, 0.45 - k * 0.05, 0.5), k & 1 ? '#ff6a48' : '#f4f7ff', -0.6, 0.35 + k * 0.5, -0.5, 0, 0.85)
    put(column(10, 0.32, 0.46, 0.1), DARK, -0.6, 2.85, -0.5)
    glow(column(8, 0.22, 0.22, 0.36), -0.6, 2.95, -0.5)
    put(column(8, 0.36, 0, 0.34), '#e0523a', -0.6, 3.31, -0.5)
    // The basin: water a step under its rim, the gate across it
    put(block(2.7, 0.1, 1.3), '#7f8db2', 0.35, 0, 1.0)
    put(block(2.5, 0.03, 1.1), '#2fb4d8', 0.35, 0.1, 1.0, 0, 1)
    for (const s of [-1, 1]) {
      put(block(0.26, 0.85, 0.26), STEEL, 0.35, 0.1, 1.0 + s * 0.68)
      put(bar([0.35, 0.5, 1.0 + s * 0.55], [0.52, 0.5, 1.0], 0.62, 0.62), '#2f8fa0')
      glow(gem(0.08), 0.35, 1.05, 1.0 + s * 0.68)
    }
    glow(bar([-0.95, 0.12, 0.36], [1.65, 0.12, 0.36], 0.05))
    put(block(0.75, 0.45, 0.55), '#5f6a94', 1.15, 0, -0.6)
    put(block(0.85, 0.24, 0.65, 0.4), '#ff6a48', 1.15, 0.45, -0.6)
    glow(windows(0.75, 0.45, 0.55, 4), 1.15, 0, -0.6)
  }
  {
    // Blackout Boulevard: two dark towers in neon, a billboard, a hoop of light.
    const { put, glow } = district('neon')
    const CY = '#3ff4ff'
    put(block(1.05, 2.6, 1.05, 0.94), '#262a4a', -0.55, 0, -0.35)
    put(block(0.75, 0.9, 0.75, 0.9), '#31365c', -0.55, 2.6, -0.35)
    glow(windows(1.0, 2.5, 1.0, 21, 0.06, 0.15), -0.55, 0, -0.35)
    for (const y of [2.58, 3.48]) glow(hoop(4, y > 3 ? 0.56 : 0.8, 0.09, 0.07), -0.55, y, -0.35)
    put(bar([-0.55, 3.5, -0.35], [-0.55, 4.0, -0.35], 0.07, 0.02), STEEL)
    put(block(0.7, 1.7, 0.7), '#262a4a', 0.75, 0, -0.85)
    glow(windows(0.7, 1.7, 0.7, 12, 0.06, 0.15), 0.75, 0, -0.85, 0, CY)
    glow(hoop(4, 0.53, 0.08, 0.07), 0.75, 1.7, -0.85, 0, CY)
    for (const s of [-1, 1]) put(bar([0.95 + s * 0.45, 0, 0.75], [0.95 + s * 0.45, 0.95, 0.75], 0.08), STEEL)
    put(block(1.45, 0.86, 0.1), '#1c2040', 0.95, 0.85, 0.75)
    glow(block(1.3, 0.09, 0.03), 0.95, 1.52, 0.81)
    glow(line([[-0.5, 0, 0], [-0.3, 0.22, 0], [-0.1, 0.02, 0], [0.12, 0.34, 0], [0.3, 0.1, 0], [0.5, 0.26, 0]], 0.07), 0.95, 1.06, 0.83, 0, CY)
    glow(line(Array.from({ length: 11 }, (_, k): readonly [number, number, number] => [Math.cos(k * Math.PI / 10) * 0.62, Math.sin(k * Math.PI / 10) * 0.85, 0]), 0.09), -0.75, 0, 1.25)
  }
  {
    // The Rotor Run: a control tower under its glass, a quadcopter on the pad.
    const { put, glow } = district('rotor')
    put(column(8, 0.85, 0.7, 0.4), '#6d78a0')
    put(column(8, 0.42, 0.34, 2.1), '#dfe7f7', 0, 0.4)
    for (let k = 0; k < 4; k++) put(bar([Math.sin(k * 1.571) * 0.78, 0.35, Math.cos(k * 1.571) * 0.78], [Math.sin(k * 1.571) * 0.3, 1.9, Math.cos(k * 1.571) * 0.3], 0.13, 0.05), '#aab6d2')
    glow(column(8, 0.5, 0.78, 0.34, 0.17, 7), 0, 2.45)
    put(column(8, 0.36, 0.48, 0.12), '#ff9a3a', 0, 2.36)
    put(column(8, 1.15, 1.15, 0.13), '#ff9a3a', 0, 2.79)
    glow(hoop(8, 1.17, 0.07, 0.05), 0, 2.9)
    put(block(0.5, 0.18, 0.7, 0.8), '#4a5684', 0, 3.02)
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      put(bar([a * 0.15, 3.1, b * 0.2], [a * 0.52, 3.14, b * 0.52], 0.07), STEEL)
      glow(hoop(10, 0.27, 0.05, 0.05), a * 0.54, 3.15, b * 0.54)
    }
    for (const s of [-1, 1]) {
      put(column(8, 0.5, 0.46, 0.1), '#8d99b8', s * 1.5, 0, 0.9)
      glow(hoop(8, 0.4, 0.05, 0.03), s * 1.5, 0.1, 0.9)
    }
  }
  here = null

  // ── The city: blocks along ring roads, each house lit by its nearest
  //    sector's lamp ──
  const avoid: Array<[number, number, number]> = [[0, 0, 2.9], [sx, sz, 4.1]]
  const roads: Array<[number, number, number]> = []
  for (const s of SECTORS) {
    const [px, pz] = pos[s.id]
    const l = Math.hypot(px, pz)
    roads.push([px / l, pz / l, l])
    if (s.id !== 'fortress') avoid.push([px, pz, 2.95])
  }
  const cr = lcg(1234)
  const WALLS = ['#3a4482', '#46508e', '#333c74', '#4d5a86', '#55508f']
  /** One building of `h` on `w`: `kind` 0..1 picks its shape. Its parts, and its lights. */
  const tower = (body: (p: Part, c: string) => void, light: (p: Part) => void, w: number, h: number, kind: number, seed: number, wall: string, trim: string): void => {
    if (kind < 0.28) {
      // Setbacks: three tiers, a mast
      const tiers = [[1, 0, 0.55], [0.76, 0.55, 0.3], [0.5, 0.85, 0.15]] as const
      tiers.forEach(([q, y, t], k) => {
        body(block(w * q, h * t, w * q).at(0, h * y, 0), k === 2 ? trim : wall)
        if (k < 2) light(windows(w * q, h * t, w * q, seed + k).at(0, h * y, 0))
      })
      body(bar([0, h, 0], [0, h * 1.32, 0], 0.045, 0.015), '#c6d0e6')
      if (h > 1.4) light(gem(0.05).at(0, h * 1.34, 0))
    } else if (kind < 0.46) {
      // Eight sides, a lit crown
      light(column(8, w * 0.52, w * 0.52, h * 0.94, 0.13, seed))
      body(column(8, w * 0.58, w * 0.58, 0.07), trim)
      body(column(8, w * 0.57, w * 0.57, 0.06).at(0, h * 0.5, 0), trim)
      body(column(8, w * 0.57, w * 0.36, h * 0.1 + 0.05).at(0, h * 0.94, 0), trim)
      light(hoop(8, w * 0.6, 0.04, 0.045).at(0, h * 0.94, 0))
    } else if (kind < 0.62) {
      // Twins with a bridge
      for (const s of [-1, 1]) {
        const q = s < 0 ? h : h * 0.8
        body(block(w * 0.44, q, w * 0.72).at(s * w * 0.36, 0, 0), wall)
        light(windows(w * 0.44, q, w * 0.72, seed + s).at(s * w * 0.36, 0, 0))
        body(block(w * 0.3, 0.07, w * 0.5).at(s * w * 0.36, q, 0), trim)
      }
      body(block(w * 0.32, 0.1, w * 0.26).at(0, h * 0.6, 0), trim)
    } else if (kind < 0.8) {
      // A slab under a slanted roof, a fin of light down its edge
      body(block(w * 0.9, h * 0.86, w * 0.7, 1, w * 0.4), wall)
      light(windows(w * 0.9, h * 0.84, w * 0.7, seed))
      body(block(0.07, h * 0.86 + w * 0.5, w * 0.76).at(w * 0.48, 0, 0), trim)
      light(bar([w * 0.52, 0.05, w * 0.4], [w * 0.52, h * 0.86 + w * 0.5, w * 0.4], 0.035))
    } else if (kind < 0.92) {
      // A block and its pointed crown
      body(block(w * 0.86, h * 0.78, w * 0.86), wall)
      light(windows(w * 0.86, h * 0.78, w * 0.86, seed))
      body(block(w * 0.96, 0.06, w * 0.96).at(0, h * 0.78, 0), trim)
      body(block(w * 0.74, h * 0.3, w * 0.74, 0.12).at(0, h * 0.78 + 0.06, 0), trim)
      if (h > 1.2) light(gem(0.05).at(0, h * 1.08 + 0.14, 0))
    } else {
      // Low halls, plant on the roof
      const q = Math.min(h, 0.55)
      body(block(w * 1.15, q, w * 0.95), wall)
      light(windows(w * 1.15, q, w * 0.95, seed))
      body(block(w * 0.3, 0.12, w * 0.3).at(-w * 0.25, q, 0.02), trim)
      body(column(6, w * 0.16, w * 0.16, 0.18).at(w * 0.28, q, -w * 0.12), trim)
    }
  }
  const step = table ? 2.1 : low ? 1.5 : 1.02
  let seed = 0
  for (let r = 3.4; r < DIORAMA_R * 0.99; r += step) {
    const n = Math.floor((r * Math.PI * 2) / (step * 1.02))
    for (let k = 0; k < n; k++) {
      const a = ((k + (cr() - 0.5) * 0.24) / n) * Math.PI * 2
      const q = r + (cr() - 0.5) * 0.18
      const [x, z] = [Math.sin(a) * q, Math.cos(a) * q]
      const [f, g, kind] = [cr(), cr(), cr()]
      seed++
      // Empty lots, the landmarks' plinths, the avenues, the ring road
      if (f < 0.16 || Math.abs(q - RING_ROAD) < 0.5) continue
      if (avoid.some(([ax, az, ar]) => (x - ax) ** 2 + (z - az) ** 2 < ar * ar)) continue
      if (roads.some(([ux, uz, l]) => x * ux + z * uz > 0 && x * ux + z * uz < l && Math.abs(x * uz - z * ux) < 0.58)) continue
      // Tall downtown, round the lab; low out by the hills, and low to the south, where the camera stands
      const mid = 1 - Math.min(1, (q - 3) / (DIORAMA_R - 4))
      const h = 0.4 + (0.35 + 0.65 * mid) * g * g * 2.5 + mid * 0.35
      const w = 0.42 + cr() * 0.24
      // (Out at the rim: none half buried in a hill)
      if (slopeAt(x, z, 0) > h * 0.3) continue
      let best: Exclude<SectorId, 'fortress'> = 'scrapyard'
      let bd = Infinity
      for (const s of SECTORS) {
        if (s.id === 'fortress') continue
        const d = (pos[s.id][0] - x) ** 2 + (pos[s.id][1] - z) ** 2
        if (d < bd) { bd = d; best = s.id }
      }
      const col = SECTOR_GLOW[best]
      // Split each sector's windows by distance, so the wave crosses a sector.
      const band = Math.floor(Math.hypot(x - sx, z - sz) / 4)
      const wall = `#${new Color(WALLS[seed % WALLS.length]!).lerp(new Color(col), 0.1).getHexString()}`
      // (On the table a house is its hull and its windows; trim is lost at a hand's breadth)
      let hull = 0
      tower(
        (p, c) => { if (!table || hull++ < 1) toon.add(p.at(x, 0, z, a), c, 0.5) },
        p => { if (!table || hull++ === 1) lamp(`city-${best}-${band}`, col, best, p.at(x, 0, z, a), x, z) },
        table ? w * 1.7 : w, table ? h * 1.15 : h, table ? 0.8 : kind, seed, wall, seed % 3 ? '#7482b0' : '#8d99c4'
      )
    }
  }

  // ── Avenues (#112): dark roads from the lab out to each sector, a dashed
  //    centre line, a ring road; raised off the floor, never on it ──
  for (const [ux, uz, l] of roads) {
    const end = l - 2.2
    toon.add(strip(ux * 2.2, uz * 2.2, ux * end, uz * end, 0.5, 0.05), '#121735', 1)
    for (let d = 2.45; d < end - 0.2; d += table ? 1 : 0.5) lamp('roads', '#7fb8ff', 'lab', strip(ux * d, uz * d, ux * (d + 0.24), uz * (d + 0.24), 0.05, 0.09), ux * d, uz * d)
  }
  const roadSides = table ? 32 : 64
  for (let k = 0; k < roadSides; k++) {
    const p = (j: number, r: number): readonly [number, number, number] => [Math.sin((j / roadSides) * Math.PI * 2) * r, 0.02, Math.cos((j / roadSides) * Math.PI * 2) * r]
    toon.add(new Part().face([p(k, RING_ROAD + 0.25), p(k + 1, RING_ROAD + 0.25), p(k + 1, RING_ROAD - 0.25), p(k, RING_ROAD - 0.25)]), '#121735', 1)
  }

  // ── The relay ring: a mast by each sector, arcs of light hopping between them ──
  const relays = SECTORS.map(s => {
    const [x, z] = pos[s.id]
    const a = Math.atan2(z, x)
    const r = Math.hypot(x, z) * 0.62
    return { id: s.id, x: Math.cos(a) * r, z: Math.sin(a) * r }
  })
  relays.forEach((p, i) => {
    toon.add(column(6, 0.2, 0.16, 0.16).at(p.x, 0.02, p.z), '#8d99b8')
    toon.add(bar([p.x, 0.15, p.z], [p.x, HOP_Y - 0.12, p.z], 0.11, 0.05), '#c6d0e6', 0.8)
    const c = p.id === 'fortress' ? SPIRE_WHITE : SECTOR_GLOW[p.id as Exclude<SectorId, 'fortress'>]
    lamp(`relay-${p.id}`, c, p.id === 'fortress' ? 'spire' : p.id, gem(0.12, 0.34).at(p.x, HOP_Y, p.z), p.x, p.z)
    const q = relays[(i + 1) % relays.length]!
    // (`animate`'s pulses ride exactly this arc)
    lamp(`beam-${i}`, LAB_CYAN, 'relay', line(Array.from({ length: 11 }, (_, k): readonly [number, number, number] => {
      const f = k / 10
      return [p.x + (q.x - p.x) * f, HOP_Y + Math.sin(f * Math.PI) * HOP_UP, p.z + (q.z - p.z) * f]
    }), 0.03), (p.x + q.x) / 2, (p.z + q.z) / 2)
  })

  // ── Beyond the rim (solid look only): the rest of Cyber City ──
  // The bowl is only the valley's heart. Past its hills the city goes on —
  // skyscrapers climbing taller the farther they stand, between rolling
  // hills — up to a ring of mountains the fog turns to silhouettes. Without
  // it the aerial shot sees the diorama floating in bare sky. Kept low on
  // the south (the camera's side) so nothing stands in the shot.
  const outerGlow = new Soup()
  if (!holo) {
    const or = lcg(4242)
    const OUTER = 95
    toon.add(column(40, OUTER, OUTER, 0.4).at(0, -0.55, 0), '#181f42')
    // Hills between the rim and the towers, and mountains behind.
    const outerHills = low ? 12 : 22
    for (let k = 0; k < outerHills; k++) {
      const a = (k / outerHills) * Math.PI * 2 + or() * 0.25
      const r = DIORAMA_R * 1.55 + or() * 10
      const south = Math.max(0, Math.sin(a))
      const s = (4 + or() * 3) * (1 - 0.45 * south)
      const rise = s * (0.2 + (1 - south) * 0.34 + or() * 0.12)
      slope(a, r, s, 1.3, rise)
      toon.add(crag(k + 40, s, rise, 8, 1.3).at(Math.cos(a) * r, -0.2, Math.sin(a) * r, -a), '#2d3468', 0.45)
    }
    const peaks = low ? 12 : 22
    for (let k = 0; k < peaks; k++) {
      const a = (k / peaks) * Math.PI * 2 + or() * 0.2
      const r = 66 + or() * 18
      const s = 13 + or() * 8
      const rise = s * (0.9 + or() * 0.8)
      slope(a, r, s, 1.2, rise)
      toon.add(crag(k + 70, s, rise, 9, 1.2).at(Math.cos(a) * r, -0.3, Math.sin(a) * r, -a), '#2a3164', 0.4)
    }
    // The skyscrapers: the city's own shapes, grown up.
    const WIN = ['#ffd98a', '#7fe8ff', '#ff7ad8', '#b8a6ff']
    const want = low ? 32 : 84
    let built = 0
    for (let tries = 0; tries < 400 && built < want; tries++) {
      const a = or() * Math.PI * 2
      const r = DIORAMA_R * 1.45 + Math.pow(or(), 0.8) * 42
      const x = Math.cos(a) * r
      const z = Math.sin(a) * r
      // The camera's corridor: it flies in from the south, over +z.
      if (z > 0 && Math.abs(x) < 16) continue
      const south = Math.max(0, Math.sin(a))
      const far = (r - DIORAMA_R * 1.45) / 42
      const h = (2 + far * 8 + or() * or() * 6) * (1 - 0.75 * south)
      const w = 1.3 + or() * 1.3
      const win = WIN[Math.floor(or() * WIN.length)]!
      const [kind, tint] = [Math.min(0.91, or()), or()]
      // On flat ground only, clear of every hill's and mountain's foot, and of the others.
      if (slopeAt(x, z, w * 0.8) > 0 || stood.some(([ox, oz, ow]) => Math.hypot(x - ox, z - oz) < (w + ow) * 0.75)) continue
      stood.push([x, z, w])
      built++
      // (Built small and scaled: the panes grow with the tower, so they still read from afar)
      const S = 2.6
      tower(
        (p, c) => toon.add(scaled(p, S).at(x, -0.2, z, a), c, 0.4),
        p => outerGlow.add(scaled(p, S).at(x, -0.2, z, a), win, 1),
        w / S, h / S, kind, built, tint < 0.5 ? '#2f3772' : '#3b437c', '#56629a'
      )
    }
  }

  // ── Assemble ──
  // (Small and rough on the table: brighter)
  const body = table ? HOLO_BODY * 1.7 : HOLO_BODY
  const city = holo ? new HoloCity(table ? 0.05 : 0) : null
  const toonGeo = toon.toon()
  const bodyLamp = city?.lamp(new Color(LAB_CYAN), body) ?? 0
  if (city) city.add(toonGeo, bodyLamp)
  else {
    root.add(new Mesh(toonGeo, toonVC()))
    const ol = new Mesh(toon.hull(), outlineMat(0.022))
    ol.renderOrder = -1
    root.add(ol)
  }
  const lamps: Lamp[] = []
  for (const [, e] of lampGeos) {
    const mat = city ? { color: new Color(e.color) } : lampMaterial({ color: new Color(e.color) })
    if (city) city.add(e.soup.lamp(), city.lamp(mat.color))
    else root.add(new Mesh(e.soup.lamp(), mat as MeshBasicMaterial))
    const cx = e.cx / e.n
    const cz = e.cz / e.n
    lamps.push({ mat, base: new Color(e.color), dist: Math.hypot(cx - sx, cz - sz), sector: e.sector })
  }
  const reach = Math.max(...lamps.map(l => l.dist)) + 1
  // The outer city's windows: one mesh, not a lamp (the ring's reach stays
  // the bowl's); they redden once the ring has rolled over the bowl.
  const outerMat = lampMaterial({ vertexColors: true })
  outerMat.userData.own = true
  if (!outerGlow.empty) root.add(new Mesh(outerGlow.lamp(true), outerMat))

  // The turning coil and the drifting airships (both lamps of their own).
  const own = (p: Part): BufferGeometry => { const s = new Soup(); s.add(p, '#ffffff', 1); return s.lamp() }
  const voltMat = new MeshBasicMaterial({ color: new Color(SECTOR_GLOW.volt), toneMapped: false })
  const coil = new Group()
  const voltLamp = city?.lamp(voltMat.color) ?? 0
  for (let k = 0; k < 3; k++) {
    const m = new Mesh(own(hoop(table ? 8 : 18, 0.95 - k * 0.14, 0.07, 0.06)), voltMat)
    m.position.y = (k - 2) * 0.55
    m.rotation.x = (k - 1) * 0.26
    m.updateMatrix()
    if (city) city.add(m.geometry, voltLamp, 0, m.matrix)
    else coil.add(m)
  }
  coil.position.set(coilAt[0], coilAt[1], coilAt[2])
  if (!city) root.add(coil)
  moving.coil = coil
  lamps.push({ mat: voltMat, base: new Color(SECTOR_GLOW.volt), dist: Math.hypot(coilAt[0] - sx, coilAt[2] - sz), sector: 'volt' })
  const shipMat = new MeshBasicMaterial({ color: new Color(SECTOR_GLOW.gale), toneMapped: false })
  const hull = new Soup()
  // An airship: its gas bag drawn out in rings, fins, a gondola under it
  const bag = ([[-0.95, 0.04], [-0.62, 0.24], [-0.1, 0.34], [0.42, 0.29], [0.78, 0.15], [0.95, 0.03]] as const)
  const rib = (k: number, j: number): readonly [number, number, number] => [bag[j]![0], Math.sin((k / 8) * Math.PI * 2) * bag[j]![1], Math.cos((k / 8) * Math.PI * 2) * bag[j]![1]]
  for (let j = 0; j + 1 < bag.length; j++) {
    for (let k = 0; k < 8; k++) hull.add(new Part().face([rib(k, j), rib(k, j + 1), rib(k + 1, j + 1), rib(k + 1, j)], 0.5 + 0.5 * Math.sin(((k + 0.5) / 8) * Math.PI * 2)), k & 1 ? '#dfe7f7' : '#b4c0dc')
  }
  for (let k = 0; k < 4; k++) {
    const [u, v] = [Math.sin(k * 1.571), Math.cos(k * 1.571)]
    hull.add(bar([-0.55, u * 0.18, v * 0.18], [-0.95, u * 0.36, v * 0.36], 0.12, 0.05), '#ff9a5a')
  }
  hull.add(block(0.4, 0.13, 0.16).at(0.05, -0.46, 0), '#5d6b98')
  const hullGeo = hull.toon()
  const stripe = own(bar([-0.16, -0.39, 0.09], [0.26, -0.39, 0.09], 0.05).add(bar([-0.16, -0.39, -0.09], [0.26, -0.39, -0.09], 0.05)).add(gem(0.06).at(0.98, 0, 0)).add(gem(0.05).at(-0.98, 0, 0)))
  const shipLamp = city?.lamp(shipMat.color) ?? 0
  for (let k = 0; k < 2; k++) {
    const ship = new Group()
    if (city) {
      city.add(hullGeo.clone(), bodyLamp, 1 + k)
      city.add(stripe.clone(), shipLamp, 1 + k)
    } else ship.add(new Mesh(hullGeo, toonVC()), new Mesh(stripe, shipMat))
    ship.userData.base = [pos.gale[0] + (k ? 2.4 : -2.2), 4.0 + k * 0.7, pos.gale[1] + (k ? -1.6 : 1.8)]
    if (!city) root.add(ship)
    moving.ships.push(ship)
  }
  lamps.push({ mat: shipMat, base: new Color(SECTOR_GLOW.gale), dist: Math.hypot(pos.gale[0] - sx, pos.gale[1] - sz), sector: 'gale' })

  // The Red Signal's shock-ring (solid) / the Fortress shield (holo).
  const ringMat = new MeshBasicMaterial({
    color: new Color(VEX_RED), transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, toneMapped: false
  })
  const ring = new Mesh(new RingGeometry(0.86, 1, 64, 1), ringMat)
  ring.rotation.x = -Math.PI / 2
  ring.position.set(sx, 0.35, sz)
  ring.visible = false
  root.add(ring)
  // (Seen from both sides: its far half shines through the near one.)
  const shieldLamp = city?.lamp(new Color(VEX_RED), 0.35) ?? 0
  if (city) city.add(dome(3.4, Math.PI / 2, table ? 12 : 24, table ? 5 : 10), shieldLamp, -1, new Matrix4().makeTranslation(sx, cliffH - 0.2, sz), true)
  // Beam pulses hopping round the ring.
  const hopMat = new MeshBasicMaterial({ color: new Color('#e8fbff'), toneMapped: false })
  const hops = (city ? [] : [0, 1, 2]).map(() => {
    const m = new Mesh(own(gem(0.13, 0.4)), hopMat)
    root.add(m)
    return m
  })

  if (city) root.add(city.build())

  const red = new Color(VEX_RED)
  const blue = new Color(CLEARED_BLUE)
  const tmp = new Color()
  let signalOn = 0

  return {
    root,
    spire,
    spireTip,
    skyline: stood,
    scrapyard: { x: pos.scrapyard[0], y: 0, z: pos.scrapyard[1] },
    reach,
    sectorPos: (id) => ({ x: pos[id][0], y: id === 'fortress' ? cliffH : 0, z: pos[id][1] }),
    sectorTop: id => tops[id],
    setProgress: (freed, hot, next, t) => {
      signalOn = 0
      ring.visible = false
      hopMat.color.set('#e8fbff')
      outerMat.color.set('#ffffff')
      for (const l of lamps) {
        if (l.sector === 'lab') { l.mat.color.copy(l.base); continue }
        // The Spire is Vex's until the end.
        if (l.sector === 'spire' || l.sector === 'relay') { l.mat.color.copy(red); continue }
        if (l.sector === hot) l.mat.color.copy(blue).lerp(tmp.set('#ffffff'), 0.5 + 0.5 * Math.sin(t * 9))
        else if (freed.has(l.sector)) l.mat.color.copy(blue)
        else if (l.sector === next) l.mat.color.copy(red).multiplyScalar(0.75 + 0.45 * (0.5 + 0.5 * Math.sin(t * 5)))
        else l.mat.color.copy(red).multiplyScalar(0.4)
      }
    },
    setSignal: (k, flash) => {
      signalOn = k
      const front = k * reach
      for (const l of lamps) {
        if (l.sector === 'lab') continue
        if (l.sector === 'spire') {
          l.mat.color.copy(l.base).lerp(red, Math.max(flash, k > 0 ? 1 : 0))
          continue
        }
        // Flips as the ring's front passes, with a short flicker.
        const past = front - l.dist
        const f = past <= 0 ? 0 : past > 1.2 ? 1 : (Math.sin(past * 40) > 0 ? 1 : 0.3)
        l.mat.color.copy(l.base).lerp(red, f)
      }
      ring.visible = k > 0 && k < 1
      ring.scale.setScalar(Math.max(0.01, front))
      ringMat.opacity = 0.9 * (1 - k * 0.6)
      hopMat.color.copy(tmp.set('#e8fbff')).lerp(red, k > 0.15 ? 1 : 0)
      outerMat.color.set('#ffffff').lerp(red, Math.min(1, Math.max(0, (k - 0.6) / 0.4)) * 0.85)
    },
    setFreed: (k) => {
      signalOn = 0
      const front = k * reach
      for (const l of lamps) {
        if (l.sector === 'lab') continue
        if (l.sector === 'spire') {
          l.mat.color.copy(red).lerp(tmp.set(SPIRE_WHITE), Math.min(1, k * 4))
          continue
        }
        // Back to its own colour as the white front passes, with a flicker.
        const past = front - l.dist
        const f = past <= 0 ? 0 : past > 1.2 ? 1 : (Math.sin(past * 40) > 0 ? 1 : 0.3)
        l.mat.color.copy(red).lerp(l.base, f)
      }
      ring.visible = k > 0 && k < 1
      ring.scale.setScalar(Math.max(0.01, front))
      ringMat.color.set('#ffffff')
      ringMat.opacity = 0.9 * (1 - k * 0.6)
      hopMat.color.set('#e8fbff')
      outerMat.color.set('#ffffff')
    },
    animate: (t) => {
      if (moving.coil) moving.coil.rotation.y = t * 2.2
      moving.ships.forEach((s, i) => {
        const b = s.userData.base as [number, number, number]
        s.position.set(b[0] + Math.sin(t * 0.4 + i * 2) * 0.8, b[1] + Math.sin(t * 1.1 + i) * 0.15, b[2] + Math.cos(t * 0.4 + i * 2) * 0.5)
        s.rotation.y = t * 0.2 + i * 2
        city?.movers[1 + i]!.set(s.position.x, s.position.y, s.position.z, s.rotation.y)
      })
      city?.movers[0]!.set(coilAt[0], coilAt[1], coilAt[2], coil.rotation.y)
      // Hops: each pulse runs one relay-to-relay leg, then the next.
      hops.forEach((m, i) => {
        const u = t * 1.4 + i * (relays.length / hops.length)
        const leg = Math.floor(u) % relays.length
        const f = u - Math.floor(u)
        const p = relays[leg]!
        const q = relays[(leg + 1) % relays.length]!
        m.position.set(p.x + (q.x - p.x) * f, HOP_Y + Math.sin(f * Math.PI) * HOP_UP, p.z + (q.z - p.z) * f)
        m.visible = signalOn < 0.3
      })
    },
    setHolo: (t, scrapBlink) => {
      for (const l of lamps) {
        if (l.sector === 'lab') l.mat.color.copy(l.base)
        else if (l.sector === 'scrapyard') {
          l.mat.color.copy(red).lerp(tmp.set(LAB_CYAN), scrapBlink * (0.6 + 0.4 * Math.sin(t * 14)))
        } else l.mat.color.copy(red).multiplyScalar(0.8)
      }
      if (!city) return
      city.strength[shieldLamp] = 0.28 + Math.sin(t * 5) * 0.06
      city.strength[bodyLamp] = body + Math.sin(t * 23) * 0.02
    }
  }
}

/** Dispose the diorama's geometries and materials. */
export const disposeDiorama = (d: Diorama): void => {
  d.root.traverse((o) => {
    const m = o as Mesh
    if (m.geometry) m.geometry.dispose()
    const mat = m.material as Material | Material[] | undefined
    if (mat instanceof ShaderMaterial && mat.uniforms.uLamp) mat.dispose()
    if (mat && !Array.isArray(mat) && mat instanceof MeshBasicMaterial && (mat.vertexColors === false || mat.userData.own)) mat.dispose()
  })
}
