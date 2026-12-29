# Triangles, draw calls and frame rate in every room


Roadmap #261 · 2026-12-29 · version 3.4.0 plus the simplifications made since · "before" is the count of the same morning

## In short

- **No room over 100,000 triangles any more**; there were 25 before. The heaviest is Rotor room 12 with 91 K.
- **Draw calls:** 6 rooms still need 150 or more: Rotor room 18 (182), Blaze room 11 (159), Rotor room 12 (158), Wake-Up Call (tutorial) room 15 (158), Rotor room 7 (155), Blaze room 19 (151).
- **Rotor and Neon stay the heaviest levels.** Under an open sky there are no walls to hide behind: their rooms make up a quarter to a third of every picture.
- **What is left in every picture:** Flux's arm (10 to 16 %) and the shells of the rooms around (7 to 19 %).
- **Frame rate** in the slow-phone model: the typical room runs at 30 fps, 101 of 195 rooms hold 30, 4 are under 15. The slowest: Blaze room 1 (14), Wake-Up Call (tutorial) room 2 (14), Rotor room 1 (14), Volt room 1 (15), Cryo room 1 (15).
- **The very first room of a level is the slowest almost everywhere**, although it draws little. The game has only just started there and is still setting things up.
- **One real brake was found and removed:** machines that could not reach Flux searched the whole map for a way on every step. Blaze's hidden run left 19 of them behind him: 5 fps in the room after it, 27 now.

## How it was measured

- **Triangles and draw calls** are exact counts from the renderer, on the weak-device setting. In every room the camera stood at up to six spots and looked all round; the table has the heaviest view. The fights were running.
- **Frame rate** comes from a model of a slow phone, not a real one: Intel laptop graphics with extra load, the processor slowed six times, a 2.75x screen, the game playing each room by itself. Good for comparing rooms, not a promise for a phone.
- The counts include the cartoon outlines (about a quarter of the triangles). A phone under 15 fps drops them, so it draws that much less.
- One seed per level. No real phone was used.

## Levels, heaviest first

| Level | Rooms | Triangles max: before | now | Typical: before | now | Draws max: before | now | fps playing, lowest / typical |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Rotor | 18 | 167 K | 91 K | 124 K | 63 K | 204 | 182 | 14 / 33 |
| Neon | 18 | 116 K | 83 K | 83 K | 51 K | 151 | 132 | 22 / 30 |
| Blaze | 22 | 140 K | 80 K | 71 K | 40 K | 233 | 159 | 14 / 26 |
| Fortress | 23 | 74 K | 64 K | 48 K | 35 K | 103 | 105 | 19 / 27 |
| Wake-Up Call (tutorial) | 17 | 100 K | 64 K | 70 K | 47 K | 160 | 158 | 14 / 26 |
| Cryo | 18 | 80 K | 61 K | 54 K | 43 K | 122 | 119 | 15 / 28 |
| Deep Mine (Drill) | 15 | 89 K | 61 K | 43 K | 32 K | 100 | 96 | 23 / 35 |
| Gale | 14 | 97 K | 54 K | 80 K | 46 K | 164 | 130 | 23 / 33 |
| Volt | 12 | 118 K | 53 K | 77 K | 41 K | 111 | 107 | 15 / 34 |
| Tide | 16 | 65 K | 47 K | 49 K | 38 K | 103 | 100 | 21 / 34 |
| Magnet | 14 | 52 K | 39 K | 40 K | 31 K | 106 | 105 | 21 / 35 |
| Climb job | 8 | 47 K | 35 K | 44 K | 32 K | 98 | 94 | 20 / 34 |

"Typical" is the middle room of the level.

## What was changed

| | Step | What it does |
| --- | --- | --- |
| 1 | Plain far rooms in the open-sky levels too | Small things and outlines of rooms far from Flux are left out in Rotor, Neon and Gale |
| 2 | Volt's maglev track | No round shapes, fewer points in the curves, cut into pieces: only those in view are drawn |
| 3 | Doors and frames | Only those in view, each by itself |
| 4 | Broken machines | All loose parts of a machine in one draw instead of eight or nine |
| 5 | Blaze's tracks and wagons | Plain wagons with cut corners; no upper sides on what is only ever seen from below |
| 6 | The conveyor hall | Parcels, crates, scrap, lamp and switches from plain blocks with cut corners |
| 7 | Smaller things in all marked rooms | Hammers, lifts, bridges, vents, crumbling floors, clouds, drones: fewer sides |
| 8 | The Blaze Master's room | All fire jets of a room in four draws together (three to five each before); the gate's corridor side and wagons out of view are not drawn |
| 9 | Machines without a way to Flux | They look for one every 0.7 seconds instead of on every step |

