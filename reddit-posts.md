# Reddit posts

Drafts, ready to paste. Nothing here has been posted.

---

## Before / after: the sculpted bosses (#234)

Suggested subreddits: r/ClaudeAI, r/aigamedev, r/threejs, r/IndieDev. Attach the
video (`preview-videos/boss-evolution.mp4`), or for a gallery post the overview
`promotion/bosses/bosses-old-vs-new.jpg` first, then `minibosses-old-vs-new.jpg` and
`enemies-old-vs-new.jpg` next to it, and then stills from
`promotion/bosses/compare/` (Blaze, Frost, Arc Spider, Lodestone Golem and Dr. Vex
show the difference best).

**Title:** I let Claude Opus 5.6 re-sculpt all 21 bosses of my browser game. Before / after

**Body:**

Hi all! I'm making a 3D action platformer for the browser:
you play a robot with an arm cannon, fighting your way through
ten robot-boss sectors.

Until a few weeks ago every boss was built purely in code: spheres, capsules and
cylinders stuck together in three.js. It worked, it was small and it was fast, but
next to each other they all looked like the same little toy in a different
colour.

So I gave Claude Opus 5.6 access to Blender (over the Blender MCP) and let it
**sculpt every boss again**, one by one. In the video the old one is on the left, the new
one on the right, same room, same attack, same moment.

What changed:

- **Shape first**: every boss has a silhouette you can tell apart in black. The
  Blaze Master is on fire, the Frost Master wears a crown of icicles, the Arc
  Spider finally looks like something you don't want in your bedroom
- **About 10k → 19k triangles** for the sector bosses. The mini-bosses kept about the
  same count (10-15k → 11-16k) and look so much better anyway, and Dr. Vex even went
  down from 41k to 15k
- **A light version of each one** for weak phones and laptops, so it still runs
  in the browser
- **Same bones, same attacks**: the fights didn't get harder, they just got
  prettier

How it went: I described the boss, Claude sculpted it, looked at its own renders,
fixed it, and I sent it back with notes like "the ice claws are on the wrong way
around" or "his shoulders should be flames". Some were great on the first try,
others took a few rounds.

To be fair to the old ones: the attack effects and the animations were reworked too, and you
see the new ones on both sides. Only the models differ.

I'd love to hear from you:

- **Which boss gained the most?** And is there one where you like the old one better?
- **Does it still look like one game**, or does somebody fall out of the style?

Thanks a lot. Happy to answer anything about the workflow in the comments!

---

### Notes (not part of the post)

- Most subreddits want one sentence on your own part in it: "I'm the developer" is in the
  first line; add the game's link as a comment, not in the post, where the rules
  forbid self-promotion. r/IndieDev and r/gamedev can be harsh on AI work: post in
  r/ClaudeAI or r/aigamedev first.
- The triangle numbers are the ones shown in the video (measured in the boss lab, full
  quality).
