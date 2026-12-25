import { Bone, BufferAttribute, BufferGeometry, Group, Skeleton, SkinnedMesh, Vector3, type Mesh } from 'three'
import type { Rig } from './kit'
import type { BoneList } from './figureBones'
import { rigGlow, rigToon } from './toon'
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

interface Own { body: BufferGeometry; hull: BufferGeometry }
const cutOut = new WeakMap<BufferGeometry, Map<string, Own>>()

/**
 * What a sculpt carries on one bone as a figure of its own (the Puffer
 * Matriarch's little ones, let go), on the skeleton `bones`: `of` says which of
 * them each piece hangs on, by its name; the ink goes with the piece it lies
 * on. Its middle is the bone's. Null for one drawn in code.
 */
export const cutRig = (rig: Rig, bone: string, bones: BoneList, of: (piece: string) => string, height: number): Rig | null => {
  const parts = rig.mesh.userData.parts as SculptData['parts'] | undefined
  if (!parts || !rig.outline) return null
  let cuts = cutOut.get(rig.mesh.geometry)
  if (!cuts) cutOut.set(rig.mesh.geometry, cuts = new Map())
  let own = cuts.get(bone)
  if (!own) cuts.set(bone, own = cutGeometry(rig, bone, bones.map(b => b[0]), of, parts))

  const list: Bone[] = []
  const byName: Record<string, Bone> = {}
  const rest: Rig['rest'] = {}
  for (const [name, parent, p] of bones) {
    const b = new Bone()
    b.name = name
    b.position.set(p[0], p[1], p[2])
    if (parent) byName[parent]!.add(b)
    byName[name] = b
    rest[name] = { p: b.position.clone(), q: b.quaternion.clone() }
    list.push(b)
  }
  list[0]!.updateMatrixWorld(true)
  const skeleton = new Skeleton(list)
  const material = rigToon()
  material.color.copy(rig.material.color)
  const glowMaterial = rigGlow()
  const mesh = new SkinnedMesh(own.body, [material, glowMaterial])
  mesh.add(list[0]!)
  mesh.bind(skeleton)
  const outline = new SkinnedMesh(own.hull, rig.outline.material)
  outline.bind(skeleton, mesh.bindMatrix)
  outline.renderOrder = -1
  mesh.frustumCulled = outline.frustumCulled = false
  const root = new Group()
  root.add(mesh, outline)
  return { root, mesh, outline, bones: byName, rest, material, glowMaterial, height }
}

const cutGeometry = (rig: Rig, bone: string, names: string[], of: (piece: string) => string, parts: SculptData['parts']): Own => {
  const sk = rig.mesh.skeleton
  const k = sk.bones.findIndex(b => b.name === bone)
  const inverse = sk.boneInverses[k]!
  const body = rig.mesh.geometry
  const hull = rig.outline!.geometry
  const glowFrom = body.groups[1]?.start ?? Infinity
  /** Corners by group, and which of its bones each vertex hangs on. */
  const tris: [number[], number[]] = [[], []]
  const hangs = new Map<number, number>()
  let at = 0
  for (const [name, n] of parts) {
    if (body.attributes.skinIndex!.getX(body.index!.getX(at)) === k) {
      const on = Math.max(0, names.indexOf(of(name)))
      for (let i = at; i < at + n * 3; i++) {
        const v = body.index!.getX(i)
        tris[at >= glowFrom ? 1 : 0].push(v)
        hangs.set(v, on)
      }
    }
    at += n * 3
  }
  const pick = (geo: BufferGeometry, groups: number[][], on: (v: number) => number): BufferGeometry => {
    const to = new Map<number, number>()
    const idx = groups.flat().map((v) => { if (!to.has(v)) to.set(v, to.size); return to.get(v)! })
    const g = new BufferGeometry()
    for (const name of ['position', 'normal', 'color', 'outlinePull']) {
      const a = geo.attributes[name]
      if (!a) continue
      const out = new Float32Array(to.size * a.itemSize)
      for (const [v, j] of to) for (let q = 0; q < a.itemSize; q++) out[j * a.itemSize + q] = a.getComponent(v, q)
      g.setAttribute(name, new BufferAttribute(out, a.itemSize))
    }
    const skin = new Uint8Array(to.size * 4)
    const weight = new Uint8Array(to.size * 4)
    for (const [v, j] of to) { skin[j * 4] = on(v); weight[j * 4] = 255 }
    g.setAttribute('skinIndex', new BufferAttribute(skin, 4))
    g.setAttribute('skinWeight', new BufferAttribute(weight, 4, true))
    g.setIndex(new BufferAttribute(new Uint16Array(idx), 1))
    if (groups.length > 1) {
      let o = 0
      groups.forEach((q, m) => { g.addGroup(o, q.length, m); o += q.length })
    }
    ;(g.attributes.position as BufferAttribute).applyMatrix4(inverse)
    return g
  }
  // The ink, a hull at a time, with the vertex it lies nearest to
  const ink: number[] = []
  for (let i = 0; i < hull.index!.count; i++) if (hull.attributes.skinIndex!.getX(hull.index!.getX(i)) === k) ink.push(hull.index!.getX(i))
  const inked = new Map<number, number>()
  const near = new Vector3()
  for (const shell of islands(hull, ink)) {
    const votes = new Map<number, number>()
    for (let i = 0; i < shell.length; i += Math.max(1, Math.floor(shell.length / 9))) {
      _v.fromBufferAttribute(hull.attributes.position!, shell[i]!)
      let best = Infinity
      let on = 0
      for (const [v, b] of hangs) {
        const d = near.fromBufferAttribute(body.attributes.position!, v).distanceToSquared(_v)
        if (d < best) { best = d; on = b }
      }
      votes.set(on, (votes.get(on) ?? 0) + 1)
    }
    const on = [...votes].reduce((a, b) => (b[1] > a[1] ? b : a))[0]
    for (const v of shell) inked.set(v, on)
  }
  return { body: pick(body, tris, v => hangs.get(v)!), hull: pick(hull, [ink], v => inked.get(v)!) }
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
