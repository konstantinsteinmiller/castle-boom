import {
  Bone, BufferAttribute, BufferGeometry, DoubleSide, Euler, Group, Matrix4, MeshLambertMaterial, Quaternion, Skeleton, SkinnedMesh, SRGBColorSpace,
  Vector2, Vector3, type Color, type Texture
} from 'three'

/**
 * ─── The dragon's body ───────────────────────────────────────────────────────
 *
 * One mesh, one draw. No recorded clips: a few numbers say what he does (how far
 * the wings are folded, how hard they beat, where he looks, how wide the jaw is),
 * and every bone follows from them at every moment, so nothing ever snaps from
 * one clip into another. What makes it a body and not a puppet, as big fliers do it:
 *
 *  - a beat goes down slower than up; the wing is stretched on its way down, and
 *    folds at elbow and wrist and turns its front edge up on its way back;
 *  - the arm leads, the hand follows, the fingers bend under the air's load last;
 *  - the body is thrown up by every beat and sinks after it, and the neck takes
 *    that up again: the head stays level;
 *  - the tail does what the body did a moment ago, joint by joint later;
 *  - the bigger he is, the slower he beats (with the root of his size), and he
 *    beats when he climbs and glides when he sinks;
 *  - on the ground feet and wrists stay where they stand while the weight moves.
 *
 * Model space: x to his left as he looks along +z, y up. "R" bones are at x > 0.
 */

export interface DragonFigure { geo: BufferGeometry; bones: { name: string; parent: number; at: [number, number, number] }[] }

const SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 } as const
const ARRAYS = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5126: Float32Array } as const
/** (Where a corner is, as a share of this many metres.) */
const REACH = 8

/** Our own export (`tools/dragon/low.py`): one mesh, its bones, and two extra words a corner. */
export const readDragon = (buf: ArrayBuffer): DragonFigure => {
  const len = new DataView(buf).getUint32(12, true)
  const j = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, len))) as {
    nodes: { name: string; translation?: [number, number, number]; children?: number[] }[]; skins: { joints: number[] }[]
    meshes: { primitives: { attributes: Record<string, number>; indices: number }[] }[]
    accessors: { bufferView: number; componentType: keyof typeof ARRAYS; count: number; type: keyof typeof SIZES; normalized?: boolean }[]
    bufferViews: { byteOffset: number }[]
  }
  const read = (n: number): BufferAttribute => {
    const a = j.accessors[n]!, at = 28 + len + j.bufferViews[a.bufferView]!.byteOffset, make = ARRAYS[a.componentType], count = a.count * SIZES[a.type]
    return new BufferAttribute(new make(buf.slice(at, at + count * make.BYTES_PER_ELEMENT)), SIZES[a.type], a.normalized ?? false)
  }
  const p = j.meshes[0]!.primitives[0]!, geo = new BufferGeometry()
  for (const [from, to] of [['NORMAL', 'normal'], ['TEXCOORD_0', 'uv'], ['JOINTS_0', 'skinIndex'], ['WEIGHTS_0', 'skinWeight'], ['_GROW', 'aGrow'], ['_LOOK', 'aLook']] as const) geo.setAttribute(to, read(p.attributes[from]!))
  const packed = read(p.attributes.POSITION!), at = new Float32Array(packed.count * 3)
  for (let n = 0; n < packed.count; n++) for (let k = 0; k < 3; k++) at[n * 3 + k] = packed.array[n * 4 + k]! / 32767 * REACH
  geo.setAttribute('position', new BufferAttribute(at, 3))
  geo.setIndex(read(p.indices))
  const joints = j.skins[0]!.joints
  return { geo, bones: joints.map(n => ({ name: j.nodes[n]!.name, parent: joints.findIndex(o => j.nodes[o]!.children?.includes(n)), at: j.nodes[n]!.translation ?? [0, 0, 0] })) }
}

/** How he is built at an age: a hatchling is all head, eyes and belly. */
export interface Build {
  /** The whole of him: 1 is twelve metres from nose to tail. */
  size: number
  head: number; eye: number; neck: number; tail: number; wing: number; leg: number
  /** Horns, blades and the leaf of the tail, of the grown one's. */
  horn: number
  /** How long his face is, of the grown one's: short is young. */
  snout: number
}

export interface Paint { map: Texture; relief: Texture | null }

