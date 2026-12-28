import { BufferAttribute, BufferGeometry, Color, Float32BufferAttribute, Vector3 } from 'three'
import { BAND_HI, BAND_LO, FLUX_HEAD, SABER_GRIP, SABER_LEN, type HeroBuildOpts, type HeroColors } from './hero'
import { PAL } from './palette'
import { cap, merge, paint, rcyl, torus, xform } from './kit'
import type { SculptData } from './sculpted'

/**
 * ─── Flux's sculpt in his gear's colours ────────────────────────────────────
 *
 * The sculpt is painted pearl, with its shading in the paint. Which of its
 * pieces a kit repaints is told by their names (tools/blender/flux.py):
 * `main:`, `accent:`, `buster:`, `core:`, `visor:`. A slot's new colour goes
 * under the shading that is there: each vertex keeps how much darker (or
 * lighter) than plain pearl it was painted.
 *
 * And the Shade: its right arm is the left one mirrored, a saber in the fist.
 */

type Stops = ReadonlyArray<readonly [number, string]>
const PEARL = new Color('#f4f3f0')
/** The plasma's rim: a kit's glow is its own colour from there in. */
const AMBER = new Color('#ff9f1a')
const lum = (r: number, g: number, b: number): number => 0.2126 * r + 0.7152 * g + 0.0722 * b
const sstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** The visor band's paint at a point of it (`d`, from the skull's middle), as
 *  android_parts.py paints it: dark at its foot, a pale streak, a light lip. */
const bandPaint = (visor: Color[], d: Vector3, out: Color): void => {
  const az = Math.atan2(d.x, d.z)
  const t = (Math.asin(Math.max(-1, Math.min(1, d.y / d.length()))) - BAND_LO) / (BAND_HI - BAND_LO)
  const streak = sstep(0, 0.45, -az) * (1 - sstep(0.95, 1.4, -az)) * sstep(0.38, 0.62, t)
  out.copy(visor[0]!).lerp(visor[1]!, sstep(0, 0.25, t)).lerp(visor[2]!, streak)
  out.lerp(visor[3]!, 0.8 * sstep(0.74, 0.86, t) * (1 - sstep(0.96, 1, t)))
}

/** Where on a colour ramp a painted colour lies, and what another ramp has there. */
const reRamp = (from: Stops, to: Stops): ((c: Color) => void) => {
  const a = from.map(([t, h]) => [t, new Color(h)] as const)
  const b = to.map(([t, h]) => [t, new Color(h)] as const)
  const v = new Vector3()
  const w = new Vector3()
  return (c) => {
    let best = Infinity
    let at = 0
    for (let i = 1; i < a.length; i++) {
      const [t0, c0] = a[i - 1]!
      const [t1, c1] = a[i]!
      v.set(c1.r - c0.r, c1.g - c0.g, c1.b - c0.b)
      w.set(c.r - c0.r, c.g - c0.g, c.b - c0.b)
      const l = v.lengthSq()
      const k = l > 1e-9 ? Math.min(1, Math.max(0, w.dot(v) / l)) : 0
      const off = w.addScaledVector(v, -k).lengthSq()
      if (off < best - 1e-7) { best = off; at = t0 + (t1 - t0) * k }
    }
    let i = 1
    while (i < b.length - 1 && at > b[i]![0]) i++
    const [t0, c0] = b[i - 1]!
    const [t1, c1] = b[i]!
    c.copy(c0).lerp(c1, Math.min(1, Math.max(0, (at - t0) / (t1 - t0))))
  }
}

