import { Color, type Vector3 } from 'three'
import { RigBuilder, sph, ell, cap, torus, rcyl, rcone, rbox, paintBy, pose, nudge, scaleBone, type Rig } from '../kit'
import { HOUND_BONES } from '../figureBones'
import { followPose } from '../follow'

/**
 * ─── The Steel Hound (the Blaze Refinery's challenge mini-boss) ─────────────
 *
 * A furnace on four legs: a soot-black iron hound the size of a pony, its
 * molten core glowing through a grille on its back and through the vents
 * down its flanks, a firebox of a head with ember eyes and a jaw that drops
 * open on a glowing throat, two exhaust stacks on its shoulders and a tail
 * of chain links with an ember at the tip. Nothing of the Blaze Master's
 * humanoid frame: it runs, crouches, lunges and howls.
 *
 * One skinned rig like every machine (`models/kit.ts`). The pose takes what
 * the AI is doing (`HoundPose`): its gait, the crouch before a lunge, the
 * lunge itself, the breath's wind-up and blast, the howl. Every tell is
 * BIG — a crouch drops the body a third of its height, the breath throws the
 * head back and opens the jaw — and the glow material brightens with it
 * (`heat`), so a ten-year-old reads "it is about to do something" from
 * across the room.
 *
 * It moves as a dog does (owner, 2026-12-24): a trot on the diagonal pairs, a
 * gallop of two flights a bound with its back bending under it, knees forward
 * and hocks back, every paw planted by its own two or three joint solve; neck,
 * head and tail follow after.
 *
 * Proportions in metres at scale 1: shoulder ~1.25 m, nose to tail ~2.6 m.
 */

export const HOUND_COLORS = {
  iron: '#5a4842',
  soot: '#2c2426',
  plate: '#9a5a32',
  brass: '#c27a2c',
  molten: '#ff7a1a',
  core: '#ffd24a',
  eye: '#fff06a'
}

/** What the AI tells the pose (all 0..1 unless said). */
export interface HoundPose {
  /** Locomotion: how much it is running, and its gait phase (radians). */
  run: number
  phase: number
  /** The lunge's tell: the body drops, hind legs coil. */
  crouch: number
  /** Mid-lunge: stretched out flat. */
  lunge: number
  /** The flame breath's wind-up (head back, jaw opening, chest swelling). */
  inhale: number
  /** The breath itself (head forward and low, jaw wide). */
  breath: number
  /** The howl (head up, jaw open). */
  howl: number
  /** Glow strength: 1 at rest, up to ~2.4 at a tell's peak. */
  heat: number
  /** Death throes: its legs give way, fore then hind. */
  dying: number
  time: number
  /** Which way it goes, against its facing (−1..1): ahead, and to its +X side. */
  fwd: number
  side: number
  /** The lunge's gallop, in bounds (0 the hind legs push off, 0.45 the fore legs land). */
  bound: number
  /** Digging its paws in after a lunge. */
  brake: number
  /** Where it looks, off its facing (rad), and how fast it turns (−1..1). */
  look: number
  turn: number
  /** A hit's jolt; stunned. */
  flinch: number
  daze: number
  /** Its jaws wide open and its head up, coming down on its prey; then shut on it, its head tearing. */
  bite: number
  snap: number
}

export const newHoundPose = (): HoundPose => ({
  run: 0, phase: 0, crouch: 0, lunge: 0, inhale: 0, breath: 0, howl: 0, heat: 1, dying: 0, time: 0,
  fwd: 1, side: 0, bound: 0, brake: 0, look: 0, turn: 0, flinch: 0, daze: 0, bite: 0, snap: 0
})

/** Body (hips) height at rest (m). */
const HIP = 1.02

/** It is drawn this much over its build size (the hit volume and weak spot
 *  in `sim/miniBoss/steelHound.ts` are measured at this size). */
export const HOUND_SCALE = 1.15

export const buildSteelHound = (c = HOUND_COLORS): Rig => {
  const rig = steelHoundParts(c).build({ outline: 0.022, height: 1.6 * HOUND_SCALE })
  rig.root.scale.setScalar(HOUND_SCALE)
  return rig
}

/** The hound's rig, its parts laid on its bones, not yet built (the
 *  z-fighting test reads its parts). */
