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

A castle has fallen when little more than a third of it stands; that rest
collapses in one last, long shot. Stars count what is left of the fort.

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
| **Three thin turning arcs**, no fill | tap here; **two rings: twice** | round a shot in the air, and round the weak storey the harpoon is for |
| **Three smooth guards** closing, then a whole ring in **gold** with a glint on four points | strike it back, when it is gold | round the shot at our gunner |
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
- **Weak devices** get a small version of each: seven columns and at most 80 modules
  from the second castle to the last, built of big bricks, with three defenders and the
  king. Its frames are up to twice as strong and its few shots hit as hard together, so
  the battles last about as long. It pays the same. Castle 1 has the same shape everywhere.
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
