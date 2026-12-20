# Tutorial level — performance data (2.6.2, 2026-12-17)

Why: the Player Fit Test median fps fell to **35–36** in 2.6.2, the lowest of
every fit test the game has had. Goal: a **55+ median** in the next Fit Test.
Part of #Event-Analysis 2.6.2 (`reports/event-analysis-2.6.2.html`).

Sources:

1. **Poki fit tests:** fps median / average / p95 per test, read from P4D's API
   (`fps_median`, `fps_average`, `fps_p95`). There are 20 tests, about 470
   gameplays each.
2. **Poki playtest recordings:** the logs of 348 recordings, 0.4.0 → 2.6.2.
   Each log has a per-second fps sample (`fps` rows: rolling min | max | mean
   | jitter | current) next to the game's own `tutorial-room` rows. That gives
   fps per room on real player devices. Poki records video during these
   sessions, so the absolute numbers are lower than the fit test's. Compare
   between versions and rooms only.
3. **A bot run of the tutorial on the built 2.6.2 bundle** (`?perfprobe=1`,
   the `cmpnc` autopilot, headless Chrome). It ran in two profiles:
   - *Desktop:* 1280×720, DPR 1, real GPU, no throttle.
   - *Weak:* 915×412 landscape, DPR 2.625, touch, `?device=weak`, CPU 4×.
     The GPU stays the desktop one, so this profile shows the CPU side
     (draw submission, simulation) and not the fill rate.

   For every frame it records draws, triangles, programs linked, long tasks,
   the room Flux is in, and the rooms drawn. It also dumps the scene once per
   room.
4. **Model censuses:** triangles and meshes of the new or changed models,
   built in a vitest harness.

## 1. The trend (Poki Player Fit Tests)

| Version | Date | Devices | fps median | fps avg | fps p95 | Avg playtime |
|---|---|---|---|---|---|---|
| 0.5.2 | 10-07 | desktop | 60 | 64.6 | 142 | 5:31 |
| 0.9.5 | 10-14 | desktop | 60 | 62.8 | 140 | 5:12 |
| 1.0.2 | 11-09 | any | 49 | 46.6 | 91 | 5:25 |
| 1.1.0 | 11-16 | desktop | 60 | 61.4 | 142 | 5:39 |
| 1.1.1 | 11-17 | any | 47 | 45.6 | 89 | 6:25 |
| 1.3.1 | 11-24 | any | 43 | 41.8 | 72 | 5:39 |
| 1.4.1 | 11-25 | any | 40 | 40.7 | 75 | 5:25 |
| 1.4.2 | 11-26 | any | 46 | 44.9 | 85 | 5:13 |
| 1.5.1 | 12-04 | any | 40 | 39.0 | 68 | 5:04 |
| 2.0.2 | 12-05 | any | 52 / 59 | 45.3 / 49.2 | 74 | 2:30 / 3:00 * |
| 2.1.2 | 12-07 | any | 43 | 42.0 | 76 | 5:36 |
| 2.1.3 | 12-08/09 | any | 46 / 44 | 44.6 / 43.0 | 78 / 79 | 5:49 / 5:53 |
| 2.3.1 | 12-13 | any | 49 / 39 | 45.9 / 40.4 | 91 / 72 | 5:39 / 5:51 |
| 2.5.1 | 12-15 | any | 41 / 41 | 40.5 / 41.0 | 76 / 75 | 5:04 / 4:57 |
| **2.6.2** | 12-16/17 | any | **35 / 36** | 38.5 / 38.7 | 88 / 67 | **4:47 / 5:01** |

\* 2.0.2's playtime collapsed (a broken intro), so its fps comes mostly from
the light intro scene and does not compare with the other rows.

Read:
- Every desktop-only test sits at the 60 fps cap. The fps problem is the
  "any device" population: touch devices plus weak laptops (Intel UHD/Iris).
- From 2.1.3 to 2.6.2 the median fell by ~10 fps, and playtime fell from
  5:50 to 4:50 alongside it.
- The two 2.3.1 tests differ by 10 fps (49 vs 39) with the same build. A
  single test carries about ±5 fps of device-mix noise. Judge a fix by two
  tests.
- The GPUs in the 2.4–2.6 playtests (60 sessions: 30 desktop, 24 phones,
  6 tablets) were Mali-G57/G52/G72/G68, Intel UHD 620/630/750, Iris Xe,
  Adreno 618, Radeon iGPU and PowerVR. That is a weak-device audience.

## 2. Real devices, per room (playtest recordings)

Each cell is the median over sessions of (fps in the room ÷ the session's own
median fps). Dividing by the session median takes out the device mix. Below
1.00 means the room is slower than the rest of that player's session.

