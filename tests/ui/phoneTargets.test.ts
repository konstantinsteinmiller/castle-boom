// A phone held sideways (playtest 3.0.2, 844x390 and 640x360): the Lab's gear,
// speaker and close cross were 20-26 px, its print 7-9 px, because the menus
// are drawn at a share of their size there. What a finger presses is 40 px on
// the glass and print never under 11 px, whatever that share is.
import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (f: string) => readFileSync(f, 'utf8').replace(/\r\n/g, '\n')
const rule = (src: string, sel: string) => src.match(new RegExp(`\\n${sel.replace('.', '\\.')}\\n((?: +.*\\n|\\n)+)`))?.[1] ?? ''

describe('fingers and small print', () => {
  it('a block drawn smaller divides its scale back out', () => {
    const tech = read('src/assets/css/_tech.sass')
    const zoom = rule(tech, '=ui-zoom')
    expect(zoom).toContain('--type-min: calc(11px / var(--ui-scale, 1))')
    expect(zoom).toContain('--tap: calc(var(--tap-px) / var(--ui-scale, 1))')
    expect(read('src/assets/css/tokens.sass')).toMatch(/@media \(pointer: coarse\), \(max-height: 540px\)\n {2}:root\n {4}--tap-px: 40px/)
    // Nobody zooms by hand past it
    for (const dir of ['hub', 'modals', 'molecules', 'organisms', 'atoms']) {
      for (const f of readdirSync(`src/components/${dir}`)) if (f.endsWith('.vue')) expect(read(`src/components/${dir}/${f}`), f).not.toContain('zoom: var(--ui-scale')
    }
  })

  it('no print in the Lab and its dialogs goes under the floor', () => {
    const files = [...readdirSync('src/components/hub').map(f => `src/components/hub/${f}`), ...readdirSync('src/components/modals').map(f => `src/components/modals/${f}`),
      'src/components/molecules/LootCompare.vue', 'src/components/molecules/RankBadge.vue'].filter(f => /\.(vue|sass)$/.test(f))
    let n = 0
    for (const f of files) {
      for (const [, v] of read(f).matchAll(/font-size: *([^\n]+)/g)) {
        n++
        const px = Number(v!.match(/^(?:clamp\()?(\d+(?:\.\d+)?)px/)?.[1] ?? 99)
        expect(px, `${f}: ${v}`).toBeGreaterThanOrEqual(16)
      }
    }
    expect(n).toBeGreaterThan(90)
  })

  it('the small buttons carry a finger\'s room round them', () => {
    expect(rule(read('src/components/hub/HubScreen.vue'), '.pill')).toContain('+tap-area')
    expect(rule(read('src/components/atoms/GameMuteButton.vue'), '.game-mute')).toContain('+tap-area')
    expect(rule(read('src/components/atoms/FButton.vue'), '.f-button')).toContain('+tap-area')
    for (const [f, sel] of [['hub/HubScreen', '.ph-close'], ['molecules/FModal', '.f-modal__close']] as const) expect(rule(read(`src/components/${f}.vue`), sel), f).toContain('(100% - var(--tap)) / 2')
    for (const f of ['HeroTab', 'WorkshopTab']) expect(rule(read(`src/components/hub/${f}.vue`), '.row'), f).toContain('min-height: calc(var(--tap) - 4px)')
  })
})

describe('a dialog\'s close cross (the voice question covered its own)', () => {
  it('stands in front of the title, which stays short of it', () => {
    const src = read('src/components/molecules/FModal.vue')
    const z = (sel: string): number => Number(rule(src, sel).match(/z-index: (\d+)/)?.[1] ?? 0)
    expect(z('.f-modal__close-rail')).toBeGreaterThan(z('.f-modal__header'))
    expect(rule(src, '.f-modal__ribbon--beside')).toContain('max-width: calc(100% - 2 *')
  })
})

describe('"GET OUT!"', () => {
  it('wears the kit\'s danger plate over every boss, with print that reads on it', () => {
    const css = read('src/components/hud/FloatingText.vue')
    const d = css.slice(css.indexOf('  .danger\n'))
    expect(d).toContain('+tech-plate(var(--ui-danger)')
    const lum = (hex: string): number => {
      const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
      return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!
    }
    const text = lum(d.match(/color: (#[0-9a-f]{6})/)![1]!)
    for (const g of d.match(/linear-gradient\(180deg, (#[0-9a-f]{6}), (#[0-9a-f]{6})\)/)!.slice(1)) expect((text + 0.05) / (lum(g) + 0.05)).toBeGreaterThan(7)
  })
})
