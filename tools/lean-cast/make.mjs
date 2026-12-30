// ─── The figures for weak devices ────────────────────────────────────────────
//
//   node tools/lean-cast/make.mjs [triangles a figure, 1100]
//
// Thins src/assets/models/cast-*.glb (meshoptimizer; colours and bones count) and packs
// what is left tighter, into src/assets/models/lean/. The bones stay, so every move fits.
// Run it again when a figure has changed.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = fileURLToPath(new URL('../..', import.meta.url)), MODELS = join(ROOT, 'src/assets/models')
const GOAL = Number(process.argv[2] ?? 1100)
const store = join(ROOT, 'node_modules/.pnpm')
const pack = readdirSync(store).find(d => d.startsWith('meshoptimizer@'))
const { MeshoptSimplifier: S } = await import(pathToFileURL(resolve(join(store, pack, 'node_modules/meshoptimizer/index.js'))).href)
await S.ready

/** The face, left alone: from this height to that, and so far in front. */
const HEAD = { gunner: [0.9, 1.05, 0.1], cannoneer: [0.9, 1.05, 0.1], mage: [0.9, 1.05, 0.1], king: [0.9, 1.05, 0.1] }
const SIZE = { SCALAR: 1, VEC3: 3, VEC4: 4 }
const KIND = { 5126: Float32Array, 5123: Uint16Array, 5121: Uint8Array, 5125: Uint32Array }

