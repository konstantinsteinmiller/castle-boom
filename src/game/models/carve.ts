import { BufferAttribute, BufferGeometry, Vector3, type Mesh } from 'three'
import type { Rig } from './kit'
import type { SculptData } from './sculpted'

/**
 * ─── Things a sculpted one holds, as things of their own ─────────────────────
 *
 * What a sculpt carries on one bone (the Icebreaker's boulder, its shield) cut
 * out of its body, so what flies or falls apart IS what it held: its colours,
 * its glow, its ink. Each chunk is centred on its own middle; `at` is where
 * that sits on the bone.
 */
export interface Chunk { toon: BufferGeometry; glow: BufferGeometry; hull: BufferGeometry; at: Vector3 }

const _v = new Vector3()

/** `cuts`: a chunk each, by its pieces' names. What none of them names (and the
 *  ink) goes with the chunk it is nearest to. Null for one drawn in code. */
export const carve = (rig: Rig, bone: string, cuts: readonly RegExp[]): Chunk[] | null => {
  const parts = rig.mesh.userData.parts as SculptData['parts'] | undefined
  if (!parts) return null
  const sk = rig.mesh.skeleton
  const k = sk.bones.findIndex(b => b.name === bone)
  const inverse = sk.boneInverses[k]!
  const body = rig.mesh.geometry
  const glowFrom = body.groups[1]?.start ?? Infinity
  type Bag = { toon: number[]; glow: number[]; hull: number[]; sum: Vector3; n: number }
  const bags: Bag[] = cuts.map(() => ({ toon: [], glow: [], hull: [], sum: new Vector3(), n: 0 }))
  const loose: Array<{ into: 'toon' | 'glow' | 'hull'; tris: number[] }> = []

  let at = 0
  for (const [name, tris] of parts) {
    const own = body.attributes.skinIndex!.getX(body.index!.getX(at)) === k
    if (own) {
      const list = Array.from({ length: tris * 3 }, (_, i) => body.index!.getX(at + i))
      const into = at >= glowFrom ? 'glow' : 'toon'
      const b = bags[cuts.findIndex(c => c.test(name))]
      if (b) {
        b[into].push(...list)
        for (const v of list) b.sum.add(_v.fromBufferAttribute(body.attributes.position!, v))
        b.n += list.length
      } else loose.push({ into, tris: list })
    }
    at += tris * 3
  }
  const hull = (rig.outline as Mesh).geometry
  const ink: number[] = []
  for (let i = 0; i < hull.index!.count; i++) if (hull.attributes.skinIndex!.getX(hull.index!.getX(i)) === k) ink.push(hull.index!.getX(i))
  loose.push({ into: 'hull', tris: ink })

  const mid = bags.map(b => b.sum.clone().divideScalar(Math.max(1, b.n)))
  for (const l of loose) {
    const geo = l.into === 'hull' ? hull : body
    for (const c of islands(geo, l.tris)) {
      const m = new Vector3()
      for (const v of c) m.add(_v.fromBufferAttribute(geo.attributes.position!, v))
      m.divideScalar(c.length)
      let best = 0
      mid.forEach((q, i) => { if (q.distanceToSquared(m) < mid[best]!.distanceToSquared(m)) best = i })
      bags[best]![l.into].push(...c)
    }
  }
  return bags.map((b, i) => {
    const c = mid[i]!
    const cut = (geo: BufferGeometry, idx: number[]): BufferGeometry => {
      const g = new BufferGeometry()
      for (const name of ['position', 'normal', 'color', 'outlinePull']) {
        const a = geo.attributes[name]
        if (!a) continue
        const out = new Float32Array(idx.length * a.itemSize)
        idx.forEach((v, j) => { for (let q = 0; q < a.itemSize; q++) out[j * a.itemSize + q] = a.getComponent(v, q) })
        g.setAttribute(name, new BufferAttribute(out, a.itemSize))
      }
      return g.translate(-c.x, -c.y, -c.z)
    }
    return { toon: cut(body, b.toon), glow: cut(body, b.glow), hull: cut(hull, b.hull), at: c.clone().applyMatrix4(inverse) }
  })
}

/** The triangles `tris` (corner indices), by what hangs together. */
const islands = (geo: BufferGeometry, tris: readonly number[]): number[][] => {
  const p = geo.attributes.position!
  const to: number[] = []
  const root = (i: number): number => { while (to[i] !== i) i = to[i] = to[to[i]!]!; return i }
  const ids = new Map<string, number>()
  const id = tris.map((v) => {
    const key = `${Math.round(p.getX(v) * 2000)},${Math.round(p.getY(v) * 2000)},${Math.round(p.getZ(v) * 2000)}`
    let n = ids.get(key)
    if (n === undefined) { n = to.length; to.push(n); ids.set(key, n) }
    return n
  })
  for (let i = 0; i < id.length; i += 3) {
    to[root(id[i + 1]!)] = root(id[i]!)
    to[root(id[i + 2]!)] = root(id[i]!)
  }
  const out = new Map<number, number[]>()
  for (let i = 0; i < id.length; i += 3) {
    const r = root(id[i]!)
    if (!out.has(r)) out.set(r, [])
    out.get(r)!.push(tris[i]!, tris[i + 1]!, tris[i + 2]!)
  }
  return [...out.values()]
}
