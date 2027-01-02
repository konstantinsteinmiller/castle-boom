import {
  Color, DirectionalLight, Fog, HemisphereLight, InstancedMesh, Matrix4, PerspectiveCamera, Quaternion, Scene, Vector3, type Object3D
} from 'three'
import type { GameMode } from '../engine/app'
import { shadowsOn, type DeviceTier } from '../engine/sceneTier'
import { Sight, unseen } from './sight'
import type { Slice } from '../engine/slicer'
import { getRenderer } from '../engine/renderer'
import { sfx } from '../audio/sfx'
import { haptic } from '@/use/useHaptics'
import { FORT_COLOR, fortPlan, type CastlePlan, type FortPlan, type ShooterKind } from '../data/castles'
import { FIRST_BALLS, statOf, strengthOf, type Levels } from '../data/upgrades'
import { barrelFor, flightTime, throwAt } from './ballistics'
import { makeBanner } from './banner'
import { Building, Kit, castleOf, fortLook, fortOf, lookOf, type AnyPart } from './building'
import { isBig } from './kit'
import { DEVASTATING, SMOULDER, SMOULDERS, chargeFor, type DragonSave } from '../data/dragon'
import { loadCarrier, loadCheer, loadHatchling } from '../lazy'
import { carriageOf, type Carriage } from './carriage'
import type { Carrier } from './carrier'
import type { Hatching, Hatchling, Stage } from './dragon/hatchling'
import { CHEERS_FOR, FLAG_AT, cheers } from './cheerOn'
import type { Cheerers } from './cheer'
import { Cannon, Swivel, TRUNNION, ballGeometry, ballMaterial } from './cannon'
import { Chunk, GRAVITY, type Crumble } from './chunks'
import { collide } from './collide'
import { Debris } from './debris'
import { Director, lens, mix, smooth, type Pose, type Shot } from './director'
import { Fx } from './fx'
import { GAG_AT, GAG_FOR, gagFor, gags } from './gags'
import { duel } from '../duel/state'
import { Harpoon, RIP_BLOW, RIP_CLEARS, RIP_FROM, RIP_HEAVE, RIP_LEARNING, RIP_SLOW, RIP_SPEED, RIP_TIME, RIP_WAIT, Sway, rips, weakest } from './harpoon'
import { hud, link, type BattleResult } from './hud'
import { FORT_Z, LANDS as LOOKS, Land } from './land'
import { EMBER, FROST, Magic } from './magic'
import { BITE_R, Marks } from './marks'
import { MOVES, type Move } from './moves'
import { RALLY_ORDER, TOO_SOON, backFor, breaksFor, costsFor, holdsFor, momentFor, returns, sizeFor, slowFor, thereFor } from './rally'
import { Rig, type Figure } from './rig'
import { BROKEN_ICE, FALLS_AT, FREEZE, LANDS, NERVE, ROOF_LANDS, SHOTS, SPREAD, STOP_FIRES, STOP_MEETS, WAVE, WIND_UP, WITHIN, gapFor, stopsFor } from './rules'
import { Structure, U, type Cell } from './structure'

/**
 * ─── A battle ────────────────────────────────────────────────────────────────
 *
 * The player fires a volley (three balls, up to ten with the workshop's help), the camera goes with them; then every gunner and
 * mage still on the castle's walls answers with one shot each, some of them at
 * the same time (the difficulty says how many). A tap on a shot sends a ball of
 * one of the small guns to meet it; while that gun loads, the others have to do.
 * (With `rally.ts` the first of them comes at our gunner, who can strike it back; with
 * `harpoon.ts` he may tear a weak tower down after the last of them. With `carriage.ts`
 * some castles roll or fly: then everything on them goes along, `carry`. With `dragon/hatchling.ts`
 * somebody sits by the gun who burns what lies under a line, once his meter is full.)
 * Whoever's walls give way first has lost. Everything moves in `render` with the picture's own
 * time (cut into steps of 1/40 s at most), so it is smooth on any screen.
 */

/** Before the first ball of a volley (s). */
const FIRST = 0.24
const FORT_TOP = 2 * U
const GUNNER: readonly [number, number, number] = [0.75, FORT_TOP, FORT_Z + 2.7]
const GUN: readonly [number, number, number] = [-1.5, FORT_TOP, FORT_Z + 2.1]
const GUN_SCALE = 0.95

export interface Figures { gunner: Figure; cannoneer: Figure; mage: Figure; king: Figure }
export interface BattleOptions {
  tier: DeviceTier; calm: boolean; quick: boolean
  /** The player's dragon (`data/dragon.ts`; its step 0: his egg is in this castle's rubble). None: there are no dragons. */
  dragon?: Pick<DragonSave, 'step' | 'ate' | 'meter'> & { grown?: boolean } | null
  /** One of two players (`duel/`): the castle is the other one's, and nobody over there fires of themselves. Our own colours. */
  versus?: { wall: string; roof: string } | null
}

interface Ball {
  mine: boolean
  kind: ShooterKind
  x: number; y: number; z: number
  vx: number; vy: number; vz: number
  g: number
  t: number
  life: number
  trail: number
  /** How far it has come (m). */
  ran: number
  /** An enemy shot: its number this turn, the column it is meant for. */
  n: number
  col: number
  size: number
  /** An enemy shot flies a drawn line (`flightOf`): where from, how fast, how far it swerves. */
  from: { x: number; y: number; z: number; vx: number; vy: number; vz: number }
  swerve: number
  /** Hits it still takes to stop it, and how many are on their way. */
  hits: number
  marked: number
  seed: number
  duel: Duel | null
  /** One of ours: when it gets there, and somebody over there will shoot it down. */
  due: number
  doomed: boolean
}

/** What a shot at our gunner has besides (`rally.ts`). */
interface Duel {
  foe: Shooter
  /** Times our gunner struck it back, and how often the foe will. */
  returned: number
  holds: number
  /** On its way to them; the player's tap has come and he swings; the foe swings. */
  back: boolean
  swing: boolean
  foeSwings: boolean
  /** The gold moment of this flight: its length in the battle's time, and how slow the battle runs in it. */
  gold: number
  slow: number
}

/** A small gun's ball on its way to meet a shot, or what somebody over there sends to meet one of ours. */
interface Flak { kind: ShooterKind; to: Ball; ax: number; ay: number; az: number; bx: number; by: number; bz: number; t: number; life: number; trail: number }

interface Shooter {
  readonly kind: ShooterKind
  cell: Cell
  rig: Rig
  gun: Cannon | null
  /** Thrown off the wall: how it flies. */
  off: { vx: number; vy: number; vz: number; spin: number; t: number } | null
  out: boolean
  /** Hits they can still take, and turns they are too hurt to fire. */
  nerve: number
  hurt: number
}

interface Threat { s: Shooter; at: number; col: number; fired: boolean; n: number; done: boolean; led: boolean; duel: boolean }

const v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3(), v4 = new Vector3()
const mat = new Matrix4(), quat = new Quaternion(), one = new Vector3()

/** Falling pieces that meet so fast (m/s) throw dust; so fast, one of them breaks. */
const KNOCKS = 1.6
const BREAKS = 7

export class BattleMode implements GameMode {
  readonly scene = new Scene()
  readonly camera = new PerspectiveCamera(45, 1, 0.5, 900)
  readonly castle: Structure
  readonly fort: Structure
  onResult: ((r: BattleResult) => void) | null = null
  /** The end's banner is up (the shell plays its jingle). */
  onEnd: ((won: boolean) => void) | null = null
  /** The battle has the screen. */
  onEnter: (() => void) | null = null
  /** With two players: this volley is over. */
  onTurn: (() => void) | null = null
  /** Which way held keys push the reticle (-1..1 each way). */
  readonly steer = { x: 0, y: 0 }

  /** Balls in one volley. */
  private volley: number
  /** What our own walls are painted in. */
  private readonly own: string
  private readonly power: number
  private readonly reach: number
  private readonly fortMax: number
  private readonly guns: Swivel[] = []
  private readonly gunCol: { i: number; dx: number }[] = []
  private readonly flak: Flak[] = []
  private readonly keep: FortPlan
  /** The two columns in the middle, where the big gun stands. */
  private readonly midL: number
  private fortHp: number
  private kit!: Kit
  /** Our fort's own parts, where the castle's move with it. */
  private homeKit: Kit | null = null
  private readonly carriage: Carriage | null
  private carrier: Carrier | null = null
  /** It moves (`carriage.ts`): in our turn, never while they shoot. */
  private rolls = false
  private wall!: Building
  private home!: Building
  private debris!: Debris
  private land!: Land
  private fx!: Fx
  private magic!: Magic
  private readonly marks = new Marks()
  private readonly director: Director
  private readonly balls: Ball[] = []
  private readonly chunks: Chunk[] = []
  private ballMesh!: InstancedMesh
  private readonly fires: number[] = []
  private gun!: Cannon
  private gunner!: Rig
  private king!: Rig
  private kingCell: Cell | null = null
  private kingOff: Shooter['off'] = null
  private readonly shooters: Shooter[] = []
  private threats: Threat[] = []
  private sun!: DirectionalLight

  /** Battle clock (slows with the slow motion) and the wall clock. */
  private clock = 0
  private real = 0
  private slow = 1
  private slowTo = 1
  private slowUntil = 0
  private readonly todo: { at: number; run: () => void }[] = []
  private phase: typeof hud.phase = 'none'
  private phaseAt = 0
  private quietAt = 0
  private w = 1
  private h = 1

  /** Where the reticle is (share of the screen from its middle, y up). */
  private readonly aim = { x: 0, y: 0 }
  private readonly aimAt = new Vector3()
  private left = FIRST_BALLS
  private readonly hits: Vector3[] = []
  private shareBefore = 1
  private turn = 0
  /** Fire on our walls: how much it still takes, and until when. */
  private burning = 0
  private burnFor = 0
  private spot = false
  private felled = 0
  private shotDown = 0
  private gunFall: { vy: number; spin: number } | null = null
  private gunnerOff: Shooter['off'] = null
  private creaked = 0
  private lastCrumble = 0
  private readonly fallAt = new Vector3()

  constructor(readonly plan: CastlePlan, levels: Levels, private readonly o: BattleOptions) {
    this.castle = castleOf(plan)
    this.high = this.castle.high
    this.peak = this.castle.peak
    this.half = this.castle.half
    this.carriage = o.versus ? null : carriageOf(plan.n)
    this.own = o.versus?.wall ?? FORT_COLOR
    this.keep = fortPlan(levels.fort)
    this.fort = fortOf(this.keep, FORT_Z)
    this.midL = this.fort.wide / 2 - 1
    this.left = this.volley = statOf('balls', levels.balls)
    this.power = statOf('powder', levels.powder)
    this.reach = statOf('shell', levels.shell)
    this.fortMax = this.fortHp = strengthOf(levels)
    this.placeGuns(statOf('guard', levels.guard))
    this.director = new Director(this.camera, o.calm)
  }

  /** Everything that takes time, in slices: called behind the loading screen. */
  async build(figures: Figures, slice: Slice, progress: (p: number) => void): Promise<void> {
    this.ours = figures.gunner
    const { plan, o, scene } = this
    const rich = o.tier === 'strong', weak = o.tier === 'weak'
    const look = lookOf(plan), mine = fortLook(this.keep, o.versus ?? undefined)
    const need = new Map<AnyPart, number>([['brick', rich ? 1600 : weak ? 350 : 900]])
    Building.need(this.castle, look, need, weak)
    const own = this.carriage ? new Map<AnyPart, number>([['brick', weak ? 120 : 300]]) : need
    Building.need(this.fort, mine, own, weak)
    await slice()
    if (this.carriage) {
      const { Carrier: Made } = await loadCarrier()
      const look = LOOKS[plan.land]
      this.carrier = new Made(this.carriage, this.castle, plan.hp, look, new Fog(look.horizon), weak)
      this.homeKit = new Kit(own, null, weak)
      scene.add(this.homeKit.root, this.carrier.root, this.carrier.ground)
    }
    this.kit = new Kit(need, makeBanner(plan.color), weak)
    await slice()
    progress(0.25)
    this.debris = new Debris(rich ? 3000 : weak ? 650 : 1500, () => [this.castle, this.fort], weak)
    // (Big bricks: fewer to a wall, so a larger share of them flies.)
    const thrift = rich ? 0.62 : isBig(weak) ? 0.34 : weak ? 0.16 : 0.36
    this.wall = new Building(this.kit, this.castle, look, this.debris, thrift)
    await slice()
    this.home = new Building(this.homeKit ?? this.kit, this.fort, mine, this.debris, weak ? 0.4 : 0.8)
    await slice()
    progress(0.5)
    this.land = new Land(plan.land, plan.n, !weak, this.castle.wide * U / 2 + this.aside, this.fort.wide * U / 2, !!this.carrier)
    await slice()
    progress(0.7)
    scene.fog = this.land.fog
    scene.background = this.land.fog.color
    this.fx = new Fx(rich ? 420 : weak ? 90 : 220, this.land.fog)
    this.magic = new Magic(rich ? 72 : weak ? 34 : 54, this.land.fog, weak, rich, o.dragon ? rich ? 130 : weak ? 26 : 70 : 0)
    this.ballMesh = new InstancedMesh(ballGeometry(), ballMaterial(), 32)
    // (A colour now: with the first one set in play, its shader would be made anew there.)
    this.ballMesh.setColorAt(0, IRON)
    this.ballMesh.count = 0
    this.ballMesh.frustumCulled = false
    this.ballMesh.castShadow = true
    this.ballMesh.name = 'balls'
    const l = this.land.look
    this.sun = new DirectionalLight(l.sun, l.sunPower)
    this.sun.position.set(-50, 70, 84)
    this.sun.target.position.set(0, 0, 22)
    if (shadowsOn(o.tier)) {
      this.sun.castShadow = true
      this.sun.shadow.mapSize.setScalar(2048)
      Object.assign(this.sun.shadow.camera, { left: -62, right: 62, top: 66, bottom: -52, near: 10, far: 220 })
      this.sun.shadow.normalBias = 0.12
    }
    scene.add(this.kit.root, this.debris.mesh, this.land.root, this.fx.root, this.magic.root, this.marks.root, this.ballMesh, this.sun, this.sun.target,
      new HemisphereLight(l.skyLight, l.groundLight, l.ambient))
    await slice()

    this.gun = new Cannon(GUN_SCALE)
    this.gun.root.position.set(...GUN)
    this.gunner = new Rig(figures.gunner, MOVES.gunnerIdle, 2.6, 0.2)
    this.gunner.root.position.set(...GUNNER)
    this.gunner.root.rotation.y = Math.PI - 0.12
    scene.add(this.gun.root, this.gunner.root)
    for (const g of this.guns) scene.add(g.root)
    this.seatGuns(0)
    await slice()
    for (const spot of plan.shooters) {
      const cell = this.castle.topOf(spot.i, spot.j)
      if (!cell) continue
      const rig = new Rig(figures[spot.kind === 'cannon' ? 'cannoneer' : 'mage'], spot.kind === 'cannon' ? MOVES.cannoneerIdle : MOVES.mageIdle, 2.7, Math.random(), spot.kind === 'ice' ? ICE_ROBE : null)
      const s: Shooter = { kind: spot.kind, cell, rig, gun: spot.kind === 'cannon' ? new Cannon(0.72) : null, off: null, out: false, nerve: NERVE, hurt: 0 }
      this.stand(s)
      if (s.gun) scene.add(s.gun.root)
      scene.add(rig.root)
      this.shooters.push(s)
      await slice()
    }
    // (A castle that moves has no tower that waits for a harpoon.)
    if (rips.on && plan.n >= RIP_FROM && !this.carrier && !o.versus) scene.add((this.harpoon = new Harpoon()).root)
    this.kingCell = this.castle.topOf(...plan.king)
    this.king = new Rig(figures.king, MOVES.kingIdle, 2.8)
    if (this.kingCell) { const b = this.castle.brim(this.kingCell); this.king.root.position.set(this.castle.cx(this.kingCell), this.castle.foot(this.kingCell) + U + b.up, this.castle.cz(this.kingCell) + Math.max(0.7, b.out + 0.35)) }
    scene.add(this.king.root)
    if (o.dragon?.step) {
      const { loadHim } = await loadHatchling()
      this.dragon = await loadHim(this.stage(), o.dragon, rich)
      await slice()
    }
    progress(0.9)
    this.aimAtRest()
    this.director.go(this.aimShot, 0)
    this.director.update(0, 1)
    this.carry(0)
    // (All of it once, so that it is on the graphics chip before the first picture)
    this.kit.cull(null, this.sun.castShadow)
    this.homeKit?.cull(null, this.sun.castShadow)
    await slice()
    progress(1)
  }

