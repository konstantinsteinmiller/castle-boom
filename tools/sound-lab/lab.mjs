#!/usr/bin/env node
// The sound lab: a page to listen to the three versions of each track and the five designs of each effect, and to choose. The choice is
// kept in picks.json next to this file, and "Use these in the game" (or `install`) puts the chosen files where the game looks for them.
//   node tools/sound-lab/lab.mjs serve [music|sfx] [--no-open]     the page, on this machine only
//   node tools/sound-lab/lab.mjs install                           picks.json → public/audio/music and public/audio/sfx
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { copyFileSync, createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CUES } from './designs.mjs'

const HERE = dirname(fileURLToPath(import.meta.url)); const ROOT = join(HERE, '..', '..'); const OUT = join(HERE, 'out'); const PICKS = join(HERE, 'picks.json')
const { MASTERS } = await import('../music/lib/paths.mjs')
const json = p => JSON.parse(readFileSync(p, 'utf8'))
const TRACKS = [['play', 'Normal play', 'every castle but the fifth ones, the results and the workshop'], ['boss', "The king's castle", 'every fifth castle']]
const STINGS = ['victory', 'defeat']
/** What is recommended until somebody has listened: picks.json only holds what was chosen, `advice` fills the rest. */
const { ADVICE } = await import('./advice.mjs')
const chosen = () => { const p = existsSync(PICKS) ? json(PICKS) : {}; return { music: { ...ADVICE.music, ...p.music }, sfx: { ...Object.fromEntries(CUES.map(c => [c.id, ADVICE.sfx[c.id] ?? 0])), ...p.sfx } } }
const clean = p => { const music = {}; const sfx = {}; for (const [slot] of TRACKS) if (/^[abc]$/.test(p?.music?.[slot] ?? '')) music[slot] = p.music[slot]; for (const c of CUES) { const v = p?.sfx?.[c.id]; if (Number.isInteger(v) && v >= 0 && v < 5) sfx[c.id] = v } return { music, sfx } }

function install () {
  const pick = chosen(); const to = join(ROOT, 'public', 'audio'); mkdirSync(join(to, 'music'), { recursive: true }); mkdirSync(join(to, 'sfx'), { recursive: true }); let bytes = 0
  const put = (from, name) => { copyFileSync(from, join(to, name)); bytes += statSync(from).size }
  for (const [slot] of TRACKS) put(join(OUT, 'music', 'audio', `${slot}-${pick.music[slot]}.mp3`), `music/${slot}.mp3`)
  for (const s of STINGS) put(join(OUT, 'music', 'audio', `${s}.mp3`), `music/${s}.mp3`)
  for (const c of CUES) put(join(OUT, 'sfx', `${c.id}-${pick.sfx[c.id]}.mp3`), `sfx/${c.id}.mp3`)
  return `Installed: ${pick.music.play.toUpperCase()} for play, ${pick.music.boss.toUpperCase()} for the king, ${CUES.length} effects (${(bytes / 1e6).toFixed(1)} MB).`
}

const songs = Object.fromEntries(await Promise.all(TRACKS.flatMap(([slot]) => ['a', 'b', 'c'].map(async v => [`${slot}-${v}`, (await import(`../music/songs/${slot}-${v}.mjs`)).default]))))

const facts = () => ({
  tracks: TRACKS.map(([slot, title, when]) => ({ slot, title, when, advice: ADVICE.music[slot], versions: ['a', 'b', 'c'].map(v => { const s = json(join(MASTERS, `${slot}-${v}.stats.json`)); const song = songs[`${slot}-${v}`]; return { v, parts: song.sections.map(p => ({ id: p.id, bars: p.bars })), name: s.name, note: s.note, bpm: s.bpm, seconds: s.seconds, lufs: s.decoded.lufs, peak: s.decoded.truePeakDb, mb: +(s.bytes / 1e6).toFixed(2) } }) })),
  stings: STINGS.map(id => { const s = json(join(MASTERS, `${id}.stats.json`)); return { id, name: s.name, note: s.note, seconds: s.seconds } }),
  cues: CUES.map(c => ({ id: c.id, group: c.group, title: c.title, when: c.when, loop: !!c.loop, advice: ADVICE.sfx[c.id] ?? 0, names: json(join(OUT, 'sfx', `${c.id}.json`)).map(f => f.name) })),
  picks: existsSync(PICKS) ? json(PICKS) : { music: {}, sfx: {} }
})


const [verb, ...rest] = process.argv.slice(2); const tab = rest.find(a => a === 'music' || a === 'sfx') ?? 'music'
if (verb === 'install') console.log(install())
else if (verb === 'serve') {
  const token = randomBytes(8).toString('hex')
  const server = createServer((q, a) => {
    const url = new URL(q.url, 'http://x'); const say = (code, type, body) => { a.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' }); a.end(body) }
    if (q.headers.host !== `127.0.0.1:${server.address().port}`) return say(403, 'text/plain', 'no')
    if (q.method === 'POST') { // only the page itself may save: it knows the token
      if (q.headers['x-lab'] !== token) return say(403, 'text/plain', 'no')
      let b = ''; q.on('data', d => { b += d; if (b.length > 1e5) q.destroy() }); q.on('end', () => { try { writeFileSync(PICKS, JSON.stringify(clean(JSON.parse(b)), null, 1) + '\n'); say(200, 'text/plain', url.pathname === '/install' ? install() : 'Saved.') } catch (e) { say(500, 'text/plain', `Not saved: ${e.message}`) } }); return
    }
    if (url.pathname === '/') return say(200, 'text/html; charset=utf-8', readFileSync(join(HERE, 'page.html'), 'utf8').replace('"@DATA@"', JSON.stringify({ ...facts(), token }).replaceAll('<', '\\u003c')))
    const m = /^\/(music\/audio|sfx)\/([A-Za-z0-9-]+\.mp3)$/.exec(url.pathname); const f = m && join(OUT, m[1], m[2])
    if (!f || !existsSync(f)) return say(404, 'text/plain', 'not here')
    a.writeHead(200, { 'content-type': 'audio/mpeg', 'content-length': statSync(f).size, 'cache-control': 'no-store' }); createReadStream(f).pipe(a)
  })
  server.listen(Number(process.env.LAB_PORT) || 0, '127.0.0.1', () => {
    const at = `http://127.0.0.1:${server.address().port}/#${tab}`; console.log(`Sound lab: ${at}\nStop it with Ctrl+C.`)
    if (!process.argv.includes('--no-open')) spawn(process.platform === 'win32' ? 'explorer' : process.platform === 'darwin' ? 'open' : 'xdg-open', [at], { detached: true, stdio: 'ignore' }).unref()
  })
} else console.log('lab.mjs serve [music|sfx] | install')
