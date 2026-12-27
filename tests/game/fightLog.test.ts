// @vitest-environment jsdom
// The boss-fight log (`game/dev/`): what it counts, its file, its verdict, and
// that a real mission feeds it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

vi.mock('@/game/audio/sfx', () => ({ sfx: () => {} }))
vi.mock('@/use/useAds', () => ({ showMidgameAd: async () => {} }))
vi.mock('@/use/useAdGate', () => ({ canShowInterstitial: () => false, markInterstitialShown: () => {} }))
vi.mock('@/use/useCrazyGames', () => ({ triggerHappytime: () => {} }))
vi.mock('@/game/engine/app', () => ({ app: { setMode: () => {}, setWanted: () => {} } }))
vi.mock('@/game/engine/renderer', async (orig) => {
  const f: unknown = new Proxy(function () {}, {
    get: (_t, k) => (k === Symbol.toPrimitive ? () => 1 : k === 'then' ? undefined : f), apply: () => f, set: () => true
  })
  return { ...(await orig<object>()), getRenderer: () => f, hasRenderer: () => false }
})
vi.mock('@/game/flow', async (orig) => ({ ...(await orig<typeof import('@/game/flow')>()), finishMission: async () => {}, retryFromSnapshot: async () => {} }))
vi.mock('@/game/state/profile', async (orig) => ({ ...(await orig<typeof import('@/game/state/profile')>()), writeSnapshot: () => {}, saveProfile: () => {} }))

import { FightLog, localIso, type FightWorld } from '@/game/dev/fightLog'
import { fightHook } from '@/game/dev/hook'
import { SKILLED_AT, STAT_COLUMNS, counts, csvHead, evaluate, judge, parseCsv, parseSamples, toCsv, type FightRow } from '@/game/dev/fightStats'
import { SAMPLE_COLUMNS, SAMPLE_S, samplesOf, type FightSample } from '@/game/dev/fightSample'
import { Foresight } from '@/game/sim/foresight'
import { baseStats, chargeMul } from '@/game/sim/stats'
import { hud } from '@/game/state/hud'
import { flow } from '@/game/flow'
import { Mission, setupFromQuest } from '@/game/sim/mission'
import { tutorialQuest } from '@/game/data/quests'
import { createInput } from '@/game/engine/input'
import { appendFights } from '../../tools/fights/plugin.mjs'

const ctx: unknown = new Proxy(function () {}, {
  get: (_t, k) => (k === 'width' || k === 'height' ? 1 : k === 'data' ? new Uint8ClampedArray(4 * 256 * 256) : k === Symbol.toPrimitive ? () => 0 : ctx),
  set: () => true,
  apply: () => ctx
})
;(globalThis as unknown as { Path2D: unknown }).Path2D = class { constructor() { return ctx as object } }
;(HTMLCanvasElement.prototype as unknown as { getContext: () => unknown }).getContext = () => ctx

const DT = 1 / 60
type Foe = { state: string; attack: string; hp: number; maxHp: number; awake: boolean; bossId: string; kind: string; boss: boolean }
const STATS = { def: { speed: 3, cooldown: 1, range: [5, 9], armor: 1 }, x: 6, z: 0, cd: 0, dmg: 14, phase2: false, teleDur: 0.8, room: 1 }
const world = (): { w: FightWorld; e: Foe } => {
  const e: Foe = { state: 'alert', attack: '', hp: 1000, maxHp: 1000, awake: true, bossId: 'scrapper', kind: 'boss', boss: true, ...STATS }
  const w = {
    setup: { sector: 'scrapyard', enemyLevel: 2 }, boss: e, enemies: [e], combat: { hp: 100, maxHp: 100, dead: false, iframes: 0 },
    stats: baseStats(), input: { device: 'mouse' }, finale: null
  } as unknown as FightWorld
  return { w, e }
}
let rows: FightRow[] = []
let samples: FightSample[] = []
const make = (): FightLog => new FightLog((r, s) => { rows.push(r); samples.push(...s) }, () => new Date(2026, 11, 27, 16, 5, 9))
const run = (l: FightLog, w: FightWorld, s: number): void => { for (let t = 0; t < s - 1e-6; t += DT) l.step(w, DT) }