  enter(): void {
    const r = getRenderer()
    r.shadowMap.enabled = shadowsOn(this.o.tier)
    Object.assign(hud, {
      castle: this.plan.n, color: this.plan.color, castle01: 1, fort01: 1, fort: this.fortMax, fortMax: this.fortMax, balls: this.volley, ballsMax: this.volley,
      guard: this.guns.length, guardMax: this.guns.length, volleys: 0, burst: 0, incoming: false, gold: false, rally: 0, hook: false, gag: '', ended: '', crowd: false, stopped: 0, stoppedId: 0,
      dragon: this.dragon ? this.o.dragon!.step : 0, meter: this.dragon ? this.o.dragon!.meter : 0, combo: 0, drawing: false, inked: false, grown: !!this.o.dragon?.grown, hatching: false
    })
    if (this.dragon) this.dragon.full = hud.meter >= 1
    if (this.o.dragon && !this.o.dragon.step) void this.fetchEgg()
    else void this.fetchCheer()
    this.countShooters()
    this.onEnter?.()
    this.setPhase('intro')
    this.intro()
  }

  get measured(): boolean { return this.phase === 'aim' || this.phase === 'volley' || this.phase === 'watch' || this.phase === 'enemy' || this.phase === 'hook' || this.phase === 'dragon' }
  /** Too slow for this device: the shadows go (one short hitch, then every frame is cheaper). */
  lighten(): void { this.sun.castShadow = false }

  resize(w: number, h: number): void { this.w = Math.max(1, w); this.h = Math.max(1, h); this.dragon?.place() }
  private lens(fov: number): number { return lens(fov, this.w / this.h) }
  /** (All motion is in `render`: see the head of this file.) */
  update(): void { /* nothing */ }

  // ─── Time ──────────────────────────────────────────────────────────────────

  private after(s: number, run: () => void): void { this.todo.push({ at: this.clock + s, run }) }

  private setPhase(p: typeof hud.phase): void {
    this.phase = p
    this.phaseAt = this.real
    hud.phase = p
    // (Nobody goes on talking into the next scene.)
    hud.gag = ''
  }

  private slowDown(to: number, forReal: number): void {
    if (this.o.calm) return
    this.slowTo = to
    this.slowUntil = this.real + forReal
  }

  private readonly sight = new Sight()
  render(_alpha: number, dt: number): void {
    const real = Math.min(0.1, dt)
    if (real > 0) {
      this.real += real
      this.shiver = Math.max(0, this.shiver - real * 2.5)
      const gold = this.goldNow()
      const to = this.real < this.slowUntil ? this.slowTo : gold ? gold.duel!.slow : this.hook?.does === 'aim' && !this.o.calm ? RIP_SLOW : 1
      this.slow += (to - this.slow) * Math.min(1, real * (to < this.slow ? 22 : 5))
      let rest = real * this.slow
      while (rest > 1e-5) {
        const s = Math.min(rest, 1 / 40)
        this.step(s)
        rest -= s
      }
      this.figures(real * Math.max(0.35, this.slow))
      this.swayStep()
      this.director.update(real, this.w / this.h)
      if (this.aiming && (this.steer.x || this.steer.y)) { this.moveAim(this.steer.x * real * 0.95, this.steer.y * real * 1.1); if (this.stroking) this.strokeOn() }
      this.placeAim()
    }
    this.drawBalls()
    this.fx.draw(this.camera)
    this.land.update(this.real)
    this.drawMarks()
    const sight = unseen.skip ? this.sight.from(this.camera) : null
    this.kit.cull(sight, this.sun.castShadow)
    this.homeKit?.cull(sight, this.sun.castShadow)
    this.land.cull(sight, this.sun.castShadow)
    const r = getRenderer()
    r.info.reset()
    r.clear()
    r.render(this.scene, this.camera)
  }

  private step(dt: number): void {
    this.clock += dt
    for (let n = this.todo.length - 1; n >= 0; n--) {
      const t = this.todo[n]!
      if (t.at <= this.clock) { this.todo.splice(n, 1); t.run() }
    }
    if (this.carrier) this.carry(dt)
    this.flyBalls(dt)
    this.flyFlak(dt)
    this.burn(dt)
    this.fall(dt)
    this.debris.step(dt)
    if (this.debris.thud > 2.2 && this.clock - this.lastCrumble > 0.09) {
      this.lastCrumble = this.clock
      sfx('brickFall', this.pan(this.debris.thudX, 0), Math.min(1, this.debris.thud / 12))
    }
    // (The smoke of their last hit must not hide the tower from the harpoon, nor the castle's dust who runs in.)
    this.fx.update(this.hook?.does === 'aim' ? dt * RIP_CLEARS : this.cheerers?.runs ? dt * 2.2 : dt)
    this.magic.update(dt)
    if (this.phase === 'enemy') { if (!this.o.versus) this.enemyStep() }
    else if (this.phase === 'aim' && this.singed && this.castle.share <= FALLS_AT) this.win()
    else if (this.phase === 'watch') this.watchStep()
    else if (this.phase === 'hook') this.hookStep()
    else if (this.phase === 'dragon') this.dragonStep()
    if (this.o.dragon) this.withDragon(dt)
  }

  // ─── A castle that moves (`carriage.ts`) ───────────────────────────────────

  /** How far to a side it goes, and how high it is to its top. */
  private get aside(): number { return this.carrier?.way.aside ?? 0 }
  private get tall(): number { return this.castle.y + this.high }
  private high = 0
  private peak = 0
  private half = 0

  /** One step of it, and everybody and everything on it goes along. */
  private carry(dt: number): void {
    const c = this.carrier
    if (!c) return
    const { dx, dy, landed } = c.step(dt, this.rolls)
    if (dx || dy) {
      const along = (o: Object3D): void => { o.position.x += dx; o.position.y += dy }
      for (const s of this.shooters) if (!s.out) { along(s.rig.root); if (s.gun) along(s.gun.root) }
      if (this.kingCell && !this.kingOff) along(this.king.root)
      this.debris.ride(dx, dy)
    }
    this.kit.root.position.set(this.castle.x, this.castle.y, 0)
    c.draw(this.clock)
    if (landed) this.crash(c)
    if (c.state !== 'moves' || c.kind !== 'rolls' || this.clock < this.puffAt) return
    this.puffAt = this.clock + (c.going > 0.2 ? 0.22 : 0.6)
    c.smokes(this.puffs++, v1)
    this.fx.bit(v1.x, v1.y, v1.z, (Math.random() - 0.5) * 1.2 - dx * 20, 3.4, -0.4, { kind: 0, life: 1.5, size: 1.1, grow: 2.4, color: '#5d5a6c', to: '#a9a6b4', drag: 0.8, fall: -1 })
  }

  private puffAt = 0
  private puffs = 0

  /** Wheels or crystals a blast reached. */
  private strikeDrives(x: number, y: number, z: number, power: number, reach: number): void {
    const c = this.carrier
    if (!c || c.state !== 'moves') return
    for (const d of c.blast(x, y, z, power, reach)) {
      const px = this.castle.x + d.x, py = this.castle.y + d.y, flies = c.kind === 'flies'
      this.fx.burst(px, py, d.z + 0.5, flies ? '#7fe8ff' : '#ffd890', 1.5)
      this.fx.dust(px, py, d.z + 0.5, flies ? '#9fe6ff' : '#8a5a36', 1.4)
      for (let k = 0; k < (this.o.tier === 'weak' ? 7 : 14); k++) {
        const a = Math.random() * 6.28, f = 4 + Math.random() * 9
        this.debris.add(px + Math.cos(a) * d.r * 0.7, py + Math.sin(a) * d.r * 0.7, d.z + 0.4, Math.cos(a) * f, 3 + Math.sin(a) * f, 4 + Math.random() * 7, flies ? 0.4 : 1.1, flies ? 0.9 : 0.34, 0.34, flies ? GLASS : k % 3 ? PLANK : SCRAP)
      }
      this.director.kick(0.4)
      sfx(flies ? 'iceHit' : 'crumble', this.pan(px, d.z), 1)
      sfx('creak', this.pan(px, d.z), 1)
      haptic('impact')
    }
    if ((c.state as string) === 'falls') { this.rolls = false; this.slowDown(0.4, 0.6); sfx('rumble', 0, 1) }
  }

  /** It is down: what stood over the wheels or crystals that are gone breaks. */
  private crash(c: Carrier): void {
    const s = this.castle, { half, front } = s.deck!
    for (let k = 0; k <= 6; k++) this.fx.dust(s.x + (k / 3 - 1) * half, 1, front + 1, this.land.look.ground, 2.4)
    this.director.kick(1)
    sfx('bigFall', 0, 0.9)
    haptic('impact')
    if (c.kind === 'flies') {
      const stone = new Color(this.land.look.rock)
      for (let k = 0; k < (this.o.tier === 'weak' ? 24 : 70); k++) {
        const x = s.x + (Math.random() * 2 - 1) * half, size = 0.5 + Math.random() * 1.1
        this.debris.add(x, 0.8, front + 0.5, (x - s.x) * 0.5, 4 + Math.random() * 7, 3 + Math.random() * 9, size, size * 0.8, size, stone)
      }
    }
    if (this.phase === 'won') return
    this.slowDown(0.4, 0.5)
    this.quietAt = this.clock
    const feet = c.weakFeet()
    for (const o of s.cells) {
      if (o.state !== 'stands' || o.k > (feet.has(o.i) ? 1 : 0)) continue
      const x = s.cx(o), z = s.cz(o)
      const hit = s.hurt(o, feet.has(o.i) ? o.max * 2 : o.max * JOLT)
      if (hit.killed) { this.wall.shatter(o, x, s.foot(o), z - 1, 9); this.fx.dust(x, s.y + 1, z + 1, this.plan.color, 1.6) } else if (o.j === 0) this.wall.crack(o, x, s.y + 1, z + U / 2, 1.2, 5)
    }
    for (const o of this.alive()) { o.rig.play(MOVES.stagger, 0.06, idleOf(o)); o.rig.shove(1.4, 0.7) }
    if (!this.kingOff) this.king.play(MOVES.panic, 0.1, MOVES.kingIdle)
    this.give({ x: this.middle().x, z: 2 })
  }

  /** Where a ball has to go to meet what the reticle is on: a castle that moves will be further by then. */
  private meetAt(out: Vector3, T: number): Vector3 {
    const by = this.carrier?.ahead(T)
    out.copy(this.aimAt)
    if (by && this.onIt) { out.x += by.x; out.y += by.y }
    return out
  }

  private onIt = false

  // ─── The player's turn ─────────────────────────────────────────────────────

  private aimAtRest(): void {
    this.aim.x = 0
    this.aim.y = 0.02
  }

  private startAim(): void {
    this.rest()
    this.smoulder()
    this.left = hud.balls = this.volley
    this.shareBefore = this.castle.share
    this.hits.length = 0
    this.rolls = true
    this.setPhase('aim')
    this.director.go(this.aimShot, 1)
    this.gunner.look = null
    this.gunner.play(this.turn && Math.random() < 0.5 ? MOVES.gunnerPeer : MOVES.gunnerAim, 0.35, MOVES.gunnerAim)
  }

  /** Over the barrel; it leans a little the way the player aims. */
  private readonly aimShot: Shot = (_t, p) => { this.aimPose(p, this.phase === 'dragon' ? 0 : this.aim.x, this.phase === 'dragon' ? 0 : this.aim.y) }
  private aimPose(p: Pose, ax: number, ay: number): void {
    const { tall } = this, half = this.half + this.aside
    // On a wide screen it steps up to the gun: our towers stay at the picture's edges.
    const k = Math.min(1, Math.max(0, (this.w / this.h - 0.6) / 0.9))
    const dist = FORT_Z + mix(9, 5.6, k)
    // As close as the castle's width and height let it be
    const wide = Math.atan((half + 1.5) / dist / (this.w / this.h)), high = Math.atan((tall * 0.62 + 6) / dist)
    p.px = mix(-0.3, -0.45, k) + ax * mix(1, 0.5, k); p.py = FORT_TOP + mix(5, 4.1, k); p.pz = dist
    p.lx = ax * 7 + 0.5; p.lz = 0
    // Its highest tip stays in the picture: a wider one first, and for the tallest it looks up a little.
    const look = Math.min(24, 8 + tall * 0.2), tilt = Math.atan((look - p.py) / dist)
    const tip = Math.atan((this.castle.y + this.peak - p.py) / dist) + 0.035
    p.fov = Math.min(62, Math.max(mix(36, 30, k), 2 * Math.max(wide, high, tip - tilt) * 180 / Math.PI))
    const up = Math.min(0.12, Math.max(0, tip - tilt - p.fov * Math.PI / 360))
    p.ly = p.py + Math.tan(tilt + up) * dist + ay * 6
  }

  private placeAim(): void {
    const el = link.aimEl
    if (el) {
      const on = this.aiming
      el.style.transform = `translate3d(${((this.aim.x * 0.5 + 0.5) * this.w).toFixed(1)}px, ${((0.5 - this.aim.y * 0.5) * this.h).toFixed(1)}px, 0)`
      el.style.opacity = on ? '1' : '0'
    }
    const shot = link.shotEl
    if (shot) {
      const b = this.hook?.does === 'aim' ? this.weakAt(v1) : this.nearest()
      if (b) {
        v1.set(b.x, b.y, b.z).project(this.camera)
        shot.style.transform = `translate3d(${((v1.x * 0.5 + 0.5) * this.w).toFixed(1)}px, ${((0.5 - v1.y * 0.5) * this.h).toFixed(1)}px, 0)`
      }
      shot.style.opacity = b ? '1' : '0'
    }
    this.placeGag()
    if (!this.aiming) return
    this.findAim()
    if (el && this.spot !== (el.dataset.spot === '1')) el.dataset.spot = this.spot ? '1' : '0'
    this.muzzle(v1, v2)
    // (The harpoon flies straight.)
    const v = this.hook ? v3.copy(this.aimAt).sub(GUN_MOUTH(v2, this.gun)) : throwAt(GUN_MOUTH(v3, this.gun), this.meetAt(v4, this.shotTime()), this.shotTime())
    const b = barrelFor(v)
    this.gun.yaw += (b.yaw - this.gun.yaw) * 0.35
    this.gun.pitch += (b.pitch - this.gun.pitch) * 0.35
    if (this.hook) { this.muzzle(v1, v2); this.harpoon!.put(v3.copy(v1).addScaledVector(v2, 1.7), v2, v1, 0) }
  }

  private muzzle(at: Vector3, way: Vector3): void { this.gun.muzzle(at, way) }
  private shotTime(): number { return flightTime(this.aimAt.distanceTo(this.gun.root.position)) }

  /** What the reticle lies on: the first wall behind it, or the castle's own plane. */
  private findAim(): void {
    v1.set(this.aim.x, this.aim.y, 0.5).unproject(this.camera).sub(this.camera.position).normalize()
    const o = this.camera.position
    const near = (o.z - 3) / -v1.z
    const way = [o.x + v1.x * near, o.y + v1.y * near, o.z + v1.z * near, o.x + v1.x * (near + 60), o.y + v1.y * (near + 60), o.z + v1.z * (near + 60)] as const
    const hit = this.castle.strike(...way)
    this.spot = false
    this.onIt = true
    // A wheel or a crystal before the wall, or the floor it all stands on
    const under = this.carrier?.strike(...way)
    if (under && (!hit || under.z > hit.z)) { this.spot = !!under.drive; this.aimAt.set(under.x, under.y, under.z); return }
    if (this.hook) {
      // The weak tower draws the harpoon to it
      const weak = this.weakAt(v2)
      if (weak && ((hit && this.sway!.cells.includes(hit.cell)) || this.fromAim(weak) < HOOKS * Math.min(this.w, this.h))) { this.spot = true; this.weakAt(this.aimAt); return }
    }
    // Somebody on the walls: the shot goes at them, not at what is behind
    let far = 1.7
    if (!this.hook && this.phase !== 'dragon') for (const s of this.shooters) {
      if (s.out) continue
      v2.copy(s.rig.root.position).setY(s.rig.root.position.y + 1.9).sub(o)
      const along = v2.dot(v1)
      const off = Math.sqrt(Math.max(0, v2.lengthSq() - along * along))
      if (off >= far || (hit && hit.z > s.rig.root.position.z + 1.6)) continue
      far = off
      this.spot = true
      this.aimAt.copy(v2).add(o)
    }
    if (this.spot) return
    if (hit) { this.aimAt.set(hit.x, hit.y, hit.z); return }
    this.onIt = false
    const t = (o.z + U) / -v1.z
    this.aimAt.set(o.x + v1.x * t, Math.max(0.5, o.y + v1.y * t), -U)
  }

