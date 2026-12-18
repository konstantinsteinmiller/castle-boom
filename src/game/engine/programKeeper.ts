// ─── Programs kept across levels (2026-12-18) ───────────────────────────────
//
// three.js frees a shader program when the last material using it is
// disposed. A mission disposes all of its materials when it ends, so the next
// level linked again every program the last one had: the toon and outline
// variants, the sky city's windows, glow and traffic, the flames, the sparks
// (perf seam, the tutorial → first stage: ~20 programs in the loader, the
// slowest part of it on a weak GPU).
//
// Before a mission goes, `keepPrograms` gives each program it used one more
// user: a twin of the material on a 3-vertex stand-in of the same kind of
// object (mesh, skinned mesh, points…), compiled once in the mission's own
// light and fog, so the cache key comes out the same. The twins are never
// drawn and hold no textures (a 1×1 stand-in where the key needs a map), so
// all they keep alive is the programs. Each key is kept once per session.
//
// `?perf=keep-legacy` turns it off (the 2.6.2 baseline arm).

import {
  BufferAttribute, BufferGeometry, InstancedBufferAttribute, InstancedMesh, Line, LineSegments, Mesh, Points, Scene, SkinnedMesh, Sprite, Texture,
  WebGLRenderTarget, type Camera, type Material, type Object3D, type WebGLRenderer
} from 'three'
import { perfFlag } from '@/use/perfVariants'
import { isPerfProbeEnabled } from '@/use/usePerfProbe'

export const KEEP_LEGACY = perfFlag('keep-legacy')

const kept = new Set<string>()
const keepers: Scene[] = []
const blank = new Map<string, Texture>()

/** A texture-free stand-in with what the program key reads of a texture. */
const standIn = (t: Texture): Texture => {
  const k = `${t.colorSpace}|${t.channel}|${(t as { isCubeTexture?: boolean }).isCubeTexture ? 'c' : ''}|${(t as { isDataArrayTexture?: boolean }).isDataArrayTexture ? 'a' : ''}`
  let s = blank.get(k)
  if (!s) {
    s = new Texture()
    s.colorSpace = t.colorSpace
    s.channel = t.channel
    blank.set(k, s)
  }
  return s
}

const stripTextures = (m: Material): void => {
  const rec = m as unknown as Record<string, unknown>
  for (const key of Object.keys(rec)) {
    const v = rec[key]
    if (v && (v as Texture).isTexture) rec[key] = standIn(v as Texture)
  }
  const u = (m as { uniforms?: Record<string, { value: unknown }> }).uniforms
  if (u) for (const k of Object.keys(u)) if ((u[k]!.value as Texture | null)?.isTexture) u[k]!.value = null
}

/** The smallest geometry with the same attribute names and morph targets. */
const standInGeometry = (g: BufferGeometry): BufferGeometry => {
  const out = new BufferGeometry()
  for (const [name, a] of Object.entries(g.attributes)) {
    out.setAttribute(name, new BufferAttribute(new Float32Array(3 * a.itemSize), a.itemSize))
  }
  for (const [name, list] of Object.entries(g.morphAttributes)) {
    ;(out.morphAttributes as Record<string, BufferAttribute[]>)[name] = list.map(a => new BufferAttribute(new Float32Array(3 * a.itemSize), a.itemSize))
  }
  out.morphTargetsRelative = g.morphTargetsRelative
  return out
}

