// ─── Where the GameSnacks release is built and packed ───────────────────────
//
// Its own folder, never `dist/`: Vite empties its outDir on every build, and
// `dist/` holds the other portals' archives. Shared by `vite.config.ts` and
// `tools/gamesnacks/pack.mjs` so the two cannot drift apart.
//
//   dist-gamesnacks/game/     Vite's output (the runtime files)
//   dist-gamesnacks/upload/   what the Developer Console receives: the runtime
//                             files (lowercased), `game.json`, and the marketing
//                             images — drag THIS folder into "Upload new game"
//   dist-gamesnacks/castle-boom-gamesnacks.zip   the same folder as a PKZIP

export const GAMESNACKS_RELEASE_DIR = 'dist-gamesnacks'
export const GAMESNACKS_OUT_DIR = 'dist-gamesnacks/game'
export const GAMESNACKS_UPLOAD_DIR = 'dist-gamesnacks/upload'
export const GAMESNACKS_ZIP = 'dist-gamesnacks/castle-boom-gamesnacks.zip'
/** Marketing images live here in the upload, outside the runtime `files`. */
export const GAMESNACKS_MARKETING_DIR = 'marketing'

/**
 * A served file name GameSnacks accepts: lowercase, RFC 3986 unreserved
 * characters only (a-z 0-9 - . _ ~), `/` as the separator.
 */
export const isValidGameSnacksPath = (p: string): boolean => /^[a-z0-9._~-]+(\/[a-z0-9._~-]+)*$/.test(p)

/** A Rollup [name] made safe for that rule. */
export const gameSnacksSafeName = (name: string): string =>
  name.toLowerCase().replace(/[^a-z0-9._~-]+/g, '-').replace(/^-+|-+$/g, '') || 'chunk'
