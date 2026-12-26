/**
 * The 15-second Shorts pack (`shorts15.mjs`): eight cuts of ≤ 15 s for
 * TikTok, YouTube Shorts and Reels, from the long takes of `cut-takes15.mjs`.
 *
 * Every cut is 8.5 bars of the 140 BPM score = 14.57 s: 6.75 bars of shots,
 * then 1.75 bars of end card (the big logo and the CrazyGames plate).
 * Research (Dec 2026, short-form reach): the scroll is stopped in the first
 * 1–2 s, so every cut opens ON its action with a hook caption already up
 * (no logo, no wind-up); a pattern break near the middle (a second caption,
 * a cut to a new colour); payoff-first or fail/curiosity hooks; a comment
 * prompt where it fits; and an ending that loops back into a loud first frame.
 *
 * A shot: `id` (the take), `at` (s into the take), `bars`, `flash` (a white
 * flash, a boom and a punch-in on the cut), `whiteOut`, `vo` (lines),
 * `voice` (mix the take's own spoken lines: the story films).
 * A caption: `lines` (first line big; `*` = cyan), `from`/`to` (s), `y`
 * (centre, share of the height; 0.15–0.7 stays clear of every app's own
 * interface), `edge` (the neon), `size`.
 */
import { BAR_S } from './cut.mjs'
export { BAR_S }

const nv = (id, beat = 0, gain = 1) => ({ file: `tools/cinematic-trailer/vo-v2/${id}.mp3`, beat, gain })
const LV = { music: -21, sfx: -16, voice: -14, master: -14, duckDb: 8 }
const RED = '#ff3b4a'
const CARD = { bars: 1.75 }
const B = BAR_S
// The score: 6.75 bars of a body, then the closing bars (its last 1.75, decaying).
const score = (fromBar) => [{ fromBar, bars: 6.75 }, { fromBar: 50.75, bars: 1.75 }]

/** The end card's plate (under the logo, inside every app's safe area). */
export const CTA = { lines: ['▶ PLAY FREE ON CRAZYGAMES', '*Search “Mega Droid”'], y: 0.715, width: 0.88, size: 1 }

