# Castle Boom: game design

You stand on a small blue fort behind an iron gun. Across the river stands an
enemy castle, many times your size. A volley leaves the barrel in quick
succession, land in one ragged hole, and what nothing holds up any more comes
down. Then the gunners and mages who still stand on its walls shoot back.

Look: [`art-style.md`](./art-style.md). Build order: [`game-implementation-plan.md`](./game-implementation-plan.md).

## A battle

1. **The flight.** Up the castle to its king, back over the river behind our gun. A tap skips it.
2. **Your turn.** Put the reticle on the wall and fire: one press, three
   balls at first, up to ten (0.2 s apart, a big volley faster: never much over a second). The reticle can be walked along the wall while they leave.
3. **The camera goes with them.** Behind the last ball, from the castle's flank
   or round the ruin, in turns; slow motion at the blow, a wide shot for what
   still falls. A tap hurries it on.
4. **Their turn.** The gunners and mages still standing fire in waves; how many
   shots come at once grows with the castles. Each shot is announced, and a tap
   sends a ball from one of our small guns to meet it. A small gun loads for
   1.7 s after each shot, so the count of guns is what we can answer at once.
   **Return to Sender** (`VITE_APP_RETURN_TO_SENDER`): the first shot of each of
   their turns, a mage's if there is one, comes alone and at our gunner. Early a
   small gun shoots it down, as ever. In its last moment the ring locks in gold: a
   tap, and he strikes it back. A mage strikes it back again, each time faster and
   bigger, one or two times at the first castle, up to five later. Whoever
   misses takes it at its size: she is off the wall and it ploughs on into the
   castle, a blow for every return, or our fort pays up to 2.2 times the shot. A
   cannoneer never strikes back; ice loses its shell to a first tap. The others
   wait until it is over. The moment is 0.8 s long at first, 0.4 s in a long rally,
   and a tap a little too soon still counts (`src/game/battle/rally.ts`).
5. **The harpoon** (`VITE_APP_RIP_OUT`, from castle 3 on). A tower on a storey that is
   shot half to pieces, or one that hangs on its neighbours since its foot is gone,
   sways and creaks all through the enemy's turn. After their last shot our
   gunner has one harpoon and 3.4 s to throw it, in slow motion: it bites, two pulls on the
   rope, and the tower is torn out towards us, whatever it hung on. A frame that
   would have given way after the volley waits for it (one of them, never the last
   blow), and falls by itself when nobody throws: missing costs nothing. No weak
   tower, no harpoon: that is so in a third to half of the turns. A hit brings down 3 to 6 % of the
   castle and saves one to five volleys a battle, which takes as long as without it
   (`src/game/battle/harpoon.ts`).
6. Again, until the castle or the fort is down.

A castle has fallen when only about two fifths of it stand (42 %); that rest
collapses in one last, long shot. Stars count what is left of the fort.

**They shoot back at our balls.** In half of our volleys somebody on the walls fires at the balls
in the air: at least one, at most a quarter of the volley. The very first volley at castle 1 is
left alone, and so is the last ball of each, which the camera follows. Who is off the walls stops
nothing (`src/game/battle/rules.ts`).

**What comes through hurts.** Every enemy shot can be shot down, so one that lands takes twice
what it once did. After a defeat the same castle hits a third softer, down to two fifths
(`src/game/data/castles.ts`: `HURTS`, `MERCY`).

**Somebody who cheers** (`VITE_APP_CHEER`, `src/game/battle/cheer.ts`). When the castle is down, five of
our soldiers run into the rubble, one plants our flag, and they cheer; the banner stays below
them. Not on weak devices, and not where the dragon's egg is found. A tap ends it.

**Two players** (`VITE_APP_TWO_PLAYERS`, `src/game/duel`). Two people at one computer, castle against
castle; there is no button for it on phones and tablets.
- Blue: W A S D and Space. Red: arrows and Enter. The mouse aims for whoever's turn it is.
- They fire in turn, eight balls each, the very first volley four. Who waits can shoot down a
  quarter of the balls with their own key, while one is in the air and somebody is on their walls.
- 20 seconds to aim, then the gun fires by itself. A round takes four to eight volleys each.
- Both have the same castle, one of the first five, and the same gun. No upgrades, coins, dragon,
  harpoon or struck back shots, and the campaign waits as it was.
