/**
 * The best moments of the game (#3d-finish), one shot each, for the
 * screenshots (tools/promotion/screens.mjs), the trailer v3, the Shorts and
 * the portal previews. Same contract as `_shots.mjs`: `stage(ctx)` in REAL
 * time off camera, `play(ctx)` on the virtual clock.
 *
 * Flux is played by hand here (`window.__h`, the same input flags the keyboard
 * writes): he keeps his eyes on his target as a player does, dashes when the
 * blow comes, and lets go of a charge in its perfect window. Staging decides
 * where and when; the bosses, their attacks and the hits are the game's own.
 */
import { boot, logState, play, settle } from './_drive.mjs'
import { enterGrandMaster, enterVex } from './_shots.mjs'

const T = (ctx, fn, arg) => ctx.evaluate(fn, arg)

export const until = async (ctx, fn, arg, ms = 30_000) => {
  try {
    await ctx.waitFor(fn, arg, { timeout: ms, polling: 16 })
    return true
  } catch {
    ctx.log.warn(`staging: condition not met in ${ms} ms`)
    return false
  }
}

/** A take's script: `[ms, fn, arg]`, each run in the page when the take reaches `ms`. */
export const script = async (ctx, steps) => {
  let t = 0
  for (const [ms, fn, arg] of [...steps].sort((a, b) => a[0] - b[0])) {
    if (ms > t) { await play(ctx, ms - t); t = ms }
    await T(ctx, fn, arg)
  }
}

/** The player's hands and eyes in the page. */
export const hands = (ctx) => T(ctx, () => {
  if (window.__h) return
  const t = window.__trailer
  const m = () => t.m()
  let goal = null // 'full' | 'over': the charge let go in its perfect window
  let look = null // { at: () => [x, y, z], k, lift }
  let last = performance.now()
  const step = () => {
    requestAnimationFrame(step)
    const now = performance.now()
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    const q = m()
    if (!q || dt <= 0) return
    const c = q.combat
    c.we = c.maxWe
    if (goal && c.charging) {
      const l2 = 1.2 * q.stats.chargeTimeMul + (goal === 'over' ? 3 : 0)
      if (c.charge >= l2 + 0.13) { q.input.fireHeld = false; q.input.fireReleased = true; goal = null }
    }
    if (look) {
      const p = q.player
      const a = look.at()
      if (a) {
        const dx = a[0] - p.x
        const dz = a[2] - p.z
        const yaw = Math.atan2(-dx, -dz)
        const pitch = Math.atan2(a[1] - (p.y + 1.35), Math.hypot(dx, dz)) + look.lift
        const k = 1 - Math.exp(-dt * look.k)
        let d = (yaw - p.yaw) % (Math.PI * 2)
        if (d > Math.PI) d -= Math.PI * 2
        if (d < -Math.PI) d += Math.PI * 2
        p.yaw += d * k
        p.pitch += (Math.max(-0.7, Math.min(0.9, pitch)) - p.pitch) * k
      }
    }
  }
  requestAnimationFrame(step)
  window.__h = {
    hold: () => { const i = m().input; i.fireHeld = true; i.firePressed = true },
    release: () => { const i = m().input; i.fireHeld = false; i.fireReleased = true; goal = null },
    /** A charge from `at` s in (0 = from nothing), let go in the perfect window (`over`: the Overload's). */
    perfect: (kind = 'full', at = 0) => {
      const q = m()
      if (kind === 'over') q.stats.giga = true
      q.input.fireHeld = true
      q.input.firePressed = true
      goal = kind
      if (at) setTimeout(() => { if (q.combat.charging) q.combat.charge = Math.max(q.combat.charge, at) }, 40)
    },
    tap: () => { const i = m().input; i.firePressed = true; i.fireReleased = true },
    dash: (side, fwd = 0) => { const i = m().input; i.moveX = side; i.moveY = fwd; i.slideQueued = true; setTimeout(() => { i.moveX = 0; i.moveY = 0 }, 260) },
    jump: () => { const i = m().input; i.jumpQueued = true },
    move: (x, y) => { const i = m().input; i.moveX = x; i.moveY = y },
    weapon: (id) => { t.arm([id, id === 'droneSwarm' ? 'iceLance' : 'droneSwarm']); m().input.weaponQueued = 1 },
    block: (s = 0.5) => { const i = m().input; i.blockPressed = true; i.blockHeld = true; setTimeout(() => { i.blockHeld = false }, s * 1000) },
    /** A longer lens (degrees, vertical): subjects larger, nothing scaled up. */
    lens: (fov) => {
      const q = m()
      // (Upright, the same lens would lose the sides: a little wider.)
      if (q.camera.aspect < 1) fov = Math.min(84, fov * 1.2)
      window.__lens = true
      q.camera.fov = fov
      q.camera.updateProjectionMatrix()
      q.fx?.setScale(window.innerHeight * Math.min(2, window.devicePixelRatio), fov)
    },
    /** Stand `dist` m from `e`, no pillar on the line, no wall at his back; nearest to bearing `prefer`. */
    place: (e, dist, prefer = 0) => {
      const q = m()
      const near = (x, z) => q.nav.props.reduce((d, o) => (o.active === false ? d : Math.min(d, Math.hypot(o.x - x, o.z - z) - (o.r ?? 0.8))), 9)
      let best = null
      for (let k = 0; k < 36; k++) {
        const a = prefer + (k * Math.PI) / 18
        if (!t.approach(e, dist, a)) continue
        const p = q.player
        const ux = (e.x - p.x) / dist
        const uz = (e.z - p.z) / dist
        let room = 9
        for (let s = 0; s <= dist - 0.8; s += 0.4) room = Math.min(room, near(p.x + ux * s, p.z + uz * s))
        const away = Math.abs(((k * 10 + 180) % 360) - 180) / 180
        const score = Math.min(room, 1.6) * 2 - away
        if (!best || score > best.score) best = { score, x: p.x, z: p.z }
      }
      if (!best) return false
      t.tp(best.x, best.z)
      t.face(e.x, e.z)
      return true
    },
    /** What the eyes are on (give it back to look there again). */
    look: (l) => { if (l) look = l; return look },
    /** Eyes on: the boss, an enemy, or a fixed spot; `k` how quick, `lift` how far above it (rad). */
    eye: (what, k = 7, lift = 0.06, mid = 1.2) => {
      look = !what ? null : {
        k, lift,
        at: () => {
          const e = what === 'boss' ? m().boss : typeof what === 'function' ? what() : what
          if (!e) return null
          if (Array.isArray(e)) return e
          return [e.x, (e.floor ?? 0) + (e.y ?? 0) + mid, e.z]
        }
      }
    }
  }
})