  /** The reticle, in shares of the screen from its middle (-1..1). */
  setAim(x: number, y: number): void {
    this.aim.x = Math.max(-0.94, Math.min(0.94, x))
    this.aim.y = Math.max(-0.72, Math.min(0.86, y))
  }

  moveAim(dx: number, dy: number): void { this.setAim(this.aim.x + dx, this.aim.y + dy) }
  get aiming(): boolean { return this.phase === 'aim' || this.phase === 'volley' || this.hook?.does === 'aim' || hud.drawing }

  /** The trigger. Also: on with it, where there is only something to watch. */
  fire(): void {
    if (this.phase === 'aim' && this.real - this.phaseAt > 0.25) {
      if (this.dragon) this.shareBefore = this.castle.share
      this.singed = 0
      this.setPhase('volley')
      this.turn++
      hud.volleys++
      this.gunner.play(MOVES.gunnerFire, 0.12, MOVES.gunnerIdle)
      this.pickStops()
      const gap = gapFor(this.volley)
      for (let k = 0; k < this.volley; k++) this.after(FIRST + k * gap, () => this.shoot(k))
    } else if (this.phase === 'enemy') { if (!this.swing()) this.shootDown(this.nearest()) }
    else if (this.phase === 'hook') this.throwHook()
    else if (this.phase === 'dragon') { if (this.stroking) this.strokeEnd(); else this.strokeFrom(this.aim.x, this.aim.y) }
    else this.skip()
  }

  skip(): void {
    const t = this.real - this.phaseAt
    if (this.egg?.plays) this.egg.skip()
    else if (this.phase === 'won' && this.cheerers?.waves) this.finish(true)
    else if (this.phase === 'intro' && t > 0.4) this.startAim()
    else if (this.phase === 'watch' && t > 1.4 && !this.balls.length) this.hurry = true
  }

  private hurry = false

  // ─── Two players (`duel/`) ─────────────────────────────────────────────────

  /** (The jokes are about the king of the campaign.) */
  private get jokes(): boolean { return gags.on && !this.o.versus }

  /** What is left of the castle over there until it falls (0..1). */
  get health(): number { return Math.max(0, (this.castle.share - FALLS_AT) / (1 - FALLS_AT)) }

  /** So many balls in the next volley. */
  load(balls: number): void { this.volley = balls }

  /** Our turn again: straight behind the gun. */
  takeTurn(): void {
    Object.assign(hud, { castle: this.plan.n, color: this.plan.color, castle01: this.health, ballsMax: this.volley, burst: 0, ended: '' })
    this.director.go(this.aimShot, 0)
    this.startAim()
    this.director.go(this.aimShot, 0)
  }

  /** Our own walls look as our castle does, seen from over there. */
  wornTo(share: number): void {
    this.fortHp = this.fortMax * Math.max(0.01, share)
    this.wear(this.midL, 0, FORT_TOP, FORT_Z)
  }

  /** What the other player can shoot at: a ball that has left the barrel and is not there yet. */
  private inSight(b: Ball): boolean { return b.mine && !b.marked && b.t > b.due * 0.1 && b.t < b.due * 0.74 }

  /** The other player shoots at the ball that is furthest. False: there is none, or nobody left on the walls. */
  intercept(): boolean {
    const b = this.balls.filter(o => this.inSight(o)).sort((p, q) => q.t / q.due - p.t / p.due)[0]
    const s = b && this.nearestTo(b)
    if (!b || !s) return false
    this.shootAt(b, s, Math.max(0.08, Math.min(0.3, (b.due - b.t) * 0.7)))
    return true
  }

  // ─── What they shoot down of it ────────────────────────────────────────────

  /** Which balls of this volley. */
  private readonly stops = new Set<number>()
  private pickStops(): void {
    this.stops.clear()
    hud.stopped = 0
    if (this.o.versus) return
    // (A player's very first volley is theirs. And never the last ball: the camera goes with it.)
    if (this.plan.n === 1 && hud.volleys === 1) return
    for (let n = stopsFor(this.volley, Math.random(), Math.random()); n > 0 && this.stops.size < this.volley - 1;) {
      const k = Math.floor(Math.random() * (this.volley - 1))
      if (!this.stops.has(k)) { this.stops.add(k); n-- }
    }
  }

  /** Somebody on the walls shoots at one of our balls, to meet it in `life` seconds. */
  private shootAt(b: Ball, s: Shooter, life: number): void {
    const { kind } = s
    if (s.gun) s.gun.muzzle(v1, v2); else s.rig.at('weapon', v1, v2.set(0, 0, 0.7))
    v4.set(b.x + b.vx * life, b.y + b.vy * life - 0.5 * b.g * life * life, b.z + b.vz * life)
    if (s.gun) {
      const a = barrelFor(v3.copy(v4).sub(v1))
      s.gun.yaw = a.yaw; s.gun.pitch = a.pitch
      s.gun.update(0)
      s.gun.muzzle(v1, v2)
      s.gun.kick(8)
    }
    s.rig.play(kind === 'cannon' ? MOVES.cannoneerShot : MOVES.mageThrown, 0.04, idleOf(s))
    const way = v3.copy(v4).sub(v1).normalize()
    if (kind === 'cannon') this.fx.muzzle(v1.x, v1.y, v1.z, way.x, way.y, way.z, 0.7); else this.fx.burst(v1.x, v1.y, v1.z, kind === 'ice' ? FROST : EMBER, 0.6)
    b.marked++
    this.flak.push({ kind, to: b, ax: v1.x, ay: v1.y, az: v1.z, bx: v4.x, by: v4.y, bz: v4.z, t: 0, life, trail: this.fx.trailStart(kind === 'ice' ? '#bfeaff' : kind === 'fire' ? '#ff9a3c' : '#ffe27a', 0.34, v1.x, v1.y, v1.z) })
    sfx(kind === 'cannon' ? 'swivel' : kind === 'ice' ? 'iceCast' : 'fireball', this.pan(v1.x, v1.z), 0.8)
  }

  /** The one nearest to where it goes, if anybody is left who can. */
  private nearestTo(b: Ball): Shooter | undefined {
    const end = b.x + b.vx * (b.due - b.t)
    return this.alive().filter(o => !o.hurt).sort((p, q) => Math.abs(p.rig.root.position.x - end) - Math.abs(q.rig.root.position.x - end))[0]
  }
  private foeStops(b: Ball): void {
    const s = this.nearestTo(b)
    if (s) this.shootAt(b, s, Math.max(0.12, b.due * STOP_MEETS - b.t))
  }

  /** One of ours is gone, half way. */
  private stopped(b: Ball): void {
    const { x, y, z } = b
    this.lift(b)
    hud.stopped++
    hud.stoppedId++
    this.director.kick(0.3)
    this.slowDown(0.4, 0.16)
    sfx('shotDown', this.pan(x, z), 1)
    this.fx.burst(x, y, z, '#ffd23c', 1.5)
    this.fx.dust(x, y, z, '#5d5a6c', 1)
    for (let k = 0; k < (this.o.tier === 'weak' ? 4 : 8); k++) {
      const a = Math.random() * 6.28, f = 4 + Math.random() * 8
      this.debris.add(x, y, z, Math.cos(a) * f, 2 + Math.random() * 7, Math.sin(a) * f - 4, 0.3 + Math.random() * 0.25, 0.28, 0.32, SCRAP)
    }
  }

  private shoot(k: number): void {
    this.left--
    hud.balls = this.left
    this.findAim()
    this.gun.update(0)
    this.muzzle(v1, v2)
    const T = this.shotTime()
    const s = SPREAD[k % SPREAD.length]!, at = this.meetAt(v4, T)
    v3.set(at.x + s[0], Math.max(0.6, at.y + s[1]), at.z)
    const v = throwAt(v1, v3, T)
    this.balls.push({
      mine: true, kind: 'cannon', x: v1.x, y: v1.y, z: v1.z, vx: v.x, vy: v.y, vz: v.z, g: GRAVITY, t: 0, life: 4,
      trail: this.fx.trailStart('#ffffff', 0.6, v1.x, v1.y, v1.z), n: k, col: 0, size: 0.8, from: NOWHERE, swerve: 0, hits: 1, marked: 0, seed: 0, ran: 0, duel: null,
      due: T, doomed: this.stops.has(k)
    })
    this.fx.muzzle(v1.x, v1.y, v1.z, v2.x, v2.y, v2.z, 1)
    this.gun.kick(10)
    this.gunner.shove(0.9, 0.5)
    this.director.kick(0.34)
    sfx('cannon', 0, 1)
    if (this.left === 0) this.after(0.12, () => this.follow())
  }

  /** The camera goes with the last ball, and shows what the volley does. */
  private follow(): void {
    this.setPhase('watch')
    this.hurry = false
    this.quietAt = this.clock
    const mine = this.balls.filter(b => b.mine), last = mine[mine.length - 1]
    const tx = this.aimAt.x, ty = this.aimAt.y, tz = this.aimAt.z
    const side = tx > 3 ? -1 : tx < -3 ? 1 : this.turn % 2 ? 1 : -1
    const style = this.turn % 3
    const half = this.castle.wide * U / 2
    const see = { x: tx, y: ty, z: tz }
    let near = 0
    if (style === 2) {
      // From the castle's flank: they come at us and go in
      this.director.go((t, p) => {
        const k = smooth(t / 2.6)
        p.px = tx + side * mix(20, 15, k); p.py = ty + mix(1, 6, k); p.pz = mix(20, 25, k)
        p.lx = tx - side * 1.5; p.ly = ty; p.lz = mix(5, 0, k)
        p.fov = this.lens(mix(52, 44, k))
      }, 0)
    } else {
      this.director.go((t, p) => {
        // Behind the ball while it flies, then we stay outside and look round
        if (last && this.balls.includes(last) && last.z > tz + 2) { see.x = last.x; see.y = last.y; see.z = last.z; near = t }
        const k = smooth((t - near) / 1.9)
        p.px = mix(see.x + side * 3, tx + side * 14, k); p.py = Math.max(3, mix(see.y + 2.4, ty + 4 + 5 * style, k)); p.pz = mix(Math.max(see.z + 9, 17), 31, k)
        p.lx = mix(see.x, tx, k); p.ly = mix(see.y - 0.4, ty - 1, k); p.lz = mix(see.z - 8, -2, k)
        p.fov = this.lens(mix(54, 44, k))
      }, 0.35)
    }
    this.slowDown(0.42, 0.8)
    this.after(0.85, () => this.wide(side, half))
  }

  /** What still falls: from further off, going round. */
  private wide(side: number, half: number): void {
    const see = this.middle()
    this.after(0.75, () => {
      if (this.phase !== 'watch') return
      if (this.chunks.length || this.creaked > this.clock - 1) {
        this.director.go((t, p) => {
          const a = side * (0.62 - t * 0.09)
          const d = 30 + half * 0.75
          p.px = see.x * 0.5 + Math.sin(a) * d; p.py = Math.max(9, see.y * 0.7 + 12 + t * 1.2); p.pz = Math.cos(a) * d
          p.lx = see.x * 0.7; p.ly = see.y * 0.8; p.lz = -4
          p.fov = this.lens(48)
        }, 1.1)
      }
    })
  }

  private middle(): { x: number; y: number } {
    if (!this.hits.length) return { x: this.aimAt.x, y: this.aimAt.y }
    let x = 0, y = 0
    for (const h of this.hits) { x += h.x; y += h.y }
    return { x: x / this.hits.length, y: y / this.hits.length }
  }

  private watchStep(): void {
    const busy = this.balls.length > 0 || this.chunks.length > 0 || this.creaks() || this.carrier?.state === 'falls'
    if (busy) this.quietAt = this.clock
    const quiet = this.clock - this.quietAt
    const long = this.real - this.phaseAt
    if (this.castle.share <= FALLS_AT) { this.win(); return }
    if ((quiet > 1.5 && long > 2.6) || (this.hurry && !this.balls.length && !this.chunks.length) || long > 11) this.endVolley()
  }

  /** Something is about to give way (what waits for the harpoon is not). */
  private creaks(): boolean { return this.castle.cells.some(c => c.creak > 0 && c.creak < Infinity && c.state === 'stands') }

  private endVolley(): void {
    // Nobody over there can shoot, so there is no harpoon either: what waited for it falls now
    if (this.waits && !this.alive().some(s => !s.hurt)) { this.letGo(); this.hurry = false; this.quietAt = this.clock; if (this.real - this.phaseAt < 11) return }
    this.charge(this.shareBefore - this.castle.share, true)
    const lost = Math.round((this.shareBefore - this.castle.share) * 100)
    hud.burst = lost
    hud.burstId++
    if (this.o.versus) { this.setPhase('enemy'); this.onTurn?.(); return }
    if (this.alive().some(s => !s.hurt)) this.startEnemy()
    else if (this.alive().length) this.startAim()
    else {
      // Nobody left to answer: one free volley, then others climb up
      if (this.empty++ > 0) this.reinforce()
      this.startAim()
    }
  }

  private empty = 0
  /** Two more take the places of those who fell, on towers that still stand. */
  private reinforce(): void {
    this.empty = 0
    const taken = new Set<number>()
    for (const s of this.shooters.filter(o => o.out).slice(0, 2)) {
      const { castle } = this, tops = Array.from({ length: castle.wide * castle.deep }, (_, n) => castle.topOf(n % castle.wide, Math.floor(n / castle.wide)))
      const cell = tops
        .filter((c): c is Cell => !!c && !taken.has(c.i) && !castle.covered(c) && castle.columnHeight(c.i, c.j) === c.k + 1)
        // (Nothing as high in front of them.)
        .filter(c => !tops.some(o => o && o.i === c.i && o.j < c.j && o.k >= c.k))
        .sort((a, b) => a.j - b.j || b.hp - a.hp || b.k - a.k)[0]
      if (!cell) return
      taken.add(cell.i)
      s.cell = cell
      s.out = false
      s.off = null
      s.nerve = NERVE
      s.hurt = 0
      s.rig.root.visible = true
      s.rig.root.rotation.set(0, 0, 0)
      s.rig.play(idleOf(s), 0)
      this.stand(s)
      this.fx.dust(s.rig.root.position.x, s.rig.root.position.y + 1, s.rig.root.position.z, '#ffffff', 1.5)
      sfx('horn', this.pan(s.rig.root.position.x, 0), 0.8)
    }
    this.countShooters()
  }

  /** On top of the tower: the gun beside its gunner. */
  private stand(s: Shooter): void {
    const b = this.castle.brim(s.cell), y = this.castle.foot(s.cell) + U + b.up, x = this.castle.cx(s.cell), z = this.castle.cz(s.cell) + b.out
    if (s.gun) {
      s.gun.root.visible = true
      s.gun.root.rotation.set(0, 0, 0)
      s.gun.yaw = Math.PI
      s.gun.root.position.set(x - 0.6, y, z + 0.5)
      s.gun.update(0)
      s.rig.root.position.set(x + 1.05, y, z - 0.35)
    } else s.rig.root.position.set(x, y, z + 0.5)
  }

  // ─── Things that hit walls ─────────────────────────────────────────────────

  private pan(x: number, z: number): number {
    v3.set(x, 5, z).project(this.camera)
    return Math.max(-0.8, Math.min(0.8, v3.x * 0.7))
  }

