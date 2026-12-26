import {
  Bone, BufferAttribute, BufferGeometry, Color, Float32BufferAttribute, Group, Skeleton, SkinnedMesh, Uint8BufferAttribute, Vector3, type Quaternion
} from 'three'
import { MASTER_BONES, SCRAPPER_BONES } from './masterBones'
import { VEX_BONES } from './vexBones'
import { BRUTE_BONES, ICE_BONES, BULWARK_BONES, NIGHT_BONES, GM_BONES, GYRO_BONES, HERO_BONES, HOUND_BONES, LODE_BONES, PUFFER_BONES, RIVAL_BONES, SENTINEL_BONES, WARDEN_BONES, SPIDER_BONES, STALKER_BONES, WYRM_BONES, type BoneList } from './figureBones'
import { heroGloss } from './hero'
import { cockpitGlass } from './vexGlass'
import { shieldGlass } from './shieldGlass'
import { sceneQuality } from '../engine/quality'
import { outlineMat, rigGlow, rigToon } from './toon'
import { buildArcs, type Spark } from '../fx/arcs'
import { buildMuzzleFire } from '../fx/muzzleFire'
import type { Rig } from './kit'

/**
 * ─── Sculpted bosses ─────────────────────────────────────────────────────────
 *
 * A boss modelled and vertex-painted in Blender (tools/blender/) on the Core
 * Masters' own skeleton (or the Scrapyard Master's, or Dr. Vex's). It comes back as the same `Rig` the drawn-in-code
 * bosses are (one skinned body with a toon and a glow group, one outline hull,
 * the same bones and materials), so every pose, spring and attack drives it
 * unchanged. The file's layout is written down in
 * tools/blender/export_sculpt.py.
 */

export interface SculptData {
  /** The lit body and the glowing parts, as two groups of one geometry. */
  body: BufferGeometry
  /** The outline's own, thinned-out closed hull. */
  hull: BufferGeometry
  outline: number
  tris: { toon: number; glow: number; hull: number }
  /** Each bone's place in the bind pose, as the sculpt was made for it: the
   *  skeleton's, then his own that spin (`extra.spin`). */
  bones: Array<[name: string, x: number, y: number, z: number]>
  /** The body's pieces in index order: name and triangle count. */
  parts: Array<[name: string, tris: number]>
  bytes: number
  /** What else its script wrote down (`EXTRA`). */
  extra: Record<string, number[]>
}

interface MeshHead { at: number; verts: number; tris: number; parts: Array<[string, number]> }
interface Head {
  bones: SculptData['bones']
  scale: number
  pull: number
  outline: number
  extra?: SculptData['extra']
  meshes: Record<'toon' | 'glow' | 'hull', MeshHead>
}

const pad4 = (n: number): number => (n + 3) & ~3

