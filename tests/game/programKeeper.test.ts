import { describe, expect, it } from 'vitest'
import {
  BufferGeometry, Float32BufferAttribute, InstancedBufferAttribute, InstancedMesh, Mesh, MeshToonMaterial, Points,
  PerspectiveCamera, Scene, ShaderMaterial, SkinnedMesh, Texture, type Material, type Object3D
} from 'three'
import { keepPrograms, keptTwins } from '@/game/engine/programKeeper'

// A mission's programs survive its dispose: twins of its materials, on
// stand-ins of the same kind of object, give each program one more user.
const geo = (): BufferGeometry => {
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(new Float32Array(300), 3))
  g.setAttribute('color', new Float32BufferAttribute(new Float32Array(400), 4))
  return g
}

const fakeRenderer = (keys: Map<Material, string[]>) => {
  const compiled: Array<{ scene: Scene; target: unknown }> = []
  let rt: unknown = null
  return {
    compiled,
    properties: { get: (m: Material) => ({ programs: keys.has(m) ? new Map(keys.get(m)!.map(k => [k, {}])) : undefined }) },
    getRenderTarget: () => rt,
    setRenderTarget: (t: unknown) => { rt = t },
    compile: (scene: Scene) => { compiled.push({ scene, target: rt }) },
    info: { programs: [] }
  }
}

describe('the program keeper', () => {
  it('twins each kind of object, without textures, once per key', () => {
    const scene = new Scene()
    const tex = new Texture()
    tex.image = { width: 1024, height: 640 }
    const toon = new MeshToonMaterial({ map: tex })
    const city = new ShaderMaterial({ defines: { GLOW: '' }, uniforms: { uMap: { value: tex } } })
    const spark = new ShaderMaterial({})
    const inst = new InstancedMesh(geo(), city, 4)
    inst.instanceColor = new InstancedBufferAttribute(new Float32Array(12), 3)
    const objs: Object3D[] = [new Mesh(geo(), toon), new SkinnedMesh(geo(), toon), inst, new Points(geo(), spark)]
    scene.add(...objs)
    const keys = new Map<Material, string[]>([
      [toon, ['toon,TOON,,highp,srgb,a', 'toon,TOON,,highp,srgb-linear,a']],
      [city, ['8,9,GLOW,,highp,srgb,b']],
      [spark, ['15,16,highp,srgb-linear,c']]
    ])
    const r = fakeRenderer(keys)
    const before = keptTwins()
    keepPrograms(r as never, scene, new PerspectiveCamera())
    const screen = r.compiled.find(c => c.target === null)!.scene
    const target = r.compiled.find(c => c.target !== null)!.scene
    // The toon material's keys are kept by its first object (the mesh); the
    // skinned one shares them.
    const kind = (o: Object3D): string => (o as InstancedMesh).isInstancedMesh ? 'instanced' : (o as SkinnedMesh).isSkinnedMesh ? 'skinned' : o.type
    expect(screen.children.map(kind)).toEqual(['Mesh', 'instanced'])
    expect(target.children.map(kind)).toEqual(['Mesh', 'Points'])
    const twinInst = screen.children[1] as InstancedMesh
    expect(twinInst.instanceColor).not.toBeNull()
    expect((twinInst.material as ShaderMaterial).defines.GLOW).toBe('')
    // No texture keeps its image alive.
    const twinToon = screen.children[0] as Mesh
    expect(((twinToon.material as MeshToonMaterial).map as Texture).image).toBeFalsy()
    expect((twinInst.material as ShaderMaterial).uniforms.uMap!.value).toBeNull()
    expect((twinToon.geometry.getAttribute('position')).count).toBe(3)
    expect(keptTwins() - before).toBe(4)
    // A second mission with the same programs adds nothing.
    keepPrograms(fakeRenderer(keys) as never, scene, new PerspectiveCamera())
    expect(keptTwins() - before).toBe(4)
  })
})
