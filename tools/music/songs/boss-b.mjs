// Boss B: "Iron and Ember". E minor with a flat second, 160 BPM, 40 bars = 60 s. Riffs, anvil and brass: the heaviest of the three. Original melody.
import { bars } from '../lib/songkit.mjs'
const RIFF = bars('B/riff', 'E2:2! E2:1^ E2:1^ G2:2 E2:2^ A2:2 G2:2 E2:4', 'E2:2! E2:1^ E2:1^ G2:2 E2:2^ B2:2 A2:2 G2:4', 'F2:2! F2:1^ F2:1^ F2:2 F2:2^ C3:4 F2:4', 'E2:2! E2:1^ E2:1^ G2:2 E2:2^ B2:4 E2:4',
  'E2:2! E2:1^ E2:1^ G2:2 E2:2^ A2:2 G2:2 E2:4', 'E2:2! E2:1^ E2:1^ G2:2 E2:2^ B2:2 A2:2 G2:4', 'C3:2! C3:1^ C3:1^ C3:2 G2:2^ C3:4 G2:4', 'D3:2! D3:1^ D3:1^ D3:2 A2:2^ D3:4 A2:4')
export default {
  id: 'boss-b', slot: 'boss', name: 'Iron and Ember', bpm: 160, tonic: 'E', scale: 'minor', seed: 5502,
  note: 'The heaviest. A low guitar riff on an anvil beat, brass above it, twin lead guitars; the choir holds the embers in the middle and roars at the end.',
  sections: [
    { id: 'anvil', bars: 8, chords: ['Em', 'Em', 'F', 'Em', 'Em', 'Em', 'C', 'D'], energy: 0.92, drums: 'drive', bass: 'riff', gtr: 'riff', brass: true, choir: 'chant', anvil: 'x.......x.......', timp: 'downbeats' },
    { id: 'ember', bars: 8, chords: ['Am', 'Em', 'F', 'C', 'Am', 'Em', 'F', 'B'], energy: 0.58, drums: { style: 'halfride', crash: false }, bass: 'long', trem: true, harp: 'run', fiddles: true, choir: 'pad', vowel: 'oh', taiko: 'heart', cresc: 7 },
    { id: 'forge', bars: 8, chords: ['C', 'D', 'Em', 'G', 'C', 'D', 'Em', 'B'], energy: 1, drums: 'double', bass: 'sixteenths', gtr: 'open', brass: true, choir: 'brass', strings: 'spic', timp: 'half' },
    { id: 'blades', bars: 8, chords: ['Em', 'C', 'G', 'D', 'Em', 'C', 'Am', 'B'], energy: 0.94, drums: 'gallop', bass: 'gallop', gtr: 'chug16', lead: true, lead2: 'harm', strings: 'spic', choir: 'pad', cresc: 4 },
    { id: 'ruin', bars: 8, chords: ['C', 'D', 'Em', 'Em', 'F', 'C', 'B', 'B'], energy: 1, drums: { style: 'double', crash4: true }, bass: 'eighths', gtr: 'push', brass: true, choir: 'brass', strings: 'spic', timp: 'half', tuba: 'long', taiko: 'march', anvil: 'x.......x.......' }
  ],
  lines: {
    riff: { anvil: RIFF },
    brass: {
      anvil: bars('B/anvil', 'B4:2 B4:2 E5:2 F#5:2 G5:8', 'F#5:4 E5:4 B4:8', 'A5:6 G5:2 F5:8', 'G5:4 F#5:4 E5:8', 'B4:2 B4:2 E5:2 F#5:2 G5:8', 'B5:6 A5:2 G5:8', 'E5:4 G5:4 C6:8', 'A5:4 F#5:4 D5:8'),
      forge: bars('B/forge', 'E5:4 G5:4 C6:8', 'D5:4 F#5:4 A5:8', 'G5:6 A5:2 B5:8', 'B5:4 A5:4 G5:4 D5:4', 'C6:6 B5:2 G5:8', 'A5:6 G5:2 F#5:8', 'G5:4 F#5:4 E5:8', 'F#5:8 D#5:8'),
      ruin: bars('B/ruin', 'C5:2 C5:2 E5:2 F#5:2 G5:8', 'D5:2 D5:2 F#5:2 G5:2 A5:8', 'E5:2 E5:2 G5:2 A5:2 B5:8', 'B5:6 A5:2 G5:8', 'A5:6 G5:2 F5:4 C5:4', 'G5:6 F5:2 E5:8', 'F#5:8 B5:8', 'A5:4 F#5:4 D#5:8')
    },
    lead: {
      ember: bars('B/ember', 'C6:8 A5:8', 'B5:12 G5:4', 'A5:8 C6:8', 'G5:12 E5:4', 'A5:8 E5:8', 'G5:8 B5:8', 'C6:8 A5:8', 'B5:8 F#5:8'),
      blades: bars('B/blades', 'B5:2 G5:2 E5:2 G5:2 B5:4 E5:4', 'C6:2 B5:2 G5:2 E5:2 G5:8~', 'D6:2 B5:2 G5:2 B5:2 D6:4 B5:4', 'A5:4 F#5:2 A5:2 D6:8~', 'B5:2 C6:2 B5:2 A5:2 G5:4 E5:4', 'G5:2 A5:2 C6:4 G5:8~', 'A5:2 B5:2 C6:2 B5:2 A5:4 C6:4', 'B5:4 F#5:4 D#5:8~')
    }
  }
}
