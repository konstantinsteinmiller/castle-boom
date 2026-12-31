/**
 * ─── Why this castle has to go (VITE_APP_COMEDY_CUTSCENES) ───────────────────
 *
 * As the camera comes up to the king before a castle's first battle, he boasts of
 * what he has done to our gunner: one picture in a speech bubble, no words. When his
 * castle has come down, the gunner's bubble shows what he got for it. The pictures
 * are painted (`src/assets/gags`, cut by `tools/ui-kit/cut.py`).
 */
const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('comedy')
/** (`?comedy=on|off` pins it for a look.) */
export const gags = { on: asked ? asked === 'on' : import.meta.env.VITE_APP_COMEDY_CUTSCENES === 'true' }

/** He called our gunner a donkey; the food was bad; he spat on the boots; ate the cake; emptied the purse; tore the love letter. */
export const GAGS = ['donkey', 'food', 'boot', 'cake', 'purse', 'letter'] as const
export type Gag = (typeof GAGS)[number]
/** A castle always has the same one, however often it is played; neighbours never share it. */
export const gagFor = (castle: number): Gag => GAGS[(Math.max(1, Math.floor(castle)) - 1) % GAGS.length]!

/** Into the flight up to him the bubble opens (s), and so long it stands before the camera goes on. */
export const GAG_AT = 1.15
export const GAG_FOR = 1.75

const FILES = import.meta.glob<string>('../../assets/gags/*.webp', { eager: true, query: '?url', import: 'default' })
const ART: Record<string, string> = Object.fromEntries(Object.entries(FILES).map(([p, url]) => [p.replace(/^.*\/|\.webp$/g, ''), url]))
export const gagArt = (gag: Gag, paid: boolean): string => ART[paid ? `${gag}-paid` : gag] ?? ''

/** Both pictures of a castle, while it is being built: never one more. */
export const loadGag = (castle: number): void => {
  if (!gags.on || typeof Image === 'undefined') return
  for (const paid of [false, true]) { const i = new Image(); i.src = gagArt(gagFor(castle), paid); void i.decode?.().catch(() => { /* the bubble tries again */ }) }
}
