import {
  BoxGeometry, CircleGeometry, Color, ConeGeometry, DynamicDrawUsage, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, Object3D, Quaternion, ShaderMaterial,
  Vector3, type BufferGeometry
} from 'three'
import { sceneQuality } from '../engine/quality'
import { carve, type Chunk } from '../models/carve'
import type { Rig } from '../models/kit'
import { glowVC, outlineMat, toonVC } from '../models/toon'
import { at, Bursts, flights, noise, pieces } from './debris'
import { frostMaterial } from './frostWave'

/**
 * ─── The Icebreaker Brute's ice ──────────────────────────────────────────────
 *
 * The Frost Master's ice (`frostWave.ts`: its spikes, colours and snow), where
 * the Brute has it: the crystals of its lanes and round its boulder's landing
 * (`put`, one draw and one for the ink, however many stand), shards that burst
 * and fall (`burst`), frost left on the floor (`rime`), and the slabs its
 * shield breaks into, which are the shield's own (`shatter`).
 */

/** Crystals that can stand at once: three lanes of the longest slam. */
export const CRYSTALS = 220
/** A crystal at scale 1: its foot's radius and its height (m). */
export const CRYSTAL_R = 0.34
export const CRYSTAL_TOP = 1.67

/** Four-sided, as the wave's are, its foot in the floor. */
const crystal = (): BufferGeometry => {
  const g = new ConeGeometry(CRYSTAL_R, CRYSTAL_TOP + 0.1, 4, 1, true).toNonIndexed()
  g.translate(0, CRYSTAL_TOP / 2 - 0.05, 0)
  g.deleteAttribute('uv')
  g.computeVertexNormals()
  return g
}

const VERT = /* glsl */`
uniform float uLine;
varying vec3 vN;
varying float vUp;
void main() {
  // (Normals of a crystal that is stretched as it grows)
  vec3 s = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  vec3 n = normalize(mat3(instanceMatrix) * (normal / (s * s)));
  vN = normalize(normalMatrix * n);
  vUp = position.y * s.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4((instanceMatrix * vec4(position, 1.0)).xyz + n * uLine, 1.0);
}
`

const SHARD = ['#a6ecff', '#6cc4f2', '#d8f6ff', '#4fa8ea'] as const
const shards = (n: number, seed: number): BufferGeometry => {
  const rnd = noise(seed)
  return pieces(flights(n, rnd), seed + 1, (k) => {
    const c = SHARD[k % SHARD.length]!
    // Splinters, and every third a block
    if (k % 3 === 0) return [[at(new BoxGeometry(0.6, 0.36, 0.34), 0, 0, 0, 0.3, 0.4), c]]
    return k % 3 === 1 ? [[new ConeGeometry(0.26, 1.5, 4), c]] : [[new IcosahedronGeometry(0.34, 0).scale(1, 1.6, 0.6), c]]
  })
}

const RIME_FRAG = /* glsl */`
uniform float uFade;
uniform float uSeed;
varying vec2 vAt;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + uSeed) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
}
void main() {
  float r = length(vAt);
  // Feathers of frost running out from the middle
  float a = atan(vAt.y, vAt.x) * 3.18;
  float arm = abs(fract(a + 0.18 * noise(vAt * 5.0)) - 0.5) * 2.0;
  float edge = 0.62 + 0.3 * arm + 0.22 * (noise(vAt * 6.0) - 0.5);
  float k = 1.0 - smoothstep(edge - 0.14, edge, r);
  float vein = smoothstep(0.80, 0.96, arm + 0.12 * noise(vAt * 14.0));
  vec3 c = mix(vec3(0.36, 0.70, 0.95), vec3(0.90, 0.98, 1.0), clamp(0.35 + 0.65 * vein + 0.3 * noise(vAt * 9.0), 0.0, 1.0));
  // It goes from its rim inwards
  k *= smoothstep(0.0, 0.35, uFade * 1.35 - r * 0.6);
  gl_FragColor = vec4(c, k * (0.6 + 0.3 * vein));
  if (gl_FragColor.a < 0.01) discard;
  #include <colorspace_fragment>
}
`
const RIME_VERT = /* glsl */`
varying vec2 vAt;
void main() {
  vAt = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`
/** How long a patch of frost lies (s), and how high over the floor (m). */
const RIME_S = 2.6
const RIME_UP = 0.035