export const steelHoundParts = (c = HOUND_COLORS): RigBuilder => {
  const b = new RigBuilder()
  for (const [name, parent, at] of HOUND_BONES) b.bone(name, parent, [...at])

  // ── The body: an iron furnace on its side ──
  b.part('body', rbox(0.84, 0.66, 1.04, 0.38), c.iron, { p: [0, 0, 0.19] })
  b.part('rump', rbox(0.78, 0.62, 0.74, 0.42), c.iron, { p: [0, -0.05, -0.04] })
  // Belly plate and chest barrel.
  b.part('body', ell(0.38, 0.22, 0.6), c.soot, { p: [0, -0.3, 0.02] })
  b.part('body', ell(0.46, 0.44, 0.4), c.plate, { p: [0, 0.04, 0.52] })
  // The furnace door on its chest: the fire showing through three bars, so
  // the hound glows from the front as well as from its back.
  b.part('body', ell(0.24, 0.2, 0.08), c.molten, { p: [0, 0.02, 0.9], glow: true, outline: false })
  for (let k = 0; k < 3; k++) b.part('body', cap(0.03, 0.4, 6, 2), c.soot, { p: [0, -0.1 + k * 0.12, 0.95], r: [0, 0, Math.PI / 2] })
  // The molten core, glowing up through a grille on its back.
  b.part('body', ell(0.3, 0.13, 0.46), c.core, { p: [0, 0.33, -0.08], glow: true, outline: false })
  for (let k = 0; k < 4; k++) b.part('body', cap(0.035, 0.56, 6, 2), c.soot, { p: [0, 0.4, -0.38 + k * 0.2], r: [0, 0, Math.PI / 2] })
  b.part('body', torus(0.34, 0.045, 8, 22), c.brass, { p: [0, 0.37, -0.08], r: [Math.PI / 2, 0, 0], s: [1, 1.45, 1] })
  // Flank vents: three glowing slots a side, a brass rim round each run.
  b.mirror((s) => {
    for (let k = 0; k < 3; k++) {
      b.part('body', rbox(0.06, 0.08, 0.22, 0.4), c.molten, { p: [s * 0.425, 0.08 - k * 0.12, -0.12 - k * 0.04], glow: true, outline: false })
    }
    b.part('body', rbox(0.05, 0.44, 0.4, 0.5), c.brass, { p: [s * 0.4, -0.04, -0.16] })
    // Exhaust stacks on the shoulders, embers at their mouths.
    b.part('body', rcyl(0.08, 0.36, 0.03, 10), c.soot, { p: [s * 0.24, 0.48, 0.34], r: [-0.35, 0, s * 0.18] })
    b.part('body', sph(0.06, 8, 6), c.molten, { p: [s * 0.27, 0.68, 0.27], glow: true, outline: false })
  })

  // ── The neck and the firebox head ──
  b.part('neck', cap(0.2, 0.3, 10, 3), c.iron, { p: [0, 0.12, 0.12], r: [0.9, 0, 0] })
  b.part('neck', torus(0.2, 0.04, 6, 18), c.brass, { p: [0, 0.16, 0.18], r: [0.9, 0, 0] })
  b.part('head', rbox(0.52, 0.38, 0.56, 0.4), c.iron, { p: [0, 0.02, 0.12] })
  // Brow plates over the ember eyes, ears swept back.
  b.part('head', rbox(0.56, 0.08, 0.2, 0.5), c.plate, { p: [0, 0.2, 0.28], r: [0.25, 0, 0] })
  b.mirror((s) => {
    b.part('head', ell(0.095, 0.075, 0.05), c.eye, { p: [s * 0.15, 0.1, 0.39], glow: true, outline: false })
    b.part('head', rcone(0.09, 0.015, 0.34, 0.02, 8), c.soot, { p: [s * 0.18, 0.26, -0.06], r: [-1.05, 0, s * 0.3] })
  })
  // The snout and the upper teeth; the throat glows between the jaws.
  b.part('head', rbox(0.38, 0.2, 0.3, 0.45), c.plate, { p: [0, -0.04, 0.44] })
  b.part('head', ell(0.15, 0.1, 0.2), c.molten, { p: [0, -0.12, 0.3], glow: true, outline: false })
  for (let k = 0; k < 4; k++) b.part('head', rcone(0.03, 0.004, 0.08, 0.005, 6), '#f4ead8', { p: [-0.12 + k * 0.08, -0.16, 0.54], r: [Math.PI, 0, 0], outline: false })
  b.part('jaw', rbox(0.34, 0.1, 0.4, 0.45), c.iron, { p: [0, -0.04, 0.3] })
  for (let k = 0; k < 3; k++) b.part('jaw', rcone(0.028, 0.004, 0.07, 0.005, 6), '#f4ead8', { p: [-0.08 + k * 0.08, 0.04, 0.46], outline: false })

  // ── The tail: chain links, an ember at the tip ──
  b.part('tail0', cap(0.07, 0.26, 6, 2), c.soot, { p: [0, 0, -0.15], r: [Math.PI / 2, 0, 0] })
  b.part('tail1', cap(0.06, 0.24, 6, 2), c.iron, { p: [0, 0, -0.14], r: [Math.PI / 2, 0, 0] })
  b.part('tail2', cap(0.05, 0.18, 6, 2), c.soot, { p: [0, 0, -0.1], r: [Math.PI / 2, 0, 0] })
  b.part('tail2', sph(0.1, 10, 8), c.molten, { p: [0, 0, -0.28], glow: true, outline: false })

  // ── The legs: heavy haunches, plated shins, broad paws with claws ──
  for (const [bone, , at] of HOUND_BONES) {
    if (!/^(shin|hock|paw)/.test(bone)) continue
    // The piece of leg that ends at this joint, laid along it
    const on = HOUND_BONES.find(q => q[0] === bone)![1]!
    const r = on.startsWith('thighH') ? 0.14 : on.startsWith('thigh') ? 0.125 : on.startsWith('shin') ? 0.09 : 0.075
    b.part(on, cap(r, Math.hypot(at[1], at[2]) - r * 0.6, 10, 3), on.startsWith('thigh') ? c.iron : c.soot, { p: [0, at[1] / 2, at[2] / 2], r: [slantOf(at), 0, 0] })
  }
  b.mirror((s, t) => {
    for (const end of ['F', 'H'] as const) {
      b.part(`thigh${end}${t}`, end === 'F' ? ell(0.16, 0.17, 0.17) : ell(0.17, 0.2, 0.22), c.plate, { p: [s * 0.02, 0.01, end === 'F' ? 0 : 0.02] })
      b.part(`shin${end}${t}`, ell(0.105, 0.12, 0.12), c.plate, { p: [0, -0.02, end === 'F' ? -0.02 : 0.03] })
      b.painted(`paw${end}${t}`, paintBy(ell(0.15, 0.08, 0.2), (_x, y) => (y > 0.02 ? c.plate : c.soot)), { p: [0, -0.04, 0.06] })
      for (let k = 0; k < 3; k++) b.part(`paw${end}${t}`, rcone(0.03, 0.004, 0.1, 0.005, 6), '#d8cfc0', { p: [-0.07 + k * 0.07, -0.07, 0.24], r: [Math.PI / 2, 0, 0], outline: false })
    }
    b.part(`hockH${t}`, ell(0.09, 0.09, 0.09), c.plate, { p: [0, 0.01, -0.02] })
  })
  return b
}

