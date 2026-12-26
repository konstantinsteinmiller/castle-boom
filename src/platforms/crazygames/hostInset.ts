/**
 * ─── The camera island, paid for once ────────────────────────────────────────
 *
 * On an iPhone in landscape the game sits in a frame on CrazyGames' page, to
 * the right of its bar with the exit and sound buttons. That bar already keeps
 * clear of the camera island. But iOS gives every frame the phone's own
 * `env(safe-area-inset-left)` (59 px), wherever the frame lies on the page, so
 * the HUD kept clear of the island a second time (owner, #240).
 *
 * How much the page takes can be read without asking it: in a frame on iOS
 * `outerWidth` is the width of the WHOLE page, `innerWidth` that of the frame
 * (WebKit, LocalDOMWindow.cpp). The difference is CrazyGames' bar:
 *   website, landscape          59 px and more  → no left inset
 *   iOS app, not in fullscreen  about 94 px     → no left inset
 *   iOS app in fullscreen       0               → the full inset, as before
 * A browser's own bar (Chrome's on the right) is outside the page and in
 * neither number. The bar is always on the left; the right inset stays.
 *
 * Where there is no inset (Android, desktop) the subtraction does nothing:
 * `--safe-left` (index.sass) never goes below 0. A page that hides the numbers
 * (private browsing answers `outerWidth` with `innerWidth`) keeps the inset.
 */

/** What the page keeps to itself beside the game's frame, in px. */
export const hostTakes = (outer: number, inner: number): number =>
  outer > inner && inner > 0 ? Math.round(outer - inner) : 0

let installed = false

/** Keep `--host-left` on <html> in step with the frame (CrazyGames build, once). */
export const installHostInset = (): void => {
  if (installed || typeof window === 'undefined' || window.self === window.top) return
  installed = true
  let last = -1
  const apply = (): boolean => {
    const px = hostTakes(window.outerWidth, window.innerWidth)
    if (px === last) return false
    document.documentElement.style.setProperty('--host-left', `${last = px}px`)
    return true
  }
  // iOS turns the page first and settles the frame's size a moment later. What
  // measures itself on a resize (the stick's home) has to do so again then.
  const late = (): void => { if (apply()) window.dispatchEvent(new Event('resize')) }
  const settle = (): void => { apply(); for (const ms of [150, 500, 1200]) setTimeout(late, ms) }
  apply()
  window.addEventListener('resize', settle)
  window.addEventListener('orientationchange', settle)
}
