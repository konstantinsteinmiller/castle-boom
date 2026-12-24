// The sculpted Masters (tools/blender/ → src/assets/models/; review/ holds one
// waiting for the owner's yes), asserted
// without a GPU: inside its triangle budget WITH the outline hull, made for
// the very skeleton the Masters' poses move, no broken vertex, standing on
// the floor, no two surfaces of different pieces in one plane, and moved by
// the game's own poses exactly as the drawn-in-code Master is.

import { readFileSync } from 'node:fs'
import { BufferAttribute, BufferGeometry, Quaternion, Vector3 } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { buildBossRig, drawnBossRig, poseBoss, useHdRig, type BossAct } from '@/game/models/bosses'
import { BOSSES } from '@/game/data/bosses'
import { BOSS_WEAK } from '@/game/data/weakspots'
import { MASTER_BONES } from '@/game/models/masterBones'
import { buildSculptedRig, parseSculpt } from '@/game/models/sculpted'
import { coplanarPairs } from './coplanar'

const read = (path: string) => {
  const f = readFileSync(path)
  return parseSculpt(f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) as ArrayBuffer)
}
const full = read('src/assets/models/blaze-master.bin')
const light = read('src/assets/models/lite/blaze-master.bin')

const frost = read('src/assets/models/frost-master.bin')
const frostLight = read('src/assets/models/lite/frost-master.bin')
const volt = read('src/assets/models/volt-master.bin')
const voltLight = read('src/assets/models/lite/volt-master.bin')
const gale = read('src/assets/models/gale-master.bin')
const galeLight = read('src/assets/models/lite/gale-master.bin')
const magnet = read('src/assets/models/magnet-master.bin')
const magnetLight = read('src/assets/models/lite/magnet-master.bin')
const tide = read('src/assets/models/tide-master.bin')
const tideLight = read('src/assets/models/lite/tide-master.bin')
const neon = read('src/assets/models/neon-master.bin')
const neonLight = read('src/assets/models/lite/neon-master.bin')
const rotor = read('src/assets/models/rotor-master.bin')
const rotorLight = read('src/assets/models/lite/rotor-master.bin')
const drill = read('src/assets/models/drill-master.bin')
const drillLight = read('src/assets/models/lite/drill-master.bin')

