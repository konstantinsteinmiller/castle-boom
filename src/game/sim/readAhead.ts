/**
 * ─── The small files of the next rooms (#242) ────────────────────────────────
 *
 * The big things (every model, texture and shader of a mission) are loaded and
 * uploaded behind the loading screen; the rooms themselves are built on the way
 * (`Mission.stepBackfill`). What was still fetched at the moment it was needed
 * are the small ones: Atlas's recordings (5–16 kB) and the mini-boss's face for
 * his card. They are read ahead here, the next room's before the one after's,
 * one file at a time and none while a fight is on.
 */

/** Between two files (s): never two decodes in one frame. */
export const READ_GAP = 0.35
/** This many doors on. */
export const READ_HOPS = 2

export type AheadFile = { voice: string } | { face: string }

interface Foe { kind: string; room: number; state: string; elite?: boolean; element?: string; challenge?: { spec: { id: string } } }

/** What the rooms within `READ_HOPS` doors will ask for, the nearest room's
 *  first; `heard`: this line of Atlas's will not be said again (pure, tests). */
export const filesAhead = (hops: readonly number[], foes: readonly Foe[], heard: (line: string) => boolean): AheadFile[] => {
  const near = foes.filter(e => e.state !== 'dead' && (hops[e.room] ?? Infinity) <= READ_HOPS).sort((a, b) => hops[a.room]! - hops[b.room]!)
  const out: AheadFile[] = []
  for (const e of near) {
    if (e.challenge) out.push({ face: e.challenge.spec.id })
    if (e.kind === 'iceGolem') out.push({ voice: 'atlas.warn.iceGolem' })
    for (const what of [e.kind, e.elite ? 'elite' : '', e.element && e.element !== 'none' ? e.element : '']) {
      if (what && !e.challenge && !heard(`scan.${what}`)) out.push({ voice: `atlas.scan.${what}` })
    }
  }
  return out
}

export class ReadAhead {
  private queue: AheadFile[] = []
  private readonly asked = new Set<string>()
  private gap = 0

  /** `voice`: fetch and decode a recording (nothing if there is none); `face`: a mini-boss's picture. */
  constructor(private readonly voice: (id: string) => void, private readonly face: (id: string) => void) {}

  /** Flux is in another room: what lies ahead now (what was not read yet of the last list is dropped). */
  aim(files: readonly AheadFile[]): void {
    this.queue = files.filter(f => !this.asked.has(JSON.stringify(f)))
  }

  /** One step; `calm`: he walks, nothing shoots at him. */
  step(dt: number, calm: boolean): void {
    this.gap -= dt
    if (!calm || this.gap > 0) return
    let f = this.queue.shift()
    while (f && this.asked.has(JSON.stringify(f))) f = this.queue.shift()
    if (!f) return
    this.asked.add(JSON.stringify(f))
    this.gap = READ_GAP
    if ('voice' in f) this.voice(f.voice)
    else this.face(f.face)
  }
}
