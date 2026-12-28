<template lang="pug">
  div.lab
    div.host(ref="host")
    div.split(v-if="arenas.length === 2")
      span(v-for="a in arenas" :key="a.name") {{ a.name }}
    aside.panel
      header
        h1 Boss lab
        a(href="#/models") models
        a(href="#/levels") levels
        a(href="#/") game
      div.row
        select(v-model="boss" aria-label="Boss")
          option(v-for="b in CAST" :key="b" :value="b") {{ b }}{{ REVIEW[b] ? ' · new sculpt, in review' : SCULPTS[b] ? ' · new sculpt' : '' }}
      div.row(v-if="SCULPTS[boss]")
        button(v-for="v in VIEWS.filter(o => !o.endsWith('light') || LIGHTS[boss])" :key="v" type="button" :class="{ on: view === v }" @click="view = v") {{ v }}
      template(v-if="unit")
        div.hp
          span.big {{ num(unit.hp(level)) }}
          span HP at level {{ level }}
        div.row.level
          input(type="range" min="1" max="40" v-model.number="level" aria-label="Level")
        table.stats
          tbody
            tr(v-for="[label, value] in sheetLines(unit, level)" :key="label")
              td {{ label }}
              td {{ value }}
        p.hint for the plain buster of that level; a stronger Flux meets a tougher boss
      p.hint(v-else) {{ boss === 'flux' ? `${baseStats().maxHp} HP at level 1` : 'cannot be hurt: no health' }}
      div.row
        button(type="button" :class="{ on: listed }" @click="listed = !listed") all bosses and units
      table.stats
        thead
          tr
            th
            th(v-for="s in stats" :key="s.name") {{ s.name }}
        tbody
          tr
            td model triangles
            td(v-for="s in stats" :key="s.name") {{ num(s.body) }}
          tr
            td outline triangles
            td(v-for="s in stats" :key="s.name") {{ num(s.hull) }}
          tr.total
            td total
            td(v-for="s in stats" :key="s.name" :class="{ over: s.body + s.hull > (s.name === 'light' ? lightBudget : BUDGET) }") {{ num(s.body + s.hull) }}
          tr
            td vertices
            td(v-for="s in stats" :key="s.name") {{ num(s.verts) }}
          tr
            td draw calls
            td(v-for="s in stats" :key="s.name") {{ s.calls }}
          tr
            td file
            td(v-for="s in stats" :key="s.name") {{ s.bytes ? `${Math.round(s.bytes / 1024)} KB` : 'in code' }}
      p.hint budget {{ num(BUDGET) }} triangles{{ LIGHTS[boss] ? `, light version ${num(lightBudget)}` : '' }}
      h2(v-if="attacks.length") Attacks
      div.grid
        button(
          v-for="a in attacks" :key="a.id" type="button"
          :class="{ on: now === a.id }" @click="choose(a.id)"
        )
          | {{ a.id }}
          small {{ a.note }}
      h2 Moves
      div.grid
        button(v-for="m in moves" :key="m" type="button" :class="{ on: now === m }" @click="choose(m)") {{ m }}
      div.row
        button(type="button" :class="{ on: playAll }" @click="playAll = !playAll") play all attacks
        button(type="button" :class="{ on: phase2 }" @click="phase2 = !phase2") phase 2
      h2 View
      div.row
        button(v-for="s in SPEEDS" :key="s" type="button" :class="{ on: speed === s }" @click="speed = s") {{ s === 0 ? 'pause' : `${s}×` }}
        button(type="button" :disabled="speed !== 0" @click="tick(1)") step
      div.row
        button(v-for="(c, k) in CAMS" :key="k" type="button" @click="frame(k)") {{ k }}
      div.row
        button(type="button" :class="{ on: spin }" @click="spin = !spin") turntable
        button(type="button" :class="{ on: outline }" @click="outline = !outline") outline
        button(type="button" :class="{ on: wire }" @click="wire = !wire") wireframe
      p.now {{ state }}
      p.err(v-if="error") {{ error }}
    div.sheet(v-if="listed")
      template(v-for="k in KINDS" :key="k")
        h2 {{ k }}
        table.stats
          thead
            tr
              th(v-for="h in HEADS" :key="h") {{ h }}
          tbody
            tr(v-for="u in UNITS.filter(o => o.kind === k)" :key="u.id" :class="{ now: u === unit }")
              td(v-for="(c, n) in cells(u)" :key="n") {{ c }}
</template>

