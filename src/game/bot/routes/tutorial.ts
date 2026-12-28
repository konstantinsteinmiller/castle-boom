import type { Ctx, Task } from '../ctx'
import { BotStuck } from '../ctx'
import { afterBoss, fightBoss } from './boss'
import { hud } from '../../state/hud'
import { CELL, cellCenter } from '../../world/levelGen'
import { floorAt } from '../../world/nav'
import { roomAt } from '../../sim/lessons'
import { RIDERS, type BeltFeature } from '../../sim/stages/belts'

/**
 * ─── Wake-Up Call: the tutorial, then the Scrapper ───────────────────────────
 *
 * The game tells the way itself: `walk.goal()` says where to walk next and
 * what is there (its lessons, in order), so this route only has to do what
 * each kind of goal needs — the same as a player following the yellow
 * chevrons. It works from any state: it reads the goal afresh every turn.
 */
/**
 * The cliff hall (#215): the Hardhat on the near side, then the Guardroid
 * across the pit from the ledge's edge, and over the middle deck once it has
 * slid out. Does nothing outside the hall, or once the player is across.
 */
function* crossCliff(c: Ctx): Task {
  const m = c.m
  const t = m.map.terrain
  const d = t?.drawbridges?.find(b => b.clear)
  if (!t || !d) return
  const row = Math.floor(c.p.z / CELL) * m.map.w + Math.floor(c.p.x / CELL)
  if (m.map.room[row] !== d.room || c.p.x > cellCenter(d.i)) return
  const deckZ = cellCenter(d.j)
  const out = () => floorAt(m.nav, cellCenter(d.i + 1), deckZ) > -1
  for (const e of m.enemies.filter(x => x.room === d.room && x.state !== 'dead').sort((a, b) => a.x - b.x)) {
    // The far one is shot over the pit: never walked at.
    if (e.x > cellCenter(d.i)) yield* c.goto(cellCenter(d.i - 1), deckZ, { tol: 0.8 })
    c.log(`cliff: ${e.kind}`)
    yield* c.kill(e, { approach: e.x > cellCenter(d.i) ? 40 : 9, timeout: 60 })
  }
  yield* c.until(out, 8, 'the middle deck to slide out')
  // Straight over it, level with its middle.
  yield* c.goto(cellCenter(d.i - 1), deckZ, { tol: 0.4 })
  const endX = cellCenter(d.i + d.n + 1)
  c.log('cliff: across')
  for (let n = 0; n < 600 && c.p.x < endX; n++) {
    c.p.yaw = Math.atan2(-(endX - c.p.x), -(deckZ - c.p.z))
    c.steer(endX, deckZ)
    yield
  }
  c.stop()
}

/**
 * The belt hall (#255): the lamp turned so the lane in carries it, onto the
 * ring and round by the side it runs down, the lamp turned again, on to the
 * loop, a blue switch shot, round with the belt and out by the lane out.
 */
