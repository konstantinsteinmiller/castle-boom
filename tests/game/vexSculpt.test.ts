// @vitest-environment jsdom
// Dr. Vex's sculpted pod (tools/blender/vex_mk1.py), full and light: inside its
// budget with the outline, on the very bones `poseVex` moves, no broken vertex,
// no two surfaces in one plane, the size his hitbox was tuned for, and moved
// exactly as the drawn pod. And his dive ends over the floor, not in it.
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { BufferAttribute, BufferGeometry, Scene, Vector3, type Mesh } from 'three'

vi.mock('@/game/audio/sfx', () => ({ sfx: () => {} }))
vi.mock('@/game/fx/markers', async () => {
  const { Mesh: M, Group } = await import('three')
  return { makeBlobShadow: () => new M(), makeTeleRing: () => new Group(), setTeleRing: () => {} }
})

import { buildVex, poseVex, type VexCue } from '@/game/models/vexMk1'
import { VEX_BONES } from '@/game/models/vexBones'
import { buildSculptedRig, parseSculpt } from '@/game/models/sculpted'
import { BOSSES } from '@/game/data/bosses'
import { BOSS_WEAK } from '@/game/data/weakspots'
import type { BossAct } from '@/game/models/bosses'
import { createNav } from '@/game/world/nav'
import type { MapData } from '@/game/world/levelGen'
import type { World } from '@/game/sim/world'
import { coplanarPairs } from './coplanar'

const noop = (): void => {}

const read = (dir: string) => {
  const path = [`src/assets/models/${dir}vex-mk1.bin`, `src/assets/models/review/${dir}vex-mk1.bin`].find(existsSync)!
  const f = readFileSync(path)
  return parseSculpt(f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) as ArrayBuffer)
}

