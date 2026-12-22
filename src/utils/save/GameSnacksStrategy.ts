// ─── GameSnacks save strategy ──────────────────────────────────────────────
//
// `GameSnacks.storage` is the ONLY storage this build may use (Web Storage is
// an in-memory stand-in here — `public/js/storage-shim.js`, memory-only). It is
// synchronous and string-only, a localStorage look-alike owned by the host:
//
//   getItem(key): string | null · setItem(key, value) · removeItem · clear
//
// So, unlike the cloud strategies, there is no network round-trip to wait out:
// hydrate is one synchronous read, and a write is one synchronous call. What
// still matters:
//
// 1. HYDRATE READS THE HOST STORE, and the boot state never overwrites it.
//    Nothing survives a reload on the device itself, so the in-memory state at
//    boot is fresh defaults; pushing before the read would put defaults over
//    the player's save. Writes are held until the read has run.
// 2. ONLY THE SAVE CROSSES: `mega_droid_state` + `__save_meta__`. A pre-rename
//    blob (`LEGACY_KEYS.STATE`) is adopted on read and removed after the first
//    write under the new key — "must restore saves from previous versions".
// 3. COALESCED WRITES. The game writes its state blob on every change; the host
//    gets one `setItem` per burst (debounced), plus an immediate flush on the
//    platform's onPause (`main.ts`) and on every checkpoint.
// 4. SIZE. Saved data MUST stay under 3 MiB and SHOULD stay under 500 KiB.
//    Logged loudly past the soft line so it is seen long before the hard one.

import { ref } from 'vue'
import type {
  HydrateNotice,
  HydrateNoticeListener,
  HydrateState,
  LocalStorageAccessor,
  SaveStrategy
} from './types'
import { isInternalKey } from './types'
import { STATE_KEY } from '@/use/useGameState'
import { LEGACY_KEYS, adoptLegacyField } from '@/legacyKeys'
import { META_KEY, computeMeta, decideMerge, parseMeta, serializeMeta } from './SaveMergePolicy'
import { isDebug } from '@/use/useMatch'
import { getGameSnacks, type GameSnacksStorageApi } from '@/utils/gamesnacksPlugin'

const TAG = '[gamesnacks-save]'
const dlog = (...args: unknown[]): void => {
  if (isDebug.value) console.info(...args)
}

const WRITE_DEBOUNCE_MS = 400
const SOFT_LIMIT_BYTES = 500 * 1024
const HARD_LIMIT_BYTES = 3 * 1024 * 1024

const PORTAL_KEYS: ReadonlySet<string> = new Set([STATE_KEY, META_KEY])
const shouldMirror = (key: string): boolean => !isInternalKey(key) && PORTAL_KEYS.has(key)

/** UTF-8 size of a string, for the size rule. */
const byteLength = (s: string): number => {
  try { return new TextEncoder().encode(s).length } catch { return s.length * 2 }
}

export class GameSnacksStrategy implements SaveStrategy {
  readonly name = 'gamesnacks'

  hydrateState: HydrateState = 'pending'
  readonly _state = ref<HydrateState>('pending')

  private listeners = new Set<HydrateNoticeListener>()
  /** Latest value per key; `null` = remove. */
  private dirty = new Map<string, string | null>()
  private timer: ReturnType<typeof setTimeout> | null = null
  private local: LocalStorageAccessor | null = null
  private legacyInStore = false
  private warnedSize = false

  /** Injected in tests; production reads the live SDK. */
  constructor (private readonly storeFor: () => GameSnacksStorageApi | null = () => getGameSnacks()?.storage ?? null) {}

  // ─── Hydrate ──────────────────────────────────────────────────────────────

  async hydrate (local: LocalStorageAccessor): Promise<void> {
    this.local = local
    const store = this.storeFor()
    if (!store?.getItem) {
      // Off-platform (no SDK): nothing to read and nowhere to write. The game
      // runs on its in-memory state for the session.
      console.warn(`${TAG} no GameSnacks.storage — this session is not saved`)
      this.setState('success-empty', { reason: 'no-sdk' })
      return
    }

    let remoteState: string | null
    let remoteMetaRaw: string | null
    try {
      const remote: Record<string, string | null> = { [STATE_KEY]: store.getItem(STATE_KEY) }
      const legacy = store.getItem(LEGACY_KEYS.STATE)
      if (legacy !== null && legacy !== '') remote[LEGACY_KEYS.STATE] = legacy
      this.legacyInStore = adoptLegacyField(remote, LEGACY_KEYS.STATE, STATE_KEY)
      remoteState = remote[STATE_KEY] || null
      remoteMetaRaw = store.getItem(META_KEY) || null
    } catch (e) {
      // A synchronous store that throws will throw again: do not hold the
      // game, but never push either (the read never happened).
      console.warn(`${TAG} storage.getItem threw`, e)
      this.setState('failed-final', { reason: 'get-threw' })
      return
    }

    if (remoteState === null && remoteMetaRaw === null) {
      dlog(`${TAG} hydrate: store empty`)
      this.setState('success-empty')
      this.queueLocalState()
      return
    }

    const remoteMeta = parseMeta(remoteMetaRaw)
      ?? (remoteState !== null ? computeMeta({ get: (k) => (k === STATE_KEY ? remoteState : null) }) : null)
    const localMeta = parseMeta(local.get(META_KEY))
      ?? (local.get(STATE_KEY) !== null ? computeMeta({ get: (k) => local.get(k) }) : null)
    const resolution = decideMerge(localMeta, remoteMeta)

    if ((resolution.kind === 'remote-wins' || resolution.kind === 'remote-only') && remoteState !== null) {
      // Writes queued before the read were made against boot defaults.
      this.dirty.clear()
      local.set(STATE_KEY, remoteState)
      if (remoteMeta) local.set(META_KEY, serializeMeta(remoteMeta))
      if (this.legacyInStore) this.dirty.set(STATE_KEY, remoteState)
      dlog(`${TAG} hydrate: ${resolution.kind}`)
      this.setState('success-with-data')
      return
    }

    dlog(`${TAG} hydrate: ${resolution.kind} — keeping local, queued`)
    this.setState('success-with-data')
    this.queueLocalState()
  }

