// The fort is down: horns and low strings set the banner at half mast, and leave the last chord open to another try. Played once.
import { bars } from '../lib/songkit.mjs'
export default {
  id: 'defeat', slot: 'sting', oneShot: 2.5, name: 'Build It Again', bpm: 92, tonic: 'C', scale: 'harmonic', seed: 5702, note: 'The fort has fallen.',
  sections: [
    { id: 'fall', bars: 1, chords: ['Fm|G'], energy: 0.66, fiddles: true, flute: true, under: 'hornSus', trem: true, basses: 'long', timp: 'downbeats', taiko: 'heart' },
    { id: 'rest', bars: 1, chords: ['Cm'], energy: 0.6, fiddles: true, flute: true, under: 'hornSus', strings: 'pad', basses: 'long', choir: 'pad', vowel: 'oo', tuba: 'long', timp: 'downbeats' }
  ],
  lines: { lead: { fall: bars('l1', 'C6:4 Ab5:4 G5:4 D5:4'), rest: bars('l2', 'Eb5:4 D5:4 C5:8') }, flute: { fall: bars('l3', 'C6:4 Ab5:4 G5:4 D5:4'), rest: bars('l4', 'Eb5:4 D5:4 G5:8') } }
}