const twinOf = (o: Object3D, m: Material): Object3D | null => {
  const g = (o as Mesh).geometry as BufferGeometry | undefined
  if (!g || (o as { isBatchedMesh?: boolean }).isBatchedMesh) return null
  const inst = o as InstancedMesh
  if (inst.isInstancedMesh && inst.morphTexture) return null
  const mat = m.clone()
  mat.onBeforeCompile = m.onBeforeCompile
  mat.customProgramCacheKey = m.customProgramCacheKey
  stripTextures(mat)
  const geo = standInGeometry(g)
  if (inst.isInstancedMesh) {
    // The city's towers, glows and traffic: the key reads instancing and
    // whether each instance has a colour.
    const t = new InstancedMesh(geo, mat, 1)
    if (inst.instanceColor) t.instanceColor = new InstancedBufferAttribute(new Float32Array(3), 3)
    return t
  }
  if ((o as SkinnedMesh).isSkinnedMesh) return new SkinnedMesh(geo, mat)
  if ((o as Mesh).isMesh) return new Mesh(geo, mat)
  if ((o as Points).isPoints) return new Points(geo, mat)
  if ((o as LineSegments).isLineSegments) return new LineSegments(geo, mat)
  if ((o as Line).isLine) return new Line(geo, mat)
  if ((o as Sprite).isSprite) return new Sprite(mat as never)
  return null
}

/**
 * Keep every program `scene`'s materials linked (call while the mission's
 * scene, lights and fog are still whole, before its materials are disposed).
 */
export const keepPrograms = (r: WebGLRenderer, scene: Scene, camera: Camera): void => {
  if (KEEP_LEGACY) return
  const props = (r as unknown as { properties: { get(o: object): { programs?: Map<string, unknown> } } }).properties
  const screen = new Scene()
  const target = new Scene()
  const wanted: string[] = []
  scene.traverse((o) => {
    const mats = (o as { material?: Material | Material[] }).material
    if (!mats) return
    for (const m of Array.isArray(mats) ? mats : [mats]) {
      const keys = [...(props.get(m).programs?.keys() ?? [])].filter(k => !kept.has(k))
      if (!keys.length) continue
      for (const k of keys) { kept.add(k); wanted.push(k) }
      // A program for the screen and/or one for an off-screen target (the
      // loader's uploads draw into one, in linear colour).
      if (keys.some(k => k.includes(',srgb,'))) { const t = twinOf(o, m); if (t) screen.add(t) }
      if (keys.some(k => k.includes(',srgb-linear,'))) { const t = twinOf(o, m); if (t) target.add(t) }
    }
  })
  const prev = r.getRenderTarget()
  try {
    if (screen.children.length) {
      r.setRenderTarget(null)
      r.compile(screen, camera, scene)
      keepers.push(screen)
    }
    if (target.children.length) {
      const rt = new WebGLRenderTarget(1, 1)
      r.setRenderTarget(rt)
      r.compile(target, camera, scene)
      r.setRenderTarget(prev)
      rt.dispose()
      keepers.push(target)
    }
    if (isPerfProbeEnabled()) {
      // Perf seam: did each twin land on a program the mission had?
      const want = new Set(wanted)
      let hit = 0
      let miss = 0
      const misses: string[] = []
      for (const sc of [screen, target]) for (const t of sc.children) {
        for (const k of props.get((t as Mesh).material as Material).programs?.keys() ?? []) {
          if (want.has(k)) hit++
          else { miss++; if (misses.length < 6) misses.push(k.slice(0, 160)) }
        }
      }
      const got = new Set<string>()
      for (const sc of [screen, target]) for (const t of sc.children) for (const k of props.get((t as Mesh).material as Material).programs?.keys() ?? []) got.add(k)
      const unmatched = [...want].filter(k => !got.has(k)).map(k => k.slice(0, 60))
      const w = window as unknown as { __keepLog?: unknown[] }
      ;(w.__keepLog ??= []).push({ wanted: want.size, twins: screen.children.length + target.children.length, hit, miss, misses, unmatched, at: Math.round(performance.now()), keys: wanted.map(k => k.slice(0, 40)), programs: (r.info.programs ?? []).length })
    }
  } catch (e) {
    console.warn('[programKeeper] could not keep programs', e)
  } finally {
    r.setRenderTarget(prev)
  }
}

/** Test seam: how many twins are holding programs. */
export const keptTwins = (): number => keepers.reduce((n, s) => n + s.children.length, 0)
