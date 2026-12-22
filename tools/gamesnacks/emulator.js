/**
 * ─── GameSnacks SDK emulator + rule checker (local testing only) ────────────
 *
 * Never part of an upload. Injected as the FIRST script of the page by:
 *   • `vite --mode gamesnacks` (dev server, vite.config.ts), and
 *   • `tools/gamesnacks/preview.mjs` (the built upload inside a sandboxed frame).
 *
 * It provides `window.GameSnacks` the way the host does (sync API, see
 * https://developers.google.com/gamesnacks/developer/sdk) and records what the
 * game does with it in `window.__gsEmu.events`. It also watches for the things
 * the requirements forbid and records each one in `window.__gsEmu.violations`:
 *
 *   • Page Visibility API (reading document.hidden / visibilityState, or a
 *     visibilitychange / pagehide listener) — "must not use"
 *   • Pointer Lock, alert/confirm/prompt, window.open — refused by the sandbox
 *   • IndexedDB, and native localStorage / sessionStorage — "no other storage"
 *   • any request to another origin — "no external calls"
 *   • ready() before firstFrameReady(), a second ready(), a reward granted
 *     without adViewed (checked by the harness)
 *
 * Storage: when the page is framed by the preview harness (same origin), the
 * store lives in the host page (`parent.__gsHost`) and survives reloads; else
 * it is in memory, seeded from `window.__GS_EMU_SEED__`.
 *
 * Ads: `__gsEmu.ads = { interstitial: 'show' | 'capped', reward: 'offer' |
 * 'none', adMs }`. A shown ad is a full-frame overlay; a reward overlay has a
 * "Close early" button (adDismissed) and completes by itself after adMs
 * (adViewed).
 */