/** Into a Core Master's arena; the entrance and the presentation play off camera. */
const enter = async (ctx, { level = 'stage', sector, seed = 1 }) => {
  await boot(ctx, { level, sector, seed })
  await hands(ctx)
  await T(ctx, () => { window.__trailer.arm(['iceLance', 'neonBlade']); window.__trailer.enterBoss(4) })
  await until(ctx, () => window.__trailer.state().boss?.started, undefined, 15_000)
  await settle(ctx, 2600)
  await until(ctx, () => window.__trailer.phase() === 'play', undefined, 30_000)
}

/**
 * A Core Master at the first frame of one of `attacks`, Flux `dist` m from him
 * on the arena's open side. `lead` s of the wind-up may already be over.
 */
export const bossMoment = ({ attacks, dist = 3.9, hp = 0.45, beats, after, lead = 0, lift = 0.02, lens = 62, ...where }) => ({
  async stage(ctx) {
    await enter(ctx, where)
    await T(ctx, (f) => window.__trailer.bossHp(f), 0.45)
    await T(ctx, () => window.__trailer.auto({ fire: 'rapid', strafe: 0.4, closeTo: 6 }))
    await settle(ctx, 3200)
    await T(ctx, (f) => {
      const t = window.__trailer
      t.auto(null)
      t.clearAdds()
      t.bossHp(f)
      window.__h.eye('boss', 12, 0.05)
      window.__sustain = setInterval(() => t.bossHp(f), 150)
    }, hp)
    const ok = await until(ctx, ([a, lead]) => {
      const t = window.__trailer
      const b = t.m().boss
      if (!t.bossDoing(a, ['tele']) || b.st < lead) return false
      t.hold(true)
      return true
    }, [attacks, lead], 60_000)
    if (!ok) ctx.log.warn(`none of ${attacks} came`)
    await T(ctx, ([d, lift, lens]) => {
      clearInterval(window.__sustain)
      const t = window.__trailer
      const m = t.m()
      const b = m.boss
      const r = t.bossRoom()
      window.__h.place(b, d, r ? Math.atan2(r.cx - b.x, r.cz - b.z) : 0)
      m.combat.target = b
      window.__h.eye('boss', 9, lift)
      if (lens) window.__h.lens(lens)
    }, [dist, lift, lens])
    await logState(ctx, 'wind-up')
  },
  async play(ctx) {
    await T(ctx, () => window.__trailer.hold(false))
    await script(ctx, beats ?? [
      [60, () => window.__h.perfect()],
      [900, () => window.__h.dash(1, 0)],
      [1700, () => window.__h.weapon('iceLance')],
      [2100, () => window.__h.perfect()],
      [2900, () => window.__h.dash(-1, 0)]
    ])
    await after?.(ctx)
  }
})

/** Flux goes down (the next blow, or the script's), then the Reboot has him up and firing again. */
const downAndUp = async (ctx, { wait = 2200, down = 1100 } = {}) => {
  const hit = await ctx.stepUntil(() => window.__trailer.m().combat.dead, { timeoutMs: wait })
  if (!hit) {
    ctx.log.warn('fail: no hit landed in time, downing Flux')
    await T(ctx, () => window.__trailer.m().onPlayerDown())
  }
  await T(ctx, () => {
    window.__h.release()
    // Neither the defeat screen nor a sheet of the phone's may pause the clip.
    const f = window.__game.flow
    window.__noSheet = setInterval(() => { if (f.modal) f.modal = '' }, 16)
    // He slumps: the eyes drop to the floor until the Reboot.
    window.__eyes = window.__h.look()
    window.__h.eye(() => { const p = window.__trailer.m().player; return [p.x - Math.sin(p.yaw) * 2, p.y - 0.4, p.z - Math.cos(p.yaw) * 2] }, 7, 0)
  })
  await play(ctx, down)
  await T(ctx, () => {
    const t = window.__trailer
    window.__game.flow.modal = ''
    t.m().revive()
    t.prepare()
    window.__h.look(window.__eyes)
    window.__h.perfect('full', 0.6)
  })
}

/**
 * The preview clip's duel, 7 to 8 s of it: slide off his blow, a perfect shot,
 * his own ice on him, then the Overload. `win`: he shatters. Otherwise Flux
 * greeds for one more charge, takes the blow with the Master on his last
 * sliver, and gets up again.
 */
const duel = (o, win) => bossMoment({
  ...o,
  beats: win ? [
    [60, () => window.__h.perfect()],
    [900, () => window.__h.dash(1, 0)],
    [1700, () => window.__h.weapon('iceLance')],
    [2050, () => window.__h.perfect('over', 2.9)],
    [2900, () => window.__h.dash(-1, 0)],
    // The copied arm's hologram hangs right before the eyes: it would hide him bursting.
    [3150, () => { window.__trailer.m().onBossDownWeapon = () => {}; window.__trailer.bossHp(0.02) }],
    [4300, () => { const m = window.__trailer.m(); if (m.boss && m.boss.state !== 'dead') m.system.killEnemy(m.boss) }],
    [6200, () => window.__h.move(0, 0.6)]
  ] : [
    [60, () => window.__h.perfect()],
    [900, () => window.__h.dash(1, 0)],
    [1700, () => window.__h.weapon('neonBlade')],
    [1950, () => window.__h.perfect('full', 0.3)],
    [2700, () => window.__trailer.bossHp(0.3)],
    [3100, () => window.__h.dash(-1, 0)],
    [3500, () => { window.__trailer.bossHp(0.05); window.__h.hold(); const c = window.__trailer.m().combat; c.iframes = 0; c.hp = Math.min(c.hp, 1) }]
  ],
  after: win ? undefined : (ctx) => downAndUp(ctx, { wait: 1600, down: 900 })
})

