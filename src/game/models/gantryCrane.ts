import { Bone, BoxGeometry, BufferGeometry, Color, Float32BufferAttribute, Group, Mesh, Skeleton, SkinnedMesh, Sphere, Uint16BufferAttribute, type Object3D } from 'three'
import { bbox, bcyl, bdisc, merge, openPost, paint, sph, stripUv, torus, tube, withoutTops, xform } from './kit'
import { toonVC, glowVC, outlineMat, skinTwin, OUTLINE_COLOR } from './toon'

/**
 * ─── A room's gantry crane (#114) ────────────────────────────────────────────
 *
 * The Scrapyard's "old crane sorting scrap", over a room: two rails on the
 * tops of its long walls (end stops at each end), a box-girder bridge with
 * cross bracing and striped end trucks rolling on them, a trolley with its
 * cable drum, the cable, and a magnet hook block with an amber beacon. The
 * Polarity Works' casting shuttle is the same crane carrying a claw casting.
 *
 * All of it bevelled boxes and drums, the same on every device (owner,
 * 2026-12-27: "too costly": 4,300 to 5,300 triangles, now about 1,600), and only what
 * is seen from the floor: no running rail or walkway on top of a girder, and
 * no upper faces where nobody in the level can look down on it (`hiddenTops`).
 * The ink hull keeps its upper faces: they draw the line along the top edge.
 *
 * Local frame: the rails run along x (±len/2) at z = ±span/2, their tops at
 * y = 0; `at(u, v)` puts the hook over (u, v) of that frame; `setDrop(d)`
 * hangs it d metres under the trolley. The hook's own point (what it holds
 * hangs from) is `hookTip` (its world position follows `at`/`setDrop`).
 */

export interface GantryCrane {
  root: Group
  /** The hook block's underside: whatever it carries hangs from here. */
  hookTip: Group
  at(u: number, v: number): void
  setDrop(d: number): void
  /** The hook's u, v now. */
  readonly u: number
  readonly v: number
}

/** The hook block's height under its trolley at rest (m). */
export const HOOK_DROP = 1.3

const YELLOW = '#e0a21a'
const DARK = '#2a2d36'
const STEEL = '#8c96a8'
const IRON = '#3a3f4a'

/** A box striped along x in `n` equal bands (each band faces of its own:
 *  stripes painted over a bevel smear). Its ink is a `bbox` round it. */
const stripeBox = (w: number, h: number, d: number, n: number): BufferGeometry[] =>
  Array.from({ length: n }, (_, k) => {
    const g = stripUv(new BoxGeometry(w / n, h, d))
    // The ends between two bands are inside: only the outer two are drawn.
    const all = Array.from(g.index!.array)
    g.setIndex(all.filter((_v, i) => i >= 12 || (i < 6 ? k === n - 1 : k === 0)))
    return xform(paint(g, k % 2 ? DARK : YELLOW), [-w / 2 + (k + 0.5) * (w / n), 0, 0])
  })

/** The magnet's rim, striped like the end trucks: a band without ends. */
const stripeBand = (r: number, h: number, segs: number): BufferGeometry => {
  const g = tube(r, r, h, segs).toNonIndexed()
  const n = g.attributes.position!.count
  const col = new Float32Array(n * 3)
  const [a, b] = [new Color(DARK), new Color(YELLOW)]
  for (let v = 0; v < n; v++) (Math.floor(v / 6) % 2 ? a : b).toArray(col, v * 3)
  g.setAttribute('color', new Float32BufferAttribute(col, 3))
  g.setIndex(Array.from({ length: n }, (_, v) => v))
  return g
}

/** The girders sit this far over their wall's top on steel posts (m). */
export const RAIL_POST_H = 0.5
/** A girder's underside under its running rail's top (y = 0) (m). */
const GIRDER_BOTTOM = -0.36

/**
 * Where the girders rest on their walls (#216): the local `u` of each post, per
 * side (`minus`: z = −span/2, `plus`: +span/2), standing RAIL_POST_H tall on
 * the wall's top. The crane's rails are meant to run along the walls' tops,
 * so the caller puts the origin RAIL_POST_H + 0.36 over them. No `posts`: a
 * crane with floating rails (a test rig, a bare frame).
 */
export interface CranePosts {
  minus: readonly number[]
  plus: readonly number[]
}

