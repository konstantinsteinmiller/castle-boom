// @vitest-environment jsdom
// The sculpted Crimson, Flux, Steel Hound, Icebreaker Brute, Arc Spider, Lodestone Golem, Burrow Wyrm, Puffer Matriarch, Glitch Stalker, Saw Gyro, Sentinel Prototype, Warden, Bulwark and Glow Stalker (tools/blender), full and light:
// inside their budgets with the outline, on the very bones the game poses, no
// broken vertex, no two surfaces in one plane, the drawn one's size, and on the
// floor in every move that stands on it: no boot or paw in it, none over it.
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { BufferAttribute, BufferGeometry, Matrix4, Vector3, type Mesh, type SkinnedMesh } from 'three'
import { buildSculptedRig, parseSculpt } from '@/game/models/sculpted'
import { carve } from '@/game/models/carve'
import { PYLON_R, PYLON_TOP, SpiderVolt } from '@/game/fx/spiderVolt'
import { buildRival, easeRival, newRivalPose, poseRival, type RivalPose } from '@/game/models/rival'
import { animateHeroHop, animateHeroIdle, animateHeroVictory, animateHeroWalk, buildHero } from '@/game/models/hero'
import { cycleLen, GAIT, HERO_GAIT, JOG_BOB, JOG_GAIT, newMotion } from '@/game/models/motion'
import { buildSteelHound, newHoundPose, poseSteelHound, type HoundPose } from '@/game/models/miniBoss/steelHound'
import { buildIcebreakerBrute, BRUTE_STRIDE, newBrutePose, poseIcebreakerBrute, type BrutePose } from '@/game/models/miniBoss/icebreakerBrute'
import { ICEBREAKER_BRUTE } from '@/game/sim/miniBoss/icebreakerBrute'
import { ARC_SPIDER } from '@/game/sim/miniBoss/arcSpider'
import { buildArcSpider, newSpiderPose, poseArcSpider, spiderCadence, spiderPace, tripodOf, type SpiderPose } from '@/game/models/miniBoss/arcSpider'
import { buildLodestoneGolem, LODE_SCALE, LODE_STRIDE, lodePace, newLodePose, poseLodestoneGolem, type LodePose } from '@/game/models/miniBoss/lodestoneGolem'
import { LODESTONE_GOLEM } from '@/game/sim/miniBoss/lodestoneGolem'
import { buildBurrowWyrm, newWyrmPose, poseBurrowWyrm, wyrmSegR, WYRM_GAP, WYRM_NECK, WYRM_SEGS, type WyrmPose } from '@/game/models/miniBoss/burrowWyrm'
import { BURROW_WYRM, BURROW_WYRM_AI, type WyrmMem } from '@/game/sim/miniBoss/burrowWyrm'
import { buildMatriarchMine, buildPufferMatriarch, MATRIARCH_R, MATRIARCH_SCALE, MATRIARCH_SPINE_TIP, newPufferPose, posePufferMatriarch, type PufferPose } from '@/game/models/miniBoss/pufferMatriarch'
import { PUFFER_MATRIARCH, type PufferMem } from '@/game/sim/miniBoss/pufferMatriarch'
import { buildGlitchStalker, newStalkerPose, poseGlitchStalker, rollStalker, twinStalker, type StalkerPose } from '@/game/models/miniBoss/glitchStalker'
import { buildSawGyro, newGyroPose, poseSawGyro, type GyroPose } from '@/game/models/miniBoss/sawGyro'
import { SAW_GYRO } from '@/game/sim/miniBoss/sawGyro'
import { GLITCH_STALKER } from '@/game/sim/miniBoss/glitchStalker'
import { SENTINEL_LINK, STALKER_WHEEL } from '@/game/models/figureBones'
import { COG_R, buildSentinelPrototype, newSentinelPose, poseSentinel, type SentinelPose } from '@/game/models/miniBoss/sentinelPrototype'
import { SENTINEL_PROTOTYPE } from '@/game/sim/miniBoss/sentinelPrototype'
import { BASE_COLORS, buildEnemyRig, poseStalker, poseTrooper, poseWarden, type WardenAct } from '@/game/models/enemies'
import { paintStalker } from '@/game/models/stalkerPaint'
import { plantFeet } from '@/game/models/plantFeet'
import { ENEMY_WEAK } from '@/game/data/weakspots'
import type { Enemy, World } from '@/game/sim/world'
import type { Rig } from '@/game/models/kit'
import { STEEL_HOUND } from '@/game/sim/miniBoss/steelHound'
import { coplanarPairs } from './coplanar'

const read = (file: string) => {
  const f = readFileSync([`src/assets/models/figures/${file}`, `src/assets/models/review/figures/${file}`].find(existsSync)!)
  return parseSculpt(f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) as ArrayBuffer)
}
const rival = (o: Partial<RivalPose>) => (r: Rig): void => poseRival(r, { ...newRivalPose(), time: 1.3, ...o })
const hound = (o: Partial<HoundPose>) => (r: Rig): void => poseSteelHound(r, { ...newHoundPose(), time: 1.3, ...o })
const brute = (o: Partial<BrutePose>) => (r: Rig): void => poseIcebreakerBrute(r, { ...newBrutePose(), time: 1.3, ...o })
const spider = (o: Partial<SpiderPose>) => (r: Rig): void => poseArcSpider(r, { ...newSpiderPose(), time: 1.3, ...o })
const golem = (o: Partial<LodePose>) => (r: Rig): void => poseLodestoneGolem(r, { ...newLodePose(), time: 1.3, ...o })
const gyro = (o: Partial<GyroPose>) => (r: Rig): void => poseSawGyro(r, { ...newGyroPose(), time: 1.3, ...o })
const sentinel = (o: Partial<SentinelPose>) => (r: Rig): void => poseSentinel(r, { ...newSentinelPose(), time: 1.3, ...o })
const warden = (o: Partial<WardenAct & { open: number; charge: number; walk: number; turn: number; phase: number }>) => (r: Rig): void => {
  const { open = 0, charge = 0, walk: go = 0, turn = 0, phase = 0 } = o
  poseWarden(r, open, charge, 1.3, Object.assign(newMotion(1), { walk: go, fwd: 1, side: 0, turn, phase }), { rear: 0, slam: 0, sac: 0, kick: 0, ...o })
}
const night = (o: { flare?: number; lunge?: number; walk?: number; phase?: number; time?: number } = {}) => (r: Rig): void => {
  const { flare = 0, lunge = 0, walk: go = 0, phase = 0, time = 1.3 } = o
  poseStalker(r, flare, lunge, time, Object.assign(newMotion(1), { walk: go, fwd: 1, side: 0, turn: 0, phase }))
}
/** As `syncEnemyVisual` does it: the trooper's pose, then its boots flat. */
const bulwark = (o: { guard?: number; aim?: number; walk?: number; phase?: number; hit?: number; block?: boolean; calm?: number } = {}) => (r: Rig): void => {
  const { guard = 1, aim = 0, walk: go = 0, phase = 0, hit = 99, block = false, calm = 1 } = o
  poseTrooper(r, guard, aim, 1.3, go, Object.assign(newMotion(1), { walk: go, fwd: 1, side: 0, turn: 0, phase, calm, hitT: 1.3 - hit, hitK: 1, hitBlock: block }))
  plantFeet(r, 1, 0)
}
const stalker = (o: Partial<StalkerPose>) => (r: Rig): void => poseGlitchStalker(r, { ...newStalkerPose(), time: 1.3, ...o })
/** Its head up by `rear` and nose down by `pitch`, its body on the floor behind it. */
const wyrm = (rear: number, pitch: number, o: Partial<WyrmPose> = {}) => (r: Rig): void => {
  const p = { ...newWyrmPose(), time: 1.3, ...o }
  Object.assign(p.head, { y: 0.5 + rear, rx: pitch })
  p.segs.forEach((s, i) => Object.assign(s, { y: wyrmSegR(i) * 0.94, z: -(WYRM_NECK + i * WYRM_GAP) }))
  poseBurrowWyrm(r, p)
}
const walk = (g: typeof HERO_GAIT, bob: number, phase: number) => (r: Rig): void => animateHeroWalk(r, Object.assign(newMotion(1), { walk: 1, fwd: 1, side: 0, phase }), 1.3, g, bob)
const steps = [0, 0.8, 1.6, 2.4, 3.2, 4, 4.8, 5.6]

