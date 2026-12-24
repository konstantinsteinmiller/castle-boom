// The sculpted Scrapyard Master (tools/blender/scrap_master.py): inside his
// triangle budget with the outline, on his own skeleton, standing on the
// floor, no two pieces fighting for a plane, moved exactly as the drawn one
// is, his engine where his weak spot is, and neither magnet nor hammer going
// through him — in the fight's poses and in the cameo's head scratch.

import { readFileSync } from 'node:fs'
import { BufferAttribute, BufferGeometry, Matrix4, Quaternion, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { BOSSES } from '@/game/data/bosses'
import { BOSS_WEAK } from '@/game/data/weakspots'
import { drawnBossRig, poseBoss, type BossAct } from '@/game/models/bosses'
import type { Rig } from '@/game/models/kit'
import { SCRAPPER_BONES } from '@/game/models/masterBones'
import { SCRAPPER_SOLE as SOLE } from '@/game/models/plantFeet'
import { buildSculptedRig, parseSculpt, type SculptData } from '@/game/models/sculpted'
import { poseScratch } from '@/game/sim/scrapperCameo'
import { coplanarPairs } from './coplanar'

const read = (path: string): SculptData => {
  const f = readFileSync(path)
  return parseSculpt(f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) as ArrayBuffer)
}
const data = read('src/assets/models/scrapper.bin')
const ACTS: BossAct[] = ['idle', 'walk', 'tele', 'attack', 'air', 'stun']
const pos = data.body.attributes.position as BufferAttribute

/** Each piece's corner vertices, by name. */
const pieces = new Map<string, number[]>()
{
  let o = 0
  for (const [name, n] of data.parts) {
    pieces.set(name, [...new Set(Array.from(data.body.index!.array.slice(o, o + n * 3)))])
    o += n * 3
  }
}
/** Pieces of `bone` as points in the frame of the bone `into`. */
const seen = (rig: Rig, names: RegExp, bone: string, into: string): Vector3[] => {
  rig.root.updateMatrixWorld(true)
  const s = rig.mesh.skeleton
  const i = s.bones.indexOf(rig.bones[bone]!)
  const m = new Matrix4().copy(rig.bones[into]!.matrixWorld).invert().multiply(rig.bones[bone]!.matrixWorld).multiply(s.boneInverses[i]!)
  return [...pieces].filter(([n]) => names.test(n)).flatMap(([, v]) => v).map(k => new Vector3().fromBufferAttribute(pos, k).applyMatrix4(m))
}
/** How far (m) a point is from his helmet and from his barrel; under 0 = inside. */
const helm = (v: Vector3): number => (Math.hypot(v.x / 0.272, (v.y - 0.11) / 0.25, (v.z - 0.01) / 0.268) - 1) * 0.26
const barrel = (v: Vector3): number => (Math.hypot(v.x / 0.655, (v.y - 0.06) / 0.5, v.z / 0.53) - 1) * 0.5
const LEFT = /^(magnet|poleL|poleR|clamp|mount|gauntletL|wristL)$/
const RIGHT = /^(drum|rimL|rimR|cogL|cogR|shaft|pommel|gauntletR|wristR|finger\d)$/

