/**
 * The v3 cut sheet (roadmap #3d-finish): the sculpted Core Masters and
 * mini-bosses, and the best moments of the game: Vex's ship, the Crimson's
 * duel, the cart rides, the ice slide, the crate golem off its crane,
 * the Ice Golem and the Bulwark, perfect shots, slides out of the way, the
 * Overload and the special weapons, then the Grand Master Bot taken apart.
 * Same 140 BPM score, bar grid and voices as v2.
 *
 * `skip` (quarter-notes) opens a take on its hit instead of its wind-up.
 */
import { BPM, BAR_S, VOICE_DIR } from './cut.mjs'
export { BPM, BAR_S, VOICE_DIR }

const vo = (id, beat = 0, gain = 1) => ({ file: `tools/cinematic-trailer/vo-v2/${id}.mp3`, beat, gain })

export const CUT = {
  shots: [
    // ── intro: the ship over the yard, the Crimson's giga shot (in the open round hall) ──
    { id: 'v-drop', bars: 2, vo: [vo('n1', 1)] },
    { id: 'w-duel', bars: 1.5, skip: 5, flash: 0.08 },
    { id: 's-flameWave', bars: 1.5, flash: 0.12, vo: [vo('f1', 2.5)] },
    // ── the Core Masters, every blow and every answer ──
    { id: 'b-blaze', bars: 2, flash: 0.1, vo: [vo('n2', 0.5)] },
    { id: 'b-rotor', bars: 1, skip: 1 },
    { id: 'b-gale', bars: 1, skip: 1.5 },
    { id: 'b-magnet', bars: 1, skip: 1.5 },
    // ── on the move ──
    { id: 'r-volt-20', bars: 1, flash: 0.08 },
    { id: 'slide', bars: 1.5 },
    { id: 'r-rotor-50', bars: 1 },
    { id: 'lab', bars: 2, flash: 0.1, vo: [vo('n3', 0.5)] },
    // ── the heavy ones ──
    { id: 'g-crane', bars: 2 },
    { id: 'f-icegolem', bars: 1.5, flash: 0.08, vo: [vo('f2', 1)] },
    { id: 'f-bulwark', bars: 1, skip: 1.5 },
    { id: 'overload', bars: 1, skip: 1, flash: 0.08 },
    // ── beat a boss, steal his weapon: the weapons, half a bar each ──
    { id: 'shatter', bars: 2, flash: 0.12, vo: [vo('n4', 0)] },
    { id: 's-iceLance', bars: 0.5 },
    { id: 's-thunderArc', bars: 0.5 },
    { id: 's-droneSwarm', bars: 0.5 },
    { id: 's-bubbleLance', bars: 0.5 },
    // ── the mini-bosses ──
    { id: 'm-volt', bars: 1, skip: 1, flash: 0.08 },
    { id: 'm-tide', bars: 1, skip: 1 },
    { id: 'm-blaze', bars: 1, skip: 1.5 },
    { id: 'b-frost', bars: 1 },
    { id: 'b-neon', bars: 1, skip: 1.5 },
    // ── the Fortress: Vex, his giant, and its end ──
    { id: 'x-vex', bars: 1.5, flash: 0.1 },
    { id: 'gmrise', bars: 2, skip: 4, vo: [vo('n5', 2), { line: 'vex_laugh_maniacal', beat: 0, gain: 0.7 }] },
    { id: 'gm-arms', bars: 2, flash: 0.12 },
    { id: 'gm-head', bars: 2, vo: [vo('f3', 4)] },
    { id: 'gm-kill', bars: 2.5, skip: 1, flash: 0.08, whiteOut: 0.35 }
  ],
  endCard: { bars: 3, fadeBars: 2, vo: [vo('n6', 1.5)] },
  levels: { music: -23, sfx: -16, voice: -15, master: -14, duckDb: 7 }
}
