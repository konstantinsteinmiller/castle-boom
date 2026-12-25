import { describe, it, expect, afterEach } from 'vitest'
import { Color, SRGBColorSpace, type Mesh } from 'three'
import { ChargePlasma, Plasma, PlasmaBursts, chargePace, foeLook, plasmaLook, type FoeKind, type PlasmaKind } from '@/game/fx/plasma'
import { SHOT_LOOK } from '@/game/fx/chargedShot'
import { baseStats, chargeInfo } from '@/game/sim/stats'
import { setDeviceTier } from '@/game/engine/sceneTier'

const KINDS: PlasmaKind[] = ['pellet', 'charge1', 'charge2', 'charge3']
const stats = { ...baseStats(), giga: true }
const drawn = (p: Plasma): number => p.root.children.filter(c => c.visible).length
const hue = (hex: string): number => { const h = { h: 0, s: 0, l: 0 }; new Color(hex).getHSL(h, SRGBColorSpace); return h.h * 360 }

describe('the buster\'s plasma', () => {
  afterEach(() => setDeviceTier(null))

  it('each level is larger than the last, and its burst wider and longer', () => {
    for (const perfect of [false, true]) for (let k = 1; k < KINDS.length; k++) {
      const a = plasmaLook(KINDS[k - 1]!, perfect)
      const b = plasmaLook(KINDS[k]!, perfect)
      for (const key of ['flare', 'burst', 'burstT', 'ribbons'] as const) expect(b[key], `${KINDS[k]} ${key}`).toBeGreaterThanOrEqual(a[key])
      expect(b.flare).toBeGreaterThan(a.flare)
      expect(b.burst).toBeGreaterThan(a.burst)
    }
  })

  it('a perfect shot is a golden star, larger than the plain one; the Overload is violet and whirls', () => {
    for (const k of KINDS) {
      const gold = plasmaLook(k, true)
      expect(hue(gold.glow)).toBeGreaterThan(30)
      expect(hue(gold.glow)).toBeLessThan(55)
      expect(gold.star).toBeGreaterThan(plasmaLook(k).star)
      expect(gold.flare).toBeGreaterThan(plasmaLook(k).flare)
    }
    const over = plasmaLook('charge3')
    expect(hue(over.glow)).toBeGreaterThan(255)
    expect(hue(over.glow)).toBeLessThan(290)
    expect(over.swirl).toBe(1)
    expect(over.bolt).toBe(1)
  })

  it('a shot is at most four draws, three on a weak device, a quick one there two', () => {
    for (const [tier, charge, quick] of [['strong', 4, 3], ['weak', 3, 2]] as const) {
      setDeviceTier(tier)
      const p = new Plasma()
      for (const [k, n] of [['charge3', charge], ['pellet', quick]] as const) {
        p.dress(plasmaLook(k), SHOT_LOOK[k]!.r)
        p.pose(0, 1.2, 0, 0, 0, 28, 1, 0.5)
        p.lightFloor(0, 1.2, 0, 0)
        expect(drawn(p), `${tier} ${k}`).toBe(n)
      }
    }
  })

  it('it lights the floor under it, clear of the floor\'s own plane, and no floor over a pit', () => {
    setDeviceTier('strong')
    const p = new Plasma()
    p.dress(plasmaLook('charge2'), 0.24)
    p.lightFloor(1, 3.2, 2, 2)
    expect(p.floor.visible).toBe(true)
    expect(p.floor.position.y).toBeGreaterThanOrEqual(2.02)
    expect(p.floor.material.polygonOffset).toBe(true)
    p.lightFloor(1, 3.2, 2, -Infinity)
    expect(p.floor.visible).toBe(false)
    p.lightFloor(1, 9, 2, 2)
    expect(p.floor.visible).toBe(false)
  })

  it('bursts run out by themselves, and never more than the pool holds', () => {
    const b = new PlasmaBursts()
    for (let k = 0; k < 12; k++) b.spawn(plasmaLook('charge2'), 0, 1, 0)
    expect(b.live).toBe(b.root.children.length)
    for (let k = 0; k < 60; k++) b.update(1 / 60)
    expect(b.live).toBe(0)
    expect(b.root.children.some(m => m.visible)).toBe(false)
  })
})

