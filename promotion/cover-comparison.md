# Castle Boom covers: what was compared, what ships, what to test

31 December 2026. Tool: `tools/promotion/castle-covers.mjs` (`paint`, `shapes`, `cut`), title: `tools/brand/cover-logo.mjs`.

## The comparison

Four new scenes were staged in the game's own 3D, painted once in Gemini, and put beside their unpainted
stagings. Three AI reviewers scored all eight blind, at the size of a portal tile, 0 to 100.

| Scene | Painted | Unpainted |
|---|---|---|
| **King**: he screams as the ball comes at him, his crown flies off | **81.9** | 34.2 |
| Tower: it breaks and falls | 75.4 | 29.2 |
| **Clash**: gunner against king | 75.3 | 49.1 |
| Gunner: grinning over his cannon | 71.6 | 46.1 |

These scores are judgement, not measured clicks. After the comparison the king was repainted with the cannon that
fired and a breaking tower behind him, so the tile also says what the game is. That version was not scored again.

## What ships

- **King** (this folder): eleven sizes, 19 files. `-logo` has the title, always in the lower half and off the faces:
  CrazyGames lays its badges over the top left.
- **Clash** (`clash/`): the challenger for an A/B test. It has no 1080x1920 and no 512x384.

## What the web says

- A big face with a strong feeling, one clear action, few things in the picture, no small text:
  [Poki's thumbnail guide](https://developers.poki.com/guide/thumbnail), [Poki SDK: thumbnail](https://sdk.poki.com/thumbnail.html).
- A character's changed expression alone gave +9 % in one store test: [SplitMetrics, Mytona](https://splitmetrics.com/cases/mytona-app-icons-halloween-update).
- An angry face against game graphics, tested for a castle game: [ASOdesk, Towerlands](https://asodesk.com/blog/from-angry-guy-yelling-to-game-graphics-a-b-testing-of-the-towerlands-app-icon/).
- Steam capsules: [Steam Page Analyzer](https://www.steampageanalyzer.com/blog/steam-capsule-trends-data).
- **No source supports 20 % clicks on a tile.** The levels stated are low single digits.

## Experiments

Judge by clicks AND by playtime; at least 7 days; one change at a time. Poki tests several thumbnails side by side
([how](https://sdk.poki.com/ab-thumbnail-tests)). First: king against clash.

| Started | Days | Variant | Against | CTR variant / base | Conv. 1m | Playtime | D1 | Verdict |
|---|---|---|---|---|---|---|---|---|
| | | Clash | King | | | | | |