const uniforms = () => ({ uHorn: { value: 1 }, uSwell: { value: 0 }, uSail: { value: 0 }, uTime: { value: 0 }, uFire: { value: -1 }, uHeat: { value: 0 }, uTint: { value: new Vector3(1, 1, 1) }, uDye: { value: 0 }, uAge: { value: 1 } })

const skinOf = (paint: Paint, u: ReturnType<typeof uniforms>): MeshLambertMaterial => {
  paint.map.colorSpace = SRGBColorSpace
  const m = new MeshLambertMaterial({ map: paint.map, side: DoubleSide })
  if (paint.relief) { m.normalMap = paint.relief; m.normalScale = new Vector2(0.9, 0.9) }
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aGrow; attribute vec4 aLook; varying vec4 vLook; uniform float uHorn, uSwell, uSail, uTime;')
      .replace('#include <begin_vertex>', /* glsl */`#include <begin_vertex>
        vLook = aLook;
        transformed += aGrow.xyz * 2.0 * (uHorn - 1.0) + normal * aLook.w * uSwell;
        // The sail bellies with the air, and its loose edge shivers
        transformed.y += aGrow.w * 2.0 * (uSail + 0.035 * sin(uTime * 13.0 + position.x * 3.1 + position.z * 4.3));`)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vLook; uniform float uFire, uHeat, uDye, uAge; uniform vec3 uTint;')
      .replace('#include <map_fragment>', /* glsl */`#include <map_fragment>
        {
          // What he was fed dyes his skin; horn, teeth and eyes keep their own. The old are darker.
          float skin = clamp((diffuseColor.r - max(diffuseColor.g, diffuseColor.b) * 1.25) / max(diffuseColor.r, 0.004) * 1.6, 0.0, 1.0) * (1.0 - vLook.x);
          float l = dot(diffuseColor.rgb, vec3(0.62, 0.30, 0.08));
          diffuseColor.rgb = mix(diffuseColor.rgb, l * uTint, skin * uDye);
          diffuseColor.rgb *= mix(1.0, uAge, skin) * 1.55;
        }`)
      .replace('#include <opaque_fragment>', /* glsl */`
        #if NUM_DIR_LIGHTS > 0
          // The sun through the thin skin of the wings, and a line of sky along his back
          float through = max(0.0, -dot(normal, directionalLights[0].direction));
          outgoingLight += diffuseColor.rgb * directionalLights[0].color * (vLook.z * 0.30 * through * vec3(1.0, 0.72, 0.5));
        #endif
        outgoingLight += diffuseColor.rgb * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 3.0) * vec3(0.55, 0.75, 1.0) * 0.55 * (1.0 - vLook.z);
        // Fire on its way: a glow that climbs from the chest to the mouth, between the plates
        float way = vLook.y;
        float lit = step(0.01, way) * smoothstep(0.42, 0.0, abs(way - uFire)) + uHeat * smoothstep(0.75, 1.0, way);
        outgoingLight += vec3(1.0, 0.30, 0.04) * lit * (0.35 + 1.6 * diffuseColor.r);
        outgoingLight = mix(outgoingLight, diffuseColor.rgb, vLook.x);
        #include <opaque_fragment>`)
  }
  m.customProgramCacheKey = () => `dragon${paint.relief ? 1 : 0}`
  return m
}

// ─── Small maths ─────────────────────────────────────────────────────────────

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v))
const smooth = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
const e = new Euler(), qa = new Quaternion(), qb = new Quaternion(), qc = new Quaternion(), qi = new Quaternion()
const m1 = new Matrix4(), m2 = new Matrix4(), X = new Vector3(), Y = new Vector3(), Z = new Vector3()
/** The turn that brings one direction and the plane it lies in to another. */
const turn = (d0: Vector3, n0: Vector3, d: Vector3, n: Vector3, out: Quaternion): Quaternion => {
  X.copy(d0).normalize(); Z.crossVectors(X, n0).normalize(); Y.crossVectors(Z, X); m1.makeBasis(X, Y, Z)
  X.copy(d).normalize(); Z.crossVectors(X, n).normalize(); Y.crossVectors(Z, X); m2.makeBasis(X, Y, Z)
  return out.setFromRotationMatrix(m2.multiply(m1.transpose()))
}