/** Any machine in its own room, awake and winding up, Flux `dist` m from it. */
export const foeMoment = ({ sector, level = 'stage', seed = 1, kind, champion, dist = 4.2, attacks, hp = 0.6, beats, lift = 0.02, lens = 62, mid = 1.2 }) => ({
  async stage(ctx) {
    await boot(ctx, { level, sector, seed })
    await hands(ctx)
    const ok = await T(ctx, ([kind, champion, dist]) => {
      const t = window.__trailer
      const m = t.m()
      const all = m.enemies.filter((e) => e.state !== 'dead' && e.kind === kind)
      const e = all.find((q) => champion && (q.champion || q.elite)) ?? all[0]
      if (!e) return false
      window.__foe = e
      // His floor first: `approach` only takes spots at Flux's height.
      t.tp(e.x, e.z)
      t.approach(e, dist, e.yaw)
      for (const q of m.enemies) if (q !== e && !q.boss && q.state !== 'dead' && Math.hypot(q.x - e.x, q.z - e.z) < 22) m.system.killEnemy(q)
      e.awake = true
      m.combat.target = e
      window.__h.eye(e, 12, 0.05)
      return true
    }, [kind, champion, dist])
    if (!ok) ctx.log.warn(`no ${kind} in ${sector}`)
    await settle(ctx, 1800)
    await T(ctx, (f) => { window.__sus = setInterval(() => { window.__foe.hp = window.__foe.maxHp * f }, 120) }, hp)
    await until(ctx, (a) => {
      const e = window.__foe
      if (e.state !== 'tele' || (a && !a.includes(e.attack))) return false
      window.__trailer.hold(true)
      return true
    }, attacks ?? null, 30_000)
    await T(ctx, ([dist, lift, lens, mid]) => {
      clearInterval(window.__sus)
      const t = window.__trailer
      window.__h.place(window.__foe, dist, window.__foe.yaw)
      t.m().combat.target = window.__foe
      window.__h.eye(window.__foe, 9, lift, mid)
      if (lens) window.__h.lens(lens)
    }, [dist, lift, lens, mid])
    ctx.log.step('foe ' + JSON.stringify(await T(ctx, () => { const e = window.__foe; return [e.kind, e.attack, e.state, +e.x.toFixed(1), +e.z.toFixed(1), !!e.champion, !!e.elite] })))
  },
  async play(ctx) {
    await T(ctx, () => window.__trailer.hold(false))
    await script(ctx, beats ?? [
      [60, () => window.__h.perfect()],
      [800, () => window.__h.dash(1, 0)],
      [1700, () => window.__h.weapon('flameWave')],
      [2200, () => window.__h.perfect()]
    ])
  }
})

/** A ride (cart, quadcopter): Flux aboard, `at` of the way along, foes in the air. */
export const ride = (sector, { at = 0.4, lead = 1800, look, weapon = 'thunderArc', every = 1.3 } = {}) => ({
  async stage(ctx) {
    await boot(ctx, { level: 'stage', sector })
    await hands(ctx)
    const ok = await T(ctx, (k) => {
      const t = window.__trailer
      const m = t.m()
      const rail = m.climb?.features?.find((f) => f.def?.boardAt)
      if (!rail) return false
      window.__rail = rail
      const p = m.player
      t.tp(rail.x, rail.z)
      p.y = p.py = p.safeY = rail.y
      rail.start(p)
      rail.place(rail.length * k)
      rail.v = rail.def.speed
      t.tp(rail.x, rail.z, Math.atan2(-rail.dirX, -rail.dirZ))
      p.y = p.py = p.safeY = rail.y
      return true
    }, at)
    if (!ok) ctx.log.warn(`ride: none on ${sector}`)
    await T(ctx, ([w, every, look]) => {
      const t = window.__trailer
      t.arm([w, 'droneSwarm'])
      if (look === 'track') {
        // Eyes down the track, a little up: the ride itself is the picture.
        window.__h.eye(() => { const r = window.__rail; return [r.x + r.dirX * 12, r.y + 1.6, r.z + r.dirZ * 12] }, 5, 0)
        t.auto({ fire: 'mix', chargeS: 0.7, strafe: 0, closeTo: 0, weapon: 4, weaponEvery: every, human: false })
      } else t.auto({ fire: 'mix', chargeS: 0.7, strafe: 0, closeTo: 0, weapon: 4, weaponEvery: every })
    }, [weapon, every, look])
    await settle(ctx, lead)
    await T(ctx, () => window.__trailer.soften(0.25, 40))
    await logState(ctx, 'riding')
  },
  async play(ctx) { await play(ctx, 900) }
})

/**
 * The end of the red hero's duel with the Steel Hound in the tutorial's round
 * hall, staged: he at `he`, the hound at `foe` (m, from the hall's middle; he
 * stands in the middle of a cell), and it begins on `from`: his last lasso
 * ('lasso'), or the biggest shot he has ('giga'). A camera rides along: `az`
 * (degrees) round the two from right behind him, `d` m off the spot between
 * them (`mid`: 0 = him, 1 = the hound), `high` m up, looking `at` m up, `turn`
 * degrees a second. `up`: other numbers for an upright picture.
 */