beforeEach(() => { rows = []; samples = []; localStorage.clear(); hud.phase = 'play'; flow.modal = '' })
afterEach(() => { fightHook.log = null })

/** One attack: wound up, struck (`meanwhile`), over. */
const strike = (l: FightLog, w: FightWorld, e: Foe, meanwhile: () => void = () => {}, attack = 'charge'): void => {
  e.attack = attack
  e.state = 'tele'; run(l, w, 0.5)
  e.state = 'act'; run(l, w, 0.2); meanwhile(); run(l, w, 0.2)
  e.state = 'recover'; run(l, w, 2)
  e.state = 'engage'; run(l, w, 0.2)
}

describe('what it counts', () => {
  it('a fight from the entrance’s end to the fall, on the clock of play alone', () => {
    const { w, e } = world()
    const l = make()
    run(l, w, 2)
    e.state = 'engage'
    run(l, w, 5)
    flow.modal = 'defeat' as typeof flow.modal
    run(l, w, 30)
    flow.modal = ''
    hud.phase = 'dead'
    run(l, w, 30)
    hud.phase = 'play'
    e.hp = 400
    run(l, w, 5)
    l.ally(e, 100)
    e.hp = 300
    run(l, w, DT)
    e.hp = -50
    e.state = 'dead'
    run(l, w, DT)
    expect(rows).toHaveLength(1)
    const r = rows[0]!
    expect(r.result).toBe('won')
    expect(r.duration_s).toBeCloseTo(10, 0)
    // 1000 less the Crimson's 100, no overkill
    expect(r.damage_dealt).toBe(900)
    expect(r.dps).toBeCloseTo(90, 0)
    expect(r.started_at).toMatch(/^2026-12-27T16:05:09[+-]\d\d:\d\d$/)
    expect(Date.parse(r.started_at)).toBe(new Date(2026, 11, 27, 16, 5, 9).getTime())
  })

  it('dodges, blocks, parries, hits and perfect shots', () => {
    const { w, e } = world()
    const l = make()
    e.state = 'engage'
    l.shot('perfect') // before the fight: not counted
    run(l, w, 0.1)
    strike(l, w, e)
    strike(l, w, e)
    strike(l, w, e, () => { l.hit('block', e); l.hit('block', e) })
    strike(l, w, e, () => l.hit('parry', e))
    strike(l, w, e, () => { l.hit('block', e); l.hit('hit', e); w.combat.hp = 70 })
    // A brood let out strikes nobody; another machine's shot is none of the boss's attacks
    strike(l, w, e, () => {}, 'brood')
    strike(l, w, e, () => l.hit('hit', { kind: 'scrapling' }))
    l.shot('perfect'); l.shot('perfect'); l.shot('charged'); l.shot('quick'); l.shot('special'); l.slide(); l.gel()
    e.state = 'dead'; e.hp = 0
    run(l, w, DT)
    expect(rows[0]).toMatchObject({
      dodges: 3, blocks: 3, parries: 1, hits_taken: 2, attacks_blocked: 1, attacks_parried: 1, attacks_hit: 1, damage_taken: 30,
      perfect_shots: 2, charged_shots: 1, quick_shots: 1, specials: 1, slides: 1, gels: 1, cheats: 'no'
    })
  })

  it('a knock-out goes on while the boss keeps its damage; whole again it is a new fight', () => {
    const { w, e } = world()
    const l = make()
    e.state = 'engage'
    run(l, w, 3)
    e.hp = 500
    run(l, w, 1)
    w.combat.dead = true; w.combat.hp = 0
    run(l, w, 1)
    w.combat.dead = false; w.combat.hp = 100
    run(l, w, 2)
    expect(rows).toHaveLength(0)
    e.hp = 1000
    run(l, w, 3)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ result: 'lost', downs: 1, boss_hp_end: 0.5, damage_taken: 100 })
    l.end(w)
    expect(rows[1]).toMatchObject({ result: 'left', downs: 0 })
  })

  it('marks a cheat’s kill', () => {
    const { w, e } = world()
    const l = make()
    e.state = 'engage'
    run(l, w, 6)
    e.hp -= 1e6
    e.state = 'dead'
    run(l, w, DT)
    expect(rows[0]!.cheats).toBe('yes')
    expect(counts(rows[0]!)).toBe(false)
  })
})