const _heat = new Color()

// ─── Its legs ────────────────────────────────────────────────────────────────

/** How a piece of leg slants at rest: the turn about X that lays "straight down" along it. */
const slantOf = (at: readonly [number, number, number] | Readonly<ArrayLike<number>>): number => Math.atan2(-at[2]!, -at[1]!)
const seg = (name: string): { at: readonly number[]; long: number; slant: number } => {
  const at = HOUND_BONES.find(q => q[0] === name)![2]
  return { at, long: Math.hypot(at[1]!, at[2]!), slant: slantOf(at) }
}
const FORE = { hip: seg('thighFL'), upper: seg('shinFL'), lower: seg('pawFL') }
const HIND = { hip: seg('thighHL'), upper: seg('shinHL'), lower: seg('hockHL'), foot: seg('pawHL') }
const SPINE = seg('rump').at
/** An ankle over the floor, and the toes it rolls over, ahead of it (m, at scale 1). */
const ANKLE = 0.12
const TOE = 0.24
/** Where a paw stands (z, at scale 1): under the shoulder, a little behind the hip. */
const STAND = { F: 0.42, H: -0.57 }

/** Its trot: how far `phase` turns a metre of floor (rad), and the share of a
 *  stride a paw is down; what one covers meanwhile, half of it (at scale 1). */
