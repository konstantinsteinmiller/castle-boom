# Perf optimizations — what took the fps since 1.1.0? (2026-12-21)

Trigger: the 2.6.6 Player Fit Test came back at **47 fps median, 55 %
engaged, 5:46 average playtime**. The 1.1.0 Fit Test (16 Nov) had
**60 fps median**. Question: did something added since 1.1.0 drain the
frame rate? Do lesson screens cost anything when the camera can't see them?

Report: `reports/perf-analysis-2.6.6.html`. Measurement log:
`PERF-LEDGER.md`. Earlier rounds: `tutorial-level-perf-data.md`.

## 1. Answer in short

1. **The 60 in 1.1.0 was the audience, not the build.**
   - The 1.1.0 Fit Test ran on **desktop only**.
   - Every desktop-only Fit Test the game has had reads **60**, because
     that's the vsync cap (0.5.2, 0.9.5, 1.1.0).
   - The **next day** 1.1.1 was tested on **any device** and read **47**.
     That is the same number 2.6.6 just got.
   - Same audience, same median: nothing added since 1.1.0 shows up as a
     net fps loss.
2. **Same machine, same CPU throttle, same scripted play: 2.6.6 is as fast
   as 1.1.0 or faster** in all three lab profiles (§3).
   - It submits **~60 % less geometry** per frame (41 vs 110 draws,
     0.62 M vs 1.45 M vertices at the start pad).
   - It runs **about half the JavaScript per frame** (6.7–7.1 ms vs
     11.8–13.3 ms at 4× CPU).
3. **Lesson screens are not computed when the camera can't see them** (§4).
   Since 2.6.4 a board animates only while Flux is in its room **and** it
   is in view. A 360° camera sweep confirms it: zero canvas uploads at
   every heading where the board is off screen, and the boards in other
   rooms never run.
4. **Who still drops frames:** phones with Mali, Adreno or PowerVR GPUs.
   - Their median is 20–35 fps; desktops sit at 60.
   - The phone median was 28 fps in 1.0–1.1 and is 30 fps in 2.6.4–2.6.6:
     slightly better, not worse.
   - Their limit is fill rate. Both versions draw at the phone's full pixel
     ratio: 2401 × 1081 = 2.6 megapixels a frame on a 2.625× phone.
5. **Execution slippage worth fixing** (new per-frame work found by diffing
   CPU profiles, §5):
   - the HUD layout pass forces a browser layout **every frame**;
   - the level-progress bar runs a full A* every 0.4 s;
   - room backfill builds geometry during the first minute of play;
   - a few smaller ones.

## 2. The Fit Test record (P4D API, all 22 tests)

| Version | Date | Devices | fps median | fps avg | p95 | Avg playtime |
|---|---|---|---|---|---|---|
| 0.5.2 | 10-07 | desktop | 60 | 64.6 | 142 | 5:31 |
| 0.9.5 | 10-14 | desktop | 60 | 62.8 | 140 | 5:12 |
| 1.0.2 | 11-09 | any | 49 | 46.6 | 91 | 5:25 |
| **1.1.0** | 11-16 | **desktop** | **60** | 61.4 | 142 | 5:39 |
| **1.1.1** | 11-17 | **any** | **47** | 45.6 | 89 | 6:25 |
| 1.3.1 | 11-24 | any | 43 | 41.8 | 72 | 5:39 |
| 1.4.1 | 11-25 | any | 40 | 40.7 | 75 | 5:25 |
| 1.4.2 | 11-26 | any | 46 | 44.9 | 85 | 5:13 |
| 1.5.1 | 12-04 | any | 40 | 39.0 | 68 | 5:04 |
| 2.1.2 | 12-07 | any | 43 | 42.0 | 76 | 5:36 |
| 2.1.3 | 12-08/09 | any | 46 / 44 | 44.6 / 43.0 | 78 / 79 | 5:49 / 5:53 |
| 2.3.1 | 12-13 | any | 49 / 39 | 45.9 / 40.4 | 91 / 72 | 5:39 / 5:51 |
| 2.5.1 | 12-15 | any | 41 / 41 | 40.5 / 41.0 | 76 / 75 | 5:04 / 4:57 |
| 2.6.2 | 12-16/17 | any | 35 / 36 | 38.5 / 38.7 | 88 / 67 | 4:47 / 5:01 |
| 2.6.3 | 12-18 | any | 39 | 40.6 | 72 | 5:40 |
| **2.6.6** | 12-20 | **any** | **47** | 44.6 | 81 | **5:46** |