Flux's arm and Atlas stay as they are, by the owner's wish.

## Every room

**!** marks rooms over 100,000 triangles or with 150 draw calls and more.

### Wake-Up Call (tutorial)

| Room | Triangles: before | now | Draw calls: before | now | fps playing |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 start | 44 K | 34 K | 89 | 90 | 16 |
| 2 hall | 72 K | 55 K | 122 | 114 | 14 |
| 3 hall | 70 K | 64 K | 127 | 108 | 24 |
| 4 hall | 72 K | 62 K | 130 | 103 | 21 |
| 5 hall | 78 K | 44 K | 101 | 91 | 28 |
| 6 conveyor | 100 K | 54 K | 141 | 134 | 21 |
| 7 hall | 70 K | 46 K | 92 | 94 | 34 |
| 8 hall | 55 K | 41 K | 80 | 77 | 21 |
| 9 hall | 48 K | 35 K | 60 | 60 | 32 |
| 10 hall | 55 K | 42 K | 85 | 87 | 36 |
| 11 hall | 36 K | 28 K | 60 | 63 | 42 |
| 12 hall | 68 K | 52 K | 129 | 120 | 26 |
| 13 boss arena | 73 K | 56 K | 111 | 107 | 24 |
| 14 hall | 73 K | 57 K | 116 | 113 | 25 |
| 15 hall **!** | 83 K | 60 K | 160 | 158 | 28 |
| 16 start | 55 K | 47 K | 77 | 77 | 36 |
| 17 hall | 50 K | 39 K | 81 | 75 | 29 |

### Blaze

| Room | Triangles: before | now | Draw calls: before | now | fps playing |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 hall | 81 K | 51 K | 105 | 102 | 14 |
| 2 rail | 76 K | 38 K | 66 | 71 | 19 |
| 3 rail | 68 K | 30 K | 54 | 50 | 23 |
| 4 cart | 73 K | 35 K | 63 | 65 | 31 |
| 5 hall | 92 K | 48 K | 89 | 89 | 31 |
| 6 hall | 73 K | 51 K | 97 | 97 | 26 |
| 7 lava | 62 K | 37 K | 73 | 74 | 24 |
| 8 vents | 69 K | 43 K | 106 | 79 | 24 |
| 9 rolling | 78 K | 46 K | 98 | 77 | 24 |
| 10 hall | 109 K | 67 K | 127 | 115 | 34 |
| 11 hammer **!** | 140 K | 80 K | 164 | 159 | 17 |
| 12 drop | 107 K | 62 K | 132 | 132 | 26 |
| 13 lift | 75 K | 42 K | 105 | 102 | 24 |
| 14 boss arena | 65 K | 43 K | 88 | 73 | 26 |
| 15 start | 53 K | 27 K | 56 | 61 | 36 |
| 16 start | 44 K | 31 K | 65 | 55 | 39 |
| 17 challenge | 51 K | 37 K | 91 | 88 | 23 |
| 18 hall | 50 K | 29 K | 76 | 74 | 35 |
| 19 vents **!** | 108 K | 62 K | 233 | 151 | 18 |
| 20 lava | 32 K | 24 K | 61 | 52 | 27 |
| 21 hammer | 43 K | 22 K | 78 | 78 | 42 |
| 22 hall | 30 K | 17 K | 54 | 52 | 43 |

### Cryo