| Room | 2.1.2 | 2.3.0 | 2.4.0 | 2.5.1 | 2.6.2 | Screen / new thing in it |
|---|---|---|---|---|---|---|
| r0 start pad | 1.00 | 1.00 | 1.00 | 1.00 | 1.00 | beam-in, Vex warship drop (2.6) |
| **r1 charge room** | 1.00 | 1.00 | 1.00 | **0.85** | **0.83** | charge lesson screen (2.5), warship parked over its door (2.6) |
| r2 | 1.00 | 1.00 | 1.00 | 1.00 | 1.00 | |
| **r3 shield hall** | 1.00 | 1.00 | 1.00 | 0.97 | **0.83** | Perfect Block screen at its side door (2.3), Scrapper cameo (2.6) |
| r4 | 1.00 | 1.00 | 1.00 | 1.00 | 1.22 | |
| **r6 stomper yard** | 1.00 | 1.00 | 1.00 | 0.93 | **0.78** | slide lesson screen (2.5) |
| r11 cliff hall | 1.08 | 1.00 | 1.12 | 1.00 | 1.04 | wall-kick screen (2.5) |
| r15 | 1.00 | 1.00 | 1.07 | 0.95 | 1.00 | copied-weapon screen (2.5) |

The sample is 3–24 sessions per cell. The rows from r4 on are thin, and many
desktop sessions are pinned at a 60 cap (a ratio of 1.00 regardless).

Session medians on touch devices, tutorial play: 2.1.2 **39**, 2.3.0 **40**,
2.4.0 **23**, 2.5.1 **20**, 2.6.2 **30**. These are 5–15 sessions each, under
the video recorder.

Room-entry dips (2.4–2.6 recordings: fps in the 4 s after entering vs the 6 s
before; the share of entries with a drop of 40 %+):

| Room | Entries | Before | Min after | Dip ≥ 40 % |
|---|---|---|---|---|
| r0 | 9 | 59 | 12 | 89 % |
| r1 | 42 | 59 | 33 | 48 % |
| r3 | 22 | 58 | 42 | 41 % |
| r6 | 12 | 59 | 31 | 42 % |
| r15 | 8 | 60 | 45 | 50 % |
| r2, r4, r5, r7–r12 | 9–30 | 52–60 | 44–59 | 0–13 % |

The rooms that dip on entry (r1, r3, r6, r15) are rooms with an animated
lesson screen. r0 is the beam-in.

## 3. The bot run, room by room (build 2.6.2)

The bot cleared the tutorial in 191 s (desktop) and 238 s (weak). It visited
rooms 0–12 and the arena (15). "between" is corridor time
(`playtestRoom() = -1`).

### A. Desktop (1280×720, DPR 1, no throttle)

| Room | s | fps med | p95 ms | max ms | draws med/max | tris med/max | rooms drawn | progs | long tasks n/ms | >50/>100 ms |
|---|---|---|---|---|---|---|---|---|---|---|
| between | 45.0 | 59 | 16.9 | 300 | 185/315 | 714k/1216k | 7/10 | 0 | 1/55 | 5/3 |
| 0 | 11.7 | **36** | 66.9 | **667** | 152/264 | 574k/879k | 3 | 0 | **6/990** | 26/13 |
| 1 | 8.2 | **27** | 66.7 | 550 | 243/295 | 691k/800k | 4 | 0 | 1/58 | 22/10 |
| 2 | 7.9 | 57 | 16.9 | 267 | 220/263 | 712k/849k | 6 | 1 | 0 | 2/1 |
| 3 | 8.3 | 53 | 16.9 | 431 | 176/274 | 711k/838k | 7 | 0 | 0 | 5/3 |
| 4 | 6.9 | 57 | 16.8 | 333 | 171/**329** | 804k/**1202k** | **10** | 2 | 1/342 | 2/1 |
| 5 | 6.9 | 59 | 16.9 | 50 | 188/247 | **944k**/1037k | 9 | 0 | 1/56 | 1/0 |
| 6 | 7.5 | 59 | 16.8 | 83 | 159/192 | 607k/844k | 7 | 0 | 0 | 3/0 |
| 7 | 14.7 | 59 | 16.8 | 183 | 121/158 | 545k/598k | 5 | 0 | 0 | 1/1 |
| 8 | 7.9 | 60 | 16.8 | 19 | 98/137 | 459k/560k | 5 | 0 | 0 | 0/0 |
| 9 | 9.2 | 60 | 16.8 | 35 | 48/164 | 352k/688k | 5 | 0 | 0 | 0/0 |
| 10 | 3.2 | 59 | 16.8 | 67 | 251/260 | 678k/732k | 6 | 0 | 0 | 1/0 |
| 11 | 24.2 | 60 | 16.8 | 66 | 227/283 | 833k/951k | 8 | 0 | 1/77 | 1/0 |
| 12 | 19.0 | 59 | 16.8 | 167 | 200/249 | 798k/832k | 7 | 0 | 2/150 | 3/1 |
| 15 arena | 7.4 | 57 | 17.4 | 100 | 111/275 | 535k/829k | 6/12 | 0 | 0 | 4/1 |