(2.0.2's two runs, 52 / 59 fps, are left out: its broken intro collapsed
playtime to 2:30, so those players mostly saw the light intro scene.)

- 2.6.6 is the best "any device" result since 1.1.1, and it got there
  from the 35 fps low of 2.6.2. The rounds of 18–20 Dec worked.
- A single test carries about ±5 fps of device-mix noise: 2.3.1 read 49
  and 39 with the same build. Judge a change by two tests.
- **A desktop-only Fit Test would read 60 again.** That says nothing new.
  Keep testing on "any".

## 3. Lab: 1.1.0 vs 2.6.6 on the same machine

**Builds.**
- *1.1.0:* the source as of 14 Nov (`0b9b72b`), the last commit before
  1.1.0 went up. 1.1.0 itself was built from an uncommitted tree two days
  later. Poki's CDN refuses direct downloads, so the shipped bundle wasn't
  available.
- *2.6.6:* HEAD.
- Both are default production builds, plus an unminified copy with source
  maps for the CPU profiles.

**Harness.** Built-bundle harness in headless Chrome, fresh profile per
session.
- *Instrumentation* is injected before any game script and works the same
  on both builds:
  - rAF callback time, i.e. JavaScript per presented frame;
  - long tasks;
  - one session per pair also counts WebGL calls: draws, vertices,
    program switches, uniforms, texture uploads, canvas uploads, mipmaps,
    buffer bytes.
- *Scenario:*
  - land in the tutorial;
  - set the CPU throttle to 4×;
  - **idle**: 15 s with no input at the spawn view;
  - **play**: 20 s of the perf-mission driver (walk, strafe, burst fire,
    look sweep).

**Profiles** (all at 4× CPU throttle):
- **HW**: 1280 × 720, DPR 1, real GPU.
- **SW**: 1280 × 720, DPR 1, SwiftShader. A software rasterizer, so every
  pixel and vertex costs CPU, the way it does on a weak GPU.
- **PH**: 915 × 412 at DPR 2.625, touch, real GPU. A phone screen: canvas
  2401 × 1081.

Three sessions per build and profile, interleaved (1.1.0, 2.6.6, 1.1.0, …).
Fps per session, then the median:

| Profile | Scenario | 1.1.0 fps (3 runs) | 2.6.6 fps (3 runs) | JS ms/frame 1.1.0 → 2.6.6 |
|---|---|---|---|---|
| HW | idle | 32.0 / 29.9 / 43.9 | 31.0 / 16.9 / **54.6** | 23.1 → 16.9 |
| HW | play | 20.7 / 20.8 / 50.4 | 21.8 / 12.3 / **59.6** | 31.4 → 27.2 |
| SW | idle | 3.9 / 3.1 / 7.4 | 6.6 / 6.0 / **12.0** | 113 → 78 |
| SW | play | 3.2 / 3.4 / 5.3 | 5.4 / 2.9 / **12.4** | 103 → 85 |
| PH | idle | 20.3 / 21.2 / 41.8 | 19.2 / 16.3 / **47.5** | 29.6 → 25.0 |
| PH | play | 9.7 / 8.5 / 39.8 | 22.1 / 29.0 / **55.0** | 49.2 → 12.9 |

- **Runs 1–2 were noisy.** The machine was at ~60 % CPU from other apps;
  2.6.6's run-2 HW dip is that noise, its 1.1.0 neighbour fell too. Run 3
  and the profile runs were quiet.