for (const who of ['gunner', 'cannoneer', 'mage', 'king']) {
  const file = readFileSync(join(MODELS, `cast-${who}.glb`)), len = file.readUInt32LE(12)
  const j = JSON.parse(file.toString('utf8', 20, 20 + len)), bin = 28 + len
  const read = (n) => {
    const a = j.accessors[n], v = j.bufferViews[a.bufferView], at = file.byteOffset + bin + (v.byteOffset ?? 0) + (a.byteOffset ?? 0)
    const T = KIND[a.componentType], count = a.count * SIZE[a.type]
    const raw = new T(file.buffer.slice(at, at + count * T.BYTES_PER_ELEMENT))
    return a.normalized ? Float32Array.from(raw, x => x / (T === Uint16Array ? 65535 : 255)) : raw
  }
  const views = [], accessors = [], blobs = []
  let bytes = 0
  const write = (data, componentType, type, normalized) => {
    const b = Buffer.from(data.buffer, data.byteOffset, data.byteLength), pad = (4 - b.length % 4) % 4
    views.push({ buffer: 0, byteOffset: bytes, byteLength: b.length })
    accessors.push({ bufferView: views.length - 1, componentType, count: data.length / SIZE[type], type, ...(normalized ? { normalized } : {}) })
    blobs.push(b, Buffer.alloc(pad)); bytes += b.length + pad
    return accessors.length - 1
  }
  const all = j.meshes[0].primitives.reduce((a, p) => a + j.accessors[p.indices].count / 3, 0)
  let was = 0, now = 0
  const primitives = j.meshes[0].primitives.map((p) => {
    const at = p.attributes, pos = read(at.POSITION), nor = read(at.NORMAL), col = read(at.COLOR_0), bone = read(at.JOINTS_0), wei = read(at.WEIGHTS_0), idx = new Uint32Array(read(p.indices))
    const count = pos.length / 3, tris = idx.length / 3, glow = j.materials[p.material].name === 'glow'
    // What must not blur: the paint, a little of the shape's own planes, and which bone holds it
    const joints = j.skins[0].joints.length, near = new Float32Array(count * 9)
    const place = j.skins[0].joints.map((_, k) => [Math.sin(k * 2.4), Math.cos(k * 1.7), Math.sin(k * 0.9 + 1)])
    // (The face counts most: eyes, brows and a beard are what tells them apart)
    const paint = y => y > 0.86 ? 2.2 : 1
    for (let v = 0; v < count; v++) {
      for (let k = 0; k < 3; k++) { near[v * 9 + k] = Math.sqrt(col[v * 4 + k]) * paint(pos[v * 3 + 1]); near[v * 9 + 3 + k] = nor[v * 3 + k] }
      for (let b = 0; b < 4; b++) for (let k = 0; k < 3; k++) near[v * 9 + 6 + k] += wei[v * 4 + b] * place[Math.min(joints - 1, bone[v * 4 + b])][k]
    }
    const keep = Uint8Array.from({ length: count }, (_, v) => pos[v * 3 + 1] > HEAD[who][0] && pos[v * 3 + 1] < HEAD[who][1] && pos[v * 3 + 2] > HEAD[who][2] ? 1 : 0)
    const goal = glow ? tris : Math.round(tris * GOAL / all)
    const [thin] = glow ? [idx] : S.simplifyWithAttributes(idx, pos, 3, near, 9, [0.9, 0.9, 0.9, 0.05, 0.05, 0.05, 0.12, 0.12, 0.12], keep, goal * 3, 1, ['Permissive'])
    was += tris; now += thin.length / 3
    const map = new Map(), index = Uint16Array.from(thin, (v) => { if (!map.has(v)) map.set(v, map.size); return map.get(v) })
    const old = [...map.keys()], pick = (T, n, f) => { const o = new T(old.length * n); old.forEach((v, k) => { for (let q = 0; q < n; q++) o[k * n + q] = f(v, q) }); return o }
    // (Bones' shares in bytes, their sum still whole)
    const shares = pick(Uint8Array, 4, (v, q) => Math.round(wei[v * 4 + q] * 255))
    for (let k = 0; k < old.length; k++) { const o = k * 4; let top = 0; for (let q = 1; q < 4; q++) if (shares[o + q] > shares[o + top]) top = q; shares[o + top] += 255 - shares[o] - shares[o + 1] - shares[o + 2] - shares[o + 3] }
    return {
      attributes: {
        POSITION: write(pick(Float32Array, 3, (v, q) => pos[v * 3 + q]), 5126, 'VEC3'),
        NORMAL: write(pick(Int8Array, 4, (v, q) => q === 3 ? 0 : Math.round(nor[v * 3 + q] * 127)), 5120, 'VEC4', true),
        COLOR_0: write(pick(Uint16Array, 4, (v, q) => Math.round(col[v * 4 + q] * 65535)), 5123, 'VEC4', true),
        JOINTS_0: write(pick(Uint8Array, 4, (v, q) => bone[v * 4 + q]), 5121, 'VEC4'),
        WEIGHTS_0: write(shares, 5121, 'VEC4', true)
      },
      indices: write(index, 5123, 'SCALAR'), material: p.material
    }
  })
  // The skeleton as it was. (`readFigure` takes the bones' places from the nodes, no more.)
  const out = {
    asset: { version: '2.0' }, nodes: j.nodes.map(({ name, translation, children, skin, mesh }) => ({ name, translation, children, skin, mesh })),
    materials: j.materials.map(({ name }) => ({ name })), meshes: [{ primitives }], skins: [{ joints: j.skins[0].joints }],
    accessors, bufferViews: views, buffers: [{ byteLength: bytes }]
  }
  let text = JSON.stringify(out); text += ' '.repeat((4 - text.length % 4) % 4)
  const head = Buffer.alloc(20), mid = Buffer.alloc(8), body = Buffer.concat(blobs)
  head.write('glTF', 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + text.length + body.length, 8); head.writeUInt32LE(text.length, 12); head.write('JSON', 16)
  mid.writeUInt32LE(body.length, 0); mid.write('BIN\0', 4)
  writeFileSync(join(MODELS, 'lean', `cast-${who}.glb`), Buffer.concat([head, Buffer.from(text), mid, body]))
  console.log(who, was, '→', now, 'triangles,', file.length, '→', 28 + text.length + body.length, 'bytes')
}
