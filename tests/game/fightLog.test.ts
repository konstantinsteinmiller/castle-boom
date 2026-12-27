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
import { SKILLED_AT, STAT_COLUMNS, counts, csvHead, evaluate, judge, parseCsv, toCsv, type FightRow } from '@/game/dev/fightStats'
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
const world = (): { w: FightWorld; e: Foe } => {
  const e: Foe = { state: 'alert', attack: '', hp: 1000, maxHp: 1000, awake: true, bossId: 'scrapper', kind: 'boss', boss: true }
  const w = {
    setup: { sector: 'scrapyard', enemyLevel: 2 }, boss: e, enemies: [e], combat: { hp: 100, maxHp: 100, dead: false, iframes: 0 },
    stats: baseStats(), input: { device: 'mouse' }, finale: null
  } as unknown as FightWorld
  return { w, e }
}
let rows: FightRow[] = []
const make = (): FightLog => new FightLog(r => rows.push(r), () => new Date(2026, 11, 27, 16, 5, 9))
const run = (l: FightLog, w: FightWorld, s: number): void => { for (let t = 0; t < s - 1e-6; t += DT) l.step(w, DT) }

beforeEach(() => { rows = []; localStorage.clear(); hud.phase = 'play'; flow.modal = '' })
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
  }, 60000)
})

describe('the first boss', () => {
  it.each([[1, 11], [2, 14], [2, 20]])('takes about twelve perfect full charges from the Flux at his door (%s chips, a buster of %s)', async (chips, buster) => {
    const m = await Mission.create(setupFromQuest(tutorialQuest(), null), createInput())
    m.enter()
    m.stats.busterDmg = buster
    m.stats.chargeDmgMul = 1 + 0.12 * (chips - 1)
    const p = m as unknown as { boss: { maxHp: number; hp: number }; startBoss(): void }
    p.startBoss()
    expect(p.boss.hp).toBe(p.boss.maxHp)
    const shots = p.boss.maxHp / (buster * m.stats.chargeDmgMul * chargeMul(2, true, false, m.stats.critMul))
    expect(shots).toBeGreaterThan(11)
    expect(shots).toBeLessThan(13)
    m.dispose()
  }, 60000)
})
