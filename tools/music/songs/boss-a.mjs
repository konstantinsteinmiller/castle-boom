// Boss A: "The King's Keep". G harmonic minor, 144 BPM, 36 bars = 60 s. Galloping band, brass on the tune, a chanting choir; one hush in the middle. Original melody.
import { bars } from '../lib/songkit.mjs'
export default {
  id: 'boss-a', slot: 'boss', name: "The King's Keep", bpm: 144, tonic: 'G', scale: 'harmonic', seed: 5401,
  note: 'Galloping guitars, double kick and a chanting choir; the brass turns the five-note volley dark. A hush with trembling strings and bells, then the gate goes.',
  sections: [
    { id: 'charge', bars: 6, chords: ['Gm', 'Gm', 'Eb', 'Cm', 'D', 'D'], energy: 0.92, drums: 'gallop', bass: 'gallop', gtr: 'gallop', brass: true, choir: 'chant', timp: 'downbeats' },
    { id: 'duel', bars: 6, chords: ['Gm', 'F', 'Eb', 'D', 'Gm', 'D'], energy: 0.94, drums: 'drive', bass: 'eighths', gtr: 'chug16', lead: true, lead2: 'harm', strings: 'spic', choir: 'pad' },
    { id: 'hush', bars: 6, chords: ['Cm', 'Gm', 'Eb', 'D', 'Cm', 'D'], energy: 0.56, drums: { style: 'intro', crash: false }, bass: 'long', trem: true, harp: 'eighths', choir: 'pad', vowel: 'oo', fiddles: true, bells: 'some', taiko: 'heart', cresc: 6 },
    { id: 'storm', bars: 6, chords: ['Eb', 'F', 'Gm', 'Eb', 'Cm', 'D'], energy: 1, drums: 'double', bass: 'sixteenths', gtr: 'open', brass: true, choir: 'brass', strings: 'spic', timp: 'half' },
    { id: 'fall', bars: 6, chords: ['Cm', 'Eb', 'Ab', 'Cm', 'D', 'D'], energy: 0.88, drums: 'half', bass: 'halfdrive', gtr: 'halfdrive', brass: true, choir: 'chant', tuba: 'long', taiko: 'march', timp: 'downbeats', cresc: 4 },
    { id: 'crown', bars: 6, chords: ['Eb', 'F', 'Gm', 'Bb', 'Eb', 'D'], energy: 1, drums: 'double', bass: 'gallop', gtr: 'push', brass: true, choir: 'brass', strings: 'spic', timp: 'half', tuba: 'long', bells: 'some' }
  ],
  lines: {
    brass: {
      charge: bars('A/charge', 'D5:2 D5:2 G5:2 A5:2 Bb5:8', 'A5:4 G5:4 D5:8', 'Bb5:6 A5:2 G5:4 Eb5:4', 'C5:2 C5:2 Eb5:2 F5:2 G5:8', 'F#5:6 G5:2 A5:8', 'C6:4 A5:4 F#5:4 D5:4'),
      storm: bars('A/storm', 'G5:4 Bb5:4 G5:4 Eb5:4', 'A5:4 C6:4 A5:8', 'Bb5:6 A5:2 G5:8', 'G5:2 G5:2 Bb5:4 G5:8', 'Eb5:4 G5:4 C6:8', 'A5:8 F#5:8'),
      fall: bars('A/fall', 'C5:8 G5:8', 'Bb5:6 G5:2 Eb5:8', 'C6:8 Ab5:8', 'G5:6 F5:2 Eb5:8', 'F#5:8 A5:8', 'A5:4 C6:4 A5:8'),
      crown: bars('A/crown', 'Bb4:2 Bb4:2 Eb5:2 F5:2 G5:8', 'C5:2 C5:2 F5:2 G5:2 A5:8', 'D5:2 D5:2 G5:2 A5:2 Bb5:8', 'Bb5:4 F5:4 D5:4 F5:4', 'G5:6 F5:2 Eb5:4 G5:4', 'F#5:4 A5:4 D5:8')
    },
    lead: {
      duel: bars('A/duel', 'G5:2 A5:2 Bb5:2 A5:2 G5:4 D5:4', 'A5:2 Bb5:2 C6:4 A5:4 F5:4', 'Bb5:2 C6:2 D6:4~ Bb5:8', 'A5:4 F#5:2 G5:2 A5:8~', 'Bb5:2 A5:2 G5:2 A5:2 Bb5:4 D6:4', 'C6:4 A5:4 F#5:8~'),
      hush: bars('A/hush', 'G5:8 Eb5:8', 'D5:12 G5:4', 'Bb5:8 G5:8', 'A5:8 F#5:8', 'C6:8 G5:8', 'A5:12 D5:4')
    }
  }
}