export const duelEnd = ({ from = 'lasso', he = [-1.5, -1.5], foe = [3.9, -1.5], az = 62, d = 5.6, high = 0.8, at = 1.45, mid = 0.5, lens = 52, turn = 4, up = {} }) => ({
  async stage(ctx) {
    await boot(ctx, { level: 'tutorial', sector: 'scrapyard' })
    await hands(ctx)
    await T(ctx, () => {
      const t = window.__trailer
      const m = t.m()
      const q = m.map.round[0]
      t.tp(q.x - q.r + 1.6, 13.5)
      t.clearAdds(60)
      for (const c of m.life?.cams ?? []) { c.caught = true; c.flare && (c.flare.visible = false); c.e.offstage = true; c.e.x = c.e.px = -90 }
      m.combat.target = null
    })
    await until(ctx, () => { const c = window.__trailer.m().crimson; return c && c.t >= 0.2 && c.foes[0].state !== 'dead' }, undefined, 20_000)
    const where = await T(ctx, ([o, up]) => {
      const t = window.__trailer
      const m = t.m()
      const q = m.map.round[0]
      const c = m.crimson
      const he = c.he
      const e = c.foes[0]
      if (window.innerHeight > window.innerWidth) Object.assign(o, up)
      const cz = (q.z0 + q.z1) / 2
      // The next lesson's hologram comes up as soon as it is over: not in this film.
      for (const h of m.holos) h.holo.root.visible = false
      m.holos.length = 0
      // Both to their places; the hound on its feet, minding him.
      he.drop?.()
      he.stand(he.nearest(q.x + o.he[0], cz + o.he[1]))
      e.x = e.px = q.x + o.foe[0]
      e.z = e.pz = cz + o.foe[1]
      e.yaw = e.pyaw = Math.atan2(he.x - e.x, he.z - e.z)
      e.state = 'stun'
      e.st = 0
      e.stunT = 9
      e.stunAge = 0
      e.leap = null
      e.hp = Math.round(e.maxHp * 0.3)
      he.foe = e
      c.t = 5
      he.finish = true
      he.lassoed = o.from === 'giga'
      he.yaw = Math.atan2(e.x - he.x, e.z - he.z)
      he.begin(e)
      window.__h.lens(o.lens)
      let s = null
      let t0 = 0
      const ride = () => {
        requestAnimationFrame(ride)
        const now = performance.now() / 1000
        t0 ||= now
        // (He is off over the walls when it is done: the camera stays with the wreck)
        const k = s && he.mode !== 'away' && he.y > 1.4 ? 0 : s ? 0.12 : 1
        const w = { x: he.x + (e.x - he.x) * o.mid, z: he.z + (e.z - he.z) * o.mid, a: Math.atan2(he.z - e.z, he.x - e.x) }
        // (The pup would walk into the picture; no mark over a machine Flux is not at)
        const pup = m.life?.pup
        const body = pup?.root ?? pup?.rig?.root
        if (body) body.visible = false
        m.combat.target = null
        s = s ? { x: s.x + (w.x - s.x) * k, z: s.z + (w.z - s.z) * k, a: s.a } : w
        const a = s.a + ((o.az + o.turn * (window.__rideOn ? now - t0 : 0)) * Math.PI) / 180
        if (!window.__rideOn) t0 = now
        t.cam([s.x + Math.cos(a) * o.d, o.high, s.z + Math.sin(a) * o.d, s.x, o.at, s.z])
      }
      ride()
      t.hold(true)
      return { hall: [q.x, q.z0, q.z1, q.r], he: [he.x, he.y, he.z], perches: he.perches.filter((p) => p.top).map((p) => [p.x - q.x, p.y, p.z - cz]), props: m.nav.props.filter((p) => Math.abs(p.x - q.x) < q.r && Math.abs(p.z - cz) < q.r + 6).map((p) => [+(p.x - q.x).toFixed(1), +(p.z - cz).toFixed(1), p.r]) }
    }, [{ from, he, foe, az, d, high, at, mid, lens, turn }, up])
    ctx.log.step('duel ' + JSON.stringify(where))
  },
  async play(ctx) {
    await T(ctx, () => { window.__rideOn = true; window.__trailer.hold(false) })
  }
})

/** The Glacier Run's slide puzzle: from the rink's foot to the goal in the fewest pushes. */
/** The rink from above: the puzzle whole, its arrows, blocks and the goal. */
export const slideTop = {
  async stage(ctx) {
    await boot(ctx, { level: 'stage', sector: 'cryo' })
    await hands(ctx)
    await T(ctx, () => {
      const t = window.__trailer
      const m = t.m()
      const tr = m.map.terrain
      const [fi, fj] = tr.slideFoot
      const [gi, gj] = tr.slideGoal
      const W = m.map.w
      const f = (i, j) => tr.floor?.[j * W + i] ?? 0
      const a = [(fi + 0.5) * 3, f(fi, fj), (fj + 0.5) * 3]
      const b = [(gi + 0.5) * 3, f(gi, gj), (gj + 0.5) * 3]
      const dx = b[0] - a[0], dz = b[2] - a[2], d = Math.hypot(dx, dz) || 1
      t.tp(a[0], a[2])
      t.face(b[0], b[2])
      t.cam([a[0] - (dx / d) * 5, a[1] + 9.5, a[2] - (dz / d) * 5, (a[0] + b[0]) / 2, a[1], (a[2] + b[2]) / 2])
    })
    await settle(ctx, 900)
  },
  async play(ctx) { await play(ctx, 500) }
}

export const slide = ({ skip = 0, fight = true } = {}) => ({
  async stage(ctx) {
    await boot(ctx, { level: 'stage', sector: 'cryo' })
    await hands(ctx)
    const n = await T(ctx, async (skip) => {
      const t = window.__trailer
      const m = t.m()
      const { slideFrom, WAYS } = await import('/src/game/sim/stages/slideIce.ts')
      const tr = m.map.terrain
      const W = m.map.w
      const key = ([i, j]) => j * W + i
      const foot = key(tr.slideFoot)
      const goal = key(tr.slideGoal)
      const prev = new Map([[foot, null]])
      const q = [foot]
      let end = -1
      while (q.length && end < 0) {
        const k = q.shift()
        for (const [di, dj] of WAYS) {
          const r = slideFrom(m.map, k, di, dj)
          if (r.to === k || prev.has(r.to)) continue
          prev.set(r.to, [k, di, dj])
          if (r.to === goal) { end = r.to; break }
          if (!r.out) q.push(r.to)
        }
      }
      const way = []
      for (let k = end; prev.get(k); k = prev.get(k)[0]) way.unshift([...prev.get(k), k])
      window.__way = way
      window.__at = skip
      const k0 = way[skip]?.[0] ?? foot
      const x = ((k0 % W) + 0.5) * 3
      const z = (Math.floor(k0 / W) + 0.5) * 3
      // The four drones come as he steps on; every other machine is gone.
      t.tp(x, z)
      const [, di, dj] = way[skip] ?? [0, 0, -1]
      m.player.yaw = Math.atan2(-di, -dj)
      m.player.pitch = -0.24
      t.clearAdds(9)
      t.arm(['thunderArc', 'droneSwarm'])
      return way.length
    }, skip)
    ctx.log.step(`slide: ${n} pushes`)
    await settle(ctx, 500)
    await T(ctx, () => window.__trailer.hold(true))
  },
  async play(ctx) {
    await T(ctx, (fight) => {
      const t = window.__trailer
      const m = t.m()
      const f = m.climb.features.find((q) => 'pushes' in q)
      t.hold(false)
      const W = m.map.w
      let wait = 0
      let shot = 0
      const go = () => {
        requestAnimationFrame(go)
        const s = window.__way[window.__at]
        if (!s) { m.input.moveY = 0; return }
        const [, di, dj, to] = s
        // His eyes turn to the way he goes; the push follows once he faces it.
        const yaw = Math.atan2(-di, -dj)
        let d = (yaw - m.player.yaw) % (Math.PI * 2)
        if (d > Math.PI) d -= Math.PI * 2
        if (d < -Math.PI) d += Math.PI * 2
        m.player.yaw += d * 0.2
        m.player.pitch += (-0.24 - m.player.pitch) * 0.1
        const at = Math.floor(m.player.z / 3) * W + Math.floor(m.player.x / 3)
        if (at === to && !f.run) { window.__at++; wait = 3; m.input.moveY = 0; return }
        if (wait-- > 0) return
        m.input.moveY = !f.run && Math.abs(d) < 0.35 ? 1 : 0
        if (fight && ++shot % 11 === 0) window.__h.tap()
      }
      go()
    }, fight)
  }
})