  private flyBalls(dt: number): void {
    for (let n = this.balls.length - 1; n >= 0; n--) {
      const b = this.balls[n]
      // (The blow before this one may have ended the battle and cleared the sky.)
      if (!b) continue
      const ox = b.x, oy = b.y, oz = b.z
      // (A swing that has begun does not wait for the ball: the clang follows the tap at once.)
      b.t += b.duel?.swing ? dt * 2.6 : dt
      if (b.mine) {
        if (b.doomed && b.t >= b.due * STOP_FIRES) { b.doomed = false; this.foeStops(b) }
        b.vy -= b.g * dt
        b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt
      } else {
        flightOf(b, Math.min(b.t, b.life), v1)
        b.vx = (v1.x - ox) / dt; b.vy = (v1.y - oy) / dt; b.vz = (v1.z - oz) / dt
        b.x = v1.x; b.y = v1.y; b.z = v1.z
      }
      if (b.trail >= 0) this.fx.trailTo(b.trail, b.x, b.y, b.z, dt)
      if (b.kind === 'fire') b.ran = this.magic.stream(ox, oy, oz, b.x, b.y, b.z, b.vx, b.vy, b.vz, b.size * grown(b), b.seed, b.ran)
      if (b.kind === 'fire' && Math.random() < dt * 70) {
        // Embers torn off it
        this.fx.bit(b.x, b.y, b.z, b.vx * 0.25 + (Math.random() - 0.5) * 7, b.vy * 0.25 + Math.random() * 5, b.vz * 0.25 + (Math.random() - 0.5) * 5, { kind: 2, life: 0.4 + Math.random() * 0.5, size: 0.26, grow: 0.2, color: EMBER, to: '#c02808', drag: 1.6, fall: 3 })
      } else if (b.kind === 'ice') {
        if (Math.random() < dt * 34) this.fx.bit(b.x, b.y, b.z, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 3, b.vz * 0.12, { kind: 2, life: 0.7, size: 0.2, grow: 0.3, color: '#f2fcff', drag: 2, fall: 5 })
        if (Math.random() < dt * 8) this.magic.mist(b.x - b.vx * 0.05, b.y - b.vy * 0.05, b.z - b.vz * 0.05, 0.9, 0.7)
      }
      let gone = false
      if (b.mine) {
        const s = this.inTheWay(ox, oy, oz, b)
        const wall = s ? null : this.castle.strike(ox, oy, oz, b.x, b.y, b.z), under = s ? null : this.carrier?.strike(ox, oy, oz, b.x, b.y, b.z)
        const hit = under && (!wall || under.z > wall.z) ? { ...under, cell: undefined } : wall
        if (s) { this.strikeFolk(s, b); gone = true } else if (hit) { this.strikeWall(hit.x, hit.y, hit.z, hit.cell); gone = true } else if (b.y < 0.4 || b.z < -70 || b.t > b.life) {
          if (b.y < 1) { this.fx.dust(b.x, 0.6, b.z, this.land.look.groundLight, 1.6); sfx('thud', this.pan(b.x, b.z), 0.7); this.director.kick(0.15) }
          gone = true
        }
      } else if (b.duel?.back) {
        if (!b.duel.foeSwings && b.life - b.t < 0.14) this.foeSwings(b.duel)
        if (b.t >= b.life) gone = this.reaches(b, b.duel)
      } else if (b.duel?.swing && b.t >= b.life) this.strikeBack(b, b.duel)
      else if (b.t >= b.life) { this.strikeFort(b); gone = true }
      if (gone) this.lift(b)
    }
  }

  private lift(b: Ball): void {
    const at = this.balls.indexOf(b)
    if (at < 0) return
    this.fx.trailEnd(b.trail)
    this.balls.splice(at, 1)
  }

  /** Somebody on the walls whom a ball meets on its way. */
  private inTheWay(ox: number, oy: number, oz: number, b: Ball): Shooter | null {
    const dx = b.x - ox, dy = b.y - oy, dz = b.z - oz, l = dx * dx + dy * dy + dz * dz || 1
    for (const s of this.shooters) {
      if (s.out) continue
      const p = s.rig.root.position
      const px = p.x - ox, py = p.y + 1.8 - oy, pz = p.z - oz
      const k = Math.max(0, Math.min(1, (px * dx + py * dy + pz * dz) / l))
      if (Math.hypot(px - dx * k, (py - dy * k) * 0.7, pz - dz * k) < 1.35) return s
    }
    return null
  }

  /** Hit squarely: off the wall they go. */
  private strikeFolk(s: Shooter, b: Ball): void {
    this.hits.push(new Vector3(b.x, b.y, b.z))
    this.fx.burst(b.x, b.y, b.z, '#ffe08a', 1)
    this.director.kick(0.35)
    sfx('wallHit', this.pan(b.x, b.z), 0.6)
    haptic('impact')
    this.throwOff(s, Math.sign(s.rig.root.position.x - b.x || 1) * (3 + Math.random() * 4))
    this.countShooters()
  }

  private throwOff(s: Shooter, vx: number): void {
    s.out = true
    this.felled++
    this.fresh++
    s.off = { vx, vy: 10 + Math.random() * 4, vz: 6 + Math.random() * 5, spin: (Math.random() < 0.5 ? -1 : 1) * (2.2 + Math.random() * 2), t: 0 }
    s.rig.look = null
    s.rig.play(MOVES.downed, 0.05, MOVES.fall)
    sfx('wail', this.pan(s.rig.root.position.x, 0), 0.8)
  }

  private strikeWall(x: number, y: number, z: number, at?: Cell, power = this.power, reach = this.reach): void {
    this.hits.push(new Vector3(x, y, z))
    this.strikeDrives(x, y, z, power, reach)
    let broke = 0
    for (const h of this.castle.blast(x, y, z, power, reach)) {
      if (h.killed) { broke++; this.wall.shatter(h.cell, x, y, z - 1, 13) } else if (h.cell.cracked) this.wall.crack(h.cell, x, y, z, reach * 0.75, 11)
    }
    this.fx.impact(x, y, z, 1, at?.cap ? this.plan.style.roof : this.plan.color, 1)
    this.director.kick(0.42 + broke * 0.05)
    sfx('wallHit', this.pan(x, z), 1)
    haptic('impact')
    if (broke) sfx('crumble', this.pan(x, z), Math.min(1, 0.55 + broke * 0.15))
    if (this.king.playing !== MOVES.panic && !this.kingOff) {
      this.king.play(MOVES.panic, 0.2)
      this.after(3.5, () => { if (!this.kingOff && this.phase !== 'won') this.king.play(MOVES.kingIdle, 0.4) })
    }
    for (const s of this.shooters) {
      if (s.out) continue
      const p = s.rig.root.position
      const d = Math.hypot(p.x - x, p.y - y, p.z - z)
      if (d < reach + 1.4) {
        // Splinters: hurt they miss a turn, hurt again they are off
        if (--s.nerve <= 0) { this.throwOff(s, Math.sign(p.x - x) * 5); this.countShooters(); continue }
        s.hurt = 1
        s.rig.play(MOVES.flinch, 0.06, MOVES.wounded)
        s.rig.shove(1.2, 0.6, Math.sign(p.x - x))
        this.fx.burst(p.x, p.y + 2.2, p.z + 0.6, '#ffd890', 0.45)
        sfx('ouch', this.pan(p.x, 0), 0.8)
      } else if (d < 13) { s.rig.play(MOVES.stagger, 0.08, idleOf(s)); s.rig.shove(0.8, 0.4, Math.sign(p.x - x) * 0.6) }
    }
    this.give({ x, z })
  }

  /** Whatever nothing holds any more comes loose; what carries too much starts to creak. */
  private give(hole: { x: number; z: number } | null): void {
    for (const piece of this.castle.loosen()) this.drop(piece, hole)
    if (this.sway && this.sway.cell.state !== 'stands') this.endSway()
    for (const c of this.castle.overloaded()) {
      if (c.creak) continue
      c.creak = this.canWait(c) ? Infinity : this.clock + 0.35 + Math.random() * 0.9
      this.creaked = this.clock
      this.wall.crack(c, this.castle.cx(c), this.castle.cy(c), this.castle.cz(c) + 2, 1.4, 3)
      this.fx.dust(this.castle.cx(c), this.castle.cy(c), this.castle.cz(c) + 2.2, this.plan.color, 0.6)
      sfx('creak', this.pan(this.castle.cx(c), 0), 0.7)
    }
    this.debris.wake()
    this.checkFolk()
    hud.castle01 = Math.max(0, (this.castle.share - FALLS_AT) / (1 - FALLS_AT))
  }

  /** One piece on its way down. */
  private drop(piece: Cell[], hole: { x: number; z: number } | null): Chunk {
    this.wall.tear(piece)
    const k = new Chunk(this.castle, piece, hole, Math.random())
    if (this.sway && piece.some(c => this.sway!.cells.includes(c))) k.leaned(this.sway.turn, this.sway.foot)
    this.chunks.push(k)
    v1.set(0, 0, 0)
    for (const c of piece) v1.add(v2.set(this.castle.cx(c), this.castle.cy(c), this.castle.cz(c)))
    this.fallAt.copy(v1.divideScalar(piece.length))
    if (piece.length >= 3) { sfx('rumble', this.pan(this.fallAt.x, 0), Math.min(1, piece.length / 9)); this.director.kick(0.2) }
    return k
  }

  private fall(dt: number): void {
    let changed = false
    for (const c of this.castle.cells) {
      if (!c.creak || c.state !== 'stands' || c.creak > this.clock) continue
      this.castle.remove(c, 'gone')
      const x = this.castle.cx(c), y = this.castle.cy(c), z = this.castle.cz(c)
      this.wall.shatter(c, x, y, z - 1, 6)
      this.fx.dust(x, y, z + 1, this.plan.color, 1.6)
      sfx('crumble', this.pan(x, z), 0.8)
      this.give({ x, z: z + 2 })
    }
    const falls = this.chunks.map(k => ({ k, down: k.step(dt) as Crumble[] }))
    // Two that meet in the air: dust and stones where they touch, and at speed a module of the lighter one breaks out
    for (const hit of collide(this.chunks)) {
      if (hit.speed < KNOCKS) continue
      this.fx.dust(hit.x, hit.y, hit.z, this.plan.color, Math.min(1.4, 0.4 + hit.speed * 0.08))
      if (this.clock - this.lastCrumble > 0.07) { this.lastCrumble = this.clock; sfx('crumble', this.pan(hit.x, hit.z), Math.min(0.8, hit.speed * 0.08)) }
      const [k, c] = hit.a.mass < hit.b.mass ? [hit.a, hit.ca] : [hit.b, hit.cb]
      if (hit.speed > BREAKS && k.cells.includes(c) && k.spares(c)) falls.find(f => f.k === k)!.down.push(k.lose(c))
    }
    for (let n = this.chunks.length - 1; n >= 0; n--) {
      const { k, down } = falls[n]!
      for (const b of down) {
        v1.set(b.vx * 0.55, Math.max(-14, b.vy * 0.3), b.vz * 0.55)
        this.wall.shatter(b.cell, b.x, b.y - 2.4, b.z, 5, k.ride, v1)
        this.fx.dust(b.x, b.y - 1, b.z, this.plan.color, 1)
        this.director.kick(0.16)
        if (this.clock - this.lastCrumble > 0.07) { this.lastCrumble = this.clock; sfx('crumble', this.pan(b.x, b.z), 0.75) }
        if (b.onto) {
          changed = true
          // What a storey lands on takes a share of the blow
          const hit = this.castle.hurt(b.onto, this.plan.hp * LANDS * (b.cell.cap ? ROOF_LANDS : 1))
          if (hit.killed) this.wall.shatter(b.onto, b.x, b.y, b.z, 6); else this.wall.crack(b.onto, b.x, b.y - 1, b.z, 2.2, 5)
        }
      }
      if (k.done) this.chunks.splice(n, 1); else this.wall.carry(k)
    }
    if (changed) this.give(null)
  }

  // ─── The people on the walls ───────────────────────────────────────────────

  private alive(): Shooter[] { return this.shooters.filter(s => !s.out) }

  private countShooters(): void {
    const a = this.alive()
    hud.guns = a.filter(s => s.kind === 'cannon').length
    hud.frost = a.filter(s => s.kind === 'ice').length
    hud.mages = a.length - hud.guns - hud.frost
  }

  /** Whose wall is gone goes with it. */
  private checkFolk(): void {
    let some = false
    for (const s of this.shooters) {
      if (s.out || s.cell.state === 'stands') continue
      some = true
      this.throwOff(s, (Math.random() - 0.5) * 7)
    }
    if (some) this.countShooters()
    if (this.kingCell && this.kingCell.state !== 'stands' && !this.kingOff) {
      this.kingOff = { vx: 3, vy: 12, vz: 9, spin: 2.6, t: 0 }
      this.king.play(MOVES.fall, 0.12)
      sfx('wail', 0, 1)
    }
  }

  private tumble(rig: Rig, off: NonNullable<Shooter['off']>, dt: number): void {
    const p = rig.root.position
    off.t += dt
    if (p.y > 0.01 || off.vy > 0) {
      off.vy -= GRAVITY * 0.8 * dt
      p.x += off.vx * dt; p.y += off.vy * dt; p.z += off.vz * dt
      rig.root.rotation.x += off.spin * dt
      rig.root.rotation.z += off.spin * 0.4 * dt
      if (p.y <= 0.6 && off.vy < 0) {
        p.y = 0; off.vy = 0; off.t = 100
        this.fx.dust(p.x, 0.8, p.z, '#ffffff', 2)
        rig.root.visible = false
        sfx('thud', this.pan(p.x, p.z), 0.6)
      }
    }
  }

  private figures(dt: number): void {
    this.cheerers?.update(dt)
    this.gun.update(dt)
    this.gunner.update(dt)
    this.seatGuns(dt)
    if (this.gunnerOff) this.tumble(this.gunner, this.gunnerOff, dt)
    if (this.gunFall) {
      const g = this.gun.root
      this.gunFall.vy -= GRAVITY * dt
      g.position.y = Math.max(0.5, g.position.y + this.gunFall.vy * dt)
      if (g.position.y > 0.5) { g.rotation.z += this.gunFall.spin * dt; g.rotation.x -= this.gunFall.spin * 0.5 * dt }
    }
    this.beat++
    for (let n = 0; n < this.shooters.length; n++) {
      const s = this.shooters[n]!
      if (s.out) {
        if (s.off && s.rig.root.visible) this.tumble(s.rig, s.off, dt)
        if (s.gun?.root.visible && s.off) {
          const g = s.gun.root
          g.position.y -= (6 + s.off.t * 20) * dt
          g.position.z += 4 * dt
          g.rotation.x += 2.4 * dt
          if (g.position.y < 0.4) { g.visible = false; this.fx.dust(g.position.x, 1, g.position.z, '#ffffff', 1.4); sfx('thud', this.pan(g.position.x, 0), 0.8) }
        }
        if (s.off) s.off.t += s.rig.root.visible ? 0 : dt
        continue
      }
      s.gun?.update(dt)
      this.live(s.rig, dt, n)
    }
    if (this.kingOff) { if (this.king.root.visible) { this.tumble(this.king, this.kingOff, dt); this.king.update(dt) } } else this.king.update(dt)
    for (const s of this.shooters) if (s.out && s.rig.root.visible) s.rig.update(dt)
  }

  private beat = 0
  private readonly late: number[] = []
  /** Who is not in the picture stands still; on a weak device the far ones move every other frame. */
  private live(rig: Rig, dt: number, n: number): void {
    const p = v1.copy(rig.root.position).setY(rig.root.position.y + 1.6).project(this.camera)
    const seen = p.z < 1 && Math.abs(p.x) < 1.25 && Math.abs(p.y) < 1.35
    for (const m of rig.meshes) m.visible = seen
    const owed = this.late[n] = (this.late[n] ?? 0) + dt
    if (!seen && owed < 0.25) return
    if (this.o.tier === 'weak' && (this.beat + n) % 2 && owed < 0.1) return
    rig.update(owed)
    this.late[n] = 0
  }

  // ─── The small guns ────────────────────────────────────────────────────────

  /** Where each one stands: the towers first, from the inside out, then beside the big gun. */
  private placeGuns(n: number): void {
    const w = this.fort.wide, m = this.midL
    const cols = Array.from({ length: m }, (_, k) => [m - 1 - k, m + 2 + k]).flat().filter(i => i >= 0 && i < w)
    for (let k = 0; k < n; k++) {
      const i = cols[k % cols.length]!, twice = n > cols.length, side = i < m ? -1 : 1
      this.gunCol.push({ i, dx: twice ? (k < cols.length ? -side : side) * 0.95 : 0 })
      this.guns.push(new Swivel())
    }
  }

  private seatGuns(dt: number): void {
    let ready = 0
    this.guns.forEach((g, n) => {
      const { i, dx } = this.gunCol[n]!
      const y = Math.max(0, this.fort.columnHeight(i, 0) * U)
      const p = g.root.position
      p.x = this.fort.cx({ i }) + dx; p.z = FORT_Z + 1.25
      // A storey shot away under it: down it comes with the rest
      p.y = dt ? Math.max(y, p.y - 16 * dt) : y
      const was = g.frozen > 0
      g.update(dt)
      if (was && g.frozen <= 0) sfx('iceCrack', this.pan(p.x, p.z), 0.5)
      if (g.ready) ready++
    })
    if (hud.guard !== ready) hud.guard = ready
  }

  /** The enemy shot nearest to landing that nothing is on its way to yet. */
  private nearest(): Ball | null {
    let best: Ball | null = null
    for (const b of this.balls) if (comesAt(b) && b.marked < b.hits && (!best || b.life - b.t < best.life - best.t)) best = b
    return best
  }

  private flyFlak(dt: number): void {
    for (let n = this.flak.length - 1; n >= 0; n--) {
      const f = this.flak[n]
      if (!f) continue
      f.t += dt
      const k = Math.min(1, f.t / f.life)
      this.fx.trailTo(f.trail, mix(f.ax, f.bx, k), mix(f.ay, f.by, k), mix(f.az, f.bz, k), dt)
      if (k < 1) continue
      this.fx.trailEnd(f.trail)
      this.flak.splice(n, 1)
      f.to.marked--
      if (this.balls.includes(f.to)) this.meet(f.to)
    }
  }