| Room | Triangles: before | now | Draw calls: before | now | fps playing |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 hall | 64 K | 56 K | 114 | 113 | 15 |
| 2 spikes | 55 K | 47 K | 92 | 93 | 27 |
| 3 frost | 41 K | 34 K | 63 | 61 | 24 |
| 4 islands | 59 K | 44 K | 81 | 78 | 33 |
| 5 islands | 70 K | 48 K | 110 | 109 | 28 |
| 6 ice | 74 K | 54 K | 122 | 119 | 28 |
| 7 icicles | 62 K | 49 K | 98 | 98 | 30 |
| 8 lift | 53 K | 36 K | 80 | 79 | 29 |
| 9 ladder | 68 K | 47 K | 95 | 93 | 27 |
| 10 slide | 80 K | 61 K | 121 | 119 | 28 |
| 11 descent | 66 K | 49 K | 89 | 89 | 26 |
| 12 boss arena | 54 K | 40 K | 79 | 79 | 22 |
| 13 start | 31 K | 28 K | 71 | 76 | 39 |
| 14 start | 48 K | 35 K | 85 | 82 | 40 |
| 15 challenge | 40 K | 36 K | 87 | 77 | 38 |
| 16 hall | 47 K | 41 K | 94 | 96 | 37 |
| 17 hall | 39 K | 30 K | 67 | 63 | 38 |
| 18 hall | 54 K | 41 K | 79 | 94 | 27 |

### Volt

| Room | Triangles: before | now | Draw calls: before | now | fps playing |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 hall | 46 K | 36 K | 58 | 57 | 15 |
| 2 vents | 42 K | 26 K | 78 | 77 | 27 |
| 3 ladder | 43 K | 29 K | 71 | 70 | 36 |
| 4 lift | 107 K | 43 K | 67 | 66 | 38 |
| 5 rail | 106 K | 44 K | 65 | 65 | 41 |
| 6 rail | 118 K | 53 K | 75 | 73 | 32 |
| 7 cart | 114 K | 49 K | 111 | 107 | 35 |
| 8 descent | 104 K | 39 K | 109 | 87 | 32 |
| 9 boss arena | 61 K | 48 K | 98 | 97 | 34 |
| 10 start | 29 K | 20 K | 40 | 43 | 40 |
| 11 start | 52 K | 42 K | 81 | 83 | 42 |
| 12 challenge | 92 K | 34 K | 98 | 99 | 28 |

### Gale

| Room | Triangles: before | now | Draw calls: before | now | fps playing |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 dock | 87 K | 47 K | 156 | 99 | 23 |
| 2 islands | 91 K | 46 K | 155 | 103 | 24 |
| 3 shuttle | 81 K | 46 K | 129 | 116 | 36 |
| 4 wind | 78 K | 45 K | 132 | 108 | 36 |
| 5 lift | 97 K | 49 K | 164 | 112 | 26 |
| 6 hall | 75 K | 44 K | 145 | 124 | 26 |
| 7 ladder | 79 K | 46 K | 132 | 110 | 34 |
| 8 islands | 93 K | 53 K | 149 | 119 | 36 |
| 9 descent | 68 K | 42 K | 134 | 115 | 30 |
| 10 hall | 81 K | 48 K | 139 | 118 | 31 |
| 11 boss arena | 86 K | 54 K | 142 | 111 | 27 |
| 12 start | 33 K | 23 K | 75 | 71 | 38 |
| 13 start | 77 K | 54 K | 140 | 130 | 41 |
| 14 challenge | 46 K | 32 K | 101 | 93 | 35 |

### Magnet

| Room | Triangles: before | now | Draw calls: before | now | fps playing |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 dock | 27 K | 22 K | 43 | 43 | 21 |
| 2 magnet | 36 K | 25 K | 53 | 53 | 34 |
| 3 islands | 38 K | 25 K | 58 | 54 | 23 |
| 4 conveyor | 35 K | 25 K | 49 | 49 | 38 |
| 5 hall | 49 K | 36 K | 61 | 58 | 32 |
| 6 shuttle | 47 K | 32 K | 65 | 62 | 32 |
| 7 magnet | 52 K | 35 K | 79 | 75 | 38 |
| 8 islands | 51 K | 39 K | 87 | 86 | 40 |
| 9 descent | 48 K | 37 K | 106 | 105 | 27 |
| 10 hall | 42 K | 32 K | 83 | 82 | 32 |
| 11 boss arena | 42 K | 31 K | 67 | 63 | 37 |
| 12 start | 24 K | 15 K | 57 | 41 | 40 |
| 13 start | 35 K | 31 K | 67 | 75 | 39 |
| 14 challenge | 35 K | 29 K | 70 | 85 | 35 |

### Deep Mine (Drill)

