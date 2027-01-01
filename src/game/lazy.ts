/**
 * ─── The game's on-demand chunks ─────────────────────────────────────────────
 *
 * Every `import()` the game makes at run time lives here, because this file is
 * excluded from the obfuscator (`obfuscatorExclude.ts`). Its stringArray pass
 * rewrites string literals into decoder calls at random: an `import('./x')`
 * rewritten so cannot be followed by the bundler, its chunk is never built, and
 * the call fails in the shipped game only.
 *
 * A new lazy chunk gets its loader HERE; `tests/meta/lazyImports.test.ts`
 * fails on a dynamic import in any file the obfuscator would see.
 */

/** The modals: Vue components in a chunk of their own, so neither they nor
 *  their CSS are in the first load (`views/GameScene.vue`). */
export const loadGameModals = () => import('../components/modals/GameModals.vue')

/** What a castle that rolls or flies stands on (`battle/carrier.ts`): only for such a castle. */
export const loadCarrier = () => import('./battle/carrier')

/** Who cheers in the rubble (`battle/cheer.ts`, VITE_APP_CHEER). */
export const loadCheer = () => import('./battle/cheer')

/** Two players (`duel/`, VITE_APP_TWO_PLAYERS): the mode, and what is over it. */
export const loadDuel = () => import('./duel/mode')
export const loadDuelHud = () => import('../components/battle/DuelHud.vue')
export const loadDuelModal = () => import('../components/modals/DuelModal.vue')

/** The dragon (`battle/dragon/hatchling.ts`, VITE_APP_DRAGON): his body, his egg and how he flies. */
export const loadHatchling = () => import('./battle/dragon/hatchling')
/** His picture in the workshop. */
export const loadDragonPortrait = () => import('./battle/dragon/portrait')

/** Fetched once the first battle is up. */
export const preloadUiChunks = (): Promise<unknown> => loadGameModals().catch(() => { /* fetched again when shown */ })
