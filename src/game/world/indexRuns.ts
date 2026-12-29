import { BufferAttribute, BufferGeometry, Sphere, Vector3 } from 'three'
import { merge } from '../models/kit'

/**
 * ─── Many static items in one draw, each shown or hidden (2026-12-21) ────────
 *
 * Every item's triangles merged into ONE geometry (one draw call a material),
 * each item's run of the index remembered. `show` packs the shown items' runs
 * to the front of the live index and draws only those (`drawRange`): a hidden
 * item costs nothing, not even its vertices. The index is rewritten only when
 * the shown set changes (a door coming into or out of view), never per frame.
 *
 * The geometry's bounding sphere follows the shown items (`bounds`), so the
 * merged mesh is still frustum-culled: off screen, no draw at all, as each
 * item's own mesh was.
 *
 * For things culled one by one: a terrain map's door frames (`climbMesh.ts`),
 * which were three draw calls a door, and every plain door (`doorBatch.ts`).
 */
export class IndexRuns {
  /** Every item's triangles, in item order. */
  private readonly all: Uint16Array | Uint32Array
  private readonly live: BufferAttribute
  private readonly shown: Uint8Array
  /** The sphere around the shown items (empty: none shown). */
  readonly bounds = new Sphere()
  /** Each item's own sphere, grown by `pad` (room for its moving parts). */
  private readonly spheres: Sphere[]

  constructor(
    readonly geo: BufferGeometry,
    private readonly runs: ReadonlyArray<readonly [number, number]>,
    spheres: ReadonlyArray<Sphere | null> = [],
    pad = 0
  ) {
    const src = geo.index!.array
    this.all = src.slice() as Uint16Array | Uint32Array
    this.live = new BufferAttribute(src.slice() as Uint16Array | Uint32Array, 1)
    geo.setIndex(this.live)
    this.shown = new Uint8Array(runs.length).fill(1)
    this.spheres = runs.map((_, n) => {
      const s = spheres[n]?.clone() ?? new Sphere()
      if (!s.isEmpty()) s.radius += pad
      return s
    })
    this.fit()
    geo.boundingSphere = this.bounds
  }

  /** The same items over the same corners, shown and hidden by themselves (an
   *  outline that ends nearer than its body). */
  twin(): IndexRuns {
    const g = new BufferGeometry()
    for (const [k, a] of Object.entries(this.geo.attributes)) g.setAttribute(k, a)
    g.setIndex(new BufferAttribute(this.all.slice(), 1))
    return new IndexRuns(g, this.runs, this.spheres)
  }

  /** `bounds` around the shown items' spheres. */
  private fit(): void {
    const b = this.bounds.makeEmpty()
    for (let n = 0; n < this.runs.length; n++) {
      const s = this.spheres[n]!
      if (!this.shown[n] || s.isEmpty()) continue
      b.union(s)
    }
    // Nothing shown: a point far below everything, never in a view.
    if (b.isEmpty()) b.set(FAR, 0)
  }

  /** Item `n`'s run of the merged index: [first index, count]. */
  run(n: number): readonly [number, number] {
    return this.runs[n]!
  }

  /** Draw the items with `on(n)` true, and only those. True if it changed. */
  show(on: (n: number) => boolean): boolean {
    let changed = false
    for (let n = 0; n < this.runs.length; n++) {
      const v = on(n) ? 1 : 0
      if (v !== this.shown[n]) {
        this.shown[n] = v
        changed = true
      }
    }
    if (!changed) return false
    const out = this.live.array as Uint16Array | Uint32Array
    let at = 0
    for (let n = 0; n < this.runs.length; n++) {
      if (!this.shown[n]) continue
      const [s, c] = this.runs[n]!
      out.set(this.all.subarray(s, s + c), at)
      at += c
    }
    this.live.clearUpdateRanges()
    this.live.addUpdateRange(0, Math.max(at, 1))
    this.live.needsUpdate = true
    this.geo.setDrawRange(0, at)
    this.fit()
    return true
  }
}

/** Merge the items (null: an item with nothing) into one `IndexRuns`, every
 *  item shown; null when no item has anything. All must be indexed. */
export const indexRuns = (items: ReadonlyArray<BufferGeometry | null>, pad = 0): IndexRuns | null => {
  const parts: BufferGeometry[] = []
  const spheres = items.map(g => {
    if (!g?.index?.count) return null
    if (!g.boundingSphere) g.computeBoundingSphere()
    return g.boundingSphere!.clone()
  })
  const runs: Array<[number, number]> = []
  let at = 0
  for (const g of items) {
    const c = g?.index?.count ?? 0
    runs.push([at, c])
    if (g && c) {
      parts.push(g)
      at += c
    }
  }
  if (!parts.length) return null
  const geo = merge(parts)
  if (!geo.index || geo.index.count !== at) throw new Error('indexRuns: every item must be indexed')
  return new IndexRuns(geo, runs, spheres, pad)
}

const FAR = new Vector3(0, -1e6, 0)