| Room | Triangles: before | now | Draw calls: before | now | fps playing |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 dock | 25 K | 20 K | 47 | 45 | 23 |
| 2 hall | 47 K | 39 K | 78 | 64 | 33 |
| 3 descent | 42 K | 32 K | 60 | 58 | 28 |
| 4 lift | 33 K | 22 K | 55 | 54 | 38 |
| 5 icicles | 51 K | 40 K | 76 | 75 | 28 |
| 6 islands | 73 K | 40 K | 100 | 94 | 35 |
| 7 hall | 75 K | 46 K | 82 | 83 | 35 |
| 8 hall | 89 K | 61 K | 94 | 95 | 31 |
| 9 descent | 50 K | 40 K | 80 | 75 | 36 |
| 10 hall | 48 K | 35 K | 95 | 96 | 26 |
| 11 hall | 43 K | 29 K | 89 | 87 | 36 |
| 12 boss arena | 39 K | 30 K | 70 | 65 | 28 |
| 13 start | 25 K | 15 K | 51 | 42 | 39 |
| 14 start | 40 K | 29 K | 76 | 76 | 41 |
| 15 challenge | 32 K | 26 K | 78 | 70 | 38 |

### Tide

| Room | Triangles: before | now | Draw calls: before | now | fps playing |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 dock | 38 K | 30 K | 46 | 46 | 21 |
| 2 water | 40 K | 29 K | 50 | 49 | 36 |
| 3 water | 44 K | 36 K | 52 | 51 | 24 |
| 4 lift | 49 K | 38 K | 56 | 55 | 40 |
| 5 water | 55 K | 42 K | 80 | 60 | 30 |
| 6 islands | 65 K | 45 K | 75 | 68 | 35 |
| 7 conveyor | 50 K | 39 K | 61 | 61 | 35 |
| 8 hall | 51 K | 40 K | 67 | 64 | 26 |
| 9 islands | 54 K | 39 K | 66 | 65 | 32 |
| 10 descent | 51 K | 38 K | 78 | 77 | 32 |
| 11 hall | 60 K | 47 K | 98 | 96 | 25 |
| 12 hall | 54 K | 43 K | 103 | 100 | 34 |
| 13 boss arena | 43 K | 36 K | 71 | 70 | 37 |
| 14 start | 22 K | 15 K | 34 | 35 | 41 |
| 15 start | 38 K | 28 K | 63 | 62 | 40 |
| 16 challenge | 33 K | 25 K | 66 | 63 | 36 |

### Neon

| Room | Triangles: before | now | Draw calls: before | now | fps playing |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 dock | 45 K | 26 K | 69 | 58 | 24 |
| 2 islands | 101 K | 47 K | 140 | 106 | 27 |
| 3 hall | 73 K | 42 K | 99 | 86 | 34 |
| 4 islands | 85 K | 47 K | 112 | 99 | 35 |
| 5 descent | 74 K | 48 K | 103 | 96 | 33 |
| 6 hall | 92 K | 49 K | 122 | 93 | 22 |
| 7 islands | 116 K | 63 K | 137 | 112 | 36 |
| 8 hall | 102 K | 64 K | 131 | 112 | 30 |
| 9 islands | 90 K | 52 K | 106 | 95 | 25 |
| 10 descent | 82 K | 52 K | 116 | 98 | 31 |
| 11 islands | 95 K | 58 K | 151 | 132 | 26 |
| 12 hall | 78 K | 57 K | 123 | 104 | 29 |
| 13 hall | 74 K | 51 K | 129 | 113 | 30 |
| 14 boss arena | 70 K | 52 K | 113 | 106 | 29 |
| 15 start | 60 K | 50 K | 50 | 52 | 38 |
| 16 start | 99 K | 83 K | 111 | 110 | 29 |
| 17 challenge | 63 K | 50 K | 87 | 99 | 38 |
| 18 hall | 101 K | 76 K | 136 | 116 | 26 |

### Rotor

| Room | Triangles: before | now | Draw calls: before | now | fps playing |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 dock | 59 K | 38 K | 78 | 67 | 14 |
| 2 islands | 73 K | 38 K | 107 | 80 | 25 |
| 3 shuttle | 124 K | 63 K | 135 | 108 | 32 |
| 4 hall | 125 K | 62 K | 128 | 100 | 37 |
| 5 lift | 142 K | 67 K | 180 | 138 | 22 |
| 6 cart | 121 K | 56 K | 140 | 92 | 39 |
| 7 rail **!** | 167 K | 81 K | 204 | 155 | 33 |
| 8 wind | 134 K | 74 K | 131 | 121 | 39 |
| 9 hall | 133 K | 77 K | 157 | 122 | 29 |
| 10 islands | 145 K | 79 K | 174 | 145 | 29 |
| 11 descent | 88 K | 63 K | 136 | 123 | 30 |
| 12 hall **!** | 143 K | 91 K | 168 | 158 | 29 |
| 13 hall | 64 K | 50 K | 112 | 112 | 30 |
| 14 boss arena | 123 K | 69 K | 133 | 124 | 33 |
| 15 start | 69 K | 44 K | 57 | 73 | 40 |
| 16 start | 85 K | 55 K | 76 | 96 | 41 |
| 17 challenge | 67 K | 54 K | 139 | 131 | 39 |
| 18 hall **!** | 146 K | 86 K | 193 | 182 | 34 |