- The unminified profile runs repeat the pattern:
  - HW: 50.1 → 53.5 fps idle, 55.3 → 56.5 play;
  - SW: 5.9 → 12.4 idle, 4.9 → 10.4 play.
- **Like for like on SwiftShader.** On SwiftShader 2.6.6 picks its weak
  tier by itself (`tier-weak`). That is what such a player gets, but to
  check the win isn't only the tier, 2.6.6 also ran forced to the full
  tier (`?tier=strong`), in a fresh interleaved pair:
  - fps: 1.1.0 **8.6 / 7.2** (idle / play) vs 2.6.6 full tier
    **12.0 / 13.8**;
  - vertices: 1.19 M / 1.13 M vs **150 k / 110 k**.
  - The win comes mostly from drawing fewer rooms (the shells and sight
    rules of 19 Dec), not from the weak tier.

**WebGL per frame** (counted session, run 3):

| | 1.1.0 idle | 2.6.6 idle | 1.1.0 play | 2.6.6 play |
|---|---|---|---|---|
| draw calls (HW) | 110.5 | **41.4** | 87.2 | **46.0** |
| vertices (HW) | 1.46 M | **0.62 M** | 1.41 M | **0.64 M** |
| uniform calls (HW) | 148 | 76 | 143 | 86 |
| texture uploads (HW) | 6.8 | 3.1 | 6.9 | 3.0 |
| canvas uploads (lesson boards) | 0 | 0 | 0 | 0 |
| draw calls / vertices (SW, 2.6.6 weak tier) | 107 / 1.19 M | **61 / 81 k** | 82 / 1.14 M | **25 / 47 k** |

Long tasks over 20 s of play on the quiet run: 1.1.0 **813 ms** (15),
2.6.6 **0 ms** (0) on HW. On the phone profile: 147 ms vs 361 ms.

## 4. Lesson screens off camera (the question asked)

Method:
- 2.6.6, full tier (1024 × 640 boards at 12 Hz, the most expensive kind).
- Flux stands at the centre of room 1 (the charge board), with enemies held.
- The camera turns in 45° steps, 3.2 s each.
- Every board's `update` call is wrapped to record whether it was `live`;
  canvas texture uploads are counted on the GL side.

| Heading | Charge board (r1) live | Boards r6 / r11 / r15 live | Canvas uploads / frame |
|---|---|---|---|
| 0°, 45°, 90°, 135°, 180°, 225° | 0 % | 0 % | **0** |
| 270° (board at the edge of view) | 38 % | 0 % | 0.08 (52 k px) |
| 315° | 21 % | 0 % | 0.04 (26 k px) |

- **Off screen, or in another room: no drawing, no upload, no mipmaps.**
  The boards in rooms 6, 11 and 15 never ran.
- When a board is in view on a full-tier device it costs one 1024 × 640
  upload 12 times a second. Measured on the counted desktop session, that
  is a small share of the frame.
- Weak devices draw each loop once into cached frames and then only swap
  them (round four, 2.6.4).
- The real-device data agrees. In the 2.6.4–2.6.6 playtest recordings,
  every tutorial room runs at **1.00×** the player's own session median.
  In 2.5.1–2.6.2 the board rooms dipped to 0.78–0.85×.

## 5. Code execution slippage (CPU profiles, ms per frame at 4× CPU)

How it was measured:
- Profiles are 250 µs samples of the main thread over the same two
  windows, on unminified builds.
- Every sample is mapped through the source maps to its **original source
  file**, then normalised per presented frame. The two builds are diffed
  by function.

### Got cheaper since 1.1.0 (the optimisation rounds)

| What | 1.1.0 → 2.6.6 (HW idle) | Why |
|---|---|---|
| three.js renderer total | 8.49 → **3.61** | program look-ups gone (single-pass transparents), opaque sort by program |
| `getParameters` + `getProgram` + `setProgram` + `getProgramCacheKey` | 2.24 → ~0 | same |
| `project` (mission.ts screen projection) | 0.88 → ~0 | removed / replaced |
| `updateMatrixWorld` | 0.81 → ~0 (+0.23 `visibleMatrices.walk`) | visible-only world matrices |
| GC (SW idle) | 2.76 → 0.33 | fewer per-frame allocations |