const row = (o: Partial<FightRow> = {}): FightRow => ({
  started_at: '2026-12-27T16:05:09+01:00', boss: 'scrapper', kind: 'boss', sector: 'scrapyard', level: 2, result: 'won', duration_s: 60, dodges: 9, blocks: 1, parries: 1, dps: 30,
  perfect_shots: 15, charged_shots: 5, quick_shots: 10, specials: 0, slides: 8, hits_taken: 1, damage_dealt: 1800, damage_taken: 20, attacks_blocked: 1, attacks_parried: 1, attacks_hit: 1,
  downs: 0, gels: 0, boss_max_hp: 1800, boss_hp_start: 1, boss_hp_end: 0, player_level: 2, player_max_hp: 100, possible_dps: 38, device: 'mouse', cheats: 'no', version: '1', ...o
})

describe('the boss, sampled', () => {
  const fight = (): { w: FightWorld; e: Foe; l: FightLog } => {
    const { w, e } = world()
    Object.assign(w, { player: { x: 0, z: 0 } })
    e.state = 'engage'
    return { w, e, l: make() }
  }
  const fall = (l: FightLog, w: FightWorld, e: Foe): void => { e.hp = 0; e.state = 'dead'; run(l, w, DT) }

  it('at the start, every five seconds of play, at half health and at the end', () => {
    const { w, e, l } = fight()
    run(l, w, 12)
    flow.modal = 'defeat' as typeof flow.modal
    run(l, w, 20)
    flow.modal = ''
    e.hp = 450
    Object.assign(e, { phase2: true })
    run(l, w, 1)
    fall(l, w, e)
    expect(samples.map(s => s.at)).toEqual(['start', 'beat', 'beat', 'half', 'end'])
    expect(samples.map(s => Math.round(s.t_s))).toEqual([0, SAMPLE_S, 2 * SAMPLE_S, 12, 13])
    expect(samples.map(s => s.phase)).toEqual([1, 1, 1, 2, 2])
    expect(samples.map(s => s.boss_hp)).toEqual([1000, 1000, 1000, 450, 0])
    expect(samplesOf(samples, rows[0]!)).toHaveLength(5)
    expect(samples.reduce((n, s) => n + s.damage_dealt, 0)).toBe(rows[0]!.damage_dealt)
  })

  it('its pace, reach and aim are those of the live score', () => {
    const { w, e, l } = fight()
    const fs = new Foresight([95, 95, 95, 95])
    Object.assign(w, { foresight: fs })
    Object.assign(e, { pace: { speed: 3, cooldown: 1, pause: 0.8, band: 0.7 }, def: { speed: 3.6, cooldown: 0.8, range: [5, 9], armor: 1 } })
    run(l, w, 1)
    strike(l, w, e)
    Object.assign(e, { cd: 0.72 })
    run(l, w, 3)
    fall(l, w, e)
    expect(samples[1]).toMatchObject({
      skill: 95, pause_base_s: 1, pause_mul: 0.8, pause_s: 0.8, speed_base: 3, speed_mul: 1.2, speed: 3.6, last_pause_s: 0.72, warning_s: 0.8,
      keeps_from: 3.5, keeps_to: 6.3, distance_mul: 0.7, distance: 6, damage: 14, leads: 'yes', learns: 'yes', attack: 'charge', attacks: 1
    })
  })

  it('the Grand Master has no body of its own to read: its health and pace all the same', () => {
    const { w } = world()
    const parts = [{ hp: 500, max: 500 }, { hp: 500, max: 500 }]
    Object.assign(w, { boss: { dmg: 40 }, enemies: [], finale: { state: 'fight', parts }, foresight: new Foresight([95, 95, 95, 95]) })
    const l = make()
    run(l, w, 6)
    parts[0]!.hp = 0
    parts[1]!.hp = 0
    ;(w.finale as { state: string }).state = 'dying'
    run(l, w, DT)
    expect(samples[1]).toMatchObject({ boss: 'grandMaster', boss_hp: 1000, damage: 40, pause_mul: 0.8, pause_s: '', speed: '', keeps_from: '', distance: '', leads: 'yes' })
    expect(samples[samples.length - 1]).toMatchObject({ at: 'end', boss_hp: 0, phase: 2 })
  })

  it('reads back what the server wrote, unknown numbers as unknown', () => {
    const { w, e, l } = fight()
    run(l, w, 6)
    fall(l, w, e)
    const dir = mkdtempSync(join(tmpdir(), 'fights-'))
    try {
      const file = join(dir, 's.csv')
      appendFights(file, samples)
      // Sent once more by a page that never saw the answer
      appendFights(file, samples)
      const text = readFileSync(file, 'utf8')
      expect(text.split('\n')[0]!.split(',')).toEqual(SAMPLE_COLUMNS.map(c => c[0]))
      const back = parseSamples(text)
      expect(back).toEqual(samples)
      expect(back[0]!.skill).toBe('')
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})

describe('its file', () => {
  it('reads back what it writes, commas and quotes too', () => {
    const r = row({ device: 'a, "b"' })
    expect(parseCsv(`${csvHead()}\n${toCsv(r)}\n`)).toEqual([r])
    expect(parseCsv('')).toEqual([])
  })

  it('the server appends under the head line, and an older file gains new columns', () => {
    const dir = mkdtempSync(join(tmpdir(), 'fights-'))
    try {
      const file = join(dir, 'f.csv')
      const { version, ...old } = row()
      appendFights(file, [old])
      appendFights(file, [row({ boss: 'blazeMaster' }), row({ boss: '=1+1' })])
      const text = readFileSync(file, 'utf8')
      expect(text.trim().split('\n')).toHaveLength(4)
      expect(text.split('\n')[0]!.split(',')).toEqual(STAT_COLUMNS.map(c => c[0]))
      const back = parseCsv(text)
      expect(back.map(r => r.boss)).toEqual(['scrapper', 'blazeMaster', "'=1+1"])
      expect(back.map(r => r.version)).toEqual(['', version, version])
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('keeps the local time and its offset', () => {
    const d = new Date(2026, 5, 3, 4, 5, 6)
    expect(Date.parse(localIso(d))).toBe(d.getTime())
  })
})

describe('skilled or not', () => {
  const clumsy = row({ dodges: 2, attacks_hit: 9, attacks_parried: 0, damage_taken: 180, downs: 1, perfect_shots: 1, charged_shots: 12, dps: 8 })
  it('tells a good fight from a poor one', () => {
    expect(evaluate(row()).skilled).toBe(true)
    expect(evaluate(clumsy).score).toBeLessThan(40)
    expect(evaluate(clumsy).skilled).toBe(false)
  })
  it('better gear alone does not raise it', () => {
    expect(evaluate(row({ dps: 300, possible_dps: 380 })).score).toBe(evaluate(row()).score)
  })
  it('a lost fight is no proof of skill', () => {
    expect(evaluate(row({ result: 'lost' })).score).toBeLessThan(SKILLED_AT)
  })
  it('judges the latest ten, and says when they are too few', () => {
    const at = (n: number): string => new Date(2026, 0, 1 + n).toISOString()
    const l = [...Array.from({ length: 10 }, (_, i) => ({ ...clumsy, started_at: at(i) })), ...Array.from({ length: 10 }, (_, i) => row({ started_at: at(20 + i) }))]
    expect(judge(l)).toMatchObject({ fights: 10, skilled: true, sure: true })
    expect(judge([row(), row({ cheats: 'yes' })])).toMatchObject({ fights: 1, sure: false })
    expect(judge([])).toBeNull()
  })
})

describe('a real mission', () => {
  it('feeds it: the entrance, shots, a parry, a hit, a slide, the fall', async () => {
    const m = await Mission.create(setupFromQuest(tutorialQuest(), null), createInput())
    fightHook.log = make()
    m.enter()
    hud.phase = 'play'
    const p = m as unknown as { boss: { state: string; hp: number; maxHp: number; x: number; z: number; def: { aimY: number }; y: number }; startBoss(): void; fireCharged(l: number, perfect: boolean): void; firePellet(): void }
    const b = p.boss
    m.player.x = b.x + 6
    m.player.z = b.z
    p.startBoss()
    const go = (s: number): void => { for (let t = 0; t < s; t += DT) { flow.modal = ''; m.combat.hp = m.combat.maxHp; m.update(DT, true) } }
    for (let i = 0; i < 20 && b.state === 'alert'; i++) go(0.5)
    go(1.5)
    p.fireCharged(2, true)
    p.fireCharged(2, false)
    p.firePellet()
    m.combat.iframes = 0
    m.hitPlayer(b as never, 5, { blockable: true, fromX: b.x, fromZ: b.z, kind: 'melee' })
    go(1)
    m.system.damageEnemy(b as never, b.maxHp * 1.5, { crit: false, charge: 2, fromX: m.player.x, fromZ: m.player.z, x: b.x, y: 1, z: b.z, color: '#fff' })
    go(0.5)
    m.dispose()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ boss: 'scrapper', sector: 'scrapyard', result: 'won', perfect_shots: 1, charged_shots: 1, quick_shots: 1, cheats: 'no' })
    expect(rows[0]!.hits_taken).toBeGreaterThan(0)
    expect(rows[0]!.damage_dealt).toBe(rows[0]!.boss_max_hp)
    // …and the boss's own numbers, with the pace of the live score
    expect(samples[0]).toMatchObject({ at: 'start', boss: 'scrapper', pause_base_s: 1, speed_base: 2.4 })
    expect(samples[samples.length - 1]).toMatchObject({ at: 'end', boss_hp: 0 })
    for (const s of samples) {
      expect(s.pause_s as number).toBeCloseTo((s.pause_base_s as number) * (s.pause_mul as number), 1)
      expect(s.distance as number).toBeGreaterThan(0)
    }
  }, 60000)
})

describe('the first boss', () => {
  it.each([[1, 11], [2, 14], [2, 20]])('takes about fourteen perfect full charges from the Flux at his door (%s chips, a buster of %s)', async (chips, buster) => {
    const m = await Mission.create(setupFromQuest(tutorialQuest(), null), createInput())
    m.enter()
    m.stats.busterDmg = buster
    m.stats.chargeDmgMul = 1 + 0.12 * (chips - 1)
    const p = m as unknown as { boss: { maxHp: number; hp: number }; startBoss(): void }
    p.startBoss()
    expect(p.boss.hp).toBe(p.boss.maxHp)
    const shots = p.boss.maxHp / (buster * m.stats.chargeDmgMul * chargeMul(2, true, false, m.stats.critMul))
    expect(shots).toBeGreaterThan(13.2)
    expect(shots).toBeLessThan(15.6)
    m.dispose()
  }, 60000)
})
