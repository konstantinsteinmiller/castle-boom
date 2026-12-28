import { Group } from 'three'
import type { Enemy, World } from './world'
import type { Room } from '../world/levelGen'
import type { MiniBossSpec } from './miniBoss/types'
import { scaleDmg, scaleHp } from '../data/enemies'
import { newMotion } from '../models/motion'
import { makeTeleRing, makeBlobShadow } from '../fx/markers'
import { distToPlayer, keepInRoom, moveBody, shoulderPlayer } from './miniBoss/kit'
import { dropFoe, stepTug } from './leap'
import { preyWorld } from './crimson'
import { STEP_PAST, closer, stepIn } from './foresight'
import { flushOut } from './flushOut'
import { TWIN_WARM_LEGACY } from '../engine/screenTarget'
import { newBodyDyn, stepBodyDyn, WALKER, FLYER } from '../models/bodyDyn'

/**
 * ─── Challenge mini-bosses: the shared state machine ─────────────────────────
 *
 *   idle (offstage, waiting) ──Flux shut in──▶ alert (its entrance; hits TINK)
 *     ──▶ its module's fight: engage ▶ tele ▶ act ▶ recover ▶ engage …
 *          ▲                                                    │
 *          └──────────── stun (a full charge, a wall) ◀─────────┘
 *     ──hp 0──▶ dead (its death throes, then it breaks apart: MINI_SHATTER_AT)
 *
 * The module (`miniBoss/types.ts` `MiniBossBehaviour`) owns the fight and the
 * pose; this owns everything every mini-boss does the same way. It never
 * goes through `updateEnemy` or `updateBoss` (the mission routes
 * `Enemy.challenge` here).
 */

/** Its death throes last this long before it breaks apart (s). */
export const MINI_SHATTER_AT = 1.1

let nextMiniId = 200000

/** A mini-boss at `level`, waiting offstage on (x, z) in `room`. The mission
 *  scales its health and damage further (`Mission`, like a Core Master's). */
export const createMiniBoss = (spec: MiniBossSpec, level: number, x: number, z: number, room: Room): Enemy => {
  const def = spec.def
  const rig = spec.build()
  const root = new Group()
  root.add(rig.root)
  const hp = scaleHp(def.hp, level)
  const id = nextMiniId++
  return {
    id, kind: 'miniboss', def, level, elite: false, boss: false, mini: true, element: 'none',
    nameKey: spec.nameKey,
    x, z, y: 0, px: x, pz: z, py: 0, yaw: 0, vx: 0, vz: 0,
    hp, maxHp: hp, dmg: scaleDmg(def.dmg, level), room: room.id, awake: false, hold: true, state: 'idle', st: 0, cd: 1,
    attack: '', step: 0, teleDur: def.tele, teleRed: def.unblockable, guard: 0, aim: 0, stunT: 0, stunN: 0, stunAge: 99, stunImmune: 0, flash: 0,
    path: null, pathT: 0, walk: 0, anim: 0, mo: newMotion(id), a: 0, b: 0, tx: 0, tz: 0, sx: 0, sz: 0, hitPlayer: false,
    rig, root, shadow: makeBlobShadow(def.radius * 1.25), ring: makeTeleRing(), deathT: 0,
    guardBreakT: 0, hurtAt: -10, bossId: null, phase2: false, burnT: 0, burnDps: 0, frozenT: 0, lastWeapon: '',
    // Not in its room until its entrance: not drawn, hit, aimed at or bumped.
    offstage: true,
    challenge: { spec, room, mem: spec.behaviour.init({} as Enemy) }
  }
}

/**
 * Everything it will draw beside its body (its fire, its ice, its marks) made
 * now, with the mission, and kept out of sight: the loading screen compiles
 * and uploads it. Made as the fight began it linked up to five shaders in the
 * frame its door shut (0.4–1.6 s on a loaded desktop, 2026-12-26).
 */
export const dressMiniBoss = (w: World, e: Enemy): void => {
  const c = e.challenge
  const scene = e.root.parent
  if (!c || !scene || !c.spec.behaviour.dress || TWIN_WARM_LEGACY) return
  const had = new Set(scene.children)
  c.mem = c.spec.behaviour.init(e)
  c.spec.behaviour.dress(w, e, c.mem)
  c.dressed = scene.children.filter(o => !had.has(o))
  for (const o of c.dressed) o.visible = false
}

/** Flux is shut in: the entrance begins. */
export const startMiniBoss = (e: Enemy): void => {
  if (!e.challenge || e.state === 'dead') return
  e.offstage = false
  e.awake = true
  e.hold = false
  e.state = 'alert'
  e.st = 0
  const c = e.challenge
  if (c.dressed) for (const o of c.dressed) o.visible = true
  else c.mem = c.spec.behaviour.init(e)
  c.dressed = undefined
}

/** Wind-ups an expert's mini-boss comes a step nearer in: those whose mark on the
 *  floor moves with it, or lies round Flux. (A lane, a ring or a way laid from
 *  where it began must stay true: there it stands.) */
export const STEPS_IN: ReadonlySet<string> = new Set(['spit', 'boulder', 'breath', 'shield', 'pull', 'fling', 'mines', 'seekers', 'mortar', 'pounce', 'howl', 'summon', 'gust'])
/** …and never nearer than this, body to body (m). */
const TOES = 1.2