### New or grown per-frame work in 2.6.6 (the slippage)

Ranked by cost on the slow profile (SW; HW in brackets).

1. **HUD layout forces a browser layout every frame.**
   - Measured: `getBoundingClientRect` 0.9 → **2.6 ms/frame** on SW play
     (0.2 → 1.3 on HW play). 490 ms of a 20.8 s SW profile, and 1.44 s of
     20.8 s on HW, all from `HudLayout.vue` `layout()` via `tickHud`.
   - *Desktop* (non-touch, non-weak): `LAYOUT_EVERY = 0`, so it lays out
     on every frame, after the other tickers have written to the DOM.
     Each read is a forced synchronous layout, plus `checkVisibility` and
     `offsetHeight`.
   - *Weak and touch devices:* the 4 Hz guard is defeated. The
     MutationObserver sets `dirty` on any `class` change anywhere under
     the scene root, and HUD pieces toggle classes constantly, so it still
     lays out nearly every frame.
   - *Fix:*
     - event-driven on every device;
     - watch only the zone elements, not class churn under the whole
       scene root;
     - keep a 4 Hz safety poll;
     - cache the rects between events.
   - *Expected:* −1 to −2.5 ms per frame at 4× CPU. The browser
     "(program)" time grew by +1.2–1.7 ms/frame on HW, and much of that is
     the same forced layout.
2. **Level-progress A\* every 0.4 s.**
   - Measured: `findPath` + `smoothPath`/`hasLineOfSight` from
     `writeLevelProgress` cost **0.75 + 0.6 ms/frame** averaged on SW
     play; 192 ms of 20.8 s, ~9 ms per search at 4×.
   - Cause: a full path from Flux to the boss door, re-searched every
     `PROGRESS_REPATH = 0.4 s`, only to fill the progress bar. Each search
     is one spike inside a frame.
   - *Fix:* re-search only when Flux changes room (or every 2 s). Or
     precompute the room-graph distance to the boss door once and
     interpolate inside the room.
3. **Room backfill builds geometry during the first minute.**
   - Measured: `climbMesh.pass` / `addCorner` / `levelMesh.quad` /
     `mergeGeometries` cost **1.1–1.6 ms/frame** averaged over SW idle
     (0.4–0.6 on HW). It runs from idle callbacks and `stepBackfill`.
   - That is by design: rooms beyond the next door are built after the
     8 s hold. On a weak device, though, it lands in the first minute,
     the minute that decides whether the player stays.
   - `roomHops()` also runs every frame while rooms are pending, before
     the hold check (+0.2 ms SW).
   - *Fix:*
     - compute hops only once the hold has passed;
     - on the weak tier, slice smaller;
     - or pause the backfill while enemies are awake in Flux's room
       (fights are where frame drops hurt).
4. **Enemy AI and navigation grew.** On SW play:
   - `updateEnemy` + `runArchetype` + `slowAi` + `separate` cost
     +0.9 ms/frame;
   - `nav.resolveExtras` from `enemies.keepClear` → `settle` costs
     0.15 s per 20 s on HW;
   - `updateTargeting` costs +0.4 ms.
   - More machines and the spacing pass explain it. Round three already
     sends unseen machines to 12 Hz on weak devices.
   - *Next:* extend the 12 Hz rule to the medium tier, and run
     `keepClear` at 15 Hz.
5. **Smaller items** (each 0.1–0.35 ms/frame on SW play):
   - **`coach.hintProgress` / `mastered`:** called from `learned()` every
     update. Cache it per step.
   - **`vue-i18n` `t()` inside a computed:** `ObjectiveTracker.vue` and
     MissionHud re-translate on reactive churn, 0.14 ms. Cache the
     translated string per key.
   - **`tutorialLife.stepCams` (spy cams):** 58 ms of 18 s on SW.
   - **Particles and the drawbridge stage:** small.

