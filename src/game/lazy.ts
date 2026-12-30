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

/** Fetched once the first battle is up. */
export const preloadUiChunks = (): Promise<unknown> => loadGameModals().catch(() => { /* fetched again when shown */ })
