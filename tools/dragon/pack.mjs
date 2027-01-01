// The baked paintings as webp, whole and half size: node tools/dragon/pack.mjs <folder with paint.rgb, normal.rgb and the glbs> <out folder>
import { copyFileSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import sharp from 'sharp'
const [from, to] = process.argv.slice(2), S = 1024
mkdirSync(to, { recursive: true })
const raw = (n) => sharp(readFileSync(`${from}/${n}.rgb`), { raw: { width: S, height: S, channels: 3 } })
await raw('paint').webp({ quality: 86, effort: 6 }).toFile(`${to}/dragon.webp`)
await raw('paint').resize(512, 512, { kernel: 'lanczos3' }).webp({ quality: 84, effort: 6 }).toFile(`${to}/dragon-lean.webp`)
await raw('normal').webp({ quality: 80, effort: 6, smartSubsample: true }).toFile(`${to}/dragon-relief.webp`)
for (const n of ['dragon', 'dragon-lean']) copyFileSync(`${from}/${n}.glb`, `${to}/${n}.glb`)
for (const n of ['dragon.webp', 'dragon-lean.webp', 'dragon-relief.webp', 'dragon.glb', 'dragon-lean.glb']) console.log(n, Math.round(statSync(`${to}/${n}`).size / 1024), 'KB')
