// ─── The loader's figures, step 1 of 2: the gunner, his gun, and who he fires at ─────
//
//   node tools/loader-figures/export.mjs <scratch folder>
//   python tools/loader-figures/encode.py tools/loader-figures/plan.json <scratch folder> src/utils/loaderGame/figures.json
//
// The loading mini-game (src/utils/loaderGame) shows the game's own cast. This takes the sculpted figures, the gun and the castle's own
// parts (a bare Vite, no browser), puts them in their poses, throws away what its fixed camera never sees, thins the rest (meshoptimizer,
// colours kept) and writes them down for encode.py. Run both again when one of them has changed.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createServer } from 'vite'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const OUT = process.argv[2]
if (!OUT) throw Error('usage: node tools/loader-figures/export.mjs <scratch folder>')
mkdirSync(OUT, { recursive: true })
const store = join(ROOT, 'node_modules/.pnpm')
const pack = readdirSync(store).find(d => d.startsWith('meshoptimizer@'))
const { MeshoptSimplifier: S } = await import(pathToFileURL(resolve(join(store, pack, 'node_modules/meshoptimizer/index.js'))).href)
await S.ready

const vite = await createServer({
  root: ROOT, configFile: false, logLevel: 'error', appType: 'custom',
  server: { middlewareMode: true, watch: null, hmr: false },
  optimizeDeps: { noDiscovery: true, include: [] },
  define: { APP_VERSION: '"tool"', __PLATFORM_POLICY__: '{}' },
  resolve: { alias: { 'virtual:asset-overrides': join(ROOT, 'tests/stubs/assetOverrides.ts'), '@': join(ROOT, 'src') } }
})
const load = f => vite.ssrLoadModule(f)
const { readFigure, Rig } = await load('/src/game/battle/rig.ts')
const { MOVES } = await load('/src/game/battle/moves.ts')
const { Cannon } = await load('/src/game/battle/cannon.ts')
const { part } = await load('/src/game/battle/kit.ts')
const { Color, Matrix4, Vector3 } = await load('three')

// ── What there is to draw: corners (each with its one bone), and the bones' matrices in every pose ──

const empty = () => ({ P: [], N: [], C: [], B: [], tri: [], pull: [] })
const add = (m, geo, bone, at = new Matrix4(), tint = null) => {
  const { position, normal, color } = geo.attributes, from = m.B.length, v = new Vector3()
  if (!normal) geo.computeVertexNormals()
  for (let i = 0; i < position.count; i++) {
    m.P.push(...v.fromBufferAttribute(position, i).applyMatrix4(at).toArray())
    m.N.push(...v.fromBufferAttribute(geo.attributes.normal, i).transformDirection(at).toArray())
    m.C.push(...[0, 1, 2].map(k => Math.min(1, color.getComponent(i, k) * (tint ? tint.toArray()[k] : 1))))
    m.B.push(typeof bone === 'function' ? bone(i) : bone)
  }
  for (const i of geo.index.array) m.tri.push(from + i)
}

/** The bones' places as built. */
const jointsOf = (fig) => {
  const out = []
  fig.bones.forEach((b, i) => { out[i] = new Matrix4().makeTranslation(...b.at); if (b.parent >= 0) out[i].premultiply(out[b.parent]) })
  return out
}

/** A sculpted figure in some moments of its moves. The face, and what only marks a place, goes with the bone it hangs on. */
const FOLD = { root: 'hips', browL: 'head', browR: 'head', lids: 'head', mouth: 'head', hairF: 'head', offhand: 'handL', gripL: 'handL', gripR: 'handR' }
const person = (who, moments, place = new Matrix4()) => {
  const b = readFileSync(join(ROOT, `src/assets/models/cast-${who}.glb`))
  const fig = readFigure(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))
  const names = fig.bones.map(x => x.name)
  const pull = moments.map(([move, at, push]) => {
    // (The clock at a moment without a blink.)
    const rig = new Rig(fig, MOVES[move], 2.5, 0.02)
    rig.play(MOVES[move], 0, null, at)
    if (push) { rig.shove(...push); for (let k = 0; k < 3; k++) rig.update(1 / 60) }
    rig.play(MOVES[move], 0, null, at)
    rig.update(0)
    rig.root.updateMatrixWorld(true)
    const { bones, boneInverses } = rig.meshes[0].skeleton
    return bones.map((o, i) => place.clone().multiply(o.matrixWorld).multiply(boneInverses[i]))
  })
  const m = empty()
  m.pull = pull
  // Where every bone's joint is as built, and the bone it hangs on.
  m.joints = fig.bones.map((_, i) => new Vector3().setFromMatrixPosition(jointsOf(fig)[i]))
  m.parents = fig.bones.map(x => x.parent)
  for (const { geo } of fig.parts) {
    const { skinIndex, skinWeight } = geo.attributes, v = new Vector3()
    const start = m.B.length
    add(m, geo, (i) => {
      let bone = 0, most = -1
      for (let k = 0; k < 4; k++) if (skinWeight.getComponent(i, k) > most) { most = skinWeight.getComponent(i, k); bone = skinIndex.getComponent(i, k) }
      return bone
    })
    for (let i = start; i < m.B.length; i++) {
      const to = FOLD[names[m.B[i]]]
      if (!to) continue
      const q = names.indexOf(to), M = pull[0][q].clone().invert().multiply(pull[0][m.B[i]])
      v.fromArray(m.P, i * 3).applyMatrix4(M).toArray(m.P, i * 3)
      v.fromArray(m.N, i * 3).transformDirection(M).toArray(m.N, i * 3)
      m.B[i] = q
    }
  }
  return m
}

