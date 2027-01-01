import { Color, DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three'
import { DYES, buildAt, madeOf, shadeAt, type DragonSave } from '../../data/dragon'
import { loadNest } from './nest'
import { DragonRig, type Trick } from './rig'

/**
 * ─── The dragon in his menu ──────────────────────────────────────────────────
 * Himself, alive, on a small canvas of its own (one mesh, one draw), as he is now or
 * will be on a later day. The context is given back when the menu closes.
 */
export interface Portrait {
  show: (step: number, ate: DragonSave['ate']) => void
  /** A finger on him. */
  poke: () => void
  eat: () => void
  dispose: () => void
}
const POKES: readonly Trick[] = ['roar', 'sneeze', 'shake', 'yawn']

export const openPortrait = async (canvas: HTMLCanvasElement, o: { lean: boolean; calm: boolean }): Promise<Portrait> => {
  const nest = await loadNest(o.lean, false)
  const r = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' })
  r.setClearColor(0, 0)
  const scene = new Scene(), cam = new PerspectiveCamera(30, 1, 0.1, 200), rig = new DragonRig(nest.fig, nest.paint)
  const sun = new DirectionalLight('#fff2da', 2.7)
  sun.position.set(6, 11, 9)
  scene.add(new HemisphereLight('#cfe6ff', '#8a7a5a', 1.9), sun, rig.root)
  const look = new Vector3(), eye = new Vector3()
  let size = 1, wantSize = 1, w = 0, h = 0, raf = 0, last = 0, bored = 3, n = 0, turn = 0.55, dead = false

  const fit = (): void => {
    const cw = canvas.clientWidth, ch = canvas.clientHeight, dpr = Math.min(3, window.devicePixelRatio || 1)
    if (!cw || !ch || (cw === w && ch === h)) return
    w = cw; h = ch
    r.setPixelRatio(dpr)
    r.setSize(w, h, false)
    cam.aspect = w / h
    cam.updateProjectionMatrix()
  }
  const frame = (now: number): void => {
    if (dead) return
    raf = requestAnimationFrame(frame)
    const dt = Math.min(0.05, (now - last) / 1000)
    // (A weak device draws him every other time.)
    if (o.lean && dt < 0.03) return
    last = now
    fit()
    if (!w) return
    size += (wantSize - size) * (1 - Math.exp(-dt * 5))
    turn = 0.62 + Math.sin(now * 0.00022) * 0.35
    const t = now * 0.001
    rig.wish.yaw = -0.5 * turn + 0.35 * Math.sin(t * 0.5)
    rig.wish.pitch = 0.08 * Math.sin(t * 0.8)
    if ((bored -= dt) < 0 && !rig.busy) { bored = 4 + Math.random() * 5; rig.do((['yawn', 'flick', 'nod', 'shake'] as const)[Math.floor(Math.random() * 4)]!) }
    rig.step(dt)
    // As far off as he is big, but the small one stays a small one
    const far = 1.5 + 10.6 * Math.pow(size, 0.85), up = 1.55 * size + 0.12
    look.set(0, up, -0.9 * size)
    eye.set(Math.sin(turn) * far, up + far * 0.16, Math.cos(turn) * far)
    // (A narrow box: further off, so that his tail and nose are both in it.)
    if (cam.aspect < 1.3) eye.sub(look).multiplyScalar(1.3 / cam.aspect).add(look)
    cam.position.copy(eye)
    cam.lookAt(look)
    r.render(scene, cam)
  }
  raf = requestAnimationFrame(frame)
  return {
    show: (step, ate) => {
      const b = buildAt(step), m = madeOf({ ate })
      wantSize = b.size
      rig.grow({ ...b, horn: b.horn * (m.food === 'iron' ? 1 + 0.35 * m.much : 1) })
      rig.dye(m.food ? new Color(DYES[m.food]) : null, 0.72 * m.much, shadeAt(step))
    },
    poke: () => { if (!rig.busy) rig.do(POKES[n++ % POKES.length]!) },
    eat: () => { rig.do('nod'); bored = 3 },
    dispose: () => {
      dead = true
      cancelAnimationFrame(raf)
      rig.dispose()
      r.dispose()
      r.forceContextLoss()
    }
  }
}
