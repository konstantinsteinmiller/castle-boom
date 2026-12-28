// Vex's cargo pod (models/cargoPod.ts). (Owner, 2026-12-26) It clipped into
// the round hall's wall, and carried triangles no player can ever see. It
// stands clear of the wall now, and `podSeen.ts` says which triangles are
// drawn. That table is worked out here: eyes all round the pod wherever Flux
// can stand, jump or climb, and high up where it falls from; a triangle is
// kept when any of them sees it. After a change to the pod's parts, run
//   POD_SEEN=1 npx vitest run tests/game/cargoPod.test.ts
// which writes the table anew.
import { writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { BufferGeometry } from 'three'
import { cargoPodParts, podGeometry, podSees, POD_BACK, POD_INK, LID_LIFT } from '@/game/models/cargoPod'
import { POD_SEEN } from '@/game/models/podSeen'
import { generateWakeUpCall } from '@/game/world/stages/tutorial'
import { CELL } from '@/game/world/levelGen'

type V = readonly [number, number, number]
interface Tri { a: V; b: V; c: V; n: V }

/** A geometry's triangles, its vertices pushed out along their normals. */
const tris = (g: BufferGeometry, out = 0): Tri[] => {
  const p = g.attributes.position!
  const nor = g.attributes.normal!
  const at = (i: number): V => [p.getX(i) + nor.getX(i) * out, p.getY(i) + nor.getY(i) * out, p.getZ(i) + nor.getZ(i) * out]
  const list: Tri[] = []
  for (let k = 0; k < g.index!.count; k += 3) {
    const [a, b, c] = [at(g.index!.getX(k)), at(g.index!.getX(k + 1)), at(g.index!.getX(k + 2))]
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const
    list.push({ a, b, c, n: [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]] })
  }
  return list
}
const faces = (t: Tri, e: V): boolean => (e[0] - t.a[0]) * t.n[0] + (e[1] - t.a[1]) * t.n[1] + (e[2] - t.a[2]) * t.n[2] > 0

/** Whether triangle `t` cuts the way from `e` to `p` short of `p`. */
const cuts = (t: Tri, e: V, p: V): boolean => {
  const d0 = (e[0] - t.a[0]) * t.n[0] + (e[1] - t.a[1]) * t.n[1] + (e[2] - t.a[2]) * t.n[2]
  const d1 = (p[0] - t.a[0]) * t.n[0] + (p[1] - t.a[1]) * t.n[1] + (p[2] - t.a[2]) * t.n[2]
  // (Only faces that are drawn hide: those toward the eye)
  if (d0 <= 0 || d1 >= 0) return false
  const k = d0 / (d0 - d1)
  if (k > 0.998) return false
  const q = [e[0] + (p[0] - e[0]) * k, e[1] + (p[1] - e[1]) * k, e[2] + (p[2] - e[2]) * k] as const
  const side = (a: V, b: V): number =>
    ((b[1] - a[1]) * (q[2] - a[2]) - (b[2] - a[2]) * (q[1] - a[1])) * t.n[0] +
    ((b[2] - a[2]) * (q[0] - a[0]) - (b[0] - a[0]) * (q[2] - a[2])) * t.n[1] +
    ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])) * t.n[2]
  return side(t.a, t.b) >= 0 && side(t.b, t.c) >= 0 && side(t.c, t.a) >= 0
}

/** Where an eye can be: from the wall on one side round to the other, sliding,
 *  standing, jumping, up on a platform. */
const eyes = (fine: boolean): V[] => {
  const list: V[] = []
  for (let deg = -8; deg <= 188; deg += fine ? 7 : 28) {
    for (const [r, h] of [[1.7, 0.7], [1.7, 1.4], [2.2, 2.6], [4, 0.7], [4, 1.4], [4, 3], [9, 1.4], [9, 4.6], [18, 4.6]] as const) {
      const [x, z] = [Math.cos(deg * Math.PI / 180) * r, 0.5 + Math.sin(deg * Math.PI / 180) * r]
      if (z > -POD_BACK + 0.3) list.push([x, h, z])
    }
  }
  return list
}

/** Per triangle of `of`: seen from anywhere. `back`: the ink's hull, drawn by its faces away from the eye. */
const seen = (of: Tri[], cover: Tri[], from: V[], back: boolean): boolean[] => {
  const got = of.map(() => false)
  for (const e of from) {
    const front = cover.filter(t => faces(t, e))
    // What hid the last point most likely hides the next.
    let last: Tri | null = null
    of.forEach((t, n) => {
      if (got[n] || faces(t, e) === back) return
      const m: V = [(t.a[0] + t.b[0] + t.c[0]) / 3, (t.a[1] + t.b[1] + t.c[1]) / 3, (t.a[2] + t.b[2] + t.c[2]) / 3]
      for (const c of [m, t.a, t.b, t.c]) {
        const p: V = [c[0] * 0.9 + m[0] * 0.1, c[1] * 0.9 + m[1] * 0.1, c[2] * 0.9 + m[2] * 0.1]
        if (p[1] < 0 || (last && cuts(last, e, p))) continue
        const by = front.find(q => q !== t && cuts(q, e, p))
        if (by) { last = by; continue }
        got[n] = true
        return
      }
    })
  }
  return got
}