const comeNearer = (w: World, e: Enemy, dt: number): void => {
  if (e.state !== 'tele' || e.leap || e.buried || !STEPS_IN.has(e.attack)) return
  const d = distToPlayer(w, e)
  const v = stepIn(e, e.def.speed, d, Math.max(e.def.range[0] * closer(e) - STEP_PAST, e.def.radius + TOES)) * dt
  if (v > 0) moveBody(w, e, (w.player.x - e.x) / d * v, (w.player.z - e.z) / d * v)
}

/** One tick. */
export const updateMiniBoss = (w: World, e: Enemy, dt: number): void => {
  const c = e.challenge
  if (!c) return
  const ai = c.spec.behaviour
  e.px = e.x
  e.pz = e.z
  e.py = e.y
  e.mo.pyaw = e.yaw
  e.st += dt
  e.anim += dt
  e.flash = Math.max(0, e.flash - dt * 8)
  // Its whole body's lean, bank, flinch and landing (view only, #183)
  const body = (e.mo.body ??= newBodyDyn(e.rig.root.scale.x))
  if (e.state === 'dead') {
    e.deathT += dt
    e.ring.visible = false
    dropFoe(w, e, dt)
    if (e.deathT < MINI_SHATTER_AT + 0.5) ai.dying(w, e, c.mem, dt)
    stepBodyDyn(body, e, e.def.fly > 0 ? FLYER : WALKER, dt)
    return
  }
  if (e.offstage || e.state === 'idle') return
  if (e.state === 'alert') {
    if (ai.intro(w, e, c.mem, c.room, dt)) {
      e.state = 'engage'
      e.st = 0
      e.cd = 0.9
    }
    stepBodyDyn(body, e, e.def.fly > 0 ? FLYER : WALKER, dt)
    return
  }
  e.stunAge += dt
  e.stunImmune = Math.max(0, e.stunImmune - dt)
  stepTug(w, e, dt)
  if (e.state === 'stun') {
    e.ring.visible = false
    // Cut short in the air: it falls, stunned
    dropFoe(w, e, dt)
    ai.clear?.(w, e, c.mem)
    ai.reeling?.(w, e, c.mem, dt)
    e.stunT -= dt
    if (e.stunT <= 0) {
      e.state = 'engage'
      e.st = 0
      e.cd = Math.max(e.cd, 0.5)
    }
  } else ai.fight(e.prey ? (e.preyWorld ??= preyWorld(w, e.prey)) : w, e, c.mem, c.room, dt)
  comeNearer(w, e, dt)
  flushOut(w, e, dt)
  if (e.state !== 'tele' && !e.leap) e.ring.visible = false
  if (!e.leap && !ai.offFloor?.(e, c.mem)) keepInRoom(e, c.room)
  // (One that hangs over him has no shoulders down there)
  if (e.def.fly === 0 && !e.leap && e.y < 1.6) shoulderPlayer(w, e)
  stepBodyDyn(body, e, e.def.fly > 0 ? FLYER : WALKER, dt)
}

/** Its death: whatever it drew in the world goes (the trail it left burns out). */
export const miniBossDied = (w: World, e: Enemy): void => {
  const c = e.challenge
  if (c) c.spec.behaviour.clear?.(w, e, c.mem)
}

/** Draw it for the frame: interpolated, turned, posed, its hit flash. */
export const syncMiniBoss = (e: Enemy, alpha: number, time: number): void => {
  const c = e.challenge
  if (!c) return
  const x = e.px + (e.x - e.px) * alpha
  const z = e.pz + (e.z - e.pz) * alpha
  const y = e.py + (e.y - e.py) * alpha
  e.root.position.set(x, y, z)
  e.root.rotation.y = e.yaw
  e.shadow.position.set(x, 0.02, z)
  e.shadow.scale.setScalar(e.def.radius * 1.25 * Math.max(0.3, 1 + Math.min(0, y) * 0.4))
  // Broken apart (`fx/shatter.ts`): its own model hides.
  const gone = !!e.shattered || (e.state === 'dead' && e.deathT >= MINI_SHATTER_AT + 0.2)
  // Its death throes play in full (the room culling hides the dead at once).
  if (e.state === 'dead') e.root.visible = !gone
  e.shadow.visible = e.root.visible
  e.rig.material.emissive.setScalar(e.flash * 0.85)
  c.spec.behaviour.pose(e, c.mem, time)
  // The secondary layer, on the rig's own root (about its feet): the module's
  // pose, the hit volume and the weak spot stay where they are
  const b = e.mo.body
  if (b) {
    const r = e.rig.root
    r.rotation.x = b.pitch
    r.rotation.z = b.roll
    r.scale.set(b.base * (1 - 0.5 * b.sq), b.base * (1 + b.sq), b.base * (1 - 0.5 * b.sq))
  }
  if (e.state === 'stun' && !c.spec.behaviour.reels) {
    const k = Math.min(1, e.st / 0.1) * Math.min(1, Math.max(0, e.stunT) / 0.1)
    e.root.rotation.z = Math.sin(time * 18) * 0.06 * k
  } else e.root.rotation.z = 0
  if (e.ring.visible) e.ring.position.set(x, y + e.rig.height + 0.5, z)
}
