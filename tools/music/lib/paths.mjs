// Where the heavy, never-committed things live: sample libraries, stems and WAV masters. All of it OUTSIDE the repository.
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const HERE = join(dirname(fileURLToPath(import.meta.url)), '..')
export const ROOT = join(HERE, '..', '..')
export const CACHE = process.env.CASTLE_BOOM_MUSIC_CACHE || join(homedir(), '.cache', 'castle-boom-music')
/** The orchestra, the choir and the band were fetched for earlier games and are only read from there. */
const COURT = process.env.CASTLE_BOOM_ORCHESTRA || join(homedir(), '.cache', 'ten-seconds-music')
export const DL = join(COURT, 'dl')
export const LIB = join(COURT, 'lib')
export const WORK = join(CACHE, 'work') // per-song MIDI stems + raw sampler renders
export const MASTERS = join(CACHE, 'masters') // 24-bit WAV masters
export const BAND = process.env.CASTLE_BOOM_BAND || join(homedir(), '.cache', 'speed-miner-music')
export const SFIZZ = join(BAND, 'dl', 'sfizz', 'bin', 'Release', 'sfizz_render.exe')
export const REPORT = join(ROOT, 'tools', 'sound-lab', 'out', 'music')
export const SR = 48000