/** The shield's slabs: how long they fly and lie, then sink (s). */
const LIE = 1.5
const SINK = 0.5
const G = 13
/** A slab this near to him is not drawn (m). */
const EYE = 1.8
const SLABS = [/^slab0$/, /^slab1$/, /^slab2$/, /^slab3$/, /^slab4$/, /^(boss|bossriv|flake|grip)$/] as const
const ROCK = [/^(boulder|lump|boulderice)/] as const

/** A chunk as something to look at, inked as its owner is. */
const solidOf = (c: Chunk, ink: number): Group => {
  const g = new Group()
  if (c.toon.attributes.position!.count) g.add(new Mesh(c.toon, toonVC()))
  if (c.glow.attributes.position!.count) g.add(new Mesh(c.glow, glowVC()))
  const o = new Mesh(c.hull, outlineMat(ink))
  o.renderOrder = -1
  g.add(o)
  // (Its first draw is out of sight: `warmUp`)
  for (const m of g.children) m.frustumCulled = false
  return g
}
const inkOf = (rig: Rig): number => ((rig.outline as Mesh | undefined)?.material as ShaderMaterial | undefined)?.uniforms?.uThickness?.value as number | undefined ?? 0.02

/** The boulder it lifts, to throw: null for one drawn in code. */
export const boulderOf = (rig: Rig): Object3D | null => {
  const c = carve(rig, 'boulder', ROCK)?.[0]
  if (!c) return null
  const g = solidOf(c, inkOf(rig))
  g.scale.setScalar(rig.root.scale.x)
  return g
}

interface Slab { g: Group; at: Vector3; v: Vector3; axis: Vector3; spin: number; half: number; down: boolean }

const _m = new Matrix4()
const _q = new Quaternion()
const _s = new Vector3()
const _p = new Vector3()

export class BruteIce {
  readonly root = new Group()
  private readonly body: InstancedMesh
  private readonly ink: InstancedMesh | null
  private readonly bits: Bursts
  private readonly patches: Array<{ mesh: Mesh; mat: ShaderMaterial; t: number }> = []
  private readonly slabs: Slab[] = []
  private readonly low = sceneQuality() === 'low'
  private used = 0
  private slabT = -1
  private floor = 0
  /** Where Flux looks from. */
  eyeX = Infinity
  eyeZ = Infinity
  /** Drawn once out of sight, so nothing is compiled in the fight. */
  private warm = 2

  constructor(rig: Rig) {
    const g = crystal()
    const make = (line: number): InstancedMesh => {
      const m = new InstancedMesh(g, frostMaterial(VERT, line), CRYSTALS)
      m.instanceMatrix.setUsage(DynamicDrawUsage)
      m.frustumCulled = false
      m.count = 0
      this.root.add(m)
      return m
    }
    this.body = make(0)
    this.ink = this.low ? null : make(0.03)
    const bits = new Group()
    this.root.add(bits)
    this.bits = new Bursts(shards(this.low ? 14 : 26, 61), this.low, bits, 3)
    const disc = new CircleGeometry(1, 28)
    for (let k = 0; k < 2; k++) {
      const mat = new ShaderMaterial({
        uniforms: { uFade: { value: 0 }, uSeed: { value: k * 1.7 } }, vertexShader: RIME_VERT, fragmentShader: RIME_FRAG,
        transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
      })
      const mesh = new Mesh(disc, mat)
      mesh.rotation.x = -Math.PI / 2
      mesh.renderOrder = 1
      mesh.frustumCulled = false
      mesh.visible = false
      this.root.add(mesh)
      this.patches.push({ mesh, mat, t: 0 })
    }
    const ink = inkOf(rig)
    for (const c of carve(rig, 'shield', SLABS) ?? []) {
      const s = solidOf(c, ink)
      c.toon.computeBoundingBox()
      s.visible = false
      this.root.add(s)
      this.slabs.push({ g: s, at: c.at, v: new Vector3(), axis: new Vector3(), spin: 0, half: 0.5 * Math.min(...c.toon.boundingBox!.getSize(_s).toArray()), down: false })
    }
  }

  // ── The crystals: set anew every frame, `begin` … `put` … `end` ──
  begin(): void {
    this.used = 0
  }

  put(o: Object3D): void {
    if (this.used >= CRYSTALS) return
    o.updateMatrix()
    this.body.setMatrixAt(this.used, o.matrix)
    this.ink?.setMatrixAt(this.used, o.matrix)
    this.used++
  }

