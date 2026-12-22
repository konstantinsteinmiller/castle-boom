// The takes behind the 15-second Shorts pack (`shorts15.mjs`): every shot
// filmed long once, at the Shorts' 1080x1920, so each variant cuts its own
// window from it (`--cut cut-takes15.mjs --work shorts15 --record-only`).
// The story films keep their interface (`clean: false`).
import { BPM, BAR_S, VOICE_DIR } from './cut.mjs'
export { BPM, BAR_S, VOICE_DIR }
const LONG = { intro: 32, ending: 18 }
const STORY = new Set(['intro', 'ending'])
const ids = (process.env.TAKES ?? 'intro,ending,brawl,blazefight,volt,neonboss,rotorboss,golem,shatter,challenge,vex,gmrise,prism,gmcore,rotor').split(',')
export const CUT = {
  shots: ids.map(id => ({ id, bars: LONG[id] ?? 4, ...(STORY.has(id) ? { clean: false } : {}) })),
  endCard: { bars: 1, vo: [] },
  levels: { music: -23, sfx: -16, voice: -15, master: -14, duckDb: 7 }
}
