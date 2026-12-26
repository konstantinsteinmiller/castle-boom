import { describe, expect, it, vi } from 'vitest'
import { filesAhead, READ_GAP, ReadAhead } from '@/game/sim/readAhead'

const foe = (kind: string, room: number, more: object = {}) => ({ kind, room, state: 'idle', ...more })

describe('the next rooms\' small files (#242)', () => {
  it('asks for the next room\'s before the one after\'s, and for nothing further on', () => {
    const list = filesAhead([0, 1, 2, 3], [foe('warden', 3), foe('iceGolem', 2), foe('heli', 1, { elite: true })], () => false)
    expect(list).toEqual([
      { voice: 'atlas.scan.heli' }, { voice: 'atlas.scan.elite' },
      { voice: 'atlas.warn.iceGolem' }, { voice: 'atlas.scan.iceGolem' }
    ])
  })

  it('leaves out the dead and what Atlas has said for good; a mini-boss is his face', () => {
    const list = filesAhead([0, 1], [
      foe('brute', 0, { state: 'dead' }), foe('heli', 1),
      foe('golem', 1, { challenge: { spec: { id: 'steelHound' } } })
    ], l => l === 'scan.heli')
    expect(list).toEqual([{ face: 'steelHound' }])
  })

  it('reads one file at a time, each once, and none in a fight', () => {
    const voice = vi.fn()
    const r = new ReadAhead(voice, vi.fn())
    r.aim([{ voice: 'a' }, { voice: 'a' }, { voice: 'b' }])
    r.step(0.1, false)
    expect(voice).not.toHaveBeenCalled()
    r.step(0.1, true)
    r.step(0.1, true)
    expect(voice.mock.calls).toEqual([['a']])
    r.step(READ_GAP, true)
    expect(voice.mock.calls).toEqual([['a'], ['b']])
    r.aim([{ voice: 'a' }])
    r.step(1, true)
    expect(voice).toHaveBeenCalledTimes(2)
  })
})