describe.each([['the sculpted pod', read(''), 20000], ['its light version', read('lite/'), 10500]] as const)('%s', (_, d, budget) => {
  it('stays inside its triangle budget, the outline included', () => {
    const { toon, glow, hull } = d.tris
    expect(toon + glow + hull).toBeLessThanOrEqual(budget)
    expect(d.parts.reduce((s, p) => s + p[1], 0)).toBe(toon + glow)
  })

  it('was made for the bones the game poses, each where it is at rest', () => {
    const rig = buildVex()
    rig.root.updateMatrixWorld(true)
    expect(d.bones.map(b => b[0])).toEqual(VEX_BONES.map(b => b[0]))
    for (const [name, x, y, z] of d.bones) expect(rig.bones[name]!.getWorldPosition(new Vector3()).distanceTo(new Vector3(x, y, z)), name).toBeLessThan(1e-3)
  })

  it('has no broken vertex', () => {
    for (const g of [d.body, d.hull]) {
      const { position: p, normal: n, skinIndex: s } = g.attributes as Record<string, BufferAttribute>
      let bad = 0
      for (let i = 0; i < p!.count; i++) if (![p!.getX(i), p!.getY(i), p!.getZ(i)].every(Number.isFinite) || Math.abs(Math.hypot(n!.getX(i), n!.getY(i), n!.getZ(i)) - 1) > 0.05 || s!.getX(i) >= d.bones.length) bad++
      expect(bad).toBe(0)
      for (const i of g.index!.array) if (i >= p!.count) throw new Error('index')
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
    // (The puffs of smoke only start from one place: they rise one after the other)
    const smoke = (i: number): boolean => d.parts[i]![0].startsWith('puff')
    expect([...new Set(coplanarPairs(parts, 0.002).filter(q => !(smoke(q.a) && smoke(q.b))).map(q => `${d.parts[q.a]![0]} / ${d.parts[q.b]![0]}`))]).toEqual([])
  })

  it('is the size his hitbox and the arena were tuned for, the glass round the weak spot', () => {
    const r = buildSculptedRig(d)
    expect(r.height).toBe(buildVex().height)
    d.body.computeBoundingBox()
    const b = d.body.boundingBox!
    const { hitR } = BOSSES.vexMk1
    for (const q of [-b.min.x, b.max.x, -b.min.z, b.max.z]) expect(q).toBeLessThanOrEqual(hitR)
    expect(b.max.x).toBeGreaterThan(1)
    expect(b.max.y).toBeLessThan(1.3)
    const glass = r.bones.dome!.children.find(o => o.name === 'vexGlass') as Mesh
    r.root.updateMatrixWorld(true)
    glass.geometry.computeBoundingSphere()
    const c = glass.geometry.boundingSphere!.center.clone().applyMatrix4(glass.matrixWorld)
    expect(Math.abs(c.y - BOSS_WEAK.vexMk1.up)).toBeLessThan(BOSS_WEAK.vexMk1.r)
  })

  it('takes every pose exactly as the drawn pod does', () => {
    const was = buildVex()
    const now = buildSculptedRig(d)
    for (const attack of ['flameBurst', 'iceVolley', 'orbStorm', 'lobBarrage', 'voltRing', 'dive']) {
      for (const act of ['idle', 'tele', 'attack', 'air', 'stun'] as BossAct[]) {
        for (const phase2 of [false, true]) {
          const cue: VexCue = { attack, phase2 }
          for (const r of [was, now]) {
            poseVex(r, 1.3, act, 0.6, undefined, cue)
            r.root.updateMatrixWorld(true)
          }
          for (const [name] of VEX_BONES) {
            const [a, b] = [was.bones[name]!.matrixWorld.elements, now.bones[name]!.matrixWorld.elements]
            for (let i = 0; i < 16; i++) expect(Math.abs(a[i]! - b[i]!), `${attack} ${act} ${name}`).toBeLessThan(1e-5)
          }
        }
      }
    }
  })
})

describe('his dive', () => {
  it('ends with the nose over the floor, not in it (owner, 2026-12-23: no boss dips into the ground)', async () => {
    const { createBoss, startBossAttack, syncBossVisual, updateBoss } = await import('@/game/sim/bosses')
    for (const rig of [buildVex(), buildSculptedRig(read(''))]) {
      const map = { w: 40, h: 40, cell: new Uint8Array(1600).fill(1), pillars: [], room: new Int16Array(1600), rooms: [], navBlock: new Uint8Array(1600) } as unknown as MapData
      const w = {
        scene: new Scene(), map, nav: createNav(map), time: 0, player: { x: 60, z: 60, yaw: Math.PI, pitch: 0, y: 0 },
        combat: { iframes: 0, charging: false, charge: 0, hp: 100, maxHp: 100 }, enemies: [], stats: { chargeTimeMul: 1 }, hitStop: 0,
        fx: { sparks: noop, emit: noop, orbBurst: noop, flash: noop, riseRing: noop }, markers: { spawn: noop, lane: noop, aim: noop, keep: noop, release: noop }, shocks: { spawn: noop, spawnLinear: noop },
        shake: noop, sfx: noop, hitPlayer: () => 'miss'
      } as unknown as World
      const e = createBoss('vexMk1', 1, w.player.x, w.player.z - 6, 0, rig)
      e.state = 'engage'
      e.awake = true
      startBossAttack(w, e, 'dive')
      const v = new Vector3()
      let low = Infinity
      for (let i = 0; i < 200; i++) {
        updateBoss(w, e, 1 / 60, null)
        e.cd = 99
        syncBossVisual(e, 1)
        if (e.state !== 'act') continue
        e.root.updateMatrixWorld(true)
        const n = rig.mesh.geometry.attributes.position!.count
        for (let k = 0; k < n; k += 7) low = Math.min(low, rig.mesh.getVertexPosition(k, v).applyMatrix4(rig.mesh.matrixWorld).y)
      }
      // The warning ring hangs right over the dome
      e.ring.visible = true
      syncBossVisual(e, 1)
      expect(e.ring.position.y - e.y).toBeGreaterThan(1.5)
      expect(e.ring.position.y - e.y).toBeLessThan(2)
      expect(low).toBeGreaterThan(-0.02)
      expect(low).toBeLessThan(0.6)
    }
  })
})