function* crossBelts(c: Ctx): Task {
  const m = c.m
  const h = m.map.terrain?.belts?.[0]
  if (!h || roomAt(m.map, c.p.x, c.p.z) !== h.room || c.p.z > h.lanes[2]!.j1 * CELL + CELL) return
  const belts = (m.climb as unknown as { features: object[] }).features.find((x): x is BeltFeature => 'wayOf' in x)!
  const lx = (h.ring.i0 + h.ring.i1 + 1) / 2 * CELL
  const lz = (h.ring.j0 + h.ring.j1 + 1) / 2 * CELL
  const lampY = belts.lampY()
  const turned = function* (way: 1 | -1): Task {
    for (let n = 0; n < 12 && belts.wayOf() !== way; n++) {
      c.stop()
      c.face(lx, lz, lampY)
      yield* c.wait(0.25)
      m.input.firePressed = true
      yield* c.wait(0.5)
    }
  }
  const walk = function* (x: number, z: number, done: () => boolean): Task {
    for (let n = 0; n < 900 && !done(); n++) {
      c.p.yaw = Math.atan2(-(x - c.p.x), -(z - c.p.z))
      c.steer(x, z)
      yield
    }
    c.stop()
  }
  const [a, b, o] = h.lanes as [typeof h.lanes[0], typeof h.lanes[0], typeof h.lanes[0]]
  const loop = h.loop!
  if (c.p.z < h.ring.j0 * CELL) {
    c.log('belts: in')
    yield* walk(lx, (a.j0 - 0.5) * CELL, () => Math.hypot(lx - c.p.x, (a.j0 - 0.5) * CELL - c.p.z) < 0.5)
    yield* turned(a.start as 1 | -1)
    yield* walk(lx, (h.ring.j0 + 0.6) * CELL, () => c.p.z > (h.ring.j0 + 0.4) * CELL)
  }
  if (c.p.z < b.j0 * CELL) {
    c.log('belts: round')
    // The side the ring runs down
    const ex = cellCenter(belts.wayOf() > 0 ? h.ring.i1 : h.ring.i0)
    yield* walk(ex, cellCenter(h.ring.j0), () => Math.abs(c.p.x - ex) < 0.8)
    yield* walk(ex, cellCenter(h.ring.j1), () => c.p.z > cellCenter(h.ring.j1) - 0.8)
    yield* walk(lx, cellCenter(h.ring.j1), () => Math.abs(c.p.x - lx) < 1.5)
    yield* turned(b.start as 1 | -1)
    yield* walk(lx, cellCenter(h.ring.j1), () => Math.abs(c.p.x - lx) < 0.6)
  }
  if (c.p.z < loop.j0 * CELL) yield* walk(lx, cellCenter(loop.j0), () => c.p.z > (loop.j0 + 0.4) * CELL)
  for (let n = 0; n < 8 && c.p.z < o.j0 * CELL; n++) {
    c.log('belts: the blue switch')
    for (let k = 0; k < 12 && belts.openFor() < 4; k++) {
      c.stop()
      // The nearest of them, a little ahead of where it rides
      const at = Array.from({ length: RIDERS }, (_, q) => belts.riderAt(q)).reduce((p, q) => (Math.hypot(q.x - c.p.x, q.z - c.p.z) < Math.hypot(p.x - c.p.x, p.z - c.p.z) ? q : p))
      c.face(at.x, at.z, at.y)
      yield* c.wait(0.12)
      m.input.firePressed = true
      yield* c.wait(0.35)
    }
    // Round by the side that runs his way (unless he is round already)
    const ex = cellCenter(loop.i1)
    if (c.p.z < cellCenter(loop.j1) - 0.8) {
      yield* walk(ex, cellCenter(loop.j0), () => Math.abs(c.p.x - ex) < 0.8 || c.p.z > cellCenter(loop.j0) + 1)
      yield* walk(ex, cellCenter(loop.j1), () => c.p.z > cellCenter(loop.j1) - 0.8)
    }
    yield* walk(lx, cellCenter(loop.j1), () => Math.abs(c.p.x - lx) < 1.5)
    if (belts.openFor() > 0.8) yield* walk(lx, (o.j1 + 1.5) * CELL, () => c.p.z > o.j0 * CELL || belts.openFor() <= 0)
  }
  c.log('belts: out')
  yield* walk(lx, (o.j1 + 1.5) * CELL, () => c.p.z > (o.j1 + 1.2) * CELL)
}

