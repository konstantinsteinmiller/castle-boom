// @vitest-environment jsdom
// The portal mute has to stop music that has not STARTED yet.
//
// This pins the exact flow portal QA runs and the exact way the obvious
// implementation fails it (Playgama filed it against an earlier game after the
// initial-state read was already in place):
//
//   1. the portal is muted, and the player RELOADS;
//   2. the SDK reports "muted" during boot, before there is any music;
//   3. suspending the audio layer then has nothing to suspend;
//   4. a second later the battle starts and asks for its music.
//
// Every mid-session test passes and the graded one fails. The fix is that the
// mute is a REACTIVE ref every start READS, not an edge it is merely told of,
// plus the false edge, without which a player who unmutes has a silent game.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, nextTick } from 'vue'
import { mount } from '@vue/test-utils'

const player = vi.hoisted(() => ({ playMusic: vi.fn(), stopMusic: vi.fn() }))
vi.mock('@/game/audio/music', () => player)

import { forceStopMusic, resumeMusicAfterAd, setMusicTrack, startGameMusic, useMusic } from '@/use/useSound'
import { setPlatformAudioMuted } from '@/use/useGamePauseAudio'
import { isAdShowing } from '@/use/useGamePause'

const mountMusic = () => mount(defineComponent({ setup() { useMusic().initMusic(); return () => null } }))
let wrapper: ReturnType<typeof mountMusic>

beforeEach(() => { player.playMusic.mockClear(); player.stopMusic.mockClear(); wrapper = mountMusic(); setMusicTrack('play') })
afterEach(async () => { wrapper.unmount(); isAdShowing.value = false; setPlatformAudioMuted(false); await nextTick() })

describe('portal mute gates the music START, not just running audio', () => {
  it('CONTROL: unmuted, a battle really does start its music', () => {
    startGameMusic()
    expect(player.playMusic).toHaveBeenCalledWith('play')
  })

  it('a mute that lands BEFORE there is music still silences it', () => {
    setPlatformAudioMuted(true)
    startGameMusic()
    setMusicTrack('boss')
    expect(player.playMusic).not.toHaveBeenCalled()
  })

  it('unmuting brings the music back for a battle that is still going', async () => {
    setPlatformAudioMuted(true)
    startGameMusic()
    setMusicTrack('boss')
    setPlatformAudioMuted(false)
    await nextTick()
    expect(player.playMusic).toHaveBeenLastCalledWith('boss')
  })

  it('a mute in the middle stops it, and the next start stays silent too', async () => {
    startGameMusic()
    setPlatformAudioMuted(true)
    await nextTick()
    expect(player.stopMusic).toHaveBeenCalled()
    startGameMusic()
    expect(player.playMusic).toHaveBeenCalledTimes(1)
  })
})

describe('an ad', () => {
  it('nothing starts under it, and the music is back after it', async () => {
    startGameMusic()
    forceStopMusic()
    expect(player.stopMusic).toHaveBeenCalled()
    isAdShowing.value = true
    await nextTick()
    player.playMusic.mockClear()
    // GamePix drops the flag while its ad is still open: without the intent nothing may start.
    isAdShowing.value = false
    await nextTick()
    expect(player.playMusic).not.toHaveBeenCalled()
    resumeMusicAfterAd()
    expect(player.playMusic).toHaveBeenCalledWith('play')
  })
})