/** The sculpt's body (or the first-person cannon) with its slots in these colours. */
export const paintSlots = (d: SculptData, c: HeroColors, head: HeroBuildOpts['head'] = {}): BufferGeometry => {
  const src = d.body
  const col = new Float32Array(src.attributes.color!.array as Float32Array)
  const pos = src.attributes.position!
  const idx = src.index!.array
  const slots: Record<string, Color | null> = {}
  for (const k of ['main', 'accent', 'buster'] as const) slots[k] = c[k] === PAL.heroPearl ? null : new Color(c[k])
  slots.core = c.core === PAL.heroPlasma ? null : new Color(c.core)
  const visor = (head.visor ?? c.visor)?.map(h => new Color(h))
  const lens = head.lens ? reRamp(FLUX_HEAD.lens, head.lens) : null
  const halo = head.halo
    ? reRamp([...FLUX_HEAD.halo, [1, FLUX_HEAD.glass]], [...head.halo, [1, head.glass ?? FLUX_HEAD.glass]])
    : null
  const neck = d.bones.find(b => b[0] === 'head')
  const skull = new Vector3(neck?.[1], (neck?.[2] ?? 0) + 0.345, neck?.[3])
  const v = new Vector3()
  const q = new Color()
  const done = new Uint8Array(pos.count)
  let at = 0
  for (const [name, tris] of d.parts) {
    const [slot] = name.split(':') as [string]
    const to = name.includes(':') ? slots[slot] : undefined
    const by = slot === 'visor' && visor
      ? (i: number) => bandPaint(visor, v.fromBufferAttribute(pos, i).sub(skull), q)
      : to
        ? slot === 'core'
          ? () => { q.copy(to).multiplyScalar(Math.min(1, lum(q.r, q.g, q.b) / lum(AMBER.r, AMBER.g, AMBER.b))) }
          : () => { q.setRGB(to.r * Math.min(1.2, q.r / PEARL.r), to.g * Math.min(1.2, q.g / PEARL.g), to.b * Math.min(1.2, q.b / PEARL.b)) }
        : /^eye[LR]$/.test(name) && lens
          ? () => lens(q)
          : /^halo[LR]$/.test(name) && halo ? () => halo(q) : null
    for (let k = at; by && k < at + tris * 3; k++) {
      const i = idx[k]!
      if (done[i]) continue
      done[i] = 1
      q.setRGB(col[i * 3]!, col[i * 3 + 1]!, col[i * 3 + 2]!)
      by(i)
      col[i * 3] = q.r
      col[i * 3 + 1] = q.g
      col[i * 3 + 2] = q.b
    }
    at += tris * 3
  }
  const g = new BufferGeometry()
  for (const k in src.attributes) g.setAttribute(k, src.attributes[k]!)
  g.setAttribute('color', new Float32BufferAttribute(col, 3))
  g.setIndex(src.index)
  for (const q of src.groups) g.addGroup(q.start, q.count, q.materialIndex)
  return g
}

/** One material's triangles of a geometry, compacted, with the right arm made
 *  the left one's mirror image. */
const mirrorArm = (src: BufferGeometry, from: number, count: number, bones: SculptData['bones']): BufferGeometry => {
  const id = (n: string): number => bones.findIndex(b => b[0] === n)
  const left = new Map([[id('shoulderL'), id('shoulderR')], [id('elbowL'), id('elbowR')]])
  const right = new Set(left.values())
  const idx = src.index!.array
  const skin = src.attributes.skinIndex!
  const at = new Map<number, number>()
  const verts: Array<[from: number, mirrored: boolean]> = []
  const out: number[] = []
  const put = (i: number, mirrored: boolean): number => {
    const key = i * 2 + (mirrored ? 1 : 0)
    let k = at.get(key)
    if (k === undefined) {
      at.set(key, k = verts.length)
      verts.push([i, mirrored])
    }
    return k
  }
  for (let t = from; t < from + count; t += 3) {
    const [a, b, c] = [idx[t]!, idx[t + 1]!, idx[t + 2]!]
    const bone = skin.getX(a)
    if (right.has(bone)) continue
    out.push(put(a, false), put(b, false), put(c, false))
    if (left.has(bone)) out.push(put(a, true), put(c, true), put(b, true))
  }
  const g = new BufferGeometry()
  for (const k in src.attributes) {
    const s = src.attributes[k] as BufferAttribute
    const n = s.itemSize
    const Arr = s.array.constructor as new (n: number) => Float32Array
    const arr = new Arr(verts.length * n)
    verts.forEach(([i, m], j) => {
      for (let a = 0; a < n; a++) arr[j * n + a] = s.array[i * n + a]!
      if (!m) return
      if (k === 'position' || k === 'normal') arr[j * n] = -arr[j * n]!
      if (k === 'skinIndex') arr[j * n] = left.get(s.array[i * n]!)!
    })
    g.setAttribute(k, new BufferAttribute(arr, n, s.normalized))
  }
  g.setIndex(out)
  return g
}

