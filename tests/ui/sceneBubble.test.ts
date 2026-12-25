// @vitest-environment jsdom
// Dr. Vex's plate (`SceneBubble.vue`): while Flux can fight it stands aside,
// under the objective card, and is placed again when the HUD moves. Under a
// boss's name card, in a cutscene and in the Lab it keeps the scene's own
// place (playtest 3.0.2: it lay over the machine, its ring and its health).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createI18n } from 'vue-i18n'

vi.mock('@/game/lazy', () => ({ loadStreetModule: async () => ({ vexFaceTexture: () => ({ image: undefined }) }) }))
import en from '@/i18n/locales/en'
import SceneBubble from '@/components/story/SceneBubble.vue'
import { stage, zones } from '@/components/hud/hudLayout'
import { flow } from '@/game/flow'
import { hud, tickHud } from '@/game/state/hud'
import { sceneUi } from '@/game/story/vexScene'

enableAutoUnmount(afterEach)
const show = () => mount(SceneBubble, { global: { plugins: [createI18n({ legacy: false, locale: 'en', messages: { en } })] } })
const vex = (place: 'top' | 'title') => { Object.assign(sceneUi, { speaker: 'vex', key: 'vex.fortress.welcome', params: {}, place }); sceneUi.seq++ }

beforeEach(() => {
  flow.screen = 'mission'
  hud.phase = 'play'
  hud.introCine = false
  stage.titleUp = false
  zones.rects = { vitals: { x: 10, y: 10, w: 40, h: 100 }, objective: { x: 60, y: 10, w: 200, h: 60 } }
})
afterEach(() => {
  Object.assign(sceneUi, { speaker: '', key: '' })
  hud.phase = 'boot'
  zones.rects = {}
})

describe("Dr. Vex's plate", () => {
  it('stands aside while Flux can fight, under the objective card, and follows the HUD', async () => {
    const w = show()
    vex('top')
    await nextTick()
    tickHud(1 / 60)
    const b = w.get<HTMLElement>('.bubble')
    expect(b.classes()).toContain('aside')
    expect(b.classes()).not.toContain('top')
    expect(b.element.style.translate).toBe('58px 78px')
    // The next line is a plate of its own: placed too.
    vex('top')
    await nextTick()
    tickHud(1 / 60)
    expect(w.get<HTMLElement>('.bubble').element.style.translate).toBe('58px 78px')
    zones.rects = { ...zones.rects, objective: { x: 60, y: 10, w: 200, h: 90 } }
    tickHud(1 / 60)
    expect(w.get<HTMLElement>('.bubble').element.style.translate).toBe('58px 108px')
  })

  it("keeps the scene's place under a boss's name card, then stands aside as the fight begins", async () => {
    const w = show()
    stage.titleUp = true
    vex('title')
    await nextTick()
    tickHud(1 / 60)
    const b = w.get<HTMLElement>('.bubble')
    expect(b.classes()).toContain('title')
    expect(b.element.style.translate).toBe('')
    stage.titleUp = false
    await nextTick()
    tickHud(1 / 60)
    expect(b.classes()).toContain('aside')
    expect(b.element.style.translate).toBe('58px 78px')
    // …and back, with nothing left over.
    stage.titleUp = true
    await nextTick()
    tickHud(1 / 60)
    expect(b.classes()).toContain('title')
    expect(b.element.style.translate).toBe('')
  })

  it.each([['the Lab', () => { flow.screen = 'hub'; hud.phase = 'hub' }], ['a cutscene', () => { hud.introCine = true }]])('is left where it was in %s', async (_, set) => {
    set()
    const w = show()
    vex('top')
    await nextTick()
    expect(w.get('.bubble').classes()).toContain('top')
  })
})
