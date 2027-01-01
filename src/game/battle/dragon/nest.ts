import {
  Bone, BufferGeometry, Color, Float32BufferAttribute, Group, Matrix4, Mesh, MeshLambertMaterial, Quaternion, Skeleton, SkinnedMesh, Texture, TextureLoader, Vector3
} from 'three'
import { readFigure, type Figure } from '../rig'
import { GRAVITY } from '../chunks'
import { readDragon, type DragonFigure, type Paint } from './rig'
import fullUrl from '@/assets/models/dragon/dragon.glb?url'
import leanUrl from '@/assets/models/dragon/dragon-lean.glb?url'
import eggUrl from '@/assets/models/dragon/egg.glb?url'
import fullMap from '@/assets/models/dragon/dragon.webp?url'
import leanMap from '@/assets/models/dragon/dragon-lean.webp?url'
import reliefMap from '@/assets/models/dragon/dragon-relief.webp?url'

/** ─── What the dragon is made of: his sculpt, his paint, the egg he comes out of, the rock he sits on. ─── */
export interface Nest { fig: DragonFigure; paint: Paint }

const bytes = async (url: string): Promise<ArrayBuffer> => { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.arrayBuffer() }
const picture = async (url: string): Promise<Texture> => { const t = await new TextureLoader().loadAsync(url); t.flipY = false; t.anisotropy = 4; return t }

const nests = new Map<string, Promise<Nest>>()
/** Fetched once; what fails is asked for again next time. `rich`: with every scale in relief. */
export const loadNest = (lean: boolean, rich: boolean): Promise<Nest> => {
  const key = `${lean}${rich}`
  let n = nests.get(key)
  if (!n) {
    n = (async () => {
      const [buf, map, relief] = await Promise.all([bytes(lean ? leanUrl : fullUrl), picture(lean ? leanMap : fullMap), rich ? picture(reliefMap) : null])
      return { fig: readDragon(buf), paint: { map, relief } }
    })().catch((e) => { nests.delete(key); throw e })
    nests.set(key, n)
  }
  return n
}
let egg: Promise<Figure> | null = null
export const loadEgg = (): Promise<Figure> => (egg ??= bytes(eggUrl).then(readFigure).catch((e) => { egg = null; throw e }))

const q = new Quaternion(), axis = new Vector3()

/** The egg: a shell of twelve shards, whole until he wants out. One metre tall before `scale`. */
export class Egg {
  readonly root = new Group()
  private readonly shards: { b: Bone; home: Vector3; out: Vector3; v: Vector3; spin: Vector3 }[] = []
  private readonly mesh: SkinnedMesh
  private burst = false

  constructor(fig: Figure, readonly scale: number) {
    const bones = fig.bones.map((d) => { const b = new Bone(); b.name = d.name; b.position.set(...d.at); return b })
    fig.bones.forEach((d, n) => { if (d.parent >= 0) bones[d.parent]!.add(bones[n]!) })
    this.mesh = new SkinnedMesh(fig.parts[0]!, new MeshLambertMaterial({ vertexColors: true }))
    this.mesh.add(bones[0]!)
    this.mesh.frustumCulled = false
    this.mesh.name = 'egg'
    this.root.add(this.mesh)
    this.root.scale.setScalar(scale)
    this.mesh.updateMatrixWorld(true)
    this.mesh.bind(new Skeleton(bones), new Matrix4())
    bones.forEach((b) => {
      if (!b.name.startsWith('shard')) return
      const home = b.position.clone(), out = home.clone().sub(axis.set(0, 0.48, 0)).normalize()
      this.shards.push({ b, home, out, v: new Vector3(), spin: new Vector3() })
    })
  }