/** The highest a player's eyes get over the floor he stands on (m): his own
 *  height and a kick off a wall. */
const EYES_OVER_FLOOR = 2.6

/** Nobody in the level can look down on rails at `railY`: `floors`, every
 *  floor there is (the Polarity Works' high halls do look over its cranes). */
export const hiddenTops = (floors: Iterable<number>, railY: number): boolean => {
  for (const f of floors) if (f + EYES_OVER_FLOOR > railY) return false
  return true
}

/** The feeder a crane fetches its crates from: a housing on the wall, its
 *  curtain at local u = `u` (looking to +u), the wall `depth` behind it. */
export interface CraneFeeder { u: number; depth: number }

type BoneId = 'rails' | 'bridge' | 'trolley' | 'cable' | 'hook'
/** Pieces of one moving part. `ink`: drawn as they are and as the hull
 *  ('both'), without a line ('none'), or as a hull only ('hull': a simple box
 *  round a striped one). */
interface Piece { bone: BoneId; geos: BufferGeometry[]; ink: 'both' | 'none' | 'hull' }

/** `lite` (a weak or medium device): without the girder's bracing. `below`:
 *  seen from below only (`hiddenTops`). */
export const buildGantryCrane = (
  len: number, span: number, carry: 'crate' | 'claw' | 'none' = 'none', posts?: CranePosts, lite = false, below = false, feeder?: CraneFeeder
): GantryCrane => {
  const root = new Group()
  const parts: Piece[] = []
  const add = (bone: BoneId, ink: Piece['ink'], ...geos: BufferGeometry[]): void => { parts.push({ bone, geos, ink }) }
  const striped = (bone: BoneId, w: number, h: number, d: number, n: number, p: [number, number, number]): void => {
    add(bone, 'none', ...stripeBox(w, h, d, n).map(g => xform(g, p)))
    add(bone, 'hull', xform(paint(bbox(w, h, d, 0.02), DARK), p))
  }
  // ── Rails: a girder each side, striped end stops a little past its ends ──
  for (const s of [-1, 1]) {
    const z = s * span / 2
    add('rails', 'both', xform(paint(bbox(len, 0.32, 0.42, 0.05), IRON), [0, -0.2, z]))
    for (const e of [-1, 1]) striped('rails', 0.3, 0.42, 0.5, 2, [e * (len / 2 - 0.12), 0.02, z])
    // Posts: from the wall's top (a hair into it) up under the girder.
    for (const u of (s < 0 ? posts?.minus : posts?.plus) ?? []) {
      add('rails', 'both', xform(paint(openPost(0.24, RAIL_POST_H + 0.1, 0.2), DARK), [u, GIRDER_BOTTOM - RAIL_POST_H / 2 + 0.03, z]))
    }
  }

  if (feeder) {
    // A housing high on the wall, a dark strip curtain in a yellow frame. (Its
    // middle: where a crate hangs under the hook at rest)
    const y = 0.9 - HOOK_DROP - 0.34 - 0.6
    const { u: fu, depth } = feeder
    add('rails', 'both', xform(paint(bbox(depth, 1.7, 1.84, 0.08), IRON), [fu - depth / 2 - 0.05, y, 0]))
    add('rails', 'both',
      ...[-1, 1].map(s => xform(paint(bbox(0.2, 1.9, 0.2, 0.05), YELLOW), [fu, y, s * 0.86])),
      ...[-1, 1].map(s => xform(paint(bbox(0.18, 0.2, 1.6, 0.05), YELLOW), [fu, y + s * 0.83, 0])))
    for (let q = 0; q < 5; q++) add('rails', 'none', xform(paint(stripUv(new BoxGeometry(0.06, 1.46, 0.3)), q % 2 ? '#171a22' : DARK), [fu - 0.02 + (q % 2) * 0.02, y, (q - 2) * 0.3]))
    // Its bracket down to the wall
    add('rails', 'both', xform(paint(bbox(0.2, 1.7, 0.3, 0.05), DARK), [fu - depth + 0.45, y - 1.25, 0], [0, 0, 0.75]))
  }

  // ── Bridge: the box girder across, bracing, end trucks ──
  const bridge = new Group()
  add('bridge', 'both', xform(paint(bbox(0.56, 0.6, span - 0.5, 0.07), YELLOW), [0, 0.55, 0]))
  // Cross bracing down both sides of the girder: a zigzag of thin dark bars,
  // each its outer face and its underside.
  const n = Math.max(2, Math.round((span - 1.2) / 0.9))
  for (let q = 0; q < (lite ? 0 : n); q++) {
    const z0 = -span / 2 + 0.6 + q * (span - 1.2) / n
    const z1 = z0 + (span - 1.2) / n
    const lean = q % 2 ? 0.95 : -0.95
    for (const s of [-1, 1]) {
      const bar = stripUv(new BoxGeometry(0.06, Math.hypot(z1 - z0, 0.45), 0.06))
      // BoxGeometry's faces, six indices each: +x −x +y −y +z −z
      const face = (k: number): number[] => Array.from(bar.index!.array).slice(k * 6, k * 6 + 6)
      bar.setIndex([...face(s > 0 ? 0 : 1), ...face(lean > 0 ? 4 : 5)])
      add('bridge', 'none', xform(paint(bar, DARK), [s * 0.3, 0.55, (z0 + z1) / 2], [lean, 0, 0]))
    }
  }
  // End trucks, striped, on the rails.
  for (const s of [-1, 1]) striped('bridge', 1.2, 0.42, 0.66, 6, [0, 0.35, s * (span / 2)])
  // An amber beacon on the girder (glow).
  bridge.add(new Mesh(xform(paint(sph(0.09, 6, 4), '#ffb12a'), [0.12, 0.9, 0.4]), glowVC()))
  root.add(bridge)

  // ── Trolley: a box with its cable drum ──
  const trolley = new Group()
  add('trolley', 'both',
    xform(paint(bbox(1.0, 0.46, 0.9, 0.08), '#3a4458'), [0, 1.12, 0]),
    xform(paint(bcyl(0.22, 0.7, 0.04, 8), STEEL), [0, 1.42, 0], [0, 0, Math.PI / 2]))
  bridge.add(trolley)

  // ── Cable and hook block (a magnet with a striped rim) ──
  add('cable', 'none', paint(openPost(0.06, 1, 0.06), '#202430'))
  const cable = new Group()
  trolley.add(cable)
  const hook = new Group()
  add('hook', 'both',
    xform(paint(bbox(0.36, 0.3, 0.36, 0.07), IRON), [0, 0.15, 0]),
    xform(paint(bcyl(0.6, 0.3, 0.07), '#c43a2a'), [0, -0.12, 0]))
  add('hook', 'none',
    xform(stripeBand(0.615, 0.09, 14), [0, -0.02, 0]),
    xform(paint(bdisc(0.48, 0.06, 0.03), '#d8dde6'), [0, -0.27, 0], [Math.PI / 2, 0, 0]))
  if (carry === 'claw') {
    // The Polarity Works' casting: a claw of three curved prongs.
    for (let q = 0; q < 3; q++) {
      const a = q * Math.PI * 2 / 3
      add('hook', 'both', xform(paint(torus(0.55, 0.09, 5, 9, Math.PI * 0.75), '#3f7bff'), [Math.sin(a) * 0.15, -0.9, Math.cos(a) * 0.15], [0, a + Math.PI / 2, Math.PI * 0.6]))
    }
    add('hook', 'both', xform(paint(bcyl(0.3, 0.3, 0.06, 10), '#2f5bcf'), [0, -0.45, 0]))
  }
  const hookTip = new Group()
  hookTip.position.y = -0.34
  hook.add(hookTip)
  trolley.add(hook)

  // The moving parts are bones from here on: `at` and `setDrop` move them.
  let moving: Record<'bridge' | 'trolley' | 'cable' | 'hook', Object3D> = { bridge, trolley, cable, hook }
  let u = 0
  let v = 0
  const crane: GantryCrane = {
    root,
    hookTip,
    at(nu: number, nv: number) {
      u = Math.max(-len / 2 + 0.8, Math.min(len / 2 - 0.8, nu))
      v = Math.max(-span / 2 + 0.9, Math.min(span / 2 - 0.9, nv))
      moving.bridge.position.x = u
      moving.trolley.position.z = v
    },
    setDrop(d: number) {
      moving.hook.position.y = 0.9 - d
      moving.cable.scale.set(1, Math.max(0.05, d), 1)
      moving.cable.position.y = 0.9 - d / 2
    },
    get u() { return u },
    get v() { return v }
  }
  crane.setDrop(HOOK_DROP)
  const b = skinCrane(root, moving, parts, below)
  moving = { bridge: b.get('bridge')!, trolley: b.get('trolley')!, cable: b.get('cable')!, hook: b.get('hook')! }
  return crane
}

