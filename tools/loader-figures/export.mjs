// ─── The loader's figures, step 1 of 2: Flux and the machines he shoots ─────
//
//   node tools/loader-figures/export.mjs <scratch folder>
//   python tools/loader-figures/encode.py tools/loader-figures/plan.json <scratch folder> src/utils/loaderGame/figures.json
//
// The loading mini-game (src/utils/loaderGame) shows the game's own models. They are built in code, so this builds them here (a bare Vite,
// no browser), puts them in their poses, throws away what its fixed camera never sees, thins the rest (meshoptimizer, colours kept) and
// writes them down for encode.py. Run both again when Flux or one of the machines has changed.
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
const { pose, poseAdd, nudge } = await load('/src/game/models/kit.ts')
const H = await load('/src/game/models/hero.ts')
const E = await load('/src/game/models/enemies.ts')
const { parseSculpt, buildSculptedRig } = await load('/src/game/models/sculpted.ts')
const { paintSlots } = await load('/src/game/models/fluxPaint.ts')
const { Matrix4, Vector3 } = await load('three')

const flux = () => {
  const b = readFileSync(join(ROOT, 'src/assets/models/figures/lite/flux.bin'))
  const d = parseSculpt(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))
  return buildSculptedRig({ ...d, body: paintSlots(d, H.DEFAULT_HERO_COLORS) })
}
/** Flux behind his cannon: `up` raised, `kick` thrown back by a shot, `brace` the off hand at a charge. */
const gun = (up, kick, brace) => (r) => {
  H.animateHeroIdle(r, 0)
  nudge(r, 'hips', 0, -0.035 * up - 0.02 * brace, -0.03 * kick)
  pose(r, 'hips', 0.06 * up + 0.05 * brace - 0.1 * kick, -0.3 * up, 0)
  pose(r, 'hipL', -0.5 * up, 0, -0.06); pose(r, 'kneeL', 0.5 * up, 0, 0); pose(r, 'ankleL', -0.06 * up, 0, 0)
  pose(r, 'hipR', 0.32 * up, 0, 0.08); pose(r, 'kneeR', 0.2 * up, 0, 0); pose(r, 'ankleR', -0.55 * up, 0, 0)
  poseAdd(r, 'chest', -0.12 * kick, 0.2 * up, 0)
  poseAdd(r, 'head', 0.04 * kick, -0.2 * up, 0)
  pose(r, 'shoulderR', (-Math.PI / 2 - 0.06) * up - 0.26 * kick, -0.16 * up, 0.24 * (1 - up))
  pose(r, 'elbowR', -0.35 * (1 - up) - 0.1 * kick, 0, 0)
  pose(r, 'shoulderL', 0.35 * up * (1 - brace) - 1.2 * brace, 0.5 * brace, -0.3 + 0.1 * brace)
  pose(r, 'elbowL', -0.7 - 0.35 * brace, 0, 0)
}
const idle = t => r => H.animateHeroIdle(r, t)
const TURN = 58 * Math.PI / 180
// The machines a little more to the camera: their eyes must show.
const TOWARDS = 40 * Math.PI / 180
const ONCE = Math.PI * 2 / 3
/** `tall`: how high it stands in the picture (metres), from its lowest point to its highest; `tris`: at most. */
const FIGURES = {
  hero: { rig: flux, tall: 1.52, turn: TURN, tris: 2250, muzzle: true, poses: [idle(0), idle(0.95), idle(1.9), gun(1, 0, 0), gun(1, 0, 1), gun(1, 0.45, 0), gun(1, 1, 0.3)] },
  drone: { rig: E.buildHeli, tall: 0.86, turn: -TOWARDS, tris: 960, spin: ['rotor'], poses: [0, 1, 2].map(k => r => E.poseHeli(r, k * ONCE, 0.1 * Math.sin(k * ONCE), 0)) },
  hardhat: { rig: E.buildHardhat, tall: 0.95, turn: -TOWARDS, tris: 960, poses: [0, 1, 2].map(k => (r) => { E.poseHardhat(r, 1, 0, 0); nudge(r, 'helmet', 0, 0.12 - 0.035 * k, -0.04); pose(r, 'helmet', -0.35 + 0.09 * k, 0, 0.05 * (k - 1)) }) },
  hornet: { rig: E.buildHornet, tall: 0.72, turn: -TOWARDS, tris: 950, spin: ['rotorL', 'rotorR'], poses: [0, 1, 2].map(k => r => E.poseHornet(r, 0.4 * Math.sin(k * ONCE), 0.12 * Math.sin(k * ONCE), 0)) },
  mole: { rig: E.buildMole, tall: 0.98, turn: -TOWARDS, tris: 1000, poses: [0, 1, 2].map(k => r => E.poseMole(r, 1, 0, k * ONCE / 3)) },
  guardroid: { rig: E.buildTrooper, tall: 1.55, turn: -TOWARDS, tris: 1380, poses: [0, 1, 2].map(k => (r) => {
    // (His shield up before him, its face to Flux: the forearm hangs whatever the upper arm does.)
    const s = Math.sin(k * ONCE)
    E.poseTrooper(r, 1, 0.55 + 0.1 * Math.cos(k * ONCE), k * ONCE / 2, 0)
    pose(r, 'shoulderL', -0.85 - 0.08 * s, 0.25, -0.1); pose(r, 'elbowL', 0.8 + 0.08 * s, 0, 0)
  }) },
  golem: { rig: E.buildGolem, tall: 1.8, turn: -TOWARDS, tris: 1420, poses: [0, 1, 2].map(k => r => E.poseGolem(r, 1, 0, 0, 0, k * ONCE / 2.1)) }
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
  const rig = F.rig()
  const { mesh, root } = rig
  const g = mesh.geometry, A = g.attributes, bones = mesh.skeleton.bones, inv = mesh.skeleton.boneInverses
  const pull = F.poses.map((p) => { p(rig); root.updateMatrixWorld(true); return bones.map((b, i) => new Matrix4().multiplyMatrices(b.matrixWorld, inv[i])) })
  // How it stands in the first pose: its size and its floor.
  const at = (i, M, out) => { out.set(0, 0, 0); for (let k = 0; k < 4; k++) { const w = A.skinWeight.getComponent(i, k); if (w) out.addScaledVector(v.fromBufferAttribute(A.position, i).applyMatrix4(M[A.skinIndex.getComponent(i, k)]), w) } return out }
  const q = new Vector3()
  let lo = 1e9, hi = -1e9
  for (const i of g.index.array) { at(i, pull[0], q); lo = Math.min(lo, q.y); hi = Math.max(hi, q.y) }
  const size = F.tall / (hi - lo)
  const stand = new Matrix4().makeRotationY(F.turn).scale(new Vector3(size, size, size)).multiply(new Matrix4().makeTranslation(0, -lo, 0))
  for (const M of pull) for (const m of M) m.premultiply(stand)

  // One corner a place, a colour and a bone.
  const weld = new Map(), P = [], C = [], I = [], NR = [], tri = []
  const to = Array.from({ length: A.position.count }, (_, i) => {
    let bone = 0, most = -1
    for (let k = 0; k < 4; k++) if (A.skinWeight.getComponent(i, k) > most) { most = A.skinWeight.getComponent(i, k); bone = A.skinIndex.getComponent(i, k) }
    const c = [0, 1, 2].map(k => Math.min(1, A.color.getComponent(i, k)))
    const p = [0, 1, 2].map(k => A.position.getComponent(i, k))
    const key = `${p.map(x => Math.round(x * 5000))} ${c.map(x => Math.round(x * 40))} ${bone}`
    if (!weld.has(key)) { weld.set(key, I.length); P.push(...p); C.push(...c); I.push(bone); NR.push(0, 0, 0) }
    const o = weld.get(key)
    for (let k = 0; k < 3; k++) NR[o * 3 + k] += A.normal.getComponent(i, k)
    return o
  })
  for (let i = 0; i < g.index.count; i += 3) {
    let [a, b, c] = [0, 1, 2].map(k => to[g.index.array[i + k]])
    if (a === b || b === c || a === c) continue
    // Its corners against its own normal: some parts are mirrored.
    const u = [0, 1, 2].map(k => P[b * 3 + k] - P[a * 3 + k]), w = [0, 1, 2].map(k => P[c * 3 + k] - P[a * 3 + k])
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
    const s = [0, 1, 2].reduce((t, k) => t + n[k] * (NR[a * 3 + k] + NR[b * 3 + k] + NR[c * 3 + k]), 0)
    if (s < 0) [b, c] = [c, b]
    tri.push(a, b, c)
  }
  // (Flux's rig is mirrored: what faced out faces in once he stands.)
  if (pull[0][0].determinant() < 0) for (let i = 0; i < tri.length; i += 3) [tri[i + 1], tri[i + 2]] = [tri[i + 2], tri[i + 1]]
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
  // (Thinned as it stands, not as it was built: there the golem's lid lies on his box to the hair, and the two were sewn together.)
  const p3 = new Float32Array(old.flatMap(i => [...places[0].subarray(i * 3, i * 3 + 3)])), c3 = new Float32Array(old.flatMap(i => C.slice(i * 3, i * 3 + 3).map(x => x ** 0.4545)))
  const [thin, err] = S.simplifyWithAttributes(new Uint32Array(index), p3, 3, c3, 3, [0.35, 0.35, 0.35], null, Math.min(index.length, F.tris * 3), 0.2, ['Prune'])
  const [idx, used] = pack([...thin])
  const from = used.map(i => old[i])
  const attr = (a, s) => ({ s, a })
  const out = {
    parents: bones.map(b => Math.max(0, bones.indexOf(b.parent))),
    frames: { all: pull.map(M => [{ m: M.flatMap(m => m.elements.map(x => +x.toFixed(6))) }]) },
    meshes: [{ index: idx, attrs: {
      position: attr(from.flatMap(i => P.slice(i * 3, i * 3 + 3)), 3), normal: attr(from.flatMap(i => NR.slice(i * 3, i * 3 + 3)), 3), color: attr(from.flatMap(i => C.slice(i * 3, i * 3 + 3)), 3),
      skinIndex: attr(from.flatMap(i => [I[i], 0, 0, 0]), 4), skinWeight: attr(from.flatMap(() => [1, 0, 0, 0]), 4)
    } }]
  }
  if (F.spin) {
    // What turns about its own upright axis (the rotor): the drawer turns it.
    out.spin = F.spin.flatMap((n) => {
      const b = bones.indexOf(rig.bones[n])
      v.setFromMatrixPosition(new Matrix4().multiplyMatrices(pull[0][b], inv[b].clone().invert()))
      return [b, v.x, v.z]
    })
  }
  if (F.muzzle) {
    const b = bones.indexOf(rig.bones.elbowR), rest = inv[b].clone().invert()
    out.tip = [b, ...v.set(H.HERO_MUZZLE_X, H.HERO_MUZZLE_Y, 0).applyMatrix4(rest).applyMatrix4(pull[0][b]).toArray()]
    for (const k of [3, 4, 5, 6]) console.log('  muzzle, pose', k, v.set(H.HERO_MUZZLE_X, H.HERO_MUZZLE_Y, 0).applyMatrix4(rest).applyMatrix4(pull[k][b]).toArray().map(x => +x.toFixed(3)).join(' '))
  }
  writeFileSync(join(OUT, `${name}.json`), JSON.stringify(out))
  plan[name] = { poses: { all: F.poses.map((_, i) => i) } }
  console.log(name, 'triangles', tri.length / 3, 'seen', left.length / 3, 'kept', idx.length / 3, 'off by', err.toFixed(4))
}
writeFileSync(join(ROOT, 'tools/loader-figures/plan.json'), JSON.stringify(plan) + '\n')
await vite.close()