;(function () {
  'use strict'
  if (window.GameSnacks) return

  var host = null
  try { if (window.parent && window.parent !== window && window.parent.__gsHost) host = window.parent.__gsHost } catch (e) { host = null }

  var t0 = Date.now()
  var emu = {
    events: [],
    violations: [],
    ads: { interstitial: 'show', reward: 'offer', adMs: 1500 },
    audioEnabled: true,
    paused: false,
    ready: false,
    firstFrame: false
  }
  window.__gsEmu = emu

  function log (type, data) {
    var e = { t: Date.now() - t0, type: type, data: data === undefined ? null : data }
    emu.events.push(e)
    if (host && host.onEvent) { try { host.onEvent(e) } catch (x) {} }
  }
  function violate (rule, detail) {
    var v = { t: Date.now() - t0, rule: rule, detail: detail || null, stack: (new Error().stack || '').split('\n').slice(2, 6).join(' | ') }
    emu.violations.push(v)
    if (host && host.onViolation) { try { host.onViolation(v) } catch (x) {} }
    try { console.warn('[gamesnacks-emulator] VIOLATION', rule, detail || '') } catch (x) {}
  }

  // ─── Storage ───────────────────────────────────────────────────────────────
  var mem = {}
  var seed = window.__GS_EMU_SEED__
  if (seed && typeof seed === 'object') for (var k in seed) if (Object.prototype.hasOwnProperty.call(seed, k)) mem[k] = String(seed[k])
  var store = host && host.storage ? host.storage : {
    getItem: function (key) { return Object.prototype.hasOwnProperty.call(mem, key) ? mem[key] : null },
    setItem: function (key, value) { mem[key] = String(value) },
    removeItem: function (key) { delete mem[key] },
    clear: function () { mem = {} },
    dump: function () { return JSON.parse(JSON.stringify(mem)) }
  }
  emu.storageDump = function () { return store.dump ? store.dump() : null }

  // ─── Pause / audio ─────────────────────────────────────────────────────────
  var pauseCbs = []
  var resumeCbs = []
  var audioCbs = []
  emu.pause = function () { emu.paused = true; log('host:pause'); pauseCbs.forEach(function (cb) { try { cb() } catch (x) { violate('onPause handler threw', String(x)) } }) }
  emu.resume = function () { emu.paused = false; log('host:resume'); resumeCbs.forEach(function (cb) { try { cb() } catch (x) { violate('onResume handler threw', String(x)) } }) }
  emu.setAudio = function (on) {
    emu.audioEnabled = !!on
    log('host:audio', emu.audioEnabled)
    audioCbs.forEach(function (cb) { try { cb(emu.audioEnabled) } catch (x) {} })
  }

  // ─── Ads ───────────────────────────────────────────────────────────────────
  var pendingReward = null
  function overlay (label, onDismiss) {
    var d = document.createElement('div')
    d.setAttribute('data-gs-ad', label)
    d.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#111;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;font:20px sans-serif;gap:16px'
    d.textContent = 'EMULATED AD — ' + label
    if (onDismiss) {
      var b = document.createElement('button')
      b.textContent = 'Close early'
      b.setAttribute('data-gs-ad-close', '')
      b.style.cssText = 'font:16px sans-serif;padding:8px 16px'
      b.onclick = onDismiss
      d.appendChild(b)
    }
    ;(document.body || document.documentElement).appendChild(d)
    return d
  }
  function adBreak (o) {
    o = o || {}
    log('ad.break', { type: o.type, name: o.name })
    if (o.type !== 'reward' && o.type !== 'next' && o.type !== 'start' && o.type !== 'pause' && o.type !== 'browse' && o.type !== 'preroll') {
      setTimeout(function () { o.adBreakDone && o.adBreakDone({ breakType: o.type, breakName: o.name, breakStatus: 'invalid' }) }, 0)
      return
    }
    // A new break while a reward offer is pending: that offer was ignored.
    if (pendingReward) {
      var p = pendingReward
      pendingReward = null
      log('ad.reward-ignored', { name: p.name })
      setTimeout(function () { p.adBreakDone && p.adBreakDone({ breakType: 'reward', breakName: p.name, breakFormat: 'reward', breakStatus: 'ignored' }) }, 0)
    }
    if (o.type === 'reward') {
      if (emu.ads.reward !== 'offer') {
        setTimeout(function () { o.adBreakDone && o.adBreakDone({ breakType: 'reward', breakName: o.name, breakFormat: 'reward', breakStatus: 'noAdPreloaded' }) }, 0)
        return
      }
      pendingReward = o
      setTimeout(function () {
        if (pendingReward !== o) return
        var fn = function () {
          if (pendingReward !== o) { violate('stale showAdFn called'); return }
          pendingReward = null
          log('ad.reward-show', { name: o.name })
          o.beforeAd && o.beforeAd()
          var finished = false
          var el
          var end = function (viewed) {
            if (finished) return
            finished = true
            if (el && el.parentNode) el.parentNode.removeChild(el)
            if (viewed) { log('ad.reward-viewed'); o.adViewed && o.adViewed() } else { log('ad.reward-dismissed'); o.adDismissed && o.adDismissed() }
            o.afterAd && o.afterAd()
            o.adBreakDone && o.adBreakDone({ breakType: 'reward', breakName: o.name, breakFormat: 'reward', breakStatus: viewed ? 'viewed' : 'dismissed' })
          }
          el = overlay('rewarded', function () { end(false) })
          setTimeout(function () { end(true) }, emu.ads.adMs)
        }
        log('ad.beforeReward', { name: o.name })
        o.beforeReward && o.beforeReward(fn)
      }, 30)
      return
    }
    // Interstitial-type breaks.
    if (emu.ads.interstitial !== 'show') {
      setTimeout(function () { o.adBreakDone && o.adBreakDone({ breakType: o.type, breakName: o.name, breakFormat: 'interstitial', breakStatus: 'frequencyCapped' }) }, 0)
      return
    }
    setTimeout(function () {
      o.beforeAd && o.beforeAd()
      var el = overlay('interstitial (' + o.name + ')')
      log('ad.interstitial-show', { name: o.name })
      setTimeout(function () {
        if (el.parentNode) el.parentNode.removeChild(el)
        o.afterAd && o.afterAd()
        o.adBreakDone && o.adBreakDone({ breakType: o.type, breakName: o.name, breakFormat: 'interstitial', breakStatus: 'viewed' })
      }, emu.ads.adMs)
    }, 20)
  }

  // ─── The SDK ───────────────────────────────────────────────────────────────
  window.GameSnacks = {
    game: {
      firstFrameReady: function () {
        if (emu.firstFrame) violate('firstFrameReady called twice')
        emu.firstFrame = true
        log('game.firstFrameReady')
      },
      ready: function () {
        if (!emu.firstFrame) violate('ready before firstFrameReady')
        if (emu.ready) violate('ready called twice')
        emu.ready = true
        log('game.ready')
      },
      levelComplete: function (level) {
        if (typeof level !== 'number' || level < 0 || Math.floor(level) !== level) violate('levelComplete with a bad level', String(level))
        log('game.levelComplete', level)
      },
      gameOver: function () { log('game.gameOver') },
      onPause: function (cb) { log('game.onPause:subscribed'); pauseCbs.push(cb) },
      onResume: function (cb) { log('game.onResume:subscribed'); resumeCbs.push(cb) }
    },
    audio: {
      isEnabled: function () { log('audio.isEnabled'); return emu.audioEnabled },
      subscribe: function (cb) { log('audio.subscribe'); audioCbs.push(cb) }
    },
    score: {
      update: function (score) {
        if (typeof score !== 'number' || !isFinite(score)) violate('score.update with a non-number', String(score))
        log('score.update', score)
      }
    },
    storage: {
      getItem: function (key) { var v = store.getItem(String(key)); log('storage.getItem', { key: key, found: v !== null }); return v },
      setItem: function (key, value) {
        if (typeof value !== 'string') violate('storage.setItem with a non-string', typeof value)
        store.setItem(String(key), String(value))
        log('storage.setItem', { key: key, bytes: String(value).length })
      },
      removeItem: function (key) { store.removeItem(String(key)); log('storage.removeItem', key) },
      clear: function () { store.clear(); log('storage.clear') }
    },
    ad: { break: adBreak }
  }

  // ─── Rule checks ───────────────────────────────────────────────────────────
  try {
    ;['hidden', 'visibilityState', 'webkitHidden'].forEach(function (prop) {
      var desc = Object.getOwnPropertyDescriptor(Document.prototype, prop)
      if (!desc || !desc.get) return
      Object.defineProperty(Document.prototype, prop, {
        configurable: true,
        get: function () { violate('Page Visibility API read', 'document.' + prop); return desc.get.call(this) }
      })
    })
  } catch (x) {}
  try {
    var origAdd = EventTarget.prototype.addEventListener
    EventTarget.prototype.addEventListener = function (type) {
      if (type === 'visibilitychange' || type === 'pagehide' || type === 'webkitvisibilitychange') violate('Page Visibility listener', type)
      return origAdd.apply(this, arguments)
    }
  } catch (x) {}
  try {
    if (window.Element && Element.prototype.requestPointerLock) {
      var origLock = Element.prototype.requestPointerLock
      Element.prototype.requestPointerLock = function () { violate('Pointer Lock requested'); return origLock.apply(this, arguments) }
    }
  } catch (x) {}
  try {
    ;['alert', 'confirm', 'prompt'].forEach(function (n) {
      var orig = window[n]
      window[n] = function () { violate('modal dialog', n); return orig && orig.apply(window, arguments) }
    })
    var origOpen = window.open
    window.open = function (url) { violate('window.open', String(url)); return null }
    void origOpen
  } catch (x) {}
  try {
    if (window.indexedDB && window.IDBFactory) {
      ;['open', 'deleteDatabase'].forEach(function (n) {
        var orig = IDBFactory.prototype[n]
        IDBFactory.prototype[n] = function (name) { violate('IndexedDB ' + n, String(name)); return orig.apply(this, arguments) }
      })
    }
  } catch (x) {}
  try {
    // The native Web Storage getters. On a GameSnacks build the storage shim
    // replaces both before the game runs, so a read of the NATIVE getter means
    // the shim did not engage.
    ;['localStorage', 'sessionStorage'].forEach(function (n) {
      var d = Object.getOwnPropertyDescriptor(window, n) || Object.getOwnPropertyDescriptor(Window.prototype, n)
      if (!d || !d.get) return
      Object.defineProperty(window, n, {
        configurable: true,
        get: function () { violate('native ' + n + ' read'); return d.get.call(window) }
      })
    })
  } catch (x) {}
  function checkUrl (u, how) {
    try {
      var url = new URL(String(u), location.href)
      if (url.protocol === 'data:' || url.protocol === 'blob:') return
      if (url.origin !== location.origin) violate('external request', how + ' ' + url.href)
    } catch (x) {}
  }
  try {
    var origFetch = window.fetch
    if (origFetch) window.fetch = function (input) { checkUrl(input && input.url ? input.url : input, 'fetch'); return origFetch.apply(this, arguments) }
    var origXhrOpen = XMLHttpRequest.prototype.open
    XMLHttpRequest.prototype.open = function (m, u) { checkUrl(u, 'xhr'); return origXhrOpen.apply(this, arguments) }
    if (navigator.sendBeacon) {
      var origBeacon = navigator.sendBeacon.bind(navigator)
      navigator.sendBeacon = function (u) { checkUrl(u, 'beacon'); return origBeacon.apply(null, arguments) }
    }
    if (window.WebSocket) {
      var OrigWS = window.WebSocket
      window.WebSocket = function (u) { violate('WebSocket', String(u)); return new (Function.prototype.bind.apply(OrigWS, [null].concat([].slice.call(arguments))))() }
    }
  } catch (x) {}
  try {
    // Elements whose src/href points at another origin (scripts, images, links).
    new MutationObserver(function (records) {
      records.forEach(function (r) {
        ;[].forEach.call(r.addedNodes || [], function (n) {
          if (!n || n.nodeType !== 1) return
          var src = n.getAttribute && (n.getAttribute('src') || (n.tagName === 'LINK' ? n.getAttribute('href') : null))
          if (src) checkUrl(src, n.tagName.toLowerCase())
        })
      })
    }).observe(document.documentElement, { childList: true, subtree: true })
  } catch (x) {}

  log('emulator:installed', { framed: !!host })
})()