/** Read a packed sculpt (one download shared by every rig built from it). */
export const parseSculpt = (buf: ArrayBuffer): SculptData => {
  const n = new DataView(buf).getUint32(0, true)
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as Head
  const base = 4 + n
  // sRGB bytes → the linear floats three's vertex colours are read as
  const lin = new Float32Array(256)
  const c = new Color()
  for (let i = 0; i < 256; i++) lin[i] = c.setRGB(i / 255, 0, 0, 'srgb').r

  const read = (m: MeshHead, pulled: boolean) => {
    const v = m.verts
    let at = base + m.at
    const p16 = new Int16Array(buf, at, v * 4)
    at += v * 8
    const n8 = new Int8Array(buf, at, v * 4)
    at += v * 4
    const c8 = new Uint8Array(buf, at, v * 4)
    at += v * 4
    const q8 = pulled ? new Uint8Array(buf, at, v) : null
    if (pulled) at += pad4(v)
    return { v, p16, n8, c8, q8, idx: new Uint16Array(buf, at, m.tris * 3) }
  }

  /** One geometry of several meshes, each a material group. */
  const build = (list: Array<ReturnType<typeof read>>): BufferGeometry => {
    const total = list.reduce((s, m) => s + m.v, 0)
    const count = list.reduce((s, m) => s + m.idx.length, 0)
    const pos = new Float32Array(total * 3)
    const nor = new Float32Array(total * 3)
    const col = new Float32Array(total * 3)
    const skin = new Uint8Array(total * 4)
    const weight = new Uint8Array(total * 4)
    const pull = new Float32Array(total)
    const index = total > 65535 ? new Uint32Array(count) : new Uint16Array(count)
    const g = new BufferGeometry()
    let o = 0
    let at = 0
    list.forEach((m, k) => {
      for (let i = 0; i < m.v; i++) {
        const w = o + i
        for (let a = 0; a < 3; a++) {
          pos[w * 3 + a] = m.p16[i * 4 + a]! * head.scale
          nor[w * 3 + a] = m.n8[i * 4 + a]! / 127
          col[w * 3 + a] = lin[m.c8[i * 4 + a]!]!
        }
        skin[w * 4] = m.c8[i * 4 + 3]!
        weight[w * 4] = 255
        if (m.q8) pull[w] = m.q8[i]! * head.pull
      }
      for (let i = 0; i < m.idx.length; i++) index[at + i] = m.idx[i]! + o
      if (list.length > 1) g.addGroup(at, m.idx.length, k)
      o += m.v
      at += m.idx.length
    })
    g.setAttribute('position', new Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new Float32BufferAttribute(nor, 3))
    g.setAttribute('color', new Float32BufferAttribute(col, 3))
    g.setAttribute('skinIndex', new Uint8BufferAttribute(skin, 4))
    g.setAttribute('skinWeight', new BufferAttribute(weight, 4, true))
    g.setAttribute('outlinePull', new Float32BufferAttribute(pull, 1))
    g.setIndex(new BufferAttribute(index, 1))
    // (Every rig of him draws this one: `dropGeometry`)
    g.userData.shared = true
    return g
  }

  const { toon, glow, hull } = head.meshes
  return {
    body: build([read(toon, false), read(glow, false)]),
    hull: build([read(hull, true)]),
    outline: head.outline,
    tris: { toon: toon.tris, glow: glow.tris, hull: hull.tris },
    bones: head.bones,
    parts: [...toon.parts, ...glow.parts],
    bytes: buf.byteLength,
    extra: head.extra ?? {}
  }
}

const loads = new Map<string, Promise<SculptData>>()
export const loadSculpt = (url: string): Promise<SculptData> => {
  let p = loads.get(url)
  if (!p) {
    p = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`[sculpt] ${url}: ${r.status}`)
      return r.arrayBuffer()
    }).then(parseSculpt)
    // A failed download may be tried again
    p.catch(() => loads.delete(url))
    loads.set(url, p)
  }
  return p
}

/** The skeleton it was made for: the Crimson's has a mane, Dr. Vex's a cockpit, the Masters' a waist, the Scrapyard Master's none of them. */
export const skeletonOf = (d: Pick<SculptData, 'bones'>): BoneList => {
  const has = (name: string): boolean => d.bones.some(b => b[0] === name)
  if (has('tail3')) return RIVAL_BONES
  if (has('giant')) return GM_BONES
  if (has('boulder')) return has('jaw') ? ICE_BONES : BRUTE_BONES
  if (has('scrap0')) return LODE_BONES
  if (has('ankleL')) return HERO_BONES
  if (has('pawFL')) return HOUND_BONES
  if (has('abdomen')) return SPIDER_BONES
  if (has('seg0')) return WYRM_BONES
  if (has('crown')) return PUFFER_BONES
  if (has('cape0')) return STALKER_BONES
  if (has('gimbal')) return GYRO_BONES
  if (has('beltFL')) return SENTINEL_BONES
  if (has('sacL')) return WARDEN_BONES
  if (has('pane')) return BULWARK_BONES
  if (has('earL')) return NIGHT_BONES
  return has('dome') ? VEX_BONES : has('spine') ? MASTER_BONES : SCRAPPER_BONES
}

/** A rig of its own (bones, materials) over the sculpt's shared geometry.
 *  `height` is the drawn boss's (the telegraph ring and the shield are sized by
 *  it): the Masters', unless the file says another. */