/** The gunner behind his gun. `lay`: how high the barrel looks, `back`: how far the shot has thrown the gun. */
const GUN = 0.8
const gunner = () => {
  const LAY = [[0.02, 0], [0.02, 0], [0.02, 0], [0.13, 0], [0.16, 0.05], [0.19, 0.36], [0.23, 0.6]]
  const m = person('gunner', [
    ['gunnerIdle', 0], ['gunnerIdle', 0.7], ['gunnerIdle', 1.4], ['gunnerFire', 0.2], ['gunnerFire', 0.9], ['gunnerFire', 0.3, [1.2, 0.4]], ['gunnerFire', 0.3, [2.6, 0.9]]
  ], new Matrix4().makeRotationY(Math.PI).setPosition(-1.15, 0, 1.75))
  const n = m.pull[0].length
  const gun = new Cannon(GUN)
  const barrel = gun.root.children[0].children[0], [, cart, axle] = gun.root.children[0].children
  add(m, barrel.children[0].geometry, n)
  add(m, cart.geometry, n + 1)
  add(m, axle.geometry, n + 2)
  m.pull.forEach((M, k) => {
    gun.pitch = LAY[k][0]; gun.back = LAY[k][1]
    gun.update(0)
    gun.root.updateMatrixWorld(true)
    M.push(barrel.matrixWorld.clone(), cart.matrixWorld.clone(), axle.matrixWorld.clone())
  })
  // (The barrel turns about its trunnions, the wheels about their axle: each is its own middle.)
  for (let i = 0; i < 3; i++) { m.joints.push(new Vector3()); m.parents.push(-1) }
  m.tip = [n, new Vector3(0, 0, -3.4)]
  return m
}

/** A red keep of the castle's own parts: two storeys, battlements, its pennant in the wind. */
const keep = () => {
  const m = empty(), red = new Color('#f0384f'), U = 4
  const side = (d, y, out = U / 2) => new Matrix4().makeRotationY(d * Math.PI / 2).multiply(new Matrix4().makeTranslation(0, y, out))
  for (let d = 0; d < 4; d++) {
    const s = d % 2 ? 'Side' : ''
    add(m, part(d ? `face${s}` : 'gate'), 0, side(d, 0), red)
    add(m, part(`window${s}`), 0, side(d, U), red)
    add(m, part(`top${s}`), 0, side(d, 2 * U), red)
    for (const y of [0, U]) add(m, part('ledgeCorner'), 0, side(d, y).multiply(new Matrix4().makeTranslation(U / 2, 0, 0)), red)
    add(m, part('topCorner'), 0, side(d, 2 * U).multiply(new Matrix4().makeTranslation(U / 2, 0, 0)), red)
  }
  add(m, part('floor'), 0, new Matrix4().makeTranslation(0, 2 * U, 0), red)
  add(m, part('pennant'), 1, side(3, 2 * U - 1.0, U / 2 + 0.1).multiply(new Matrix4()), red)
  m.joints = [new Vector3(), new Vector3(-U / 2, 2 * U - 1, 0)]
  m.parents = [-1, 0]
  m.pull = [0, 1, 2].map((k) => {
    const rock = new Matrix4().makeRotationZ(0.008 * Math.sin(k * ONCE)), y = 2 * U - 1
    return [rock, rock.clone().multiply(new Matrix4().makeTranslation(-U / 2, y, 0)).multiply(new Matrix4().makeRotationZ(-0.1 - 0.1 * Math.cos(k * ONCE))).multiply(new Matrix4().makeTranslation(U / 2, -y, 0))]
  })
  return m
}