/** What he is asked to do; all of it is eased into. */
export interface Wish {
  /** 1 in the air, 0 with his feet on something. */
  air: number
  /** How hard he beats, 0 (glides) to 1. */
  beat: number
  /** How much he brakes before he lands: body up, legs out. */
  flare: number
  /** Which way he looks, from straight ahead (radians, + to his left and + up). */
  yaw: number; pitch: number
  jaw: number
  /** Breath drawn before the fire: neck back, chest full. */
  draw: number
  /** Body low, ready to jump. */
  crouch: number
  /** Wings held out on the ground: a stretch, a threat, a wobble. */
  spread: number
}
const still = (): Wish => ({ air: 0, beat: 0, flare: 0, yaw: 0, pitch: 0, jaw: 0, draw: 0, crouch: 0, spread: 0 })
/** How fast each wish is followed (1/s). */
const PACE: Record<keyof Wish, number> = { air: 5, beat: 3.2, flare: 4, yaw: 5.5, pitch: 5.5, jaw: 13, draw: 7, crouch: 9, spread: 5 }

export type Trick = 'roar' | 'sneeze' | 'shake' | 'yawn' | 'nod' | 'flick'
const TRICKS: Record<Trick, number> = { roar: 1.9, sneeze: 1.5, shake: 1.0, yawn: 2.4, nod: 0.9, flick: 1.1 }
/** Up in `a`, down from `b` (shares of a trick's length). */
const swell = (t: number, a: number, b: number): number => smooth(0, a, t) * (1 - smooth(b, 1, t))

/** The share of a beat the wing takes on its way down. */
export const DOWN = 0.56
const PAST = 64

export class DragonRig {
  readonly root = new Group()
  readonly mesh: SkinnedMesh
  readonly bones: Record<string, Bone> = {}
  readonly wish = still()
  /** Eased: what he does now. */
  readonly now = still()
  /** Speed he flies with and how he turns (set by who flies him): bank (+ right side down) and climb, radians. */
  bank = 0
  climb = 0
  /** 0..1 fire on its way up the throat; below 0: none. `heat`: the mouth's own glow while it burns. */
  fire = -1
  heat = 0
  /** How far through its beat the wing is (0..1): 0 at the top. */
  phase = 0
  /** Once at the start of every beat down. */
  onBeat: (() => void) | null = null
  private readonly u = uniforms()
  private readonly rest: Record<string, Vector3> = {}
  private b: Build = { size: 1, head: 1, eye: 1, neck: 1, tail: 1, wing: 1, leg: 1, horn: 1, snout: 1 }
  private t = 0
  private blink = 2
  /** How a folded sail hangs (metres, outward). */
  slack = 0.06
  private trick: { kind: Trick; t: number } | null = null
  /** What the body did lately, for the tail. */
  private readonly past = { pitch: new Float32Array(PAST), yaw: new Float32Array(PAST), roll: new Float32Array(PAST), at: 0, clock: 0 }
  private lastYaw: number | null = null
  private turning = 0
  private readonly steep = [0.42, 0.40, 0.26, 0.10, 0.02, 0] as const
  private readonly seed = Math.random() * 100

  constructor(fig: DragonFigure, paint: Paint) {
    const bones = fig.bones.map((d) => {
      const b = new Bone(); b.name = d.name; b.position.set(...d.at); this.bones[d.name] = b; this.rest[d.name] = b.position.clone(); return b
    })
    fig.bones.forEach((d, n) => { if (d.parent >= 0) bones[d.parent]!.add(bones[n]!) })
    this.mesh = new SkinnedMesh(fig.geo, skinOf(paint, this.u))
    this.mesh.add(bones[0]!)
    this.root.add(this.mesh)
    this.mesh.updateMatrixWorld(true)
    this.mesh.bind(new Skeleton(bones), new Matrix4())
    // (His wings reach far out of the box he was measured in.)
    this.mesh.frustumCulled = false
    this.measure()
  }

  /** How far joints are apart at rest, in his own space. */
  private readonly limbs: Record<string, { up: Vector3; low: Vector3; n: Vector3 }> = {}
  private measure(): void {
    for (const s of ['R', 'L']) {
      for (const [a, b, c] of [['arm', 'fore', 'hand'], ['leg', 'shin', 'foot']] as const) {
        const up = this.rest[b + s]!.clone(), low = this.rest[c + s]!.clone()
        this.limbs[a + s] = { up, low, n: up.clone().cross(low).normalize() }
      }
    }
  }

  grow(b: Build): void {
    this.b = b
    this.root.scale.setScalar(b.size)
    this.u.uHorn.value = b.horn
  }

