// Exploring takes for a cut (`--cut cut-explore.mjs --draft --sheet`): every
// candidate shot filmed long, a contact sheet each, to pick `skip` and `bars`.
import { BPM, BAR_S, VOICE_DIR } from './cut.mjs'
export { BPM, BAR_S, VOICE_DIR }
const ids = (process.env.EXPLORE ?? 'brawl,blazefight,volt,neonboss,rotorboss,golem,shatter,challenge,vex,gmrise,prism,gmcore,rotor,secret,capsule,parry').split(',')
export const CUT = { shots: ids.map(id => ({ id, bars: 4 })), endCard: { bars: 1, vo: [] }, levels: { music: -23, sfx: -16, voice: -15, master: -14, duckDb: 7 } }