The first 8 s (beam-in) ran at 26.9 fps, with a p95 of 100 ms and a worst
frame of 667 ms. There were 17 frames over 50 ms and long tasks of 86, 423,
135, 84 and 189 ms.

### B. Weak (915×412 @2.625, touch, `?device=weak`, CPU 4×)

| Room | s | fps med | p95 ms | max ms | draws med/max | tris med/max | rooms drawn | progs | >50/>100 ms |
|---|---|---|---|---|---|---|---|---|---|
| between | 45.2 | 14.6 | 133 | 283 | 114/208 | 138k/215k | 7/10 | 0 | 412/109 |
| 0 | 22.4 | **9.5** | 217 | **950** | 129/247 | 142k/504k | 3 | 0 | 196/68 |
| 1 | 9.8 | **7.7** | 201 | 250 | **169**/212 | 146k/195k | 4 | 0 | 75/52 |
| 2 | 18.6 | 8.2 | 167 | 433 | 157/181 | 173k/179k | 6 | 1 | 152/113 |
| 3 | 8.4 | 16.3 | 133 | 201 | 127/169 | 105k/111k | 7 | 0 | 57/26 |
| 4 | 8.6 | 12.0 | 101 | 133 | 108/197 | 107k/183k | 10 | 0 | 96/14 |
| 5 | 7.5 | 17.4 | 100 | 317 | 118/171 | 161k/201k | 9 | 2 | 62/7 |
| 6 | 11.0 | 11.0 | 133 | 267 | 110/128 | 143k/241k | 7 | 0 | 117/34 |
| 7 | 20.5 | 13.6 | 101 | 316 | 85/121 | 133k/143k | 5 | 0 | 232/18 |
| 8 | 8.4 | 19.8 | 68 | 117 | 58/94 | 123k/129k | 5 | 0 | 60/1 |
| 9 | 9.4 | 20.8 | 67 | 133 | 35/106 | 114k/189k | 5 | 0 | 68/3 |
| 10 | 3.5 | 13.1 | 115 | 149 | 175/180 | 217k/218k | 6 | 0 | 40/3 |
| 11 | 31.7 | 24.6 | 83 | 384 | 149/188 | 222k/256k | 8 | 0 | 115/23 |
| 12 | 18.6 | 29.0 | 67 | 367 | 115/181 | 155k/223k | 7 | 0 | 55/7 |
| 15 arena | 8.4 | 21.0 | 100 | 233 | 78/188 | 161k/257k | 6/12 | 0 | 63/8 |

Beam-in on the weak profile: 6.7 fps, a median frame of 83 ms, a worst
frame of 950 ms, and one long task of 953 ms at 3.5 s.

Read:
- **The weak tier already cuts triangles to ~20 % of desktop** (lite decor,
  0.6 kit detail). Even so, every room sits at 8–29 fps under 4× CPU. The GPU
  here is a fast desktop one, so **the frame is bound by the CPU side: draw
  submission (100–175 draws) plus the simulation**, not by triangles.
- **Draw calls have about doubled on the weak tier since 2.0.x.**
  PERF-LEDGER 2026-12-04 measured ~47–70 draws in the same profile. The
  2026-10-07 entry got the tutorial's first room down to 50. Now the median
  is 108–175 in most rooms (129 in room 0, 169 in the charge room).
- **The slowest rooms are r0–r2**: the first 40 seconds, where a first-timer
  decides whether to stay.

### Programs linked after the loader (mid-level shader compiles)

128 programs were linked during the loader (124 on weak).

