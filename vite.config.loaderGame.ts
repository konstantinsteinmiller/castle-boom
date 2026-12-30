// ─── The loading mini-game, inlined into index.html (#Mini1, #262) ──────────
//
// src/utils/loaderGame is the source. index.html holds one marker right after
// the splash; this plugin bundles the game (esbuild) and writes it there as an
// inline classic <script>, so it runs from the first HTML byte with no request.
// It also writes the CSP meta tag, with the inline script's sha256 in
// script-src: the hash is taken from the exact bytes it inlines, so the two
// cannot drift (tests/platforms/loaderInline.test.ts).
//
// The one exception is the Playgama build (the YouTube Playables submission):
// Playables runs the game under YouTube's own CSP, which a hash in our page
// cannot open, so there it is an external same-origin file.

import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'
import { buildCsp } from './src/platforms/csp'

export const LOADER_MARKER = '<!--loader-game-->'
export const LOADER_FILE = 'js/loader-game.js'
export const CSP_PLACEHOLDER = '<!-- CSP meta tag injected by vite.config.ts at build time -->'

/** The script as it ships: one minified bundle of its own. */
export const loaderCode = (): string => {
  // esbuild comes with vite.
  const at = createRequire(resolve(__dirname, 'package.json'))
  const esbuild = createRequire(at.resolve('vite/package.json'))('esbuild') as { buildSync: (o: object) => { outputFiles: { text: string }[] } }
  const out = esbuild.buildSync({
    entryPoints: [resolve(__dirname, 'src/utils/loaderGame/boot.ts')], bundle: true, minify: true, format: 'iife', target: 'es2019', write: false, legalComments: 'none'
  })
  // Nothing in the code may close the element early.
  return out.outputFiles[0]!.text.trim().replace(/<\/script/gi, '<\\/script')
}

/** A CSP source expression for one inline script's exact text. */
export const scriptHash = (code: string): string => `'sha256-${createHash('sha256').update(code, 'utf8').digest('base64')}'`

export interface LoaderGameOptions {
  /** false: keep it a file of its own (Playgama / Playables). */
  inline: boolean
  /** Builds whose portal forbids a game CSP meta tag. */
  skipCspMeta: boolean
}

/** index.html with the mini-game in it (or its file named) and the CSP meta tag written. */
export const transformIndex = (html: string, env: Record<string, string>, o: LoaderGameOptions, base = './'): string => {
  if (!html.includes(LOADER_MARKER)) throw new Error(`[loader-game] index.html has no ${LOADER_MARKER}`)
  const code = o.inline ? loaderCode() : ''
  // (Functions: a `$&` in the code must stay what it is.)
  const out = html.replace(LOADER_MARKER, () => o.inline ? `<script>${code}</script>` : `<script src="${base}${LOADER_FILE}"></script>`)
  const csp = buildCsp(env, o.inline ? [scriptHash(code)] : [])
  return out.replace(CSP_PLACEHOLDER, () => o.skipCspMeta ? '' : `<meta http-equiv="Content-Security-Policy" content="${csp}" />`)
}

export const loaderGamePlugin = (env: Record<string, string>, o: LoaderGameOptions): Plugin => {
  let outDir = ''
  let base = './'
  let build = false
  return {
    name: 'inject-csp-and-loader-game',
    configResolved(c) { outDir = resolve(c.root, c.build.outDir); base = c.base; build = c.command === 'build' },
    // After Vite's own work on the page, so that it leaves the file's tag alone. The dev server always inlines (a fresh one every load).
    // (The benches under dev/ are pages of their own, never built.)
    transformIndexHtml: { order: 'post', handler: (html, ctx) => ctx.path.startsWith('/dev/') ? html : transformIndex(html, env, { ...o, inline: o.inline || !build }, base) },
    closeBundle() {
      if (!build || o.inline) return
      const file = resolve(outDir, LOADER_FILE)
      mkdirSync(resolve(file, '..'), { recursive: true })
      writeFileSync(file, loaderCode())
    }
  }
}
