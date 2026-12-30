# Castle Boom: plan and where we are

The place to go on from when a session ends. Design: [`GDD.md`](./GDD.md).

## Done

- [x] **Phase 1, concept.** GDD, this plan.
- [x] **Phase 2, core game.**
  - The old robot shooter's levels, cast, missions, voices and tests are out; its shell stays
    (interface kit, options, saves, portals, ads, languages, audio, loader).
  - Castle that is fully destroyed: frames, load, falling pieces, bricks.
  - Volley of five, camera flights, slow motion, the last collapse.
  - Cast sculpted in Blender (`tools/sculpt`, `art-3d/sculpt`): gunner,
    cannoneer, mage, king, with whole-body idle, attack, panic and fall moves.
  - Enemy turn, marks, shooting shots down.
  - Coins, workshop, stars, results, wordless lessons, leaderboard score (fame).
  - Loader with its mini-game, recast; own logo, icons, 39 languages.
  - Tests: whole battles without a picture, balance, geometry without z-fighting.
- [x] **Second round.** Small guns that meet each shot, fire and ice magic, twelve
  drawn castles with rooms inside and iron-bound feet, the growing fort, three
  difficulty levels, bigger casts, the loader game's hands and hits, weak phones
  (`PERF-LEDGER.md`).

## Next (ask before each)

- [x] **Phase 3, assets.** Icons, interface and logo are painted. Music and effects are made
  (`tools/music`, `tools/sound-lab`); the final choice is the owner's, in `pnpm sfx:lab`.
- [ ] **Phase 4, saves.** The save layer came with the shell and is tested; still to prove in
  each portal's own preview.
- [ ] **Phase 5, portals.** Before any upload:
  - every portal id in `.env.*` still belongs to the earlier game; Poki's and Playgama's
    are emptied in their deploy settings;
  - own leaderboard Worker and database (`worker/`), then its address in `.env`;
    until then the board is the made-up one (`scripts/leaderboard-seed.mjs`).
- [ ] **Phase 6, ads.** Placements are wired; check them with the playbook.
- [ ] **Phase 7, release.** Store pictures, trailer. `tools/promotion`, `preview-video`
  and `voice` still film and voice the earlier game.
- [ ] **Phase 8, coming back.** Daily castle, skins for the gun, boss castles.

## Worth knowing

- `src/game/battle/mode.ts` is the battle; everything moves in `render`.
- The paper model in `tests/battle/play.ts` is fast but kinder than the game:
  judge balance by `career.test.ts`.
- Still here from the earlier game: its preview, promotion and voice tools.
