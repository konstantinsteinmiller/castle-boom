import type { FightRow } from './fightRow'

/** The fights on their way to the dev server's file (`tools/fights/plugin.mjs`). */

const QUEUE = 'dev:fights'
export const FIGHTS_URL = '/__fights'

const queued = (): FightRow[] => {
  try { return JSON.parse(localStorage.getItem(QUEUE) ?? '[]') as FightRow[] } catch { return [] }
}
const keep = (rows: FightRow[]): void => {
  if (rows.length) localStorage.setItem(QUEUE, JSON.stringify(rows))
  else localStorage.removeItem(QUEUE)
}

let sending = false
/** Every waiting row to the dev server; what it does not take waits here. */
export const sendFights = async (): Promise<number> => {
  const rows = queued()
  if (!rows.length || sending) return rows.length
  sending = true
  try {
    const res = await fetch(FIGHTS_URL, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', 'X-Fights': '1' }, body: JSON.stringify(rows) })
    if (res.ok && res.headers.get('X-Fights') === '1') keep(queued().slice(rows.length))
    else console.warn('[fights] the dev server has no fight file yet: restart it. The fights wait in this browser.')
  } catch { /* offline: next time */ } finally { sending = false }
  return queued().length
}

export const keepFight = (row: FightRow): void => keep([...queued(), row])
