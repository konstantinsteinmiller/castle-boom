// CrazyGames QA (2026-12-07): a covered banner is hidden (never blurred under
// a backdrop, never cleared), one banner at a time, none on the screen that
// follows the results. The rules (`useAdBanners.ts`) and their wiring.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'

beforeEach(() => { vi.resetModules() })

const load = async () => {
  const m = await import('@/use/useModalState')
  const b = await import('@/use/useAdBanners')
  return { ...m, ...b }
}
const src = (p: string): string => readFileSync(p, 'utf8')

describe('which banner may show', () => {
  it('the station banner hides under any modal and shows again when the last one closes', async () => {
    const { stationBannerShown, acquireModalOpen } = await load()
    expect(stationBannerShown.value).toBe(true)
    const pause = acquireModalOpen()
    expect(stationBannerShown.value).toBe(false)
    const confirm = acquireModalOpen()
    pause()
    expect(stationBannerShown.value).toBe(false)
    confirm()
    expect(stationBannerShown.value).toBe(true)
  })

  it('an overlay that is not a modal (a yes-or-no, the tour dim) hides every banner', async () => {
    const { stationBannerShown, modalBannerShown, acquireModalOpen, coverBanners } = await load()
    const pip = acquireModalOpen()
    const uncover = coverBanners()
    expect(stationBannerShown.value).toBe(false)
    expect(modalBannerShown(pip.id)).toBe(false)
    uncover()
    uncover() // idempotent
    expect(modalBannerShown(pip.id)).toBe(true)
    pip()
    expect(stationBannerShown.value).toBe(true)
  })

  it("a modal's own banner shows only while that modal is on top", async () => {
    const { modalBannerShown, acquireModalOpen, topModalId } = await load()
    const pip = acquireModalOpen()
    expect(modalBannerShown(pip.id)).toBe(true)
    const options = acquireModalOpen()
    expect(topModalId.value).toBe(options.id)
    expect(modalBannerShown(pip.id)).toBe(false)
    options()
    expect(modalBannerShown(pip.id)).toBe(true)
    expect(modalBannerShown(0)).toBe(false)
  })

  it('a modal brings no banner of its own while a station banner is up', async () => {
    const { adBanners, modalMayBringBanner } = await load()
    expect(modalMayBringBanner()).toBe(true)
    adBanners.station = true
    expect(modalMayBringBanner()).toBe(false)
  })
})

describe('the wiring', () => {
  it('no battle modal asks for a banner of its own', () => {
    // The modal's own line, quoted values blanked: a bare `banner` attribute asks for one.
    for (const f of ['ResultsModal', 'WorkshopModal', 'PauseModal']) {
      const line = src(`src/components/modals/${f}.vue`).split('\n').find(l => /^\s*FModal(\.[\w-]+)?\(/.test(l)) ?? ''
      expect(line, f).not.toBe('')
      expect(/\sbanner(?=[\s)])/.test(line.replace(/"[^"]*"/g, '""')), f).toBe(false)
    }
  })

  it('a modal\'s banner is hidden with visibility (kept, not cleared) and requested only when shown', () => {
    const s = src('src/components/molecules/FModal.vue')
    expect(s).toMatch(/covered[\s\S]*visibility: hidden/)
    expect(s).toMatch(/Pending = true|pending = true/)
    expect(s).toMatch(/modalMayBringBanner\(\)/)
  })

  it('the yes-or-no dialog counts as a cover', () => {
    expect(src('src/components/atoms/ConfirmDialog.vue')).toMatch(/coverBanners\(\)/)
  })
})
