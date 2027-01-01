// The dragon alone, posed by hand: dragon.html?lean=1&step=7. `window.__d(poses)` draws rows of moments for a contact sheet.
import { AmbientLight, Color, DirectionalLight, GridHelper, HemisphereLight, PerspectiveCamera, Scene, TextureLoader, Vector3, WebGLRenderer } from 'three'
import { DragonRig, readDragon, type Trick, type Wish } from '../src/game/battle/dragon/rig'
import { buildAt } from '../src/game/data/dragon'
const q = new URLSearchParams(location.search), lean = q.get('lean') === '1'
const U = (n: string) => new URL(`../src/assets/models/dragon/${n}`, import.meta.url).href
const r = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setPixelRatio(1); document.body.append(r.domElement)
const scene = new Scene(); scene.background = new Color('#8fc4e6')
scene.add(new HemisphereLight('#cfe6ff', '#8a7a5a', 1.5), new AmbientLight('#fff', 0.15)); const sun = new DirectionalLight('#fff2da', 2.6); sun.position.set(-6, 12, 8); scene.add(sun)
const grid = new GridHelper(40, 40, '#557', '#79a'); scene.add(grid)
const cam = new PerspectiveCamera(35, 1, 0.1, 200)
void (async () => {
  const L = new TextureLoader(), tex = async (n: string) => { const t = await L.loadAsync(U(n)); t.flipY = false; t.anisotropy = 4; return t }
  const fig = readDragon(await (await fetch(U(lean ? 'dragon-lean.glb' : 'dragon.glb'))).arrayBuffer())
  const paint = { map: await tex(lean ? 'dragon-lean.webp' : 'dragon.webp'), relief: lean ? null : await tex('dragon-relief.webp') }
  let d = new DragonRig(fig, paint)
  type Shot = { step?: number; wish?: Partial<Wish>; now?: boolean; run?: number; phase?: number; trick?: Trick; at?: number; bank?: number; climb?: number; fire?: number; heat?: number; eye?: [number, number, number]; look?: [number, number, number]; y?: number; norm?: boolean }
  const w = window as unknown as Record<string, unknown>
  w.__rig = () => d
  w.__d = (shots: Shot[], W: number, H: number, cols: number) => {
    const rows = Math.ceil(shots.length / cols); r.setSize(W * cols, H * rows); r.autoClear = false; r.setScissorTest(true); r.clear()
    shots.forEach((s, n) => {
      scene.remove(d.root); d = new DragonRig(fig, paint); scene.add(d.root); const b = buildAt(s.step ?? 7); d.grow(s.norm === false ? b : { ...b, size: 1 })
      d.root.position.y = s.y ?? ((s.wish?.air ?? 0) > 0.5 ? 3 : 0); grid.visible = !((s.wish?.air ?? 0) > 0.5)
      Object.assign(d.wish, s.wish ?? {}); Object.assign(d.now, s.wish ?? {}); d.bank = s.bank ?? 0; d.climb = s.climb ?? 0; d.fire = s.fire ?? -1; d.heat = s.heat ?? 0
      for (let t = 0; t < (s.run ?? 1.5); t += 1 / 60) d.step(1 / 60)
      if (s.trick) { d.do(s.trick); for (let t = 0; t < (s.at ?? 0.5); t += 1 / 60) d.step(1 / 60) }
      if (s.phase !== undefined) { for (let k = 0; k < 400 && Math.abs(d.phase - s.phase) > 0.012; k++) d.step(1 / 240) }
      cam.aspect = W / H; cam.updateProjectionMatrix(); const e = s.eye ?? [11, 5, 12], a = s.look ?? [0, d.root.position.y + ((s.wish?.air ?? 0) > 0.5 ? 0 : 1.2), -0.8]; cam.position.set(...e); cam.lookAt(new Vector3(...a))
      const x = (n % cols) * W, y = (rows - 1 - Math.floor(n / cols)) * H; r.setViewport(x, y, W, H); r.setScissor(x, y, W, H); r.render(scene, cam)
    })
  }
  document.title = 'ready'
})()
