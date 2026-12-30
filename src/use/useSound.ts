import { onMounted, onUnmounted, ref, watch } from 'vue'
import { isAudioPaused } from '@/use/useGamePause'
import { isPlatformAudioMuted } from '@/use/useGamePauseAudio'
import { isMobileAudioMuted } from '@/use/useMobileAudioMute'
import { playMusic, stopMusic, type TrackId } from '@/game/audio/music'

/**
 * ─── When there is music ─────────────────────────────────────────────────────
 *
 * `game/audio/music.ts` plays a piece; this decides whether it may. The game
 * WANTS music from the first castle on (`shouldPlay`); an ad, a hidden tab, a
 * platform pause or a mute holds it back, and when the last of them is gone it
 * comes back by itself. An open panel is not one of them: it freezes the
 * battle, not the music.
 */

const shouldPlay = ref(false)
const isPlaying = ref(false)
/** What the castle on screen asks for. */
const track = ref<TrackId>('play')

const blocked = (): boolean => isAudioPaused.value || isMobileAudioMuted.value || isPlatformAudioMuted.value

/** Starts only if wanted and allowed: every road to a sounding note goes through here. */
const playIfWanted = (): void => {
  if (!shouldPlay.value || blocked()) return
  isPlaying.value = true
  playMusic(track.value)
}

const hold = (fade: number): void => {
  isPlaying.value = false
  stopMusic(fade)
}

/** Start the game's music (sets the intent). Safe to call repeatedly. */
export const startGameMusic = (): void => {
  shouldPlay.value = true
  playIfWanted()
}

/** The next castle's piece. A piece that is already playing goes on. */
export const setMusicTrack = (id: TrackId): void => {
  track.value = id
  if (isPlaying.value) playIfWanted()
}

/**
 * Bring the music back after an ad that interrupted a LIVE battle.
 *
 * `forceStopMusic` clears the intent, so nothing can restart the music under an
 * ad that is still open; the next battle's `startGameMusic()` brings it back.
 * An ad that fires while the first battle is already running has no such next
 * battle for minutes: the game stayed silent through its whole opening
 * (measured in a real browser, on the GamePix build). Its placement calls this.
 */
export const resumeMusicAfterAd = startGameMusic

/**
 * Stop the music NOW and clear the intent. Right before an ad is requested.
 *
 * Why not leave it to the pause gate: that one brings the music back when
 * `isAdShowing` drops, and GamePix's `interstitialAd()` promise can resolve
 * before the ad has closed. The music then played UNDER the ad, which their QA
 * kept reporting. Without the intent nothing can restart it.
 */
export const forceStopMusic = (): void => {
  shouldPlay.value = false
  hold(0.02)
}

export const useMusic = () => {
  const initMusic = (): void => {
    let stops: (() => void)[] = []
    onMounted(() => {
      // The mute and the pause are READ at every start (`blocked`), not only
      // heard as an edge: a portal may mute before there is any music to stop,
      // and may mute and unmute within one tick (so: sync).
      stops = [
        watch(isAudioPaused, (paused) => { if (!paused) playIfWanted() }, { flush: 'sync' }),
        watch([isMobileAudioMuted, isPlatformAudioMuted], () => { if (blocked()) hold(0.05); else playIfWanted() }, { flush: 'sync' })
      ]
    })
    onUnmounted(() => {
      for (const s of stops) s()
      shouldPlay.value = false
      hold(0.05)
    })
  }
  return { initMusic, isPlaying, pauseMusic: () => hold(0.1), continueMusic: playIfWanted, startBattleMusic: startGameMusic, stopBattleMusic: () => { shouldPlay.value = false; hold(0.4) } }
}