const FIGURES = [
  ['the Crimson', 'crimson.bin', 15000, buildRival, {
    idle: rival({}), 'a held charge': rival({ aim: 1, charge: 1 }), guard: rival({ guard: 1 }), crouch: rival({ crouch: 1 }), dash: rival({ dash: 1 }), triumph: rival({ triumph: 1 }),
    ...Object.fromEntries(steps.map(p => [`run ${p}`, rival({ run: 1, phase: p })]))
  }],
  ['Flux', 'flux.bin', 20000, () => buildHero(), {
    idle: (r: Rig) => animateHeroIdle(r, 1.3), victory: (r: Rig) => animateHeroVictory(r, 1.3), 'before a hop': (r: Rig) => animateHeroHop(r, 1, 0, 1.3),
    ...Object.fromEntries(steps.flatMap(p => [[`walk ${p}`, walk(HERO_GAIT, 1, p)], [`jog ${p}`, walk(JOG_GAIT, JOG_BOB, p)]]))
  }],
  ['the Steel Hound', 'steelHound.bin', 15000, () => buildSteelHound(), {
    idle: hound({}), crouch: hound({ crouch: 1 }), inhale: hound({ inhale: 1 }), breath: hound({ breath: 1 }), howl: hound({ howl: 1 }), dying: hound({ dying: 1 }), 'braking': hound({ brake: 1 }), reeling: hound({ daze: 1 }), stalking: hound({ run: 0.3, side: 1, phase: 1 }),
    ...Object.fromEntries(steps.map(p => [`run ${p}`, hound({ run: 1, phase: p })]))
  }],
  ['the Icebreaker Brute', 'icebreakerBrute.bin', 20000, () => buildIcebreakerBrute(), {
    idle: brute({}), raise: brute({ raise: 1, heat: 2.4 }), slam: brute({ slam: 1 }), lift: brute({ lift: 1 }), hurl: brute({ lift: 1, hurl: 1 }), shield: brute({ shield: 1 }), dying: brute({ dying: 1 }), 'half a step': brute({ walk: 0.2, phase: 1 }),
    ...Object.fromEntries(steps.flatMap(p => [[`walk ${p}`, brute({ walk: 1, phase: p })], [`shield walk ${p}`, brute({ walk: 0.5, shield: 1, phase: p })]]))
  }],
  ['the Ice Golem', 'iceGolem.bin', 20000, () => buildEnemyRig('iceGolem'), {
    idle: brute({}), raise: brute({ raise: 1, heat: 2.4 }), slam: brute({ slam: 1 }), lift: brute({ lift: 1 }), hurl: brute({ lift: 1, hurl: 1 }), shield: brute({ shield: 1 }), inhale: brute({ inhale: 1 }), breath: brute({ breath: 1 }), dying: brute({ dying: 1 }),
    ...Object.fromEntries(steps.map(p => [`walk ${p}`, brute({ walk: 1, phase: p })]))
  }],
  ['the Arc Spider', 'arcSpider.bin', 20000, () => buildArcSpider(), {
    idle: spider({}), rear: spider({ rear: 1, heat: 2.4 }), crouch: spider({ crouch: 1 }), spit: spider({ spit: 1, crouch: 0.4 }), drum: spider({ drum: 1 }), 'half reared': spider({ rear: 0.5 }), dying: spider({ dying: 1 }), 'half dead': spider({ dying: 0.5 }),
    ...Object.fromEntries(steps.flatMap(p => [[`walk ${p}`, spider({ run: 1, phase: p, step: p, vx: 4.2 })], [`dash ${p}`, spider({ run: 1, dash: 1, phase: p, step: p, vz: 13 })], [`turn ${p}`, spider({ step: p, turn: 3 })]]))
  }],
  ['the Lodestone Golem', 'lodestoneGolem.bin', 20000, () => buildLodestoneGolem(), {
    idle: golem({}), pull: golem({ pull: 1, drag: 1, heat: 2.2 }), heave: golem({ heave: 1, heat: 2.4 }), 'half a heave': golem({ heave: 0.5, pull: 0.4 }), slam: golem({ slam: 1 }), 'slam, past its mark': golem({ slam: 1.2 }), 'into the slam': golem({ heave: 0.5, slam: 0.5 }),
    wind: golem({ wind: 1 }), throw: golem({ throw: 1 }), asleep: golem({ sleep: 1 }), dying: golem({ dying: 1 }), 'half dead': golem({ dying: 0.5 }),
    ...Object.fromEntries(steps.flatMap(p => [[`walk ${p}`, golem({ walk: 1, step: p, vz: 2.2 })], [`round him ${p}`, golem({ walk: 1, step: p, vx: 2.2 })], [`turn ${p}`, golem({ step: p, turn: 2.2 })]]))
  }],
  ['the Burrow Wyrm', 'burrowWyrm.bin', 20000, () => buildBurrowWyrm(), {
    idle: wyrm(1, 0.1), spit: wyrm(1.75, -0.4, { jaw: 1, heat: 2.4 }), 'after the spit': wyrm(0.8, 0.2, { jaw: 0.3 }), 'head to the sky': wyrm(2.4, -1.3), dazed: wyrm(0.35, 0.55)
  }],
  // (she hangs in the air: what she lies and rolls on is looked at below)
  ['the Puffer Matriarch', 'pufferMatriarch.bin', 20000, () => buildPufferMatriarch(), {}],
  ['the Glitch Stalker', 'glitchStalker.bin', 20000, () => buildGlitchStalker(), {
    idle: stalker({}), crouch: stalker({ blink: 1, glitch: 1 }), split: stalker({ split: 1 }), grid: stalker({ grid: 1 }), slash: stalker({ slash: 1 }), aim: stalker({ aim: 1 }), 'on its ring': stalker({ glide: 1, steer: 1.57, bank: 1 }), 'rolling back': stalker({ glide: 0.8, ram: -1 }), ramming: stalker({ glide: 1, ram: 1 }), 'half dead': stalker({ dying: 0.5 }), dying: stalker({ dying: 1, glitch: 1 }),
    ...Object.fromEntries(steps.map(p => [`skating ${p}`, stalker({ glide: 1, wheel: p, steer: p / 3 - 0.9 })]))
  }],
  ['the Saw Gyro', 'sawGyro.bin', 20000, () => buildSawGyro(), {
    idle: gyro({}), 'spun up': gyro({ spinUp: 1, heat: 2.4 }), squat: gyro({ flare: 1 }), 'half a squat': gyro({ flare: 0.5, spinA: 2 }), rush: gyro({ rush: 1 }), dying: gyro({ dying: 1, dizzy: 1 }),
    ...Object.fromEntries(steps.map(p => [`dizzy ${p}`, gyro({ dizzy: 1, time: p, spinA: p, sawA: p * 1.6 })]))
  }],
  ['the Sentinel Prototype', 'sentinelPrototype.bin', 20000, () => buildSentinelPrototype(), {
    idle: sentinel({}), mortar: sentinel({ mortar: 1 }), 'a volley': sentinel({ mortar: 1, kick: 1 }), charge: sentinel({ charge: 1, turret: 1 }), beam: sentinel({ beam: 1, turret: -1 }), dying: sentinel({ dying: 1 }), 'half dead': sentinel({ dying: 0.5 }),
    ...Object.fromEntries(steps.map(p => [`rolling ${p}`, sentinel({ roll: p, skid: p / 3 })]))
  }],
  ['the Warden', 'warden.bin', 5000, () => buildEnemyRig('warden'), {
    idle: warden({}), open: warden({ open: 1 }), aiming: warden({ charge: 1 }), firing: warden({ kick: 1 }), rearing: warden({ rear: 1 }), 'half reared': warden({ rear: 0.5 }), slamming: warden({ slam: 1 }), brooding: warden({ sac: 1, open: 1 }),
    ...Object.fromEntries(steps.flatMap(p => [[`walk ${p}`, warden({ walk: 1, phase: p })], [`turn ${p}`, warden({ walk: 0.6, turn: 1.4, phase: p })]]))
  }],
  ['the Bulwark', 'bulwark.bin', 5000, () => buildEnemyRig('bulwark'), {
    guard: bulwark(), 'shield down': bulwark({ guard: 0 }), aiming: bulwark({ guard: 0, aim: 1 }), 'aiming in a fight': bulwark({ guard: 0, aim: 1, calm: 0 }), hit: bulwark({ guard: 0, hit: 0.06 }), blocked: bulwark({ hit: 0.06, block: true }),
    ...Object.fromEntries(steps.map(p => [`walk ${p}`, bulwark({ walk: 1, phase: p })]))
  }],
  ['the Glow Stalker', 'stalker.bin', 5000, () => buildEnemyRig('stalker'), {
    idle: night(), whining: night({ flare: 1 }), 'half a whine': night({ flare: 0.5 }), lunge: night({ flare: 1, lunge: 1 }),
    ...Object.fromEntries(steps.map(p => [`rolling ${p}`, night({ walk: 1, phase: p })]))
  }]
] as const