export function* tutorialRoute(c: Ctx): Task {
  const m = c.m
  let said = ''
  let lastNull = -9
  for (;;) {
    // The Master is down (wherever it fell): the weapon lesson, then the beam.
    if (m.boss && m.boss.state === 'dead') { yield* afterBoss(c); return }
    if (m.boss && m.bossStarted) { yield* fightBoss(c); continue }
    yield* crossCliff(c)
    yield* crossBelts(c)
    const walk = m.walk
    const g = walk?.goal() ?? null
    if (!g) {
      // Nothing to walk to: a lesson is moving in, or a scene has the moment.
      if (m.time - lastNull > 3) { lastNull = m.time; c.log(`no goal; gel=${(walk as unknown as { gel: string }).gel} hp=${Math.round(m.combat.hp)} lesson=${JSON.stringify((hud.lesson as { id?: string } | null)?.id)}`) }
      // The gel lesson: the trap left Flux low, and a gel is the way on.
      if (hud.lesson && (hud.lesson as { id?: string }).id === 'gel') c.press('tank')
      yield* c.wait(0.4)
      continue
    }
    const now = `${g.kind} ${g.x.toFixed(1)},${g.z.toFixed(1)}`
    if (now !== said) { said = now; c.log(`goal ${now}`) }
    switch (g.kind) {
      case 'drone': {
        const d = m.lessons.target?.alive ? m.lessons.target : null
        if (!d) { yield* c.wait(0.3); break }
        if (c.dist(d.x, d.z) > 9) yield* c.goto(d.x, d.z, { tol: 7 })
        // Quick shots skip off its bubble; a charged shot pops it.
        yield* c.chargeShot(d, 2)
        break
      }
      case 'machine': {
        // (A held drone is a target on the hidden way, never the goal.)
        // The goal room's own machines, then one in sight: the bot chased
        // a far, unseen bonus drone (and a Hardhat rooms off) for 40 s while
        // the goal's golem walked about (playthroughs, 2026-12-15).
        const gr = roomAt(m.map, g.x, g.z)
        const e = c.foes().find(x => !x.hold && Math.hypot(x.x - g.x, x.z - g.z) < 3) ??
          c.foes({ room: gr }).find(x => !x.hold && !x.bonus) ??
          c.foes().find(x => !x.hold && !x.bonus && c.sees(x))
        if (!e) {
          // None in sight: on toward the goal, where its machine is.
          if (c.dist(g.x, g.z) > 5) yield* c.goto(g.x, g.z, { tol: 4 })
          else yield* c.wait(0.2)
          break
        }
        yield* c.kill(e, { charge: e.kind === 'trooper' ? 2 : undefined, timeout: 60 })
        break
      }
      case 'crate': {
        // The glowing crate: only a charged shot breaks it.
        yield* c.goto(g.x, g.z, { tol: 6 })
        c.face(g.x, g.z, 0.8)
        const i = m.input
        i.firePressed = true
        i.fireHeld = true
        yield
        for (let n = 0; n < 90; n++) { c.face(g.x, g.z, 0.8); i.fireHeld = true; yield }
        i.fireHeld = false
        i.fireReleased = true
        yield
        { const cr = m.lessons.crateAt as unknown as { hp: number; y: number; broken: boolean; x: number; z: number } | null; c.log(`crate shot: broken=${m.lessons.crateBroken} hp=${cr?.hp} y=${cr?.y} me ${c.p.x.toFixed(1)},${c.p.z.toFixed(1)} yaw ${c.p.yaw.toFixed(2)} pitch ${c.p.pitch.toFixed(2)} los=${cr ? c.sees(cr) : "-"}`) }
        yield* c.wait(0.5)
        break
      }
      case 'chest': {
        yield* c.goto(g.x, g.z, { tol: 1.6 })
        c.face(g.x, g.z, 0.5)
        c.press('interact')
        yield* c.wait(0.6)
        break
      }
      case 'gap': {
        // The take-off arrow, then on to the door out: the walk's path runs
        // over the edge, and the leap carries him across.
        yield* c.goto(g.x, g.z, { tol: 0.8 })
        const gate = (m.walk as unknown as { current?: { door: number } | null } | null)?.current
        const d = gate ? m.map.doors[gate.door] : undefined
        if (d) yield* c.goto(cellCenter(d.i), cellCenter(d.j), { tol: 1.2, patience: 10 })
        break
      }
      case 'plate':
      case 'room':
      case 'door':
        yield* c.goto(g.x, g.z, { tol: 0.8 })
        yield* c.wait(0.2)
        break
      case 'objective': {
        // The boss shutter. Open (the last lesson opens it), walk in to the
        // Master; shut, stand at it and ask it open.
        const door = m.doors.find(d => Math.hypot(d.x - g.x, d.z - g.z) < 3)
        if (door && door.open > 0.9 && m.boss) {
          yield* c.goto(m.boss.x, m.boss.z, { tol: 6, patience: 12 })
          yield* c.wait(0.3)
          break
        }
        yield* c.goto(g.x, g.z, { tol: 2.2 })
        c.face(g.x, g.z, 1.2)
        c.press('interact')
        yield* c.wait(1)
        break
      }
      default:
        throw new BotStuck(`unknown goal ${g.kind}`)
    }
    yield
  }
}