/** Mission 1's landing: Vex's ship sweeps in over the yard and drops the ambush. */
export const shipDrop = {
  async stage(ctx) {
    await boot(ctx, { level: 'tutorial', sector: 'scrapyard' })
    await hands(ctx)
  },
  async play(ctx) {
    // Eyes on the ship as it sweeps over, the two drones it dropped below it.
    await T(ctx, () => {
      const m = window.__trailer.m()
      const s = m.opening?.ship
      if (!s) return
      window.__h.lens(66)
      window.__h.eye(() => {
        const l = m.enemies.filter((e) => e.awake && e.state !== 'dead' && Math.hypot(e.x - m.player.x, e.z - m.player.z) < 22)
        let x = s.position.x * 2, y = (s.position.y - 1) * 2, z = s.position.z * 2, n = 2
        for (const e of l) { x += e.x; y += (e.floor ?? 0) + e.y; z += e.z; n++ }
        return [x / n, y / n, z / n]
      }, 5, 0)
    })
    await play(ctx, 500)
  }
}

/** The Crossing hall's encore: the ship hangs over the hall, Vex's hologram under it. */
export const shipHolo = {
  async stage(ctx) {
    await boot(ctx, { level: 'tutorial', sector: 'scrapyard' })
    await hands(ctx)
    await T(ctx, () => {
      const t = window.__trailer
      const m = t.m()
      const r = m.map.rooms[4] ?? m.map.rooms[3]
      t.tp((r.x0 + r.w / 2) * 3, (r.z0 + r.h - 1.2) * 3)
      t.face((r.x0 + r.w / 2) * 3, (r.z0 + r.h / 2) * 3)
      t.clearAdds(10)
      m.opening?.encore()
    })
    await settle(ctx, 5200)
    await T(ctx, () => {
      const m = window.__trailer.m()
      const s = m.opening?.ship
      // Nothing else to lock on; a long lens on the ship and the hologram below it.
      for (const e of m.enemies) if (e.state !== 'dead') m.system.killEnemy(e)
      window.__h.lens(44)
      if (s) window.__h.eye(() => [s.position.x, s.position.y - 2, s.position.z], 6, 0)
    })
    await settle(ctx, 900)
  },
  async play(ctx) { await play(ctx, 500) }
}

/** A challenge room's mini-boss, its entrance over, winding up one of `attacks` (any but `not`). */
export const miniMoment = ({ sector, attacks, not = [], dist = 4.8, hp = 0.6, beats, lift = 0.02, lens = 62, mid = 1.4 }) => ({
  async stage(ctx) {
    await boot(ctx, { level: 'stage', sector })
    await hands(ctx)
    const ok = await T(ctx, () => {
      const t = window.__trailer
      const m = t.m()
      const e = m.enemies.find((q) => q.challenge && q.mini && q.state !== 'dead') ?? m.enemies.find((q) => q.mini && q.state !== 'dead')
      if (!e) return false
      window.__foe = e
      const room = m.map.rooms[e.room]
      const cx = (room.x0 + room.w / 2) * 3
      const cz = (room.z0 + room.h / 2) * 3
      t.tp(cx, cz)
      t.face(e.x, e.z)
      return true
    })
    if (!ok) ctx.log.warn(`no mini-boss in ${sector}`)
    await until(ctx, () => !window.__foe.offstage && window.__trailer.phase() === 'play', undefined, 20_000)
    await T(ctx, (f) => { window.__sus = setInterval(() => { window.__foe.hp = window.__foe.maxHp * f }, 120); window.__h.eye(window.__foe, 10, 0.02) }, hp)
    await settle(ctx, 1500)
    await until(ctx, ([a, not]) => {
      const e = window.__foe
      if (e.state !== 'tele' || (a && !a.includes(e.attack)) || not.includes(e.attack)) return false
      window.__trailer.hold(true)
      return true
    }, [attacks ?? null, not], 40_000)
    await T(ctx, ([dist, lift, lens, mid]) => {
      clearInterval(window.__sus)
      const m = window.__trailer.m()
      const e = window.__foe
      const room = m.map.rooms[e.room]
      window.__h.place(e, dist, Math.atan2((room.x0 + room.w / 2) * 3 - e.x, (room.z0 + room.h / 2) * 3 - e.z))
      m.combat.target = e
      window.__h.eye(e, 9, lift, mid)
      window.__h.lens(lens)
    }, [dist, lift, lens, mid])
    ctx.log.step('mini ' + JSON.stringify(await T(ctx, () => { const e = window.__foe; return [e.kind, e.mini?.id ?? e.mini, e.attack, e.state] })))
  },
  async play(ctx) {
    await T(ctx, () => window.__trailer.hold(false))
    await script(ctx, beats ?? [
      [60, () => window.__h.perfect()],
      [900, () => window.__h.dash(1, 0)],
      [1700, () => window.__h.weapon('thunderArc')],
      [2100, () => window.__h.perfect()]
    ])
  }
})

