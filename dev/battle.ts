/** A battle without the shell (dev server only): `battle.html?n=1`. `__b.run(s)` plays s seconds, `__b.snap()` is the picture. */
import { getRenderer } from '@/game/engine/renderer'
import { BattleMode } from '@/game/battle/mode'
import { readFigure } from '@/game/battle/rig'
import { castlePlan } from '@/game/data/castles'
import { noLevels } from '@/game/data/upgrades'
import type { Difficulties } from '@/utils/enums'
import { hud } from '@/game/battle/hud'
import type { DeviceTier } from '@/game/engine/sceneTier'
import { PCFShadowMap } from 'three'

const q = new URLSearchParams(location.search)
const r = getRenderer()
document.body.append(r.domElement)
r.domElement.style.cssText = 'width:100%;height:100%;display:block'
r.shadowMap.type = PCFShadowMap
r.setSize(innerWidth, innerHeight, false)
const weak = q.get('tier') === 'weak'
const get = async (who: string) => readFigure(await (await fetch(`/src/assets/models/${weak && q.get('bricks') !== 'fine' ? 'lean/' : ''}cast-${who}.glb`)).arrayBuffer())
const start = async () => {
  const [gunner, cannoneer, mage, king] = await Promise.all(['gunner', 'cannoneer', 'mage', 'king'].map(get))
  const n = Number(q.get('up') ?? 0)
  const mode = new BattleMode(castlePlan(Number(q.get('n') ?? 1), 0, (q.get('d') ?? 'medium') as Difficulties, q.has('small') ? q.get('small') === '1' : weak), { ...noLevels(), balls: Number(q.get('balls') ?? 5) - 3, powder: n, shell: Math.floor(n / 3), walls: n, guard: Number(q.get('guard') ?? Math.min(5, Math.floor(n / 2))), fort: Number(q.get('fort') ?? Math.min(8, Math.floor(n / 2))) }, {
    tier: (q.get('tier') ?? 'strong') as DeviceTier, calm: false, quick: q.has('quick'),
    // (`?step=7&food=ice`: with a dragon of that step; step=0: his egg)
    dragon: q.has('step') ? { step: Number(q.get('step')), meter: 1, ate: { ice: 0, iron: 0, gold: 0, ...(q.get('food') ? { [q.get('food')!]: 9 } : {}) } } : null
  })
  const t0 = performance.now()
  await mode.build({ gunner: gunner!, cannoneer: cannoneer!, mage: mage!, king: king! }, () => {}, () => {})
  console.log('built', Math.round(performance.now() - t0), 'ms')
  mode.resize(innerWidth, innerHeight)
  mode.onResult = res => console.log('result', JSON.stringify(res))
  mode.enter()
  const run = (s: number) => {
    const n = Math.round(s * 60)
    let worst = 0, sum = 0
    for (let k = 0; k < n; k++) { const t = performance.now(); mode.render(0, 1 / 60); const d = performance.now() - t; worst = Math.max(worst, d); sum += d }
    return `${hud.phase} castle ${hud.castle01.toFixed(2)} fort ${hud.fort01.toFixed(2)} | cpu ${(sum / n).toFixed(1)}/${worst.toFixed(0)} ms, ${r.info.render.calls} calls ${r.info.render.triangles} tris`
  }
  const snap = () => { mode.render(0, 0); return r.domElement.toDataURL('image/jpeg', 0.9) }
  Object.assign(window, { __b: { mode, hud, run, snap } })
  document.title = 'ready'
  if (q.has('live')) { let last = performance.now(); const f = (t: number) => { requestAnimationFrame(f); mode.render(0, (t - last) / 1000); last = t }; requestAnimationFrame(f) }
}
void start()