- The loser begins the next round. The score counts on until they leave.

**The dragon** (`VITE_APP_DRAGON`, `src/game/data/dragon.ts`). In the rubble of the first castle
lies an egg. It lands on our fort, rocks, cracks, and he is out. From then on he sits on a rock
beside the gun and watches whatever flies.
- **He grows one step on each new day the player comes back**, twenty in all: hatchling (1),
  youngling (3), learning to fly (5), grown up (7), war dragon (13), elder (20). Days missed cost
  nothing. His body, wings, horns and colour grow with him, his line of fire from 8 m to 40 m, its
  heat from a tenth of a storey's strength to nearly all of it.
- **Great blows fill him** (3 % of the castle in one volley and more), each one in a row more than
  the last. That is about one flight a battle, and what is left goes with him to the next castle.
- Full: his button turns gold. Call him, draw a line over the castle, and he flies along it and
  burns what is under it. What burns goes on burning for two turns and climbs a storey. It
  costs no volley. A tap instead of a line is a line straight across.
- A hatchling only singes. An elder saves about a volley a battle: a treat for coming back,
  never needed to win.
- **He eats** a meal from every castle won (five are kept). Ice meat: his fire turns to frost and
  spreads. Iron: longer horns, hotter fire. Gold: golden scales, and he is full sooner.

**Castles that move** (`VITE_APP_BATTLE_MODES`, `src/game/battle/carriage.ts`). Castle 3 is a
**battle engine** on a row of great wheels, castle 5 a **flying fortress** on a rock that hangs
from lift crystals, and so on in turns; every second castle stands on the ground as ever.
- They go to and fro (5 m and 3.6 m to a side) in our turn, and stop to shoot. What the reticle
  is on when the gun fires is what gets hit: the gun leads by itself.
- Wheels and crystals take 2.4 times what a frame takes. Each one gone makes it slower; with half
  of them gone it comes down, for good. The storeys over the broken ones break, the rest of
  the foot loses a third of its strength. That is 9 to 13 % of the castle in one blow, for about
  two volleys: worth it, never needed. A battle takes as many volleys as against one that stands.
- No harpoon there: nothing sways on a castle that moves.

**Why it has to go** (`VITE_APP_COMEDY_CUTSCENES`): in the flight round a new castle its
king boasts of what he did to our gunner, one picture in a speech bubble and no words: he
called him a donkey, served him bad food, spat on his boot, ate his cake, emptied his
purse, tore his love letter. When the castle is down, our gunner's bubble shows how he
paid for it. It adds about a second to the flight, a tap skips it, and a castle played again
does not repeat the boast (`src/game/battle/gags.ts`).

## What holds, what falls

A castle is a grid of storeys, each a **timber frame with bricks round it**.

- A blast takes strength from every frame it reaches, most in the middle. Bricks
  fly off in the size of the hole, and the timber shows.
- A frame without strength breaks. What stands on nothing falls as one piece,
  breaks what it lands on, and bursts.
- A weakened frame bears less. With too much on it, it creaks, and gives way.
- The lower half of later castles is bound in iron and takes more and more. It
  gives way to upgrades and to a volley held on one place.
- So: shoot **low at what carries most** to bring a tower down, or high at the
  men on the walls to have a quieter turn. That is the choice of every volley.
- People live there: behind the bricks are beams, floors and furnished rooms.

**Towers on feet of their own.** A castle is a group of slender towers, never one deep block.
Between them are yards, low walls and bridges, so the first tower falls early in a battle without
the whole base having to be shot away, and each one takes what stands beside or hangs on it along.
No ball does it alone: a tower's foot is at least two storeys strong.

| Castle | What it is |
| --- | --- |
| 1 | The watch house: two slim towers before it, two turrets on its shoulders |
| 2 | Two towers and a timbered bridge |
| 3 | The stair: five towers, each a storey over the last |
| 4 | The keep in its ring of four free towers |
| 5 | The gorge: three towers and nothing but bridges between them |
| 6 | The temple, a tower at every corner |
| 7 | The crown, a ring of towers round an open yard |
| 8 | The islands, held together by bridges |
| 9 | The needle, held up by flying buttresses |
| 10 | The cathedral |
| 11 | The horns: towers that grow out of other towers |
| 12 | The mountain: a tall cluster with towers round it |