  /** `tint`: what he was fed; `dye` how much of it shows; `age` how dark he is (1: as painted). */
  dye(tint: Color | null, dye: number, age: number): void {
    if (tint) this.u.uTint.value.set(tint.r, tint.g, tint.b)
    this.u.uDye.value = tint ? dye : 0
    this.u.uAge.value = age
  }

  do(kind: Trick): void { this.trick = { kind, t: 0 } }
  get busy(): boolean { return this.trick !== null }

  /** Beats a second at full effort: a hatchling whirrs, an elder rows. */
  get rate(): number { return clamp(1.12 / Math.sqrt(Math.max(0.05, this.b.size)), 0.75, 4.6) }
  /** How high his body's middle is over the ground he stands on. */
  get stands(): number { return (1.42 * this.b.leg) * this.b.size }

  private readonly m = new Vector3()
  /** Where the fire leaves him, and which way (world). */
  mouth(at: Vector3, dir: Vector3): void {
    const h = this.bones.head!
    h.updateWorldMatrix(true, false)
    at.set(0, -0.10, 1.30).applyMatrix4(h.matrixWorld)
    dir.set(0, -0.03, 1).transformDirection(h.matrixWorld)
  }

  step(dt: number): void {
    const w = this.wish, n = this.now, B = this.bones, b = this.b
    this.t += dt
    for (const k of Object.keys(n) as (keyof Wish)[]) n[k] += (w[k] - n[k]) * (1 - Math.exp(-dt * PACE[k]))
    const t = this.t, s = this.seed

    // ─── What he does by the way
    let jaw = n.jaw, yaw = n.yaw, pitch = n.pitch, draw = n.draw, spread = n.spread, shiver = 0, shut = 0, toss = 0, roll = 0
    if (this.trick) {
      const k = this.trick.kind, p = (this.trick.t += dt) / TRICKS[k]
      if (p >= 1) this.trick = null
      else if (k === 'roar') { draw += 0.8 * swell(p / 0.3, 0.6, 0.7) * (p < 0.3 ? 1 : 0); const o = swell(clamp((p - 0.2) / 0.8, 0, 1), 0.18, 0.72); jaw += o; pitch += 0.42 * o; shiver = 0.05 * o; spread += 0.55 * o; yaw += 0.22 * Math.sin(p * 9) * o; shut = Math.max(shut, 0.55 * o) }
      else if (k === 'sneeze') { const up = swell(clamp(p / 0.55, 0, 1), 0.8, 0.95), out = swell(clamp((p - 0.52) / 0.3, 0, 1), 0.15, 0.4); pitch += 0.55 * up - 0.75 * out; draw += 0.7 * up; jaw += 0.35 * up + 0.75 * out; shut = Math.max(shut, up, out); toss = 0.25 * out; shiver = 0.06 * up }
      else if (k === 'shake') { const o = swell(p, 0.2, 0.6); roll = 0.55 * Math.sin(p * 40) * o; yaw += 0.25 * Math.sin(p * 40 + 0.8) * o; shut = Math.max(shut, o); shiver = 0.08 * o }
      else if (k === 'yawn') { const o = swell(p, 0.35, 0.6); jaw += 0.95 * o; pitch += 0.5 * o; shut = Math.max(shut, o); spread += 0.35 * o }
      else if (k === 'nod') pitch -= 0.35 * Math.sin(p * Math.PI * 4) * (1 - p)
      else spread += 0.4 * swell(p, 0.25, 0.5)
    }

    // ─── The beat
    const air = clamp(n.air, 0, 1), beat = clamp(n.beat, 0, 1.2), was = this.phase
    this.phase = (this.phase + dt * this.rate * (0.72 + 0.28 * beat + 0.35 * n.flare)) % 1
    if (this.phase < was && air > 0.5 && beat > 0.25) this.onBeat?.()
    const P = this.phase
    const flapAt = (p: number): number => { p = ((p % 1) + 1) % 1; return p < DOWN ? Math.cos(Math.PI * p / DOWN) : -Math.cos(Math.PI * (p - DOWN) / (1 - DOWN)) }
    const speed = (flapAt(P + 0.02) - flapAt(P - 0.02)) / 0.04 / 7
    const upstroke = P > DOWN ? Math.sin(Math.PI * (P - DOWN) / (1 - DOWN)) : 0
    const load = clamp(-speed, -0.8, 1) * beat + 0.35 * (1 - beat)
    // Thrown up by the beat, a little after it
    const heave = -Math.cos(2 * Math.PI * (P - 0.14)) * 0.16 * beat * air
    const buck = Math.sin(2 * Math.PI * (P - 0.05)) * 0.055 * beat * air

    // ─── The trunk
    const breath = Math.sin(t * (1.5 + 0.8 / Math.sqrt(b.size + 0.2)) + s) * (1 - 0.6 * air)
    const gust = air * (0.03 * Math.sin(t * 0.9 + s) + 0.02 * Math.sin(t * 2.3 + s * 2))
    const bodyPitch = lerp(-0.20 + 0.10 * n.crouch - 0.16 * n.spread, -this.climb * 0.85 - 0.95 * n.flare + buck + gust * 0.6, air) + toss
    const sway = (1 - air) * Math.sin(t * 0.55 + s) * 0.05
    const bodyRoll = lerp(sway * 0.5, this.bank + gust, air)
    const low = lerp(0, -0.52, n.crouch)
    const body = B.body!
    body.position.set(sway * 0.7, lerp((1.42 + low * 0.85 + breath * 0.012 + n.spread * 0.12) * b.leg, heave, air), 0)
    this.set('body', bodyPitch, 0, -bodyRoll)
    this.set('hips', -0.05 * n.spread - 0.05 * buck, 0, 0.4 * sway)
    this.set('chest', -0.03 * breath * (1 - air) - 0.10 * draw - 0.8 * buck, 0.10 * yaw * (1 - air), 0)

    // ─── The tail does what the body did
    const h = this.past
    if (this.root.parent || this.lastYaw !== null) {
      e.setFromQuaternion(this.root.quaternion, 'YXZ')
      const y = e.y, d = this.lastYaw === null ? 0 : Math.atan2(Math.sin(y - this.lastYaw), Math.cos(y - this.lastYaw))
      this.lastYaw = y
      this.turning += ((dt > 0 ? clamp(d / dt, -3, 3) : 0) - this.turning) * Math.min(1, dt * 6)
    } else this.lastYaw = 0
    h.clock += dt
    while (h.clock >= 1 / 60) { h.clock -= 1 / 60; h.at = (h.at + 1) % PAST; h.pitch[h.at] = bodyPitch + heave * 0.9; h.yaw[h.at] = this.turning; h.roll[h.at] = bodyRoll }
    const lately = (a: Float32Array, ago: number): number => { const f = clamp(ago * 60, 0, PAST - 2), k = Math.floor(f), g = f - k; return a[(h.at - k + PAST) % PAST]! * (1 - g) + a[(h.at - k - 1 + PAST) % PAST]! * g }
    const lag = 0.055 * Math.sqrt(Math.max(0.12, b.size))
    // On the ground it runs down behind him and lies there: as steep as the way down needs
    const hips = 0.75, high = body.position.y + Math.sin(bodyPitch) * (hips + 0.8) - 0.17, steep = this.steep
    const long = (k: number): number => 0.93 * (k === 1 ? 0.85 : b.tail)
    let f = 1
    for (let round = 0; round < 4; round++) { let drop = 0; for (let k = 1; k <= 6; k++) drop += Math.sin(clamp(steep[k - 1]! * f, -0.2, 1.2)) * long(k); f = clamp(f * high / Math.max(0.05, drop), 0.1, 2.6) }
    let before = bodyPitch + heave * 0.9, slope = bodyPitch
    for (let k = 1; k <= 6; k++) {
      const p = lately(h.pitch, lag * k), y = lately(h.yaw, lag * k)
      const wag = Math.sin(t * 1.15 + s - k * 0.62) * (0.05 + 0.028 * k) + Math.sin(t * 0.37 - k * 0.3) * 0.07
      const wave = Math.sin(2 * Math.PI * (P - 0.1 - k * 0.095)) * 0.045 * beat + Math.sin(t * 1.3 - k * 0.7 + s) * 0.03
      const lie = -clamp(steep[k - 1]! * f, -0.2, 1.2) + (k === 6 ? 0.10 + 0.08 * Math.sin(t * 0.9 + s) : 0)
      const x = lerp(lie - slope, wave + clamp(p - before, -0.35, 0.35) * 0.9 + 0.02 - 0.10 * n.flare, air)
      slope = lie
      this.set(`tail${k}`, x, lerp(wag, -y * 0.075 + Math.sin(t * 0.8 - k * 0.6) * 0.03, air), 0)
      B[`tail${k}`]!.position.copy(this.rest[`tail${k}`]!).multiplyScalar(k === 1 ? 1 : b.tail)
      before = p
    }

    // ─── Neck and head: the head is where it wants to be, whatever the body does
    const level = -bodyPitch - 0.03 * breath, up = lerp(1, 0, air)
    const wind = Math.sin(t * 0.8 + s) * 0.035 + Math.sin(t * 1.9 + s * 3) * 0.015
    // (Raised in an S on the ground, stretched out in the air, drawn back before the fire.)
    const S1 = [-0.22, -0.34, -0.06, 0.30], S2 = [0.10, 0.05, -0.02, -0.03], S3 = [-0.55, -0.30, 0.42, 0.62]
    let bent = 0
    for (let k = 0; k < 4; k++) {
      const name = `neck${k + 1}`
      const x = lerp(lerp(S1[k]!, S2[k]!, air), S3[k]! * 0.75, clamp(draw, 0, 1) * 0.8) + level * lerp(0.05, 0.13, air) - pitch * 0.13 + wind * (k - 1) * 0.5 - buck * 0.5
      bent += x
      this.set(name, x, yaw * (0.16 + 0.02 * k) + wind * 0.5 * (k - 1.5), (up * 0.25 + 0.3) * bodyRoll * 0.4)
      B[name]!.position.copy(this.rest[name]!).multiplyScalar(k === 0 ? 1 : b.neck)
    }
    this.set('head', -bodyPitch - bent - pitch * 0.9 + 0.13 + (this.climb * -0.35) * air + shiver * Math.sin(t * 47), yaw * 0.26 + shiver * Math.sin(t * 39), bodyRoll * 0.72 * air + roll + wind * 0.8)
    B.head!.position.copy(this.rest.head!).multiplyScalar(b.neck)
    B.head!.scale.set(b.head * lerp(1.12, 1, b.snout), b.head * lerp(1.16, 1, b.snout), b.head * b.snout)
    // (He was sculpted with his mouth open: shut is a turn back of 0.30.)
    this.set('jaw', -0.285 + clamp(jaw, 0, 1.25) * 0.62 + 0.02 * breath + shiver * Math.sin(t * 60), 0, 0)
    if ((this.blink -= dt) < 0) this.blink = 1.6 + Math.random() * 4.5
    const wink = this.blink < 0.16 ? Math.sin(this.blink / 0.16 * Math.PI) : 0
    for (const [k, side] of [['R', 1], ['L', -1]] as const) {
      B[`eye${k}`]!.scale.set(b.eye, b.eye, b.eye / b.snout)
      this.set(`eye${k}`, 0, clamp(yaw * 0.3, -0.12, 0.12), 0)
      const lid = clamp(Math.max(wink, shut), 0, 1) * 1.5 + 0.08
      B[`lid${k}`]!.quaternion.setFromAxisAngle(this.m.set(-0.33 * side, 0, 0.93).normalize(), -lid * side)
    }

    // ─── Wings and legs
    for (const [k, side] of [['R', 1], ['L', -1]] as const) {
      this.wing(k, side, { P, beat, upstroke, speed, load, flapAt, spread, breath, air, sway, t })
      this.leg(k, side, air, t)
    }

    const u = this.u
    u.uTime.value = t % 100
    u.uSwell.value = breath * 0.022 + 0.11 * clamp(draw, 0, 1.2)
    u.uSail.value = air * (0.05 + 0.13 * load - 0.10 * upstroke * beat) + this.slack * (1 - air) * (1 - clamp(spread, 0, 1))
    u.uFire.value = this.fire
    u.uHeat.value = this.heat
  }

