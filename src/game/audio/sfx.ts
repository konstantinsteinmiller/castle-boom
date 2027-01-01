/**
 * SFX entry point. Every sound goes through `sfx(name, pan, gain)`; the
 * synthesizer behind it (`synth.ts`) lands in the audio chunk. Until then this
 * is a registry it plugs into, so call sites are already final.
 *
 * `muffle` (0..1) low-passes the sound: something far off, or behind a wall.
 */
export type SfxName =
  // The player's cannon and what its balls do
  | 'fuse' | 'cannon' | 'thud' | 'wallHit' | 'brickFall' | 'crumble' | 'creak' | 'rumble' | 'bigFall'
  // The people on the walls
  | 'horn' | 'wail' | 'charge' | 'cannonFar' | 'fireball' | 'iceCast' | 'ouch'
  // The enemy's turn
  | 'swivel' | 'shotDown' | 'fortHit' | 'fireHit' | 'iceHit' | 'iceCrack' | 'denied' | 'clang'
  // The dragon: small, grown, his fire, his wings, and the egg he came out of
  | 'dragonPeep' | 'dragonRoar' | 'dragonFire' | 'wingBeat' | 'eggCrack'
  // Our own people, once it is won
  | 'hurray'
  // Coins and menus
  | 'coins' | 'upgrade' | 'uiClick' | 'uiOpen' | 'uiClose'

type Player = (name: SfxName, pan: number, gain: number, muffle: number) => void
let player: Player | null = null

export const setSfxPlayer = (p: Player | null): void => { player = p }

export const sfx = (name: SfxName, pan = 0, gain = 1, muffle = 0): void => {
  player?.(name, Math.max(-1, Math.min(1, pan)), gain, Math.max(0, Math.min(1, muffle)))
}