| When | Room | Program | Profile |
|---|---|---|---|
| 27 s / 42 s | r2 | `lambert` (MeshLambertMaterial; the tutorial's wall-bulge prop is the one Lambert material in the tutorial code) | both |
| 61 s / 99 s | r4 / r5 | `basic` + one ShaderMaterial variant | both |
| after the tutorial | results → next stage | weak: 15 programs (city GLOW, VEHICLE, WINDOWS, OCTAVES; srgb and srgb-linear twins); desktop: 2 | both |

Three compiles land in the tutorial proper. Each one stalls a Mali or Adreno
phone for 50–300 ms. The 15 compiles at the next stage's start happen behind
the mission loading overlay, but they still freeze it.

### What fills the frame (desktop dumps)

- **Room 4** (the peak) has **10 of 17 room groups drawn**
  ([2,3,4,5,6,11,13,14,15,16]) and 490 visible meshes, 1.39 M triangles in
  the scene and 1.18 M in the frustum. Its 133 outline meshes carry 575 k
  triangles.
- **Room 5:** 9 rooms drawn ([3,4,5,6,7,11,12,13,15]); 888 k triangles in the
  frustum. The level is toon meshes (225 k) plus their **outline hulls
  (221 k)**, then the sky city shader (122 k), then the skinned enemies (70 k
  + 57 k outline).
- **Room 11:** 8 rooms drawn ([6,9,10,11,12,13,14,15]); the same make-up.
- **Outlines:** ~105–133 outline meshes, **35–40 % of every heavy room's
  triangles**.
- **Lights:** 2 lights, no shadow-casting lights. Instanced, skinned and
  transparent meshes number about 9, 6–35 and 17–62.
- **Scene objects:** from room 0 to room 15, unique geometries grew from 561
  to 719 and materials from 480 to 594. Textures stayed flat at 13.

**Drawn in every room, whatever the portals say** (whole-scene visible
triangles, desktop):

| Thing | Tris | Note |
|---|---|---|
| Sky city (traffic + blimp) | 72–124 k, 13 meshes | full scenery on desktop; 4 calls on the low tier |
| Exit hero | 42 k | |
| Scrap pup | 29 k, 28 meshes | **was 6.8 k / 8 meshes in 2.3.1** (model census) |
| Room crane | 24 k | |
| Scrapper cameo | 14.2 k (2 skinned meshes) + 3 crates × 3 k | **on the scene root from the mission's start: drawn from room 0 on** (the probe listed its rig twice, as "boss.rig" and as "cameo"; likely the same object) |
| Vex's warship | 7.9 k toon + 2.1 k glow (model census); 18 k in the dump | rooms 0–4 |

### Why so many rooms are drawn (the "walled-in" question)

Portal culling (PERF-LEDGER entry 1) hides every room behind a shut door. The
tutorial is a *terrain* map, though, and for terrain maps
`world/roomSight.ts` adds, per room, every room a sight line reaches over the
real wall tops, **always drawn, whatever the doors do**, plus every room
within one cell. The result is 6–10 of the tutorial's 17 rooms drawn in most
places, and 12 in the arena. Each room is merged into a few large meshes, so
the frustum keeps all of a room's triangles as soon as any part of it is on
screen. The walls hide those rooms from the eye, but the GPU still draws
them.

## 4. What changed, and when (the code side)

| Since | Change | Cost |
|---|---|---|
| 2.3.x | Perfect Block wall screen (side room off r3) | a **1024×640 canvas redrawn 24×/s** and re-uploaded as a texture each time, with mipmaps regenerated (default filter) and 8× anisotropy |
| 2.5.1 | Four more lesson screens: r1 charge, r6 slide, r11 kick, r15 weapon | same cost, each live within 14 m of Flux, **even when it is behind him** |
| 2.5.1 | Spy cams with pulsing additive lens flares | small (transparent sprites) |
| 2.5–2.6 | Scrap pup "cuter model", runs in front of Flux through every room (#223) | 6.8 k → **29 k triangles, 8 → 28 meshes** (12 of them outlines), always in view |
| 2.6.2 | Vex's warship drops the ambush and parks over r1's exit door (#223) | ~10 k triangles hanging in view in r0–r1 |
| 2.6.2 | Scrapper cameo in r3 (#224) | skinned boss rig + 3 crates (~23 k triangles, ~11 draws) on the scene root, **outside portal culling**, from the start |
| 2.3.x | Rocks remodelled as fractured stone, rubble, slide decals, cranes, champion drone room | more meshes per room |
| weak tier | Outline watchdog | only for the `weak` device class, decided **once** in the first 3 s after landing, and only under **15 fps**. The 20–45 fps players get nothing. |

## 5. The three highest-priority fixes (55+ median)

Each one goes through the PERF-LEDGER procedure: a `?perf=` baseline arm,
interleaved A/B with `scripts/perf-mission.mjs`, the weak profile plus a
SwiftShader run, then two Fit tests.

1. **Draw only what the walls let through (the tutorial's room sight).**
   - In the tutorial, limit `roomSight` to the rooms a door joins, plus real
     sight lines only where the map is open (the cliff hall's pit and towers).
     Everywhere else, pure portals, as in the labyrinth.
   - Put the Scrapper cameo, its crates, the exit hero and the crane under
     their rooms' groups, so portals hide them too.
   - Expected: rooms drawn **7–10 → 2–4**. On the weak tier that is roughly
     **−40 % draws and −50 % triangles** in rooms 2–5 and 11–15. This lever
     is the biggest, it covers every device, and nothing the player sees
     changes.
2. **Stop paying every frame for the new show pieces.**
   - Lesson and block screens:
     - Bake each loop once into a small atlas (e.g. 24 frames at 512×320)
       and flip UVs. No canvas redraw, no upload, and no mipmaps
       (`generateMipmaps = false`, linear filter).
     - At minimum, run at 12 Hz at 512×320, and only while the screen is in
       the frustum and faces Flux.
     - On the weak tier, a still frame.
   - The scrap pup: merge its rigid parts into **≤ 4 draws** (a body and a
     head, each with one outline). Cut it to **≤ 8 k triangles** on lite
     tiers.
   - Build the cameo when Flux reaches r2 and dispose of it after its leap.
   - Put the Lambert and basic programs (r2, r4/r5) into the boot precompile,
     and warm the next stage's city programs behind the results screen.
   - Expected: the r1/r3/r6/r15 dips (−15 to −22 % in the recordings, and
     the 40 %+ entry dips) go away, and the first 40 seconds lose ~30 draws
     and ~40 k triangles.
3. **A measured quality ladder for every device, not only "weak, under
   15 fps".**
   - Run the watchdog on every device and target 55 fps. Use the median frame
     over rolling 4 s windows, re-checked on each room entry, with hysteresis.
     Step down in this order:
     1. Lite decor (the decorative room parts, hidden at runtime).
     2. Outlines off on rooms other than Flux's own.
     3. All outlines off (35–40 % of the triangles).
     4. The sky city on the low scenery set (13 → 4 calls, −100 k triangles).
     5. Actors outside Flux's room animated at 30 Hz.
   - Remember the step per device (localStorage), so a returning player
     starts where they ended.
   - The pixel ratio is **not** on this ladder: the render rule says never
     draw below the display's own ratio.
   - Expected: weak laptops (UHD 620/630, Iris Xe) and mid phones
     (Mali-G57/G52) reach the 55–60 cap after a step or two. The median
     moves because those devices are the median.

Not in the top three, but cheap:
- Smooth the beam-in. It has a 667–950 ms hitch, 4–6 long tasks, and the
  first 8 s run at 27 fps on desktop and 7 fps on weak, at the moment a
  first-timer gets control. Spread `stepBackfill` thinner over the first
  10 s, or hold it until the ambush is over.
- Drop the 8× anisotropy on the screen textures.

## 6. Applied (2026-12-18)

Measured on the built bundle, bot through the whole tutorial. Each change has
a `?perf=…-legacy` arm (see PERF-LEDGER).

| | 2.6.2 behaviour | now |
|---|---|---|
| Rooms drawn (median / max), desktop | 7 / 12 | 2 / 5 |
| Draws median, desktop | 161–164 | 103 |
| Triangles median, desktop | 699–704 k | 366–375 k |
| Draws median, weak 4× | 140 | 88 |
| fps mean, weak 4× (quiet machine) | 42.1 | 45.2 |
| First 10 s fps, weak 4× | 27.3 | 35.9 |
| Landing freeze after the beam-in | 0.53–1.45 s | 0.15–0.18 s |
| Pup draws / lite triangles | 28 / 29 k | 14 / 10.4 k |

- Rooms seen over the walls draw their shell only (floor and walls, one
  draw), and only when on screen. Sky maps (Sky Docks, Rotor, Neon) still
  draw what is in sight in full.
- The beam-in freeze was the GPU process compiling raster pipelines for HUD
  parts painted for the first time at landing. The HUD now paints invisibly
  during the opening shot. Backfill waits 8 s, then builds one room at a time
  and uploads it in parts.
- Screens have no anisotropy, redraw only on screen, and run at 12 Hz on lite
  devices.
- A quality ladder runs on every device, under 50 fps:
  1. outlines only in Flux's room, plus lite decor;
  2. no outlines.

  It undoes any rung that does not help, and never lowers the pixel ratio.

---

## 7. #perf-Analysis (2026-12-19, after the 2.6.3 Fit test)

### The Fit test

| Version | fps median | fps mean | Engagement |
|---|---|---|---|
| 2.5.1 | 41 / 41 | — | — |
| 2.6.2 | 35 / 36 | — | 4:47 / 5:01 |
| **2.6.3** (18 Dec) | **39** | 40.6 | **5:40** |

The room and beam-in fixes of 2.6.3 brought back 3–4 fps and 40–50 s of
playtime, but not the 55+ target. A Fit test records no per-room data, so
the per-device picture comes from the playtest recordings up to 2.6.2.

### Who is slow (playtest recordings, 2.3–2.6.2)

| GPU family | fps median | Sessions |
|---|---|---|
| Mali, phone | 23 | 14 |
| Mali, tablet (DPR 1.5) | 10 | 5 |
| Mali, desktop (Chromebook) | 30 | — |
| Adreno | 57 | — |
| Intel | 53 | — |
| Apple / AMD / NVIDIA | 60 | — |

- **The slow group is Mali.** The pixel ratio does not correlate with the
  frame rate; the GPU family does.
- **Mali-G71, G72 and G68 ran on the full tier.** These sessions ran at 6–20
  fps. The weak-GPU list caught the G3x/G5x only, so these older Bifrost chips
  got the full scene, the outlines and the far city.

### What a weak phone drew (census, 2.6.3 behaviour, weak profile 2401×1081)

- **Vex's hologram was up to 75 % of the frame.**
  - 43 bones and 40.7 k triangles, drawn three times (122 k triangles).
  - It stayed up for the ship's whole hover, up to 60 s, through rooms 4–9.
  - Rooms 5–9 drew 161–203 k triangles; without the hologram they draw 34–81 k.
- **The lesson holograms used the full-detail hero** (21 k triangles a ghost).
- **The sky city: 8 draws and 16.6 k triangles, always.**
  - Its pixel cost was the far band and the landmarks: up to 1.9 of a weak
    phone's 2–6 shaded fragments a pixel.
  - Over the walls it is a strip of sky stacked tower on tower.
- **Two show arenas behind glass** in rooms 1–2: the Scrapper preview and the
  salvage-bay fight. The preview is cut (the Scrapper cameo stays); the fight
  stays on medium and strong devices.
- **Rooms.**
  - The start pad drew rooms 0 and 1 in full plus a shell of room 2.
  - The room two doors on was drawn in full on every map; in room 5 that was
    4 full rooms and 3 shells.

### Where the main thread went (CPU profile, weak, 4× throttle, 88 s)

| | s | |
|---|---|---|
| Frame total | 62.9 | of 88 s sampled |
| `mission.render` | 31.4 | of it `WebGLRenderer.render` 23.8 |
| — `setProgram` | 9.8 | program switches: doors' morph halves and skinned ghosts shared materials with plain meshes |
| — `getProgram` / `getParameters` | 2.9 / 1.4 | re-run on every switch |
| `mission.update` | 30.2 | enemies 7.3, spacing 3.1, keep-clear 2.0, nav 1.9 |
| `updateMatrixWorld` | 5.7 | ~1,500 objects a frame, hidden rooms included |
| `tickHud` | 6.0 | layout 3.1, of it `getBoundingClientRect` 2.4: every HUD zone measured every frame |

### "Not painting" vs drawing fewer rooms

- **Not painting would save little.**
  - The level is vertex-coloured toon shading: 7–14 draws a frame use a
    texture map at all.
  - Toon shading is cheap per pixel. The cost is how many surfaces cover a
    pixel (2–6), and the triangles and draws behind them.
- **The walls are the occluders.** Leave the shells out and a frame shades
  12–18 fragments a pixel instead of 2–6, because everything behind them gets
  drawn. Floors and walls are what make culling pay.
- **Fewer rooms is the lever.**
  - The start pad now draws room 1 and nothing more.
  - The room two doors on draws as a shell (floor and walls, one draw), except
    on the sky maps.
  - Results: room 0 went from 2.85 to 1.74 fragments a pixel; room 3 from
    3.58 to 1.07; room 7 from 5.23 to 1.57.

### Applied (2026-12-19)

1. **The show arenas.**
   - The Scrapper preview window is gone, with its arena and stage code.
   - The salvage-bay fight was cut too, then brought back on 2026-12-20 for
     medium and strong devices (see Round two).
   - A replay of the Scrapyard from the 3D hub starts the tutorial again, at
     the player's level, with a boss-grade reward.
2. **Vex's hologram is up for 9 s at most**, then fades out over 1.2 s.
3. **The lesson holograms build their ghosts at 0.4 detail**, with materials
   of their own for the skinned rigs.
4. **Fewer rooms.**
   - The tutorial's start pad draws room 1 and nothing more.
   - Outside the sky maps, the room two doors on draws as a shell.
   - During the beam-in and the exit rise, only Flux's room and its
     neighbours draw in full.
5. **The low tier builds no far city band and no landmarks** (`?perf=city-legacy`).
6. **Mali-G71, G72 and G6x are weak GPUs.** The G610, G710 and G715 are not.
7. **The main thread.**
   - **Door halves** draw with materials of their own: no program switch
     against the level's.
   - **World matrices** update for visible objects only. A hidden object
     catches up the frame it shows. Skinned meshes and cameras keep their own
     update (`?perf=matrix-legacy`).
   - **The HUD layout** runs 20 times a second on touch and weak devices
     (`?perf=hud-legacy`).
   - **Idle machines** that did not move skip the all-against-all spacing and
     the wall check.

### Measured (bot through the whole tutorial, weak profile, 4× CPU)

Interleaved pairs; pair 1 ran on a loaded machine (a leftover headless Chrome
was still busy), pair 2 on a quiet one, in reverse order.

| | 2.6.3 | now |
|---|---|---|
| fps mean, pair 2 (quiet) | 36.8 | **45.4** |
| fps mean, pair 1 (loaded) | 13.4 | **21.0** |
| Median frame, pair 1 | 20.0 fps | **29.9 fps** |
| p95 frame, pair 2 | 50.0 ms | **33.6 ms** |
| Frames over 50 ms / 100 ms, pair 2 | 319 / 45 | **204 / 29** |
| First 10 s fps, pair 2 | 26.8 | **37.1** |
| First 10 s fps, pair 1 | 7.6 | **21.3** |
| Long tasks, pair 2 | 369 (43.4 s) | **173 (17.5 s)** |
| Triangles a frame, median | 127–134 k | **51–62 k** |
| Draws a frame, median | 80–82 | 75–87 |

Per room, from the census (draws / triangles / shaded fragments a pixel):

| Room | 2.6.3 | now |
|---|---|---|
| r0 (start pad) | 89 / 70 k / 2.85 | **77 / 59 k / 1.74** |
| r1 | 133 / 97 k / 2.89 | 135 / 93 k / 2.83 |
| r3 | 96 / 66 k / 3.58 | **71 / 49 k / 1.07** |
| r5 | 143 / 203 k / 3.39 | 143 / **71 k** / 3.23 |
| r6 | 76 / 171 k / 4.78 | 84 / **81 k / 2.22** |
| r7 | 58 / 166 k / 5.23 | 67 / **48 k / 1.57** |
| r8 | 99 / 178 k / 2.57 | 91 / **56 k** / 2.45 |
| r9 | 23 / 161 k / 1.90 | 18 / **34 k / 1.50** |
| r10 | 107 / 133 k / 5.86 | 104 / 129 k / 5.44 |
| r11 | 91 / 154 k / 3.58 | 92 / 166 k / **2.09** |
| r12 | 52 / 47 k / 5.67 | 52 / 41 k / **2.03** |

Main thread, CPU profile (weak, 4×, 88 s window, same route; approximate,
the bot's pace differs):

| | 2.6.3 | now |
|---|---|---|
| Frame total | 62.9 s | **48.3 s** |
| `mission.update` | 32.3 s | **20.3 s** |
| — enemies (of it spacing) | 7.3 (3.1) s | **2.9 (0.3) s** |
| World matrices | 5.9 s | **2.1 s** |
| HUD layout (of it box reads) | 3.1 (2.4) s | **1.8 (1.5) s** |
| `setProgram` | 9.8 s | 9.3 s |

- Sharpness: canvas ratio 1.00 and SHARP on desktop 1× and phone 3×
  (`blur-probe live`, CPU 4×).
- Tests: the full suite passes (3421).

### What is left on the way to 55+

1. **A Fit test of this build.** Expected: Mali phones on the weak tier and
   the hologram gone from rooms 4–9 should show most in the median.
2. **Room 10 and room 1 are now the heaviest.**
   - Room 10: 129 k triangles, 5.4 fragments a pixel.
   - Room 1: 135 draws, mostly its lesson screen and the props beside it.
   - Next: a merged-props pass for those two rooms.
3. **`setProgram` is still 9.3 s of 88.** The door twins barely moved it: the
   switches come from elsewhere. Next: log which material pairs switch
   programs (the seam's `__progNew` names the meshes) and give each its own
   material.
4. **The HUD's other tickers** (`tickHud` 6.7 s with the layout at 1.8 s).
   Next: profile them one by one.

### Round two (2026-12-20)

**The shader-program look-ups, found.**

- **The cause.** An in-page probe recorded every program look-up with its
  reason. None came from fog, skinning, morphs, instancing or lights; all came
  from three.js itself.
  - A transparent DoubleSide material without `forceSinglePass` is drawn in
    two passes (back faces, then front).
  - three flags the material for an update before each pass, so every such
    draw re-resolves its program and re-uploads its uniforms twice a frame.
  - That covers the beams, glows, rings, holograms and lesson ghosts.
- **The fix.** The visible-object walk sets them to one pass as it meets
  them, in missions and in the hub (`?perf=twopass-legacy`).
  - Look-ups: **6–22 a frame → ~0**.
  - `getProgram` + `getParameters`: **2.67 → 0.02 s** of an 88 s weak profile.
- **The door twins (round one) barely mattered.** Morph/plain switches were
  rare; the double passes were the bulk.
- **Draw order.** Opaque draws are now grouped by program before material
  (`?perf=progsort-legacy`). three's own order switched programs on about
  every second draw. Switches a frame: **42–51 → 25–33** in the busy rooms.

**The HUD tickers, one by one (weak, 4×).**

| Ticker | Before | After | What it was |
|---|---|---|---|
| Objective locator | 2.24 s | **0.21 s** | `window.innerWidth/innerHeight` read after other tickers' style writes: a forced layout every frame. Now a viewport kept by a resize listener (`hudView`), used by every ticker that read it |
| HUD layout | 1.75 s | event-driven | Polled every zone at 20 Hz. Now a zone piece added, removed or resized lays the HUD out at once (ResizeObserver, MutationObserver), with a 4 Hz poll for fades on slow devices |
| Atlas bubble, charge ring, screen flash, damage numbers | 0.5 s each | — | Plain style writes; left as they are |

**Show pieces by device tier.**

- **Tiers.** Weak: weak GPU, ≤ 2 GB or ≤ 2 cores. Medium: lite decor or the
  low scenery on a device that is not weak (a mid-range phone, an iPhone).
  Strong: everything else. `?tier=` pins it.
- **The salvage-bay fight show** (the red hero against the Steel Hound) is
  back on medium and strong devices. A weak device gets the plain wall. The
  Scrapper window stays cut for everyone.
- **Vex's hologram** on weak and medium devices: built at 0.35 detail and
  without its depth pre-pass. **82 k triangles in 3 draws → 17.6 k in 2.**
  Strong devices keep the full build.
- **The sky city on a weak device:**
  - about 30 % of the low tier's near buildings, with coarser round towers;
  - a taxi and the blimp, out of the low tier's seven vehicles;
  - traffic moved at 15 Hz instead of 30;
  - **19.6 k → 8.1 k triangles.**
- **Rockets on the low tier.** They launched from the spaceport the low tier
  stopped building in round one. They now fly only where the port is built.

**Measured (weak profile, unminified build, CPU profile 4×, 88 s window).**
Round one, then round two:

| | Round one | Round two |
|---|---|---|
| `mission.render` | 29.1 s | **24.1 s** |
| `setProgram` | 9.3 s | **7.2 s** |
| `getProgram` + `getParameters` | 2.7 s | **0.05 s** |
| `tickHud` | 6.7 s | **3.8 s** |
| `mission.update` | 20.3 s | 31.8 s |

The update side changed nothing in round two; this window caught more fighting
(enemies 2.9 → 5.7 s, nav 0.9 → 1.4 s), which hides the render gain in the
frame total.

**Frame rate (bot, weak, interleaved ABBA).**

- At 4× the weak bench now runs at the 60 fps cap most of the time (median
  frame 59.9 fps in all four runs). Round one averaged 48.7 fps mean, round
  two 49.9: within noise. Triangles 36–53 k → 28–33 k a frame, draws 62–80 →
  58–62.
- At 6× the machine saturated: the bot restarted too often and runs swung
  from 12 to 28 fps mean. No conclusion.
- The bench can no longer resolve these fixes. The next number that counts is
  a Fit test.
- Sharpness: canvas ratio 1.00 and SHARP on desktop 1× and phone 3×.
- Tests: the full suite passes (3444).

### What is left on the way to 55+ (2026-12-20)

1. **A Fit test of this build.** Two tests, because one carries ±5 fps of
   noise.
2. **Enemy AI and pathfinding on the main thread** (up to 5.7 s of 88 in a
   fight-heavy window). Next: machines outside Flux's room think at 10–15 Hz.
3. **Rooms 10 and 1** (129 k triangles; 135 draws): merge their static props.
4. **The objective trail** (`walk` + `set`, ~1.8 s of 88): rebuilt more often
   than it changes.

### Round three (2026-12-20): weak devices only

**Correction.** The "objective trail" line above was misread. The build put
several modules into one chunk named after the trail. `walk` is the
visible-matrices walk and `set` is the scrap pup's chains, not the trail.

**What changed (weak tier only, each with a baseline arm):**

| Change | Arm | What it does |
|---|---|---|
| Slow thinking | `ai-legacy` | A machine that is not drawn, outside Flux's room, thinks at 12 Hz on the time it saved up. Bosses, mini-bosses, a machine under the floor or offstage, and the dying run every step. |
| The pup's chains | `pup-legacy` | The chains and wheels (rewritten vertex by vertex) are redrawn only once they have run on, at most 30 times a second. Standing, never. |
| The spike pit | `pit-legacy` | The cliff hall's 216 bevelled spikes with lit tips become four plain spikes a cell (24 + 12 triangles each). |

**Measured.**

- Room 10's view (weak, census): **122 k → 55 k triangles** a frame, the same
  116 draws. The spike bed was 48 k triangles, 77 k with its outline, at the
  bottom of an eight-metre pit.
- CPU profile, one build with and without the three arms (weak, 4×, 60 s
  window, one run each, so the route differs a little):

| | Without | With |
|---|---|---|
| Frame | 20.3 s | **17.0 s** |
| `mission.update` | 11.3 s | **7.2 s** |
| `updateEnemy` | 2.1 s | **1.0 s** |
| `keepClear` | 1.0 s | **0.3 s** |
| The pup's pose | 0.5 s | **0.1 s** |

**Rooms 1 and 10, draws.** Room 1 draws 93, room 10 116. What is left there
is mostly things that move or break: the pup, machines, crates, door frames
and the lesson ghosts. No static-prop merge was worth doing.