describe.each(FIGURES.flatMap(([n, f, max, drawn, moves]) => [[n, read(f), max, drawn, moves], [`${n}, light`, read(`lite/${f}`), max < 9000 ? max / 2 : 9000, drawn, moves]] as const))('%s', (_, d, budget, drawn, moves) => {
  it('stays inside its triangle budget, the outline included', () => {
    expect(d.tris.toon + d.tris.glow + d.tris.hull).toBeLessThanOrEqual(budget)
  })

  it('was made for the bones the game poses, each where it is at rest', () => {
    const was = drawn()
    const now = buildSculptedRig(d)
    expect(now.height).toBeCloseTo(was.height, 1)
    for (const r of [was, now]) r.root.updateMatrixWorld(true)
    const own = d.bones.map(b => b[0])
    for (const name in was.bones) {
      // (the Sentinel Prototype's two cogs: it has five wheels a side; its pod hangs higher, its treads stand a little wider)
      if (/^cog/.test(name)) continue
      expect(own).toContain(name)
      if (/^(mortar|tread)/.test(name)) continue
      // (the Saw Gyro's petals: five stand round the neck where the drawn one has three)
      if (/^petal/.test(name)) continue
      expect(now.bones[name]!.getWorldPosition(new Vector3()).distanceTo(was.bones[name]!.getWorldPosition(new Vector3())), name).toBeLessThan(1e-3)
    }
    // …and the file's own places are the loader's
    now.root.scale.setScalar(1)
    now.root.updateMatrixWorld(true)
    const side = d.extra.mirror ? -1 : 1
    for (const [name, x, y, z] of d.bones) {
      // (the Glow Stalker's wind-up key turns by itself, a pose never sees it: `extra.spin`)
      if (name === 'key') continue
      expect(now.bones[name]!.getWorldPosition(new Vector3()).distanceTo(new Vector3(x * side, y, z)), name).toBeLessThan(1e-3)
    }
  })

  it('has no broken vertex', () => {
    for (const g of [d.body, d.hull]) {
      const { position: p, normal: n, skinIndex: s } = g.attributes as Record<string, BufferAttribute>
      let bad = 0
      for (let i = 0; i < p!.count; i++) if (![p!.getX(i), p!.getY(i), p!.getZ(i)].every(Number.isFinite) || Math.abs(Math.hypot(n!.getX(i), n!.getY(i), n!.getZ(i)) - 1) > 0.05 || s!.getX(i) >= d.bones.length) bad++
      expect(bad).toBe(0)
    }
  })

  it('has no two surfaces fighting for one plane', () => {
    const idx = d.body.index!.array
    let o = 0
    const parts = d.parts.map(([, n]) => {
      const g = new BufferGeometry()
      g.setAttribute('position', d.body.attributes.position!)
      g.setIndex(new BufferAttribute(idx.slice(o, o += n * 3), 1))
      return g
    })
    expect([...new Set(coplanarPairs(parts, 0.002).map(q => `${d.parts[q.a]![0]} / ${d.parts[q.b]![0]}`))]).toEqual([])
  })

  it('stands on the floor in every move that does, neither in it nor over it', () => {
    const r = buildSculptedRig(d)
    const mesh = r.mesh as SkinnedMesh
    const n = mesh.geometry.attributes.position!.count
    const v = new Vector3()
    const off: string[] = []
    for (const [name, pose] of Object.entries(moves)) {
      pose(r)
      r.root.updateMatrixWorld(true)
      mesh.skeleton.update()
      let low = Infinity
      for (let i = 0; i < n; i++) low = Math.min(low, mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).y)
      // (a run leaves the floor for a moment)
      if (low < -0.035 || low > (/run|jog/.test(name) ? 0.12 : 0.035)) off.push(`${name}: ${low.toFixed(3)}`)
    }
    expect(off).toEqual([])
  })
})

describe('the Crimson flows from pose to pose', () => {
  it('gets to every pose he is given, his mane last, and takes a cut at once', () => {
    const r = buildSculptedRig(read('crimson.bin'))
    rival({})(r)
    easeRival(r, 0)
    const from = { arm: r.bones.shoulderR!.quaternion.clone(), mane: r.bones.tail3!.quaternion.clone() }
    const left: Record<string, number> = {}
    const aim = rival({ aim: 1, dash: 1 })
    aim(r)
    const to = { arm: r.bones.shoulderR!.quaternion.clone(), mane: r.bones.tail3!.quaternion.clone() }
    for (let i = 0; i < 90; i++) {
      aim(r)
      easeRival(r, 1 / 60)
      if (i === 5) for (const [k, b] of [['arm', 'shoulderR'], ['mane', 'tail3']] as const) left[k] = r.bones[b]!.quaternion.angleTo(to[k]) / from[k].angleTo(to[k])
    }
    expect(left.arm).toBeLessThan(left.mane!)
    for (const [k, b] of [['arm', 'shoulderR'], ['mane', 'tail3']] as const) expect(r.bones[b]!.quaternion.angleTo(to[k])).toBeLessThan(0.01)
    rival({})(r)
    easeRival(r, 1)
    expect(r.bones.shoulderR!.quaternion.angleTo(from.arm)).toBeLessThan(0.01)
  })
})

describe.each(['steelHound.bin', 'lite/steelHound.bin'])('the Steel Hound\'s weak spot, %s', (f) => {
  it('lies on the glowing furnace along its back, as it stands and as it runs', () => {
    const r = buildSculptedRig(read(f))
    const mesh = r.mesh as SkinnedMesh
    const { up, fwd, r: ball } = STEEL_HOUND.def.weak
    const v = new Vector3()
    for (const o of [{}, { run: 1, phase: 1 }, { inhale: 1 }, { breath: 1 }]) {
      hound(o)(r)
      r.root.updateMatrixWorld(true)
      mesh.skeleton.update()
      let inside = 0
      for (let i = 0; i < mesh.geometry.attributes.position!.count; i++) {
        mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld)
        if (Math.hypot(v.x, v.y - up, v.z - fwd) < ball) inside++
      }
      expect(inside, JSON.stringify(o)).toBeGreaterThan(100)
    }
  })
})

