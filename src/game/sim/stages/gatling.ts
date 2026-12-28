import { CELL, type GunSpec, type Terrain } from '../../world/levelGen'
import { groundAt, isSolidAt } from '../../world/nav'
import { buildGatling, buildGunSign, GUN_LONG, GUN_Y, LAMPS, type GatlingMesh, type GunSign } from '../../models/stageProps/gatling'
import type { ClimbBody, ClimbHost } from '../climb'
import { EYE_H } from '../constants'
import { createEnemy } from '../enemies'
import type { Enemy } from '../world'
import { AtlasCue, type StageFeature } from '../stageFeatures'

/**
 * ─── The gun gallery (Sky Docks, #256) ──────────────────────────────────────
 *
 * A gun at the gallery's back wall and three pieces of cover on the way past
 * it. While Flux is in its room it winds up (WARN: barrels turning, the lamps
 * red, its line on the floor), fires SHOTS rounds in FIRE s where he will be
 * when they arrive, and loads for RELOAD s, its lamps green and going out one
 * after another; a board on the sheltered side of each cover shows them too.
 * Nothing breaks it. Behind cover none of it reaches him; the
 * way from one cover to the next takes less than the load and the wind-up
 * (`tests/game/gunGallery.test.ts` walks it).
 *
 * It fires at him whether it sees him or not: he hears the burst break on his
 * cover, and knows when to run.
 */

export const WARN = 0.9
export const SHOTS = 20
export const SHOT_GAP = 0.07
export const FIRE = SHOTS * SHOT_GAP
export const RELOAD = 2
export const SHOT_V = 30
/** One round's share of his health; how far aside the rounds fan (m). */
export const ROUND_COST = 0.05
const FAN = 0.22
/** No further ahead than this (s). */
const AHEAD = 1
/** Its line on the floor: half its width, and its reach (m). */
const LANE_HALF = 0.42
const LANE = 30
/** How fast it swings after him (rad/s). */
const SWING = 5
/** Its body (m), for him and for his shots. */
export const GUN_R = 1.15

type Phase = 'rest' | 'warn' | 'fire' | 'load'

interface GunRt {
  def: GunSpec
  mesh: GatlingMesh
  signs: GunSign[]
  /** Who its rounds come from: a machine that is never on the field (none without a page to build it on). */
  by: Enemy | null
  phase: Phase
  t: number
  shot: number
  yaw: number
  spin: number
}

const turn = (a: number, b: number): number => Math.atan2(Math.sin(b - a), Math.cos(b - a))

export class GatlingFeature implements StageFeature {
  readonly guns: GunRt[] = []
  private readonly cue: AtlasCue | null = null

  constructor(private readonly host: ClimbHost, t: Terrain) {
    for (const def of t.guns ?? []) {
      const mesh = buildGatling()
      mesh.root.position.set(def.x, def.y, def.z)
      mesh.yoke.rotation.y = def.yaw
      host.propParent(def.x, def.z).add(mesh.root)
      host.nav.props.push({ x: def.x, z: def.z, r: GUN_R, active: true })
      const by = typeof document === 'undefined' ? null : createEnemy('turret', host.enemyLevel, def.x, def.z, def.room)
      if (by) Object.assign(by, { floor: def.y, state: 'engage' })
      const signs = def.signs.map(q => {
        const s = buildGunSign()
        s.root.position.set(q.x, q.y, q.z)
        s.root.scale.setScalar(q.s)
        host.propParent(q.x, q.z).add(s.root)
        return s
      })
      this.guns.push({ def, mesh, signs, by, phase: 'rest', t: 0, shot: 0, yaw: def.yaw, spin: 0 })
    }
    const c = t.checkpoints.find(q => q.room === t.guns?.[0]?.room)
    if (c) this.cue = new AtlasCue(host, 'hint.gale.gun', c.x, c.z, c.y, 5)
  }

  update(dt: number, _time: number, p: ClimbBody, playing: boolean): void {
    this.cue?.update(p, playing)
    for (const g of this.guns) this.step(g, dt, p, playing)
  }

  /** Where Flux will be when a round fired now gets to him. */
  private ahead(g: GunRt, p: ClimbBody): [number, number] {
    const d = Math.hypot(p.x - g.def.x, p.z - g.def.z)
    const t = Math.min(AHEAD, Math.max(0, d - GUN_LONG) / SHOT_V)
    return [p.x + p.vx * t, p.z + p.vz * t]
  }