/** The Crate Golem let go by the yard's crane: it falls, lands, unfolds and throws. */
export const craneGolem = ({ dist = 5.6, kill = 0 } = {}) => ({
  async stage(ctx) {
    await boot(ctx, { level: 'tutorial', sector: 'scrapyard' })
    await hands(ctx)
    const ok = await T(ctx, (dist) => {
      const t = window.__trailer
      const m = t.m()
      const g = m.golemDrop
      if (!g) return false
      window.__foe = g.e
      const e = g.e
      t.hold(true)
      const r = m.map.rooms[e.room]
      const cx = (r.x0 + r.w / 2) * 3
      const cz = (r.z0 + r.h / 2) * 3
      for (const q of m.enemies) if (q !== e && !q.boss && q.state !== 'dead' && Math.hypot(q.x - e.x, q.z - e.z) < 26) m.system.killEnemy(q)
      window.__h.place(e, dist, Math.atan2(cx - e.x, cz - e.z))
      g.t = 0
      window.__h.eye(() => [e.x, m.player.y + Math.max(0.9, (e.y ?? 0) * 0.72 + 0.9), e.z], 10, 0)
      window.__h.lens(64)
      return true
    }, dist)
    if (!ok) ctx.log.warn('no golem on a crane')
    // The dead machines burst and settle off camera; the crane waits for him.
    await T(ctx, () => { const g = window.__trailer.m().golemDrop; window.__kt = setInterval(() => { g.t = 0 }, 30); window.__trailer.hold(false) })
    await settle(ctx, 2600)
    await T(ctx, () => { clearInterval(window.__kt); window.__trailer.hold(true) })
  },
  async play(ctx) {
    await T(ctx, () => { window.__trailer.hold(false); window.__trailer.m().golemDrop.t = 9 })
    await script(ctx, [
      [900, () => { window.__trailer.m().combat.target = window.__foe; window.__h.perfect() }],
      [2500, () => window.__h.dash(1, 0.1)],
      [2900, (kill) => { if (kill) window.__foe.hp = 1; window.__h.perfect() }, kill],
      ...(kill ? [] : [[4600, () => window.__h.weapon('flameWave')]])
    ])
  }
})

/** Dr. Vex Mk-I on the storm roof, winding up. */
export const vexMoment = ({ attacks, dist = 4.6, beats, hp = 0.45 } = {}) => ({
  async stage(ctx) {
    await enterVex(ctx)
    await hands(ctx)
    await T(ctx, (f) => { window.__sustain = setInterval(() => window.__trailer.bossHp(f), 150); window.__h.eye('boss', 10, 0.05) }, hp)
    await until(ctx, (a) => {
      const t = window.__trailer
      const b = t.m().boss
      if (b.state !== 'tele' || (a && !a.includes(b.attack))) return false
      t.hold(true)
      return true
    }, attacks ?? null, 60_000)
    await T(ctx, (d) => {
      clearInterval(window.__sustain)
      const m = window.__trailer.m()
      const r = m.map.rooms[m.map.terrain.bossStages[0]]
      const b = m.boss
      window.__h.place(b, d, Math.atan2((r.x0 + r.w / 2) * 3 - b.x, (r.z0 + r.h / 2) * 3 - b.z))
      m.combat.target = b
      window.__h.eye('boss', 9, 0.06)
      window.__h.lens(64)
    }, dist)
    await logState(ctx, 'vex')
  },
  async play(ctx) {
    await T(ctx, () => window.__trailer.hold(false))
    await script(ctx, beats ?? [
      [60, () => window.__h.perfect()],
      [900, () => window.__h.dash(-1, 0)],
      [1700, () => window.__h.weapon('thunderArc')],
      [2100, () => window.__h.perfect()]
    ])
  }
})

/**
 * The Grand Master Bot: `hp` per part (footL, footR, body, armL, armR, head;
 * −1 = whole, 0 = shot off). `eye` = the part Flux looks at first (beats move
 * it with `window.__part`); he stands `dist` m off where no pillar is between.
 */
export const grandMaster = ({ hp = [-1, -1, -1, -1, -1, -1], dist = 9, eye = 'body', prism = false, lens = 66, beats, after }) => ({
  async stage(ctx) {
    await enterGrandMaster(ctx, hp)
    await hands(ctx)
    await settle(ctx, 1200)
    await T(ctx, ([prism, lens, eye, dist]) => {
      const t = window.__trailer
      const m = t.m()
      const g = m.finale
      if (prism) g.prismT = 0.15
      const c = g.root.position
      // A little left of it, and he slides left: the roof's pillar stands on his right.
      const best = { x: c.x - 2, z: c.z + dist }
      window.__side = -1
      t.tp(best.x, best.z)
      t.face(c.x, c.z)
      window.__part = eye
      window.__gmPart = (id) => { const q = g.parts.find((o) => o.id === id); return [g.root.position.x + q.wx, g.root.position.y + q.wy, g.root.position.z + q.wz] }
      window.__h.eye(() => window.__gmPart(window.__part), 8, 0)
      window.__h.lens(lens)
    }, [prism, lens, eye, dist])
    await settle(ctx, 500)
    await T(ctx, () => window.__trailer.hold(true))
    await logState(ctx, 'grand master')
  },
  async play(ctx) {
    await T(ctx, () => window.__trailer.hold(false))
    await script(ctx, beats ?? [
      [60, () => window.__h.perfect()],
      [1600, () => window.__h.dash(window.__side, 0)],
      [2100, () => window.__h.weapon('thunderArc')],
      [2500, () => window.__h.perfect()]
    ])
    await after?.(ctx)
  }
})

const partHp = ([id, f]) => { const q = window.__trailer.m().finale.parts.find((o) => o.id === id); q.hp = Math.max(1, Math.round(q.max * f)) }

/** The shot is there: if a pillar or a hair's breadth cost the hit, the part comes off all the same. */
const partOff = (id) => { const g = window.__trailer.m().finale; const q = g.parts.find((o) => o.id === id); if (g.state === 'fight' && !q.gone) g.breakPart(q) }

/** Both of its arms shot off, one by one, then a charge into a foot. */
const gmArms = grandMaster({
  hp: [-1, -1, -1, 0.3, 0.3, -1], eye: 'armL', dist: 8.5,
  beats: [
    [30, () => window.__h.perfect('full', 0.6)],
    [60, partHp, ['armL', 0.01]],
    [980, partOff, 'armL'],
    [1150, () => { window.__part = 'armR'; window.__h.dash(window.__side, 0) }],
    [1200, partHp, ['armR', 0.01]],
    [1450, () => window.__h.perfect('full', 0.85)],
    [2130, partOff, 'armR'],
    [2350, () => { window.__part = 'footL'; window.__h.weapon('droneSwarm') }],
    [2600, () => { window.__h.dash(-window.__side, 0.2); window.__h.perfect('full', 0.6) }],
    [2620, partHp, ['footL', 0.01]],
    [3560, partOff, 'footL']
  ]
})

