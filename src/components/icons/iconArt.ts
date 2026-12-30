import type { GameIconName } from './iconNames'

/** Every painted icon's address, found at build time: a missing one is a failed test, never a request that fails. */
const FILES = import.meta.glob<string>('../../assets/icons/*.webp', { eager: true, query: '?url', import: 'default' })
export const ICON_ART: Record<string, string> = Object.fromEntries(Object.entries(FILES).map(([p, url]) => [p.replace(/^.*\/|\.webp$/g, ''), url]))
export const iconArt = (name: GameIconName): string => ICON_ART[name] ?? ''
