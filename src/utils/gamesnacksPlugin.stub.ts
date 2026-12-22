// ─── gamesnacksPlugin no-op stub (non-GameSnacks builds only) ──────────────
//
// Replaces `@/utils/gamesnacksPlugin` on every other build via `resolve.alias`
// (`vite.config.ts`). Its call sites (flow, the loader, main.ts) import it
// STATICALLY and sit behind the `VITE_APP_GAMESNACKS` literal, so the real
// plugin never runs elsewhere — but a static import still ships the module, and
// with it the GameSnacks name, into another portal's archive. Matches the real
// module's full export surface so no import resolves to `undefined`.

import { ref } from 'vue'
import type { Ref } from 'vue'
import type { SaveStrategy } from '@/utils/save/types'

export const isGameSnacksSdkActive: Ref<boolean> = ref(false)
export const isGameSnacksRewardOffered: Ref<boolean> = ref(false)
export const gameSnacksLastBreak: Ref<null> = ref(null)
export const getGameSnacks = (): null => null
export const gameSnacksPlugin = async (): Promise<void> => {}
export const gameSnacksFirstFrameReady = (): void => {}
export const gameSnacksReady = (): void => {}
export const gameSnacksLevelComplete = (_level: number): void => {}
export const gameSnacksGameOver = (): void => {}
export const gameSnacksScore = (_score: number): void => {}
export const showInterstitialGS = async (_name: string, _onImpression?: () => void): Promise<void> => {}
export const armRewarded = (): void => {}
export const showRewardedGS = async (_onImpression?: () => void): Promise<boolean> => false
export const createGameSnacksSaveStrategy = async (): Promise<SaveStrategy> => {
  throw new Error('[gamesnacks] save strategy requested on a non-GameSnacks build')
}
export const __resetGameSnacksPlugin = (): void => {}