/** On its wings: the prism beam sweeps, Flux slides out of it and bursts its head. */
const gmHead = grandMaster({
  hp: [0, 0, -1, 0, 0, 0.5], eye: 'head', dist: 8.5, prism: true,
  beats: [
    [30, () => window.__h.perfect('full', 0.3)],
    [1250, () => window.__h.weapon('thunderArc')],
    [1700, () => window.__h.dash(window.__side, 0)],
    [2050, () => window.__h.perfect('over', 3.4)],
    [2100, partHp, ['head', 0.02]],
    [3220, partOff, 'head']
  ]
})

/** The open core: the Overload, and the giant blows apart. */
const gmKill = grandMaster({
  hp: [0, 0, 0.3, 0, 0, 0], eye: 'body', dist: 8,
  beats: [
    [30, () => window.__h.perfect('full', 0.6)],
    [900, () => window.__h.weapon('thunderArc')],
    [1250, () => window.__h.dash(window.__side, 0)],
    [1550, () => window.__h.perfect('over', 2.5)],
    [2600, partHp, ['body', 0.02]],
    [3520, partOff, 'body']
  ]
})

/** The same core, one charge too greedy: the giant's blast lands, Flux goes down, and gets up again. */
const gmFail = grandMaster({
  hp: [0, 0, 0.3, 0, 0, 0], eye: 'body', dist: 8,
  beats: [
    [30, () => window.__h.perfect('full', 0.4)],
    [1000, partHp, ['body', 0.06]],
    [1300, () => window.__h.dash(window.__side, 0)],
    [1700, () => { const g = window.__trailer.m().finale; g.bodyT = Math.min(g.bodyT, 0.15); window.__h.hold() }],
    [1720, () => { const c = window.__trailer.m().combat; c.iframes = 0; c.hp = Math.min(c.hp, 1) }]
  ],
  after: (ctx) => downAndUp(ctx, { wait: 1300, down: 800 })
})

/** The sector whose colours set off each weapon best. */
const WEAPON_AT = { flameWave: 'cryo', iceLance: 'blaze', thunderArc: 'cryo', droneSwarm: 'cryo', drillBomb: 'tide', bubbleLance: 'blaze', neonBlade: 'tide', magnetPull: 'cryo', galeGuard: 'cryo', scrapBurst: 'tide' }

/**
 * One special weapon into a pack: the sector's machines brought together in a
 * fan in its most open room, wide awake; the weapon goes off at 350 ms and
 * again, the pack soft enough to break.
 */
export const weaponShot = (id, { sector = WEAPON_AT[id] ?? 'cryo', dist = 5, soft = 0.24, again = 1500, count = 6, beats } = {}) => ({
  async stage(ctx) {
    await boot(ctx, { level: 'stage', sector })
    await hands(ctx)
    const info = await T(ctx, ([id, dist, soft, count]) => {
      const t = window.__trailer
      const m = t.m()
      const props = m.nav.props.filter((p) => p.active !== false)
      const W = m.map.w
      const G = m.map.terrain
      // The clearest spot of the stage: level floor, no prop, room all round.
      const flat = (x, z, rm, f) => { const k = Math.floor(z / 3) * W + Math.floor(x / 3); return m.map.room[k] === rm && (!G?.floor || Math.abs(G.floor[k] - f) < 0.05) }
      let best = null
      for (const r of m.map.rooms) {
        const ri = m.map.rooms.indexOf(r)
        for (let i = r.x0; i < r.x0 + r.w; i++) for (let j = r.z0; j < r.z0 + r.h; j++) {
          const x = i * 3 + 1.5, z = j * 3 + 1.5
          const f = G?.floor?.[j * W + i] ?? 0
          for (let a = 0; a < 8; a++) {
            const ux = Math.sin(a * Math.PI / 4), uz = Math.cos(a * Math.PI / 4)
            let ok = 0
            for (let s = 0; s <= dist + 6; s += 1.5) for (const w of [-4.5, -2.2, 0, 2.2, 4.5]) {
              const lim = Math.min(1, (s + 1) / (dist))
              const px = x + ux * s + uz * w * lim, pz = z + uz * s - ux * w * lim
              if (!flat(px, pz, ri, f)) { ok -= 2.2; continue }
              ok += props.some((p) => Math.hypot(p.x - px, p.z - pz) < (p.r ?? 0.8) + 0.8) ? -1.2 : 1
            }
            if (!best || ok > best.ok) best = { ok, x, z, ux, uz, ri }
          }
        }
      }
      const flying = (e) => (e.def.fly ?? 0) > 0
      const skip = new Set(['turret', 'heli', 'iceGolem', 'mole', 'bulwark'])
      const pool = m.enemies.filter((e) => e.state !== 'dead' && !e.boss && !e.mini && !e.offstage && !e.golem && !skip.has(e.kind) && !(e.def.rooted))
      // Many kinds, one after another, few of them flying.
      const byKind = new Map()
      for (const e of pool) byKind.set(e.kind, [...(byKind.get(e.kind) ?? []), e])
      const lists = [...byKind.values()].sort((a, b) => flying(a[0]) - flying(b[0]))
      const pack = []
      for (let k = 0; pack.length < count && k < 12; k++) for (const l of lists) if (l[k] && pack.length < count) pack.push(l[k])
      const { x, z, ux, uz, ri } = best
      t.tp(x, z)
      const slots = [[0, 0], [1.3, 1.9], [1.3, -1.9], [3, 0.9], [3.2, -1.2], [2.6, 3.4], [2.6, -3.4]]
      pack.forEach((e, k) => {
        const [d, w] = slots[k % slots.length]
        e.x = e.px = x + ux * (dist + d) + uz * w
        e.z = e.pz = z + uz * (dist + d) - ux * w
        e.y = e.py = e.def.fly ?? 0
        e.vx = e.vz = 0
        e.room = ri
        delete e.leash; delete e.post; delete e.tease; delete e.hold; delete e.pounce
        e.dormant = false
        e.awake = true
        e.state = 'alert'
        e.st = 0
        e.cd = 0.3 + k * 0.35
        e.yaw = Math.atan2(-ux, -uz)
      })
      t.face(x + ux * dist, z + uz * dist)
      t.soften(soft, 16)
      window.__pack = pack
      t.arm([id, id === 'iceLance' ? 'flameWave' : 'iceLance'])
      const live = () => window.__pack.filter((e) => e.state !== 'dead')
      m.combat.target = pack[0]
      window.__h.eye(() => { const l = live(); if (!l.length) return null; let ax = 0, az = 0; for (const e of l) { ax += e.x; az += e.z } return [ax / l.length, m.player.y + 1.15, az / l.length] }, 5, 0)
      window.__h.lens(64)
      return { ok: best.ok, kinds: pack.map((e) => e.kind) }
    }, [id, dist, soft, count])
    ctx.log.step(`${id} pack ` + JSON.stringify(info))
    await settle(ctx, 450)
    await T(ctx, () => window.__trailer.hold(true))
  },
  async play(ctx) {
    await T(ctx, () => window.__trailer.hold(false))
    await script(ctx, beats ?? [
      [200, (id) => window.__h.weapon(id), id],
      [again, (id) => window.__h.weapon(id), id]
    ])
  }
})