export const HOUND_GAIT = 3
const DOWN = 0.42
const REACH = ((Math.PI * 2) / HOUND_GAIT) * DOWN / 2 / HOUND_SCALE
/** A bound of its gallop (m of floor), the share a paw is down, and half of that. */
export const HOUND_BOUND = 6
const PUSH = 0.18
const LEAP = (HOUND_BOUND * PUSH) / 2 / HOUND_SCALE

const TAU = Math.PI * 2
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k
const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x))
const sm = (a: number, b: number, x: number): number => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u) }
const turnOf = (x: number): number => x - Math.floor(x)

/** One paw's way round its stride, `u` 0..1 from where it lands: how far ahead
 *  of its place (in half strides), its height (of the highest) and its heel's lift (rad). */
interface Step { at: number; lift: number; heel: number }
const step = (u: number, down: number, fling: number): Step => {
  if (u < down) return { at: 1 - (2 * u) / down, lift: 0, heel: 0.7 * sm(0.5, 1, u / down) }
  const v = (u - down) / (1 - down)
  return {
    // (it swings on behind before it comes, and reaches out before it lands)
    at: -Math.cos(Math.PI * v) - fling * Math.sin(TAU * v),
    lift: Math.sin(Math.PI * v) ** 1.3,
    heel: 0.7 * (1 - sm(0, 0.8, v)) + 0.75 * Math.sin(Math.PI * Math.min(1, v / 0.85))
  }
}

/** Two pieces of leg from a joint to a point `dz` ahead of and `dy` under it: the
 *  way each points (rad from straight down); `bend` 1, their joint forward, −1 back. */
const _two: [number, number] = [0, 0]
const reachTo = (l1: number, l2: number, dz: number, dy: number, bend: 1 | -1): [number, number] => {
  // (short of dead straight, where a joint would snap open and shut in a frame)
  const full = l1 + l2
  const near = full * 0.93
  const far = Math.max(Math.hypot(dz, dy), Math.abs(l1 - l2) + 0.03)
  const d = far <= near ? far : near + (full - near) * 0.9 * (1 - Math.exp((near - far) / ((full - near) * 0.9)))
  const way = Math.atan2(-dz, dy)
  _two[0] = way - bend * Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1))
  _two[1] = way + bend * Math.acos(clamp((l2 * l2 + d * d - l1 * l1) / (2 * l2 * d), -1, 1))
  return _two
}

/** How the body stands this frame: what the legs hang from. */
interface Trunk { x: number; y: number; z: number; pitch: number; yaw: number; roll: number; bend: number; sway: number }

/**
 * Every paw is put where it belongs — flat on the floor while it carries the
 * body, rolled over its toes as it leaves, folded back as it comes forward —
 * and its leg bends to get it there, the way that leg bends.
 */