/** The light one draws less than two thirds of the boss drawn in code (17k). */
describe.each([
  ['the sculpted Blaze Master', 'blazeMaster', full, 25000],
  ['his light version (weak devices)', 'blazeMaster', light, 10500],
  ['the sculpted Frost Master', 'frostMaster', frost, 25000],
  ['his light version', 'frostMaster', frostLight, 10500],
  ['the sculpted Volt Master', 'voltMaster', volt, 25000],
  ['his light version', 'voltMaster', voltLight, 10500],
  ['the sculpted Gale Master', 'galeMaster', gale, 25000],
  ['his light version', 'galeMaster', galeLight, 10500],
  ['the sculpted Magnet Master', 'magnetMaster', magnet, 25000],
  ['his light version', 'magnetMaster', magnetLight, 10500],
  ['the sculpted Tide Master', 'tideMaster', tide, 25000],
  ['his light version', 'tideMaster', tideLight, 10500],
  ['the sculpted Neon Master', 'neonMaster', neon, 25000],
  ['his light version', 'neonMaster', neonLight, 10500],
  ['the sculpted Rotor Master', 'rotorMaster', rotor, 25000],
  ['his light version', 'rotorMaster', rotorLight, 10500],
  ['the sculpted Drill Master', 'drillMaster', drill, 25000],
  ['his light version', 'drillMaster', drillLight, 10500]
] as const)('%s', (_, id, data, BUDGET) => {
  it('stays inside its triangle budget, the outline included', () => {
    const { toon, glow, hull } = data.tris
    expect(data.body.index!.count / 3).toBe(toon + glow)
    expect(data.hull.index!.count / 3).toBe(hull)
    expect(toon + glow + hull).toBeLessThanOrEqual(BUDGET)
    expect(data.parts.reduce((s, p) => s + p[1], 0)).toBe(toon + glow)
  })

  it('was made for the skeleton the game poses', () => {
    const at: Record<string, Vector3> = {}
    for (const [name, parent, p] of MASTER_BONES) at[name] = new Vector3(...p).add(parent ? at[parent]! : new Vector3())
    // (After them may come bones of his own that spin: they never pose)
    const own = data.bones.slice(0, MASTER_BONES.length)
    expect(own.map(b => b[0])).toEqual(MASTER_BONES.map(b => b[0]))
    expect(data.bones.length - own.length).toBe((data.extra.spin?.length ?? 0) / 8)
    for (const [name, x, y, z] of own) expect(at[name]!.distanceTo(new Vector3(x, y, z)), name).toBeLessThan(1e-3)
  })

  it('has no broken vertex, and every index and bone exists', () => {
    for (const g of [data.body, data.hull]) {
      const { position: p, normal: n, color: c, skinIndex: s } = g.attributes as Record<string, BufferAttribute>
      let bad = 0
      for (let i = 0; i < p!.count; i++) {
        const l = Math.hypot(n!.getX(i), n!.getY(i), n!.getZ(i))
        if (![p!.getX(i), p!.getY(i), p!.getZ(i), c!.getX(i)].every(Number.isFinite) || Math.abs(l - 1) > 0.05 || s!.getX(i) >= data.bones.length) bad++
      }
      expect(bad).toBe(0)
      let top = 0
      for (const i of g.index!.array) top = Math.max(top, i)
      expect(top).toBeLessThan(p!.count)
    }
  })

  it('stands on the floor, about as tall as the Masters with its fire on top', () => {
    data.body.computeBoundingBox()
    const b = data.body.boundingBox!
    expect(b.min.y).toBeGreaterThan(0)
    expect(b.min.y).toBeLessThan(0.03)
    expect(b.max.y).toBeGreaterThan(1.7)
    expect(b.max.y).toBeLessThan(2.15)
  })

  it('has no two surfaces fighting for one plane', () => {
    const idx = data.body.index!.array
    let o = 0
    const parts = data.parts.map(([, n]) => {
      const g = new BufferGeometry()
      g.setAttribute('position', data.body.attributes.position!)
      g.setIndex(new BufferAttribute(idx.slice(o, o += n * 3), 1))
      return g
    })
    const names = coplanarPairs(parts, 0.002).map(q => `${data.parts[q.a]![0]} / ${data.parts[q.b]![0]}`)
    expect([...new Set(names)]).toEqual([])
  })

  it('takes every pose exactly as the drawn Master does', () => {
    const was = drawnBossRig(id)
    const now = buildSculptedRig(data)
    expect(now.height).toBe(was.height)
    const q = new Quaternion()
    const a = new Vector3()
    const b = new Vector3()
    for (const act of ['idle', 'walk', 'tele', 'attack', 'air', 'stun'] as BossAct[]) {
      for (const k of [0, 0.5, 1]) {
        for (const r of [was, now]) {
          poseBoss(r, id, 1.3, act, k)
          r.root.updateMatrixWorld(true)
        }
        for (const [name] of MASTER_BONES) {
          expect(now.bones[name]!.quaternion.angleTo(q.copy(was.bones[name]!.quaternion)), `${act} ${k} ${name}`).toBeLessThan(1e-6)
          expect(now.bones[name]!.getWorldPosition(a).distanceTo(was.bones[name]!.getWorldPosition(b)), `${act} ${k} ${name}`).toBeLessThan(1e-6)
        }
      }
    }
  })

  it('keeps both boots flat on the floor whatever it does, not sunk into it (owner, 2026-12-23)', () => {
    const r = buildSculptedRig(data)
    const idx = data.body.index!.array
    const pos = data.body.attributes.position as BufferAttribute
    const boot: Record<string, number[]> = { L: [], R: [] }
    let o = 0
    for (const [name, n] of data.parts) {
      const m = /^(sole|boot|toe)([LR])$/.exec(name)
      if (m) for (let i = o; i < o + n * 3; i++) boot[m[2]!]!.push(idx[i]!)
      o += n * 3
    }
    const v = new Vector3()
    const lowest = (t: string): number => {
      const i = r.mesh.skeleton.bones.indexOf(r.bones[`foot${t}`]!)
      const m = r.bones[`foot${t}`]!.matrixWorld.clone().multiply(r.mesh.skeleton.boneInverses[i]!)
      return Math.min(...boot[t]!.map(k => v.fromBufferAttribute(pos, k).applyMatrix4(m).y))
    }
    for (const act of ['idle', 'walk', 'tele', 'attack', 'stun'] as BossAct[]) {
      for (const k of [0, 0.5, 1]) {
        for (const t of [0.2, 0.45, 0.9]) {
          poseBoss(r, id, t, act, k)
          r.root.updateMatrixWorld(true)
          const [a, b] = [lowest('L'), lowest('R')]
          expect(Math.abs(Math.min(a, b)), `${act} ${k} ${t}`).toBeLessThan(0.008)
          if (act !== 'walk') expect(Math.max(a, b), `${act} ${k} ${t}: the other boot`).toBeLessThan(0.015)
        }
      }
    }
  })

  it('has its eyes (and the gem on its brow) inside the weak spot', () => {
    const w = BOSS_WEAK[id]
    const k = BOSSES[id].scale
    const c = new Vector3(0, w.up / k, w.fwd / k)
    const idx = data.body.index!.array
    const v = new Vector3()
    let o = 0
    for (const [name, n] of data.parts) {
      if (['eyeL', 'eyeR', 'gem'].includes(name)) {
        const mid = new Vector3()
        for (let i = o; i < o + n * 3; i++) mid.add(v.fromBufferAttribute(data.body.attributes.position as BufferAttribute, idx[i]!))
        expect(mid.divideScalar(n * 3).distanceTo(c), name).toBeLessThan(w.r / k)
      }
      o += n * 3
    }
  })

  it('says how far its fire or ice stands over its head, for what hangs above it', () => {
    data.body.computeBoundingBox()
    const r = buildSculptedRig(data)
    expect(r.height + r.crown!).toBeCloseTo(data.body.boundingBox!.max.y, 5)
  })
})

