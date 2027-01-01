/**
 * ─── What Poki's playtest recorder films ─────────────────────────────────────
 *
 * The recorder in the PokiSDK does not film the page: it streams the canvas the
 * game names with `playtestSetCanvas`, else the largest one. Here that was the
 * battle alone: no health bars, no banners, no fire button, no result and no
 * workshop, in every recording (31 Dec 2026).
 *
 * The recorder takes several canvases and lays them over each other. So the
 * game names two: the battle's own, which the graphics chip hands over for next
 * to nothing, and over it a see-through one that the interface is painted into
 * (`pokiRecorder.ts`), from the moment the recorder asks for a stream until the
 * stream ends. A player who is not recorded pays for one canvas nobody sees and
 * nothing is drawn on: the painter is not even loaded.
 *
 * That one must be part of the page (or the recorder picks one itself), but a
 * second full-window canvas costs a slow computer a quarter of its pictures. So
 * it is not displayed, and as a browser films nothing that is not displayed its
 * stream is fed by hand: one picture whenever the interface has changed. Where
 * a browser cannot do that, it lies in the page unseen. NOT Poki's own page
 * snapshots: each one freezes the game for 0.5 to 3 s.
 *
 * `pnpm poki:rec-probe` runs Poki's own recorder on a build and holds what it
 * films against the screen; `deploy:poki` does so before every upload.
 */
import type { Recorder } from './pokiRecorder'

interface PlaytestSdk { playtestSetCanvas?: (c: HTMLCanvasElement | HTMLCanvasElement[]) => void }
/** Chrome's track that is written to (not in the DOM types). */
type Feed = MediaStreamTrack & { writable: WritableStream<VideoFrame> }
type FeedClass = new (init: { kind: 'video' }) => Feed

let source: HTMLCanvasElement | null = null

/** Call as soon as `window.PokiSDK` is there: its loader queues the call until the recorder's first look for a canvas. */
export const offerRecordingSource = (sdk: PlaytestSdk | null | undefined): void => {
  if (source || !sdk?.playtestSetCanvas || typeof document === 'undefined' || !document.body) return
  const c = document.createElement('canvas')
  c.width = Math.max(1, window.innerWidth)
  c.height = Math.max(1, window.innerHeight)
  const g = c.getContext('2d', { willReadFrequently: true })
  if (!g) return

  const FeedTrack = (window as unknown as { MediaStreamTrackGenerator?: FeedClass }).MediaStreamTrackGenerator
  const byHand = !!FeedTrack && typeof VideoFrame === 'function'
  c.id = 'poki-film'
  c.setAttribute('aria-hidden', 'true')
  c.style.cssText = byHand ? 'display:none' : 'position:fixed;left:0;top:0;width:100vw;height:100vh;opacity:0;pointer-events:none;z-index:-1'
  document.body.appendChild(c)

  let tracks: MediaStreamTrack[] = []
  let writers: { track: MediaStreamTrack; to: WritableStreamDefaultWriter<VideoFrame> }[] = []
  let recorder: Recorder | null = null
  let starting = false
  const live = (): boolean => tracks.some((t) => t.readyState !== 'ended')
  /** The layer as it is now, to everyone who films it. */
  const send = (): void => {
    writers = writers.filter((w) => w.track.readyState !== 'ended')
    for (const w of writers) {
      // (Nobody has taken the last one yet: the next will do.)
      if ((w.to.desiredSize ?? 1) <= 0) continue
      const f = new VideoFrame(c, { timestamp: Math.round(performance.now() * 1000) })
      w.to.write(f).catch(() => f.close())
    }
  }
  /** From now on both are filmed (the recorder asks for the streams again). */
  const withBattle = (battle: HTMLCanvasElement): void => {
    // `window.PokiSDK` of now: the core has replaced the loader that was handed in.
    const now = (window as unknown as { PokiSDK?: PlaytestSdk }).PokiSDK ?? sdk
    try { now.playtestSetCanvas?.([battle, c]) } catch (e) { console.warn('[poki] playtestSetCanvas threw', e) }
  }
  const native = HTMLCanvasElement.prototype.captureStream
  c.captureStream = function (fps?: number): MediaStream {
    let stream: MediaStream
    if (byHand) {
      const track = new FeedTrack({ kind: 'video' })
      writers.push({ track, to: track.writable.getWriter() })
      stream = new MediaStream([track])
    } else {
      // A canvas nothing was drawn on has no stream to give.
      g.clearRect(0, 0, 1, 1)
      stream = native.call(this, fps)
    }
    tracks = [...tracks.filter((t) => t.readyState !== 'ended'), ...stream.getVideoTracks()]
    if (recorder) recorder.again()
    else if (!starting) {
      starting = true
      void import('./pokiRecorder').then((m) => { recorder = m.startRecorder(g, { live, withBattle, send }) }).catch(() => { starting = false })
    }
    return stream
  }
  source = c
  try { sdk.playtestSetCanvas(c) } catch (e) { console.warn('[poki] playtestSetCanvas threw', e) }
}