  async retryHydrate (local: LocalStorageAccessor): Promise<HydrateState> {
    if (this.hydrateState === 'success-with-data' || this.hydrateState === 'success-empty') return this.hydrateState
    await this.hydrate(local)
    return this.hydrateState
  }

  onHydrateNotice (listener: HydrateNoticeListener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  // ─── Writes ───────────────────────────────────────────────────────────────

  onLocalSet (key: string, value: string): void {
    if (!shouldMirror(key)) return
    this.dirty.set(key, value)
    this.schedule()
  }

  onLocalRemove (key: string): void {
    if (!shouldMirror(key)) return
    this.dirty.set(key, null)
    this.schedule()
  }

  async flush (): Promise<void> {
    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }
    this.drain()
  }

  async flushReset (): Promise<boolean> {
    await this.flush()
    return this.dirty.size === 0 && !!this.storeFor()?.setItem
  }

  dispose (): void {
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
    this.listeners.clear()
  }

  // ─── internals ────────────────────────────────────────────────────────────

  private canWrite (): boolean {
    return this.hydrateState === 'success-with-data' || this.hydrateState === 'success-empty'
  }

  private queueLocalState (): void {
    const state = this.local?.get(STATE_KEY) ?? null
    if (state === null) return
    this.dirty.set(STATE_KEY, state)
    this.schedule()
  }

  private schedule (): void {
    if (!this.canWrite() || this.timer !== null) return
    this.timer = setTimeout(() => {
      this.timer = null
      this.drain()
    }, WRITE_DEBOUNCE_MS)
  }

  private drain (): void {
    if (!this.canWrite() || this.dirty.size === 0) return
    const store = this.storeFor()
    if (!store?.setItem) return

    // Stamp the meta from the state being written, so a later merge compares
    // like with like.
    const local = this.local
    if (local && this.dirty.has(STATE_KEY)) {
      this.dirty.set(META_KEY, serializeMeta(computeMeta({ get: (k) => local.get(k) })))
    }

    const batch = new Map(this.dirty)
    this.dirty.clear()
    try {
      for (const [k, v] of batch) {
        if (v === null) store.removeItem?.(k)
        else {
          if (k === STATE_KEY) this.checkSize(v)
          store.setItem(k, v)
        }
      }
      if (this.legacyInStore && batch.has(STATE_KEY) && batch.get(STATE_KEY) !== null) {
        this.legacyInStore = false
        try { store.removeItem?.(LEGACY_KEYS.STATE) } catch { /* left for the next read to adopt */ }
      }
      dlog(`${TAG} wrote ${batch.size} key(s)`)
    } catch (e) {
      console.warn(`${TAG} storage write threw — re-queued`, e)
      for (const [k, v] of batch) if (!this.dirty.has(k)) this.dirty.set(k, v)
      this.schedule()
    }
  }

  private checkSize (value: string): void {
    const bytes = byteLength(value)
    if (bytes > HARD_LIMIT_BYTES) {
      console.error(`${TAG} save is ${bytes} bytes — over GameSnacks' 3 MiB limit`)
    } else if (bytes > SOFT_LIMIT_BYTES && !this.warnedSize) {
      this.warnedSize = true
      console.warn(`${TAG} save is ${bytes} bytes — over the recommended 500 KiB`)
    }
  }

  private setState (state: HydrateState, extra: Partial<HydrateNotice> = {}): void {
    this.hydrateState = state
    this._state.value = state
    const notice: HydrateNotice = { state, ...extra }
    for (const l of this.listeners) {
      try { l(notice) } catch (e) { console.warn(`${TAG} notice listener threw`, e) }
    }
    if (this.dirty.size > 0) this.schedule()
  }
}
