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
 *   bars  0– 4  the pack blown apart, the Blaze Master, the Neon Master  (n2)
 *   bars  4– 8  a golem burst, the rotor ride, the challenge bot          (f2)
 *   bars  8–11  the Frost Master falls, its weapon copied, Vex            (n4)
 *   bars 11–14  the Grand Master assembles, its core, white-out     (laugh, f3)
 *   + end card  3 bars: the logo                                          (n6)
 *
 * The score is spliced: the full-kit body from its bar 4, then its own
 * closing bars under the end card.
 */
import { BPM, BAR_S, VOICE_DIR } from './cut.mjs'
export { BPM, BAR_S, VOICE_DIR }

const vo = (id, beat = 0, gain = 1) => ({ file: `tools/cinematic-trailer/vo-v2/${id}.mp3`, beat, gain })

export const CUT = {
  shots: [
    { id: 'brawl', bars: 1.5, vo: [vo('n2', 0.5)] },
    { id: 'blazefight', bars: 1.5, skip: 10, flash: 0.08 },
    { id: 'neonboss', bars: 1, skip: 8, flash: 0.1 },
    { id: 'golem', bars: 1.5, skip: 4 },
    { id: 'rotor', bars: 1, flash: 0.08 },
    { id: 'challenge', bars: 1.5, flash: 0.1, vo: [vo('f2', 0.5)] },
    { id: 'shatter', bars: 1.5, skip: 3, flash: 0.12, vo: [vo('n4', 0)] },
    { id: 'vex', bars: 1, flash: 0.08 },
    { id: 'gmrise', bars: 2, skip: 6, vo: [{ line: 'vex_laugh_maniacal', beat: 1, gain: 0.7 }] },
    { id: 'prism', bars: 1, flash: 0.12, vo: [vo('f3', 1)] },
    { id: 'gmcore', bars: 0.5, whiteOut: 0.3 }
  ],
  endCard: { bars: 3, fadeBars: 1, vo: [vo('n6', 0)] },
  score: [{ fromBar: 4, bars: 14 }, { fromBar: 50, bars: 3 }],
  levels: { music: -23, sfx: -16, voice: -15, master: -14, duckDb: 7 }
}
