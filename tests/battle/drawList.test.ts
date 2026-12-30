// @vitest-environment jsdom
// The localhost list of what a frame is made of: every triangle of the renderer's
// own count lands in one row, castle and fort apart, and its hook goes away again.
import { describe, expect, it } from 'vitest'
import { BoxGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, type Object3D, type WebGLRenderer } from 'three'
import { FORT_Z } from '@/game/battle/land'
import { KINDS, countDraws, kindOfPart } from '@/game/battle/drawList'

const camera = new PerspectiveCamera(60, 1, 1, 500)
camera.position.set(0, 5, 40)
camera.lookAt(0, 5, 0)
camera.updateMatrixWorld(true)
const mat = new MeshBasicMaterial()

const pool = (part: string, places: Matrix4[]): InstancedMesh => {
  const m = new InstancedMesh(new BoxGeometry(), mat, places.length)
  places.forEach((p, n) => m.setMatrixAt(n, p))
  m.userData.part = part
  m.frustumCulled = false
  return m
}
const fake = () => {
  const info = { render: { triangles: 0 } }
  const draw = (_c: unknown, _s: unknown, _g: unknown, _m: unknown, o: Object3D): void => { info.render.triangles += 12 * ((o as InstancedMesh).count ?? 1) }
  return { info, renderBufferDirect: draw } as unknown as WebGLRenderer
}
const to = (x: number, z: number): Matrix4 => new Matrix4().makeTranslation(x, 4, z)

describe('what a frame is made of', () => {
  it('castle, fort, rooms and bricks apart, shadows apart, nothing lost', () => {
    const r = fake(), own = r.renderBufferDirect
    const done = countDraws(r)
    const wall = pool('top', [to(0, 0), to(0, -300), to(0, FORT_Z), to(0, 0).makeScale(0, 0, 0)])
    const draw = (o: Object3D, shadow = false): void => r.renderBufferDirect(camera, (shadow ? null : {}) as never, null as never, mat, o as Mesh, null as never)
    draw(wall); draw(wall, true); draw(pool('window', [to(0, 0), to(0, 0).multiply(new Matrix4().makeRotationY(Math.PI))])); draw(pool('room2', [to(0, 0)]))
    const rows = done(), of = (k: string) => rows.find(x => x.kind === k)!
    expect(r.renderBufferDirect).toBe(own)
    expect(rows.map(x => x.kind).sort()).toEqual([...KINDS].sort())
    expect(rows.reduce((a, x) => a + x.picture + x.shadow, 0)).toBe(r.info.render.triangles)
    // (One in sight, one far off but in sight, one shot away)
    expect(of('Castle battlements, trim')).toMatchObject({ things: 3, picture: 36, shadow: 36, unseen: 12, calls: 2 })
    // Behind the camera
    expect(of('Fort (yours)')).toMatchObject({ things: 1, picture: 12, unseen: 12 })
    // One of the two looks away
    expect(of('Castle walls')).toMatchObject({ picture: 24, unseen: 12 })
    expect(of('Rooms, furniture')).toMatchObject({ things: 1, picture: 12, unseen: 0 })
  })

  it('knows the kit', () => {
    expect(kindOfPart('cone', 0)).toBe('Castle roofs')
    expect(kindOfPart('cone', FORT_Z)).toBe('Fort (yours)')
    expect(kindOfPart('brick', FORT_Z)).toBe('Bricks, rubble')
  })
})
