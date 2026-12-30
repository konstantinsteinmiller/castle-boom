/** Every moment of the loader's mini-game side by side (dev server only): `loader.html?foe=1&from=0&step=0.0333&n=30&do=0.1p,0.7r` (p: press, r: release; seconds). */
import { play } from '@/utils/loaderGame/play'

const q = new URLSearchParams(location.search)
const num = (k: string, d: number): number => Number(q.get(k) ?? d)
let now = 0
const due: FrameRequestCallback[] = []
performance.now = () => now * 1000
window.requestAnimationFrame = (f) => { due.push(f); return due.length }
const canvas = document.createElement('canvas')
document.body.style.setProperty('--n', String(num('cols', 5)))
const game = play(canvas, { start: num('foe', 1), calm: false, smooth: true, w: num('w', 760), h: num('w', 760) / 2 }, (what) => {
  if (what !== 'up') return true
  setTimeout(() => {
    const acts = (q.get('do') ?? '0.1p,0.15r').split(',').map(s => ({ t: parseFloat(s), down: s.endsWith('p') }))
    const step = num('step', 1 / 30), from = num('from', 0), fine = 1 / 60
    let shown = from
    for (let k = 0; shown < from + step * num('n', 30) - 1e-6; k++) {
      now = k * fine
      while (acts.length && acts[0]!.t <= now + 1e-6) { const a = acts.shift()!; if (a.down) game.press(); else game.release(true) }
      due.splice(0).forEach(f => f(now * 1000))
      if (now + 1e-6 < shown) continue
      const f = document.createElement('figure'), i = new Image(), c = document.createElement('figcaption')
      i.src = canvas.toDataURL(); c.textContent = now.toFixed(2)
      f.append(i, c); document.body.append(f)
      shown += step
    }
    document.title = 'ready'
  })
  return true
})