  private set(name: string, x: number, y: number, z: number): void { this.bones[name]!.quaternion.setFromEuler(e.set(x, y, z, 'YXZ')) }

  private readonly v = Array.from({ length: 8 }, () => new Vector3())
  private readonly G: Record<string, Quaternion> = {}

  private wing(k: 'R' | 'L', side: 1 | -1, o: { P: number; beat: number; upstroke: number; speed: number; load: number; flapAt: (p: number) => number; spread: number; breath: number; air: number; sway: number; t: number }): void {
    const B = this.bones, { beat, upstroke } = o, f = this.now.flare
    const arm = B[`arm${k}`]!, fore = B[`fore${k}`]!, hand = B[`hand${k}`]!
    arm.scale.setScalar(this.b.wing)
    const zxy = (b: Bone, x: number, y: number, z: number): Quaternion => b.quaternion.setFromEuler(e.set(x, y * side, z * side, 'ZXY'))
    // In the air. Stretched: 1; on the way up elbow and wrist give in
    const amp = (0.62 + 0.18 * f) * beat, ext = 1 - (0.62 * upstroke) * beat - 0.10 * (1 - beat) * (0.5 + 0.5 * Math.sin(o.t * 0.7))
    const fl = (d: number): number => o.flapAt(o.P - d) * amp
    const twist = clamp(-o.speed, -1, 1) * 0.26 * beat - 0.20 * f - 0.05
    const lean = -this.bank * side * 0.10, up = 0.13 + 0.05 * (1 - beat) + 0.12 * f
    const g = 1 - ext
    const at = (n: string, q: Quaternion): void => { (this.G[n] ??= new Quaternion()).copy(q) }
    at('arm', zxy(arm, twist * 0.55, 0.50 * g - 0.12 * f, fl(0) * 0.86 + up + lean))
    at('fore', zxy(fore, twist * 0.25, -0.98 * g, fl(0.055) * 0.20 - 0.10 * g - 0.03))
    at('hand', zxy(hand, twist * 0.35, 1.02 * g, fl(0.11) * 0.22 - 0.16 * upstroke * beat - 0.02))
    const bend = -0.10 + 0.21 * o.load, quiver = 0.012 * Math.sin(o.t * 11 + side)
    const fan = [0.52, 0.32, 0.15, -0.04]
    'ABCD'.split('').forEach((c, n) => {
      at(`f${c}1`, zxy(B[`f${c}1${k}`]!, 0, fan[n]! * g, bend * 0.55 + quiver * n))
      at(`f${c}2`, zxy(B[`f${c}2${k}`]!, 0, (n === 0 ? 0.16 : 0.05) * g + 0.03, bend * (0.95 - 0.1 * n) + quiver * (n + 1)))
    })
    if (o.air > 0.995) return

    // On the ground he stands on his wrists, the fingers folded up along the arm
    const [S, H, d, U, L, N, F, M] = this.v as [Vector3, Vector3, Vector3, Vector3, Vector3, Vector3, Vector3, Vector3]
    const lim = this.limbs[`arm${k}`]!, w = this.b.wing, l1 = lim.up.length() * w, l2 = lim.low.length() * w
    const body = B.body!, chest = B.chest!
    const cq = qc.copy(body.quaternion).multiply(chest.quaternion), sp = clamp(o.spread, 0, 1)
    S.copy(this.rest[`arm${k}`]!).applyQuaternion(chest.quaternion).add(chest.position).applyQuaternion(body.quaternion).add(body.position)
    // Where the wrist stands: beside and before the shoulder; held up and out when he spreads them
    H.set(side * (0.80 + 0.36 * w), 0.10 * w, 1.02 + 0.30 * w)
    M.set(S.x + side * 2.35 * w, S.y + 0.95 * w + 0.16 * Math.sin(o.t * 5.2) * sp, S.z + 0.15 * w)
    H.lerp(M, sp)
    d.subVectors(H, S)
    const far = Math.min(d.length(), (l1 + l2) * 0.985); d.normalize()
    const cos = clamp((l1 * l1 + far * far - l2 * l2) / (2 * l1 * far), -1, 1), sin = Math.sqrt(1 - cos * cos)
    // (The elbow points up and back.)
    N.set(side * 0.30, 0.75 - 0.3 * sp, -0.95); N.addScaledVector(d, -N.dot(d)).normalize()
    U.copy(d).multiplyScalar(l1 * cos).addScaledVector(N, l1 * sin)
    L.copy(d).multiplyScalar(far).sub(U)
    M.crossVectors(U, L)
    const q1 = turn(lim.up, lim.n, U, M, qa).clone(), q2 = turn(lim.low, lim.n, L, M, qb).clone()
    const a1 = qi.copy(cq).invert().multiply(q1).clone(), a2 = qi.copy(q1).invert().multiply(q2).clone()
    // The hand: fingers back and up beside him, the sail's face outward
    F.set(side * (0.10 + 0.75 * sp), 0.50 + 0.35 * sp + 0.02 * o.breath, -1 + 0.35 * sp).normalize(); N.set(side, 0.12 + 0.7 * sp, 0.10)
    const q3 = turn(X.set(0, 0, -1).clone(), Y.set(0, 1, 0).clone(), F, N, qa)
    const a3 = qi.copy(q2).invert().multiply(q3).clone()
    const m = smooth(0, 1, o.air)
    arm.quaternion.copy(a1).slerp(this.G.arm!, m); fore.quaternion.copy(a2).slerp(this.G.fore!, m); hand.quaternion.copy(a3).slerp(this.G.hand!, m)
    // (Laid beside each other, not into each other.)
    const shutTo = [1.40, 0.88, 0.42, 0.02], stack = [0.045, 0.02, 0, -0.03], open = 0.45 * sp
    'ABCD'.split('').forEach((c, n) => {
      const one = B[`f${c}1${k}`]!, two = B[`f${c}2${k}`]!
      zxy(one, 0, shutTo[n]! * (1 - open), stack[n]!); one.quaternion.slerp(this.G[`f${c}1`]!, m)
      zxy(two, 0, [0.12, 0.10, 0.06, 0.02][n]!, -0.05 * n); two.quaternion.slerp(this.G[`f${c}2`]!, m)
    })
  }

