# preview-video: gameplay clips, generated rather than filmed

```bash
pnpm preview:video --formats preview       # a win and a loss, portrait and landscape, 10 s
```

`record.mjs` and `lib/` are the `gameplay-video-pipeline` skill's recorder,
copied verbatim (one local change, in `lib/server.mjs`: the readiness ping asks
for `/@vite/client` and the title check waits up to four minutes, because the
dev server holds its first page request until the cold dependency pre-bundle is
done). `CONTRACT.md` is their contract. `preview.config.mjs` and `scenarios/*`
are the game's half.

**The scenarios still stage the earlier game** and have to be written anew for
Castle Boom before the first clip. Output is gitignored: `preview-videos/`.

## Traps met here

| symptom | cause | fix |
|---|---|---|
| "dev server never answered" with Vite ready in 2 s | the first page request waits for the cold pre-bundle | ping `/@vite/client`; long title-check timeout |
| a second recorder run tries to start its own server | the reuse ping timed out while the server was busy | make.mjs passes `--url … --no-serve` |
| a stale Vite still holds 2091 after a crash | Windows `netstat` prints `ABHÖREN`, not `LISTENING`, so `grep LISTEN` saw nothing | look up the port's PID, kill it by tree |
| the rail cart rides off without Flux | setting `rail.s` moves the cart, not Flux, and the ride resets past 3 m | `rail.place(s)`, then teleport Flux onto the deck |
| a Master's kill never lands | crossing half health starts its phase-2 roar | push it into phase 2 off camera first |
| the exit drone shot ends before the lift-off | the walk to the drone varies with the spot | start the take on `exit.time ≥ plan.tHop − 0.5` |
| `--shots a,b` loses `b` | the worker-budget wrapper splits on commas | `--shots a+b` |