describe('the charge at the muzzle', () => {
  const at = (t: number) => chargeInfo(t, stats)

  it('runs faster and faster with the hum up to the full charge; the Overload is slower and heavier', () => {
    let last = 0
    for (let t = 0; t < 1.2; t += 0.05) {
      const { pace } = chargePace(at(t))
      expect(pace).toBeGreaterThan(last)
      last = pace
    }
    expect(chargePace(at(4.9)).pace).toBeLessThan(chargePace(at(4.1)).pace)
  })

  it('grows with the charge, sends a pulse out at every level and in the golden moment, and is gone when let go', () => {
    const c = new ChargePlasma(0.1)
    const u = (c.gather as Mesh & typeof c.gather).material.uniforms
    let pulses = 0
    let was = 1
    let size = 0
    const DT = 1 / 60
    for (let t = 0.1; t < 1.27; t += DT) {
      c.pose(at(t), DT)
      if (u.uPulse!.value < was) pulses++
      was = u.uPulse!.value
      expect(u.uSize!.value).toBeGreaterThanOrEqual(size)
      size = u.uSize!.value
    }
    expect(pulses).toBe(2)
    c.pose(at(1.35), DT)
    expect(at(1.35).perfect).toBe(true)
    expect(u.uPulse!.value).toBe(0)
    for (let k = 0; k < 4; k++) c.pose(at(1.35), DT)
    expect(u.uStar!.value).toBeGreaterThan(0.95)
    for (let t = 1.6; t < 4.25; t += DT) c.pose(at(t), DT)
    expect(c.over).toBe(true)
    expect(u.uSwirl!.value).toBe(1)
    c.hide()
    expect(c.root.visible).toBe(false)
  })

  it('keeps out of the way while a finger looks round', () => {
    const a = new ChargePlasma()
    const b = new ChargePlasma()
    a.pose(at(1.25), 0)
    b.pose(at(1.25), 0, 1, true)
    expect(b.gather.material.uniforms.uSize!.value).toBeLessThan(a.gather.material.uniforms.uSize!.value * 0.7)
    expect(b.gather.material.uniforms.uK!.value).toBeLessThan(0.5)
  })
})

describe('the machines\' plasma', () => {
  const GLOWS = ['#ff5a3a', '#ff7a2a', '#7fe8ff', '#fff04a', '#ff3f9a']
  it('is the quick shot in the machine\'s own colour, never a white ball', () => {
    for (const kind of ['enemy', 'orb', 'shell'] as FoeKind[]) for (const glow of GLOWS) {
      const L = foeLook(kind, glow)
      expect(L.glow).toBe(glow)
      const deep = { h: 0, s: 0, l: 0 }
      new Color(L.deep).getHSL(deep, SRGBColorSpace)
      expect(deep.l, `${kind} ${glow}`).toBeLessThan(0.45)
      expect(deep.s).toBeGreaterThan(0.9)
      expect(L.ribbons).toBe(0)
    }
    expect(foeLook('enemy', GLOWS[0]!)).toBe(foeLook('enemy', GLOWS[0]!))
  })
  it('costs two draws, and flashes white once for the block, until the next shot', () => {
    const p = new Plasma()
    p.dress(foeLook('enemy', '#ff5a3a'), 0.13)
    p.pose(0, 1, 0, 0, 0, 1, 1, 0)
    expect(drawn(p)).toBe(2)
    const glow = (p.ball.material.uniforms.uGlow!.value as Color)
    const own = glow.getHexString()
    p.tell()
    expect(glow.getHexString()).toBe('ffffff')
    p.dress(foeLook('enemy', '#ff5a3a'), 0.13)
    expect(glow.getHexString()).toBe(own)
  })
})
