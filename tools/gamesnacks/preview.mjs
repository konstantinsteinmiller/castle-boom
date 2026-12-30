#!/usr/bin/env node
// ─── node tools/gamesnacks/preview.mjs [--port N] [--dir dist-gamesnacks/upload]
//
// Serve the packed GameSnacks upload the way the host runs it, for a person or
// for `e2e.mjs`:
//
//   • the game in an iframe sandboxed like GameSnacks' own
//     (`allow-scripts allow-forms allow-same-origin`: no popups, no top
//     navigation, no modal dialogs, no Pointer Lock);
//   • `window.GameSnacks` from `emulator.js`, injected as the frame's first
//     script, with its storage held by THIS host page — so "Reload game"
//     proves a save survives a reload exactly as GameSnacks.storage does;
//   • host controls: pause / resume, platform audio, ad behaviour, reload,
//     clear storage, and a live log of SDK events and rule violations;
//   • a CASE-SENSITIVE file server (Windows' file system is not): a request
//     whose case differs from the file on disk is a 404, as on the real CDN.
//     Every 404 is listed at /__gs/404s.
//
// `startPreview()` is exported for the e2e run; run directly it serves until
// Ctrl+C.

import { createServer } from 'node:http'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(here, '..', '..')

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream',
  '.webmanifest': 'application/manifest+json', '.txt': 'text/plain'
}

