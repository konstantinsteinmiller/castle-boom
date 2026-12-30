// Per-project settings for `pnpm deploy:poki` — Castle Boom.
//
// `team` and `gameId` come straight out of the P4D URL of the game's Versions
// page:
//   https://app.poki.dev/<team>/games/<gameId>/versions

export default {
  // The developer team every game of this studio lives under (the same slug as
  // the sibling repos' configs).
  team: 'hyperg8',
  // NOT KNOWN YET, and deliberately not guessed. Until Castle Boom exists in
  // P4D and its uuid is pasted here (or passed as `--game-id <uuid>`), every mode
  // that talks to P4D refuses to start (lib/target.mjs). This repo was forked
  // from a robot shooter and this field used to hold that game's id: an upload with
  // it would have landed in that game's Versions list, so that id is refused.
  // `--gates-only` (offline) needs no id.
  gameId: '19b05d9d-c9e4-447f-81be-1157c98e8d46',
  gameName: 'Castle Boom',

  build: 'pnpm build:poki',
  dist: 'dist',
  // What `build:poki` writes (its tail is `node tools/poki-deploy/pack.mjs`).
  zip: 'dist/castle-boom-poki.zip',

  /** Pack `dist` into `zip` with the pipeline's own zip writer instead of
   *  trusting a shell `tar -a -cf`, which silently produces a TAR named `.zip`
   *  whenever GNU tar wins the PATH. Leave this on. */
  repack: true,
  /** Extra files to keep out of the upload (backups and nested zips are
   *  already excluded). */
  zipExclude: () => false,

  /** What the version is called in P4D. Keep the version number in it — it is
   *  the only thing tying a live build back to a commit. */
  /** The required "what this update includes" multi-select of the Create Version form (names exactly as Poki lists them; `--update-types a,b`
   *  overrides for one run). Unknown names make the upload throw with the list Poki actually offers. */
  updateTypes: ['Bug Fixes'],

  versionName: version => `Castle Boom ${version}`,

  /** Extra hosts the gates and the runtime sweep should accept. Anything here
   *  needs a matching per-URL approval in P4D → Settings → CSP. Castle Boom
   *  makes no external requests on Poki (the leaderboard is baked), so: none. */
  allowHosts: [],

  /** Strings that must never ship in a Poki release — Poki asks for a clean
   *  build, "no debug code, no dev artifacts". The release aliases this tooling
   *  to stubs (src/platforms/policy.ts → vite.config.ts); a QA twin built with
   *  `VITE_POKI_QA_TOOLS=true` keeps it and is REFUSED here, by design. */
  forbidInBundle: [
    { text: '[CHEAT]', why: 'dev cheats, src/use/devCheats.ts' },
    { text: 'ctrl+shift+alt+', why: 'cheat shortcuts, src/game/cheats.ts' },
    { text: 'cmarc', why: 'typed debug-mode toggle, src/use/devCheats.ts' },
    // NOT "cmonc": the cheat panel (#Cheat1) and its typed toggle ship in the
    // release on purpose (src/use/useCheats.ts).
    // NOT the hidden 30-tap interstitial (src/use/useQaAdTrigger.ts): it ships
    // in the release on purpose (src/platforms/policy.ts).
  ],

  qa: {
    playMs: 45000,          // how long the harness actually plays before judging
    // How long to wait for a commercial break. NOTE: this game requests an
    // interstitial only before a castle from the fourth on, 121 s apart
    // (src/use/useAdGate.ts), so a short pass usually sees none and reports the
    // ad steps as unproven. A human can fire one on demand, on the release
    // itself: 30 taps on the top right buttons within 30 s
    // (src/use/useQaAdTrigger.ts).
    adWaitMs: 120000,
    reloadIdleMs: 60000,    // no-input window after an iframe reload; any gameplayStart in it FAILS (sticky activation)
  },

  /** Surfaces this game actually has. They decide whether a checklist step is
   *  "not applicable" or a real question — a game WITH usernames must not have
   *  its profanity-filter step reported as n/a.
   *
   *  Castle Boom has neither on Poki: there is no name-entry UI anywhere
   *  (`setPlayerName` has no caller), and with `VITE_LEADERBOARD_URL` empty the
   *  Poki build shows only a rank badge — the top-100 list, the one place other
   *  players' names appear, is compiled out (`leaderboardListEnabled` is false)
   *  and the baked seed board carries no rows. */
  declares: {
    usernames: false,
    chat: false,
  },

  /** Expressions evaluated INSIDE the game's iframe during the QA pass. */
  hooks: {
    /** A snapshot that must survive a reload. Castle Boom keeps ALL of its
     *  state in ONE localStorage blob, `castle_boom_state`, keyed by `cb_*`
     *  fields (src/keys.ts). Only DURABLE progress is read: what changes with a
     *  battle's end or a purchase, never on a mere reload. `null` when there is
     *  no save yet, which the pass reports as unproven, not as a pass. */
    readProgress: `(() => {
      try {
        const raw = localStorage.getItem('castle_boom_state')
        if (!raw) return null
        const s = JSON.parse(raw)
        return {
          castle: s.cb_castle ?? null,
          battles: s.cb_battles ?? null,
          coins: s.cb_coins ?? null,
          upgrades: Object.values(s.cb_upgrades || {}).reduce((a, n) => a + (Number(n) || 0), 0),
        }
      } catch (e) { return null }
    })()`,

    /** Open the game's rewarded-ad flow. The one rewarded offer (three times the
     *  coins) sits on the results of a won battle, so no expression opens it
     *  from a cold pass: left null, and the step is reported as unproven. */
    triggerRewarded: null,
  },
}
