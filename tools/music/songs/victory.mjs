// The castle is down: the five-note volley as a fanfare in C major. Played once.
import { bars } from '../lib/songkit.mjs'
export default {
  id: 'victory', slot: 'sting', oneShot: 3, name: 'The Castle Is Ours', bpm: 126, tonic: 'C', scale: 'major', seed: 5701, note: 'A castle has fallen.',
  sections: [
    { id: 'call', bars: 1, chords: ['C'], energy: 0.92, brass: true, field: 'march', timp: 'downbeats', crash: true, ost: true },
    { id: 'rise', bars: 1, chords: ['F|G'], energy: 1, brass: true, choir: 'brass', ost: true, taiko: 'march', tuba: 'long', timp: 'half', timpRoll: true, cresc: 3 },
    { id: 'crown', bars: 1, chords: ['C'], energy: 1, crash: true, gong: true, brass: true, choir: 'brass', strings: 'pad', tuba: 'long', basses: 'long', bells: 'each', taiko: 'heart', timp: 'downbeats', glock: 'brass' }
  ],
  lines: { brass: { call: bars('w1', 'G4:2 G4:2 C5:2 D5:2 E5:8'), rise: bars('w2', 'A5:6 F5:2 G5:4 B5:4'), crown: bars('w3', 'C6:16') } }
}