/**
 * The crane's parts as ONE skinned mesh and one outline (2026-12-21: two
 * draw calls, not ten): each moving part (bridge, trolley, cable, hook) is a
 * bone in place of its group, so the code that rolls, lowers and stretches
 * them moves the bones, and every vertex follows its own part rigidly. The
 * cable keeps its outline-less look (the outline's index leaves it out).
 */
const skinCrane = (
  root: Group,
  groups: Record<'bridge' | 'trolley' | 'cable' | 'hook', Object3D>,
  parts: readonly Piece[],
  below: boolean
): Map<string, Bone> => {
  // Each moving group becomes a bone in its place: its children (the hook's
  // tip, the beacon) and its transform carry over.
  const order = ['rails', 'bridge', 'trolley', 'cable', 'hook'] as const
  const bones = new Map<string, Bone>()
  const railsBone = new Bone()
  bones.set('rails', railsBone)
  root.add(railsBone)
  for (const k of order.slice(1)) {
    const g = groups[k as keyof typeof groups]
    const b = new Bone()
    b.position.copy(g.position)
    b.quaternion.copy(g.quaternion)
    b.scale.copy(g.scale)
    for (const c of [...g.children]) b.add(c)
    g.parent!.add(b)
    g.parent!.remove(g)
    bones.set(k, b)
  }
  // A bone's parent is the bone of the group it hung from.
  for (const k of order.slice(1)) {
    const b = bones.get(k)!
    const parent = b.parent
    if (parent === root) railsBone.add(b)
  }
  root.updateMatrixWorld(true)
  const rootInv = root.matrixWorld.clone().invert()
  // Every part's geometry posed at its bone's rest place, in the root's frame.
  const posed: BufferGeometry[] = []
  const from: Piece[] = []
  for (const p of parts) {
    const bi = (order as readonly string[]).indexOf(p.bone)
    const m = bones.get(p.bone)!.matrixWorld.clone().premultiply(rootInv)
    for (const g of p.geos) {
      const c = g.clone().applyMatrix4(m)
      const n = c.attributes.position!.count
      const idx = new Uint16Array(n * 4)
      const w = new Float32Array(n * 4)
      for (let i = 0; i < n; i++) {
        idx[i * 4] = bi
        w[i * 4] = 1
      }
      c.setAttribute('skinIndex', new Uint16BufferAttribute(idx, 4))
      c.setAttribute('skinWeight', new Float32BufferAttribute(w, 4))
      posed.push(c)
      from.push(p)
    }
  }
  const geo = merge(posed)
  // Body and outline: the same vertices, each its own triangles. From below
  // the hook's upper faces stay (a player on a ledge sees them).
  let at = 0
  const seen: number[] = []
  const lined: number[] = []
  const all = geo.index!
  posed.forEach((g, k) => {
    const c = g.index!.count
    const { ink, bone } = from[k]!
    const whole = (): number[] => Array.from({ length: c }, (_, i) => all.getX(at + i))
    if (ink !== 'hull') seen.push(...(below && bone !== 'hook' && bone !== 'cable' ? withoutTops(geo, at, c) : whole()))
    if (ink !== 'none') lined.push(...whole())
    at += c
  })
  const olGeo = new BufferGeometry()
  for (const [name, attr] of Object.entries(geo.attributes)) olGeo.setAttribute(name, attr)
  olGeo.setIndex(lined)
  geo.setIndex(seen)
  const skeleton = new Skeleton(order.map(k => bones.get(k)!))
  geo.computeBoundingSphere()
  // Room enough for the bridge's roll and the hook's longest drop.
  const reach = new Sphere(geo.boundingSphere!.center.clone(), geo.boundingSphere!.radius + 8)
  const body = new SkinnedMesh(geo, skinTwin(toonVC()))
  const line = new SkinnedMesh(olGeo, outlineMat(0.03, OUTLINE_COLOR, true))
  line.renderOrder = -1
  for (const m of [body, line]) {
    root.add(m)
    m.bind(skeleton, root.matrixWorld.clone())
    m.boundingSphere = reach.clone()
  }
  return bones
}
