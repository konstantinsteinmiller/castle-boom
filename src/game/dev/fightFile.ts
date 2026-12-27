import type { FightRow } from './fightRow'
import type { FightSample } from './fightSample'

/** The fights, and the samples of their bosses, on their way to the dev
 *  server's two files (`tools/fights/plugin.mjs`). */

export const FIGHTS_URL = '/__fights'
export const SAMPLES_URL = '/__fights/samples'
const FIGHTS = 'dev:fights'
const SAMPLES = 'dev:fightSamples'
/** Rows a request: a page that goes may send 64 KB at most. */
const BATCH: Readonly<Record<string, number>> = { [FIGHTS]: 60, [SAMPLES]: 60 }
/** Samples kept for a server that does not take them. */
const SAMPLES_MAX = 1500

const queued = <T>(key: string): T[] => {
  try { return JSON.parse(localStorage.getItem(key) ?? '[]') as T[] } catch { return [] }
}
const keep = (key: string, rows: readonly unknown[]): void => {
  if (rows.length) localStorage.setItem(key, JSON.stringify(rows))
  else localStorage.removeItem(key)
}

const sending = new Set<string>()
/** Every waiting row to the dev server; what it does not take waits here. */
const send = async (key: string, url: string): Promise<number> => {
  if (sending.has(key)) return queued(key).length
  sending.add(key)
  try {
    for (let rows = queued(key); rows.length; rows = queued(key)) {
      const some = rows.slice(0, BATCH[key])
      const res = await fetch(url, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', 'X-Fights': '1' }, body: JSON.stringify(some) })
      if (!res.ok || res.headers.get('X-Fights') !== '1') {
        console.warn('[fights] the dev server does not know this fight file yet: restart it. The fights wait in this browser.')
        break
      }
      keep(key, queued(key).slice(some.length))
    }
  } catch { /* offline: next time */ } finally { sending.delete(key) }
  return queued(key).length
}

/** …both files; how many fights still wait. */
export const sendFights = async (): Promise<number> => (await Promise.all([send(FIGHTS, FIGHTS_URL), send(SAMPLES, SAMPLES_URL)]))[0]

export const keepFight = (row: FightRow, samples: readonly FightSample[] = []): void => {
  keep(FIGHTS, [...queued(FIGHTS), row])
  if (samples.length) keep(SAMPLES, [...queued(SAMPLES), ...samples].slice(-SAMPLES_MAX))
}