describe.each(['icebreakerBrute.bin', 'lite/icebreakerBrute.bin'])('the Icebreaker Brute, %s', (f) => {
  it('throws the very boulder it lifts, and its shield breaks into all of its slabs', () => {
    const d = read(f)
    const r = buildSculptedRig(d)
    const count = (g: { attributes: Record<string, { count: number }> }): number => (g.attributes.position?.count ?? 0) / 3
    const of = (re: RegExp): number => d.parts.filter(p => re.test(p[0])).reduce((s, p) => s + p[1], 0)
    const rock = carve(r, 'boulder', [/^(boulder|lump|boulderice)/])!
    expect(count(rock[0]!.toon) + count(rock[0]!.glow)).toBe(of(/^(boulder|lump)/))
    const slabs = carve(r, 'shield', [0, 1, 2, 3, 4].map(k => new RegExp(`^slab${k}$`)).concat(/^(boss|bossriv|flake|grip)$/))!
    expect(slabs.reduce((s, c) => s + count(c.toon) + count(c.glow), 0)).toBe(of(/^(slab|boss|flake|grip)/))
    // (Every one inked, and none lying in the middle of another)
    for (const c of slabs) expect(count(c.hull)).toBeGreaterThan(0)
    for (const a of slabs) for (const b of slabs) if (a !== b) expect(a.at.distanceTo(b.at)).toBeGreaterThan(0.05)
    // One drawn in code has no pieces by name: a stone and shards stand in
    expect(carve(buildIcebreakerBrute(), 'shield', [/slab/])).toBeNull()
  })

  const at = (r: Rig, name: string): Vector3 => r.bones[name]!.getWorldPosition(new Vector3())
  const skin = (r: Rig): Vector3[] => {
    r.root.updateMatrixWorld(true)
    const mesh = r.mesh as SkinnedMesh
    mesh.skeleton.update()
    return Array.from({ length: mesh.geometry.attributes.position!.count }, (_, i) => mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld))
  }

  it('wears its weak spot, the frost core, on its back', () => {
    const { up, fwd, r: ball } = ICEBREAKER_BRUTE.def.weak
    const r = buildSculptedRig(read(f))
    for (const o of [{}, { walk: 1, phase: 1 }]) {
      brute(o)(r)
      expect(skin(r).filter(v => Math.hypot(v.x, v.y - up, v.z - fwd) < ball).length, JSON.stringify(o)).toBeGreaterThan(40)
    }
  })

  it('slides neither boot over the floor as it walks', () => {
    const r = buildSculptedRig(read(f))
    // One stand of the left boot: what it goes back is what the body goes on
    const z = [0.4, 1.4, 2.4].map((phase) => {
      brute({ walk: 1, phase })(r)
      r.root.updateMatrixWorld(true)
      return at(r, 'ankleL').z + phase / BRUTE_STRIDE
    })
    for (const q of z) expect(Math.abs(q - z[0]!)).toBeLessThan(0.02)
  })

  it('keeps its fists behind the shield', () => {
    const d = read(f)
    const r = buildSculptedRig(d)
    brute({ shield: 1 })(r)
    const v = skin(r)
    const bone = (i: number): string => d.bones[d.body.attributes.skinIndex!.getX(i)]![0]
    // (in the shield's own frame: the front of its slab is well before them)
    const own = (p: Vector3): Vector3 => r.bones.shield!.worldToLocal(p.clone())
    const fists = v.filter((_, i) => /^elbow/.test(bone(i))).map(p => own(p).z)
    expect(Math.max(...fists)).toBeLessThan(0.05)
  })
})

describe.each(['arcSpider.bin', 'lite/arcSpider.bin'])('the Arc Spider, %s', (f) => {
  const pairs = ([-1, 1] as const).flatMap(s => [0, 1, 2].map(i => [s, i] as const))
  const foot = (r: Rig, s: number, i: number): Vector3 => r.bones[`foot${i}${s < 0 ? 'L' : 'R'}`]!.getWorldPosition(new Vector3())

  it('slides no foot that stands: sideways round the room, forward, turning, at a dash', () => {
    const r = buildSculptedRig(read(f))
    for (const [vx, vz, turn] of [[4.2, 0, 0], [-3, 1, 0], [0, 13, 0], [0, 0, 3], [3, 0, 1.5]] as const) {
      const pace = spiderPace({ vx, vz, turn })
      const rate = pace * spiderCadence(pace)
      for (const [s, i] of pairs) {
        // One stand of this leg, from just after it lands to just before it lifts
        const at = [0.1, 0.5, 0.9].map((u) => {
          const step = Math.PI * (u + 0.5) + tripodOf(i, s) * Math.PI
          const t = (u - 0.5) * Math.PI / rate
          r.root.position.set(0, 0, 0)
          spider({ run: 1, step, vx, vz, turn })(r)
          // Where the body is by then: along its way, in the bearing it has
          const yaw = turn * t
          const c = Math.cos(yaw / 2)
          const n = Math.sin(yaw / 2)
          r.root.position.set((vx * c + vz * n) * t, 0, (vz * c - vx * n) * t)
          r.root.rotation.y = yaw
          r.root.updateMatrixWorld(true)
          return foot(r, s, i)
        })
        for (const q of at) expect(Math.hypot(q.x - at[1]!.x, q.z - at[1]!.z), `${vx} ${vz} ${turn}: ${i} ${s}`).toBeLessThan(0.05)
      }
    }
  })

  it('stands on its last four feet, reared up, the other two pairs in the air', () => {
    const r = buildSculptedRig(read(f))
    spider({ rear: 1 })(r)
    r.root.updateMatrixWorld(true)
    for (const s of [-1, 1]) {
      for (const i of [1, 2]) expect(Math.abs(foot(r, s, i).y)).toBeLessThan(0.05)
      for (const i of [0, 3]) expect(foot(r, s, i).y).toBeGreaterThan(1.2)
    }
  })

  it('makes its pylons of its own coil: stood on the floor, in their drawn column, the lens on top', () => {
    const v = new SpiderVolt(buildSculptedRig(read(f)))
    expect(v.pylons).toHaveLength(3)
    const [toon, glow, hull] = v.pylons[0]!.children as Mesh[]
    for (const m of [toon!, glow!]) m.geometry.computeBoundingBox()
    const [a, b] = [toon!.geometry.boundingBox!, glow!.geometry.boundingBox!]
    expect(a.min.y).toBeGreaterThan(-0.01)
    expect(a.min.y).toBeLessThan(0.03)
    expect(Math.max(a.max.y, b.max.y)).toBeLessThanOrEqual(PYLON_TOP)
    expect(b.max.y).toBeGreaterThan(PYLON_TOP - 0.2)
    expect(Math.max(-a.min.x, a.max.x, -a.min.z, a.max.z)).toBeLessThanOrEqual(PYLON_R + 0.01)
    for (const m of [toon!, glow!, hull!]) for (const n of m.geometry.attributes.position!.array) expect(Number.isFinite(n)).toBe(true)
    // Cut out of the rig's own copy: the spider keeps its coil and its colours
    expect(v.pylons.every(p => (p.children[0] as Mesh).geometry === toon!.geometry)).toBe(true)
  })

  it('wears its weak spot, the lens, at the end of its coil', () => {
    const { up, fwd, r: ball } = ARC_SPIDER.def.weak
    const d = read(f)
    const r = buildSculptedRig(d)
    const mesh = r.mesh as SkinnedMesh
    const lens = d.parts.findIndex(p => /^lens/.test(p[0]))
    const from = d.parts.slice(0, lens).reduce((n, p) => n + p[1] * 3, 0)
    for (const o of [{}, { run: 1, vx: 4, step: 1 }]) {
      spider(o)(r)
      r.root.updateMatrixWorld(true)
      mesh.skeleton.update()
      const v = new Vector3()
      let inside = 0
      const n = d.parts[lens]![1] * 3
      for (let i = 0; i < n; i++) {
        mesh.getVertexPosition(d.body.index!.getX(from + i), v).applyMatrix4(mesh.matrixWorld)
        if (Math.hypot(v.x, v.y - up, v.z - fwd) < ball) inside++
      }
      expect(inside / n, JSON.stringify(o)).toBeGreaterThan(0.6)
    }
  })
})