const plantPaws = (rig: Rig, p: HoundPose, b: Trunk, trot: number): void => {
  const L = p.lunge
  const coil = Math.max(p.crouch, p.inhale * 0.35)
  for (const end of ['F', 'H'] as const) {
    const fore = end === 'F'
    const up = b.pitch + (fore ? 0 : b.bend)
    for (const [t, sx] of [['L', -1], ['R', 1]] as const) {
      // The shoulder, or the hip on the bent back, over the floor
      let y = FORE.hip.at[1]!
      let z = FORE.hip.at[2]!
      if (!fore) {
        const h = HIND.hip.at
        y = SPINE[1]! + h[1]! * Math.cos(b.bend) - h[2]! * Math.sin(b.bend)
        z = SPINE[2]! + h[1]! * Math.sin(b.bend) + h[2]! * Math.cos(b.bend)
      }
      const wide = sx * 0.36
      const hy = HIP + b.y + y * Math.cos(b.pitch) - z * Math.sin(b.pitch) + wide * Math.sin(b.roll)
      const hz = b.z + y * Math.sin(b.pitch) + z * Math.cos(b.pitch) - wide * Math.sin(b.yaw + (fore ? 0 : b.sway))
      const hx = b.x + z * Math.sin(b.yaw) + (fore ? 0 : (HIND.hip.at[2]!) * Math.sin(b.sway))
      // Diagonal pairs at a trot; at a gallop both hind legs, then both fore legs
      const a = step(turnOf(p.phase / TAU + (fore === (t === 'L') ? 0 : 0.5)), DOWN, 0)
      const g = step(turnOf(p.bound - (fore ? 0.45 : 0) - (t === 'L' ? 0 : 0.045)), PUSH, 0.3)
      const go = a.at * REACH * trot
      const lift = a.lift * 0.15 * trot + g.lift * 0.14 * L
      const heel = a.heel * trot + g.heel * L + 0.4 * p.dying * (fore ? 1 : 0.4)
      const home = STAND[end] + (fore ? 0.16 * coil + 0.08 * p.breath + 0.3 * p.brake + 0.22 * p.dying : 0.13 * p.crouch + 0.05 * p.inhale + 0.2 * p.brake + 0.06 * p.howl + 0.16 * p.dying)
      const pz = home + go * p.fwd + g.at * LEAP * L
      const px = go * p.side + sx * (0.07 * p.daze + 0.1 * p.dying + 0.03 * coil)
      // (never folded tighter than the leg can)
      const sole = ANKLE * Math.cos(heel) + TOE * Math.sin(heel) + 0.015 * p.dying
      const ay = Math.max(sole, Math.min(sole + lift, hy - 0.34))
      const az = pz + TOE - TOE * Math.cos(heel) + ANKLE * Math.sin(heel)
      const dy = hy - ay
      const out = Math.atan2(px - hx, Math.max(0.2, dy)) - b.roll
      if (fore) {
        const [q1, q2] = reachTo(FORE.upper.long, FORE.lower.long, az - hz, dy, -1)
        const u1 = q1 - FORE.upper.slant
        const u2 = q2 - FORE.lower.slant
        pose(rig, `thighF${t}`, u1 - up, 0, out)
        pose(rig, `shinF${t}`, u2 - u1, 0, 0)
        pose(rig, `pawF${t}`, heel - u2, 0, 0)
        continue
      }
      // The foot over the toes: upright as it stands, its hock down and back as
      // the leg folds, forward over the toes as it pushes off
      const low = clamp((0.8 - dy) / 0.4, 0, 1)
      const foot = clamp(-0.06 - 0.95 * low + 0.5 * clamp((hz - az) / 0.45, -0.4, 1) + 0.35 * (a.lift * trot + g.lift * L), -1.15, 0.9)
      const [q1, q2] = reachTo(HIND.upper.long, HIND.lower.long, az + HIND.foot.long * Math.sin(foot) - hz, dy - HIND.foot.long * Math.cos(foot), 1)
      const u1 = q1 - HIND.upper.slant
      const u2 = q2 - HIND.lower.slant
      pose(rig, `thighH${t}`, u1 - up, 0, out)
      pose(rig, `shinH${t}`, u2 - u1, 0, 0)
      pose(rig, `hockH${t}`, foot - u2, 0, 0)
      pose(rig, `pawH${t}`, heel - foot, 0, 0)
    }
  }
}

// ─── The whole of it ─────────────────────────────────────────────────────────

/** How quickly what hangs off the body follows it (1/s). */
const LAG = { neck: 17, head: 13, jaw: 26, tail0: 12, tail1: 8, tail2: 5.5 }
const _t: Trunk = { x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0, bend: 0, sway: 0 }

/**
 * Pose the hound for this frame. Every channel eases (the AI hands over
 * eased values), so nothing pops between states.
 */