/** A part drawn in code, rigid on one bone, with the sculpt's attributes. */
const onBone = (g: BufferGeometry, bone: number, p: Vector3): BufferGeometry => {
  g.translate(p.x, p.y, p.z)
  const n = g.attributes.position!.count
  const skin = new Uint8Array(n * 4)
  const weight = new Uint8Array(n * 4)
  for (let i = 0; i < n; i++) { skin[i * 4] = bone; weight[i * 4] = 255 }
  g.setAttribute('skinIndex', new BufferAttribute(skin, 4))
  g.setAttribute('skinWeight', new BufferAttribute(weight, 4, true))
  g.setAttribute('outlinePull', new BufferAttribute(new Float32Array(n), 1))
  return g
}

/** The Shade's body out of his: these colours, that head, a saber in the right fist
 *  (without one: his own arm cannon, `buildShadeGunner`). */
export const shadeFrom = (d: SculptData, c: HeroColors, o: HeroBuildOpts): SculptData => {
  const painted = paintSlots(d, c, o.head)
  if (!o.saber) {
    const { gloss: _shine, ...plain } = d.extra
    return { ...d, body: painted, extra: o.gloss === false ? plain : d.extra }
  }
  const [lit, glow] = painted.groups as [BufferGeometry['groups'][0], BufferGeometry['groups'][0]]
  const elbow = d.bones.findIndex(b => b[0] === 'elbowR')
  const at = new Vector3(d.bones[elbow]![1], d.bones[elbow]![2], d.bones[elbow]![3]).add(new Vector3(...SABER_GRIP))
  const { blade, hilt } = o.saber
  // (as drawn in hero.ts, with a light model's segments)
  const grip = (): BufferGeometry => xform(rcyl(0.026, 0.2, 0.008, 10, 1), [0, 0, 0], [Math.PI / 2, 0, 0])
  const toon = merge([mirrorArm(painted, lit.start, lit.count, d.bones), onBone(paint(grip(), hilt), elbow, at)])
  const shine = merge([
    mirrorArm(painted, glow.start, glow.count, d.bones),
    onBone(paint(xform(torus(0.034, 0.011, 5, 12), [0, 0, 0.1]), blade), elbow, at),
    onBone(paint(xform(cap(0.03, SABER_LEN - 0.06, 8, 2), [0, 0, 0.1 + SABER_LEN / 2], [Math.PI / 2, 0, 0]), blade), elbow, at)
  ])
  const hull = merge([mirrorArm(d.hull, 0, d.hull.index!.count, d.bones), onBone(paint(grip(), hilt), elbow, at)])
  const body = merge([toon, shine], true)
  const tris = (g: BufferGeometry): number => g.index!.count / 3
  const { gloss, ...extra } = d.extra
  return {
    ...d, body, hull,
    tris: { toon: tris(toon), glow: tris(shine), hull: tris(hull) },
    parts: [['shade', tris(toon)], ['shine', tris(shine)]],
    extra: o.gloss === false ? extra : { ...extra, ...(gloss ? { gloss } : {}) }
  }
}

/** The first-person cannon in these colours: its lit and its glowing part, and
 *  the outline's hull (in place: `tools/blender/flux_arm.py`). */
export const paintArm = (d: SculptData, c: HeroColors): { toon: BufferGeometry; glow: BufferGeometry; hull: BufferGeometry } => {
  const g = paintSlots(d, c)
  const part = (from: BufferGeometry, start: number, count: number, names: string[]): BufferGeometry => {
    const out = new BufferGeometry()
    for (const k of names) out.setAttribute(k, from.attributes[k]!)
    out.setIndex(new BufferAttribute((from.index!.array as Uint16Array).slice(start, start + count), 1))
    return out
  }
  const names = ['position', 'normal', 'color']
  const [lit, shine] = g.groups as [BufferGeometry['groups'][0], BufferGeometry['groups'][0]]
  return { toon: part(g, lit.start, lit.count, names), glow: part(g, shine.start, shine.count, names), hull: part(d.hull, 0, d.hull.index!.count, [...names, 'outlinePull']) }
}
