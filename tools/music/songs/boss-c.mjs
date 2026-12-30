// Boss C: "The Walls Will Fall". F harmonic minor, 112 BPM, 28 bars = 60 s. The choir leads: tolling bells, war drums, low brass; heavy guitars only for the breach. Original melody.
import { bars } from '../lib/songkit.mjs'
export default {
  id: 'boss-c', slot: 'boss', name: 'The Walls Will Fall', bpm: 112, tonic: 'F', scale: 'harmonic', seed: 5603,
  note: 'Slow and huge. Bells and a chanting choir open it, war drums and horns march, strings mourn, and the guitars come in only when the wall breaks.',
  sections: [
    { id: 'toll', bars: 4, chords: ['Fm', 'Fm', 'Db', 'C'], energy: 0.72, gong: true, bells: 'each', taiko: 'heart', choir: { style: 'chant', beat: 'x.......x...x...' }, basses: 'long', tuba: 'long', strings: 'pad', timp: 'downbeats', cresc: 3 },
    { id: 'host', bars: 6, chords: ['Fm', 'Db', 'Ab', 'Eb', 'Fm', 'C'], energy: 0.9, crash: true, taiko: 'war', field: 'march', ost: true, brass: true, choir: 'chant', timp: 'half', basses: 'eighths', tuba: 'long' },
    { id: 'lament', bars: 6, chords: ['Bbm', 'Fm', 'Db', 'Ab', 'Bbm', 'C'], energy: 0.58, taiko: 'heart', trem: true, harp: 'run', fiddles: true, choir: 'pad', vowel: 'oo', basses: 'long', cresc: 5 },
    { id: 'ram', bars: 6, chords: ['Db', 'Eb', 'Fm', 'Ab', 'Db', 'C'], energy: 0.94, crash: true, taiko: 'march', field: 'march', strings: 'spic', brass: true, choir: 'brass', timp: 'half', tuba: 'long', basses: 'eighths', bells: 'some' },
    { id: 'breach', bars: 6, chords: ['Db', 'Eb', 'Fm', 'Db', 'Bbm', 'C'], energy: 1, drums: 'half', bass: 'halfdrive', gtr: 'halfdrive', taiko: 'war', brass: true, choir: 'brass', strings: 'spic', timp: 'half', timpRoll: true, tuba: 'long' }
  ],
  lines: {
    brass: {
      host: bars('C/host', 'F5:2 F5:2 Ab5:2 Bb5:2 C6:8', 'Ab5:6 F5:2 Db5:8', 'Eb5:2 Eb5:2 Ab5:2 Bb5:2 C6:8', 'Bb5:6 Ab5:2 G5:8', 'Ab5:4 G5:4 F5:8', 'E5:8 G5:8'),
      ram: bars('C/ram', 'Ab4:2 Ab4:2 Db5:2 Eb5:2 F5:8', 'Bb4:2 Bb4:2 Eb5:2 F5:2 G5:8', 'C5:2 C5:2 F5:2 G5:2 Ab5:8', 'C6:6 Bb5:2 Ab5:8', 'F5:4 Ab5:4 Db5:8', 'E5:4 G5:4 C6:8'),
      breach: bars('C/breach', 'F5:4 Ab5:4 F5:8', 'G5:4 Bb5:4 G5:8', 'Ab5:6 Bb5:2 C6:8', 'Ab5:4 F5:4 Db5:8', 'Db5:4 F5:4 Bb5:8', 'G5:8 E5:8')
    },
    lead: { lament: bars('C/lament', 'F5:8 Db5:8', 'C6:12 Ab5:4', 'F5:8 Ab5:8', 'Eb5:8 C6:8', 'Db6:8 Bb5:8', 'C6:8 E5:8') }
  }
}
