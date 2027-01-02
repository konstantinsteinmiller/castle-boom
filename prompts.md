# Prompts

Every prompt entered in this project, oldest first, for documentation and for
looking up how something was done before. New ones go at the end, under their day.
(Bare commands such as `/model` or `/clear` are left out; `[Image #n]` stands for a
pasted image.)

## 2026-12-30

- 16:32 you are given the game of mega-droid, analyse it and reuse its game shell, remove only the levels. Reuse its full UI system and the full game architecture to build a Three.js game that replicates this type of game [Image #1], which is about destroying the structural integrity of the opponents castle with cannon shots(player rapidly shoots 5 cannon balls in succession to land hard blow) to destroy parts of the castle that is built on wood seams underneath the bricks. The castle is fully destroyable and has destruction physics. The player itself sits on a small fort and can be attacked too in between his own turns by the mages and the enemies castle cannons.[Image #2] [Image #3] [Image #4] [Image #5], use good camera work to display the impact of the players shots with cinematic camera flights.[Image #6] [Image #7] [Image #8] [Image #9] [Image #10]. use animated character on the walls(realistic idle and attack animation that look like a human would act, full body animations). use the art style description from art-style.md and character art stlye like this: [Image #11] [Image #12] [Image #13] [Image #14] [Image #15] [Image #16]. sculpt characters with blender, like we did for __p/battlecross.
- 18:59 do #Description
- 19:19 apply the UI and UI art styling of __p/battlecross as the old MegaDroid UI design doesnt fit a medival fantasy game.
- 19:19 paint new icons for the skills/cards and everything that misses image with art-desk
- 19:56 the countermessures of the player shooting down incoming shots should also have a visual effekt, like small cannon shooting 1 shot to match in incoming shot, the enemy should also fire and ice magic(detailed realistic vfx) at the player that is harder to defend against. The castle designs must grow iteratively and have different shapes and be very unique. Make the wooden structures supporting the castle more rich and also have some low-poly furniture showing when the bricks are gone, as if there were someone living people in the castles. [Image #17] the players hands and staff go wild in the loader-mini-game, check all animation frames and fix it please, make the cannon ball bigger, also animate the hit humans too, right not only their 3d model is rotated, by not showing a hit/wounded/flinch animation. The cannonball spawns lower than the cannon muzzle[Image #18], make the cannon wheels turn backwards, when the cannon is moved to due backfire impulse. The game needs a bit more tactical depth for level 2+, there are more and more defenders shooting with magic and cannon balls at the player with every new castle, only killing the defenders early is a valid survival strategy, as too many attack simultanously are hard to defend against. Add 3 difficulty levels with a difficulty button switch like in Mega Droid and on medium the amount of simultanous attacks grow slowly on hard they grow fast over the levels. the player should also be able to expand his castle with coins earned, so he can withstand for longer and be able to have long clashes in the later levels. later castles should have stronger defenses (takes more shots to fully destroy)in the lower half and only with upgrades and precise shooting can be taken down. optimize the game for very weak phones please from the get go, so they can reach 30+ fps consistently, preferably 60(experiment with webworker computation of computation heavy stuff and where it pays off). delete old Mega Droid voice recordings, logos, portraits and unit tests specific to Mega Droid logic and levels and also the 3d models specific to Mega Droid(keep build pipeline and everything securing the architecture and UI consistency code). Follow up with #music-1 and #sound-1 when done with the rest. rename all instances of Ten Seconds To Rule into Castle Boom, also rename all "Mega Droid"/mega-droid to "Castle Boom"/castle-boom ids.
- 20:39 /btw estimated time left?
- 21:22 I chose all sounds on http://127.0.0.1:5393/#sfx, wire them. rmeove hte comic and tow voice-line pdfs and the trailer and shorts and youtube
- 21:22 commit and push afterwards
- 21:28 https://github.com/konstantinsteinmiller/castle-boom.git. the fire magic projectile looks like a 3d model instead of a vfx that turns with is flgith direction, it currently looks stiff
- 21:31 Can we modulate the castle blocks design to use art-style.md and the art reference pictures I gave you [Image #19] [Image #20] [Image #21]. guard the redesign under feature flag VITE_APP_NEW_CASTLE_MODELS=true
- 22:13 rebase main on the latest branch and delete all others but main
- 22:14 show triangle count, draw calls and fps on localhost only.
- 22:16 that part has no collision and no destruction physics[Image #22]
- 22:18 add detailed contribution lists, what contributes how many triangles, trees, castle blocks, interior furniture, background mountains, sky, characters, bricks, fortifications. is everything  rendered even if not yet visible?
- 22:29 button does not fit in[Image #23]. put shadows behind a Feature flag VITE_APP_SHADOWS=true and hide shadows for medium, weak and very weak devices. Update the loader-minigame tower block with the new art-style. can you use GPU instancing to reduce strain on the rendering?(or is it not applicable, but I guess that would not help the weak devices)
- 22:30 yes do stop drawing unseen part,  measure and report in a brave browser report.
- 22:37 during the falling of a tower piece, it can clip into other towers also falling, this is unrealistic and should apply collision physics.
- 22:46 task an opus xHigh effort subagent to gather 10 world-class ideas how to make the game more interesting in the long run. overall the shooting and seeing castles getting destroyed is super satisfying to me personally and I guess most players will enjoy level 1, but how can we make game experience more diversified? Maybe in between each castle siege there is a short cutscene(3-5 seconds explaining in english VO why we attack the next castle), aside from my idea I also need other game concepts that are equally captivating and joyful for an age 10-20 year audience. Dont get too much influenced by suggestion, I need other suggestions that may go other routes. The goal is to maximize the power fantasy of destroying castles and other power fantasies and also absolutely maximizing fun! list 10 such ideas in a structured brave report. Dont include anything that would not pass your test of "Damn, thats soo brilliant and looks like fun, I want to play this, PLEASE!"
- 23:02 do we maybe need to just use other, less big castles for weak devices? Can we build level 2+ with less progression and less castle blocks to not overwhelm the weak devices? e.g. capping characters to max 4 characters shown per castle(lower LOD level for smaller load and displace size) and castles in general consist less blocks and bigger brick (without beveled edges, just 6 planes making up a big brick)
- 23:04 by only apply the less progression and character cap etc for weak and very weak devices only
- 23:11 right now every castle block has a shooting hole[Image #24] (if that contributes a major amount to the triangles count, reduce the amount of them drawn by 50%, e.g. every second Castle block)
- 23:33 commit and push
- 23:46 build "Return to Sender" under the VITE_APP_RETURN_TO_SENDER=true feature flag, otherwise skip this feature. the mobile version is hard to steer the cannon, add a seperate fire button to not have to tap the screen before aiming, so screen movement steers the cannon, the button actives the cannon fire, button in the bottom right with a cannon icon only.
- 23:49 continue

## 2026-12-31

- 00:20 commit and push, turn on all three flags for the website
- 00:23 do #264
- 00:24 I made the repo public
- 00:35 /btw estimated time?
- 00:36 evaluate each of the ideas in #262...#267 and rate them on how strong they are and how well they fit and weather they make the game better in terms of audience 10-20 average playtime and retention. or if the ideas would just take the player away from the actually fun gameplay with the new ideas. Do also web-searches for a more educated guess.
- 00:36 evaluate each of the ideas in #262...#267 and rate them on how strong they are and how well they fit and weather they make the game better in terms of audience 10-20 average playtime and retention. or if the ideas would just take the player away from the actually fun gameplay with the new ideas. Do also web-searches for a more educated guess. Do open a report in brave when done
- 02:21 commit and push the website fix, then start with #265
- 03:43 do build #266 behind a feature flag VITE_APP_RIP_OUT=true, and #267 behind VITE_APP_COMEDY_CUTSCENES=true .
- 15:12 commit and push, do #120 afterwards
- 15:15 add Poki and CG categories and genres and mechanics with highest priority to the description.md like we did e.g. for Mega Droid or Egg Snap
- 15:22 make the Poki screen recordings work.
- 15:33 do build #262 behind a feature flag VITE_APP_BATTLE_MODES=true afterwards.
- 16:07 Find the best performing casual web games with a similar shot castles like this game theme like on Gamesnacks, Poki, Crazygames, Youtube Playables and other web game platforms. Check thoses with the highest retention and
    highest average playtimes. List me at least 20 titles, what their estimated average playtime, D1 retention, D7-30 retention and estimates players daily are and overall likes and plays(good
    estimates are enough). Also for the top 5 ranked, create a full GDD.md detailing all game mechanics and features that drive these games success, also art-style and 3d style. open a structured
    brave browser report when done. how does this game compare to the others, does it has a chance of becoming a successful title? Is it missing something to do so?
- 16:42 do build "The Hatchling" feature fully behind a feature flag VITE_APP_DRAGON=true afterwards. like described in the feature, the dragon must be perfectly animated, no clipping, no stiff or boringly animated body parts, the flying dragon must look realistic, take references from high quality dragon videos, e.g. from hit movies and tv shows like "Game of Thrones". The usage of the fire from the dragon should only become available after a hit/combo meter for the dragon has accumulated after some devastating blows to the enemy. The was that the dragon interacts with the player is: he is found as an egg after defeating the first castle and and hatches, from there on he can only do minimal damage, but if the player keeps loggin in(each new day logged in, makes the dragon grow, in up to 20 steps, after 7 steps hes grown out at 20 steps he is an elder dragon, write the evolution and how it works in to a label in the dragon upgrade menu. paint with art-desk when needed, sculpt with blender a high-poly version of 50k triangles with super clean geometry and derive a low-poly dragon of max 8k poly from the high-poly one by reducing detail and triangles while trying to keep as much detail as possible, sculpt the egg with blender too, max 5k triangles). The fire of the dragon should also be realistic(yet all of this must also be performant on a very weak device, which can handle ~30-50k triangles in the scene and 40-50draw calls, e.g. on a software rasterizer)
- 17:18 /btw estimated time left?
- 17:20 Find the best performing casual web games with a similar shot castles like this game theme like on Gamesnacks, Poki, Crazygames, Youtube Playables and other web game platforms. Check thoses with the highest retention and
    highest average playtimes. List me at least 20 titles, what their estimated average playtime, D1 retention, D7-30 retention and estimates players daily are and overall likes and plays(good
    estimates are enough). Also for the top 5 ranked, create a full GDD.md detailing all game mechanics and features that drive these games success, also art-style and 3d style. open a structured
    brave browser report when done. how does this game compare to the others, does it has a chance of becoming a successful title? Is it missing something to do so? Do it again and leave out all five suggestions from file:///C:/Users/konst/Documents/__p/castle-boom/reports/market-2026-12-31/report.html, I am going to implement 1,3, 5.

## 2027-01-01

- 20:06 the castles dont look crazy built and very unique to me especially on mobile and tablets, especially not on level 1-5(the player should get a "wow that looks weird for a castle, haha I can see a weak point already"), I feel at the very least level 2 and 3 must feel like a very different castle with big towers that collapse epically(must still respect our 30-50k triangles limit for very weak and weak devices.)
- 20:45 after your done with everything: do "Somebody who cheers" and "Somebody to beat"(local 2 player on one screen, that would be a great game mode and perfect for friend play at one PC, local multiplay only available for desktop). I think the enemies damage must at least be doubled against the
    players castle, since the player can shoot down incoming cannonballs
    and magic. Allow the enemy to also shoot down cannonballs of the
    player, but at max 1/4 of all shots and a minimum of 1
    cannonball(chance of 50% that a player cannonball is shoot down during
    attack.), that should make the fights a bit more interesting.  . after that commit and push
- 20:52 ok, the weird builds of the castle was a bad idea the weak points are too weak and only need 1 hit to collapse and the castles now look very unrealistic with shifted block designs that look fake an not how a castle would realistically be able to build or estetically designed[Image #25], I was more thinking of making multiple tower branches which dont need to destroy a big fortified base of multiple rows deep for some towers to collapse earlier.

## 2027-01-02

- 01:17 continue. fix the memory leak. retest slow end of a round. leave the rest switch off. commit and push when done
