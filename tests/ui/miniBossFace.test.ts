// @vitest-environment jsdom
// A challenge mini-boss's face on its bar and its name card: baked from its
// sculpt; one without a sculpt keeps the trophy.
import { mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import MiniBossFace from '@/components/atoms/MiniBossFace.vue'

vi.mock('@/game/models/hdFiles', () => ({ FIGURE_FACES: { steelHound: '/hound.webp' } }))

it('shows the face of one that has a sculpt, the trophy for the rest', () => {
  const face = (name: string) => mount(MiniBossFace, { props: { name }, slots: { default: '<i class="trophy" />' } })
  expect(face('miniboss.steelHound').find('img').attributes('src')).toBe('/hound.webp')
  expect(face('miniboss.steelHound').find('.trophy').exists()).toBe(false)
  expect(face('miniboss.arcSpider').find('img').exists()).toBe(false)
  expect(face('miniboss.arcSpider').find('.trophy').exists()).toBe(true)
})
