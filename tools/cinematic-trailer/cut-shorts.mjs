/**
 * The 2026-12 YouTube Shorts cut (`pnpm cinematic-trailer --shorts`): the v2
 * trailer's score, voices and fights, recorded again in 1080×1920 (dpr 3 over
 * a 360×640 phone) and cut to 17 bars of 140 BPM = 29.14 s.
 *
 * Shorter than the Nov short: no walking, no slow walk-ups, every fight cut
 * down to its hits. Each shot's `skip` (beats into the take) was picked from
 * long draft takes (`--cut cut-explore.mjs --draft --sheet`): a fight opens on
 * its blasts, a boss on its fall, the Grand Master's assembly from its legs.
 *
 *   bars  0– 4.5  the pack burnt, the Blaze and Volt Masters, Crimson    (n2)
 *   bars  4.5– 8  the cart ride, the Ice Golem, the Arc Spider            (f2)
 *   bars  8–10.5  the Frost Master falls, his weapon copied, Vex          (n4)
 *   bars 10.5–14.5  the Grand Master assembles, loses its arms, blows apart
 *   + end card  2.5 bars: the logo                                          (n6)
 *
 * The score is spliced: the full-kit body from its bar 4, then its own
 * closing bars under the end card.
 */
import { BPM, BAR_S, VOICE_DIR } from './cut.mjs'
export { BPM, BAR_S, VOICE_DIR }

const vo = (id, beat = 0, gain = 1) => ({ file: `tools/cinematic-trailer/vo-v2/${id}.mp3`, beat, gain })

export const CUT = {
  shots: [
    { id: 's-flameWave', bars: 1, skip: 2, vo: [vo('n2', 0.5)] },
    { id: 'b-blaze', bars: 1.5, skip: 1, flash: 0.08 },
    { id: 'b-volt', bars: 1, skip: 1.5, flash: 0.1 },
    { id: 'w-duel', bars: 1, skip: 6.75, flash: 0.08 },
    { id: 'r-volt-20', bars: 1, flash: 0.08 },
    { id: 'f-icegolem', bars: 1.5, skip: 1, flash: 0.1, vo: [vo('f2', 0.5)] },
    { id: 'm-volt', bars: 1, skip: 1.5, flash: 0.08 },
    { id: 'shatter', bars: 1.5, skip: 3, flash: 0.12, vo: [vo('n4', 0)] },
    { id: 'x-vex', bars: 1, flash: 0.08 },
    { id: 'gmrise', bars: 1.5, skip: 8, vo: [{ line: 'vex_laugh_maniacal', beat: 0, gain: 0.7 }] },
    { id: 'gm-arms', bars: 1, skip: 1, flash: 0.12, vo: [vo('f3', 1)] },
    { id: 'gm-kill', bars: 1.5, skip: 4, flash: 0.08, whiteOut: 0.3 }
  ],
  endCard: { bars: 2.5, fadeBars: 1, vo: [vo('n6', 0)] },
  score: [{ fromBar: 4, bars: 14.5 }, { fromBar: 50.5, bars: 2.5 }],
  levels: { music: -23, sfx: -16, voice: -15, master: -14, duckDb: 7 }
}