describe('the sculpted Scrapyard Master', () => {
  it('stays inside 20,000 triangles, the outline included', () => {
    const { toon, glow, hull } = data.tris
    expect(toon + glow + hull).toBeLessThanOrEqual(20000)
    expect(data.parts.reduce((s, p) => s + p[1], 0)).toBe(toon + glow)
  })

  it('has a light version for weak devices and a small one for his two clones, on the same bones, standing on the same floor', () => {
    for (const [file, most] of [['lite', 10500], ['small', 4500]] as const) {
      const d = read(`src/assets/models/${file}/scrapper.bin`)
      expect(d.tris.toon + d.tris.glow + d.tris.hull, file).toBeLessThanOrEqual(most)
      expect(d.bones, file).toEqual(data.bones)
      d.body.computeBoundingBox()
      expect(d.body.boundingBox!.min.y, file).toBeCloseTo(0, 2)
      // Every piece of it is there to be seen
      expect(d.parts.filter(p => !p[1]), file).toEqual([])
    }
  })

  it('was made for the skeleton the game poses, and is as tall as the drawn one', () => {
    const at: Record<string, Vector3> = {}
    for (const [name, parent, p] of SCRAPPER_BONES) at[name] = new Vector3(...p).add(parent ? at[parent]! : new Vector3())
    expect(data.bones.map(b => b[0]).sort()).toEqual(SCRAPPER_BONES.map(b => b[0]).sort())
    for (const [name, x, y, z] of data.bones) expect(at[name]!.distanceTo(new Vector3(x, y, z)), name).toBeLessThan(1e-3)
    expect(buildSculptedRig(data).height).toBe(drawnBossRig('scrapper').height)
  })

  it('hangs every vertex on the bone the file means', () => {
    // (the file lists its bones in its own order: the rig must stand in the same one)
    expect(buildSculptedRig(data).mesh.skeleton.bones.map(b => b.name)).toEqual(data.bones.map(b => b[0]))
  })

  it('has no broken vertex', () => {
    for (const g of [data.body, data.hull]) {
      const { position: p, normal: n, color: c, skinIndex: s } = g.attributes as Record<string, BufferAttribute>
      let bad = 0
      for (let i = 0; i < p!.count; i++) {
        if (![p!.getX(i), p!.getY(i), p!.getZ(i), c!.getX(i)].every(Number.isFinite) || Math.abs(Math.hypot(n!.getX(i), n!.getY(i), n!.getZ(i)) - 1) > 0.05 || s!.getX(i) >= SCRAPPER_BONES.length) bad++
      }
      expect(bad).toBe(0)
    }
  })

  it('stands on the floor in his rest pose, his soles where `plantFeet` has them', () => {
    data.body.computeBoundingBox()
    const box = data.body.boundingBox!
    expect(box.min.y).toBeCloseTo(0, 2)
    expect(box.max.y).toBeLessThan(2.75)
    const ankle = data.bones.find(b => b[0] === 'footL')!
    const sole = pieces.get('soleL')!.map(k => new Vector3().fromBufferAttribute(pos, k).sub(new Vector3(ankle[1], ankle[2], ankle[3])))
    expect(Math.min(...sole.map(v => v.y))).toBeCloseTo(-SOLE.down, 2)
    expect(Math.max(...sole.map(v => v.z))).toBeCloseTo(SOLE.toe, 1)
    expect(Math.min(...sole.map(v => v.z))).toBeCloseTo(SOLE.heel, 1)
  })

  it('keeps both boots flat on the floor whatever he does, not sunk into it (owner, 2026-12-23)', () => {
    const r = buildSculptedRig(data)
    const lowest = (t: string): number => Math.min(...seen(r, new RegExp(`^(sole|toecap|boot)${t}$`), `foot${t}`, 'hips')
      .map(v => v.applyMatrix4(r.bones.hips!.matrixWorld).y))
    for (const act of ACTS) {
      if (act === 'air') continue
      for (const k of [0, 0.5, 1]) {
        for (const t of [0.2, 0.45, 0.9]) {
          poseBoss(r, 'scrapper', t, act, k)
          const [a, b] = [lowest('L'), lowest('R')]
          expect(Math.min(a, b), `${act} ${k} ${t}`).toBeGreaterThan(-0.01)
          expect(Math.min(a, b), `${act} ${k} ${t}`).toBeLessThan(0.01)
          if (act !== 'walk') expect(Math.max(a, b), `${act} ${k} ${t}: the other boot`).toBeLessThan(0.02)
        }
      }
    }
  })

  it('has no two surfaces fighting for one plane', () => {
    const idx = data.body.index!.array
    let o = 0
    const parts = data.parts.map(([, n]) => {
      const g = new BufferGeometry()
      g.setAttribute('position', pos)
      g.setIndex(new BufferAttribute(idx.slice(o, o += n * 3), 1))
      return g
    })
    const names = coplanarPairs(parts, 0.004).map(q => `${data.parts[q.a]![0]} / ${data.parts[q.b]![0]}`)
    expect([...new Set(names)]).toEqual([])
  })

  it('takes every pose exactly as the drawn one does', () => {
    const was = drawnBossRig('scrapper')
    const now = buildSculptedRig(data)
    const q = new Quaternion()
    const a = new Vector3()
    const b = new Vector3()
    for (const act of ACTS) {
      for (const k of [0, 0.5, 1]) {
        for (const r of [was, now]) {
          poseBoss(r, 'scrapper', 1.3, act, k)
          r.root.updateMatrixWorld(true)
        }
        for (const [name] of SCRAPPER_BONES) {
          expect(now.bones[name]!.quaternion.angleTo(q.copy(was.bones[name]!.quaternion)), `${act} ${k} ${name}`).toBeLessThan(1e-6)
          expect(now.bones[name]!.getWorldPosition(a).distanceTo(was.bones[name]!.getWorldPosition(b)), `${act} ${k} ${name}`).toBeLessThan(1e-6)
        }
      }
    }
  })

  it('shows his engine\'s fire inside his weak spot', () => {
    const w = BOSS_WEAK.scrapper
    const s = BOSSES.scrapper.scale
    const mid = new Vector3()
    for (const k of pieces.get('core')!) mid.add(new Vector3().fromBufferAttribute(pos, k))
    mid.divideScalar(pieces.get('core')!.length)
    expect(mid.distanceTo(new Vector3(0, w.up / s, w.fwd / s))).toBeLessThan(w.r / s)
  })
})