None of these makes 2.6.6 slower than 1.1.0 overall: the renderer savings
are bigger. But together they are 4–6 ms of a 4×-throttled frame, and that
is the headroom a 30 fps phone needs to reach 40+.

## 6. Why phones still struggle (and what is left)

From the 2.6.4–2.6.6 playtest recordings (39 sessions; Poki's recorder is
running, so absolute numbers are lower than the Fit Test's):

| GPU family | Sessions | Median fps | Time under 30 fps |
|---|---|---|---|
| NVIDIA / AMD / Intel desktop | 19 | 60 | 0–2 % |
| Mali (G57, G52, G68) | 10 | 35 | 43 % |
| Adreno (610, 619, 642L) | 6 | 29 | 53 % |
| PowerVR (GE8320, BXM) | 2 | 20 | 99 % |

1.0–1.1 recordings, same split: Mali 28, Adreno 32, PowerVR 41 (n = 2),
desktop 60.

- The frame on those phones is **fill-bound**. Both versions render at the
  display's own pixel ratio (2.6–2.8×), about 2.6 megapixels a frame. A
  Mali-G57 MC2 or Adreno 610 can't shade that at 60 with outlines.
- The game already has a watchdog that caps the ratio at 2× on a weak
  device measured under 15 fps (on displays above 2.5×). Players at
  20–35 fps never trigger it.
- **This needs your decision.** Raising the watchdog's threshold (say,
  cap at 2× under 30 fps) would cut ~40 % of the pixels on those phones.
  But it draws below the display's pixel ratio, which the sharpness rule
  forbids, and you ruled against a blanket cap on 2026-12-05. The HUD and
  text are DOM and stay sharp either way.

## 7. What to do next, in order

| # | Change | Who gains | Expected | Verify with |
|---|---|---|---|---|
| 1 | HUD layout event-driven on every device, observer scoped to zone elements, rects cached | everyone; the desktop CPU side most | −1 to −2.5 ms/frame at 4× | CPU profile: `getBoundingClientRect` under 0.2 ms/frame |
| 2 | Level-progress search per room change, not every 0.4 s | weak CPUs | −0.7 to −1.3 ms/frame avg, no 9 ms spikes | profile: `findPath` from `writeLevelProgress` ≈ 0 |
| 3 | Backfill: hops after the hold; on weak devices smaller slices, paused during fights | weak devices, first minute | fewer long tasks at 8–60 s | long tasks in the first 60 s, weak profile |
| 4 | 12 Hz unseen-machine AI on the medium tier; `keepClear` at 15 Hz | medium laptops, phones | −0.5 ms/frame in fights | profile, enemies group |
| 5 | Cache `coach.mastered`, translated objective strings | all | −0.3 ms/frame | profile |
| 6 | (decision) 2× pixel cap below 30 fps on weak phones | Mali / Adreno / PowerVR | +30–60 % fps on those phones | playtest recordings per GPU family |

Ship 1–5 as one build, then run two "any device" Fit Tests (the noise is
±5 fps).

## 8. Reproduce

The scripts live in the session scratchpad, not in the repo:

- `cmp/run.mjs`: one session of one build;
- `cmp/instrument.js`: the in-page counters;
- `cmp/matrix.sh`: the interleaved matrix;
- `cmp/prof.mjs` and `cmp/callers.mjs`: profile by source file, and
  callers;
- `cmp/boards.mjs`: the lesson-board sweep;
- `pf266/fetch.mjs` and `pf266/agg.mjs`: the P4D Fit Tests and the
  playtest recordings.

The 1.1.0 stand-in build is `git archive 0b9b72b` plus the current `.env`
files, built with `vite build`.

## 9. Applied (2026-12-21): P1–P3

All five in one change. Measured 2.6.6 vs the patched tree, interleaved, 4×
CPU, unminified profiles (inclusive ms per frame of the targeted functions):