describe.each(['lodestoneGolem.bin', 'lite/lodestoneGolem.bin'])('the Lodestone Golem, %s', (f) => {
  it('slides neither foot over the floor: forward, back, sideways round him, turning', () => {
    const r = buildSculptedRig(read(f))
    for (const [vx, vz, turn] of [[0, 2.2, 0], [0, -2.2, 0], [2.2, 0, 0], [-2, 1, 0], [0, 0, 2.2], [1.8, 0, 0.6]] as const) {
      const rate = lodePace({ vx, vz, turn }) * LODE_STRIDE
      for (const [t, tri] of [['L', 0], ['R', 1]] as const) {
        const at = [0.05, 0.4, 0.75].map((u) => {
          const time = (u - 0.5) * Math.PI / rate
          r.root.position.set(0, 0, 0)
          golem({ walk: 1, step: Math.PI * (u + 0.5 - tri), vx, vz, turn })(r)
          const yaw = turn * time
          const c = Math.cos(yaw / 2)
          const n = Math.sin(yaw / 2)
          r.root.position.set((vx * c + vz * n) * time, 0, (vz * c - vx * n) * time)
          r.root.rotation.y = yaw
          r.root.updateMatrixWorld(true)
          return r.bones[`ankle${t}`]!.getWorldPosition(new Vector3())
        })
        r.root.rotation.y = 0
        for (const q of at) expect(Math.hypot(q.x - at[1]!.x, q.z - at[1]!.z), `${vx} ${vz} ${turn} ${t}`).toBeLessThan(0.05)
      }
    }
  })

  it('wears its weak spot, the core, in the socket on its back', () => {
    const { up, fwd, r: ball } = LODESTONE_GOLEM.def.weak
    const d = read(f)
    const r = buildSculptedRig(d)
    const mesh = r.mesh as SkinnedMesh
    const core = d.parts.findIndex(p => /^core/.test(p[0]))
    const from = d.parts.slice(0, core).reduce((n, p) => n + p[1] * 3, 0)
    const n = d.parts[core]![1] * 3
    for (const o of [{}, { walk: 1, vx: 2.2, step: 1 }]) {
      golem(o)(r)
      r.root.updateMatrixWorld(true)
      mesh.skeleton.update()
      const v = new Vector3()
      let inside = 0
      for (let i = 0; i < n; i++) {
        mesh.getVertexPosition(d.body.index!.getX(from + i), v).applyMatrix4(mesh.matrixWorld)
        if (Math.hypot(v.x, v.y - up, v.z - fwd) < ball) inside++
      }
      expect(inside / n, JSON.stringify(o)).toBeGreaterThan(0.8)
    }
  })

  it('takes its scrap wherever the fight puts it', () => {
    const d = read(f)
    const r = buildSculptedRig(d)
    const p = { ...newLodePose(), time: 1.3 }
    p.scrap[2] = { x: 1, y: 2.5, z: 4, s: 1.25, spin: 1 }
    poseLodestoneGolem(r, p)
    r.root.updateMatrixWorld(true)
    expect(r.bones.scrap2!.getWorldPosition(new Vector3()).distanceTo(new Vector3(1, 2.5, 4).multiplyScalar(LODE_SCALE))).toBeLessThan(1e-3)
    // Each on a bone of its own: a thrown one takes nothing else along
    for (let k = 0; k < 6; k++) expect(d.parts.filter(q => new RegExp(`^(rock|cog|boss|nut|nutin|bolthead|shank|plate|plateriv|pipe|pipein)${k || ''}(\\.|$)`).test(q[0])).length).toBeGreaterThan(0)
  })
})

describe.each(['burrowWyrm.bin', 'lite/burrowWyrm.bin'])('the Burrow Wyrm, %s', (f) => {
  /** The lowest point of it (every vertex, each by its one bone). */
  const low = (r: Rig, d: ReturnType<typeof read>): number => {
    r.root.updateMatrixWorld(true)
    const { position, skinIndex } = d.body.attributes as Record<string, BufferAttribute>
    const sk = (r.mesh as SkinnedMesh).skeleton
    const m = sk.bones.map((b, i) => new Matrix4().multiplyMatrices(b.matrixWorld, sk.boneInverses[i]!).elements)
    let y = Infinity
    for (let i = 0; i < position!.count; i++) {
      const q = m[skinIndex!.getX(i)]!
      y = Math.min(y, q[1]! * position!.getX(i) + q[5]! * position!.getY(i) + q[9]! * position!.getZ(i) + q[13]!)
    }
    return y
  }

  it('drops its jaw for the spit, its hooks swing out with it and clear the drill', () => {
    const r = buildSculptedRig(read(f))
    const at = (bone: string, p: Vector3): Vector3 => r.bones[bone]!.localToWorld(p)
    const pose = (jaw: number): [Vector3, Vector3, Vector3] => {
      wyrm(1, 0, { jaw })(r)
      r.root.updateMatrixWorld(true)
      return [at('jaw', new Vector3(0, -0.2, 0.8)), at('jawL', new Vector3(0, 0, 0.7)), at('jawR', new Vector3(0, 0, 0.7))]
    }
    const [chin, l, rr] = pose(0)
    const [chin1, l1, r1] = pose(1)
    expect(chin1.y).toBeLessThan(chin.y - 0.35)
    expect(l1.x).toBeLessThan(l.x - 0.3)
    expect(r1.x).toBeGreaterThan(rr.x + 0.3)
  })

  it('thrashes on the floor as it dies, never through it', () => {
    const d = read(f)
    const r = buildSculptedRig(d)
    const none = (): void => {}
    const w = { fx: { orbBurst: none, emit: none, sparks: none }, shake: none } as unknown as World
    for (const rear of [0, 1, 2.4]) {
      const m = BURROW_WYRM_AI.init({ x: 0, z: 0 } as Enemy, w, {} as never) as WyrmMem
      Object.assign(m, { depth: 0, rear, path: Array.from({ length: 60 }, (_, k) => [0, 0, -k * 0.15]).flat() })
      const e = { x: 0, z: 0, yaw: 0, floor: 0, state: 'dead', deathT: 0, rig: r, root: r.root } as unknown as Enemy
      for (let i = 0; i < 90; i++) {
        e.deathT = i / 60
        BURROW_WYRM_AI.dying!(w, e, m, 1 / 60)
        BURROW_WYRM_AI.pose(e, m, i / 60, 1 / 60)
        if (i % 3 === 0) expect(low(r, d), `from ${rear}, ${e.deathT.toFixed(2)} s`).toBeGreaterThan(-0.05)
      }
    }
  })

  it('has its eyes where its weak spot is', () => {
    const { up, fwd, r: ball } = BURROW_WYRM.def.weak
    const d = read(f)
    const r = buildSculptedRig(d)
    wyrm(1, 0)(r)
    r.root.updateMatrixWorld(true)
    const mesh = r.mesh as SkinnedMesh
    mesh.skeleton.update()
    const v = new Vector3()
    let o = 0
    for (const [name, n] of d.parts) {
      if (/^eye/.test(name)) {
        let near = Infinity
        for (let i = o; i < o + n * 3; i++) {
          mesh.getVertexPosition(d.body.index!.getX(i), v).applyMatrix4(mesh.matrixWorld)
          near = Math.min(near, Math.hypot(v.x, v.y - up, v.z - fwd))
        }
        expect(near, name).toBeLessThan(ball)
      }
      o += n * 3
    }
  })

  it('has its hoops, its core and a fin on every segment', () => {
    const d = read(f)
    for (let i = 0; i < WYRM_SEGS; i++) for (const q of ['band', 'cuff', 'core', 'fin']) expect(d.parts.some(p => p[0].startsWith(`${q}${i}`)), `${q}${i}`).toBe(true)
  })
})