export const VARIANTS = [
  // ── 1. Payoff first: a boss blows apart and its weapon lands on your arm.
  {
    key: 'A', slug: 'steal-his-weapon',
    score: score(4), levels: LV,
    shots: [
      { id: 'shatter', at: 0.6, bars: 1.5, vo: [nv('n4', 0.5)] },
      { id: 'shatter', at: 3.3, bars: 1, flash: 0.08 },
      { id: 's-iceLance', at: 0.1, bars: 1, flash: 0.08 },
      { id: 's-flameWave', at: 0.9, bars: 1, flash: 0.08 },
      { id: 's-thunderArc', at: 0.1, bars: 1, flash: 0.08 },
      { id: 'gm-kill', at: 2.2, bars: 1.25, flash: 0.1, whiteOut: 0.3 }
    ],
    captions: [
      { lines: ['BEAT A BOSS…'], from: 0, to: 1.3 * B, y: 0.18 },
      { lines: ['…STEAL HIS WEAPON 😈'], from: 1.3 * B, to: 2.5 * B, y: 0.18 },
      { lines: ['USE IT ON HIS FRIENDS'], from: 2.5 * B, to: 4.5 * B, y: 0.18 }
    ],
    endCard: CARD
  },

  // ── 2. Boss rush: nine bosses in nine cuts, one per 3 beats.
  {
    key: 'B', slug: 'boss-rush',
    score: score(20), levels: LV,
    shots: [
      { id: 'b-blaze', at: 0.7, bars: 0.75, vo: [nv('n2', 0.25)] },
      { id: 'b-neon', at: 0.8, bars: 0.75, flash: 0.07 },
      { id: 'b-rotor', at: 0.8, bars: 0.75, flash: 0.07 },
      { id: 'b-volt', at: 0.8, bars: 0.75, flash: 0.07 },
      { id: 'm-volt', at: 0.6, bars: 0.75, flash: 0.07 },
      { id: 'f-icegolem', at: 0.6, bars: 0.75, flash: 0.07 },
      { id: 'x-vex', at: 0.1, bars: 0.75, flash: 0.07 },
      { id: 'gm-head', at: 1.6, bars: 0.75, flash: 0.07 },
      { id: 'gmrise', at: 4.4, bars: 0.75, flash: 0.1, whiteOut: 0.25 }
    ],
    captions: [
      { lines: ['10 GIANT BOSSES'], from: 0, to: 2.25 * B, y: 0.18 },
      { lines: ['1 TINY DROID 🤖'], from: 2.25 * B, to: 4.5 * B, y: 0.18 },
      { lines: ['WHICH ONE IS HARDEST? 👇'], from: 4.5 * B, to: 6.75 * B, y: 0.18, edge: '#5ff3ff' }
    ],
    endCard: CARD
  },

  // ── 3. Disbelief: the prettiest shots under "this is a browser game?!".
  {
    key: 'C', slug: 'browser-game',
    score: score(12), levels: LV,
    shots: [
      { id: 'r-volt-20', at: 0, bars: 1.25, vo: [nv('f1', 1)] },
      { id: 'w-duel', at: 2.15, bars: 1.5, flash: 0.08 },
      { id: 'gm-arms', at: 0.4, bars: 1, flash: 0.08 },
      { id: 's-flameWave', at: 0.9, bars: 1, flash: 0.08 },
      { id: 'b-neon', at: 0.8, bars: 1, flash: 0.08 },
      { id: 'gm-kill', at: 2.6, bars: 1, flash: 0.1, whiteOut: 0.3 }
    ],
    captions: [
      { lines: ['THIS RUNS IN YOUR', 'BROWSER?! 🤯'], from: 0, to: 2.75 * B, y: 0.19 },
      { lines: ['NO DOWNLOAD', '*FREE • PC & PHONE'], from: 3.75 * B, to: 6.75 * B, y: 0.19 }
    ],
    endCard: CARD
  },

  // ── 4. Satisfying: charge shots into packs, a golem burst, the core.
  {
    key: 'D', slug: 'charge-shot',
    score: score(28), levels: LV,
    shots: [
      { id: 'overload', at: 0.2, bars: 1.5 },
      { id: 'g-crane', at: 1.7, bars: 1.25, flash: 0.08, vo: [nv('f2', 1)] },
      { id: 'b-gale', at: 0.8, bars: 1, flash: 0.08 },
      { id: 'm-tide', at: 0.8, bars: 1, flash: 0.08 },
      { id: 'gm-kill', at: 0.9, bars: 2, flash: 0.1, whiteOut: 0.35 }
    ],
    captions: [
      { lines: ['WAIT FOR THE', 'CHARGE SHOT… 💥'], from: 0, to: 1.5 * B, y: 0.19 },
      { lines: ['KRANCK!'], from: 0.75, to: 1.6, y: 0.42, size: 1.5, tilt: -6, edge: '#ff8a1f' },
      { lines: ['FULL CHARGE = CRIT'], from: 3.75 * B, to: 4.75 * B, y: 0.19 },
      { lines: ['SO SATISFYING 😮‍💨'], from: 4.75 * B, to: 6.75 * B, y: 0.19 }
    ],
    endCard: CARD
  },

  // ── 5. Comment bait: four weapons, four elements, pick one.
  {
    key: 'E', slug: 'pick-your-weapon',
    score: score(36), levels: LV,
    shots: [
      { id: 's-flameWave', at: 0.1, bars: 1.5 },
      { id: 's-iceLance', at: 0.1, bars: 1.5, flash: 0.08 },
      { id: 's-thunderArc', at: 0.1, bars: 1.5, flash: 0.08 },
      { id: 's-galeGuard', at: 0.1, bars: 1, flash: 0.08 },
      { id: 'gm-kill', at: 2.2, bars: 1.25, flash: 0.1, whiteOut: 0.3 }
    ],
    captions: [
      { lines: ['STEAL ONE WEAPON.', '*WHICH ONE? 👇'], from: 0, to: 1.5 * B, y: 0.19 },
      { lines: ['🔥 FIRE'], from: 0.15, to: 1.5 * B, y: 0.62, size: 1.3, edge: '#ff6a1f' },
      { lines: ['❄️ ICE'], from: 1.5 * B, to: 3 * B, y: 0.62, size: 1.3, edge: '#7fe8ff' },
      { lines: ['⚡ LIGHTNING'], from: 3 * B, to: 4.5 * B, y: 0.62, size: 1.3, edge: '#ffe600' },
      { lines: ['🌪️ WIND'], from: 4.5 * B, to: 5.5 * B, y: 0.62, size: 1.3, edge: '#7dff8a' },
      { lines: ['COMMENT YOUR PICK 👇'], from: 3 * B, to: 6.75 * B, y: 0.19, edge: '#5ff3ff' }
    ],
    endCard: CARD
  },

  // ── 6. Story: the intro film. Gauss revives Flux and freezes herself.
  {
    key: 'F', slug: 'story-intro',
    score: score(0), levels: { ...LV, music: -23 },
    shots: [
      // The Red Signal: Blaze's cut-in, the hacked Master's red eyes.
      { id: 'intro', at: 8.3, bars: 0.75, voice: true },
      // Flux, switched off in his capsule; his eyes light.
      { id: 'intro', at: 13.2, bars: 1, flash: 0.08, voice: true },
      // Gauss pulls the lever: the revive bolts.
      { id: 'intro', at: 17.3, bars: 1, voice: true },
      // Safe mode: she steps into the other capsule and freezes.
      { id: 'intro', at: 20.0, bars: 1.5, voice: true },
      // Wake-up, first person: Pip and Atlas's hologram of the city, under
      // Atlas's caption "Core online. Good morning, Flux." (its line, said here).
      { id: 'intro', at: 34.0, bars: 1, flash: 0.08, vo: [{ line: 'story_atlas_goodMorning', beat: 0 }] },
      // The street: the slide, the charge shot, the shield.
      { id: 'intro', at: 51.0, bars: 1.5, flash: 0.08, voice: true }
    ],
    captions: [
      { lines: ['A RED SIGNAL HACKED', 'EVERY ROBOT IN THE CITY…'], from: 0, to: 0.75 * B, y: 0.19, edge: RED },
      { lines: ['…EXCEPT ONE 🤖'], from: 0.75 * B, to: 2.75 * B, y: 0.19 },
      { lines: ['SHE SAVED HIM…', '*THEN FROZE HERSELF 🥶'], from: 2.75 * B, to: 4.25 * B, y: 0.19, edge: '#7fe8ff' },
      { lines: ['NOW IT’S HIS TURN ⚡'], from: 5.25 * B, to: 6.75 * B, y: 0.19 }
    ],
    endCard: CARD
  },

  // ── 7. Spoiler: Vex falls, and the final boss is every boss at once.
  {
    key: 'G', slug: 'spoiler-final-boss',
    score: score(40), levels: LV,
    shots: [
      { id: 'x-vex', at: 0.1, bars: 1.5 },
      { id: 'gmrise', at: 0.4, bars: 2.5, flash: 0.1, vo: [{ line: 'vex_laugh_maniacal', beat: 1, gain: 0.8 }] },
      { id: 'gm-head', at: 1.5, bars: 1, flash: 0.08, vo: [nv('f3', 0.5)] },
      { id: 'gm-kill', at: 1.35, bars: 1.75, flash: 0.1, whiteOut: 0.35 }
    ],
    captions: [
      { lines: ['⚠️ SPOILER ⚠️', 'YOU BEAT DR. VEX…'], from: 0, to: 1.5 * B, y: 0.19, edge: RED },
      { lines: ['…THEN ALL 10 BOSSES', '*BECOME ONE 😱'], from: 1.5 * B, to: 4 * B, y: 0.19, edge: RED },
      { lines: ['THE GRAND MASTER'], from: 4 * B, to: 6.75 * B, y: 0.19, edge: RED }
    ],
    endCard: CARD
  },

  // ── 8. Spoiler: the ending. The core breaks, the city wakes, Gauss thaws.
  {
    key: 'H', slug: 'spoiler-ending',
    score: score(44), levels: { ...LV, music: -22 },
    shots: [
      // The last charge shot into the Grand Master's core, to white.
      { id: 'gm-kill', at: 2.2, bars: 1.25, whiteOut: 0.35 },
      // The white ring rolls out; the relays come home in their colours.
      { id: 'ending', at: 9.4, bars: 1.25, flash: 0.12 },
      // In the lab the ice lets go of Gauss's capsule (Pip: the thaw).
      { id: 'ending', at: 17.6, bars: 1.75, flash: 0.08, voice: ['ending.thaw'] },
      // She steps out: "Flux… you did it."
      { id: 'ending', at: 26.4, bars: 2.5, voice: ['ending.gauss'] }
    ],
    captions: [
      { lines: ['⚠️ ENDING SPOILER ⚠️', '*SKIP IF YOU HAVEN’T WON'], from: 0, to: 1.25 * B, y: 0.19, edge: RED },
      { lines: ['THE CITY IS FREE…'], from: 1.25 * B, to: 2.5 * B, y: 0.19 },
      { lines: ['…AND SHE WAKES UP 🥹'], from: 2.5 * B, to: 4.25 * B, y: 0.19, edge: '#7fe8ff' }
    ],
    endCard: CARD
  }
]
