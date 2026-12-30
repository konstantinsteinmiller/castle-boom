import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
// @ts-expect-error a plain script of the tool, without types
import { HUBS, perfTracePlugin } from '../../tools/perf-trace/plugin.mjs'

const read = (f: string): string => readFileSync(resolve(__dirname, '../..', f), 'utf8')
const run = (f: string): string | undefined => perfTracePlugin().transform(read(f), `C:/x/${f}`)?.code
const faults = (code: string): number => ts.transpileModule(code, { reportDiagnostics: true, compilerOptions: { target: ts.ScriptTarget.ESNext } }).diagnostics?.length ?? 0

describe('the build with timers (`pnpm build:trace`)', () => {
  // A renamed function would go untimed without a word.
  it.each(Object.entries(HUBS as Record<string, string[]>))('times the calls of %s, and it is still valid code', (file, fns) => {
    const out = run(file)!
    expect(faults(out)).toBe(0)
    expect(out).toContain('__pt.e(')
    const src = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true)
    const names = new Set<string>()
    const walk = (n: ts.Node): void => { const m = (n as { name?: ts.Node }).name; if (m) names.add(m.getText(src)); ts.forEachChild(n, walk) }
    walk(src)
    for (const f of fns.filter(f => f !== 'frameBody')) expect(names, f).toContain(f)
  })

  it('opens on a phone by the network address, in that build only', () => {
    const f = 'src/platforms/renderGate.ts'
    expect(run(f)).not.toContain("location.hostname.includes('localhost')")
    expect(read(f)).toContain("location.hostname.includes('localhost')")
  })

  it('is off unless PERF_TRACE=1 asks for it', () => {
    expect(read('vite.config.ts')).toMatch(/perfTrace = process\.env\.PERF_TRACE === '1' && command === 'build'/)
    expect(JSON.parse(read('package.json')).scripts['build:poki'] ?? '').not.toContain('PERF_TRACE')
  })
})
