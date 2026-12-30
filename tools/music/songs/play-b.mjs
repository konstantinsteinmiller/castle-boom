// Play B: "Banners by the River". D mixolydian, 128 BPM, 32 bars = 60 s. A camp dance that grows into a banner song: lyre, flute, fiddles, field drum, then band, brass and choir. Original melody.
import { bars } from '../lib/songkit.mjs'
export default {
  id: 'play-b', slot: 'play', name: 'Banners by the River', bpm: 128, tonic: 'D', scale: 'mixolydian', seed: 5202,
  note: 'The bright one. Lyre, flute and fiddles dance over field drum and tambourine; twice the banners go up with brass, guitars and choir.',
  sections: [
    { id: 'camp', bars: 4, chords: ['D', 'C', 'G', 'D'], energy: 0.6, field: 'light', taiko: 'pulse', lyre: 'dance', tamb: 'offs', flute: true, pizz: 'full', cresc: 2 },
    { id: 'dance', bars: 4, chords: ['D', 'C', 'G', 'A'], energy: 0.72, drums: 'march', bass: 'push', lyre: 'strum', tamb: 'eighths', fiddles: true, mallet: 'arp8', cresc: 3 },
    { id: 'banner', bars: 8, chords: ['G', 'D', 'C', 'D', 'G', 'D', 'A', 'A'], energy: 0.88, drums: 'drive', bass: 'eighths', gtr: 'open', brass: true, strings: 'spic', timp: 'downbeats', choir: 'pad', field: 'march' },
    { id: 'water', bars: 4, chords: ['Bm', 'G', 'Em', 'A'], energy: 0.55, taiko: 'heart', harp: 'run', strings: 'pad', basses: 'long', flute: true, under: 'hornSus', choir: 'pad', vowel: 'oo', cresc: 4 },
    { id: 'dance2', bars: 4, chords: ['D', 'C', 'G', 'A'], energy: 0.8, drums: 'rock', bass: 'octaves', lyre: 'strum', tamb: 'eighths', fiddles: true, gtr: 'push', mallet: 'arp16', cresc: 3 },
    { id: 'banner2', bars: 8, chords: ['G', 'D', 'C', 'G', 'Bm', 'G', 'A', 'A'], energy: 1, drums: { style: 'drive', crash4: true }, bass: 'eighths', gtr: 'push', brass: true, choir: 'brass', strings: 'spic', timp: 'half', tuba: 'long', glock: 'brass' }
  ],
  lines: {
    flute: {
      camp: bars('b/camp', 'A5:3 D6:3 C6:2 A5:4 F#5:4', 'G5:3 C6:3 B5:2 G5:4 E5:4', 'B5:3 D6:3 C6:2 B5:4 G5:4', 'A5:6 F#5:2 D5:8'),
      water: bars('b/water', 'F#5:6 B5:2 A5:4 F#5:4', 'G5:8 B5:8', 'E5:6 G5:2 B5:8', 'A5:8 C#6:8')
    },
    lead: {
      dance: bars('b/dance', 'D5:2 F#5:2 A5:2 F#5:2 D6:4 A5:4', 'C6:2 B5:2 G5:2 E5:2 C5:4 E5:4', 'D5:2 G5:2 B5:2 A5:2 G5:4 D5:4', 'E5:4 A5:4 C#6:8'),
      dance2: bars('b/dance2', 'D6:2 A5:2 F#5:2 A5:2 D6:4 A5:4', 'C6:2 G5:2 E5:2 G5:2 C6:4 G5:4', 'D6:2 B5:2 G5:2 B5:2 D6:4 B5:4', 'C#6:2 D6:2 C#6:4 A5:8')
    },
    brass: {
      banner: bars('b/banner', 'D5:2 D5:2 G5:2 A5:2 B5:8', 'A5:6 G5:2 F#5:8', 'G5:2 G5:2 C6:4 B5:4 G5:4', 'A5:4 F#5:4 D5:8', 'D5:2 D5:2 G5:2 A5:2 B5:8', 'A5:4 F#5:4 A5:8', 'E5:2 E5:2 A5:2 B5:2 A5:8', 'A5:4 G5:4 E5:8'),
      banner2: bars('b/banner2', 'D5:2 D5:2 G5:2 A5:2 B5:8', 'A5:6 G5:2 F#5:8', 'G5:2 G5:2 C6:4 G5:8', 'B5:6 A5:2 G5:8', 'F#5:2 F#5:2 B5:4 F#5:8', 'G5:4 B5:4 D5:8', 'E5:2 E5:2 A5:2 B5:2 A5:8', 'G5:4 E5:4 A5:8')
    }
  }
}
