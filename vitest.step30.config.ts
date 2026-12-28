import { defineConfig, mergeConfig } from 'vitest/config'
import base from './vitest.config'
// The suite with the mission at 30 steps a second (what a slow weak device plays,
// `engine/paceWatch.ts`): `npx vitest run --config vitest.step30.config.ts tests/game`.
// Every second 1/60 update runs as one of 1/30; a press in the skipped one waits for it.
const A = '  update(rawDt: number, first: boolean): void {'
const B = `  private __skip = false
  private __kept: Record<string, unknown> = {}
  update(d: number, f: boolean): void {
    const inp = this.input as unknown as Record<string, unknown>
    if (d > 1 / 50) { this.__u30(d, f); return }
    if (this.__skip) {
      this.__skip = false
      this.__kept = Object.fromEntries(Object.entries(inp).filter(([k, v]) => v === true && /Pressed|Released|Queued/.test(k)))
      return
    }
    this.__skip = true
    Object.assign(inp, this.__kept)
    this.__kept = {}
    this.__u30(d * 2, f)
  }
  __u30(rawDt: number, first: boolean): void {`
export default mergeConfig(base, defineConfig({
  plugins: [{
    name: 'step30',
    enforce: 'pre',
    transform(code: string, id: string) {
      if (!/sim[\\/]mission\.ts$/.test(id)) return null
      if (!code.includes(A)) throw new Error('step30: Mission.update has a new signature')
      return code.replace(A, () => B)
    }
  }]
}))