describe.each(['pufferMatriarch.bin', 'lite/pufferMatriarch.bin'])('the Puffer Matriarch, %s', (f) => {
  const verts = (r: Rig, d: ReturnType<typeof read>, each: (name: string, v: Vector3) => void): void => {
    r.root.updateMatrixWorld(true)
    const mesh = r.mesh as SkinnedMesh
    mesh.skeleton.update()
    const v = new Vector3()
    let o = 0
    for (const [name, n] of d.parts) {
      for (const i of new Set(d.body.index!.array.slice(o, o + n * 3))) each(name, mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld))
      o += n * 3
    }
  }

  it('rolls and lies on the floor, crown and spines pressed in, never through it', () => {
    const d = read(f)
    const r = buildSculptedRig(d)
    const none = (): void => {}
    const w = { fx: { orbBurst: none, emit: none, sparks: none }, shake: none } as unknown as World
    const low = (): number => { let y = Infinity; verts(r, d, (name, v) => { if (!/^e\d/.test(name)) y = Math.min(y, v.y) }); return y }
    // (at the bottom of a hop, whichever way up)
    const up = MATRIARCH_R * 1.5 * MATRIARCH_SCALE
    for (let roll = 0; roll < Math.PI * 2; roll += 0.3) {
      posePufferMatriarch(r, { ...newPufferPose(), swell: 1, roll, time: 1.3, up })
      r.root.position.y = up
      expect(low(), `rolled ${roll.toFixed(1)}`).toBeGreaterThan(-0.38)
    }
    const m = PUFFER_MATRIARCH.behaviour.init({ x: 0, z: 0 } as Enemy, w, {} as never) as PufferMem
    const e = { x: 0, z: 0, y: 1.55, yaw: 0, floor: 0, state: 'dead', deathT: 0, rig: r, root: r.root } as unknown as Enemy
    for (let i = 0; i < 85; i++) {
      e.deathT = i / 60
      PUFFER_MATRIARCH.behaviour.dying!(w, e, m, 1 / 60)
      r.root.position.y = e.y
      PUFFER_MATRIARCH.behaviour.pose(e, m, i / 60, 1 / 60)
    }
    expect(low(), 'as she lies there').toBeGreaterThan(-0.12)
  })

  it('has her lamp where her weak spot is', () => {
    const { up, fwd, r: ball } = PUFFER_MATRIARCH.def.weak
    const d = read(f)
    const r = buildSculptedRig(d)
    posePufferMatriarch(r, newPufferPose())
    const at = new Vector3()
    let n = 0
    verts(r, d, (name, v) => { if (/^lamp(\.|$)/.test(name)) { at.add(v); n++ } })
    expect(n).toBeGreaterThan(8)
    expect(at.divideScalar(n).distanceTo(new Vector3(0, up, fwd))).toBeLessThan(ball)
  })

  it('lets go her own little ones: whole, ink and all, on bones of their own, as large as the mines they are', () => {
    const d = read(f)
    const her = buildSculptedRig(d)
    const mine = buildMatriarchMine(her)
    expect(Object.keys(mine.bones).sort()).toEqual(['body', 'finL', 'finR', 'tail'])
    const k = d.bones.findIndex(b => b[0] === 'esc0')
    const own = (g: typeof d.body): number => { let n = 0; for (let i = 0; i < g.index!.count; i++) if (g.attributes.skinIndex!.getX(g.index!.getX(i)) === k) n++; return n }
    expect(mine.mesh.geometry.index!.count).toBe(own(d.body))
    expect(mine.outline!.geometry.index!.count).toBe(own(d.hull))
    // Its middle is its bone's, its tail behind it on the tail's bone, its fins on theirs
    const { position: p, skinIndex: s } = mine.mesh.geometry.attributes as Record<string, BufferAttribute>
    const mid = [0, 1, 2, 3].map(() => new Vector3())
    const n = [0, 0, 0, 0]
    for (let i = 0; i < p!.count; i++) { mid[s!.getX(i)]!.add(new Vector3().fromBufferAttribute(p!, i)); n[s!.getX(i)]!++ }
    mid.forEach((v, i) => v.divideScalar(n[i]!))
    expect(mid[0]!.length()).toBeLessThan(0.12)
    expect(mid[1]!.x).toBeLessThan(-0.18)
    expect(mid[2]!.x).toBeGreaterThan(0.18)
    expect(mid[3]!.z).toBeLessThan(-0.2)
    // (Cut once, however many she lets go)
    expect(buildMatriarchMine(her).mesh.geometry).toBe(mine.mesh.geometry)
    expect(0.22 * (mine.root.userData.grown as number)).toBeCloseTo(0.36, 5)
    expect(buildMatriarchMine(buildPufferMatriarch()).root.userData.grown).toBeUndefined()
  })

  it('puckers and opens her lips clear of her face, her spines out with the swell', () => {
    const d = read(f)
    const r = buildSculptedRig(d)
    const far = (o: Partial<PufferPose>): { lips: number; spine: number } => {
      posePufferMatriarch(r, { ...newPufferPose(), ...o })
      const k = { lips: 0, spine: 0 }
      verts(r, d, (name, v) => {
        if (/^lips/.test(name)) k.lips = Math.max(k.lips, v.z)
        if (/^spine/.test(name)) k.spine = Math.max(k.spine, v.length())
      })
      return k
    }
    const rest = far({})
    expect(far({ pucker: 1 }).lips).toBeGreaterThan(rest.lips + 0.15)
    expect(far({ swell: 1 }).spine).toBeCloseTo(MATRIARCH_SPINE_TIP * 1.5 * MATRIARCH_SCALE, 1)
  })
})

describe.each(['glitchStalker.bin', 'lite/glitchStalker.bin'])('the Glitch Stalker, %s', (f) => {
  const skin = (r: Rig): { v: Vector3; bone: string }[] => {
    r.root.updateMatrixWorld(true)
    const mesh = r.mesh as SkinnedMesh
    mesh.skeleton.update()
    const { position: p, skinIndex: s } = mesh.geometry.attributes as Record<string, BufferAttribute>
    return Array.from({ length: p!.count }, (_, i) => ({ v: mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld), bone: mesh.skeleton.bones[s!.getX(i)]!.name }))
  }
  const tip = (r: Rig, t: string): Vector3 => skin(r).filter(q => q.bone === `fore${t}`).reduce((a, b) => (b.v.distanceTo(r.bones[`arm${t}`]!.getWorldPosition(new Vector3())) > a.v.distanceTo(r.bones[`arm${t}`]!.getWorldPosition(new Vector3())) ? b : a)).v

  it('has its weak spot on its visor', () => {
    const { up, fwd, r: ball } = GLITCH_STALKER.def.weak
    const r = buildSculptedRig(read(f))
    for (const o of [{}, { glide: 1, steer: 1.4 }, { split: 1 }]) {
      stalker(o)(r)
      const visor = skin(r).filter(q => q.bone === 'visor').map(q => Math.hypot(q.v.x, q.v.y - up, q.v.z - fwd))
      expect(visor.filter(d => d < ball).length / visor.length, JSON.stringify(o)).toBeGreaterThan(0.5)
    }
  })

  it('flings its blades wide for the split, crosses them for the blink, raises them for the grid', () => {
    const r = buildSculptedRig(read(f))
    const wide = (o: Partial<StalkerPose>): [number, number] => { stalker(o)(r); return [tip(r, 'L').x, tip(r, 'R').x] }
    const [l0, r0] = wide({})
    expect(l0).toBeLessThan(-0.4)
    expect(r0).toBeGreaterThan(0.4)
    const [l1, r1] = wide({ split: 1 })
    expect(r1 - l1).toBeGreaterThan(r0 - l0 + 0.8)
    const [l2, r2] = wide({ blink: 1 })
    expect(l2).toBeGreaterThan(0)
    expect(r2).toBeLessThan(0)
    stalker({ grid: 1 })(r)
    expect(Math.min(tip(r, 'L').y, tip(r, 'R').y)).toBeGreaterThan(2.3)
  })

  it('keeps its hips on the axle and its waist between them and the chest, however it crouches or leans', () => {
    const r = buildSculptedRig(read(f))
    for (const o of [{}, { blink: 1 }, { glide: 1, steer: 1.5 }, { grid: 1 }, { dying: 1 }, { slash: 1 }]) {
      stalker(o)(r)
      r.root.updateMatrixWorld(true)
      const at = (n: string): Vector3 => r.bones[n]!.getWorldPosition(new Vector3())
      expect(at('hips').distanceTo(at('wheel')), JSON.stringify(o)).toBeLessThan(1e-6)
      const top = at('hips').y + 0.6
      expect(at('waist0').y).toBeGreaterThan(top - 0.12)
      expect(Math.hypot(at('waist1').x, at('waist1').z)).toBeLessThan(0.3)
      // Never so low that its plates come out through the tyre
      for (const q of skin(r)) if (/^waist|^body$/.test(q.bone) && Math.abs(q.v.x) < 0.08) expect(q.v.y, `${JSON.stringify(o)} ${q.bone}`).toBeGreaterThan(0.8)
    }
  })

  it('rolls its wheel the way it goes, as far as it goes, without ever swinging round', () => {
    const p = newStalkerPose()
    // Round him, a little in and out: the wheel stands across and stays there
    let most = 0
    for (let i = 0; i < 240; i++) {
      const was = p.steer
      rollStalker(p, 3.8 / 60, (3.8 / 60) * 0.25 * Math.sin(i / 9), 0, 1 / 60)
      if (i > 60) most = Math.max(most, Math.abs(p.steer - was))
    }
    expect(Math.abs(p.steer)).toBeCloseTo(Math.PI / 2, 0)
    expect(most).toBeLessThan(0.03)
    // Straight ahead a metre, then back: it turns as far as the floor passes under it
    const q = newStalkerPose()
    for (let i = 0; i < 60; i++) rollStalker(q, 0, 1 / 60, 0, 1 / 60)
    expect(q.wheel).toBeCloseTo(1 / STALKER_WHEEL, 5)
    for (let i = 0; i < 60; i++) rollStalker(q, 0, -1 / 60, 0, 1 / 60)
    expect(q.wheel).toBeCloseTo(0, 5)
    expect(q.steer).toBeCloseTo(0, 5)
  })

  it('has decoys that are itself, with light of their own and a pose of their own', () => {
    const r = buildSculptedRig(read(f))
    const { rig, mats } = twinStalker(r)
    expect(rig.mesh.geometry).toBe(r.mesh.geometry)
    expect(rig.mesh.material).toEqual(mats)
    expect(rig.outline).toBeNull()
    stalker({ grid: 1 })(r)
    const up = tip(r, 'R').y
    stalker({})(rig)
    expect(tip(r, 'R').y).toBeCloseTo(up, 5)
    expect(tip(rig, 'R').y).toBeLessThan(1)
    // …posed the same, it is the same
    stalker({ grid: 1 })(rig)
    expect(tip(rig, 'R').distanceTo(tip(r, 'R'))).toBeLessThan(1e-6)
  })
})