const HOST_PAGE = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>GameSnacks preview — Castle Boom</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  html,body{margin:0;height:100%;background:#202124;color:#e8eaed;font:13px system-ui,sans-serif}
  #wrap{display:flex;height:100%}
  #stage{flex:1;position:relative;min-width:0}
  #game{position:absolute;inset:0;width:100%;height:100%;border:0;background:#000}
  #panel{width:300px;display:flex;flex-direction:column;gap:6px;padding:8px;box-sizing:border-box;border-left:1px solid #444;overflow:auto}
  #panel.hidden{display:none}
  button,select{font:inherit;padding:4px 6px}
  #log{flex:1;min-height:120px;overflow:auto;background:#111;padding:4px;font:11px ui-monospace,monospace;white-space:pre-wrap}
  .v{color:#ff8a80}
</style></head>
<body><div id="wrap">
  <div id="stage"><iframe id="game" title="game" sandbox="allow-scripts allow-forms allow-same-origin" allow="autoplay; fullscreen; gamepad"></iframe></div>
  <div id="panel">
    <b>GameSnacks host (emulated)</b>
    <div><button id="pause">Pause</button> <button id="resume">Resume</button></div>
    <label><input type="checkbox" id="audio" checked> platform audio on</label>
    <label>interstitial <select id="inter"><option>show</option><option>capped</option></select></label>
    <label>reward <select id="reward"><option>offer</option><option>none</option></select></label>
    <div><button id="reload">Reload game</button> <button id="clear">Clear storage</button></div>
    <div id="stats"></div>
    <div id="log"></div>
  </div>
</div>
<script>
(function () {
  var q = new URLSearchParams(location.search)
  if (q.has('nopanel')) document.getElementById('panel').classList.add('hidden')
  var mem = {}
  var events = [], violations = []
  var log = document.getElementById('log')
  function line (text, cls) {
    var d = document.createElement('div'); if (cls) d.className = cls; d.textContent = text
    log.appendChild(d); log.scrollTop = log.scrollHeight
  }
  window.__gsHost = {
    storage: {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null },
      setItem: function (k, v) { mem[k] = String(v) },
      removeItem: function (k) { delete mem[k] },
      clear: function () { mem = {} },
      dump: function () { return JSON.parse(JSON.stringify(mem)) }
    },
    events: events,
    violations: violations,
    onEvent: function (e) { events.push(e); line(e.t + 'ms ' + e.type + (e.data !== null ? ' ' + JSON.stringify(e.data) : '')) },
    onViolation: function (v) { violations.push(v); line('VIOLATION ' + v.rule + (v.detail ? ' — ' + v.detail : ''), 'v') }
  }
  var frame = document.getElementById('game')
  function emu () { try { return frame.contentWindow.__gsEmu } catch (e) { return null } }
  function applyAds () {
    var e = emu(); if (!e) return
    e.ads.interstitial = document.getElementById('inter').value
    e.ads.reward = document.getElementById('reward').value
    e.setAudio(document.getElementById('audio').checked)
  }
  frame.addEventListener('load', function () { line('— game frame loaded —') })
  window.__gsHost.load = function () { frame.src = './game/index.html' }
  document.getElementById('pause').onclick = function () { var e = emu(); e && e.pause() }
  document.getElementById('resume').onclick = function () { var e = emu(); e && e.resume() }
  document.getElementById('audio').onchange = applyAds
  document.getElementById('inter').onchange = applyAds
  document.getElementById('reward').onchange = applyAds
  document.getElementById('reload').onclick = function () { line('— reload —'); frame.contentWindow.location.reload() }
  document.getElementById('clear').onclick = function () { mem = {}; line('— storage cleared —') }
  setInterval(function () {
    var bytes = 0; for (var k in mem) bytes += k.length + mem[k].length
    document.getElementById('stats').textContent = Object.keys(mem).length + ' keys, ' + bytes + ' chars stored; ' + violations.length + ' violations'
  }, 500)
  window.__gsHost.load()
})()
</script></body></html>`

/** Exact-case existence: every path segment must match a directory entry. */
const exactFile = (base, relPath) => {
  let dir = base
  const parts = relPath.split('/').filter(Boolean)
  for (const [i, part] of parts.entries()) {
    let entries
    try { entries = readdirSync(dir) } catch { return null }
    if (!entries.includes(part)) return null
    dir = join(dir, part)
    if (i < parts.length - 1 && !statSync(dir).isDirectory()) return null
  }
  return statSync(dir).isFile() ? dir : null
}

export const startPreview = ({ port = 0, dir = 'dist-gamesnacks/upload' } = {}) => new Promise((resolveStart, reject) => {
  const base = resolve(ROOT, dir)
  if (!existsSync(join(base, 'index.html'))) {
    reject(new Error(`${dir}/index.html is missing — run pnpm build:gamesnacks first`))
    return
  }
  const emulator = readFileSync(join(here, 'emulator.js'), 'utf8')
  const notFound = []
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x')
    const path = decodeURIComponent(url.pathname)
    if (path === '/' || path === '/index.html') {
      res.writeHead(200, { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-store' })
      res.end(HOST_PAGE)
      return
    }
    if (path === '/favicon.ico') { res.writeHead(204); res.end(); return }
    if (path === '/__gs/emulator.js') {
      res.writeHead(200, { 'Content-Type': TYPES['.js'], 'Cache-Control': 'no-store' })
      res.end(emulator)
      return
    }
    if (path === '/__gs/404s') {
      res.writeHead(200, { 'Content-Type': TYPES['.json'] })
      res.end(JSON.stringify(notFound))
      return
    }
    if (path.startsWith('/game/')) {
      const rel = path.slice('/game/'.length) || 'index.html'
      const file = exactFile(base, rel)
      if (!file) {
        notFound.push(rel)
        res.writeHead(404, { 'Content-Type': 'text/plain' })
        res.end('404 (case-sensitive): ' + rel)
        return
      }
      const type = TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream'
      if (rel === 'index.html') {
        const html = readFileSync(file, 'utf8')
        // The emulator must be the very first script, ahead of the storage shim.
        const out = html.replace(/<head>/i, '<head>\n<script src="/__gs/emulator.js"></script>')
        res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' })
        res.end(out)
        return
      }
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' })
      res.end(readFileSync(file))
      return
    }
    notFound.push(path)
    res.writeHead(404, { 'Content-Type': 'text/plain' })
    res.end('404')
  })
  server.on('error', reject)
  server.listen(port, '127.0.0.1', () => {
    const p = server.address().port
    resolveStart({ server, port: p, url: `http://127.0.0.1:${p}/`, notFound, close: () => new Promise((r) => server.close(() => r())) })
  })
})

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const args = process.argv.slice(2)
  const opt = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback }
  const p = await startPreview({ port: Number(opt('--port', 5199)), dir: opt('--dir', 'dist-gamesnacks/upload') })
  console.log(`GameSnacks preview: ${p.url}  (Ctrl+C to stop)`)
}