  end(): void {
    for (const m of this.ink ? [this.body, this.ink] : [this.body]) {
      if (this.used || m.count) m.instanceMatrix.needsUpdate = true
      m.count = this.used
      m.visible = this.used > 0
    }
  }

  /** Shards of ice out of (x, y, z), over the floor. */
  burst(x: number, y: number, z: number, size: number, floor: number): void {
    this.bits.burst(x, y, z, size, floor)
  }

  /** Frost over the floor, `r` m wide. */
  rime(x: number, y: number, z: number, r: number): void {
    const p = this.patches.reduce((a, b) => (a.t < b.t ? a : b))
    p.t = RIME_S
    p.mesh.position.set(x, y + RIME_UP, z)
    p.mesh.rotation.z = Math.random() * 6
    p.mesh.scale.setScalar(r)
    p.mesh.visible = true
  }

  /** The shield where `bone` holds it falls apart, pushed the way it faces (`yaw`). False: it has no slabs. */
  shatter(bone: Object3D, yaw: number, floor: number): boolean {
    if (!this.slabs.length) return false
    this.slabT = 0
    this.floor = floor
    bone.matrixWorld.decompose(_p, _q, _s)
    const [fx, fz] = [Math.sin(yaw), Math.cos(yaw)]
    for (const s of this.slabs) {
      s.g.visible = true
      s.g.position.copy(s.at).applyMatrix4(bone.matrixWorld)
      s.g.quaternion.copy(_q)
      s.g.scale.copy(_s)
      // Out from its middle, and forward
      const side = s.at.x * _s.x
      s.v.set(fz * side * 4.2 + fx * (0.3 + Math.random() * 0.7), 1.6 + s.at.y * 2 + Math.random() * 1.6, -fx * side * 4.2 + fz * (0.3 + Math.random() * 0.7))
      s.axis.set(fz * (0.6 + Math.random()), (Math.random() - 0.5) * 1.2, -fx * (0.6 + Math.random())).normalize()
      s.spin = 2 + Math.random() * 3
      s.down = false
    }
    return true
  }

  update(dt: number): void {
    this.bits.update(dt)
    for (const p of this.patches) {
      if (p.t <= 0) continue
      p.t -= dt
      p.mat.uniforms.uFade!.value = Math.min(1, p.t / (RIME_S * 0.5))
      p.mesh.visible = p.t > 0
    }
    if (this.slabT >= 0) {
      this.slabT += dt
      const sink = Math.max(0, this.slabT - LIE) / SINK
      for (const s of this.slabs) {
        const rest = this.floor + s.half * s.g.scale.x
        if (!s.down) {
          s.v.y -= G * dt
          s.g.position.addScaledVector(s.v, dt)
          s.g.quaternion.premultiply(_q.setFromAxisAngle(s.axis, s.spin * dt))
          if (s.g.position.y < rest && s.v.y < 0) {
            s.g.position.y = rest
            // One bounce, then it lies there
            if (s.v.y < -2.5) s.v.set(s.v.x * 0.45, -s.v.y * 0.28, s.v.z * 0.45)
            else s.down = true
            s.spin *= 0.4
          }
        }
        if (sink > 0) s.g.position.y = Math.min(s.g.position.y, rest) - 1.1 * sink * dt / SINK
        // (Not right before the eyes: a slab there is a flat pane over the view)
        s.g.visible = sink < 1 && Math.hypot(s.g.position.x - this.eyeX, s.g.position.z - this.eyeZ) > EYE
      }
      if (sink >= 1) this.slabT = -1
    }
    if (this.warm > 0) this.warmUp(--this.warm > 0)
  }

  private warmUp(on: boolean): void {
    _m.makeScale(0.01, 0.01, 0.01).setPosition(0, -50, 0)
    this.body.setMatrixAt(0, _m)
    this.ink?.setMatrixAt(0, _m)
    this.used = on ? 1 : 0
    this.end()
    for (const s of this.slabs) {
      s.g.visible = on
      s.g.position.y = -50
    }
    for (const p of this.patches) {
      p.mesh.visible = on
      p.mesh.position.y = -50
    }
    if (on) this.bits.burst(0, -50, 0, 0.02, -50)
  }

  dispose(): void {
    this.root.removeFromParent()
    this.root.traverse((o) => { (o as Mesh).geometry?.dispose() })
  }
}