describe.each(['sawGyro.bin', 'lite/sawGyro.bin'])('the Saw Gyro, %s', (f) => {
  const S = 1.1
  /** Every corner of it by bone, as it is posed, in its body's own metres. */
  const skin = (r: Rig, bone: RegExp): Vector3[] => {
    r.root.updateMatrixWorld(true)
    const mesh = r.mesh as SkinnedMesh
    mesh.skeleton.update()
    const { position: p, skinIndex: s } = mesh.geometry.attributes as Record<string, BufferAttribute>
    const out: Vector3[] = []
    for (let i = 0; i < p!.count; i++) if (bone.test(mesh.skeleton.bones[s!.getX(i)]!.name)) out.push(r.bones.body!.worldToLocal(mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld)))
    return out
  }
  const round = (v: Vector3): number => Math.hypot(v.x, v.z)

  it('has its weak spot on its core, dizzy or not', () => {
    const { up, r: ball } = SAW_GYRO.def.weak
    const r = buildSculptedRig(read(f))
    for (const time of [0.2, 0.6, 1, 1.4]) {
      gyro({ dizzy: 1, time })(r)
      r.root.updateMatrixWorld(true)
      const c = r.bones.core!.getWorldPosition(new Vector3())
      expect(Math.hypot(c.x, c.y - up, c.z)).toBeLessThan(ball)
    }
  })

  it('shuts its petals over the core, clear of it and its gimbal, and lays it bare when dizzy', () => {
    const r = buildSculptedRig(read(f))
    const petals = (o: Partial<GyroPose>): { near: number; top: number; mouth: number } => {
      gyro(o)(r)
      const v = skin(r, /^petal/)
      const tips = [0, 1, 2, 3, 4].map(k => skin(r, new RegExp(`^petal${k}$`)).reduce((a, b) => (b.y > a.y ? b : a)))
      return { near: Math.min(...v.map(q => Math.hypot(q.x, q.y - 1.52, q.z))), top: Math.max(...v.map(q => q.y)), mouth: Math.min(...tips.map(round)) }
    }
    const rings = Math.max(...(gyro({})(r), skin(r, /^gimbal/)).map(q => Math.hypot(q.x, q.y - 1.52, q.z)))
    for (const time of [0.1, 0.33, 0.7]) expect(petals({ spinUp: 1, time }).near).toBeGreaterThan(rings)
    expect(petals({}).mouth).toBeLessThan(0.08)
    const open = petals({ dizzy: 1 })
    expect(open.mouth).toBeGreaterThan(0.45)
    expect(open.near).toBeGreaterThan(0.24 * 1.18)
  })

  it('whirls under its face, not through it: the belt and the eye look at Flux', () => {
    const r = buildSculptedRig(read(f))
    gyro({})(r)
    const eye = skin(r, /^eye$/)
    for (const a of [0.4, 1.7, 3.3]) {
      gyro({ spinA: a, sawA: a * 1.6 })(r)
      const now = skin(r, /^eye$/)
      expect(now.every((v, i) => v.distanceTo(eye[i]!) < 1e-4)).toBe(true)
      // What sticks out of the hull passes below the lip under the eye
      const lip = Math.min(...skin(r, /^body$/).map(v => v.y))
      for (const v of skin(r, /^spin$/)) if (round(v) > 0.872) expect(v.y).toBeLessThan(lip + 0.012)
    }
  })

  it('turns its saw ring clear of hull and cone, flared too', () => {
    const r = buildSculptedRig(read(f))
    for (const flare of [0, 1]) {
      gyro({ flare })(r)
      const saw = skin(r, /^skirt$/)
      const [lo, hi] = [Math.min(...saw.map(v => v.y)), Math.max(...saw.map(v => v.y))]
      expect(skin(r, /^spin$/).filter(v => v.y > lo + 0.002 && v.y < hi - 0.002 && round(v) > 0.6)).toEqual([])
      // …its teeth where the ricochet's hit is, and no ring of air inside it
      expect(Math.max(...saw.map(round)) * S).toBeGreaterThan(SAW_GYRO.def.radius)
      expect(Math.min(...saw.map(round))).toBeLessThan(0.8)
    }
  })

  it('squats into its collar, not into the floor', () => {
    const r = buildSculptedRig(read(f))
    const low = (o: Partial<GyroPose>): [number, number] => {
      gyro(o)(r)
      const y = (b: RegExp): number => Math.min(...skin(r, b).map(v => r.bones.body!.localToWorld(v.clone()).y))
      return [y(/^tip$/), y(/^spin$/)]
    }
    const [t0, c0] = low({})
    const [t1, c1] = low({ flare: 1 })
    expect(t1).toBeCloseTo(t0, 2)
    expect(c1).toBeLessThan(c0 - 0.1)
    expect(c1).toBeGreaterThan(0.05)
  })
})

describe.each(['sentinelPrototype.bin', 'lite/sentinelPrototype.bin'])('the Sentinel Prototype, %s', (f) => {
  const S = 1.1
  /** Every corner of it by bone, as it is posed, in the world but at scale 1. */
  const skin = (r: Rig, bone: RegExp): Vector3[] => {
    r.root.updateMatrixWorld(true)
    const mesh = r.mesh as SkinnedMesh
    mesh.skeleton.update()
    const { position: p, skinIndex: s } = mesh.geometry.attributes as Record<string, BufferAttribute>
    const out: Vector3[] = []
    for (let i = 0; i < p!.count; i++) if (bone.test(mesh.skeleton.bones[s!.getX(i)]!.name)) out.push(mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld).divideScalar(S))
    return out
  }

  it('has its weak spot on its eye, as it stands, aims and fires', () => {
    const { up, fwd, r: ball } = SENTINEL_PROTOTYPE.def.weak
    const r = buildSculptedRig(read(f))
    for (const o of [{}, { charge: 1 }, { beam: 1 }, { mortar: 1 }]) {
      sentinel(o)(r)
      const eye = skin(r, /^eye$/)
      const c = eye.reduce((a, v) => a.add(v), new Vector3()).multiplyScalar(S / eye.length)
      expect(Math.hypot(c.x, c.y - up, c.z - fwd), JSON.stringify(o)).toBeLessThan(ball * 0.85)
    }
  })

  it('runs on its treads: every link on by one is where the next one was, both ways', () => {
    const r = buildSculptedRig(read(f))
    const link = SENTINEL_LINK / COG_R
    const at = (roll: number, bone: RegExp): Vector3[] => (sentinel({ roll })(r), skin(r, bone))
    const same = (a: Vector3[], b: Vector3[]): number => Math.max(...a.map((v, i) => v.distanceTo(b[i]!)))
    // A whole link on, all of it looks as it did
    for (const b of [/^belt[FBR]L$/]) {
      expect(same(at(0.0001, b), at(link + 0.0001, b))).toBeLessThan(1e-3)
      expect(same(at(-0.3, b), at(-0.3 + 3 * link, b))).toBeLessThan(1e-3)
    }
    // On the floor they go back as it goes forwards, in front they go down
    const [was, now] = [at(0.05, /^beltBL$/), at(0.35, /^beltBL$/)]
    now.forEach((v, i) => expect(v.z - was[i]!.z).toBeCloseTo(-0.3 * COG_R, 4))
    const mid = (v: Vector3[]): number => v.reduce((s, q) => s + q.y, 0) / v.length
    expect(mid(at(0.35, /^beltFL$/))).toBeLessThan(mid(at(0.05, /^beltFL$/)))
    expect(mid(at(0.35, /^beltRL$/))).toBeGreaterThan(mid(at(0.05, /^beltRL$/)))
    // Turning on the spot, one goes forwards, the other back
    sentinel({ skid: 0.2 })(r)
    const [l, q] = [skin(r, /^beltBL$/), skin(r, /^beltBR$/)]
    expect(Math.max(...l.map(v => v.z))).toBeLessThan(0.72)
    expect(l.length).toBe(q.length)
    expect(r.bones.wheelL1!.quaternion.x).toBeGreaterThan(0)
    expect(r.bones.wheelR1!.quaternion.x).toBeLessThan(0)
  })

  it('swings its pod up clear of the turret, whichever way that looks', () => {
    const r = buildSculptedRig(read(f))
    for (const mortar of [0, 0.25, 0.5, 0.75, 1]) {
      for (const turret of [0, 0.6, 1.2, -1.2]) {
        sentinel({ mortar, turret })(r)
        // (its aerial aside: a wire)
        const head = Math.max(...skin(r, /^turret$/).filter(v => v.z < -0.1 && Math.abs(v.x) < 0.34).map(v => v.y).filter(y => y < 1.99))
        const pod = Math.min(...skin(r, /^mortar$/).filter(v => v.z > -0.42).map(v => v.y), 9)
        expect(pod, `${mortar} ${turret}`).toBeGreaterThan(head)
      }
    }
  })

  it('looks out over its turret with all four tubes at rest, and up with them to fire', () => {
    const r = buildSculptedRig(read(f))
    const way = (mortar: number): Vector3 => (sentinel({ mortar })(r), r.root.updateMatrixWorld(true), new Vector3(0, 1, 0).transformDirection(r.bones.mortar!.matrixWorld))
    expect(way(0).z).toBeGreaterThan(0.85)
    expect(way(1).y).toBeGreaterThan(0.95)
  })

  it('rocks over its tread guards, not into them', () => {
    const r = buildSculptedRig(read(f))
    const guard = Math.max(...(sentinel({})(r), skin(r, /^treadL$/)).filter(v => Math.abs(v.z) < 0.45).map(v => v.y))
    for (const o of [{}, { mortar: 1 }, { charge: 1 }, { mortar: 1, kick: 0.6 }]) {
      sentinel(o)(r)
      const over = skin(r, /^hull$/).filter(v => Math.abs(v.x) > 0.6 && v.z > -0.75)
      expect(Math.min(...over.map(v => v.y)), JSON.stringify(o)).toBeGreaterThan(guard)
    }
  })
})