<script setup lang="ts">
/**
 * DEV-ONLY boss lab (route `/boss-lab`): a Core Master in an empty arena, run
 * by the REAL boss code — `sim/bosses.ts` picks nothing here, but every attack
 * is started, ticked and drawn exactly as in a fight (its AI, motion layer,
 * telegraph ring, fire waves, shots, rings). A sculpted boss (tools/blender/)
 * stands beside the one now in the game, both doing the same thing.
 *
 * `#/boss-lab?boss=blazeMaster&view=both&play=fireWave` opens a selection.
 */
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import {
  CircleGeometry, Color, DirectionalLight, Fog, Group, HemisphereLight, Mesh, MeshBasicMaterial, PerspectiveCamera, RingGeometry, Scene, Vector3
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { getRenderer } from '@/game/engine/renderer'
import { BOSSES } from '@/game/data/bosses'
import { SECTORS } from '@/game/data/regions'
import { FloorMarkers, ShockRings } from '@/game/fx/markers'
import { FrostWave } from '@/game/fx/frostWave'
import { FireWave } from '@/game/fx/fireWave'
import { VoltWave } from '@/game/fx/voltWave'
import { WindWave } from '@/game/fx/wind'
import { MagnetWave } from '@/game/fx/magnetWave'
import { TideWave } from '@/game/fx/tideWave'
import { ScrapWave } from '@/game/fx/scrapWave'
import { NeonWave } from '@/game/fx/neonWave'
import { RotorWave } from '@/game/fx/rotorWave'
import { DrillWave } from '@/game/fx/drillWave'
import { VexWave } from '@/game/fx/vexWave'
import { ShadowCopies } from '@/game/sim/shadowCopies'
import { Particles } from '@/game/fx/particles'
import { drawnBossRig, type BossId } from '@/game/models/bosses'
import { LITE_SCULPTS, SCULPTS as IN_GAME, byBoss } from '@/game/models/hdFiles'
import { buildSculptedRig, loadSculpt } from '@/game/models/sculpted'
import { toon } from '@/game/models/toon'
import { noteHit } from '@/game/models/motion'
import type { Rig } from '@/game/models/kit'
import type { EnemyKind } from '@/game/models/enemies'
import { createBoss, startBossAttack, startBossIntro, syncBossVisual, updateBoss } from '@/game/sim/bosses'
import { CombatSystem, type CombatHost } from '@/game/sim/combat'
import { baseStats } from '@/game/sim/stats'
import type { Enemy } from '@/game/sim/world'
import type { MapData } from '@/game/world/levelGen'
import { createNav } from '@/game/world/nav'
import { bakeTextures } from '@/game/world/textures'
import { THEMES } from '@/game/world/themes'
import { createMiniBoss, startMiniBoss, syncMiniBoss, updateMiniBoss } from '@/game/sim/miniBosses'
import { createEnemy, stepMotion, syncEnemyVisual, updateEnemy } from '@/game/sim/enemies'
import { ENEMIES } from '@/game/data/enemies'
import { useFigureRig, type FigureSculpt } from '@/game/models/figureRigs'
import type { Room } from '@/game/world/levelGen'
import { FIGURES, isFigure, type FigureId, type FigurePlay, type FigureSpec } from './figureStage'
import { UNITS, sheetLines, shotsToBeat, unitOf, type UnitKind, type UnitRow } from './unitSheet'

/** Sculpts waiting for the owner's yes: shown here only. Once accepted, the file
 *  moves up one folder and the game has it. */
type Who = BossId | FigureId
type Files = Partial<Record<Who, string>>
const REVIEW: Files = byBoss(import.meta.glob<string>(['@/assets/models/review/*.bin', '@/assets/models/review/figures/*.bin'], { query: '?url', import: 'default', eager: true }))
const SCULPTS: Files = { ...IN_GAME, ...byBoss(import.meta.glob<string>('@/assets/models/figures/*.bin', { query: '?url', import: 'default', eager: true })), ...REVIEW }
/** …and the light versions for weak devices, one in review included. */
const LIGHTS: Files = { ...LITE_SCULPTS, ...byBoss(import.meta.glob<string>(['@/assets/models/figures/lite/*.bin', '@/assets/models/review/lite/*.bin', '@/assets/models/review/figures/lite/*.bin'], { query: '?url', import: 'default', eager: true })) }

type View = 'new' | 'old' | 'both' | 'light' | 'new + light'
const VIEWS: View[] = ['new', 'old', 'both', 'light', 'new + light']
const LIGHT_BUDGET = 10500
const lightBudget = computed(() => (isFigure(boss.value) ? FIGURES[boss.value].light : LIGHT_BUDGET))
const BUDGET = computed(() => (isFigure(boss.value) ? FIGURES[boss.value].budget : boss.value === 'scrapper' || boss.value === 'vexMk1' ? 20000 : 25000))
const CAST: Who[] = [...(Object.keys(BOSSES) as BossId[]), ...(Object.keys(FIGURES) as FigureId[])]
const MOVES = ['idle', 'walk', 'entrance', 'hit', 'stun', 'defeat'] as const
const SPEEDS = [0, 0.25, 0.5, 1]
const CAMS = {
  fight: [2.6, 2.3, 6.4, 1.35], front: [0, 1.6, 5.2, 1.35], side: [5.2, 1.6, 0, 1.35], back: [0, 1.9, -5.2, 1.35], face: [0.75, 2.05, 2.5, 1.85], wide: [7, 6.5, 13, 0.8]
} as const

const q = new URLSearchParams(location.hash.split('?')[1] ?? '')
const host = ref<HTMLElement | null>(null)
const boss = ref<Who>(CAST.includes(q.get('boss') as Who) ? q.get('boss') as Who : 'blazeMaster')
const view = ref<View>(VIEWS.includes(q.get('view') as View) ? q.get('view') as View : 'new')
const now = ref(q.get('play') ?? 'idle')
const playAll = ref(!q.has('play'))
const phase2 = ref(false)
const speed = ref(q.get('manual') === '1' ? 0 : 1)
const spin = ref(false)
const outline = ref(true)
const wire = ref(false)
const state = ref('')
const error = ref('')

const moves = computed<readonly string[]>(() => (isFigure(boss.value) ? FIGURES[boss.value].moves : MOVES))
const attacks = computed(() => {
  if (isFigure(boss.value)) return FIGURES[boss.value].plays.map(([id, note]) => ({ id, note }))
  const d = BOSSES[boss.value]
  return [
    ...d.patterns.map(id => ({ id, note: 'phase 1' })),
    ...d.patterns2.map(id => ({ id, note: 'phase 2' })),
    ...(d.stage2 ? [{ id: d.stage2, note: 'second stage' }] : []),
    ...(boss.value === 'vexMk1' ? [{ id: 'medley', note: 'second stage' }, { id: 'coreSweep', note: 'last stage' }] : []),
    { id: d.special?.blast ?? 'chargedBlast', note: `every ${d.blast.every}th` },
    ...(d.special ? [] : [{ id: 'homingSalvo', note: `every ${d.homing.every}th` }]),
    { id: 'roar', note: 'at half health' }
  ]
})
const num = (n: number): string => n.toLocaleString('en-US')

// ─── Its numbers: health and the rest, at a level (`unitSheet.ts`) ───────────

const unit = computed(() => unitOf(boss.value))
/** A boss at the first level he is met at, a machine at 1. */
const level = ref(Number(q.get('level')) || (unit.value?.levels[0] || 1))
watch(unit, u => { level.value = u?.levels[0] || 1 })
const listed = ref(q.has('all'))
const KINDS: UnitKind[] = ['boss', 'mini-boss', 'machine']
const HEADS = computed(() => ['name', 'levels', 'HP at level 1', 'HP where it is met', `HP at ${level.value}`, `damage at ${level.value}`, `perfect charges at ${level.value}`, 'speed (m/s)', 'damage taken', 'pause (s)', 'warning (s)', 'weak to'])
const cells = (u: UnitRow): string[] => [
  u.note ? `${u.id}: ${u.note}` : u.id, u.levels[1] ? `${u.levels[0]}–${u.levels[1]}` : 'any', num(u.hp(1)),
  u.levels[1] ? `${num(u.hp(u.levels[0]))}–${num(u.hp(u.levels[1]))}` : '–', num(u.hp(level.value)), String(u.dmg(level.value)), String(shotsToBeat(u, level.value)),
  String(u.def.speed), `${Math.round(u.def.armor * 100)} %`, String(u.def.cooldown), String(u.def.tele), u.weakTo || '–'
]

// ─── The arena: one per model, so both can do the same thing side by side ────

const MID = 60
const FLUX_Z = MID + 7.5
const DT = 1 / 60

interface Arena { name: string; scene: Scene; host: CombatHost; e: Enemy; sys: CombatSystem; bytes: number; dim: (k: number) => void; fig?: FigurePlay }
interface Stat { name: string; body: number; hull: number; verts: number; calls: number; bytes: number }
const arenas = shallowRef<Arena[]>([])
const stats = computed<Stat[]>(() => arenas.value.map(({ name, e, bytes, fig }) => {
  if (fig?.count) return { name, bytes, ...fig.count() }
  const { mesh, outline: o } = e.rig
  const tri = (m: typeof mesh | null): number => (m ? (m.geometry.index?.count ?? m.geometry.attributes.position!.count) / 3 : 0)
  return {
    name, bytes, body: tri(mesh), hull: tri(o),
    verts: mesh.geometry.attributes.position!.count + (o && o.geometry !== mesh.geometry ? o.geometry.attributes.position!.count : 0),
    calls: Math.max(1, mesh.geometry.groups.length) + (o ? 1 : 0)
  }
}))

/** A mini-boss's room: the whole floor. */
const ROOM = { id: 0, x0: 4, z0: 4, w: 32, h: 32 } as unknown as Room

/** An ordinary machine on this rig. */
const createUnit = (kind: EnemyKind, rigOf: () => Rig): Enemy => {
  useFigureRig(kind as FigureSculpt, rigOf)
  const e = createEnemy(kind, 1, MID, MID, 0)
  useFigureRig(kind as FigureSculpt, null)
  return e
}
/** Its attacks as the AI would start them: how long the wind-up, a red ring. */
const UNIT_TELE: Record<string, [number, boolean]> = { cannon: [1, false], slam: [0.85, true], brood: [0.8, false], shot: [0.6, false], lunge: [ENEMIES.stalker.tele, false] }

const makeArena = (name: string, id: Who, rigOf: () => Rig, bytes: number, foeOf?: () => Rig): Arena => {
  const th = THEMES[(isFigure(id) ? FIGURES[id].theme : SECTORS.find(s => s.boss === id)?.id ?? 'blaze') as keyof typeof THEMES]
  const scene = new Scene()
  scene.background = new Color(th.skyBottom)
  // (The cameras of a giant stand further off)
  const zoom = isFigure(id) ? FIGURES[id].zoom ?? 1 : 1
  scene.fog = new Fog(new Color(th.fog), th.fogNear * zoom, th.fogFar * zoom)
  const sun = new DirectionalLight(new Color(th.sun), th.sunIntensity)
  sun.position.set(0.45, 1, 0.3)
  const sky = new HemisphereLight(new Color(th.hemiSky), new Color(th.hemiGround), 1.05)
  scene.add(sky, sun)
  // The lights down, as `Mission.applyStageLight` has it
  const day = (scene.background as Color).clone()
  const dim = (k: number): void => {
    sky.intensity = 1.05 * (1 - 0.85 * k)
    sun.intensity = th.sunIntensity * (1 - 0.9 * k)
    ;(scene.background as Color).copy(day).lerp(new Color('#04040c'), 0.75 * k)
  }
  const floor = new Mesh(new CircleGeometry(40, 64), toon(th.floor))
  floor.rotation.x = -Math.PI / 2
  floor.position.set(MID, 0, MID)
  // Where Flux stands: what every attack is aimed at
  const mark = new Mesh(new RingGeometry(0.34, 0.42, 32), new MeshBasicMaterial({ color: '#4ad0ff', transparent: true, depthWrite: false }))
  mark.rotation.x = -Math.PI / 2
  mark.position.set(MID, 0.03, FLUX_Z)
  scene.add(floor, mark)

  const W = 40
  const map = { w: W, h: W, cell: new Uint8Array(W * W).fill(1), pillars: [], room: new Int16Array(W * W), rooms: [] } as unknown as MapData
  const fx = new Particles(900)
  const markers = new FloorMarkers()
  const shocks = new ShockRings()
  const frost = new FrostWave()
  const fire = new FireWave()
  const volt = id === 'voltMaster' || id === 'vexMk1' || id === 'grandMaster' ? new VoltWave() : null
  scene.add(fx.points, markers.root, shocks.root, frost.root, fire.root)
  const wind = id === 'galeMaster' ? new WindWave() : null
  if (volt) scene.add(volt.root)
  if (wind) scene.add(wind.root)
  const magnet = id === 'magnetMaster' || id === 'grandMaster' ? new MagnetWave() : null
  if (magnet) scene.add(magnet.root)
  const tide = id === 'tideMaster' || id === 'grandMaster' ? new TideWave() : null
  if (tide) scene.add(tide.root)
  const scrap = id === 'scrapper' ? new ScrapWave() : null
  if (scrap) scene.add(scrap.root)
  const neon = id === 'neonMaster' ? new NeonWave() : null
  const shadows = neon ? new ShadowCopies('neonMaster', rigOf) : null
  if (neon && shadows) scene.add(neon.root, shadows.root)
  const rotor = id === 'rotorMaster' ? new RotorWave() : null
  if (rotor) scene.add(rotor.root)
  const drill = id === 'drillMaster' || id === 'grandMaster' ? new DrillWave() : null
  if (drill) scene.add(drill.root)
  const vexWave = id === 'vexMk1' ? new VexWave() : null
  if (vexWave) scene.add(vexWave.root)
  const none = (): void => {}
  const h = {
    map, nav: createNav(map), time: 0, scene, stats: baseStats(), hitStop: 0,
    player: { x: MID, z: FLUX_Z, yaw: Math.PI, pitch: 0 },
    combat: { iframes: 1e9, slideT: 0 } as CombatHost['combat'],
    enemies: [] as Enemy[], fx, markers, shocks, frost, fire, volt, wind, magnet, tide, scrap, neon, shadows, rotor, drill, vexWave,
    fireEnemyShot: (...a: Parameters<CombatSystem['spawnEnemyShot']>) => { sys.spawnEnemyShot(...a) },
    lobShell: (...a: Parameters<CombatSystem['lobShell']>) => { sys.lobShell(...a); markers.release(a[0], a[1], a[2]) },
    spawnWave: (...a: Parameters<CombatSystem['spawnWave']>) => sys.spawnWave(...a),
    spawnRing: (...a: Parameters<CombatSystem['spawnRing']>) => sys.spawnRing(...a),
    fireOrb: (...a: Parameters<CombatSystem['fireOrb']>) => sys.fireOrb(...a),
    fireMissile: (...a: Parameters<CombatSystem['fireMissile']>) => sys.fireMissile(...a),
    fireSeeker: (...a: Parameters<CombatSystem['fireSeeker']>) => sys.fireSeeker(...a),
    addEnemy: (o: Enemy) => { h.enemies.push(o); scene.add(o.root, o.shadow, o.ring) },
    hitPlayer: () => 'hit', shake: none, sfx: none, onEnemyKilled: none, onPickup: none, onPlayerHurt: none, onPlayerDown: none
  } as unknown as CombatHost
  const sys = new CombatSystem(h)
  if (isFigure(id) && FIGURES[id].play) {
    // No machine of the sim: he plays by himself, and stands in for one here
    const fig = FIGURES[id].play!(scene, rigOf, MID, MID, foeOf, h, () => sys)
    mark.visible = !!fig.flux
    if (fig.flux) mark.position.z = MID + fig.flux
    const e = { rig: fig.rig, root: new Group(), x: MID, z: MID, y: 0, st: 0, state: 'engage' } as unknown as Enemy
    return { name, scene, host: h, e, sys, bytes, dim, fig }
  }
  const unit = isFigure(id) ? FIGURES[id].unit : undefined
  const e = unit ? createUnit(unit, rigOf) : isFigure(id) ? createMiniBoss({ ...FIGURES[id].mini!.spec, build: rigOf }, 1, MID, MID, ROOM) : createBoss(id, 1, MID, MID, 0, rigOf())
  e.offstage = false
  e.awake = true
  e.state = 'engage'
  h.enemies.push(e)
  scene.add(e.root, e.shadow, e.ring)
  if (neon) e.root.add(neon.blades)
  return { name, scene, host: h, e, sys, bytes, dim }
}

const camera = new PerspectiveCamera(38, 1, 0.05, 120)
let controls: OrbitControls | null = null
const follow = new Vector3(MID, 0, MID)

let build = 0
const rebuild = async (): Promise<void> => {
  const mine = ++build
  const id = boss.value
  const url = SCULPTS[id]
  error.value = ''
  const next: Arena[] = []
  if (!url || view.value === 'old' || view.value === 'both') next.push(makeArena(url ? 'old' : 'in game', id, () => (isFigure(id) ? FIGURES[id].drawn() : drawnBossRig(id)), 0))
  if (url && view.value !== 'old') {
    try {
      const add = async (name: string, from: string): Promise<void> => {
        const d = await loadSculpt(from)
        const foe = isFigure(id) ? FIGURES[id].foe : undefined
        const foeUrl = foe && (from === LIGHTS[id] ? LIGHTS : SCULPTS)[foe]
        const f = foeUrl ? await loadSculpt(foeUrl) : null
        next.push(makeArena(name, id, () => buildSculptedRig(d), d.bytes, f ? () => buildSculptedRig(f) : undefined))
      }
      const light = LIGHTS[id]
      if (view.value !== 'light' || !light) await add('new', url)
      if (view.value.endsWith('light') && light) await add('light', light)
    } catch (err) {
      error.value = String(err)
    }
  }
  if (mine !== build) return
  arenas.value = next
  applyLook()
  start(now.value)
}

const applyLook = (): void => {
  for (const { e } of arenas.value) {
    if (e.rig.outline) e.rig.outline.visible = outline.value && !wire.value
    e.rig.material.wireframe = wire.value
    e.rig.glowMaterial.wireframe = wire.value
  }
}

// ─── What it does ────────────────────────────────────────────────────────────

let since = 0
const HITS = [[0, 1, 0.3], [0, 1, 1], [1, 0.3, 1], [-1, 0.3, 1], [0, -1, 1]] as const
let hits = 0
const start = (what: string): void => {
  if (what === 'hit') hits++
  now.value = what
  since = 0
  for (const { e, host: h, fig } of arenas.value) {
    if (fig) {
      fig.start(what)
      continue
    }
    if (isFigure(boss.value) && FIGURES[boss.value].unit) {
      startUnit(h, e, what, arenas.value.find(a => a.e === e)!.sys)
      continue
    }
    if (isFigure(boss.value)) {
      startMini(FIGURES[boss.value].mini!, h, e, what)
      continue
    }
    const id = boss.value
    // Home, facing Flux, nothing under way
    Object.assign(e, {
      x: MID, z: MID, px: MID, pz: MID, y: BOSSES[id].fly, py: BOSSES[id].fly, yaw: 0, st: 0, step: 0, a: 0, b: 0, cd: 1e9, state: 'engage', attack: '', buried: false,
      hp: e.maxHp, phase2: phase2.value, newSeen: true, bossShield: 0, flash: 0, deathT: 0, stunT: 0
    })
    e.def = { ...e.def, speed: what === 'walk' ? BOSSES[id].speed : 0 }
    e.root.rotation.z = 0
    e.root.visible = true
    e.shadow.visible = true
    e.ring.visible = false
    if (what === 'entrance') startBossIntro(e)
    else if (what === 'hit') {
      // Every loop another one: a chip shot ahead, a full charge, then from either side
      const [side, ahead, hard] = HITS[hits % HITS.length]!
      e.flash = 1
      noteHit(e.mo, e.anim, hard, e.x, e.z, e.yaw, e.x + side * 5, e.z + ahead * 5, false)
    }
    else if (what === 'stun') {
      e.state = 'stun'
      e.stunT = 2.5
    } else if (what === 'defeat') e.state = 'dead'
    else if (what === 'roar') {
      e.state = 'act'
      e.attack = 'roar'
    } else if (what !== 'idle' && what !== 'walk') startBossAttack(h, e, what)
  }
}
/** An ordinary machine, by the enemies' own AI. */
const startUnit = (h: CombatHost, e: Enemy, what: string, sys: CombatSystem): void => {
  // What it sent out last time is put away
  for (const o of h.enemies.splice(0)) if (o !== e) for (const g of [o.root, o.shadow, o.ring]) g.removeFromParent()
  h.enemies.push(e)
  h.markers.clear()
  const near = what === 'slam' ? 5.2 : what === 'lunge' ? FLUX_Z - MID - 4.6 : 0
  Object.assign(e, { x: MID, z: MID + near, px: MID, pz: MID + near, y: 0, py: 0, yaw: 0, st: 0, step: 0, a: 0, b: 0, cd: 1e9, state: 'engage', attack: '', guard: 1, hp: e.maxHp, flash: 0, deathT: 0, stunT: 0, brood: [], hatched: 0, aim: 0, parryAnim: 0, shattered: undefined })
  e.root.visible = true
  e.root.scale.setScalar(1)
  e.shadow.visible = true
  e.ring.visible = false
  if (what === 'hit') {
    e.flash = 1
    noteHit(e.mo, e.anim, 1, e.x, e.z, e.yaw, e.x + (hits % 2 ? 5 : -5), e.z + 3, false)
  } else if (what === 'stun') {
    e.state = 'stun'
    e.stunT = 2.5
  } else if (what === 'defeat') e.state = 'dead'
  else if (what === 'parry') sys.spawnPlayerShot('charge1', MID, 1, FLUX_Z, 0, 0, -1, 1, false, null)
  else if (UNIT_TELE[what]) {
    e.state = 'tele'
    e.attack = what
    ;[e.teleDur, e.teleRed] = UNIT_TELE[what]!
    if (what === 'slam') h.markers.spawn(e.x, e.z, 2.7, 0.9, e)
  }
}
/** A mini-boss, by its own AI. */
const startMini = (mini: NonNullable<FigureSpec['mini']>, h: CombatHost, e: Enemy, what: string): void => {
  const c = e.challenge!
  const old = c.mem
  e.state = 'idle'
  startMiniBoss(e)
  mini.again(h, old, c.mem, what)
  h.markers.clear()
  const y = what === 'entrance' ? 0 : mini.hover ?? 0
  Object.assign(e, { x: MID, z: MID, px: MID, pz: MID, y, py: y, yaw: 0, st: 0, step: 0, cd: 1e9, hp: e.maxHp, flash: 0, deathT: 0, stunT: 0, shattered: undefined })
  e.root.rotation.z = 0
  e.root.visible = true
  e.ring.visible = false
  e.def = { ...mini.spec.def, speed: what === 'walk' ? mini.spec.def.speed : 0 }
  if (what === 'entrance') return
  e.state = 'engage'
  if (what === 'hit') {
    e.flash = 1
    noteHit(e.mo, e.anim, 1, e.x, e.z, e.yaw, e.x + (hits % 2 ? 5 : -5), e.z + 3, false)
  } else if (what === 'stun') {
    e.state = 'stun'
    e.stunT = 2.5
  } else if (what === 'defeat') e.state = 'dead'
  else if (what !== 'idle' && what !== 'walk') mini.begin(h, e, what, ROOM)
}
const choose = (what: string): void => {
  playAll.value = false
  start(what)
}

/** What is on stage has played out (and its shots and waves have gone). */
const over = (): boolean => {
  const a = arenas.value[0]
  if (!a) return false
  if (a.fig) return a.fig.over()
  if (now.value === 'idle') return since > 1
  if (now.value === 'walk') return false
  if (now.value === 'defeat') return since > 2.6
  if (now.value === 'hit') return since > 0.9
  if (now.value === 'parry') return since > 1.4
  // Its crawlers run about a while
  if (now.value === 'brood') return since > 6.5
  const mini = isFigure(boss.value) ? FIGURES[boss.value].mini : undefined
  if (mini?.busy?.(a.e.challenge?.mem)) return false
  if (since > (mini?.until?.[now.value] ?? Infinity)) return true
  return a.e.state === 'engage' && since > 0.5 && !a.sys.waves.some(w => w.active) && !a.sys.rings.some(r => r.active)
}

const tick = (n: number): void => {
  for (let i = 0; i < n; i++) {
    since += DT
    for (const { e, host: h, sys, fig } of arenas.value) {
      h.time += DT
      if (fig) fig.tick(DT, h.fx)
      else if (isFigure(boss.value) && FIGURES[boss.value].unit) {
        // (Walking: back to its place whenever it has come up to him)
        if (now.value === 'walk') { if (e.z > MID + 4) e.z = e.pz = MID - 6; e.px = e.x; e.pz = e.z; e.mo.pyaw = e.yaw; e.anim += DT; e.z += e.def.speed * DT; stepMotion(e, DT) } else for (const o of [...h.enemies]) updateEnemy(h, o, DT)
      }
      else if (isFigure(boss.value)) updateMiniBoss(h, e, DT)
      else updateBoss(h, e, DT, null)
      e.cd = 1e9
      if (!fig || fig.sim) {
        // (Its shield throws back half his shots or more: here every one)
        const random = Math.random
        if (now.value === 'parry') Math.random = () => 0.3
        sys.update(DT)
        Math.random = random
      }
      h.markers.update(DT, h.time)
      h.shocks.update(DT)
      h.frost?.update(DT, h.fx)
      h.fire?.update(DT, h.fx)
      h.volt?.update(DT, h.fx)
      h.wind?.update(DT, h.fx)
      h.magnet?.update(DT, h.fx)
      h.tide?.update(DT, h.fx)
      h.scrap?.update(DT, h.fx)
      h.neon?.update(DT, h.fx)
      h.rotor?.update(DT, h.fx)
      h.drill?.update(DT, h.fx)
      h.vexWave?.update(DT, h.fx)
      h.shadows?.update(h, DT)
      h.fx.update(DT)
    }
    if (over()) {
      const list = attacks.value.map(a => a.id)
      // The chosen one loops; "play all" goes on to the next
      start(playAll.value ? list[(list.indexOf(now.value) + 1) % list.length]! : now.value)
    }
  }
}

// ─── Drawing ─────────────────────────────────────────────────────────────────

const frame = (k: keyof typeof CAMS): void => {
  const [x, y, z, ty] = CAMS[k]
  const e = arenas.value[0]?.e
  follow.set(e?.x ?? MID, 0, e?.z ?? MID)
  const zoom = isFigure(boss.value) ? FIGURES[boss.value].zoom ?? 1 : 1
  if (controls) controls.maxDistance = 30 * Math.min(2.5, zoom)
  camera.position.set(follow.x + x * zoom, y * zoom, follow.z + z * zoom)
  // (One who hovers has his middle where the others have their feet)
  controls?.target.set(follow.x, ty * (ty > 1.5 ? zoom : 1 + (zoom - 1) * 0.75) - (!isFigure(boss.value) && BOSSES[boss.value].fly ? 1.05 : 0), follow.z)
  controls?.update()
}

const draw = (alpha: number): void => {
  const r = getRenderer()
  const el = host.value
  const list = arenas.value
  if (!el || !list.length || !controls) return
  const e = list[0]!.e
  for (const a of list) {
    if (a.fig) {
      a.fig.at(a.e.root.position)
      if (a.fig.sim) a.sys.sync(alpha)
      a.dim(0)
      continue
    }
    if (isFigure(boss.value) && FIGURES[boss.value].unit) for (const o of a.host.enemies) syncEnemyVisual(o, alpha, a.host.time)
    else if (isFigure(boss.value)) syncMiniBoss(a.e, alpha, a.host.time)
    else syncBossVisual(a.e, alpha)
    a.sys.sync(alpha)
    a.host.shadows?.sync(alpha, a.host.time)
    a.dim(a.host.shadows?.dark ?? 0)
  }
  // The camera keeps its angle and goes where the boss goes
  const dx = (e.root.position.x - follow.x) * 0.12
  const dy = (e.root.position.y * 0.8 - follow.y) * 0.12
  const dz = (e.root.position.z - follow.z) * 0.12
  follow.x += dx
  follow.y += dy
  follow.z += dz
  camera.position.x += dx
  camera.position.y += dy
  camera.position.z += dz
  controls.target.x += dx
  controls.target.y += dy
  controls.target.z += dz
  controls.autoRotate = spin.value
  controls.update()
  const w = el.clientWidth
  const h = el.clientHeight
  const cw = w / list.length
  camera.aspect = cw / h
  camera.updateProjectionMatrix()
  r.info.reset()
  r.setScissorTest(list.length > 1)
  list.forEach((a, i) => {
    r.setViewport(i * cw, 0, cw, h)
    r.setScissor(i * cw, 0, cw, h)
    a.host.fx.setScale(h, camera.fov)
    r.clear()
    r.render(a.scene, camera)
  })
  r.setScissorTest(false)
  state.value = `${now.value} · ${e.state} ${e.st.toFixed(2)} s · y ${e.y.toFixed(1)} m`
}

let raf = 0
let last = 0
let acc = 0
const loop = (t: number): void => {
  raf = requestAnimationFrame(loop)
  acc += Math.min(0.1, (t - last) / 1000) * speed.value
  last = t
  while (acc >= DT) {
    acc -= DT
    tick(1)
  }
  draw(speed.value ? acc / DT : 1)
}
const resize = (): void => {
  const el = host.value
  if (el) getRenderer().setSize(el.clientWidth, el.clientHeight, false)
}

onMounted(async () => {
  bakeTextures()
  const r = getRenderer()
  host.value!.appendChild(r.domElement)
  controls = new OrbitControls(camera, r.domElement)
  controls.enableDamping = true
  controls.maxPolarAngle = Math.PI * 0.52
  controls.minDistance = 1.5
  controls.maxDistance = 30
  resize()
  window.addEventListener('resize', resize)
  await rebuild()
  frame('fight')
  watch(() => (isFigure(boss.value) ? FIGURES[boss.value].zoom ?? 1 : 1), () => frame('fight'))
  // Handle for headless screenshot scripts (dev-only page)
  ;(window as unknown as { __bosslab: unknown }).__bosslab = {
    choose, tick, frame, stats: () => stats.value, attacks: () => attacks.value.map(a => a.id), arenas: () => arenas.value, camera, draw: () => draw(1)
  }
  last = performance.now()
  raf = requestAnimationFrame(loop)
})
onUnmounted(() => {
  cancelAnimationFrame(raf)
  window.removeEventListener('resize', resize)
  controls?.dispose()
})
watch([boss, view], () => {
  if (!attacks.value.some(a => a.id === now.value) && !moves.value.includes(now.value)) now.value = 'idle'
  void rebuild()
})
watch(phase2, () => start(now.value))
watch([outline, wire], applyLook)
</script>

<style scoped lang="sass">
.lab
  position: fixed
  inset: 0
  display: flex
  font: 13px/1.4 system-ui, sans-serif
  color: #f3e9df
  background: #1b1216
.host
  position: absolute
  inset: 0 320px 0 0
  :deep(canvas)
    width: 100%
    height: 100%
    display: block
    touch-action: none
.split
  position: absolute
  inset: auto 320px 0 0
  display: flex
  pointer-events: none
  span
    flex: 1
    text-align: center
    padding: 10px
    font-size: 18px
    font-weight: 700
    color: #f3e9df
.panel
  position: absolute
  inset: 0 0 0 auto
  width: 320px
  overflow-y: auto
  box-sizing: border-box
  padding: 14px
  background: #1b1216
  header
    display: flex
    align-items: baseline
    gap: 10px
    margin-bottom: 10px
  h1
    font-size: 17px
    font-weight: 700
    margin: 0 auto 0 0
  h2
    font-size: 13px
    font-weight: 700
    margin: 16px 0 6px
    color: #ffb45a
  a
    color: #ffb45a
.row
  display: flex
  flex-wrap: wrap
  gap: 6px
  margin: 6px 0
.grid
  display: grid
  grid-template-columns: 1fr 1fr
  gap: 6px
button, select
  padding: 6px 10px
  font: inherit
  color: #f3e9df
  background: #38262b
  border: 0
  border-radius: 6px
  cursor: pointer
  text-align: left
  &:hover
    background: #4a3238
  &:disabled
    opacity: 0.4
    cursor: default
  &.on
    background: #ffb45a
    color: #1b1216
  small
    display: block
    opacity: 0.75
    font-size: 11px
select
  width: 100%
.hp
  display: flex
  align-items: baseline
  gap: 8px
  margin-top: 10px
  .big
    font-size: 28px
    font-weight: 700
    color: #ffb45a
    font-variant-numeric: tabular-nums
.level input
  width: 100%
.sheet
  position: absolute
  inset: 0 320px 0 0
  overflow: auto
  box-sizing: border-box
  padding: 14px 20px 30px
  background: #1b1216
  h2
    font-size: 15px
    color: #ffb45a
    text-transform: capitalize
  .stats th, .stats td
    padding-left: 14px
    white-space: nowrap
    &:first-child
      padding-left: 0
      text-align: left
  .stats th
    vertical-align: bottom
    white-space: normal
    color: #c9b6ac
    font-weight: 600
  tr.now td
    color: #ffb45a
.stats
  width: 100%
  margin-top: 10px
  border-collapse: collapse
  font-variant-numeric: tabular-nums
  th, td
    padding: 3px 0
    text-align: right
    border-bottom: 1px solid #38262b
  td:first-child
    text-align: left
    color: #c9b6ac
  .total td
    font-weight: 700
    color: #8dffa8
    &.over
      color: #ff8a7a
.hint
  margin: 4px 0 0
  color: #c9b6ac
.now
  margin-top: 14px
  color: #c9b6ac
  font-variant-numeric: tabular-nums
.err
  color: #ff8a7a
</style>
