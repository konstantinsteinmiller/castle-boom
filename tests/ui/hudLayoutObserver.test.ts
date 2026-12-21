// @vitest-environment jsdom
// The HUD layout's observer (2026-12-21 slippage round): only a change that
// touches a zone piece lays the HUD out at once; a compass pin's or a
// cooldown button's class churn waits for the 4 Hz poll.
import { describe, expect, it } from 'vitest'
import { touchesZone } from '@/components/hud/hudLayout'

/** The records one change makes (taken before the observer's own callback
 *  could, and never empty, so a "false" below is a real answer). */
const records = (root: HTMLElement, act: () => void): MutationRecord[] => {
  const mo = new MutationObserver(() => {})
  mo.observe(root, { childList: true, subtree: true, attributes: true, characterData: true, attributeFilter: ['class', 'data-zone'] })
  act()
  const out = mo.takeRecords()
  mo.disconnect()
  expect(out.length).toBeGreaterThan(0)
  return out
}

describe('touchesZone', () => {
  it('a zone piece added, removed, or re-classed (on it or a box around it) counts; churn inside a piece does not', () => {
    const root = document.createElement('div')
    root.innerHTML = '<div class="box"><div class="compass" data-zone="compass"><span class="mark"></span></div></div><button class="act"><span class="cd"></span></button>'
    document.body.appendChild(root)
    const mark = root.querySelector('.mark')!
    const btn = root.querySelector('.act')!
    expect(touchesZone(records(root, () => mark.classList.add('near')))).toBe(false)
    expect(touchesZone(records(root, () => btn.classList.add('cooling')))).toBe(false)
    expect(touchesZone(records(root, () => { btn.querySelector('.cd')!.textContent = '3' }))).toBe(false)
    expect(touchesZone(records(root, () => mark.appendChild(document.createElement('i'))))).toBe(false)
    expect(touchesZone(records(root, () => root.querySelector('.compass')!.classList.add('done')))).toBe(true)
    expect(touchesZone(records(root, () => root.querySelector('.box')!.classList.add('hidden')))).toBe(true)
    const card = document.createElement('div')
    card.dataset.zone = 'loot'
    expect(touchesZone(records(root, () => root.appendChild(card)))).toBe(true)
    expect(touchesZone(records(root, () => card.remove()))).toBe(true)
    root.remove()
  })
})