describe.each(['bulwark.bin', 'lite/bulwark.bin'])('the Bulwark, %s', (f) => {
  const d = read(f)
  const bone = (i: number): string => d.bones[d.body.attributes.skinIndex!.getX(i)]![0]
  const skin = (r: Rig): Vector3[] => {
    r.root.updateMatrixWorld(true)
    const mesh = r.mesh as SkinnedMesh
    mesh.skeleton.update()
    return Array.from({ length: mesh.geometry.attributes.position!.count }, (_, i) => mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld))
  }

  it('wears its weak spot, the power pack, on its back', () => {
    const { up, fwd, r: ball } = ENEMY_WEAK.bulwark
    const r = buildSculptedRig(d)
    for (const o of [{}, { walk: 1, phase: 1 }, { guard: 0, aim: 1 }]) {
      bulwark(o)(r)
      expect(skin(r).filter(v => Math.hypot(v.x, v.y - up, v.z - fwd) < ball).length, JSON.stringify(o)).toBeGreaterThan(25)
    }
  })

  it('slides neither boot over the floor as it walks', () => {
    const r = buildSculptedRig(d)
    const len = cycleLen(GAIT.trooper!, GAIT.trooper!.A)
    // Each stands for half the cycle: what the boot goes back is what the body goes on
    for (const [foot, from] of [['footL', 0], ['footR', 24]] as const) {
      const at = Array.from({ length: 24 }, (_, i) => {
        const turn = (from + i) / 48
        bulwark({ walk: 1, phase: turn * Math.PI * 2 })(r)
        r.root.updateMatrixWorld(true)
        const p = r.bones[foot]!.getWorldPosition(new Vector3())
        expect(p.y).toBeLessThan(0.115)
        return p.z + turn * len
      })
      expect(Math.max(...at) - Math.min(...at)).toBeLessThan(0.01)
    }
  })

  it('holds the shield before it: clear of its body, its head over the rim, off the floor', () => {
    const r = buildSculptedRig(d)
    for (const o of [{}, { walk: 1, phase: 1.6 }, { walk: 1, phase: 4.8 }]) {
      bulwark(o)(r)
      const v = skin(r)
      const pane = r.bones.pane!
      const shield = v.filter((_, i) => bone(i) === 'pane')
      expect(Math.min(...shield.map(p => p.y))).toBeGreaterThan(0.2)
      // (in the shield's own frame, behind its back plate: chest, hips, head, legs)
      const front = v.filter((_, i) => /^(chest|hips|head|hip|knee)/.test(bone(i))).map(p => pane.worldToLocal(p.clone())).filter(p => Math.hypot(p.x, p.y) < 0.45)
      expect(Math.max(...front.map(p => p.z)), JSON.stringify(o)).toBeLessThan(-0.02)
    }
  })
})

describe.each(['stalker.bin', 'lite/stalker.bin'])('the Glow Stalker, %s', (f) => {
  const d = read(f)
  it('has its weak spot on its face, its eyes in it, as it looks about and as it whines', () => {
    const { up, fwd, r: ball } = ENEMY_WEAK.stalker
    const r = buildSculptedRig(d)
    const mesh = r.mesh as SkinnedMesh
    const eyes = new Set<number>()
    let at = 0
    for (const [name, n] of d.parts) {
      if (name.startsWith('eye:iris')) for (let i = at; i < at + n * 3; i++) eyes.add(d.body.index!.getX(i))
      at += n * 3
    }
    for (const o of [{}, { flare: 0.6 }, { walk: 1, phase: 2 }]) {
      night(o)(r)
      r.root.updateMatrixWorld(true)
      mesh.skeleton.update()
      const v = [...eyes].map(i => mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld))
      expect(v.length).toBeGreaterThan(20)
      // As a shot from the front meets them: before the spot, and over it
      expect(v.filter(p => Math.hypot(p.x, p.y - up) < ball + 0.05).length / v.length, JSON.stringify(o)).toBeGreaterThan(0.75)
      expect(Math.max(...v.map(p => p.z)) - fwd).toBeLessThan(ball + 0.16)
    }
  })

  it('only moves its ears and tail besides what the drawn one does', () => {
    const [was, now] = [buildEnemyRig('stalker'), buildSculptedRig(d)]
    for (const o of [{}, { flare: 1 }, { flare: 1, lunge: 1 }, { walk: 1, phase: 1 }]) {
      for (const r of [was, now]) night(o)(r)
      for (const name in was.bones) expect(now.bones[name]!.quaternion.angleTo(was.bones[name]!.quaternion), name).toBeLessThan(1e-3)
    }
    expect(now.bones.earL && now.bones.earR && now.bones.tail).toBeTruthy()
  })

  it('takes an elite\'s and an element\'s colours, and is left alone in its own', () => {
    const base = BASE_COLORS.stalker
    expect(paintStalker(d, base, base)).toBe(d)
    const c = paintStalker(d, { ...base, main: '#c02020', accent: '#ffd23a' }, base)
    const mean = (g: BufferGeometry, role: string): number[] => {
      const col = g.attributes.color!
      const sum = [0, 0, 0]
      let at = 0
      for (const [name, n] of d.parts) {
        if (name.startsWith(role)) for (let i = at; i < at + n * 3; i++) { const k = g.index!.getX(i); sum[0]! += col.getX(k); sum[1]! += col.getY(k); sum[2]! += col.getZ(k) }
        at += n * 3
      }
      return sum
    }
    const [red, was] = [mean(c.body, 'main:'), mean(d.body, 'main:')]
    expect(red[0]! / red[2]!).toBeGreaterThan(2)
    expect(was[0]! / was[2]!).toBeLessThan(1)
    expect(mean(c.body, 'accent:')[1]!).toBeGreaterThan(mean(c.body, 'accent:')[2]!)
    expect(mean(c.body, 'eye:')).toEqual(mean(d.body, 'eye:'))
  })
})