  private leg(k: 'R' | 'L', side: 1 | -1, air: number, t: number): void {
    const B = this.bones, leg = B[`leg${k}`]!, shin = B[`shin${k}`]!, foot = B[`foot${k}`]!, toes = B[`toes${k}`]!, f = this.now.flare
    const sc = this.b.leg
    leg.scale.setScalar(sc)
    const drag = Math.sin(t * 1.7 + side) * 0.03 + Math.sin(2 * Math.PI * (this.phase - 0.3)) * 0.05 * this.now.beat
    // In the air they trail behind him, toes together; before he lands they reach out
    const q = (b: Bone, x: number, y: number, z: number): Quaternion => b.quaternion.setFromEuler(e.set(x, y * side, z * side, 'YXZ')).clone()
    const a1 = q(leg, lerp(1.90, -0.35, f) + drag, 0, lerp(-0.10, 0.10, f)), a2 = q(shin, lerp(-1.12, 0.30, f) + drag, 0, 0), a3 = q(foot, lerp(1.30, -0.25, f) + drag, 0, 0), a4 = q(toes, lerp(0.75, -0.5, f), 0, 0)
    if (air > 0.995) return
    const [S, H, d, U, L, N, , M] = this.v as [Vector3, Vector3, Vector3, Vector3, Vector3, Vector3, Vector3, Vector3]
    const lim = this.limbs[`leg${k}`]!, l1 = lim.up.length() * sc, l2 = lim.low.length() * sc, body = B.body!, hips = B.hips!
    const hq = qc.copy(body.quaternion).multiply(hips.quaternion)
    S.copy(this.rest[`leg${k}`]!).applyQuaternion(hips.quaternion).add(hips.position).applyQuaternion(body.quaternion).add(body.position)
    // The heel: half a metre over the toes, which stand
    H.set(side * 0.66, 0.50 * sc, -1.05 * lerp(1, sc, 0.5))
    d.subVectors(H, S)
    const far = Math.min(d.length(), (l1 + l2) * 0.985); d.normalize()
    const cos = clamp((l1 * l1 + far * far - l2 * l2) / (2 * l1 * far), -1, 1), sin = Math.sqrt(1 - cos * cos)
    N.set(side * 0.25, 0.1, 1); N.addScaledVector(d, -N.dot(d)).normalize()
    U.copy(d).multiplyScalar(l1 * cos).addScaledVector(N, l1 * sin)
    L.copy(d).multiplyScalar(far).sub(U)
    M.crossVectors(U, L)
    const q1 = turn(lim.up, lim.n, U, M, qa).clone(), q2 = turn(lim.low, lim.n, L, M, qb).clone(), m = smooth(0, 1, air)
    leg.quaternion.copy(qi.copy(hq).invert().multiply(q1)).slerp(a1, m)
    shin.quaternion.copy(qi.copy(q1).invert().multiply(q2)).slerp(a2, m)
    // Foot and toes as they were sculpted: flat on the floor
    foot.quaternion.copy(qi.copy(q2).invert()).slerp(a3, m)
    toes.quaternion.identity().slerp(a4, m)
  }

  dispose(): void { this.mesh.skeleton.dispose(); (this.mesh.material as MeshLambertMaterial).dispose() }
}
