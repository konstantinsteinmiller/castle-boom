import overrides from 'virtual:asset-overrides'
import { servedPath } from '@/utils/servedPath'

/**
 * ─── Drop-in assets ──────────────────────────────────────────────────────────
 *
 * A file in `public/` under the name of the thing it replaces takes over from
 * the code-made version:
 *
 *   public/audio/sfx/<cue>.mp3             → that sound effect
 *   public/audio/music/<piece>.mp3         → play, boss, victory, defeat
 *   public/images/textures/floor|wall.webp → that level detail map
 *
 * The list is taken at BUILD time (`assetOverridesPlugin` in vite.config.ts),
 * so the game only requests files that exist; a missing one is never a 404.
 * Each map is keyed by the file name without its extension.
 */
const byName = (files: string[], dir: string): Map<string, string> => {
  const base = import.meta.env.BASE_URL
  const m = new Map<string, string>()
  for (const f of files) m.set(f.slice(0, f.lastIndexOf('.')), servedPath(`${base}${dir}/${f}`))
  return m
}

export const SFX_FILES = byName(overrides.sfx, 'audio/sfx')
export const MUSIC_FILES = byName(overrides.music, 'audio/music')
export const TEXTURE_FILES = byName(overrides.textures, 'images/textures')