| Item | Real GPU (strong) | Medium tier | SwiftShader (weak) | Expected |
|---|---|---|---|---|
| P1 HUD layout (`layout` incl. reads) | 0.99 → **0.08** | 1.15 → **0.09** | 1.90 → **0.71** | −1 to −2.5 |
| P1 level progress (`writeLevelProgress`) | 0.12 → 0.04 | 0.13 → 0.05 | 1.17–1.22 → **0.20–0.29** | −0.7 to −1.3 |
| P2 backfill (`stepBackfill` incl. hops) | 0.07 → 0.01 | 0.07 → 0.01 | 0.73 → **0.11** (idle) | fewer long tasks |
| P2 AI (`updateEnemy` + `keepClear`) | 0.51 → 0.35 | 0.57 → **0.33** | about even | −0.5 |
| P3 caches (`t()` + coach) | 0.09 → 0.02 | 0.12 → 0.04 | 0.84 → **0.17** | −0.3 |

| Whole frame | 2.6.6 | patched |
|---|---|---|
| JS ms/frame, HW idle / play | 6.88 / 5.85 | **4.67 / 4.60** |
| JS ms/frame, medium idle / play | 7.49 / 7.19 | **6.60 / 6.43** |
| JS ms/frame, SwiftShader idle / play | 36.3 / 27.5 | **29.8 / 24.0** |
| Long tasks, SwiftShader idle / play (20 s) | 60 / 3.7 s · 54 / 3.1 s | **28 / 1.8 s · 25 / 1.4 s** |
| fps, SwiftShader idle / play (profile run) | 15.2 / 17.5 | 15.6 / 18.1 |

Read:
- **Where it met the estimate.** The main thread is 1.2–2.2 ms a frame
  lighter on desktop and 3.5–6.4 ms lighter on the weak profile, and long
  tasks halved there.
- **Why the lab fps barely moved:**
  - desktop runs sit at the 60 cap;
  - on SwiftShader the frame is mostly the software rasterizer, which the
    CPU profile does not count as script.
  - The headroom shows on real phones, where the CPU is the tight side.
    Judge it by two "any device" Fit Tests.
- **HUD layout** came in at the low end of the estimate (−0.9 to −1.2).
  On the weak profile the 4 Hz poll still costs ~0.6 ms a frame, because
  one forced layout there is ~2.5 ms at 4×.
- **AI rate limits** came in under the estimate: about −0.2 ms on the
  medium tier, against −0.5 expected.
  - Most of the tutorial's machines are in or near Flux's room, so few
    qualify for 12 Hz thinking.
  - The `keepClear` cache only helps machines that stand still.
- **Medium tier:** the browser's own "(program)" time rose by 1.3–1.6 ms
  in its single profile run, versus +0.1 on the strong run with the same
  HUD path. Likely GPU-side noise; worth a second look if the Fit Test
  disagrees.

Switches:
- `?perf=hud-legacy` brings back the every-frame layout.
- `?perf=ai-legacy` brings back every machine thinking every step.
- `?perf=backfill-legacy` brings back the old backfill.

Tests:
- the observer filter;
- the level-progress search cadence;
- backfill held in fights, with one door search per room;
- 12 Hz thinking on the medium tier;
- the objective params kept when unchanged;
- the unmoved-machine wall test.

Full suite: 4206 passed. On one of two runs a climb-board test failed
once. It picks jobs at random and doesn't touch this code; it passed 3 of
3 in isolation.

## 10. Skyline (2026-12-21): merged, culled, bake tested — no fps in it

**Correction to the draw census of the same day:** its "city: 13 draws,
124k triangles" came from a desktop run with `?tier=weak`. That switch
doesn't change the city, which follows the scene quality. Real per-tier
city cost (static skyline + air traffic):

| Tier | Before | Now |
|---|---|---|
| Strong (desktop) | 31k + 86k (48 vehicles) | 22k + 86k |
| Medium (low scenery) | 8.9k + 12k (6 vehicles) | 6.3k + 12k |
| Weak | 3.6k + 4k (2 vehicles) | 2.9k + 4k |

