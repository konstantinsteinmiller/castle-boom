// @vitest-environment node
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { LOADER_FILE, LOADER_MARKER, loaderCode, scriptHash, transformIndex } from '../../vite.config.loaderGame'
import { buildCsp } from '../../src/platforms/csp'

// ─── The loading mini-game is inlined, and the CSP carries its hash ────────
//
// The plugin bundles src/utils/loaderGame, writes it into index.html and its
// sha256 into the CSP meta tag. Run on the real index.html here, the hash in
// the policy must be the hash of the exact bytes inlined, or the browser
// refuses the game on every build that ships a CSP.

const html = readFileSync(resolve(__dirname, '../../index.html'), 'utf8')
const csp = (out: string): string => /<meta http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(out)?.[1] ?? ''
const inlined = (out: string): string[] => [...out.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]!)
const directive = (policy: string, name: string): string[] => (new RegExp(`${name} ([^;]+)`).exec(policy)?.[1] ?? '').split(' ')

describe('the inlined loading mini-game', () => {
  const out = transformIndex(html, {}, { inline: true, skipCspMeta: false })

  it('stands once, after its place on the splash and before every other script of the page', () => {
    expect(html.split(LOADER_MARKER).length).toBe(2)
    expect(out).not.toContain(LOADER_MARKER)
    const scripts = inlined(out)
    expect(scripts).toHaveLength(1)
    expect(scripts[0]).toBe(loaderCode())
    const at = out.indexOf('<script>')
    expect(at).toBeGreaterThan(out.indexOf('class="s-mini"'))
    expect(at).toBeLessThan(out.indexOf('<div id="app">'))
    expect(at).toBeLessThan(out.indexOf('sdk.crazygames.com/crazygames-sdk'))
  })

  it('its sha256 is in script-src, and a worker of its own text is allowed', () => {
    expect(directive(csp(out), 'script-src')).toContain(scriptHash(inlined(out)[0]!))
    expect(directive(csp(out), 'script-src')).not.toContain('\'unsafe-inline\'')
    expect(directive(csp(out), 'worker-src')).toContain('blob:')
    expect(csp(out).replace(` ${scriptHash(inlined(out)[0]!)}`, '')).toBe(buildCsp({}))
  })

  it.each([['Glitch', { VITE_APP_GLITCH: 'true' }], ['GameDistribution', { VITE_APP_GAME_DISTRIBUTION: 'true' }]])('no hash beside unsafe-inline, which it would switch off for the ads (%s)', (_, env) => {
    const src = directive(csp(transformIndex(html, env as unknown as Record<string, string>, { inline: true, skipCspMeta: false })), 'script-src')
    expect(src).toContain('\'unsafe-inline\'')
    expect(src.some((s) => s.startsWith('\'sha256-'))).toBe(false)
  })

  it('stays small: seven figures and their little drawer, no engine', () => {
    expect(gzipSync(loaderCode()).length).toBeLessThan(40_000)
    expect(gzipSync(out).length).toBeLessThan(45_000)
  })

  it('keeps nothing, asks nobody: no storage, no request, no Page Visibility API (GameSnacks), no early end of its element', () => {
    expect(loaderCode()).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie|visibilitychange|visibilityState|document\.hidden|fetch\(|XMLHttpRequest|<\/script/i)
  })

  it('is a file of its own, with no hash, where it is not inlined (Playgama / Playables)', () => {
    const page = transformIndex(html, {}, { inline: false, skipCspMeta: true })
    expect(page).toContain(`<script src="./${LOADER_FILE}"></script>`)
    expect(inlined(page)).toHaveLength(0)
    expect(page).not.toMatch(/Content-Security-Policy/)
  })

  it('is inlined without a meta tag on builds that forbid one (Poki, Yandex, GamePix)', () => {
    const page = transformIndex(html, {}, { inline: true, skipCspMeta: true })
    expect(inlined(page)).toHaveLength(1)
    expect(page).not.toMatch(/Content-Security-Policy|CSP meta tag injected/)
  })
})