Those that nobody drew (13 and on) keep the same rule: every other column is a yard or a low wall.
`tests/battle/towers.test.ts` holds it: in every castle at least two towers come down when one or two
storeys under them are gone, and never by one ball.

## The enemy

| Who | Shot | To defend |
| --- | --- | --- |
| Gunner (yellow steel, red plume) | iron ball in a high arc | one hit |
| Fire mage (white robe) | fireball: quicker, swerves; where it lands the wall burns on | one hit, but it does not fly straight |
| Ice mage (pale blue robe) | a lance of ice: slow; where it strikes whole, the two nearest small guns freeze for 3.2 s | **two hits**; with one it does half the harm and freezes nothing |
| King | shoots nothing; gloats, panics, and flies off when his wall goes | |

**Fewer defenders, fewer shots:** splinters close by hurt, and who is hurt misses
a turn; hurt twice, or hit by a ball, they are off the wall. The reticle closes in
gold when somebody is in it.

When all of them are off the walls, there is one quiet turn before others climb up.

## What the marks say

One language, shape first and colour second. Nobody has to tell red from blue.

| Shape | Says | Where |
| --- | --- | --- |
| **Teeth pointing in**, closing | he fires when it is shut | ring over a gunner or mage |
| **Teeth pointing in**, filling from the middle | this will be hit, now, when it is full | disc on the fort; red for iron, orange for fire, blue for ice |
| **Three thin turning arcs**, no fill | tap here; **two rings: twice** | round a shot in the air, round the weak storey the harpoon is for, and round the wheels or crystals of a castle that moves (first two turns, later round hurt ones) |
| **Three smooth guards** closing, then a whole ring in **gold** with a glint on four points | strike it back, when it is gold | round the shot at our gunner |
| **A lane with running arrows**, from where the player drew it | he will burn along here; it fills behind the fire | the dragon's line on the castle |
| **Four corners and four ticks** | you hit here; closed and gold: a defender, or the harpoon will bite | the reticle |

- The disc on the fort **is** the reach of the blow (`BITE_R`, one number for both),
  stands for 1.4 s and longer before it, and is drawn over the battlements.
- The guards are the orange "block" sign of the language: the gunner's stroke is our block. A shot down does no
  harm at all, whichever kind it was.
- A tap that shoots nothing down shakes the row of small guns. A gun that loads
  stands on end, a frozen one sits in ice: the wait shows on the gun itself.

A new enemy speaks this language too: teeth where it hurts, arcs where to tap.

## Controls

| | Aim | Fire | Shoot down |
| --- | --- | --- | --- |
| Finger | push the reticle (it runs a little ahead, never under the finger); a short tap puts it there. Neither ever fires | the cannon's button, bottom right, under the other thumb | tap the shot, or the button |
| Mouse | where the mouse is | click | click |
| Keys | WASD or arrows | Space | Space |

The dragon: his button at the bottom left, or F. Then draw the line with finger or mouse; the same button lets it be.

Taught without words, by a glyph on a card, until each has been done a few times.
The pause menu shows all three again at any time. Keys can be rebound.

## Coins and the workshop

A fallen castle pays all its coins, a lost battle up to half, by how much was
broken. The workshop opens after every battle:

| Upgrade | Per level |
| --- | --- |
| More cannonballs | one more ball in every volley: 3 at the start, 10 at most |
| Gunpowder | each ball takes 10 % more |
| Blast | wider hole |
| Fort walls | the fort takes 11 % more |
| Bigger fort | our own castle grows: more columns, towers, roofs, 25 % more to take (8 levels) |
| Small guns | one more gun that shoots shots down (6 in all) |
| Plunder | 12 % more coins |

The fourth and fifth ball cost next to nothing (40 and 80 coins: after castle 1 and
castle 2), so that something new comes at once. From the sixth on (600, 1,400, 3,200,
7,500, 17,000) each is what a player saves up for: about castle 6 for the sixth, castle
15 for the eighth. A save from before this keeps its five balls.

## How hard it is

