/** Our people in the rubble at the end of a won battle (`cheer.ts`): VITE_APP_CHEER; `?cheer=on|off` pins it for a look. */
const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('cheer')
/** From their first step to the flag in the ground, and until the picture goes on (s). */
export const FLAG_AT = 2.5
export const CHEERS_FOR = 5
export const cheers = { on: asked ? asked === 'on' : import.meta.env.VITE_APP_CHEER === 'true' }
