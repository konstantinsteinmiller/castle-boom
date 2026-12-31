# Castle Boom

A casual **castle-breaking** game for the web. You stand on a small fort behind
an iron gun, fire a volley in quick succession at an enemy castle across the
river, and watch it come down: every storey is a timber frame with bricks round
it, and what nothing holds up falls. Between your turns the gunners and the
fire and ice mages still on its walls shoot back, and your small guns shoot
their shots out of the air. Three difficulty levels.
Coins from every battle go into the workshop; the next castle is always bigger.

Built with Vue 3 + TypeScript + three.js, on the shell of an earlier robot shooter (UI kit,
saves, portals, ads, languages, audio).

## Quick start

```bash
pnpm install
pnpm dev          # check that the tab's title says "Castle Boom"
pnpm test         # unit and integration tests, and whole battles without a picture
pnpm type-check
pnpm build        # type-check + production build
pnpm build:crazy-web | build:playgama | build:poki | build:gamepix | …
```

The game starts right in a battle. There is no menu.

- `dev/stage.html`: every character with every one of its moves.
- `dev/battle.html?n=3&tier=weak`: any castle, on any tier.
- `?tier=weak|medium|strong` pins how much is drawn, in the game too. `weak` also has
  smaller castles, big bricks and thin figures (`node tools/lean-cast/make.mjs` makes
  those anew when a figure has changed). `dev/battle.html?...&small=0|1` picks the
  castle's size on its own, `&bricks=fine` the former bricks and figures.
- On localhost (nowhere else) the game shows its frame rate, triangles and draw calls;
  a click on them lists what they are made of, and how much of it nobody sees.
- `VITE_APP_SHADOWS=true` (in `.env` too): the sun throws shadows, on strong devices only.
  `?shadows=on|off` shows either.
- `VITE_APP_NEW_CASTLE_MODELS=true` (in `.env`, which is not in git): castles of hewn
  stone, oak and iron in the style of the figures (`src/game/battle/kitPainted.ts`).
  Anything else: the plain one-coloured blocks. `?castles=painted|plain` shows either.
- `VITE_APP_RETURN_TO_SENDER=true` (in `.env` too): the first shot of an enemy turn can
  be struck back (`src/game/battle/rally.ts`). Anything else: the game without it.
  `?return=on|off` shows either.
- `VITE_APP_RIP_OUT=true` (in `.env` too): after the enemy's last shot a harpoon tears a
  weak tower down (`src/game/battle/harpoon.ts`). `?rip=on|off` shows either.
- `VITE_APP_COMEDY_CUTSCENES=true` (in `.env` too): the king's speech bubble before a castle,
  and the gunner's after it (`src/game/battle/gags.ts`). `?comedy=on|off` shows either.
- `pnpm sfx:lab`: listen to three versions of each piece of music and five of each
  effect, choose, and put the choice into the game (`pnpm sfx:install` does it
  without the page).
- `pnpm music:render`, `pnpm sfx:render [cue …]`: make them again after a change to
  `tools/music/songs` or `tools/sound-lab/designs.mjs`. The sampled instruments
  stay outside the repo (`tools/music/lib/paths.mjs`).
- `node tools/loader-figures/export.mjs`: the loading mini-game's figures, after a change to the cast.

## Where things are

| Path | What |
| --- | --- |
| `src/game/battle` | the battle: structure (what holds, what falls), walls and bricks, shots, camera, cast, marks, input |
| `src/game/data` | castles, upgrades, pay |
| `src/game/state` | the saved progress, the lessons |
| `src/game/flow.ts` | battle → results → workshop → next battle, the ad break, leaderboards |
| `src/game/engine` | renderer, the one loop, device tiers, keys |
| `src/game/audio` | the two looped pieces, the effects (recordings, with code-made stand-ins until they have loaded) |
| `src/components/battle`, `hud`, `modals` | the Vue interface |
| `src/assets/css/_kit.sass`, `src/assets/guild`, `src/assets/icons` | its painted look: Battlecross's gold-rimmed enamel, navy and ivory, and every icon as a painting |
| `tools/art-desk/ui-kit.mjs`, `tools/ui-kit/cut.py`, `tools/brand/logo.mjs` | paint, cut and assemble icons, loading picture and logo |
| `tools/font/build_world.py` | the font's Asian and Arabic letters, only those our texts use |
| `tools/music`, `tools/sound-lab` | the music as scores, the effects as layered recordings, the page to choose |
| `src/platforms`, `src/utils/save`, `src/use/useAds*` | portal SDKs, saves, ads |
| `tools/sculpt`, `art-3d/sculpt` | the characters' Blender sculpts and their export |

## Docs

- [`GDD.md`](./GDD.md): the design, and what every mark on the screen means.
- [`game-implementation-plan.md`](./game-implementation-plan.md): what is done, what is next.
- [`description.md`](./description.md): the store texts: short and long description, how to play, controls.
- [`art-style.md`](./art-style.md): how it must look.
- [`PERF-LEDGER.md`](./PERF-LEDGER.md): measured performance changes (the older ones from the game the shell comes from).

## License

See [`LICENSE`](./LICENSE).