const survey = (fine: boolean): { body: boolean[]; ink: boolean[]; glow: boolean[] } => {
  const g = podGeometry(true)
  const body = tris(g.body)
  const glow = tris(g.glow)
  const cover = [...body, ...glow]
  const from = eyes(fine)
  return { body: seen(body, cover, from, false), glow: seen(glow, cover, from, false), ink: seen(tris(g.body, POD_INK), cover, from, true) }
}

/** …and its neighbours: every triangle that shares a corner with a seen one. */
const grown = (g: BufferGeometry, on: boolean[]): boolean[] => {
  const p = g.attributes.position!
  const key = (k: number): string => { const i = g.index!.getX(k); return [p.getX(i), p.getY(i), p.getZ(i)].map(v => v.toFixed(3)).join() }
  const lit = new Set<string>()
  on.forEach((v, n) => { if (v) for (let c = 0; c < 3; c++) lit.add(key(n * 3 + c)) })
  return on.map((_, n) => [0, 1, 2].filter(c => lit.has(key(n * 3 + c))).length >= 2)
}
const hex = (on: boolean[]): string => {
  let s = ''
  for (let n = 0; n < on.length; n += 4) s += [0, 1, 2, 3].reduce((v, k) => v | (on[n + k] ? 1 << k : 0), 0).toString(16)
  return s
}

if (process.env.POD_SEEN) {
  it('writes the table', () => {
    const g = podGeometry(true)
    const s = survey(true)
    const line = (k: string, v: string) => `  ${k}: '${v}'`
    writeFileSync('src/game/models/podSeen.ts', `/**
 * Which of the cargo pod's triangles a player can ever see (\`cargoPod.ts\`), a
 * bit each, four to a hex digit: its painted body, its ink line's hull, its
 * burning core. Written by \`tests/game/cargoPod.test.ts\` (POD_SEEN=1).
 */
export const POD_SEEN = {
${line('body', hex(grown(g.body, s.body)))},
${line('ink', hex(grown(g.body, s.ink)))},
${line('glow', hex(grown(g.glow, s.glow)))}
}
`)
  }, 120000)
} else {
  describe('the cargo pod', () => {
    it('draws every triangle a player can see, and leaves a good part of the rest out', () => {
      const g = podGeometry(true)
      const s = survey(false)
      for (const [k, on] of Object.entries(s) as Array<[keyof typeof s, boolean[]]>) {
        expect(POD_SEEN[k].length, k).toBe(Math.ceil(on.length / 4))
        expect(on.filter((v, n) => v && !podSees(POD_SEEN[k], n)), k).toEqual([])
      }
      const count = (o: ReturnType<typeof podGeometry>): number => (o.body.index!.count + o.ink.index!.count + o.glow.index!.count) / 3
      expect(count(podGeometry())).toBeLessThan(count({ ...g }) * 0.8)
    }, 20000)

    it('stands clear of every wall and doorway, and of the floor', () => {
      const map = generateWakeUpCall(1)
      const pod = map.cargoPod!
      const r = map.rooms[pod.room]!
      let low = Infinity
      let near = Infinity
      let door = Infinity
      const [c, s] = [Math.cos(pod.yaw), Math.sin(pod.yaw)]
      // Its room's way on into the round hall: nothing of the pod in front of it.
      const way = map.doors.find(d => d.from === pod.room && d.to === 2)!
      const parts = cargoPodParts()
      for (const g of [...parts.toon, ...parts.glow, parts.beacon]) {
        const p = g.attributes.position!
        for (let i = 0; i < p.count; i++) {
          const [x, z] = [pod.x + p.getX(i) * c + p.getZ(i) * s, pod.z - p.getX(i) * s + p.getZ(i) * c]
          near = Math.min(near, x - r.x0 * CELL, z - r.z0 * CELL, (r.x0 + r.w) * CELL - x, (r.z0 + r.h) * CELL - z)
          door = Math.min(door, z - (way.j + 1) * CELL)
        }
      }
      const lid = parts.toon.at(-2)!.attributes.position!
      for (let i = 0; i < lid.count; i++) low = Math.min(low, lid.getY(i))
      expect(near).toBeGreaterThan(0.2)
      expect(door).toBeGreaterThan(0.5)
      expect(low).toBeGreaterThan(LID_LIFT * 0.3)
    })
  })
}
