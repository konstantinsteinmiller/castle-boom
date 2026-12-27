// @vitest-environment jsdom
// The sculpted Grand Master (tools/blender/grand_master.py), full and light:
// inside its budget with the outline, no broken vertex, no two surfaces in one
// plane, on its feet, as tall as the drawn one, its eye, lens and muzzles on
// its own body, and what is broken off gone from sight, outline and all.
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { BufferAttribute, BufferGeometry, Group, Vector3, type SkinnedMesh } from 'three'
import { GrandMaster, type GmHost, type PartId } from '@/game/sim/grandMaster'
import { buildSculptedRig, parseSculpt } from '@/game/models/sculpted'
import type { Rig } from '@/game/models/kit'
import type { Room } from '@/game/world/levelGen'
import { coplanarPairs } from './coplanar'

const read = (sub: string) => {
  const f = readFileSync(`src/assets/models/figures/${sub}grandMaster.bin`)
  return parseSculpt(f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) as ArrayBuffer)
}
const fight = (rig: Rig | null, gone: PartId[] = []) => {
  const fx = { sparks: vi.fn(), orbBurst: vi.fn(), flash: vi.fn(), emit: vi.fn(), riseRing: vi.fn() }
  const fn = vi.fn()
  const host = {
    player: { x: 18, y: 0, z: 30, px: 18, pz: 30, py: 0, vx: 0, vz: 0, vy: 0, yaw: 0, safeY: 0, pitch: 0, ground: true },
    combat: { maxHp: 100 }, vex: { maxHp: 1000, dmg: 20 }, dmg: 20, markers: { spawn: fn, lane: fn, aim: fn, keep: fn }, shocks: { spawn: fn }, fx,
    propParent: () => new Group(), sfx: fn, say: fn, shake: fn, hitPlayer: () => 'hit', hurtMachines: fn, fireEnemyShot: fn, spawnWave: fn, pull: fn, skyFlash: fn, keepRetryPoint: fn, pressed: () => false, onDefeated: fn
  }
  const gm = new GrandMaster(host as unknown as GmHost, { id: 0, x0: 0, z0: 0, w: 12, h: 12 } as unknown as Room, rig)
  gm.restore({ s: 'fight', hp: gm.parts.map(p => (gone.includes(p.id) ? 0 : p.max)) })
  gm.update(1 / 60, 0, host.player as never, true)
  return gm
}
/** Its skin as it stands, in its own frame. */
const skin = (r: Rig, gm: GrandMaster): Vector3[] => {
  gm.root.updateMatrixWorld(true)
  const mesh = r.mesh as SkinnedMesh
  mesh.skeleton.update()
  const inv = gm.root.matrixWorld.clone().invert()
  return Array.from({ length: mesh.geometry.attributes.position!.count }, (_, i) => mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld).applyMatrix4(inv))
}

describe.each([['full', '', 40000], ['light', 'lite/', 15000]] as const)('the sculpted Grand Master, %s', (_, sub, budget) => {
  const d = read(sub)

  it('stays inside its triangle budget, the outline included', () => {
    expect(d.tris.toon + d.tris.glow + d.tris.hull).toBeLessThanOrEqual(budget)
  })

  it('was made for the loader\'s bones, each where it is at rest', () => {
    const r = buildSculptedRig(d)
    r.root.updateMatrixWorld(true)
    const side = d.extra.mirror ? -1 : 1
    // (Gale's fan and Rotor's blades turn on bones of their own: `extra.spin`)
    expect(d.bones.map(b => b[0]).filter(n => !r.bones[n])).toEqual(['fan', 'prop'])
    for (const [name, x, y, z] of d.bones) if (r.bones[name]) expect(r.bones[name]!.getWorldPosition(new Vector3()).distanceTo(new Vector3(x * side, y, z)), name).toBeLessThan(1e-3)
  })

  it('has no broken vertex', () => {
    let bad = 0
    for (const g of [d.body, d.hull]) {
      const { position: p, normal: n, skinIndex: s } = g.attributes as Record<string, BufferAttribute>
      for (let i = 0; i < p!.count; i++) if (![p!.getX(i), p!.getY(i), p!.getZ(i)].every(Number.isFinite) || Math.abs(Math.hypot(n!.getX(i), n!.getY(i), n!.getZ(i)) - 1) > 0.05 || s!.getX(i) >= d.bones.length) bad++
    }
    expect(bad).toBe(0)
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
    expect([...new Set(coplanarPairs(parts, 0.004).map(q => `${d.parts[q.a]![0]} / ${d.parts[q.b]![0]}`))]).toEqual([])
  })

  it('stands on the roof on its own feet, a giant of nine metres', () => {
    const r = buildSculptedRig(d)
    const ys = skin(r, fight(r)).map(v => v.y)
    const low = ys.reduce((a, y) => Math.min(a, y), 9)
    // (its folded wings wait inside the barrel)
    expect(Math.abs(low)).toBeLessThan(0.08)
    const top = ys.reduce((a, y) => Math.max(a, y), 0)
    expect(top).toBeGreaterThan(8)
    expect(top).toBeLessThan(10.5)
  })

  it('wears every weak spot on its body: something of it is there to hit', () => {
    const r = buildSculptedRig(d)
    const gm = fight(r)
    const vs = skin(r, gm)
    for (const p of gm.parts) {
      const near = vs.filter(v => Math.hypot(v.x - p.wx, v.y - p.wy, v.z - p.wz) < p.r + 0.35).length
      expect(near, p.id).toBeGreaterThan(12)
    }
  })

  it('what is broken off is out of sight, far under the roof, and nothing else is', () => {
    const r = buildSculptedRig(d)
    const gone: PartId[] = ['armL', 'armR', 'footL', 'footR']
    const gm = fight(r, gone)
    for (let i = 0; i < 90; i++) gm.update(1 / 30, 0, { x: 18, y: 0, z: 30 } as never, false)
    const vs = skin(r, gm)
    const sunk = vs.filter(v => v.y < -20).length
    expect(sunk).toBeGreaterThan(vs.length * 0.2)
    expect(sunk).toBeLessThan(vs.length * 0.8)
    // Nothing is left between: no dot of outline on the floor
    expect(vs.filter(v => v.y >= -20 && v.y < 1.2).length).toBe(0)
  })
})