  /** The two meet in the air. */
  private meet(b: Ball): void {
    if (b.mine) { this.stopped(b); return }
    const { x, y, z } = b
    this.director.kick(0.3)
    if (--b.hits > 0) {
      // Only the shell of ice breaks: the core flies on
      b.size *= 0.6
      this.shards(x, y, z, 14, b)
      this.magic.mist(x, y, z, 2.2)
      sfx('iceCrack', this.pan(x, z), 1)
      return
    }
    this.shotDown++
    this.lift(b)
    if (b.duel) this.rallyOver(0.5)
    for (const t of this.threats) if (t.n === b.n) t.done = true
    this.slowDown(0.35, 0.22)
    sfx('shotDown', this.pan(x, z), 1)
    if (b.kind === 'fire') { this.magic.explode(x, y, z, 0.8); this.fx.burst(x, y, z, EMBER, 1.2) }
    else if (b.kind === 'ice') { this.shards(x, y, z, 24, b); this.magic.mist(x, y, z, 3); this.fx.burst(x, y, z, FROST, 0.8) }
    else {
      this.fx.burst(x, y, z, '#ffd23c', 1.4)
      for (let k = 0; k < 7; k++) {
        const a = Math.random() * 6.28, f = 5 + Math.random() * 8
        this.debris.add(x, y, z, Math.cos(a) * f, 3 + Math.random() * 7, Math.sin(a) * f, 0.3 + Math.random() * 0.25, 0.28, 0.32, SCRAP)
      }
    }
  }