  /** How far it has cracked (0..1): the shards part by a finger's breadth, each at its own time. */
  crack(k: number, time: number): void {
    if (this.burst) return
    this.shards.forEach((s, n) => {
      const e = Math.min(1, Math.max(0, k * 1.6 - (n % 5) * 0.14)), shake = e * 0.006 * Math.sin(time * 60 + n)
      s.b.position.copy(s.home).addScaledVector(s.out, e * 0.028 + shake)
      s.b.quaternion.setFromAxisAngle(axis.set(s.out.z, 0.3, -s.out.x).normalize(), e * 0.05 * (n % 2 ? 1 : -1))
    })
  }

  /** Off they fly. */
  open(): void {
    this.burst = true
    for (const s of this.shards) {
      const f = 1.6 + Math.random() * 1.8
      s.v.copy(s.out).multiplyScalar(f)
      // (Towards the eye our wall ends soon: none of them ends in the air there.)
      if (s.v.z > 0) s.v.z *= 0.12
      s.v.y = Math.abs(s.v.y) * 0.6 + 1.8 + Math.random() * 1.8
      s.spin.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(5 + Math.random() * 7)
    }
  }

  /** The shards fall, jump once and lie. */
  step(dt: number): void {
    if (!this.burst) return
    const g = GRAVITY * 0.7 / this.scale
    for (const s of this.shards) {
      const p = s.b.position
      if (p.y <= 0.05 && Math.abs(s.v.y) < 0.3) continue
      s.v.y -= g * dt
      p.addScaledVector(s.v, dt)
      const w = s.spin.length()
      s.b.quaternion.premultiply(q.setFromAxisAngle(axis.copy(s.spin).divideScalar(w || 1), w * dt))
      if (p.y < 0.05 && s.v.y < 0) { p.y = 0.05; s.v.y *= -0.32; s.v.x *= 0.5; s.v.z *= 0.5; s.spin.multiplyScalar(0.35); if (s.v.y < 0.5) s.v.y = 0 }
    }
  }

  dispose(): void { (this.mesh.material as MeshLambertMaterial).dispose(); this.mesh.skeleton.dispose() }
}

/** A stack of rock with a flat top, one metre high and as wide as `r`: scaled to where he sits. */
export const makeStack = (rock: string, cap: string): Mesh => {
  const pos: number[] = [], col: number[] = [], N = 11, a = new Color(rock), c = new Color(cap), tint = new Color()
  const rings = [[1.32, 0], [1.02, 0.18], [1.10, 0.42], [0.86, 0.66], [0.98, 0.9], [0.9, 1]] as const
  const at = (r: number, k: number): Vector3 => {
    const [w, y] = rings[r]!, f = (k % N) / N * Math.PI * 2 + (r % 2) * 0.28, j = 0.88 + 0.24 * ((Math.sin((k % N) * 12.9 + r * 78.2) * 43758.5) % 1 + 1) % 1
    return new Vector3(Math.cos(f) * w * j, y, Math.sin(f) * w * j)
  }
  const tri = (p: Vector3, u: Vector3, v: Vector3, k: number, top: boolean): void => {
    tint.copy(top ? c : a).multiplyScalar(0.84 + 0.05 * (k % 5))
    for (const o of [p, u, v]) { pos.push(o.x, o.y, o.z); col.push(tint.r, tint.g, tint.b) }
  }
  for (let r = 0; r < rings.length - 1; r++) for (let k = 0; k < N; k++) {
    tri(at(r, k), at(r + 1, k), at(r, k + 1), k + r, false)
    tri(at(r, k + 1), at(r + 1, k), at(r + 1, k + 1), k + r * 2, r === rings.length - 2)
  }
  const mid = new Vector3(0, 1.0, 0), top = rings.length - 1
  for (let k = 0; k < N; k++) tri(mid, at(top, k + 1), at(top, k), k, true)
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new Float32BufferAttribute(col, 3))
  g.computeVertexNormals()
  const m = new Mesh(g, new MeshLambertMaterial({ vertexColors: true, flatShading: true }))
  m.name = 'stack'
  return m
}
