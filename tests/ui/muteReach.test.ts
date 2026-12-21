// #227: a player who muted in a mission must be able to unmute where the HUD
// is not up: the Lab walk (right of Pip's supply pill) and the debrief (left
// of Skip). One switch everywhere: the HUD's own (`useGameMute`, F2).

import { describe, expect, it } from 'vitest'
import fs from 'node:fs'

const read = (f: string) => fs.readFileSync(f, 'utf8')

describe('the mute outside the mission HUD', () => {
  it('is the HUD\'s one switch, with its labels', () => {
    const s = read('src/components/atoms/GameMuteButton.vue')
    expect(s).toMatch(/from '@\/use\/useGameMute'/)
    expect(s).toMatch(/toggleGameMute\(\)/)
    expect(s).toMatch(/'hud\.unmute' : 'hud\.mute'/)
    expect(s).toMatch(/aria-pressed="gameMuted"/)
    // A press on it is not a tap on the film (the debrief steps a line on one).
    expect(s).toMatch(/@pointerdown\.stop/)
  })

  it('sits right of Pip\'s supply pill in the Lab\'s top bar, there whether or not Pip has supplies', () => {
    const s = read('src/components/hub/HubScreen.vue')
    const pip = s.indexOf('button.pill.pip(')
    const mute = s.indexOf('GameMuteButton(pill)')
    const bolts = s.indexOf('div.pill.bolts(')
    expect(pip).toBeGreaterThan(0)
    expect(mute).toBeGreaterThan(pip)
    expect(mute).toBeLessThan(bolts)
    // Its own line in the bar, not under the pip pill's v-if.
    const line = s.split('\n').find(l => l.includes('GameMuteButton(pill)'))!
    const pipLine = s.split('\n').find(l => l.includes('button.pill.pip('))!
    expect(line.search(/\S/)).toBe(pipLine.search(/\S/))
    expect(line).not.toMatch(/v-if/)
  })

  it('sits left of Skip in the debrief', () => {
    const s = read('src/components/story/DebriefLayer.vue')
    const corner = s.indexOf('div.corner')
    const mute = s.indexOf('GameMuteButton', corner)
    const skip = s.indexOf('SkipButton(', corner)
    expect(corner).toBeGreaterThan(0)
    expect(mute).toBeGreaterThan(corner)
    expect(skip).toBeGreaterThan(mute)
  })
})