export const poseSteelHound = (rig: Rig, p: HoundPose): void => {
  const T = p.time
  const L = p.lunge
  const trot = sm(0, 0.6, p.run) * (1 - clamp(L, 0, 1))
  const { crouch, inhale, breath, howl, brake, daze, dying, flinch, bite, snap } = p
  const rest = clamp(1 - trot - L - crouch - inhale - breath - howl - brake - daze - bite - snap - dying * 2, 0, 1)
  const ph = p.phase
  const c = TAU * p.bound
  // Dying: the fore legs give way, then the hind ones, and it goes over
  const d1 = sm(0.02, 0.6, dying)
  const d2 = sm(0.3, 0.95, dying)
  const wig = Math.sin(T * 15) * crouch * crouch
  const slow = Math.sin(T * 0.66)
  const reel = T * 3.1
  const b = _t
  // Lowest as a pair of legs takes its weight, highest between; breathing at rest
  b.y = -0.02 + 0.011 * Math.sin(T * 2.1) * rest - trot * (0.035 + 0.028 * Math.cos(2 * (ph - 1.45))) + L * (-0.05 + 0.085 * Math.cos(2 * (c - 2.04))) -
    0.29 * crouch - 0.06 * inhale - 0.08 * breath - 0.05 * howl - 0.15 * brake - 0.05 * flinch - 0.15 * daze - 0.24 * d1 - 0.2 * d2
  b.x = 0.03 * slow * rest + 0.012 * Math.sin(ph) * trot + 0.05 * Math.sin(reel) * daze
  b.z = -0.1 * crouch - 0.07 * inhale + 0.08 * breath - 0.06 * brake
  b.pitch = 0.02 * Math.sin(2 * ph - 0.6) * trot + L * 0.15 * Math.sin(c - 2.26) + 0.05 * crouch - 0.13 * inhale + (0.05 + 0.012 * Math.sin(T * 53)) * breath -
    0.15 * howl - 0.1 * brake + 0.05 * flinch + 0.03 * daze + 0.3 * d1 - 0.22 * d2
  b.yaw = 0.035 * Math.sin(ph) * trot + 0.05 * Math.sin(reel * 0.75) * daze
  b.roll = 0.018 * slow * rest + 0.028 * Math.sin(ph - 0.7) * trot + 0.05 * Math.sin(reel) * daze + 0.05 * flinch + 0.2 * d2 + Math.sin(T * 30) * 0.03 * d1 * (1 - d2)
  // Its back: the rump tucks under in the gathered flight and drives out of it
  b.bend = L * (0.29 * Math.cos(c - 2.2) - 0.05) + 0.12 * crouch - 0.12 * howl - 0.2 * brake - 0.1 * inhale - 0.1 * d2
  b.sway = -0.085 * Math.sin(ph) * trot + 0.055 * wig - 0.2 * p.turn - 0.02 * slow * rest
  nudge(rig, 'body', b.x, b.y, b.z)
  pose(rig, 'body', b.pitch, b.yaw, b.roll)
  pose(rig, 'rump', b.bend, b.sway, 0)

  // Neck and head as they stand in the world (0 level, + nose down): its head
  // stays on what it looks at while its body works under it.
  const nose = sm(0.6, 0.95, Math.sin(T * 0.39 + 4)) * rest
  const about = Math.sin(T * 0.47) + 0.5 * Math.sin(T * 1.13 + 2)
  const neck = 0.6 * nose + (0.2 + 0.05 * Math.sin(2 * ph - 1)) * trot + (0.36 - 0.1 * Math.sin(c - 2.26)) * L + 0.6 * crouch - 0.48 * inhale + 0.36 * breath -
    0.6 * howl + 0.12 * brake + 0.1 * flinch + 0.5 * daze + 0.65 * d1 - 0.62 * bite + 0.5 * snap
  const head = 0.35 * nose + 0.05 * Math.sin(T * 11) * nose - 0.03 * Math.sin(2 * ph - 1) * trot + 0.05 * crouch - 0.62 * inhale + 0.08 * breath -
    (1.12 + 0.05 * Math.sin(T * 9)) * howl - 0.1 * brake + 0.25 * flinch + (0.5 + 0.08 * Math.sin(reel * 2)) * daze + 0.45 * d1 - 0.5 * bite + 0.18 * snap
  const sweep = Math.sin(T * 5.2) * breath
  const side = clamp(p.look, -1.3, 1.3) * 0.5
  scaleBone(rig, 'neck', 1 + 0.07 * inhale)
  pose(rig, 'neck', neck - b.pitch, side + 0.16 * about * rest + 0.07 * sweep + 0.25 * p.turn + 0.28 * flinch + 0.3 * Math.sin(reel + 0.6) * daze, 0)
  pose(rig, 'head', head - neck, side + 0.14 * about * rest + 0.12 * sweep + 0.2 * Math.sin(reel + 1) * daze + 0.42 * Math.sin(T * 34) * snap,
    0.22 * Math.sin(T * 34 + 0.8) * snap + 0.07 * Math.sin(T * 0.9) * rest - b.roll * 0.8 + 0.22 * Math.sin(reel + 1.4) * daze - 0.25 * d2)
  // The jaw: a pant at rest, shut to stalk, wide for the breath and the howl
  const pant = (0.12 + 0.05 * Math.sin(T * 9)) * (1 - 0.8 * crouch)
  pose(rig, 'jaw', (1 - snap) * Math.max(pant, 0.95 * bite, 0.3 * L * (1 - bite), 0.36 * inhale, (0.72 + 0.03 * Math.sin(T * 41)) * breath, 0.62 * howl, 0.4 * daze, 0.35 * flinch, 0.5 * d1), 0, 0)

  plantPaws(rig, p, b, trot)

  // The tail: swings at rest, bounces at a trot, streams and whips at a gallop
  const tw = Math.sin(T * 3.1) * 0.24 * rest + Math.sin(ph) * 0.14 * trot + 0.2 * p.turn + 0.3 * Math.sin(reel) * daze
  const still = Math.sin(T * 9) * 0.3 * crouch
  pose(rig, 'tail0', 0.42 - 0.3 * trot - 0.55 * L - 0.55 * crouch + 0.4 * howl - 0.5 * daze - 1 * d1 + 0.3 * inhale - b.bend * 0.8 + 0.08 * Math.cos(2 * ph) * trot, tw, 0)
  pose(rig, 'tail1', -0.2 - 0.45 * crouch + 0.1 * Math.sin(2 * ph - 1) * trot + 0.3 * Math.sin(c - 1) * L, tw * 0.9 + still * 0.5, 0)
  pose(rig, 'tail2', -0.2 - 0.45 * crouch + 0.14 * Math.sin(2 * ph - 2) * trot + 0.35 * Math.sin(c - 2) * L, tw * 0.8 + still, 0)
  const had = (rig.root.userData.posedAt as number | undefined) ?? T
  rig.root.userData.posedAt = T
  followPose(rig, T - had, LAG, Infinity)

  // The glow: every glowing part brightens with `heat` (a white-hot flicker
  // at the top of a tell), dims as it dies.
  const flick = 1 + 0.12 * Math.sin(T * 23) * Math.min(1, p.heat - 1)
  const k = Math.max(0.25, p.heat * flick * (1 - 0.7 * dying))
  _heat.setRGB(k, k * (0.92 + 0.08 * Math.min(1, p.heat - 1)), k)
  rig.glowMaterial.color.copy(_heat)
}

// ─── Where its fire comes from (its bones as posed: update their matrices first) ──

/** The middle of its open mouth in the world, and the way it blows (`dir`). */
export const houndMouth = (rig: Rig, out: Vector3, dir?: Vector3): Vector3 => {
  const h = rig.bones.head!
  if (dir) dir.set(0, -0.24, 1).transformDirection(h.matrixWorld)
  return out.set(0, -0.13, 0.3).applyMatrix4(h.matrixWorld)
}
/** The mouth of a stack on its shoulders (`side` −1, 1), and the way it blows. */
export const houndStack = (rig: Rig, side: number, out: Vector3, dir?: Vector3): Vector3 => {
  const h = rig.bones.body!
  if (dir) dir.set(side * 0.2, 0.9, -0.4).transformDirection(h.matrixWorld)
  return out.set(side * 0.285, 0.65, 0.16).applyMatrix4(h.matrixWorld)
}
/** The sole of a paw. */
export const houndPaw = (rig: Rig, name: 'FL' | 'FR' | 'HL' | 'HR', out: Vector3): Vector3 =>
  out.set(0, -0.1, 0.1).applyMatrix4(rig.bones[`paw${name}`]!.matrixWorld)
