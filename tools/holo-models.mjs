// ─── The hall's hologram figures ─────────────────────────────────────────────
//
//   node tools/holo-models.mjs [most triangles, 2600]
//
// Thins each light sculpt (src/assets/models/lite/*.bin) into the figure that
// stands over its pedestal in the Lab's hall (src/assets/models/holo/*.bin):
// one shell, no ink, no colours that matter (a hologram has one), at most that
// many triangles. The same file layout (tools/blender/export_sculpt.py), so
// `parseSculpt` reads it. Run it again after a light sculpt has changed.
//
// meshoptimizer comes with three's own tools (pnpm's store), not with us.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { join, resolve } from 'node:path'

const MOST = Number(process.argv[2] ?? 2600)
const store = 'node_modules/.pnpm'
const pack = readdirSync(store).find(d => d.startsWith('meshoptimizer@'))
const { MeshoptSimplifier: S } = await import(pathToFileURL(resolve(join(store, pack, 'node_modules/meshoptimizer/index.js'))).href)
await S.ready

const IN = 'src/assets/models/lite'
const OUT = 'src/assets/models/holo'
mkdirSync(OUT, { recursive: true })
const pad4 = n => (n + 3) & ~3

for (const file of readdirSync(IN).filter(f => f.endsWith('.bin'))) {
  const raw = readFileSync(join(IN, file))
  const buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)
  const n = new DataView(buf).getUint32(0, true)
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)))
  const base = 4 + n
  // One soup of the body and its lamps, welded by place and bone (a joint is
  // two parts, each on its own bone: they must not grow together).
  const weld = new Map()
  const pos = [], bone = [], col = [], idx = []
  for (const kind of ['toon', 'glow']) {
    const m = head.meshes[kind]
    let at = base + m.at
    const p = new Int16Array(buf, at, m.verts * 4); at += m.verts * 8 + m.verts * 4
    const c = new Uint8Array(buf, at, m.verts * 4); at += m.verts * 4
    const tri = new Uint16Array(buf, at, m.tris * 3)
    const to = []
    for (let i = 0; i < m.verts; i++) {
      const key = `${p[i * 4]},${p[i * 4 + 1]},${p[i * 4 + 2]},${c[i * 4 + 3]}`
      if (!weld.has(key)) {
        weld.set(key, bone.length)
        pos.push(p[i * 4] * head.scale, p[i * 4 + 1] * head.scale, p[i * 4 + 2] * head.scale)
        bone.push(c[i * 4 + 3]); col.push(c[i * 4], c[i * 4 + 1], c[i * 4 + 2])
      }
      to.push(weld.get(key))
    }
    for (let i = 0; i < tri.length; i += 3) {
      const [a, b, d] = [to[tri[i]], to[tri[i + 1]], to[tri[i + 2]]]
      if (a !== b && b !== d && d !== a) idx.push(a, b, d)
    }
  }
  const P = new Float32Array(pos)
  const [out, err] = S.simplify(new Uint32Array(idx), P, 3, MOST * 3, 0.03, ['Prune'])
  // Only the corners still used, with normals of their own
  const map = new Map()
  const tri = [...out].map((i) => { if (!map.has(i)) map.set(i, map.size); return map.get(i) })
  const keep = [...map.keys()]
  const nor = new Float64Array(keep.length * 3)
  for (let i = 0; i < out.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => out[i + k])
    const u = [0, 1, 2].map(k => P[b * 3 + k] - P[a * 3 + k])
    const v = [0, 1, 2].map(k => P[c * 3 + k] - P[a * 3 + k])
    const f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    for (let k = 0; k < 3; k++) for (let q = 0; q < 3; q++) nor[tri[i + k] * 3 + q] += f[q]
  }
  const V = keep.length
  const body = new ArrayBuffer(V * 16 + pad4(tri.length * 2))
  const p16 = new Int16Array(body, 0, V * 4)
  const n8 = new Int8Array(body, V * 8, V * 4)
  const c8 = new Uint8Array(body, V * 12, V * 4)
  keep.forEach((i, w) => {
    const l = Math.hypot(nor[w * 3], nor[w * 3 + 1], nor[w * 3 + 2]) || 1
    for (let k = 0; k < 3; k++) {
      p16[w * 4 + k] = Math.round(P[i * 3 + k] / head.scale)
      n8[w * 4 + k] = Math.round(nor[w * 3 + k] / l * 127)
      c8[w * 4 + k] = col[i * 3 + k]
    }
    c8[w * 4 + 3] = bone[i]
  })
  new Uint16Array(body, V * 16, tri.length).set(tri)
  const none = { at: body.byteLength, verts: 0, tris: 0, parts: [] }
  // (Its turning parts keep their bones: `spin`)
  const { arcs: _a, fires: _f, ...extra } = head.extra ?? {}
  const text = JSON.stringify({ ...head, extra, meshes: { toon: { at: 0, verts: V, tris: tri.length / 3, parts: [['figure', tri.length / 3]] }, glow: none, hull: none } })
  const json = Buffer.from(text.padEnd(Math.ceil(text.length / 4) * 4))
  const len = Buffer.alloc(4)
  len.writeUInt32LE(json.length)
  const all = Buffer.concat([len, json, Buffer.from(body)])
  writeFileSync(join(OUT, file), all)
  console.log(file.padEnd(20), `${idx.length / 3} → ${tri.length / 3} triangles, ${V} corners, off by at most ${(err * 100).toFixed(2)} %, ${(all.length / 1024).toFixed(0)} KB`)
}
