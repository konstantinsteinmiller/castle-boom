// @vitest-environment jsdom
// ─── GameSnacksStrategy: the save lives in GameSnacks.storage ────────────────
//
// GameSnacks forbids every other storage, so the host's synchronous,
// string-only `GameSnacks.storage` is the whole persistence layer. Pinned:
//   • hydrate reads the host store BEFORE anything is written, and a stored
//     save beats the fresh boot defaults;
//   • only the save blob and its meta cross to the host;
//   • writes are coalesced, and flushed at once on demand (the pause edge);
//   • a pre-rename save is adopted and its old key removed after the first
//     write ("must restore saves from previous versions");
//   • a missing or throwing store never bricks the boot.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GameSnacksStrategy } from '@/utils/save/GameSnacksStrategy'
import { META_KEY } from '@/utils/save/SaveMergePolicy'
import { LEGACY_KEYS } from '@/legacyKeys'

const STATE_KEY = 'mega_droid_state'

const makeLocal = (seed: Record<string, string> = {}) => {
  const map = new Map<string, string>(Object.entries(seed))
  return {
    map,
    get: (k: string) => map.get(k) ?? null,
    set: (k: string, v: string) => { map.set(k, v) },
    remove: (k: string) => { map.delete(k) },
    keys: () => [...map.keys()]
  }
}

const makeStore = (seed: Record<string, string> = {}) => {
  const map = new Map<string, string>(Object.entries(seed))
  return {
    map,
    getItem: vi.fn((k: string) => map.get(k) ?? null),
    setItem: vi.fn((k: string, v: string) => { map.set(k, v) }),
    removeItem: vi.fn((k: string) => { map.delete(k) }),
    clear: vi.fn(() => map.clear())
  }
}

const state = (level: number, xp = 0) => JSON.stringify({ ma_level: level, ma_xp: xp, ma_lifetime_xp: xp })

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('GameSnacksStrategy', () => {
  it('an empty host store: success-empty, and the boot state is pushed after the debounce', async () => {
    const store = makeStore()
    const local = makeLocal({ [STATE_KEY]: state(1) })
    const s = new GameSnacksStrategy(() => store)
    await s.hydrate(local)
    expect(s.hydrateState).toBe('success-empty')
    expect(store.setItem).not.toHaveBeenCalled()
    vi.advanceTimersByTime(450)
    expect(store.map.get(STATE_KEY)).toBe(state(1))
    expect(store.map.has(META_KEY)).toBe(true)
  })

  it('a stored save beats the fresh boot defaults — and is not overwritten by them', async () => {
    const saved = state(7, 5000)
    const store = makeStore({ [STATE_KEY]: saved })
    const local = makeLocal({ [STATE_KEY]: state(1) })
    const s = new GameSnacksStrategy(() => store)
    // A write made against boot defaults BEFORE the read must not reach the host.
    s.onLocalSet(STATE_KEY, state(1))
    await s.hydrate(local)
    expect(s.hydrateState).toBe('success-with-data')
    expect(local.get(STATE_KEY)).toBe(saved)
    vi.advanceTimersByTime(1000)
    expect(store.map.get(STATE_KEY)).toBe(saved)
  })

  it('mirrors only the save blob and its meta', async () => {
    const store = makeStore()
    const local = makeLocal()
    const s = new GameSnacksStrategy(() => store)
    await s.hydrate(local)
    local.set(STATE_KEY, state(2))
    s.onLocalSet(STATE_KEY, state(2))
    s.onLocalSet('some_other_key', 'x')
    s.onLocalSet('__sm_internal', 'y')
    await s.flush()
    const keys = store.setItem.mock.calls.map((c) => c[0])
    expect(new Set(keys)).toEqual(new Set([STATE_KEY, META_KEY]))
  })

  it('coalesces a burst into one write per key, and flush() writes at once', async () => {
    const store = makeStore()
    const local = makeLocal()
    const s = new GameSnacksStrategy(() => store)
    await s.hydrate(local)
    for (let i = 2; i < 12; i++) { local.set(STATE_KEY, state(i)); s.onLocalSet(STATE_KEY, state(i)) }
    expect(store.setItem).not.toHaveBeenCalled()
    await s.flush()
    expect(store.setItem.mock.calls.filter((c) => c[0] === STATE_KEY)).toHaveLength(1)
    expect(store.map.get(STATE_KEY)).toBe(state(11))
    vi.advanceTimersByTime(1000)
    expect(store.setItem.mock.calls.filter((c) => c[0] === STATE_KEY)).toHaveLength(1)
  })

  it('adopts a pre-rename save and removes the old key after the first write', async () => {
    const old = state(5, 900)
    const store = makeStore({ [LEGACY_KEYS.STATE]: old })
    const local = makeLocal()
    const s = new GameSnacksStrategy(() => store)
    await s.hydrate(local)
    expect(s.hydrateState).toBe('success-with-data')
    expect(local.get(STATE_KEY)).toBe(old)
    await s.flush()
    expect(store.map.get(STATE_KEY)).toBe(old)
    expect(store.map.has(LEGACY_KEYS.STATE)).toBe(false)
  })

  it('no SDK: boots on in-memory state, writes nothing, never throws', async () => {
    const s = new GameSnacksStrategy(() => null)
    const local = makeLocal({ [STATE_KEY]: state(1) })
    await s.hydrate(local)
    expect(s.hydrateState).toBe('success-empty')
    s.onLocalSet(STATE_KEY, state(2))
    await expect(s.flush()).resolves.toBeUndefined()
    expect(await s.flushReset()).toBe(false)
  })

  it('a throwing store: failed-final, and no write ever goes out', async () => {
    const store = makeStore()
    store.getItem.mockImplementation(() => { throw new Error('boom') })
    const s = new GameSnacksStrategy(() => store)
    await s.hydrate(makeLocal({ [STATE_KEY]: state(3) }))
    expect(s.hydrateState).toBe('failed-final')
    s.onLocalSet(STATE_KEY, state(4))
    await s.flush()
    expect(store.setItem).not.toHaveBeenCalled()
  })

  it('a failed write is re-queued, not lost', async () => {
    const store = makeStore()
    const local = makeLocal()
    const s = new GameSnacksStrategy(() => store)
    await s.hydrate(local)
    store.setItem.mockImplementationOnce(() => { throw new Error('quota') })
    local.set(STATE_KEY, state(6))
    s.onLocalSet(STATE_KEY, state(6))
    await s.flush()
    vi.advanceTimersByTime(450)
    expect(store.map.get(STATE_KEY)).toBe(state(6))
  })
})
