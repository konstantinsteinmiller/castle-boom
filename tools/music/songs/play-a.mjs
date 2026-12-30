// Play A: "Five for the Wall". E minor, 120 BPM, 30 bars = 60 s. The band with the orchestra: kit, bass, two guitars, brass, strings, choir. Original melody.
// The hook is the volley: five quick notes, the last one held. Every piece of the game carries it.
import { bars } from '../lib/songkit.mjs'
export default {
  id: 'play-a', slot: 'play', name: 'Five for the Wall', bpm: 120, tonic: 'E', scale: 'minor', seed: 5101,
  note: 'Band and orchestra. Driving kit, bass and guitars; trumpets and horns call the five-note volley, a flute and marimba breathe between, the choir joins the last storm.',
  sections: [
    { id: 'march', bars: 6, chords: ['Em', 'C', 'G', 'D', 'Em', 'D'], energy: 0.78, drums: 'drive', bass: 'eighths', gtr: 'chug8', brass: true, strings: 'pad', timp: 'downbeats' },
    { id: 'river', bars: 6, chords: ['Am', 'Em', 'C', 'D', 'Am', 'B'], energy: 0.62, drums: { style: 'rock', crash: false }, bass: 'push', mallet: 'arp8', pizz: true, flute: true, under: 'hornSus', harp: 'eighths', cresc: 4 },
    { id: 'volley', bars: 6, chords: ['C', 'D', 'Em', 'G', 'C', 'D'], energy: 0.92, drums: 'drive', bass: 'octaves', gtr: 'open', brass: true, choir: 'pad', strings: 'spic', timp: 'half' },
    { id: 'road', bars: 6, chords: ['Em', 'C', 'G', 'D', 'C', 'D'], energy: 0.86, drums: 'push', bass: 'push', gtr: 'push', lead: true, lead2: 'harm', strings: 'pad', cresc: 3 },
    { id: 'storm', bars: 6, chords: ['C', 'D', 'Em', 'C', 'Am', 'B'], energy: 1, drums: { style: 'drive', crash4: true }, bass: 'eighths', gtr: 'chug16', brass: true, choir: 'brass', strings: 'spic', timp: 'half', tuba: 'long', glock: 'brass' }
  ],
  lines: {
    brass: {
      march: bars('a/march', 'E5:2 E5:2 G5:2 A5:2 B5:8', 'C6:6 B5:2 G5:8', 'D5:2 D5:2 G5:2 A5:2 B5:8', 'A5:6 G5:2 F#5:8', 'E5:2 E5:2 G5:2 A5:2 B5:4 G5:4', 'F#5:4 A5:4 D5:8'),
      volley: bars('a/volley', 'G4:2 G4:2 C5:2 D5:2 E5:8', 'A4:2 A4:2 D5:2 E5:2 F#5:8', 'B4:2 B4:2 E5:2 F#5:2 G5:8', 'B5:6 A5:2 G5:4 D5:4', 'C6:4 B5:2 A5:2 G5:4 E5:4', 'F#5:4 A5:4 D5:8'),
      storm: bars('a/storm', 'C5:2 C5:2 E5:2 F#5:2 G5:8', 'D5:2 D5:2 F#5:2 G5:2 A5:8', 'E5:2 E5:2 G5:2 A5:2 B5:8', 'C6:6 B5:2 G5:4 E5:4', 'A5:4 C6:4 B5:4 A5:4', 'F#5:4 B5:4 A5:4 F#5:4')
    },
    flute: { river: bars('a/river', 'A5:4 C6:2 B5:2 A5:4 E5:4', 'G5:6 F#5:2 E5:8', 'E5:4 G5:2 A5:2 G5:4 C6:4', 'A5:6 G5:2 F#5:8', 'C6:4 E6:2 D6:2 C6:4 A5:4', 'B5:4 D#6:4 F#6:8') },
    lead: { road: bars('a/road', 'B5:4~ G5:2 A5:2 B5:4 E5:4', 'C6:4 B5:2 A5:2 G5:8~', 'D6:4 B5:2 A5:2 G5:4 B5:4', 'A5:4 F#5:2 G5:2 A5:8~', 'G5:2 A5:2 C6:4 B5:2 A5:2 G5:4', 'F#5:2 G5:2 A5:4 D6:8~') }
  }
}