const ONCE = Math.PI * 2 / 3
// The gun's way is -z, the others look along +z: he fires to the right, they look at him and a little at us.
const HIS = -112 * Math.PI / 180
const TOWARDS = -40 * Math.PI / 180
/** What a hit does to them: struck, doubled over, and struck down. */
const HURT = [['flinch', 0.1], ['flinch', 0.34], ['downed', 0.4]]
/** `tall`: how high it stands in the picture (metres), from its lowest point to its highest; `tris`: at most. */
const FIGURES = {
  hero: { make: gunner, tall: 1.27, turn: HIS, tris: 2360, middle: true },
  keep: { make: keep, tall: 1.66, turn: -0.5, tris: 1100 },
  mage: { make: () => person('mage', [['mageIdle', 0], ['mageIdle', 0.6], ['mageIdle', 1.2], ...HURT]), tall: 1.42, turn: TOWARDS, tris: 1330 },
  cannoneer: { make: () => person('cannoneer', [['cannoneerIdle', 0], ['cannoneerIdle', 0.6], ['cannoneerIdle', 1.2], ...HURT]), tall: 1.45, turn: TOWARDS, tris: 1330 },
  king: { make: () => person('king', [['kingIdle', 0], ['kingIdle', 0.7], ['kingIdle', 1.4], ...HURT]), tall: 1.62, turn: TOWARDS, tris: 1330 }
}

/** Dots a metre of the picture that decides what is seen, and the ways the camera may look (its sway, and a figure off the middle). */
const DOTS = 340
const YAWS = [-0.42, -0.14, 0.14, 0.42]
const PITCH = 0.15
const LINE = 0.012

const seen = (tri, places, normals) => {
  const W = 1000, all = new Uint8Array(tri.length / 3)
  const z = new Float32Array(W * W), who = new Int32Array(W * W)
  const s = new Float32Array(normals[0].length), d = [0, 0, 0]
  for (let k = 0; k < places.length; k++) {
    for (const yaw of YAWS) {
      z.fill(-1e9); who.fill(-1)
      const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(PITCH), sp = Math.sin(PITCH)
      for (const ink of [0, LINE]) {
        const P = places[k], N = normals[k]
        for (let i = 0; i < P.length; i += 3) {
          const x = P[i] + N[i] * ink, y = P[i + 1] + N[i + 1] * ink, w = P[i + 2] + N[i + 2] * ink
          const x2 = x * cy + w * sy, z2 = -x * sy + w * cy
          s[i] = x2 * DOTS + W / 2; s[i + 1] = (y * cp - z2 * sp) * DOTS + 120; s[i + 2] = (y * sp + z2 * cp) * DOTS
        }
        for (let t = 0; t < tri.length; t += 3) {
          const a = tri[t] * 3, b = tri[t + 1] * 3, c = tri[t + 2] * 3
          const area = (s[b] - s[a]) * (s[c + 1] - s[a + 1]) - (s[b + 1] - s[a + 1]) * (s[c] - s[a])
          // First what faces the camera, then the ink: what faces away, a little fatter.
          if (ink ? area >= -1e-6 : area <= 1e-6) continue
          const x0 = Math.max(0, Math.floor(Math.min(s[a], s[b], s[c]))), x1 = Math.min(W - 1, Math.ceil(Math.max(s[a], s[b], s[c])))
          const y0 = Math.max(0, Math.floor(Math.min(s[a + 1], s[b + 1], s[c + 1]))), y1 = Math.min(W - 1, Math.ceil(Math.max(s[a + 1], s[b + 1], s[c + 1])))
          for (let y = y0; y <= y1; y++) {
            for (let x = x0; x <= x1; x++) {
              d[0] = ((s[b] - x) * (s[c + 1] - y) - (s[b + 1] - y) * (s[c] - x)) / area
              d[1] = ((s[c] - x) * (s[a + 1] - y) - (s[c + 1] - y) * (s[a] - x)) / area
              d[2] = 1 - d[0] - d[1]
              if (d[0] < -0.01 || d[1] < -0.01 || d[2] < -0.01) continue
              const depth = d[0] * s[a + 2] + d[1] * s[b + 2] + d[2] * s[c + 2], o = y * W + x
              if (depth > z[o]) { z[o] = depth; who[o] = t / 3 }
            }
          }
        }
      }
      for (const w of who) if (w >= 0) all[w] = 1
    }
  }
  return all
}

