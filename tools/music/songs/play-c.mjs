// Play C: "Stone by Stone". C minor, 100 BPM, 25 bars = 60 s. No band: war drums, timpani, running strings, horns, harp and choir. Original melody.
import { bars } from '../lib/songkit.mjs'
export default {
  id: 'play-c', slot: 'play', name: 'Stone by Stone', bpm: 100, tonic: 'C', scale: 'minor', seed: 5303,
  note: 'The film score. War drums and running strings under horns, plucked strings and harp for the quiet work, the full choir when the wall gives way.',
  sections: [
    { id: 'gate', bars: 5, chords: ['Cm', 'Ab', 'Eb', 'Bb', 'Cm'], energy: 0.64, taiko: 'heart', timp: 'downbeats', harp: 'eighths', strings: 'pad', basses: 'long', flute: true, under: 'hornSus', field: 'light' },
    { id: 'works', bars: 5, chords: ['Fm', 'Cm', 'Ab', 'Eb', 'G'], energy: 0.6, taiko: 'pulse', pizz: 'full', lyre: 'dance', tamb: 'offs', flute: true, under: 'bassoon', mallet: 'arp8', cresc: 4 },
    { id: 'siege', bars: 5, chords: ['Ab', 'Bb', 'Cm', 'Eb', 'Bb'], energy: 0.92, crash: true, taiko: 'march', field: 'march', timp: 'half', ost: true, brass: true, choir: 'brass', tuba: 'long', basses: 'eighths' },
    { id: 'breath', bars: 5, chords: ['Fm', 'Ab', 'Cm', 'Eb', 'G'], energy: 0.6, taiko: 'heart', trem: true, harp: 'run', fiddles: true, choir: 'pad', vowel: 'oo', basses: 'long', cresc: 4 },
    { id: 'breach', bars: 5, chords: ['Ab', 'Bb', 'Cm', 'Ab', 'G'], energy: 1, crash: true, taiko: 'war', field: 'march', timp: 'half', timpRoll: true, ost: true, brass: true, choir: 'brass', tuba: 'long', basses: 'eighths', bells: 'some' }
  ],
  lines: {
    flute: {
      gate: bars('c/gate', 'G5:6 Ab5:2 G5:4 Eb5:4', 'C6:6 Bb5:2 Ab5:8', 'Bb5:6 Ab5:2 G5:4 Eb5:4', 'F5:8 D5:8', 'Eb5:4 F5:4 G5:8'),
      works: bars('c/works', 'F5:2 Ab5:2 C6:2 Ab5:2 F5:4 C6:4', 'G5:2 C6:2 Eb6:2 C6:2 G5:8', 'Ab5:2 C6:2 Eb6:2 C6:2 Ab5:4 Eb5:4', 'G5:4 Bb5:4 Eb6:8', 'D6:4 B5:4 G5:8')
    },
    lead: { breath: bars('c/breath', 'C6:12 Ab5:4', 'Ab5:8 C6:8', 'G5:12 Eb5:4', 'Bb5:8 G5:8', 'D6:8 B5:8') },
    brass: {
      siege: bars('c/siege', 'C5:2 C5:2 Eb5:2 F5:2 Ab5:8', 'D5:2 D5:2 F5:2 G5:2 Bb5:8', 'C5:2 C5:2 Eb5:2 F5:2 G5:4 C6:4', 'Bb5:6 Ab5:2 G5:8', 'F5:4 D5:4 F5:8'),
      breach: bars('c/breach', 'Ab5:4 C6:4 Ab5:4 Eb5:4', 'F5:4 Bb5:4 D5:8', 'G5:2 G5:2 C6:4 G5:4 Eb5:4', 'C6:6 Bb5:2 Ab5:8', 'G5:4 B5:4 G5:8')
    }
  }
}
