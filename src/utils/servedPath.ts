// ─── The path a runtime-built asset URL is served under ─────────────────────
//
// GameSnacks: "all file names and paths must be lowercase" (and RFC 3986
// unreserved characters only). `public/` keeps its camelCase names (SFX recipes,
// voice line ids, Master portraits — the names are keys elsewhere in the code),
// so on that build the pack step (`tools/gamesnacks/pack.mjs`) lowercases every
// copied file and the URLs the game BUILDS at runtime go through here.
// Only the path is lowercased; a `?v=<hash>` cache-buster keeps its case.
// Every other build: identity.

export const servedPath = (path: string): string => {
  if (import.meta.env.VITE_APP_GAMESNACKS !== 'true') return path
  const q = path.indexOf('?')
  return q < 0 ? path.toLowerCase() : path.slice(0, q).toLowerCase() + path.slice(q)
}