  private step(g: GunRt, dt: number, p: ClimbBody, playing: boolean): void {
    const map = this.host.map
    const here = playing && map.room[Math.floor(p.z / CELL) * map.w + Math.floor(p.x / CELL)] === g.def.room
    if (!here) {
      if (g.phase !== 'rest') this.go(g, 'rest')
      this.lamps(g, LAMPS, false, 0)
      this.spin(g, 0, dt)
      return
    }
    g.t += dt
    const [ax, az] = this.ahead(g, p)
    g.yaw += Math.max(-SWING * dt, Math.min(SWING * dt, turn(g.yaw, Math.atan2(ax - g.def.x, az - g.def.z))))
    g.mesh.yoke.rotation.y = g.yaw
    const d = Math.max(2, Math.hypot(ax - g.def.x, az - g.def.z))
    g.mesh.head.rotation.x = -Math.atan2(p.y - g.def.y + EYE_H - 0.45 - GUN_Y, d)
    switch (g.phase) {
      case 'rest':
        this.go(g, 'warn')
        break
      case 'warn':
        this.spin(g, 1, dt)
        this.lamps(g, LAMPS, true, g.t / WARN)
        this.line(g, Math.min(1, g.t / WARN))
        if (g.t >= WARN) this.go(g, 'fire')
        break
      case 'fire':
        this.spin(g, 1, dt)
        this.lamps(g, LAMPS, true, 1)
        this.line(g, 1)
        while (g.shot < SHOTS && g.t >= g.shot * SHOT_GAP) this.fire(g, p)
        if (g.t >= FIRE) this.go(g, 'load')
        break
      case 'load': {
        this.spin(g, 0, dt)
        // (The last three go out flashing)
        const left = Math.ceil((1 - g.t / RELOAD) * LAMPS)
        this.lamps(g, left <= 3 && Math.floor(g.t * 10) % 2 ? 0 : left, false, Math.max(0, 1 - g.t))
        if (g.t >= RELOAD) this.go(g, 'warn')
      }
    }
  }

  /** The ring on the gun and the boards on the covers. */
  private lamps(g: GunRt, n: number, red: boolean, hot: number): void {
    g.mesh.show(n, red, hot)
    for (const s of g.signs) s.show(n, red)
  }

  private go(g: GunRt, to: Phase): void {
    g.phase = to
    g.t = 0
    g.shot = 0
    if (to === 'warn') this.host.sfx('alert', g.def.x, g.def.z)
    else if (to === 'load') this.host.sfx('trapHiss', g.def.x, g.def.z)
  }

  private spin(g: GunRt, on: number, dt: number): void {
    g.spin += (on * 26 - g.spin) * Math.min(1, dt * (on ? 4 : 2))
    if (g.spin > 0.05) g.mesh.barrels.rotation.z += g.spin * dt
  }

  /** The line it fires along, on the floor: as far as the first thing that stops it. */
  private line(g: GunRt, k: number): void {
    const { nav, map } = this.host
    const [sx, sz] = [Math.sin(g.yaw), Math.cos(g.yaw)]
    let long = GUN_R + 0.4
    while (long < LANE) {
      const [x, z] = [g.def.x + sx * (long + 0.3), g.def.z + sz * (long + 0.3)]
      if (isSolidAt(nav, x, z) || groundAt(map, x, z) > g.def.y + 0.5) break
      long += 0.3
    }
    const from = GUN_R + 0.1
    this.host.markers.aim?.(this, g.def.x + sx * from, g.def.z + sz * from, g.yaw, k, { long: long - from, half: LANE_HALF })
  }

  private fire(g: GunRt, p: ClimbBody): void {
    const n = g.shot++
    const [ax, az] = this.ahead(g, p)
    // (Down its own barrels, which swing after him; a little fan either side)
    const d = Math.max(1.5, Math.hypot(ax - g.def.x, az - g.def.z))
    const yaw = g.yaw + ((n * 7) % 5 - 2) / 2 * (FAN / d)
    const [sx, sz] = [Math.sin(yaw), Math.cos(yaw)]
    const [x, z] = [g.def.x + sx * GUN_LONG, g.def.z + sz * GUN_LONG]
    if (g.by) this.host.fireEnemyShot?.(g.by, x, GUN_Y, z, sx, (EYE_H - 0.45 - GUN_Y) / Math.max(1, d - GUN_LONG), sz, SHOT_V, Math.max(1, Math.round(this.host.combat.maxHp * ROUND_COST)))
    this.host.fx.flash?.(x, g.def.y + GUN_Y, z, '#ffb070', 1.1, 0.06)
    if (n % 2 === 0) this.host.sfx('enemyShot', g.def.x, g.def.z)
  }

  /** Flux's shots ring off it. */
  shotHits(x: number, y: number, z: number, r: number): boolean {
    for (const g of this.guns) {
      if (Math.hypot(x - g.def.x, z - g.def.z) > GUN_R + r || y < g.def.y - 0.2 || y > g.def.y + GUN_Y + 1.3) continue
      this.host.fx.sparks(x, y, z, '#dfe6f2', 6, 4, 0.12)
      this.host.sfx('tink', x, z)
      return true
    }
    return false
  }

  hazardNear(x: number, z: number, r: number): boolean {
    const map = this.host.map
    return this.guns.some(g => g.phase !== 'rest' && map.room[Math.floor(z / CELL) * map.w + Math.floor(x / CELL)] === g.def.room && r > 0)
  }

  save(): unknown {
    return this.cue?.said ? 1 : 0
  }

  restore(s: unknown): void {
    if (this.cue) this.cue.said = s === 1
  }
}
