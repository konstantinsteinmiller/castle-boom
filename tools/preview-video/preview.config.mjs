/**
 * ─── Castle Boom video configuration ─────────────────────────────────────────
 *
 *   pnpm preview:video --formats preview        # the two portal clips, both ways up
 *   node tools/preview-video/record.mjs --help
 *
 * The recorder (`record.mjs` + `lib/`) is the gameplay-video-pipeline skill's,
 * verbatim. This file and `scenarios/*` are the game's half. The scenarios
 * still stage the earlier game: they have to be written anew for Castle Boom.
 */
export default {
  // The port-ownership check: a stale server from another game answers too.
  title: 'Castle Boom',

  // The DEV server: `window.__game` / `window.__trailer` and the clean flag are
  // `import.meta.env.DEV` only. Port 2091 is the recorder's own (5173 is
  // `pnpm dev`), and its dependency cache is its own too, so starting it never
  // re-bundles under a dev server someone already has open.
  server: {
    mode: 'dev',
    port: 2091,
    command: 'pnpm',
    args: ['exec', 'vite', '--port', '{port}', '--strictPort'],
    // The leaderboard is blanked: `.env` holds the live board, and a take that
    // finishes a mission must not post a score to it.
    // The sculpted bosses and the window fight are filmed whatever `.env` says.
    env: { VITE_CACHE_DIR: 'node_modules/.vite-preview', VITE_LEADERBOARD_URL: '', VITE_LEADERBOARD_SECRET: '', VITE_APP_HD_BOSSES: 'true', VITE_APP_FIGHT_SHOW_OFF: 'true' },
    readyTimeoutMs: 120_000,
    // The recording page never hears hot reload: a file written anywhere in the
    // repo mid-take would reload the page out from under the frame loop.
    hotReload: false
  },

  formats: {
    // The portal previews: a SUCCESS and a FAIL clip, portrait and landscape,
    // 10 s, clean. `pnpm preview:video --formats preview`. Both orientations
    // stay at or under dprCap() 2, so the canvas is drawn at the full size.
    preview: {
      durationMs: 10_000,
      quality: ['lossless', 'high'],
      orientations: {
        portrait: { width: 720, height: 1280, dpr: 2, isMobile: true, hasTouch: true },
        landscape: { width: 1280, height: 720, dpr: 1.6, isMobile: false, hasTouch: false }
      },
      scenarios: { success: 'preview-success', fail: 'preview-fail' }
    },
    // The CrazyGames previews (pv-*): two boss-fight + platforming cuts, each a
    // SUCCESS and a FAIL, recorded shot by shot (make-previews.mjs) per size.
    // dpr 2 keeps the canvas at the full output size (dprCap() is 2).
    pv: {
      durationMs: 3_000,
      quality: ['lossless'],
      orientations: {
        portrait: { width: 720, height: 1280, dpr: 2, isMobile: true, hasTouch: true },
        landscape: { width: 1280, height: 720, dpr: 1.6, isMobile: false, hasTouch: false },
        tall: { width: 1080, height: 1620, dpr: 2, isMobile: true, hasTouch: true }
      }
    }
  },

  scenarios: ['pv-shot'],
  fps: 30,
  outDir: 'preview-videos',
  capture: 'virtual',
  seedRandom: 7,

  clean: {
    enabled: true,
    // The WebGL canvas: every HUD node, banner, subtitle, name card and the
    // lock-on bracket are DOM and go. What the renderer draws in the world is
    // gameplay and stays (attack telegraphs, the arm cannon, Atlas).
    keep: ['canvas.game-canvas'],
    suppressCanvasText: true
  },

  urlParams: {
    // Pin the device class: a headless GPU must never be read as a weak one
    // (dpr 1, low scenery) halfway through a take.
    device: 'normal',
    scenery: 'full'
  },

  async onPageReady() { /* the scenario boots the game itself */ }
}
