// ─── What `game.json` says about Mega Droid on GameSnacks ───────────────────
//
// https://developers.google.com/gamesnacks/developer/config — the fields and
// their limits are checked by `pack.mjs`, which writes the file. Values that
// are listing copy (name, description, genres) live here, not in pack.mjs.
//
// Image sources are taken from the repo's promotion set and copied into the
// upload under `marketing/` (lowercase names, JPEG: no transparency).

const PROMO = 'src/assets/promotion'

export default {
  // 2–25 characters, unique on GameSnacks.
  name: 'Mega Droid',
  // ≤ 150 characters. The press kit's short description.
  description: 'Beam into robot-infested sectors as Flux, a pearl-white combat android. Blast machines, loot gear, upgrade circuits and copy boss weapons!',
  // From: Action, Adventure, Arcade, Board, Card, Casino, Educational, Music,
  // Puzzle, Racing, Role playing, Simulation, Sports, Strategy, Trivia, Word.
  genres: ['Action', 'Adventure'],
  // Any | Landscape | Portrait. The game plays in both and resizes live.
  orientation: 'Any',

  developer: {
    // 2–25 characters.
    name: 'HyperG8',
    // Square, no transparency, must include 512×512. The repo has no studio
    // logo yet, so `pack.mjs` renders a plain wordmark plate from `name` when
    // `logo` is null. Replace with a real studio logo before publishing.
    logo: null
  },

  marketing: {
    // 16:9, must include 1920×1080. Smaller optional sizes are derived.
    horizontalBanner: `${PROMO}/1920x1080-logo.jpg`,
    // 9:16, must include 1080×1920.
    verticalBanner: `${PROMO}/1080x1920-logo.jpg`,
    // Square, no transparency or shadows, must include 512×512.
    gameIcon: `${PROMO}/512x512.jpg`,
    // ≥ 3, 16:9 at ≥ 1920×1080 (or 9:16 at ≥ 1080×1920). Real gameplay.
    screenshots: [
      `${PROMO}/screens/02-brawl.jpg`,
      `${PROMO}/screens/04-glacier-run.jpg`,
      `${PROMO}/screens/12-blaze-master.jpg`,
      `${PROMO}/screens/14-neon-master.jpg`,
      `${PROMO}/screens/09-weapon-capsule.jpg`
    ]
  }
}