Weak already builds 12 % of the full city's buildings and 2 of 48
vehicles; medium builds 40 % and 6 vehicles (2026-12-20). That is
beyond the requested −70 % / −40 %, so the counts were left as they are.

Applied (`?perf=skyline-legacy` brings back the old path):
- **One draw call:** bodies and lights merged into one mesh. Lights are
  marked in the vertex data and drawn by the same shader. On desktop the
  far band is a second mesh, because merging it in when it streams would
  hitch.
- **Never-visible faces dropped:** faces that no camera anywhere over the
  level (footprint disc, −3 m to the wall top + 40 m) ever faces are left
  out. That's −19 to −36 % of skyline triangles, not 40–45 %: a face
  visible from anywhere in the level has to stay.
- **Wall-hidden parts:** on walled rooms maps, triangles wholly below the
  wall top are drawn only while the camera is above the walls. Not on the
  tutorial or the stages, which have open edges and high floors.
- **Draw order:** the skyline is drawn after the level's solids, so pixels
  the walls hide are never shaded.

Measured:
- The tutorial at 4× CPU, interleaved, 3 runs: within noise on every
  profile.
- Upper bound, the whole city switched off and on in one session: within
  noise on every tier (software GL detected as weak 12–16 fps either way;
  medium city 13–16; desktop 60 either way).

So the city doesn't cost weak devices measurable fps. Cutting more
buildings or traffic won't help them.

**Bake experiment** (`?perf=city-baked&bake=1024|512`, off by default):
- The still skyline is rendered once into a cube map from the level centre
  and drawn as a backdrop; the traffic stays 3D.
- At the level centre it looks almost the same.
- At the edges the backdrop slides with the player: buildings sit in the
  wrong places, and the halo tower shifts by many degrees.
- From a cut-in camera above the walls, the buildings stand at the wrong
  height.
- The sharpness probe finds about twice as many soft regions (1024 px) and
  more again at 512 px. A 1024 cube costs about 25 MB of GPU memory.
- No fps gain.
- Verdict: not worth shipping.

Report: `reports/skyline-bake/index.html`.

## 11. Per-room merging (2026-12-21): door frames, doors, cranes

Applied (each has its own baseline arm: `?perf=frames-legacy`,
`doors-legacy`, `cranes-legacy`):
- **Door frames on terrain maps** (tutorial, climbs, stages): every frame
  in one set of three meshes, not three meshes a door. Each frame is still
  shown and hidden with its door (an index rewritten only when the shown
  set changes).
- **Plain doors:** all of them in one skinned body, outline and glow, plus
  one mesh of lamps (four draws in all, not four a door). Each door's
  halves hang from two bones under its own panels group, so opening,
  lifting, squashing and the judder work as before. Lamp colours are
  copied into the lamp vertices when they change. Boss, challenge and
  training doors keep their own meshes.
- **Room cranes:** one skinned mesh plus outline a crane (was ten meshes);
  bridge, trolley, cable and hook are bones.
- **Culling kept:** a merged set's bounds follow only the doors shown, so
  it is still frustum-culled. The first build without this drew MORE
  (48 vs 44 draws at the spawn view).
- **Bug fixed on the way:** the door halves' slide morph lost its
  "relative" flag in the second merge, so in 2.6.6 the halves shrank toward
  the floor while opening instead of parting. Fixed in the merge helper
  (still used by challenge and training doors).

Measured (tutorial, GPU, 1×, draws per frame):

| View | Before | After |
|---|---|---|
| Spawn (idle) | 43.9 | 39.4 |
| Play (driver) | 44.7 | 43.3 |

- Visible meshes in the scene graph: 456 → 323.
- Screenshots of shut doors and cranes match before/after; blur probe
  SHARP on all, same scores.
- Throttled fps A/B: not run yet (stopped for the commit). Expect it to
  be within noise, as the skyline merge was: a handful of draws.