- Twelve castles are drawn by hand, each a shape of its own; the rest grow from
  their number, always the same castle for the same number.
- The first five are the same on every device: seven columns, at most 100 modules.
- **Weak devices** get a small version of the others: seven columns and at most 80 modules, built of big bricks, with three defenders and the
  king. Its frames are up to twice as strong and its few shots hit as hard together, so
  the battles last about as long. It pays the same.
  The whole picture has about 20,000 triangles there, and at most 32,500 were measured
  while a castle fell (1 to 6); the limit is 50,000.
- **Three levels**, switched in the options and in the workshop, any time:

| | Defenders | Shots at once | Their shots | Coins |
| --- | --- | --- | --- | --- |
| Easy | 2, one more every second castle, at most 7 | 1, slowly to 3 | 75 % | x 1 |
| Medium | one more every castle, at most 10 | one more every third castle, at most 5 | 100 % | x 1.1 |
| Hard | one more every castle, at most 11 | one more every castle, at most 8 | 115 % | x 1.35 |

- **Nobody gets stuck.** Each defeat at a castle takes 25 % from its shots, down
  to two fifths.
- Aim for: castles 1 to 3 at the first go for anyone who aims fairly; the first
  one even for someone who does not; five tries at most anywhere.
  `tests/battle/career.test.ts` plays this on the real game.
- A battle lasts one to two and a half minutes at the start, up to four later on.

## Ads and boards

- No ad in the first minutes; none while a battle runs. A video triples the
  coins of a battle, and the free way on is always there beside it.
- Leaderboard: **fame**, castle × (100 + 25 a star), a little for a defeat too.

## Standing requirements

> In GENERAL for all work: Do your work on a high-fidelity basis, don't do
> just good enough. Make the interactions feel good, add vfx juice where
> applicable (optimize to not overload the CPU/GPU). Don't take shortcuts.
> After planning, write the plan into `game-implementation-plan.md` to
> continue from if a session ends unexpectedly.
> The game starts right into the first scene, no main menu.
> Fully responsive: all mobile orientations, min portrait 320×658px, tablet
> and desktop up to fullscreen. No fixed px where avoidable — use %, vw/vh.
> Respect safe-area insets. Images are not selectable/draggable like normal
> web content but must allow drag and click events for game logic.
> Optimize for web-game standards: fast jump into gameplay (hot-path
> loading), delay uncritical assets until after first paint.
> The loader shows first: its progress is on screen and moving before any
> level is built, shader compiled or asset decoded.
> Every indicator (attack tells, floor areas, traps, ranges, charge and
> cooldown rings, reticles, damage arrows) is polished from its first
> version, in one language of shape and colour: skill `indicator-polish`.
> Never a plain ring, disc, orb or glow as a placeholder.
> Controls are taught without words: input glyphs on screen where the
> action happens, each kept until the player has used that control a few
> times (a green flash on every success), never text that times out. A
> player who missed one can always bring it back.
> Save ALL state variables in one object named `castle_boom_state`.

## What it sounds like

A real band with an orchestra and a choir, and foley from recordings. Nothing should
sound like a synthesizer.

- **Two pieces, a minute each, looped without a seam:** one for the normal castles, one
  for the king's (every fifth). Both, and the fanfare, carry the same call: five quick
  notes, the last one held, like the volley.
- **A closing piece** when a castle or the fort has fallen; the music makes room for it.
- **An open panel** puts the music behind a wall. A falling castle pushes it down.
- **Balance:** menus under stones, stones under blows, blows under the cannon and the
  falling castle. The creaking beam is always heard: it says where to aim.
- Every effect tells its side (left or right), and the ones heard often never sound
  twice the same.

## The interface's look

One painted kit for everything outside the 3D picture, shared with Battlecross: windows in a timber frame with gold corners, a royal navy page, ivory cards with dark ink, pointed plates of faceted enamel.

- **Tones mean something:** gold = go on, blue = beside the way, green = buy, red = give up or lost, purple = the rewarded video, grey = not enough coins.
- **Every sign is a painting:** no flat glyphs, no emoji. Dark things (cannonballs, cannon) stand on ivory, light ones on navy.
- **Words, not capitals,** in the game's own font, in every language.
- A state swaps the painted plate for another tone, it never lays a flat colour over it.
