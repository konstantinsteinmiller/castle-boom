/**
 * ─── Time slicing for heavy builds ───────────────────────────────────────────
 *
 * Building a sector (level meshes, a dozen rigged machines) is a few hundred
 * milliseconds of pure JS on a desktop and several times that on a phone. Run
 * as one task it freezes the loading bar, the portal's own UI and every input
 * for its whole length. `await slice()` inside the long loops hands the thread
 * back to the browser whenever the budget is spent, so the loader keeps
 * painting while the level is built behind it.
 *
 * The budget is measured on the WALL CLOCK. Idle deadlines are a trap: a
 * `requestIdleCallback` that fires through its timeout reports zero time
 * remaining, so a deadline-driven loop crawls on exactly the busy phones this
 * exists for.
 *
 * The yield is `scheduler.yield()` where it exists, else a MessageChannel
 * task, never a timer: timers are clamped (4 ms nested, 1 s in a background
 * tab), and a player who switches tabs while the level loads must not come
 * back to a build that has barely moved.
 */

export type Slice = () => Promise<void> | void

type YieldingScheduler = { yield?: () => Promise<void> }

/** Give the browser a turn: render a frame, run input, then continue. */
export const yieldToBrowser = (): Promise<void> => {
  const s = (globalThis as { scheduler?: YieldingScheduler }).scheduler
  if (s?.yield) return s.yield()
  return new Promise((resolve) => {
    const ch = new MessageChannel()
    ch.port1.onmessage = () => resolve()
    ch.port2.postMessage(null)
  })
}

/** The slice while a loading screen hides the game (ms): only its bar and its
 *  little game have to keep up, so the build takes most of every turn. */
export const COVERED_SLICE_MS = 32
/** Behind a scene that is slow by itself, a level's build takes this share of
 *  a frame's time (ms at most): at 5 fps the usual 12 ms between two frames of
 *  200 were a twentieth of the time, and the whole build still lay ahead when
 *  the player skipped the intro (Poki, 2026-12-26). */
export const SLOW_FRAME_MS = 45
export const SLOW_SHARE = 0.5
export const SLOW_SLICE_MAX = 80
let covered = false
let paceMs = 0
let roomMs = 0
const room = (): void => {
  roomMs = Math.max(covered ? COVERED_SLICE_MS : 0, !covered && paceMs > SLOW_FRAME_MS ? Math.min(SLOW_SLICE_MAX, paceMs * SLOW_SHARE) : 0)
}
/** A loading screen is up (true): a level's build may take longer turns. */
export const setSliceRoom = (on: boolean): void => { covered = on; room() }
/** The scene's frame time now (ms, smoothed; 0: no say). */
export const setSlicePace = (ms: number): void => { paceMs = ms; room() }

/**
 * A slice gate: returns nothing (keep going) while the budget lasts, and a
 * promise that yields once it is spent. Call it often; it is one clock read.
 */
export const createSlicer = (budgetMs = 12): Slice => gate(() => budgetMs)

/** The gate for a level built behind a loading screen or the intro: longer
 *  turns while nobody would feel them (`setSliceRoom`, `setSlicePace`). */
export const createBuildSlicer = (budgetMs = 12): Slice => gate(() => budgetMs > roomMs ? budgetMs : roomMs)

/** The gate for what is built while the player plays: one turn of `budgetMs`
 *  in each picture and no more. (`scheduler.yield` comes back at once, before
 *  the next picture: up to seven turns ran inside one frame, 2026-12-30.) */
export const createFrameSlicer = (budgetMs: number): Slice => gate(() => budgetMs, () => afterPaint(250))

const gate = (budget: () => number, wait: () => Promise<void> = yieldToBrowser): Slice => {
  let start = performance.now()
  return () => {
    if (performance.now() - start < budget()) return
    return wait().then(() => { start = performance.now() })
  }
}

/** For callers that build synchronously on purpose (tests, tools). */
export const noSlice: Slice = () => {}

/**
 * Resolve once the page has painted a frame, so whatever feedback was just
 * put up (a loader, a transition) is ON SCREEN before heavy work starts.
 * Capped: a tab in the background gets no frames and must not stall.
 */
export const afterPaint = (capMs = 120): Promise<void> => new Promise((resolve) => {
  let done = false
  const go = () => { if (!done) { done = true; resolve() } }
  requestAnimationFrame(() => setTimeout(go, 0))
  setTimeout(go, capMs)
})
