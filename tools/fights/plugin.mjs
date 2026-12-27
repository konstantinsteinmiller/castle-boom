/**
 * DEV ONLY (`apply: 'serve'`): the boss fights played on the dev server, kept
 * in `tests/boss-fights.csv` (`src/game/dev/fightLog.ts` sends them,
 * `/fight-analysis` reads them).
 *
 *   GET  /__fights   the file ('' with none yet)
 *   …/__fights/samples  the same for the boss's own numbers during them
 *                    (`tests/boss-fights-samples.csv`)
 *   POST /__fights   rows to append (JSON; the X-Fights header keeps other
 *                    sites' pages out: it takes a preflight nobody answers)
 */
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const KEY = /^[a-z_]{1,32}$/
const cell = v => {
  let s = String(v ?? '').replace(/[\r\n]+/g, ' ').slice(0, 200)
  // A spreadsheet must not take a text for a formula
  if (typeof v === 'string' && /^[=+@-]/.test(s)) s = `'${s}`
  return /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** Appends `rows` under the file's own head line; new columns go to its end. */
export const appendFights = (file, rows) => {
  const names = [...new Set(rows.flatMap(r => Object.keys(r)))].filter(k => KEY.test(k))
  let text = existsSync(file) ? readFileSync(file, 'utf8') : ''
  if (!text.trim()) { text = names.join(',') + '\n'; writeFileSync(file, text) }
  let head = text.split(/\r?\n/, 1)[0].replace(/^\uFEFF/, '').split(',')
  const more = names.filter(n => !head.includes(n))
  if (more.length) {
    head = [...head, ...more]
    const nl = text.search(/\r?\n/)
    text = head.join(',') + (nl < 0 ? '\n' : text.slice(nl))
    writeFileSync(file, text)
  }
  // (A page that went before the answer came sends its rows once more)
  const had = new Set(text.split(/\r?\n/))
  const lines = rows.map(r => head.map(k => cell(r[k])).join(',')).filter(l => !had.has(l))
  if (lines.length) appendFileSync(file, (text.endsWith('\n') ? '' : '\n') + lines.join('\n') + '\n')
}

export const fightsPlugin = (path = process.env.FIGHTS_CSV || 'tests/boss-fights.csv') => ({
  name: 'boss-fights',
  apply: 'serve',
  configureServer(server) {
    const files = { '/__fights': resolve(server.config.root, path), '/__fights/samples': resolve(server.config.root, path.replace(/(\.csv)?$/, '-samples.csv')) }
    // Written mid-game: it must not reload the page.
    server.watcher.unwatch(Object.values(files))
    server.middlewares.use((req, res, next) => {
      const file = files[(req.url ?? '').split('?')[0]]
      if (!file) { next(); return }
      res.setHeader('X-Fights', '1')
      res.setHeader('Cache-Control', 'no-store')
      const end = (code, text = '') => { res.statusCode = code; res.end(text) }
      if (req.method === 'GET') {
        res.setHeader('Content-Type', 'text/csv; charset=utf-8')
        end(200, existsSync(file) ? readFileSync(file, 'utf8') : '')
        return
      }
      if (req.method !== 'POST' || req.headers['x-fights'] !== '1') { end(405); return }
      let body = ''
      req.setEncoding('utf8')
      req.on('data', d => { body += d; if (body.length > 1e6) req.destroy() })
      req.on('end', () => {
        try {
          const rows = JSON.parse(body)
          if (!Array.isArray(rows) || !rows.length || rows.length > 500 || rows.some(r => !r || typeof r !== 'object')) { end(400); return }
          appendFights(file, rows)
          end(200)
        } catch (e) { end(500, String(e)) }
      })
    })
  }
})
