#!/usr/bin/env node
/**
 * ─── One held connection to the user's Brave ────────────────────────────────
 *
 *   node tools/shorts-release/bridge.mjs [--port 9479]
 *
 * Brave asks the user to ALLOW every new DevTools connection. This holds ONE
 * (playwright-core over the browser WebSocket named in DevToolsActivePort)
 * and runs job modules against it on request, so a whole release, and any
 * probing while a site's upload form changes, costs one Allow click:
 *
 *   curl "http://127.0.0.1:9479/run?job=<abs path to job.mjs>&arg=<json>"
 *   curl "http://127.0.0.1:9479/quit"          (disconnects, never closes the browser)
 *
 * A job is `export default async ({ browser, context, log, arg }) => result`.
 * It is imported fresh on every call (a cache-busting query), so a job file can
 * be edited between calls without restarting the bridge.
 */
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { browserEndpoint } from './lib/brave.mjs'

const root = resolve(dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '../..')
const require = createRequire(resolve(root, 'package.json'))
const port = Number(process.argv[process.argv.indexOf('--port') + 1]) || 9479

const endpoint = browserEndpoint()
console.log(`bridge: connecting to ${endpoint} (click "Allow" in Brave)`)
const browser = await require('playwright-core').chromium.connectOverCDP(endpoint, { timeout: 0 }) // waits as long as the user takes to click Allow
const context = browser.contexts()[0]
console.log(`bridge: connected, ${context.pages().length} tabs; listening on http://127.0.0.1:${port}`)

let busy = false
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  if (url.pathname === '/quit') {
    res.end('bye\n')
    browser.removeAllListeners('disconnected')
    server.close()
    await browser.close().catch(() => {}) // over CDP this only disconnects
    process.exit(0)
  }
  if (url.pathname !== '/run') { res.statusCode = 404; return res.end() }
  if (busy) { res.statusCode = 409; return res.end('busy\n') }
  busy = true
  const logs = []
  const log = (...a) => { const l = a.join(' '); logs.push(l); console.log(l) }
  try {
    const job = await import(`${pathToFileURL(url.searchParams.get('job')).href}?t=${Date.now()}`)
    const arg = url.searchParams.get('arg') ? JSON.parse(url.searchParams.get('arg')) : undefined
    const result = await job.default({ browser, context, log, arg })
    res.end(JSON.stringify({ ok: true, logs, result }, null, 1) + '\n')
  } catch (e) {
    console.log(e.stack)
    res.end(JSON.stringify({ ok: false, logs, error: String(e.stack ?? e) }, null, 1) + '\n')
  } finally {
    busy = false
  }
})
server.listen(port, '127.0.0.1')
browser.on('disconnected', () => { console.log('bridge: browser disconnected'); process.exit(1) })
