import { isRunning, mountLoaderGame, serve, setOwn } from './index'

/**
 * The mini-game's inline entry: bundled into index.html by `vite.config.loaderGame.ts` and run the moment the parser reaches it, right
 * after the splash's place for it. Whether this device gets the game is settled here, before the first paint; the game itself is made
 * after it. The small handle on `window` lets the loader's own screen take the running game over (see `mountLoaderGame`).
 */
declare global {
  interface Window { __loaderGame?: { mount: typeof mountLoaderGame, running: () => boolean } }
}

if (typeof document === 'undefined') {
  // The same text on a worker (`viaWorker`): only the game, no page.
  serve(globalThis as unknown as Parameters<typeof serve>[0])
} else {
  const me = document.currentScript as HTMLScriptElement | null
  setOwn(me?.textContent ?? '', me?.src ?? '')
  window.__loaderGame = { mount: mountLoaderGame, running: isRunning }
  const el = document.querySelector<HTMLElement>('.s-mini')
  if (el && !isRunning()) mountLoaderGame(el)
}
