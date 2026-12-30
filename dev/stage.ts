/** A bench for the eye (dev server only): `stage.html?view=castle|fort|wide&n=6` or `?view=cast&who=gunner&move=gunnerFire`. */
import { AmbientLight, Color, DirectionalLight, HemisphereLight, Mesh, PCFShadowMap, PerspectiveCamera, Scene, Vector3 } from 'three'
import { getRenderer } from '@/game/engine/renderer'
import { Building, Kit, castleOf, fortLook, fortOf, lookOf, type AnyPart } from '@/game/battle/building'
import { kitMaterial, part, type PartId } from '@/game/battle/kit'
import { Debris } from '@/game/battle/debris'
import { Sight } from '@/game/battle/sight'
import { FORT_Z, Land } from '@/game/battle/land'
import { castlePlan, fortPlan } from '@/game/data/castles'
import { makeBanner } from '@/game/battle/banner'
import { readFigure, Rig } from '@/game/battle/rig'
import { MOVES, type MoveId } from '@/game/battle/moves'

const q = new URLSearchParams(location.search)
const view = q.get('view') ?? 'castle'
/** `&lean=1`: as a weak device has it. */
const lean = q.has('lean')
const r = getRenderer()
document.body.append(r.domElement)
r.domElement.style.cssText = 'width:100%;height:100%;display:block'
r.shadowMap.enabled = true
r.shadowMap.type = PCFShadowMap
const w = innerWidth, h = innerHeight
r.setSize(w, h, false)
const scene = new Scene()
const cam = new PerspectiveCamera(Number(q.get('fov') ?? 45), w / h, 0.5, 900)

let kitNow: Kit | null = null

const run = async () => {
  if (view === 'cast') {
    scene.background = new Color('#8fa0b8')
    scene.add(new HemisphereLight('#dfeaff', '#8a78a8', 1.7))
    const sun = new DirectionalLight('#fff0d8', 2.2); sun.position.set(-3, 6, 5); scene.add(sun)
    const who = q.get('who') ?? 'gunner'
    const fig = readFigure(await (await fetch(`/src/assets/models/${lean ? 'lean/' : ''}cast-${who}.glb`)).arrayBuffer())
    const id = (q.get('move') ?? 'gunnerIdle') as MoveId
    const n = Number(q.get('n') ?? 8)
    const yaw = Number(q.get('yaw') ?? 0.5)
    for (let k = 0; k < n; k++) {
      const rig = new Rig(fig, MOVES[id], 1, 0)
      rig.wind = 0.4
      const t = MOVES[id].dur * k / (MOVES[id].loop ? n : n - 1)
      for (let a = 0; a < 20; a++) rig.update(t / 20)
      rig.root.position.x = (k - (n - 1) / 2) * 0.95
      rig.root.rotation.y = yaw
      scene.add(rig.root)
    }
    cam.fov = 20
    cam.position.set(0, 0.8, 1.6 / Math.tan(0.1745) * 0.5 * Math.max(1, n * 0.95 / (1.6 * w / h)))
    cam.lookAt(0, 0.72, 0)
  } else if (view === 'parts') {
    // Parts side by side: `&ids=room0,room1,cone`
    scene.background = new Color('#8fa0b8')
    scene.add(new HemisphereLight('#dfeaff', '#8a78a8', 1.7))
    const sun = new DirectionalLight('#fff0d8', 2.6); sun.position.set(-4, 7, 9); sun.castShadow = true; scene.add(sun)
    const ids = (q.get('ids') ?? '').split(',') as PartId[], cols = Number(q.get('cols') ?? 4)
    ids.forEach((id, n) => {
      const m = new Mesh(part(id, lean), kitMaterial(lean))
      m.position.set((n % cols - (cols - 1) / 2) * 5, -Math.floor(n / cols) * Number(q.get('row') ?? 5), 0)
      m.rotation.y = Number(q.get('yaw') ?? 0.35)
      scene.add(m)
    })
    const rows = Math.ceil(ids.length / cols), tall = rows * Number(q.get('row') ?? 5)
    cam.position.set(0, 4 - tall / 2 + 2, Math.max(tall * 1.25, cols * 5.2 / (w / h) * 1.22)); cam.lookAt(0, 4.3 - tall / 2, 0)
  } else {
    const plan = castlePlan(Number(q.get('n') ?? 6))
    const s = castleOf(plan), home = fortPlan(Number(q.get('fort') ?? 0))
    const f = fortOf(home, FORT_Z)
    const look = lookOf(plan), mine = fortLook(home)
    const need = new Map<AnyPart, number>([['brick', 1500]])
    Building.need(s, look, need); Building.need(f, mine, need)
    const kit = kitNow = new Kit(need, makeBanner(plan.color))
    const debris = new Debris(3000, () => [s, f])
    const b = new Building(kit, s, look, debris, 0.6)
    new Building(kit, f, mine, debris, 0.6)
    const land = new Land(plan.land, plan.n, true, s.wide * 2)
    scene.add(kit.root, debris.mesh, land.root)
    scene.fog = land.fog
    scene.add(new HemisphereLight(land.look.skyLight, land.look.groundLight, land.look.ambient))
    const sun = new DirectionalLight(land.look.sun, land.look.sunPower)
    sun.position.set(-50, 70, 84); sun.target.position.set(0, 0, 22)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    Object.assign(sun.shadow.camera, { left: -62, right: 62, top: 62, bottom: -52, near: 10, far: 220 })
    sun.shadow.normalBias = 0.12
    scene.add(sun, sun.target)
    if (q.get('hit')) {
      const c = s.get((s.wide - 1) / 2 + 1, 0, 2) ?? s.cells[0]!
      for (let k = 0; k < Number(q.get('hit')); k++) {
        const at = s.strike(s.cx(c), 9, 30, s.cx(c), 9, -40)
        if (!at) break
        for (const x of s.blast(at.x, at.y, at.z, 50, 3.6)) { if (x.killed) b.shatter(x.cell, at.x, at.y, at.z, 9); else if (x.cell.cracked) b.crack(x.cell, at.x, at.y, at.z, 3, 9) }
      }
      for (let k = 0; k < Number(q.get('t') ?? 30); k++) debris.step(1 / 60)
    }
    const at: Record<string, [number[], number[]]> = {
      castle: [[4, 14, 58], [0, 20, 0]], wide: [[26, 46, 92], [0, 10, 14]], fort: [[0, 24, 108], [0, 11, 40]], close: [[10, 12, 26], [2, 9, 0]]
    }
    const [p, l] = at[view]!
    cam.position.set(...p as [number, number, number]); cam.lookAt(new Vector3(...l as [number, number, number]))
  }
  scene.add(new AmbientLight('#fff', 0))
  cam.updateProjectionMatrix()
  const t0 = performance.now()
  kitNow?.cull(new Sight().from(cam), true)
  r.info.reset(); r.clear(); r.render(scene, cam)
  document.title = 'ready'
  console.log('drawn', (performance.now() - t0).toFixed(0), 'ms', r.info.render.calls, 'calls', r.info.render.triangles, 'triangles')
}
void run()
