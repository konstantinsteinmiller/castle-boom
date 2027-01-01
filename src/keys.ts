// ─── Game-state field catalogue ─────────────────────────────────────────────
//
// Field names INSIDE the single `castle_boom_state` blob (see
// `useGameState.ts`). They are not localStorage keys of their own, but they are
// a contract with every saved game: renaming one strands the progress on it.
//
// Everything is `cb_`-prefixed (`STATE_FIELD_PREFIX`), so
// `SaveMergePolicy.isPayloadKey` allowlists the whole surface with one prefix.

// ─── Headline progress (flat numbers the save-merge score reads) ───────────
//
// Flat numbers, because the save layer scores two snapshots against each other
// without knowing the game's object shapes (`SaveMergePolicy.computeMeta`), and
// a portal plugin (GamePix) reports two of them as score and level.

/** The castle to fight next, 1-based: all before it are down. */
export const CASTLE_KEY = 'cb_castle'
/** Battles fought to their end, won or lost. */
export const BATTLES_KEY = 'cb_battles'
/** Coins, the one currency. */
export const COINS_KEY = 'cb_coins'
/**
 * Epoch ms of the player's last "Reset progress". It rides the blob (and, via
 * `computeMeta`, the meta) to every backend: the merge policy treats a save with
 * a LATER reset as the newer life and lets it beat a bigger score, which is what
 * makes a reset stick instead of the cloud's old progress "winning" it back.
 */
export const RESET_AT_KEY = 'cb_reset_at'

// ─── Structured progress ────────────────────────────────────────────────────

/** `Levels`: how far each of the workshop's upgrades is. */
export const UPGRADES_KEY = 'cb_upgrades'
/** `StatsSave`: lifetime fame, volleys, shooters, play time. */
export const STATS_KEY = 'cb_stats'
/** `Record<string, true | number>`: one-time flags and how often each lesson's move was made. */
export const TUTORIAL_KEY = 'cb_tutorial'
/** `DragonSave` (`data/dragon.ts`): how far he has grown, on which day, what he ate. */
export const DRAGON_KEY = 'cb_dragon'

// ─── Leaderboard identity + posting bookkeeping ─────────────────────────────
//
// In the same blob as everything else, so they ride the cloud save: an id that
// does not survive a device change gives one player two rows on a board.

/** The player's stable leaderboard id: the primary key of their row. */
export const PLAYER_ID_KEY = 'cb_player_id'
/** A name the player chose. Highest precedence. */
export const PLAYER_NAME_KEY = 'cb_player_name'
/** The last display name a platform SDK handed us, remembered. */
export const SDK_NAME_KEY = 'cb_sdk_name'
/** The generated fallback name, minted once and kept. */
export const ANON_NAME_KEY = 'cb_anon_name'
/** The name the board row is currently labelled with, as far as we know. */
export const POSTED_NAME_KEY = 'cb_posted_name'
/** The best score (lifetime fame) the server has ACCEPTED. The whole write rule
 *  is `score > this`, so it may only be set after a confirmed 200. */
export const SUBMITTED_SCORE_KEY = 'cb_submitted_score'
/** The best score the PORTAL's own board accepted: the two boards fail independently. */
export const PORTAL_POSTED_SCORE_KEY = 'cb_portal_posted_score'
/** Whether this player already has a row on the portal's board. */
export const PORTAL_JOINED_KEY = 'cb_portal_joined'

// ─── User settings ──────────────────────────────────────────────────────────

export const SOUND_KEY = 'cb_user_sound_volume'
export const MUSIC_KEY = 'cb_user_music_volume'
export const LANGUAGE_KEY = 'cb_user_language'
/** `true` once the PLAYER picked a language in Options. A stored language
 *  without it (seeded from a portal) is not a choice. */
export const LANGUAGE_CHOSEN_KEY = 'cb_user_language_chosen'
export const DIFFICULTY_KEY = 'cb_user_difficulty'
/** Mobile-only hard audio mute (boolean). */
export const MOBILE_MUTE_KEY = 'cb_mobile_mute'
/** Vibration on / off (boolean). Absent means ON (`useHaptics.ts`). */
export const HAPTICS_KEY = 'cb_user_haptics'
/** Rebound main keys, action → `KeyboardEvent.code` (`engine/keyBindings.ts`). */
export const KEY_BINDINGS_KEY = 'cb_user_key_bindings'
/** Keyboard layout: auto-detect on / off, the manual pick, the layout last
 *  detected from typing (`engine/keyLabels.ts`). */
export const KB_LAYOUT_KEY = 'cb_user_keyboard_layout'