const plan = {}
const v = new Vector3()
for (const [name, F] of Object.entries(FIGURES)) {
  const { P: P0, N: N0, C: C0, B: B0, tri: T0, pull, tip, joints, parents } = F.make()
  // How it stands in the first pose: its size, its floor, its middle.
  const box = [1e9, 1e9, -1e9, -1e9]
  const turn = new Matrix4().makeRotationY(F.turn)
  for (let i = 0; i < B0.length; i++) { v.fromArray(P0, i * 3).applyMatrix4(pull[0][B0[i]]).applyMatrix4(turn); box[0] = Math.min(box[0], v.x); box[1] = Math.min(box[1], v.y); box[2] = Math.max(box[2], v.x); box[3] = Math.max(box[3], v.y) }
  const size = F.tall / (box[3] - box[1])
  const stand = new Matrix4().makeScale(size, size, size).multiply(new Matrix4().makeTranslation(F.middle ? -(box[0] + box[2]) / 2 : 0, -box[1], 0)).multiply(turn)
  for (const M of pull) for (const m of M) m.premultiply(stand)
  console.log(name, 'wide', ((box[2] - box[0]) * size).toFixed(2))

  // One corner a place, a colour and a bone.
  const weld = new Map(), P = [], C = [], I = [], NR = [], tri = []
  const to = B0.map((bone, i) => {
    const c = C0.slice(i * 3, i * 3 + 3), p = P0.slice(i * 3, i * 3 + 3)
    const key = `${p.map(x => Math.round(x * 5000))} ${c.map(x => Math.round(x * 40))} ${bone}`
    if (!weld.has(key)) { weld.set(key, I.length); P.push(...p); C.push(...c); I.push(bone); NR.push(0, 0, 0) }
    const o = weld.get(key)
    for (let k = 0; k < 3; k++) NR[o * 3 + k] += N0[i * 3 + k]
    return o
  })
  for (let i = 0; i < T0.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => to[T0[i + k]])
    if (a !== b && b !== c && a !== c) tri.push(a, b, c)
  }
  // What the camera sees of it, in any pose.
  const places = [], normals = []
  for (const M of pull) {
    const p = new Float32Array(P.length), n = new Float32Array(P.length)
    for (let i = 0; i < I.length; i++) {
      v.fromArray(P, i * 3).applyMatrix4(M[I[i]]).toArray(p, i * 3)
      v.fromArray(NR, i * 3).transformDirection(M[I[i]]).toArray(n, i * 3)
    }
    places.push(p); normals.push(n)
  }
  const keep = seen(tri, places, normals)
  const left = tri.filter((_, i) => keep[Math.floor(i / 3)])
  const pack = (index) => { const m = new Map(), o = []; for (const i of index) { if (!m.has(i)) { m.set(i, o.length); o.push(i) } } return [index.map(i => m.get(i)), o] }
  const [index, old] = pack(left)
  // (Thinned as it stands, not as it was built: there parts may lie on each other to the hair, and would be sewn together.)
  const p3 = new Float32Array(old.flatMap(i => [...places[0].subarray(i * 3, i * 3 + 3)])), c3 = new Float32Array(old.flatMap(i => C.slice(i * 3, i * 3 + 3).map(x => x ** 0.4545)))
  const [thin, err] = S.simplifyWithAttributes(new Uint32Array(index), p3, 3, c3, 3, [0.35, 0.35, 0.35], null, Math.min(index.length, F.tris * 3), 0.2, ['Prune'])
  const [idx, used] = pack([...thin])
  const from = used.map(i => old[i])
  const attr = (a, s) => ({ s, a })
  const out = {
    parents,
    joints: joints.flatMap((j, i) => v.copy(j).applyMatrix4(pull[0][i]).toArray()),
    frames: { all: pull.map(M => [{ m: M.flatMap(m => m.elements.map(x => +x.toFixed(6))) }]) },
    meshes: [{ index: idx, attrs: {
      position: attr(from.flatMap(i => P.slice(i * 3, i * 3 + 3)), 3), normal: attr(from.flatMap(i => NR.slice(i * 3, i * 3 + 3)), 3), color: attr(from.flatMap(i => C.slice(i * 3, i * 3 + 3)), 3),
      skinIndex: attr(from.flatMap(i => [I[i], 0, 0, 0]), 4), skinWeight: attr(from.flatMap(() => [1, 0, 0, 0]), 4)
    } }]
  }
  if (tip) {
    out.tip = [tip[0], ...v.copy(tip[1]).applyMatrix4(pull[0][tip[0]]).toArray()]
    for (const k of [3, 4, 5, 6]) console.log('  muzzle, pose', k, v.copy(tip[1]).applyMatrix4(pull[k][tip[0]]).toArray().map(x => +x.toFixed(3)).join(' '))
  }
  writeFileSync(join(OUT, `${name}.json`), JSON.stringify(out))
  plan[name] = { poses: { all: pull.map((_, i) => i) } }
  console.log(name, 'triangles', tri.length / 3, 'seen', left.length / 3, 'kept', idx.length / 3, 'off by', err.toFixed(4))
}
writeFileSync(join(ROOT, 'tools/loader-figures/plan.json'), JSON.stringify(plan) + '\n')
await vite.close()
