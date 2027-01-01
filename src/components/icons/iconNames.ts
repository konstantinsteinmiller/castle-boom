/**
 * ─── The painted icons ──────────────────────────────────────────────────────
 *
 * One closed list of every icon the interface shows; each is a painting,
 * `src/assets/icons/<name>.webp` (tests/ui/paintedKit.test.ts holds the two
 * together). It lives in its own module so a component can import the TYPE
 * for a prop, and so a typo in a call site is a compile error instead of a
 * silently blank button. New ones: `tools/art-desk/ui-kit.mjs` paints,
 * `tools/ui-kit/cut.py` cuts.
 */
export const GAME_ICON_NAMES = [
  // Buttons
  'play', 'pause', 'forward', 'down', 'close', 'settings', 'leaderboard', 'sound', 'sound-off', 'flag',
  // What a battle brings
  'coin', 'star', 'star-empty', 'trophy', 'crown', 'party',
  // The battle: the enemy's castle, the player's fort, who shoots, what flies, what stops it
  'castle', 'fort', 'cannon', 'mage', 'frost', 'ball', 'volley', 'stopped', 'helmet', 'ruin', 'harpoon',
  // The workshop
  'powder', 'blast', 'bastion', 'walls', 'swivel', 'plunder',
  // The dragon: himself, his egg, his fire, what he eats
  'dragon', 'egg', 'dragonfire', 'meat-ice', 'meat-iron', 'meat-gold',
  // Two players: who is who, and the duel itself
  'player-blue', 'player-red', 'duel',
  // How hard it is
  'easy', 'medium', 'hard',
  // Notices, and the rewarded video
  'warning', 'video'
] as const

/** Shown only where there is a dragon (VITE_APP_DRAGON). */
export const DRAGON_ICONS: readonly (typeof GAME_ICON_NAMES)[number][] = ['dragon', 'egg', 'dragonfire', 'meat-ice', 'meat-iron', 'meat-gold']
/** Shown only where two can play (VITE_APP_TWO_PLAYERS). */
export const DUEL_ICONS: readonly (typeof GAME_ICON_NAMES)[number][] = ['player-blue', 'player-red', 'duel']

export type GameIconName = (typeof GAME_ICON_NAMES)[number]