describe('the sculpt in the game', () => {
  it('stands in for the drawn boss only once it is loaded, and only for him', () => {
    const tris = (id: 'blazeMaster' | 'frostMaster') => buildBossRig(id).mesh.geometry.index!.count / 3
    const drawn = tris('blazeMaster')
    const frost = tris('frostMaster')
    useHdRig('blazeMaster', () => buildSculptedRig(full))
    expect(tris('blazeMaster')).toBe(full.tris.toon + full.tris.glow)
    expect(tris('frostMaster')).toBe(frost)
    useHdRig('blazeMaster', null)
    expect(tris('blazeMaster')).toBe(drawn)
  })
})

describe('the Gale Master\'s turbines and the whirl in his chest', () => {
  it('turn whenever he is drawn, in any pose, and stay where they sit', () => {
    const now = vi.spyOn(performance, 'now')
    const r = buildSculptedRig(gale)
    const fans = r.mesh.skeleton.bones.slice(MASTER_BONES.length)
    expect(fans).toHaveLength(3)
    const at = (ms: number) => {
      now.mockReturnValue(ms)
      ;(r.mesh.onBeforeRender as () => void)()
      poseBoss(r, 'galeMaster', 0.2, 'stun', 1)
      r.root.updateMatrixWorld(true)
      return fans.map(b => b.matrix.clone())
    }
    const a = at(1000)
    const b = at(1100)
    a.forEach((m, i) => {
      const turn = new Quaternion().setFromRotationMatrix(m).angleTo(new Quaternion().setFromRotationMatrix(b[i]!))
      expect(turn).toBeCloseTo(Math.abs(gale.extra.spin![i * 8 + 7]!) * 0.1, 3)
      expect(new Vector3().setFromMatrixPosition(m).distanceTo(new Vector3(...gale.extra.spin!.slice(i * 8 + 1, i * 8 + 4)))).toBeLessThan(1e-6)
    })
    now.mockRestore()
  })
})

describe.each([['full', full], ['light', light]] as const)('the Blaze Master\'s fire (%s)', (_, data) => {
  it('burns in his cannon all the time, blown out of the muzzle, and no stiff flame of it is sculpted', () => {
    const r = buildSculptedRig(data)
    const fire = r.bones.elbowR!.children.filter(c => c.name === 'muzzleFire')
    expect(fire).toHaveLength(1)
    const u = ((fire[0] as unknown as { material: { uniforms: Record<string, { value: number[] }> } }).material).uniforms
    expect(u.uWay!.value.slice(0, 3)).toEqual([0, -1, 0])
    expect(data.parts.filter(p => /^jet/.test(p[0]))).toHaveLength(0)
  })

  it('stands on both shoulders, as it does on his head', () => {
    for (const t of ['L', 'R']) expect(data.parts.filter(p => new RegExp(`^blaze\\d${t}$`).test(p[0])).length).toBeGreaterThanOrEqual(5)
    expect(data.parts.filter(p => /^fin[LR]/.test(p[0]))).toHaveLength(0)
  })
})