/** The Overload: the last of its long charge, then the giga shot through a pack. */
export const overload = ({ sector = 'tide', dist = 6 } = {}) => {
  const base = weaponShot('iceLance', { sector, dist, soft: 0.5, count: 7 })
  return {
    stage: base.stage,
    async play(ctx) {
      await T(ctx, () => window.__trailer.hold(false))
      await script(ctx, [
        [40, () => window.__h.perfect('over', 3.2)]
      ])
    }
  }
}

// ATTACK=fireWave: one attack only, whatever the shot lists.
const S = (o) => bossMoment({ ...o, attacks: process.env.ATTACK?.split(',') ?? o.attacks })

export const SHOTS = {
  'b-scrapper': S({ level: 'boss', sector: 'scrapyard', seed: 2, attacks: ['lobBarrage', 'scrapToss', 'charge', 'stomp', 'scrapStorm'] }),
  'b-blaze': S({ sector: 'blaze', attacks: ['fireWave'] }),
  'b-frost': S({ sector: 'cryo', attacks: ['iceVolleyBig', 'absoluteZero', 'freezeFloor'] }),
  'b-volt': S({ sector: 'volt', attacks: ['orbStorm', 'chainBolt', 'shortCircuit', 'voltRing'] }),
  'volt-win': duel({ sector: 'volt', attacks: ['orbStorm', 'chainBolt', 'shortCircuit', 'voltRing'] }, true),
  'volt-fail': duel({ sector: 'volt', attacks: ['orbStorm', 'chainBolt', 'shortCircuit', 'voltRing'] }, false),
  'b-gale': S({ sector: 'gale', attacks: ['whirlwind', 'tornado', 'featherStorm'] }),
  'b-magnet': S({ sector: 'magnet', attacks: ['polarStorm', 'magnetMissiles', 'magnetPunch'] }),
  'b-tide': S({ sector: 'tide', attacks: ['whirlpool', 'tidalWave', 'bubbleVolley'] }),
  'b-drill': S({ sector: 'drill', attacks: ['boreFlight'] }),
  'b-neon': S({ sector: 'neon', attacks: ['shadowCopies', 'neonVolley', 'bladeBoomerang', 'laserGrid'] }),
  'b-rotor': S({ sector: 'rotor', attacks: ['carpetBomb'] }),
  'f-icegolem': foeMoment({ sector: 'cryo', kind: 'iceGolem', champion: true, dist: 5.2, mid: 1.9 }),
  'f-bulwark': foeMoment({ sector: 'gale', kind: 'bulwark', champion: true, dist: 4.4 }),
  'm-blaze': miniMoment({ sector: 'blaze' }),
  'm-cryo': miniMoment({ sector: 'cryo' }),
  'm-volt': miniMoment({ sector: 'volt' }),
  'm-gale': miniMoment({ sector: 'gale' }),
  'm-magnet': miniMoment({ sector: 'magnet', not: ['pull'] }),
  'm-tide': miniMoment({ sector: 'tide' }),
  'm-drill': miniMoment({ sector: 'drill' }),
  'm-neon': miniMoment({ sector: 'neon' }),
  'm-rotor': miniMoment({ sector: 'rotor' }),
  'm-fortress': miniMoment({ sector: 'fortress' }),
  'g-crane': craneGolem({ kill: 1 }),
  'x-vex': vexMoment(),
  'x-gm': grandMaster({}),
  'x-prism': grandMaster({ hp: [0, 0, -1, 0, 0, 0.7], dist: 8, prism: true }),
  'x-core': grandMaster({ hp: [0, 0, 0.8, 0, 0, 0], dist: 7.5 }),
  'gm-arms': gmArms,
  'gm-head': gmHead,
  'gm-kill': gmKill,
  'gm-fail': gmFail,
  overload: overload(),
  'r-volt': ride('volt', { at: 0.4, look: 'track' }),
  'r-rotor': ride('rotor', { at: 0.4, look: 'track' }),
  'r-drill': ride('drill', { at: 0.35, look: 'track' }),
  'r-blaze': ride('blaze', { at: 0.4, look: 'track' }),
  'w-duel': duelEnd({ az: -62, d: 5, mid: 0.48, high: 0.7, up: { foe: [3.1, -1.5], az: 40, mid: 0.36, d: 5.8, lens: 52 } }),
  'w-hound': duelEnd({ he: [-4.5, -1.5], foe: [3.2, 0], az: 145, mid: 0.6, d: 5, high: 0.9, lens: 50 }),
  'slide-top': slideTop,
  slide: slide(),
  'v-drop': shipDrop,
  'v-holo': shipHolo
}
for (const w of ['scrapBurst', 'flameWave', 'iceLance', 'thunderArc', 'galeGuard', 'magnetPull', 'drillBomb', 'bubbleLance', 'neonBlade', 'droneSwarm']) SHOTS[`s-${w}`] = weaponShot(w)
// Looking for the best stretch of a ride: r-volt-10 … r-volt-90.
for (const s of ['volt', 'rotor', 'drill', 'blaze']) for (let k = 1; k < 10; k++) SHOTS[`r-${s}-${k}0`] = ride(s, { at: k / 10, look: 'track', lead: 900 })