  private shards(x: number, y: number, z: number, n: number, b: Ball): void {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.28, u = Math.random() * 3.14, f = 5 + Math.random() * 12
      this.fx.bit(x, y, z, Math.cos(a) * Math.sin(u) * f + b.vx * 0.2, Math.cos(u) * f, Math.sin(a) * Math.sin(u) * f + b.vz * 0.2, { kind: 2, life: 0.5 + Math.random() * 0.5, size: 0.5, grow: 0.5, color: k % 3 ? FROST : '#ffffff', drag: 1.2, fall: 16 })
    }
  }

  // ─── Their turn ────────────────────────────────────────────────────────────

  private turnOver = false

  private startEnemy(): void {
    this.rolls = false
    this.setPhase('enemy')
    this.turnOver = false
    this.rally = null
    this.holdUntil = 0
    const list = this.alive().filter(s => !s.hurt)
    const order = list.map((s, n) => ({ s, k: (n * 5 + this.turn) % list.length, n })).sort((a, b) => a.k - b.k || a.n - b.n)
    // Never the same wall twice in a wave, as long as there are walls enough
    const cols = Array.from({ length: this.fort.wide }, (_, i) => (i * 5 + this.turn * 3) % this.fort.wide)
    const walls = [...new Set([...cols, ...cols.map((_, i) => i)])].sort((a, b) => Number(this.mid(a)) - Number(this.mid(b)))
    const { together } = this.plan
    // With `rally.ts`: one of them, a mage if there is one, shoots at our gunner first and alone
    const duel = returns.on ? RALLY_ORDER.map(k => order.findIndex(o => o.s.kind === k)).find(k => k >= 0)! : -1
    if (duel > 0) order.unshift(...order.splice(duel, 1))
    const alone = duel < 0 ? 0 : 1, wait = alone ? SHOTS[order[0]!.s.kind].flight + 0.35 : 0
    this.findWeak()
    this.threats = order.map(({ s }, i) => {
      const n = Math.max(0, i - alone), first = i < alone
      return {
        s, at: this.clock + 0.55 + WIND_UP + (first ? 0 : wait) + Math.floor(n / together) * WAVE + (n % together) * WITHIN,
        col: first ? this.midL : walls[(n % together + Math.floor(n / together) * 2) % walls.length]!, fired: false, n: i, done: false, led: false, duel: first
      }
    })
    const first = this.threats[0]!.s.rig.root.position
    const fx = first.x, fy = first.y, fz = first.z
    const side = fx > 0 ? -1 : 1
    // One look at who is about to fire, then back behind our own walls
    this.director.go((t, p) => {
      p.px = fx + side * (4.5 - t * 0.8); p.py = fy + 4.6; p.pz = fz + 15 - t * 0.9
      p.lx = fx; p.ly = fy + 1.7; p.lz = fz
      p.fov = this.lens(38)
    }, 0)
    this.after(1.35, () => { if (this.phase === 'enemy') this.director.go(this.homeShot, 0.75) })
    this.gunner.play(MOVES.gunnerPeer, 0.3, MOVES.gunnerIdle)
  }

  /** Who was too hurt to fire has had the turn to get up again. */
  private rest(): void {
    for (const s of this.alive()) {
      if (!s.hurt) continue
      s.hurt--
      if (!s.hurt) s.rig.play(idleOf(s), 0.6)
    }
  }

  /** Behind the fort: our walls below, theirs above. */
  private readonly homeShot: Shot = (t, p) => {
    const s = this.turn % 2 ? 1 : -1
    const up = this.w / this.h < 0.9
    const { tall } = this
    // (The bigger the fort, the further back.)
    const more = (this.fort.wide - 4) * (up ? 5.8 : 3.2)
    p.px = s * (6.5 - t * 0.1); p.py = (up ? 22 : 18) + more * (up ? 0.4 : 1.15); p.pz = FORT_Z + (up ? 33 : 27) + more
    p.lx = 0; p.ly = 8.5 + tall * 0.07; p.lz = 34
    p.fov = this.lens(up ? 47 : 42)
  }

  private colTop(i: number): number { return Math.max(0.1, this.fort.columnHeight(i, 0)) * U }

  /** They wind up so long before their shot that it leaves the hand as the move ends. */
  private lead(t: Threat): void {
    t.led = true
    t.s.rig.play(t.s.kind === 'cannon' ? MOVES.cannoneerAim : MOVES.mageCast, 0.25)
    sfx(t.s.kind === 'cannon' ? 'fuse' : t.s.kind === 'ice' ? 'iceCast' : 'charge', this.pan(t.s.rig.root.position.x, 0), 0.6)
  }

  private enemyStep(): void {
    // What a rally broke over there may have been the last of it
    if (this.rallied && this.castle.share <= FALLS_AT) { this.threats = []; hud.incoming = hud.gold = false; this.win(); return }
    const held = this.rally !== null || this.clock < this.holdUntil
    const gold = this.goldNow() !== null
    if (hud.gold !== gold) hud.gold = gold
    let open = false
    let any = false
    for (const t of this.threats) {
      if (t.done) continue
      open = true
      if (!t.fired) {
        if (t.s.out || t.s.hurt) { t.done = true; continue }
        // (A tower that is down: the wall between takes it, and the mark says so.)
        if (this.fort.columnHeight(t.col, 0) === 0) t.col = Array.from({ length: this.fort.wide }, (_, i) => i).find(i => this.fort.columnHeight(i, 0) > 0) ?? this.midL
        if (held) continue
        if (!t.led && this.clock >= t.at - (t.s.kind === 'cannon' ? MOVES.cannoneerAim : MOVES.mageCast).dur) this.lead(t)
        if (this.clock >= t.at) this.enemyShoot(t)
      } else any = true
    }
    if (hud.incoming !== any) hud.incoming = any
    if (!open && !held && !this.balls.length && !(this.rallied && this.chunks.length)) {
      if (this.fortHp <= 0) return
      if (this.turnOver) return
      this.turnOver = true
      this.after(this.sway ? 0.55 : 0.9, () => { if (this.phase === 'enemy' && !this.startHook()) this.startAim() })
    }
  }

  private enemyShoot(t: Threat): void {
    t.fired = true
    const { s } = t
    const { kind } = s, how = SHOTS[kind]
    s.rig.play(kind === 'cannon' ? MOVES.cannoneerShot : MOVES.mageThrown, 0.06, idleOf(s))
    if (s.gun) { s.gun.muzzle(v1, v2); s.gun.kick(8) } else s.rig.at('weapon', v1, v2.set(0, 0, 0.7))
    const x = this.fort.cx({ i: t.col }), y = this.colTop(t.col) + 0.2, z = FORT_Z + (this.mid(t.col) ? 0.3 : 1.6)
    if (t.duel) this.gunner.play(MOVES.batReady, 0.35)
    const g = kind === 'ice' ? 13 : 15
    const v = throwAt(v1, t.duel ? v3.set(...AT_HIM) : v3.set(x, y, z), how.flight, g)
    if (s.gun) { const b = barrelFor(v); s.gun.yaw = b.yaw; s.gun.pitch = b.pitch }
    this.balls.push({
      mine: false, kind, x: v1.x, y: v1.y, z: v1.z, vx: v.x, vy: v.y, vz: v.z, g, t: 0, life: how.flight,
      trail: kind === 'fire' ? -1 : this.fx.trailStart(kind === 'ice' ? '#bfeaff' : '#ffffff', kind === 'ice' ? 0.7 : 0.55, v1.x, v1.y, v1.z), n: t.n, col: t.col, size: how.size,
      from: { x: v1.x, y: v1.y, z: v1.z, vx: v.x, vy: v.y, vz: v.z }, swerve: how.swerve * (t.n % 2 ? 1 : -1), hits: how.hits, marked: 0, seed: Math.random(), ran: 0, due: how.flight, doomed: false,
      duel: t.duel ? { foe: s, returned: 0, holds: holdsFor(kind, this.plan.n, Math.random()), back: false, swing: false, foeSwings: false, ...this.moment(0) } : null
    })
    const d = Math.hypot(v.x, v.y, v.z)
    if (kind === 'fire') { this.magic.explode(v1.x, v1.y, v1.z, 0.42); this.fx.burst(v1.x, v1.y, v1.z, EMBER, 0.6) }
    else if (kind === 'ice') { this.magic.mist(v1.x, v1.y, v1.z, 2); this.fx.burst(v1.x, v1.y, v1.z, FROST, 0.6) }
    else this.fx.muzzle(v1.x, v1.y, v1.z, v.x / d, v.y / d, v.z / d, 1)
    sfx(kind === 'fire' ? 'fireball' : kind === 'ice' ? 'iceCast' : 'cannonFar', this.pan(v1.x, v1.z), 0.9)
  }

  /** A tap in their turn: a small gun shoots at the shot under it, if one is loaded. */
  tap(px: number, py: number): boolean {
    if (this.phase !== 'enemy') return false
    // (Nothing else is in the air with it: anywhere on the screen is on it.)
    if (this.swing()) return false
    let best: Ball | null = null, far = Math.max(74, Math.min(this.w, this.h) * 0.15)
    for (const b of this.balls) {
      if (!comesAt(b) || b.marked >= b.hits) continue
      v1.set(b.x, b.y, b.z).project(this.camera)
      const d = Math.hypot((v1.x * 0.5 + 0.5) * this.w - px, (0.5 - v1.y * 0.5) * this.h - py)
      if (d < far) { far = d; best = b }
    }
    return this.shootDown(best)
  }

  private shootDown(best: Ball | null): boolean {
    if (!best) return false
    // Still to be learned: too soon, and it says so
    if (best.duel && link.learning()) { this.shiver = 0.4; sfx('denied'); return false }
    // The loaded gun nearest to where it comes down
    let gun: Swivel | null = null
    for (const g of this.guns) if (g.ready && (!gun || Math.abs(g.root.position.x - best.x) < Math.abs(gun.root.position.x - best.x))) gun = g
    if (!gun) { hud.refusedId++; sfx('denied'); return false }
    gun.muzzle(v1)
    // Where the two meet: the shot goes on flying while our ball is on its way
    let life = 0.2
    for (let k = 0; k < 3; k++) {
      flightOf(best, best.t + life, v2)
      life = Math.min(Math.max(0.03, best.life - best.t - 0.02), Math.max(0.1, v1.distanceTo(v2) / 105))
    }
    flightOf(best, best.t + life, v2)
    gun.fireAt(v2, v1)
    gun.muzzle(v1)
    const way = v3.copy(v2).sub(v1).normalize()
    this.fx.muzzle(v1.x, v1.y, v1.z, way.x, way.y, way.z, 0.55)
    best.marked++
    this.flak.push({ kind: 'cannon', to: best, ax: v1.x, ay: v1.y, az: v1.z, bx: v2.x, by: v2.y, bz: v2.z, t: 0, life, trail: this.fx.trailStart('#ffe27a', 0.28, v1.x, v1.y, v1.z) })
    this.director.kick(0.12)
    sfx('swivel', this.pan(v1.x, v1.z), 1)
    return true
  }

  // ─── A shot struck back (`rally.ts`) ───────────────────────────────────────

  /** The ball of the rally that is on: from the first return to the miss. */
  private rally: Ball | null = null
  /** Something was struck back in this battle: walls may fall in their turn too. */
  private rallied = false
  private rallyMost = 0
  /** The other shots wait until then (battle clock). */
  private holdUntil = 0
  /** A tap too soon, 0.4 → 0. */
  private shiver = 0

  private moment(returned: number): { gold: number; slow: number } {
    const learning = link.learning(), slow = slowFor(learning, this.o.calm)
    return { slow, gold: momentFor(returned, learning) * slow }
  }

  /** The shot that can be struck back at this moment; `early`: or as good as. */
  private goldNow(early = 0): Ball | null {
    if (!returns.on || this.phase !== 'enemy') return null
    for (const b of this.balls) if (b.duel && comesAt(b) && b.marked < b.hits && b.life - b.t <= b.duel.gold + early * b.duel.slow) return b
    return null
  }

  /** The player's tap in the gold moment. */
  private swing(): boolean {
    const b = this.goldNow(TOO_SOON)
    if (!b) return false
    if (b.hits > 1) {
      // Ice: the first blow takes only its shell
      b.hits--
      b.size *= 0.75
      this.shards(b.x, b.y, b.z, 14, b)
      sfx('iceCrack', this.pan(b.x, b.z), 1)
      this.director.kick(0.2)
      return true
    }
    b.duel!.swing = true
    hud.gold = false
    this.gunner.play(MOVES.batSwing, 0.05, MOVES.batReady)
    if (!this.rally) {
      this.rally = b
      this.director.go(this.rallyShot, 0.45)
    }
    return true
  }

  /** Clang. */
  private strikeBack(b: Ball, d: Duel): void {
    d.returned++
    this.rallied = true
    this.rallyMost = Math.max(this.rallyMost, d.returned)
    hud.rally = d.returned
    hud.returnedId++
    d.swing = d.foeSwings = false
    d.back = true
    b.size = SHOTS[b.kind].size * sizeFor(d.returned)
    this.clang(b, 1)
    // (A moment's stop in the blow itself.)
    this.slowDown(0.1, 0.09)
    haptic('impact')
    const p = d.foe.rig.root.position
    this.send(b, v3.set(p.x, p.y + 2, p.z + 1.4), thereFor(d.returned))
  }

  private clang(b: Ball, k: number): void {
    const pan = this.pan(b.x, b.z)
    this.fx.burst(b.x, b.y, b.z, '#ffe27a', 1.1 + k * 0.4)
    if (b.kind === 'fire') { this.magic.explode(b.x, b.y, b.z, 0.35); this.fx.burst(b.x, b.y, b.z, EMBER, 1) } else if (b.kind === 'ice') this.shards(b.x, b.y, b.z, 10, b)
    this.director.kick(0.45 * k)
    sfx('clang', pan, k)
    if (b.kind !== 'cannon') sfx(b.kind === 'fire' ? 'fireball' : 'iceCast', pan, 0.7 * k)
  }

  /** Off again from where it is, to be there in `life` seconds. */
  private send(b: Ball, to: Vector3, life: number): void {
    const v = throwAt(b, to, life, b.g)
    Object.assign(b.from, { x: b.x, y: b.y, z: b.z, vx: v.x, vy: v.y, vz: v.z })
    Object.assign(b, { vx: v.x, vy: v.y, vz: v.z, t: 0, life, swerve: -b.swerve })
  }

  private foeSwings(d: Duel): void {
    d.foeSwings = true
    if (d.foe.kind !== 'cannon') d.foe.rig.play(MOVES.batSwing, 0.05, MOVES.batReady)
    else d.foe.rig.play(MOVES.panic, 0.1)
  }

  /** It is over there: struck back once more (false), or it strikes (true). */
  private reaches(b: Ball, d: Duel): boolean {
    const { foe } = d
    if (!foe.out && d.returned <= d.holds) {
      this.clang(b, 0.7)
      d.back = false
      Object.assign(d, this.moment(d.returned))
      this.send(b, v3.set(...AT_HIM), backFor(d.returned))
      return false
    }
    const { blows, power, reach } = breaksFor(d.returned)
    const { x, y, z } = b
    this.fx.burst(x, y, z, b.kind === 'ice' ? FROST : EMBER, 1.6)
    if (b.kind === 'ice') { this.shards(x, y, z, 30, b); this.magic.mist(x, y, z, 4) }
    sfx(b.kind === 'ice' ? 'iceHit' : 'fireHit', this.pan(x, z), 1)
    if (!foe.out) { this.throwOff(foe, (Math.random() - 0.5) * 8); this.countShooters() }
    // First the storey they stood on, then on towards the castle's middle
    for (let k = 0; k < blows; k++) {
      const e = k / 5, bx = mix(x, this.castle.x, e), by = y - 3.2 + (k % 2) * 2.6, bz = z - 1.4 - k * 1.5
      this.after(k * 0.13, () => {
        if (this.phase !== 'enemy') return
        this.magic.explode(bx, by + 1.5, bz + 1.5, 1.05)
        this.strikeWall(bx, by, bz, undefined, this.power * power, this.reach * reach)
      })
    }
    this.director.kick(0.7)
    this.slowDown(0.3, 0.7)
    haptic('reward')
    this.gunner.play(MOVES.cheer, 0.25)
    const side = x > 0 ? -1 : 1
    this.director.go((t, p) => {
      p.px = x + side * (15 + t); p.py = y + 5 + t * 0.6; p.pz = 34 + t * 1.5
      p.lx = x * 0.8; p.ly = y - 2 - t * 0.8; p.lz = -2
      p.fov = this.lens(46)
    }, 0.4)
    this.rallyOver(2.5)
    this.after(2.2, () => { if (this.phase === 'enemy') { this.director.go(this.homeShot, 0.8); this.gunner.play(MOVES.gunnerIdle, 0.4) } })
    return true
  }

  /** Popped, missed or struck home: the others go on after `wait` seconds. */
  private rallyOver(wait: number): void {
    for (const t of this.threats) if (t.duel) t.done = true
    if (this.rally) {
      this.holdUntil = this.clock + wait
      const rest = this.threats.filter(t => !t.fired && !t.done)
      const late = this.holdUntil + 0.2 + WIND_UP - Math.min(...rest.map(t => t.at))
      for (const t of rest) {
        t.at += late
        if (t.led && !t.s.out && !t.s.hurt) t.s.rig.play(idleOf(t.s), 0.3)
        t.led = false
      }
      const over = this.rally
      this.after(wait + 0.4, () => { if (!this.rally || this.rally === over) hud.rally = 0 })
    }
    this.rally = null
    hud.gold = false
  }

  /** Behind our gunner, over his shoulder: the two of them and the ball between. */
  private readonly rallyShot: Shot = (_t, p) => {
    // (Between our own two towers, or one of them hides the ball.)
    const up = this.w / this.h < 0.9
    const g = this.gunner.root.position, foe = this.rally?.duel?.foe.rig.root.position
    p.px = g.x + (up ? 2.4 : 1.2); p.py = g.y + (up ? 7.5 : 7); p.pz = g.z + (up ? 14 : 12)
    p.lx = foe ? foe.x * 0.45 : 0; p.ly = foe ? Math.max(6, foe.y * 0.62) : 9; p.lz = 0
    p.fov = this.lens(up ? 52 : 48)
  }

  private strikeFort(b: Ball): void {
    for (const t of this.threats) if (t.n === b.n) t.done = true
    if (b.duel) {
      if (this.rally) this.after(0.6, () => { if (this.phase === 'enemy') this.director.go(this.homeShot, 0.7) })
      this.rallyOver(0.9)
    }
    const x = b.x, y = b.y, z = b.z
    const how = SHOTS[b.kind], whole = b.hits === how.hits
    this.fortHp = Math.max(0, this.fortHp - this.plan.bite * how.bite * (whole ? 1 : BROKEN_ICE) * costsFor(b.duel?.returned ?? 0))
    hud.fort = this.fortHp
    hud.fort01 = this.fortHp / this.fortMax
    this.fx.impact(x, y, z, -1, b.kind === 'ice' ? FROST : this.own, b.kind === 'cannon' ? 1.1 : 0.7)
    if (b.kind === 'fire') {
      this.magic.explode(x, y, z, 1.25 * Math.min(1.8, costsFor(b.duel?.returned ?? 0)))
      this.fx.burst(x, y, z, EMBER, 1)
      this.burning += this.plan.bite * how.after
      this.burnFor = 2.6
      sfx('fireHit', this.pan(x, z), 1)
    } else if (b.kind === 'ice') {
      this.shards(x, y, z, 26, b)
      this.magic.freeze(x, y - 0.3, z, whole ? 2.2 : 1.2, whole ? 11 : 5, FREEZE + 0.6)
      if (whole) this.freezeGuns(x)
      sfx('iceHit', this.pan(x, z), 1)
    }
    this.director.kick(0.75)
    this.slowDown(0.4, 0.28)
    sfx('fortHit', this.pan(x, z), 1)
    haptic('impact')
    this.wear(b.col, x, y, z)
    this.dragon?.duck()
    // (On what still stands there.)
    if (b.kind === 'fire') for (let k = 0; k < 6; k++) this.magic.burn(x + (Math.random() - 0.5) * 3.2, this.colTop(b.col) - 0.1, z + (Math.random() - 0.5) * 2, 0.8 + Math.random() * 0.8, 2.2 + Math.random() * 1.4)
    const top = this.fort.topOf(b.col, 0)
    if (top) this.home.crack(top, x, y - 1.2, z, BITE_R, 9)
    this.debris.wake()
    if (this.fortHp <= 0) { this.lose(); return }
    this.gunner.play(this.mid(b.col) ? MOVES.stagger : MOVES.duck, 0.08, MOVES.gunnerIdle)
    this.gunner.shove(this.mid(b.col) ? 1.4 : 0.5, 0.8, b.col < this.midL ? 0.8 : -0.8)
    for (const s of this.alive()) if (s.rig.playing === idleOf(s) && !s.hurt && Math.random() < 0.6) s.rig.play(MOVES.laugh, 0.25, idleOf(s))
    if (!this.kingOff) this.king.play(MOVES.laugh, 0.25, MOVES.kingIdle)
  }

  private mid(col: number): boolean { return col === this.midL || col === this.midL + 1 }

  /** The fort's roofs whose tower is gone go too. */
  private unroof(x: number, y: number, z: number, push: number): void {
    for (const c of this.fort.bare()) { this.fort.remove(c, 'gone'); this.home.shatter(c, x, y, z, push) }
  }

  /** As much of the towers is broken as the bar says: first the one that was hit. */
  private wear(col: number, x: number, y: number, z: number): void {
    const towers = this.fort.cells.filter(c => !this.mid(c.i))
    const due = Math.floor((1 - this.fortHp / this.fortMax) * (towers.length + 0.6))
    let gone = towers.filter(c => c.state !== 'stands').length
    while (gone < due) {
      const own = this.mid(col) ? null : this.fort.topOf(col, 0) ?? this.fort.topOf(col, 1)
      const c = own ?? towers.filter(o => o.state === 'stands').sort((a, b) => b.k - a.k)[0]
      if (!c) break
      this.fort.remove(c, 'gone')
      this.home.shatter(c, x, y, z - 1, 11)
      gone++
    }
    this.unroof(x, y, z - 1, 11)
    this.debris.wake()
  }

  /** What burns goes on taking from the walls for a while, never the last of them. */
  private burn(dt: number): void {
    if (this.burnFor <= 0) return
    const part = Math.min(this.burning, this.burning * dt / this.burnFor)
    this.burnFor -= dt
    this.burning = this.burnFor > 0 ? this.burning - part : 0
    if (this.fortHp <= 0) return
    this.fortHp = Math.max(1, this.fortHp - part)
    hud.fort = this.fortHp
    hud.fort01 = this.fortHp / this.fortMax
  }

  /** The two small guns nearest to where ice struck are stuck in it for a while. */
  private freezeGuns(x: number): void {
    for (const g of this.guns.filter(o => Math.abs(o.root.position.x - x) < 7).sort((a, b) => Math.abs(a.root.position.x - x) - Math.abs(b.root.position.x - x)).slice(0, 2)) {
      g.frozen = FREEZE
      this.magic.freeze(g.root.position.x, g.root.position.y, g.root.position.z, 0.8, 5, FREEZE)
    }
  }

  // ─── The harpoon (`harpoon.ts`) ────────────────────────────────────────────

  private harpoon: Harpoon | null = null
  /** The weak tower as it sways, and who stands on it. */
  private sway: Sway | null = null
  private riders: { root: Object3D; at: Vector3; out: () => boolean }[] = []
  /** A frame that would have given way, and waits for the harpoon. */
  private waits: Cell | null = null
  /** What the harpoon does, since when (battle clock), from where to where; `hits`: it goes for the weak tower. */
  private hook: { does: 'aim' | 'flies' | 'heaves' | 'home' | 'settles'; at: number; until: number; from: Vector3; to: Vector3; life: number; hits: boolean; share: number } | null = null
  private heave = 0

  /** Whether the gun can hit a storey: nothing stands before it. */
  private readonly inReach = (c: Cell): boolean => {
    const x = this.castle.cx(c), y = this.castle.cy(c), z = this.castle.cz(c) + U / 2 - 0.1
    const k = Math.min(1, 12 / (GUN[2] - z)), gy = GUN[1] + TRUNNION
    return this.castle.strike(mix(x, GUN[0], k), mix(y, gy, k), mix(z, GUN[2], k), x, y, z)?.cell === c
  }

  /** May this creaking frame wait for the harpoon? One of them, if it brings something down, and never the last blow. */
  private canWait(c: Cell): boolean {
    if (!this.harpoon || this.waits || (this.phase !== 'watch' && this.phase !== 'volley') || this.castle.loadOn(c) < 2) return false
    if (!this.alive().some(s => !s.hurt) || !this.inReach(c)) return false
    if ((this.castle.standing - this.castle.fallsWith(c).length) / this.castle.total <= FALLS_AT) return false
    this.waits = c
    this.swayOn(c)
    return true
  }

  /** As their turn begins: the tower the harpoon will be for sways from now on. */
  private findWeak(): void {
    if (!this.harpoon || this.waits) return
    const w = weakest(this.castle, this.inReach)
    if (w) this.swayOn(w.cell)
  }

  private swayOn(cell: Cell): void {
    this.endSway()
    const s = this.sway = new Sway(this.castle, cell, this.castle.fallsWith(cell, true))
    const ride = (root: Object3D, out: () => boolean): void => { this.riders.push({ root, at: root.position.clone(), out }) }
    for (const o of this.shooters) if (!o.out && s.cells.includes(o.cell)) { ride(o.rig.root, () => o.out); if (o.gun) ride(o.gun.root, () => o.out) }
    if (this.kingCell && !this.kingOff && s.cells.includes(this.kingCell)) ride(this.king.root, () => !!this.kingOff)
    this.trickle = 0
    sfx('creak', this.pan(this.castle.cx(cell), 0), 0.7)
  }

  private trickle = 0
  private swayStep(): void {
    const s = this.sway
    if (!s) return
    if (s.cell.state !== 'stands') { this.endSway(); return }
    s.at(this.real, this.heave, this.o.calm)
    this.moveSway(s)
    if (this.clock < this.trickle) return
    // Mortar runs out of the weak storey
    this.trickle = this.clock + 0.35 + Math.random() * 0.4
    const x = this.castle.cx(s.cell), y = this.castle.cy(s.cell), z = this.castle.cz(s.cell) + U / 2
    this.fx.dust(x + (Math.random() - 0.5) * 3, y + 1.4, z + 0.3, this.plan.color, 0.35)
  }

  private moveSway(s: Sway): void {
    this.wall.carry({ cells: s.cells.filter(c => c.state === 'stands'), ride: s.matrix })
    for (const r of this.riders) if (!r.out()) r.root.position.copy(r.at).applyMatrix4(s.matrix)
  }

  /** It stands still again, or what is left of it does. */
  private endSway(): void {
    if (!this.sway) return
    this.sway.still()
    this.moveSway(this.sway)
    this.sway = null
    this.riders = []
    this.heave = 0
  }

  /** What waited for the harpoon gives way by itself. */
  private letGo(): void {
    if (this.waits?.state === 'stands') this.waits.creak = this.clock + 0.12
    else if (this.sway) this.endSway()
    this.waits = null
  }

  /** Where the harpoon has to go: the weak storey's front, as it sways. */
  private weakAt(out: Vector3): Vector3 | null {
    const s = this.sway
    if (!s) return null
    return out.set(this.castle.cx(s.cell), this.castle.cy(s.cell) + 0.5, this.castle.cz(s.cell) + U / 2).applyMatrix4(s.matrix)
  }

  /** How far a place is from the reticle on the screen (px). */
  private fromAim(at: Vector3): number {
    const p = v3.copy(at).project(this.camera)
    return Math.hypot((p.x - this.aim.x) * 0.5 * this.w, (p.y - this.aim.y) * 0.5 * this.h)
  }

  /** Their last shot is over. False: there is nothing to tear down. */
  private startHook(): boolean {
    const c = this.sway?.cell
    if (!this.harpoon || !c || c.state !== 'stands' || (!this.waits && this.castle.loadOn(c) < 2)) { this.letGo(); return false }
    this.setPhase('hook')
    hud.hook = true
    this.hook = { does: 'aim', at: this.clock, until: this.real + (link.hooking() ? RIP_LEARNING : RIP_TIME), from: new Vector3(), to: new Vector3(), life: 1, hits: false, share: this.castle.share }
    this.director.go(this.aimShot, 0.5)
    this.gunner.look = null
    this.gunner.play(MOVES.gunnerAim, 0.3)
    sfx('creak', this.pan(this.castle.cx(c), 0), 1)
    return true
  }

  /** A finger on the tower itself throws at once. */
  tapHook(px: number, py: number): boolean {
    const at = this.hook?.does === 'aim' ? this.weakAt(v1) : null
    if (!at) return false
    this.setAim(px / this.w * 2 - 1, 1 - py / this.h * 2)
    this.findAim()
    return this.spot && this.throwHook()
  }

  private throwHook(): boolean {
    const h = this.hook
    if (h?.does !== 'aim' || this.real - this.phaseAt < RIP_WAIT) return false
    this.findAim()
    this.muzzle(h.from, v2)
    h.to.copy(this.aimAt)
    Object.assign(h, { does: 'flies', at: this.clock, life: Math.max(0.26, h.from.distanceTo(h.to) / RIP_SPEED), hits: this.spot })
    hud.hook = false
    this.gun.kick(8)
    this.gunner.play(MOVES.gunnerFire, 0.08, MOVES.gunnerIdle)
    this.fx.muzzle(h.from.x, h.from.y, h.from.z, v2.x, v2.y, v2.z, 0.7)
    this.director.kick(0.25)
    sfx('cannon', 0, 0.6)
    const { x, y } = h.to, side = x > 0 ? -1 : 1, tip = this.harpoon!.tip
    let near = 0
    // Behind the harpoon as it flies, then beside the rope: it comes down towards us
    this.director.go((t, p) => {
      if (this.hook === h && h.does === 'flies') near = t
      const k = smooth((t - near) / 0.7), far = Math.min(1, near ? 1 : 0)
      const fx = far && k ? x : tip.x, fy = far && k ? y : tip.y, fz = far && k ? 3 : tip.z
      p.px = mix(fx + side * 2.6, x + side * (17 + t * 0.6), k); p.py = mix(fy + 2.6, y + 6 + t * 0.4, k); p.pz = mix(fz + 11, 32 + t * 0.6, k)
      p.lx = mix(fx, x * 0.8, k); p.ly = mix(fy - 0.4, Math.max(5, y - 1 - t * 0.4), k); p.lz = mix(fz - 6, 3, k)
      p.fov = this.lens(mix(52, 48, k))
    }, 0.22)
    return true
  }

  private hookStep(): void {
    const h = this.hook!, spear = this.harpoon!
    if (h.does !== 'aim' && this.castle.share <= FALLS_AT) { this.win(); return }
    const t = this.clock - h.at
    if (h.does === 'aim') {
      if (this.real < h.until) return
      // Not thrown: it stays in the barrel, and what waited falls
      this.hookOver()
    } else if (h.does === 'flies') {
      const k = Math.min(1, t / h.life), up = Math.sin(k * Math.PI) * 1.3
      v2.copy(h.to).sub(h.from)
      v2.y += Math.cos(k * Math.PI) * Math.PI * 1.3
      v1.copy(h.from).lerp(h.to, k).setY(mix(h.from.y, h.to.y, k) + up)
      spear.put(v1, v2, h.from, 0.4 + 1.6 * k)
      if (k >= 1) this.bite(h.hits)
    } else if (h.does === 'heaves') {
      const k = Math.min(1, t / RIP_HEAVE)
      // Two pulls
      this.heave = 0.38 * smooth(k / 0.35) + 0.62 * smooth((k - 0.5) / 0.5)
      this.sway?.at(this.real, this.heave, this.o.calm)
      if (this.weakAt(v1)) spear.put(v1.addScaledVector(v2.copy(h.to).sub(h.from).normalize(), 1.1), v2, h.from, 2 * (1 - smooth(k / 0.25)))
      if (k >= 0.5 && h.life) { h.life = 0; this.gunner.shove(1.6, 0.9); sfx('creak', this.pan(h.to.x, 0), 1); this.director.kick(0.2) }
      if (k >= 1) this.tearOut()
    } else if (h.does === 'home') {
      // Hauled back in, over the river
      const k = Math.min(1, t / 0.8), e = k * k
      v2.copy(h.to).sub(h.from)
      spear.put(v1.copy(h.to).lerp(h.from, e).setY(mix(h.to.y, h.from.y, e) - Math.sin(k * Math.PI) * 2.5), v2, h.from, 1.5 * Math.sin(k * Math.PI))
      if (k >= 1) this.hookOver()
    } else {
      if (this.chunks.length || this.creaks()) this.quietAt = this.clock
      if (this.clock - this.quietAt < 0.7 && t < 6) return
      const lost = Math.round((h.share - this.castle.share) * 100)
      if (lost > 0) { hud.burst = lost; hud.burstId++ }
      this.charge(h.share - this.castle.share, false)
      this.unhook()
      this.startAim()
    }
  }

  /** The harpoon is home: what is still falling has its time. */
  private hookOver(): void {
    this.letGo()
    this.harpoon!.hide()
    hud.hook = false
    Object.assign(this.hook!, { does: 'settles', at: this.clock })
    this.quietAt = this.clock
  }

  /** It arrives: in the weak storey, or on a wall that does not mind. */
  private bite(hits: boolean): void {
    const h = this.hook!, { x, y, z } = h.to
    hits &&= this.sway?.cell.state === 'stands'
    Object.assign(h, { does: hits ? 'heaves' : 'home', at: this.clock })
    if (!hits) {
      this.fx.dust(x, y, z + 0.5, this.plan.color, 0.8)
      this.director.kick(0.12)
      sfx('clang', this.pan(x, z), 0.5)
      return
    }
    hud.hookedId++
    this.wall.crack(this.sway!.cell, x, y, z, 1.3, 6)
    this.fx.impact(x, y, z, 1, this.plan.color, 0.6)
    this.fx.burst(x, y, z, '#ffe27a', 0.8)
    this.gunner.shove(1.3, 0.7)
    this.director.kick(0.35)
    sfx('wallHit', this.pan(x, z), 0.8)
    sfx('creak', this.pan(x, z), 1)
    haptic('impact')
  }

  /** The storey comes out of the wall, and the tower over it after the rope. */
  private tearOut(): void {
    const h = this.hook!, c = this.sway!.cell
    const x = this.castle.cx(c), y = this.castle.cy(c), z = this.castle.cz(c)
    this.waits = null
    const piece = this.castle.tear(c)
    this.castle.remove(c, 'gone')
    // (From behind: it flies towards us.)
    this.wall.shatter(c, x, y, z - 3, 13)
    if (piece.length) {
      const k = this.drop(piece, { x, z: z + 6 }), m = k.middle()
      k.push([m[0], m[1] + k.reach * 0.3, m[2]], [0, 0.08, 1], k.mass * 5)
    }
    this.fx.dust(x, y, z + 2, this.plan.color, 2)
    this.strikeWall(x, y, z + 1, undefined, this.power * RIP_BLOW)
    h.to.copy(this.harpoon!.tip)
    Object.assign(h, { does: 'home', at: this.clock })
    this.slowDown(0.35, 0.8)
    haptic('reward')
    this.gunner.play(MOVES.cheer, 0.25)
  }

  /** No harpoon and no swaying tower any more. */
  private unhook(): void {
    this.letGo()
    this.endSway()
    this.harpoon?.hide()
    this.hook = null
    hud.hook = false
  }

  // ─── The dragon (`dragon/hatchling.ts`) ────────────────────────────────────

  private dragon: Hatchling | null = null
  /** His egg, in the first castle's rubble; and whether he came out of it. */
  private egg: Hatching | null = null
  private hatched = false
  private gone = false
  /** Shooters felled since the last blow was counted. */
  private fresh = 0
  /** The line is being drawn; he flies. */
  private stroking = false
  private flies = false
  private singed = 0
  /** Storeys that burn (or crack with frost): what the fire took of each, and turns left. */
  private readonly embers: { c: Cell; share: number; left: number; cold: boolean }[] = []

  private stage(): Stage {
    const l = this.land.look, sun = l.sunPower, me = this
    return {
      scene: this.scene, camera: this.camera, castle: this.castle, fx: this.fx, magic: this.magic, director: this.director, gunner: this.gunner,
      weak: this.o.tier === 'weak', calm: this.o.calm, rock: l.rock, cap: l.cap, fortZ: FORT_Z,
      rest: () => { const p = { px: 0, py: 0, pz: 0, lx: 0, ly: 0, lz: 0, fov: 45 }; me.aimPose(p, 0, 0); return p },
      lens: (fov) => this.lens(fov), aspect: () => this.w / this.h, slowDown: (to, s) => this.slowDown(to, s), pan: (x, z) => this.pan(x, z),
      sear: (c, share, cold, x, y, z) => this.sear(c, share, cold, x, y, z),
      singe: (x, y, reach, cold) => this.singe(x, y, reach, cold),
      dim: (k) => { this.sun.intensity = sun * (1 - k) }
    }
  }

  /** Behind the first battle's back: the egg is there when it is needed, or it is in the next castle. */
  private async fetchEgg(): Promise<void> {
    try {
      const { Hatching: Made } = await loadHatchling()
      const egg = await Made.load(this.stage(), this.o.tier === 'strong')
      // (Its shaders now, not at the best moment.)
      for (const p of egg.parts) { p.visible = true; await getRenderer().compileAsync?.(p, this.camera, this.scene); p.visible = false }
      if (this.gone) egg.dispose(); else this.egg = egg
    } catch (e) { console.warn('[dragon] no egg this time', e) }
  }

  private withDragon(dt: number): void {
    this.egg?.step(dt)
    const d = this.dragon
    if (!d) return
    if (d.sits) {
      // He follows whatever moves: our balls, what falls, theirs
      const b = this.balls[0], k = this.chunks[0]
      if (b) d.watch(b.x, b.y, b.z, 0.5)
      else if (k) d.watch(this.fallAt.x, Math.max(2, this.fallAt.y - 4), 0, 0.8)
    }
    d.step(dt)
    if (!this.embers.length || this.phase === 'won') return
    this.flicker += dt * (this.o.tier === 'weak' ? 3 : 9)
    while (this.flicker >= 1) {
      this.flicker--
      const e = this.embers[Math.floor(Math.random() * this.embers.length)]!
      if (e.c.state !== 'stands') { this.embers.splice(this.embers.indexOf(e), 1); if (!this.embers.length) return; continue }
      const x = this.castle.cx(e.c) + (Math.random() - 0.5) * U * 0.8, y = this.castle.foot(e.c) + Math.random() * U * 0.7, z = this.castle.cz(e.c) + U / 2 + 0.35
      if (e.cold) this.magic.mist(x, y, z, 1.6, 1.6); else this.magic.burn(x, y, z, 0.7 + 0.5 * Math.random(), 1.6 + Math.random())
    }
  }
  private flicker = 0

  /** What a blow brings his meter: the castle's share it broke, whoever fell, and more for each great one in a row. */
  private charge(lost: number, counts: boolean): void {
    const fell = this.fresh
    this.fresh = 0
    if (!this.dragon) return
    if (counts) hud.combo = lost >= DEVASTATING ? hud.combo + 1 : 0
    this.fillMeter(chargeFor(Math.max(0, lost), fell, hud.combo, this.o.dragon))
    this.dragon.cheer(lost / 0.25)
  }
  fillMeter(by: number): void {
    if (!this.dragon) return
    hud.meter = Math.min(1, hud.meter + by)
    this.dragon.full = hud.meter >= 1
  }

  /** The player calls him: in our turn, with a full meter. Again: never mind. */
  callDragon(): boolean {
    if (this.phase === 'dragon' && hud.drawing) { this.endDraw(); this.dragon!.calmDown(); this.backToAim(); return true }
    if (!this.dragon?.sits || this.phase !== 'aim' || hud.meter < 1) { if (this.dragon) { hud.dragonNoId++; sfx('denied') } return false }
    this.setPhase('dragon')
    this.rolls = false
    this.flies = false
    hud.drawing = true
    this.aimAtRest()
    this.director.go(this.aimShot, 0.5)
    this.gunner.play(MOVES.cheer, 0.25, MOVES.gunnerIdle)
    this.dragon.ready()
    haptic('reward')
    return true
  }
  private endDraw(): void { this.stroking = false; hud.drawing = hud.inked = false }
  private backToAim(): void {
    this.rolls = true
    this.shareBefore = this.castle.share
    this.setPhase('aim')
    this.director.go(this.aimShot, 0.9)
    this.gunner.play(MOVES.gunnerAim, 0.35)
  }

  /** The line begins there (shares of the screen, as `setAim`), goes on, and he flies. */
  strokeFrom(x: number, y: number): void {
    if (!hud.drawing || this.real - this.phaseAt < 0.2) return
    this.dragon!.stroke.clear()
    this.stroking = true
    hud.inked = true
    this.setAim(x, y)
    this.strokeOn()
  }
  strokeTo(x: number, y: number): void { if (!this.stroking) return; this.setAim(x, y); this.strokeOn() }
  private strokeOn(): void {
    this.findAim()
    const { castle } = this, half = castle.wide * U / 2 + 3, p = this.aimAt
    if (!this.dragon!.stroke.add(Math.max(-half, Math.min(half, p.x - castle.x)), Math.max(1.2, Math.min(castle.levels * U + 3, p.y - castle.y)), Math.max(-2.5 * U, p.z))) this.strokeEnd()
  }
  strokeEnd(): void {
    if (!this.stroking) return
    const { stroke } = this.dragon!
    if (stroke.length < 2.4) {
      // A tap: straight across from there, as far as he can
      const p = this.aimAt, x = p.x - this.castle.x, y = Math.max(1.6, p.y - this.castle.y), z = Math.max(-U, p.z), l = Math.min(stroke.most, this.castle.wide * U) / 2
      stroke.clear()
      stroke.add(x - l, y, z)
      stroke.add(x + l, y, z)
    }
    this.endDraw()
    hud.meter = 0
    hud.combo = 0
    hud.burnedId++
    this.dragon!.full = false
    this.flies = true
    this.shareBefore = this.castle.share
    this.quietAt = Infinity
    this.dragon!.fly(() => { this.quietAt = this.clock })
  }

  private dragonStep(): void {
    if (!this.flies) { this.dragon!.stroke.set(0, this.real, 0.3, 1); return }
    if (this.castle.share <= FALLS_AT) { this.win(); return }
    if (this.quietAt === Infinity) return
    if ((this.chunks.length || this.creaks()) && this.real - this.phaseAt < 16) this.quietAt = this.clock
    if (this.clock - this.quietAt < 1.1) return
    const lost = Math.round((this.shareBefore - this.castle.share) * 100)
    this.fresh = 0
    if (lost > 0) { hud.burst = lost; hud.burstId++ }
    this.backToAim()
  }

  /** Fire on a storey: it takes its share at once, and goes on burning. */
  private sear(c: Cell, share: number, cold: boolean, x: number, y: number, z: number): void {
    const cx = this.castle.cx(c), cy = this.castle.cy(c), cz = this.castle.cz(c)
    this.wall.scorch(c, 0.35 + share, cold)
    this.burnCell(c, share, x, y, z)
    if (c.state === 'stands') { if (!this.embers.some(e => e.c === c)) this.embers.push({ c, share, left: SMOULDERS, cold }) } else this.director.kick(0.18)
    if (cold) this.magic.freeze(cx, cy - 1.4, cz + U / 2, 1.3, this.o.tier === 'weak' ? 3 : 6, 5)
    sfx(cold ? 'iceHit' : 'fireHit', this.pan(cx, cz), 0.35 + 0.4 * share)
    this.give(null)
  }
  private burnCell(c: Cell, share: number, x: number, y: number, z: number): void {
    const hit = this.castle.hurt(c, c.max * share)
    if (hit.killed) { this.wall.shatter(c, x, y, z - 2, 8); this.fx.dust(x, y, z + 1, this.plan.color, 1.3); sfx('crumble', this.pan(x, z), 0.8) } else if (c.cracked) this.wall.crack(c, this.castle.cx(c), this.castle.cy(c), this.castle.cz(c) + U / 2, 1 + share, 5)
  }

  /** At the start of each of our turns: what burns burns on, and up into the storey above. */
  private smoulder(): void {
    if (!this.embers.length) return
    const now = this.embers.splice(0)
    for (const e of now) {
      if (e.c.state !== 'stands') continue
      const share = e.share * SMOULDER, up = this.castle.get(e.c.i, e.c.j, e.c.k + 1)
      this.burnCell(e.c, share, this.castle.cx(e.c), this.castle.cy(e.c), this.castle.cz(e.c) + 1)
      if (up && !now.some(o => o.c === up) && !this.embers.some(o => o.c === up)) { this.wall.scorch(up, share, e.cold); this.embers.push({ c: up, share, left: e.left - 1, cold: e.cold }) }
      if (e.c.state === 'stands' && e.left > 1) this.embers.push({ ...e, left: e.left - 1 })
    }
    for (let n = this.embers.length - 1; n >= 0; n--) if (this.embers[n]!.left < 1) this.embers.splice(n, 1)
    sfx('fireHit', 0, 0.4)
    this.give(null)
    this.singed = 1
  }

  /** Whoever stands where it goes. */
  private singe(x: number, y: number, reach: number, cold: boolean): void {
    const hard = this.o.dragon!.step
    for (const s of this.alive()) {
      const p = s.rig.root.position
      if (Math.hypot(p.x - x, p.y + 1.5 - y) > reach || s.hurt > 1) continue
      if (hard >= 7 && !cold) { this.throwOff(s, Math.sign(p.x - x || 1) * 5); this.countShooters(); continue }
      // (The little one only makes them jump; from the third day on they miss their turn.)
      if (hard >= 3) s.hurt = 2
      else if (s.rig.playing === MOVES.stagger) continue
      s.rig.play(hard >= 3 ? MOVES.flinch : MOVES.stagger, 0.06, hard >= 3 ? MOVES.wounded : idleOf(s))
      sfx('ouch', this.pan(p.x, 0), 0.8)
    }
  }

  // ─── Beginnings and ends ───────────────────────────────────────────────────

  /** Where a speech bubble is: over the king, or beside our gunner. */
  private placeGag(): void {
    const el = link.gagEl
    if (!el || !hud.gag) return
    const p = (hud.gagPaid ? this.gunner : this.king).root.position
    v1.set(p.x, p.y + 3.5, p.z).project(this.camera)
    // (Never over the picture's edge: `GagBubble.vue` has the size.)
    const size = Math.min(270, Math.max(118, 0.34 * Math.min(this.w, this.h)))
    const x = Math.min(this.w - size * 0.9, Math.max(size * 0.22, (v1.x * 0.5 + 0.5) * this.w)), y = Math.max(size * 1.2 + 6, (0.5 - v1.y * 0.5) * this.h)
    el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`
  }

  private say(paid: boolean, seconds: number): void {
    hud.gagPaid = paid
    hud.gag = gagFor(this.plan.n)
    sfx('uiOpen', 0, 0.8)
    const { phase } = this
    this.after(seconds, () => { if (this.phase === phase) hud.gag = '' })
  }

  private intro(): void {
    const { tall } = this, half = this.castle.wide * U / 2
    const k = this.king.root.position
    const kx = k.x, ky = k.y, kz = k.z
    const quick = this.o.quick
    // Up the castle to its king...
    const a = quick ? 0 : this.jokes ? GAG_AT + GAG_FOR : 1.9
    if (this.jokes && !quick) {
      this.after(GAG_AT, () => {
        if (this.phase !== 'intro') return
        this.king.play(MOVES.laugh, 0.2, MOVES.kingIdle)
        this.say(false, GAG_FOR - 0.1)
      })
    }
    if (!quick) {
      this.director.go((t, p) => {
        // First all of it, from the ground: where its towers stand has to be seen. Then up to him.
        const e = smooth((t - 0.55) / 1.5), open = this.lens(50) * Math.PI / 360
        const far = Math.min(54, Math.max(this.peak * 0.56 / Math.tan(open), (this.half + 1) / Math.tan(open) / (this.w / this.h)) + 7 - Math.min(t, 1) * 2)
        // (From beside and above: his own roofed balcony stands right in front of him.)
        p.px = mix(-half * 0.5, kx - 8.5, e); p.py = mix(4, ky + 7, e); p.pz = mix(far, kz + 11, e)
        p.lx = mix(0, kx, e); p.ly = mix(this.castle.y + this.peak * 0.5, ky + 3.2, e); p.lz = mix(0, kz, e)
        p.fov = this.lens(mix(50, 40, e))
      }, 0)
    }
    // ...and back over the river, behind our own gun
    this.after(a, () => {
      if (this.phase !== 'intro') return
      this.rolls = true
      this.director.go((t, p) => {
        const e = smooth(t / 2.4)
        const w = Math.sin(e * Math.PI)
        p.px = mix(quick ? half : kx - 8.5, 8, e) + w * 16; p.py = mix(quick ? tall * 0.6 : ky + 7, FORT_TOP + 9, e) + w * 9; p.pz = mix(kz + 20, FORT_Z + 22, e)
        p.lx = 0; p.ly = mix(ky, 12, e); p.lz = mix(kz, 18, e)
        p.fov = this.lens(46)
      }, quick ? 0 : 0.9)
    })
    this.after(a + 2.3, () => { if (this.phase === 'intro') this.startAim() })
    this.gunner.play(MOVES.gunnerIdle, 0)
  }

  private win(): void {
    this.unhook()
    // (Fire that brings the last wall down burns to its end: he still needs his line.)
    if (this.dragon) { this.endDraw(); if (!this.flies) this.dragon.stroke.clear(); this.embers.length = 0 }
    this.rolls = false
    this.setPhase('won')
    this.carrier?.drop()
    this.marks.clear()
    this.burnFor = 0
    const half = this.castle.wide * U / 2
    const from = this.middle().x > 0 ? -1 : 1, high = this.tall
    hud.castle01 = 0
    this.slowDown(0.3, 1.1)
    sfx('bigFall', 0, 1)
    haptic('reward')
    this.director.go((t, p) => {
      const a = from * (0.75 - t * 0.13)
      const d = half + 36 - t * 0.6
      p.px = Math.sin(a) * d; p.py = 13 + t * 1.7; p.pz = Math.cos(a) * d
      p.lx = 0; p.ly = Math.max(6, high * 0.42 - t * 2.4); p.lz = -5
      p.fov = this.lens(50)
    }, 0.9)
    // The feet go one after the other, from the hole outwards
    const x = this.middle().x
    const feet = this.castle.cells.filter(c => c.state === 'stands').sort((a, b) => a.k - b.k || Math.abs(this.castle.cx(a) - x) - Math.abs(this.castle.cx(b) - x))
    const base = feet.filter(c => !this.castle.get(c.i, c.j, c.k - 1))
    base.forEach((c, n) => this.after(0.15 + n * 0.055, () => {
      if (c.state !== 'stands') return
      this.castle.remove(c, 'gone')
      this.wall.shatter(c, this.castle.cx(c), this.castle.y, this.castle.cz(c), 7)
      this.fx.dust(this.castle.cx(c), this.castle.y + 2, this.castle.cz(c), this.plan.color, 1.4)
      this.give({ x: this.castle.cx(c), z: this.castle.cz(c) + 2 })
    }))
    const end = 0.15 + base.length * 0.055 + 1.2
    // (Our own run in first, and the sign comes as their flag goes up: `cheer.ts`.)
    const crowd = this.egg ? null : this.cheerers, run = crowd ? FLAG_AT + 0.1 : 0
    if (crowd) this.after(end + 0.1, () => {
      const at = this.heapAt()
      crowd.start(at.x, at.z)
      hud.crowd = true
      this.director.go((t, p) => { crowd.shot(t, p); p.fov = this.lens(44) }, 0)
    })
    this.after(end + run, () => {
      this.gunner.root.rotation.y = 0.25
      this.gunner.play(MOVES.cheer, 0.3)
      hud.ended = 'won'
      this.onEnd?.(true)
    })
    // (With a crowd he only has a scene of his own if he has something to say.)
    const own = !crowd || this.jokes, after = end + (crowd ? CHEERS_FOR : 1.5)
    if (own) this.after(after, () => {
      this.director.go((t, p) => {
        const g = this.gunner.root.position
        const a = -0.5 + t * 0.16
        p.px = g.x + Math.sin(a) * 9; p.py = g.y + 3.4; p.pz = g.z + Math.cos(a) * 9
        p.lx = g.x; p.ly = g.y + 2.1; p.lz = g.z
        p.fov = this.lens(40)
      }, 0)
      if (this.jokes) this.say(true, 2.05)
    })
    this.dragon?.cheer(1)
    this.after(after + (own ? 2.1 : 0), () => {
      if (this.phase !== 'won') return
      // (His egg is in the rubble of the first one: once it is hatched, on to the results.)
      if (!this.egg) { this.finish(true); return }
      hud.hatching = true
      this.egg.play(() => { this.hatched = true; this.finish(true) })
    })
  }

  // ─── Our own in the rubble (`cheer.ts`) ────────────────────────────────────

  private ours!: Figure
  private cheerers: Cheerers | null = null
  /** Behind the battle's back: whoever wins sooner than they are here wins without them. */
  private async fetchCheer(): Promise<void> {
    if (!cheers.on || this.o.tier === 'weak') return
    try {
      const { Cheerers: Made } = await loadCheer()
      const c = new Made(this.ours, this.own, (x, z) => this.debris.ground(x, z), (x, y, z) => this.fx.dust(x, y, z, this.land.look.ground, 0.9))
      c.root.visible = true
      await getRenderer().compileAsync?.(c.root, this.camera, this.scene)
      c.root.visible = c.runs
      if (this.gone || this.phase === 'won') { c.dispose(); return }
      this.scene.add(c.root)
      this.cheerers = c
    } catch (e) { console.warn('[cheer] nobody cheers this time', e) }
  }

  /** The best place for a flag: the top of the rubble, not far from the middle. */
  private heapAt(): { x: number; z: number } {
    const mid = this.castle.x, out = { x: mid, z: 0 }, half = this.castle.wide * U * 0.3
    let best = -1
    for (let x = mid - half; x <= mid + half; x += 1.5) for (let z = -5; z <= 3; z += 1.5) {
      let h = -Math.abs(x - mid) * 0.02
      for (const dx of [-1.2, 0, 1.2]) for (const dz of [-1.2, 0, 1.2]) h += this.debris.ground(x + dx, z + dz)
      if (h > best) { best = h; out.x = x; out.z = z }
    }
    return out
  }

  /** The player gives up. */
  surrender(): void { if (this.o.versus) return
    if (this.measured || this.phase === 'intro') this.lose() }

  private lose(): void {
    this.unhook()
    this.dragon?.flee()
    this.setPhase('lost')
    this.fortHp = 0
    hud.fort = hud.fort01 = 0
    this.marks.clear()
    for (const b of this.balls) this.fx.trailEnd(b.trail)
    this.balls.length = 0
    for (const f of this.flak) this.fx.trailEnd(f.trail)
    this.flak.length = 0
    this.threats = []
    this.slowDown(0.3, 1)
    sfx('bigFall', 0, 0.9)
    const all = this.fort.cells.filter(c => c.state === 'stands').sort((a, b) => a.k - b.k)
    all.forEach((c, n) => this.after(0.1 + n * 0.14, () => {
      this.fort.remove(c, 'gone')
      this.home.shatter(c, this.fort.cx(c), this.fort.cy(c) - 2, this.fort.cz(c), 9)
      this.unroof(this.fort.cx(c), this.fort.cy(c), this.fort.cz(c), 9)
      this.fx.dust(this.fort.cx(c), this.fort.cy(c), this.fort.cz(c), this.own, 1.6)
      this.director.kick(0.3)
      sfx('crumble', 0, 0.8)
      this.debris.wake()
      if (this.mid(c.i) && !this.gunnerOff) {
        this.gunnerOff = { vx: 1.5, vy: 10, vz: 6, spin: 2.4, t: 0 }
        this.gunFall = { vy: 2, spin: 0.8 }
        this.gunner.play(MOVES.fall, 0.1)
        sfx('wail', 0, 0.8)
      }
    }))
    this.director.go((t, p) => {
      const a = 0.5 - t * 0.1
      p.px = Math.sin(a) * 30; p.py = 13 + t; p.pz = FORT_Z + 3 + Math.cos(a) * 30
      p.lx = 0; p.ly = 5; p.lz = FORT_Z
      p.fov = this.lens(44)
    }, 0.6)
    for (const s of this.alive()) s.rig.play(MOVES.cheer, 0.3)
    if (!this.kingOff) this.king.play(MOVES.laugh, 0.3, MOVES.cheer)
    this.after(1.9, () => { hud.ended = 'lost'; this.onEnd?.(false) })
    this.after(4.1, () => this.finish(false))
  }

  private finish(won: boolean): void {
    this.setPhase('over')
    const f = this.fortHp / this.fortMax
    this.onResult?.({
      won, castle: this.plan.n, difficulty: this.plan.difficulty, stars: won ? (f >= 0.7 ? 3 : f >= 0.35 ? 2 : 1) : 0, volleys: hud.volleys, felled: this.felled, shotDown: this.shotDown, rally: this.rallyMost,
      fort01: f, broken: won ? 1 : (1 - this.castle.share) / (1 - FALLS_AT),
      ...(this.dragon ? { meter: hud.meter } : {}), ...(this.hatched ? { hatched: true } : {})
    })
  }

  // ─── Drawing ───────────────────────────────────────────────────────────────

  private drawBalls(): void {
    const m = this.ballMesh
    let n = 0
    const put = (x: number, y: number, z: number, size: number): void => {
      if (n >= 32) return
      one.setScalar(size)
      m.setMatrixAt(n, mat.compose(v1.set(x, y, z), quat.identity(), one))
      m.setColorAt(n++, IRON)
    }
    this.magic.begin()
    for (const b of this.balls) {
      if (b.kind === 'cannon') put(b.x, b.y, b.z, b.size)
      else if (b.kind === 'fire') this.magic.ball(b.x, b.y, b.z, b.vx, b.vy, b.vz, b.size * grown(b), b.seed)
      else this.magic.lance(b.x, b.y, b.z, b.vx, b.vy, b.vz, b.size, b.t * (b.hits > 1 ? 2.4 : 9))
    }
    for (const f of this.flak) {
      const k = Math.min(1, f.t / f.life), x = mix(f.ax, f.bx, k), y = mix(f.ay, f.by, k), z = mix(f.az, f.bz, k)
      if (f.kind === 'cannon') put(x, y, z, 0.34)
      else if (f.kind === 'fire') this.magic.ball(x, y, z, (f.bx - f.ax) / f.life, (f.by - f.ay) / f.life, (f.bz - f.az) / f.life, 0.5, f.life)
      else this.magic.lance(x, y, z, (f.bx - f.ax) / f.life, (f.by - f.ay) / f.life, (f.bz - f.az) / f.life, 0.7, f.t * 9)
    }
    this.magic.end()
    m.count = n
    if (n) { m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true }
  }

  private drawMarks(): void {
    const { marks } = this
    marks.clear()
    if (this.hook?.does === 'aim') {
      const at = this.weakAt(v1)
      if (at) marks.weak(at, this.real, this.camera)
      const left = Math.max(0, (this.hook.until - this.real) / (this.hook.until - this.phaseAt))
      if (link.hookEl) link.hookEl.style.transform = `scaleX(${left.toFixed(3)})`
      return
    }
    // What keeps it moving: shown for the first two turns, and wherever one is hurt
    const c = this.carrier
    if (c?.state === 'moves' && this.aiming) {
      c.drives.forEach((d, n) => {
        if (d.hp > 0 && (this.turn < 2 || d.hp < d.max)) marks.tap(n, v1.set(this.castle.x + d.x, this.castle.y + d.y, d.z + 0.6), this.real, this.camera)
      })
    }
    if (this.o.versus) {
      if (duel.stops > 0 && this.alive().some(s => !s.hurt)) for (const b of this.balls) if (this.inSight(b)) marks.tap(b.n, v1.set(b.x, b.y, b.z), this.real, this.camera)
      return
    }
    if (this.phase !== 'enemy') return
    for (const t of this.threats) {
      if (t.done || (!t.fired && (t.s.out || t.s.hurt))) continue
      const k = (this.clock - (t.at - WIND_UP)) / WIND_UP
      // (A rally: those who wait are not coming yet, and the ball itself says when it does.)
      if (this.rally) continue
      const x = t.duel ? AT_HIM[0] : this.fort.cx({ i: t.col }), y = this.colTop(t.col) + 1.3, z = FORT_Z + 2
      // One clock for the mark on our wall: from the wind-up to the blow
      const all = (this.clock - (t.at - WIND_UP)) / (WIND_UP + SHOTS[t.s.kind].flight)
      if (k > 0) marks.land(t.n, x, y, z, all, this.real, t.s.kind, Math.min(1, k * 8))
      if (!t.fired && k > 0) marks.ring(t.n, v1.copy(t.s.rig.root.position).setY(t.s.rig.root.position.y + 1.9), k)
    }
    for (const b of this.balls) {
      if (!comesAt(b)) continue
      if (b.duel) {
        if (b.t > 0.05 && b.marked < b.hits) marks.strike(v1.set(b.x, b.y, b.z), b.t / b.life, b.duel.gold / b.life, 4.4 + b.size, this.shiver)
        continue
      }
      if (hud.guard > 0 && b.t > 0.12 && b.marked < b.hits) marks.tap(b.n, v1.set(b.x, b.y, b.z), this.real, this.camera, b.hits - b.marked)
    }
  }

  dispose(): void {
    link.aimEl?.style.setProperty('opacity', '0')
    hud.phase = 'none'
    hud.gag = ''
    this.harpoon?.dispose()
    this.dragon?.dispose()
    this.egg?.dispose()
    this.cheerers?.dispose()
    this.gone = true
    this.kit.dispose()
    this.homeKit?.dispose()
    this.carrier?.dispose()
    this.debris.dispose()
    this.land.dispose()
    this.fx.dispose()
    this.magic.dispose()
    this.ballMesh.dispose()
    for (const r of [this.gunner, this.king, ...this.shooters.map(s => s.rig)]) r.dispose()
    this.sun.dispose()
    this.scene.clear()
  }
}

/** So near the weak tower (share of the screen's shorter side) the reticle is on it. */
const HOOKS = 0.13
const IRON = new Color('#ffffff')
const SCRAP = new Color('#343a4c')
const PLANK = new Color('#8a5a36')
const GLASS = new Color('#7fe8ff')
/** What the fall of a castle takes from every storey at its foot (share). */
const JOLT = 0.35
/** An ice mage wears the cold. */
const ICE_ROBE = '#8fd0ff'
const NOWHERE = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }
/** Where a shot at our gunner meets him: before his chest, within the swing. */
const AT_HIM: [number, number, number] = [GUNNER[0] - 0.3, FORT_TOP + 1.9, GUNNER[2] - 1.5]
/** A shot that is on its way to us, and nobody is dealing with yet. */
const comesAt = (b: Ball): boolean => !b.mine && !b.duel?.back && !b.duel?.swing
/** Magic swells as it leaves the hand; what has been struck back has its size. */
const grown = (b: Ball): number => b.duel?.returned ? 1 : Math.min(1, 0.4 + b.t * 3)
const idleOf = (s: Shooter): Move => s.hurt ? MOVES.wounded : s.kind === 'cannon' ? MOVES.cannoneerIdle : MOVES.mageIdle
/** Where an enemy shot is at a moment of its flight: a throw, and magic swings out of its line and back before it lands. */
const flightOf = (b: Ball, t: number, out: Vector3): Vector3 => {
  const f = b.from, k = t / b.life, s = Math.sin(k * Math.PI)
  return out.set(f.x + f.vx * t + b.swerve * s * Math.sin(k * Math.PI * 2), f.y + f.vy * t - 0.5 * b.g * t * t + Math.abs(b.swerve) * 0.35 * s * Math.sin(k * Math.PI * 3), f.z + f.vz * t)
}
/** The trunnions: what the barrel turns about (its mouth moves with the aim). */
const GUN_MOUTH = (out: Vector3, gun: Cannon): Vector3 => out.copy(gun.root.position).setY(gun.root.position.y + TRUNNION * gun.scale)