export const buildSculptedRig = (d: SculptData, height = d.extra.height?.[0] ?? 1.6): Rig => {
  const list: Bone[] = []
  const bones: Record<string, Bone> = {}
  const rest: Record<string, { p: Vector3; q: Quaternion }> = {}
  for (const [name, parent, p, turn] of skeletonOf(d)) {
    const b = new Bone()
    b.name = name
    b.position.set(p[0], p[1], p[2])
    if (turn) b.rotation.set(turn[0], turn[1], turn[2])
    if (parent) bones[parent]!.add(b)
    bones[name] = b
    rest[name] = { p: b.position.clone(), q: b.quaternion.clone() }
    list.push(b)
  }
  // Bones of his own that never stop turning (the Gale Master's turbines), eight
  // numbers each: the bone it hangs on, where, the axis, how fast (rad/s). Set
  // as he is drawn, so they turn in every state and place; a pose never sees them.
  const spin = d.extra.spin ?? []
  const spun: Array<{ b: Bone; at: Vector3; axis: Vector3; rate: number }> = []
  for (let i = 0; i + 7 < spin.length; i += 8) {
    const [on, x, y, z, ax, ay, az, rate] = spin.slice(i, i + 8) as [number, number, number, number, number, number, number, number]
    const b = new Bone()
    b.position.set(x, y, z)
    b.updateMatrix()
    b.matrixAutoUpdate = false
    list[on]!.add(b)
    list.push(b)
    spun.push({ b, at: b.position, axis: new Vector3(ax, ay, az), rate })
  }
  const top = list[0]!
  top.updateMatrixWorld(true)
  const skeleton = new Skeleton(list)
  // (Flux's make wears his gloss: `extra.gloss`)
  const material = d.extra.gloss ? heroGloss() : rigToon()
  // A body its own room's light would dull (gold under the Volt arena's purple)
  if (d.extra.light) material.color.setRGB(d.extra.light[0]!, d.extra.light[1]!, d.extra.light[2]!)
  const glowMaterial = rigGlow()
  const mesh = new SkinnedMesh(d.body, [material, glowMaterial])
  // (By name, for what is cut out of it: `carve.ts`)
  mesh.userData.parts = d.parts
  mesh.add(top)
  mesh.bind(skeleton)
  mesh.frustumCulled = false
  if (spun.length) {
    mesh.onBeforeRender = () => {
      const t = performance.now() / 1000
      for (const q of spun) q.b.matrix.makeRotationAxis(q.axis, (t * q.rate) % (Math.PI * 2)).setPosition(q.at)
    }
  }
  const outline = new SkinnedMesh(d.hull, outlineMat(d.outline, undefined, true))
  outline.bind(skeleton, mesh.bindMatrix)
  outline.frustumCulled = false
  outline.renderOrder = -1
  const root = new Group()
  root.add(mesh, outline)
  // Lightning that crackles off him, whatever he does: ten numbers a ball (its
  // bone, middle, radius, which way, how far, how many)
  const arcs = d.extra.arcs ?? []
  const at = new Map<number, Spark[]>()
  for (let i = 0; i + 9 < arcs.length; i += 10) {
    const [bone, x, y, z, r, dx, dy, dz, len, n] = arcs.slice(i, i + 10) as [number, number, number, number, number, number, number, number, number, number]
    at.set(bone, [...(at.get(bone) ?? []), { x, y, z, r, dx, dy, dz, len, n }])
  }
  // (There as much as he is: he fades out of a blink.)
  for (const [bone, sparks] of at) list[bone]!.add(buildArcs(sparks, () => (glowMaterial.transparent ? glowMaterial.opacity : 1)))
  // Fire that burns on him, whatever he does (the Blaze Master's cannon)
  const fires = d.extra.fires ?? []
  for (let i = 0; i + 9 < fires.length; i += 10) {
    const [bone, x, y, z, r, dx, dy, dz, len, n] = fires.slice(i, i + 10) as [number, number, number, number, number, number, number, number, number, number]
    list[bone]!.add(buildMuzzleFire({ x, y, z, r, dx, dy, dz, len, n }, () => glowMaterial.color.g))
  }
  // Dr. Vex's cockpit: see-through, so no part of the sculpt itself
  if (bones.dome) bones.dome.add(cockpitGlass())
  // The panes in the Sentinel's drones' shields
  if (bones.beltFL && sceneQuality() !== 'low') for (const k of [0, 1, 2]) bones[`drone${k}`]!.add(shieldGlass())
  // Authored with its "R" bones at +X, as Flux is: turned about once, inside its root (`buildHero`)
  if (d.extra.mirror) {
    const mirror = new Group()
    mirror.scale.x = -1
    mirror.add(...root.children)
    root.add(mirror)
  }
  // Drawn larger than it was made (the Steel Hound)
  const size = d.extra.scale?.[0] ?? 1
  root.scale.setScalar(size)
  if (!d.body.boundingBox) d.body.computeBoundingBox()
  const crown = Math.max(0, d.body.boundingBox!.max.y * size - height)
  return { root, mesh, outline, bones, rest, material, glowMaterial, height, crown }
}