describe('his arms go through nothing', () => {
  it('in the poses of the fight', () => {
    const r = buildSculptedRig(data)
    for (const act of ACTS) {
      for (const k of [0, 0.25, 0.5, 0.75, 1]) {
        poseBoss(r, 'scrapper', 0.7, act, k)
        for (const [arm, names] of [['elbowL', LEFT], ['elbowR', RIGHT]] as const) {
          expect(Math.min(...seen(r, names, arm, 'head').map(helm)), `${act} ${k} ${arm} head`).toBeGreaterThan(-0.02)
          expect(Math.min(...seen(r, names, arm, 'chest').map(barrel)), `${act} ${k} ${arm} barrel`).toBeGreaterThan(-0.06)
        }
      }
    }
  })

  it('scratching his head: a tip of the magnet lies on the dome, all through the rub', () => {
    const r = buildSculptedRig(data)
    let nearest = 9
    for (let t = 0; t < 0.45; t += 0.03) {
      poseBoss(r, 'scrapper', t, 'idle', 0)
      poseScratch(r, t, 1, true)
      const d = Math.min(...seen(r, LEFT, 'elbowL', 'head').map(helm))
      expect(d, `at ${t.toFixed(2)}`).toBeGreaterThan(-0.012)
      nearest = Math.min(nearest, d)
      expect(Math.min(...seen(r, LEFT, 'elbowL', 'chest').map(barrel))).toBeGreaterThan(-0.02)
    }
    expect(nearest).toBeLessThan(0.03)
  })

  it('and he eases into it', () => {
    const r = buildSculptedRig(data)
    const at = (k: number): Quaternion => {
      poseBoss(r, 'scrapper', 1, 'idle', 0)
      poseScratch(r, 1, k, true)
      return r.bones.shoulderL!.quaternion.clone()
    }
    const whole = at(0).angleTo(at(1))
    expect(at(0).angleTo(at(0.5))).toBeCloseTo(whole / 2, 3)
  })
})