### Fortress

| Room | Triangles: before | now | Draw calls: before | now | fps playing |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 dock | 39 K | 28 K | 67 | 58 | 19 |
| 2 hall | 53 K | 35 K | 70 | 56 | 29 |
| 3 hall | 61 K | 43 K | 78 | 61 | 39 |
| 4 islands | 40 K | 32 K | 55 | 53 | 20 |
| 5 ladder | 39 K | 29 K | 75 | 50 | 26 |
| 6 magnet | 40 K | 30 K | 60 | 59 | 30 |
| 7 hall | 55 K | 42 K | 66 | 64 | 26 |
| 8 conveyor | 48 K | 36 K | 64 | 62 | 30 |
| 9 islands | 72 K | 53 K | 77 | 75 | 22 |
| 10 water | 53 K | 43 K | 69 | 68 | 20 |
| 11 icicles | 56 K | 41 K | 79 | 80 | 30 |
| 12 wind | 51 K | 36 K | 77 | 79 | 22 |
| 13 shuttle | 53 K | 33 K | 70 | 63 | 29 |
| 14 hall | 61 K | 50 K | 103 | 100 | 32 |
| 15 hall | 74 K | 64 K | 100 | 98 | 24 |
| 16 lift | 48 K | 39 K | 72 | 73 | 23 |
| 17 vents | 46 K | 32 K | 103 | 105 | 26 |
| 18 hall | 35 K | 25 K | 79 | 79 | 27 |
| 19 boss arena | 46 K | 37 K | 75 | 75 | 23 |
| 20 arena | 28 K | 19 K | 69 | 67 | 41 |
| 21 arena | 29 K | 25 K | 59 | 59 | 42 |
| 22 start | 34 K | 19 K | 69 | 42 | 28 |
| 23 challenge | 33 K | 28 K | 78 | 62 | 28 |

### Climb job

| Room | Triangles: before | now | Draw calls: before | now | fps playing |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 start | 45 K | 35 K | 98 | 94 | 20 |
| 2 ladder | 33 K | 24 K | 70 | 70 | 22 |
| 3 rolling | 29 K | 21 K | 47 | 47 | 36 |
| 4 lift | 46 K | 31 K | 88 | 87 | 33 |
| 5 crusher | 47 K | 30 K | 93 | 92 | 38 |
| 6 descent | 45 K | 35 K | 65 | 63 | 38 |
| 7 boss arena | 40 K | 33 K | 68 | 67 | 37 |
| 8 challenge | 43 K | 34 K | 66 | 64 | 32 |

### Ordinary jobs

| Sector | Rooms | Triangles max: before | now | Typical now | Draws max now |
| --- | ---: | ---: | ---: | ---: | ---: |
| Scrapyard | 8 | 42 K | 36 K | 28 K | 66 |
| Blaze | 9 | 42 K | 35 K | 25 K | 64 |
| Cryo | 9 | 43 K | 34 K | 26 K | 64 |
| Volt | 10 | 44 K | 36 K | 24 K | 66 |
| Gale | 10 | 43 K | 37 K | 25 K | 69 |
| Magnet | 10 | 46 K | 39 K | 24 K | 67 |
| Drill | 10 | 47 K | 39 K | 25 K | 62 |
| Tide | 11 | 51 K | 44 K | 28 K | 65 |
| Neon | 11 | 47 K | 38 K | 30 K | 68 |
| Rotor | 11 | 51 K | 42 K | 27 K | 69 |
| Fortress | 11 | 48 K | 39 K | 27 K | 64 |

### The lab and the hall

34,000 to 47,000 triangles standing about, 73,000 at most while turning round; 15 to 22 draw calls (counted before the changes). No problem.
