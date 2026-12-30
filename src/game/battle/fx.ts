import {
  BufferAttribute, BufferGeometry, Color, CustomBlending, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor,
  OneMinusSrcAlphaFactor, ShaderMaterial, Vector3, type Camera, type Fog
} from 'three'

/**
 * ─── Smoke, fire, sparks, trails ─────────────────────────────────────────────
 *
 * One draw for every puff and spark, one for all trails. Painted shapes with an
 * edge, not soft blobs: a puff has lumps and a lit side and breaks up as it ages.
 * Colours cover what is behind them (nothing is added), so they hold on snow.
 */

/** 0 a puff, 1 fire, 2 a spark drawn along its way, 3 a star (a muzzle's flash). */
type Kind = 0 | 1 | 2 | 3

const VERT = /* glsl */`
attribute vec4 aPos;   // where, size
attribute vec4 aLook;  // kind, age 0..1, chance, turn
attribute vec3 aCol;
attribute vec3 aVel;
varying vec2 vP; varying vec4 vLook; varying vec3 vCol; varying float vD;
void main() {
  vLook = aLook; vCol = aCol;
  vec4 mv = modelViewMatrix * vec4(aPos.xyz, 1.0);
  vec2 p = position.xy;
  vP = p;
  if (aLook.x > 1.5 && aLook.x < 2.5) {
    vec3 v = (modelViewMatrix * vec4(aVel, 0.0)).xyz;
    vec2 d = length(v.xy) > 0.01 ? normalize(v.xy) : vec2(0.0, 1.0);
    float l = 1.0 + min(5.0, length(v.xy) * 0.09);
    mv.xy += (d * p.y * l + vec2(d.y, -d.x) * p.x * 0.34) * aPos.w;
  } else {
    float c = cos(aLook.w), s = sin(aLook.w);
    mv.xy += vec2(p.x * c - p.y * s, p.x * s + p.y * c) * aPos.w;
    // (Never cut by the wall it comes out of.)
    mv.z += aPos.w * 0.5;
  }
  vD = -mv.z;
  gl_Position = projectionMatrix * mv;
}`
const FRAG = /* glsl */`
uniform vec3 uFog; uniform vec2 uFar;
varying vec2 vP; varying vec4 vLook; varying vec3 vCol; varying float vD;
float h(vec2 p) { return fract(sin(dot(p, vec2(12.7, 78.2))) * 43758.5); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() {
  float r = length(vP), a = atan(vP.y, vP.x), age = vLook.y, seed = vLook.z * 40.0;
  vec3 c = vCol; float al;
  if (vLook.x < 1.5) {
    float lump = 0.80 + 0.10 * sin(a * 5.0 + seed) + 0.07 * sin(a * 9.0 - seed * 1.7);
    float d = r - lump;
    float px = fwidth(d) * 1.2 + 0.02;
    al = smoothstep(px, -px, d);
    // It breaks up from inside
    float hole = n(vP * 2.6 + seed);
    al *= smoothstep(age * 1.25 - 0.32, age * 1.25 - 0.18, hole);
    // Lit from above (turned back with the puff)
    float up = vP.y * cos(vLook.w) + vP.x * sin(vLook.w);
    if (vLook.x < 0.5) {
      c *= 0.78 + 0.30 * smoothstep(-0.25, 0.45, up + 0.25 * n(vP * 3.0 - seed));
      al *= 0.92 * smoothstep(1.0, 0.72, age);
    } else {
      float core = r + 0.35 * n(vP * 3.0 + seed) + age * 0.9;
      c = mix(vec3(1.0, 0.96, 0.72), c, smoothstep(0.28, 0.62, core));
      c = mix(c, c * vec3(0.55, 0.22, 0.24), smoothstep(0.85, 1.35, core));
    }
  } else if (vLook.x < 2.5) {
    float d = max(abs(vP.x) - 0.9 * (1.0 - abs(vP.y)), 0.0);
    al = smoothstep(0.12, 0.0, d) * smoothstep(1.0, 0.7, age);
    c = mix(vec3(1.0, 0.97, 0.8), c, smoothstep(0.0, 0.7, abs(vP.x) + abs(vP.y) * 0.6));
  } else {
    float t = abs(fract(a / 6.2831853 * 8.0 + vLook.z) - 0.5) * 2.0;
    float edge = mix(0.34, 1.0, pow(t, 2.4)) * (1.0 - age * 0.5);
    float px = fwidth(r) * 1.5;
    al = smoothstep(px, -px, r - edge) * (1.0 - age * age);
    c = mix(vec3(1.0, 0.98, 0.84), c, smoothstep(0.25, 0.95, r / edge));
  }
  if (al < 0.01) discard;
  c = mix(c, uFog, smoothstep(uFar.x, uFar.y, vD));
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * al, al);
}`

const premultiplied = { transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor } as const

interface Bit {
  kind: Kind; age: number; life: number
  x: number; y: number; z: number; vx: number; vy: number; vz: number
  s0: number; s1: number; seed: number; turn: number; spin: number; drag: number; fall: number
  r: number; g: number; b: number; r1: number; g1: number; b1: number
}

export interface BitOpts {
  kind?: Kind; life?: number; size?: number; grow?: number; color: string; to?: string; drag?: number; fall?: number; spin?: number
}

const colors = new Map<string, Color>()
const color = (c: string): Color => {
  let k = colors.get(c)
  if (!k) { k = new Color(c); colors.set(c, k) }
  return k
}

/** Points kept of a trail. */
const TAIL = 14
export const TRAILS = 22

export class Fx {
  readonly root = new Group()
  private readonly bits: Bit[] = []
  private readonly spare: Bit[] = []
  private readonly pos: InstancedBufferAttribute
  private readonly look: InstancedBufferAttribute
  private readonly col: InstancedBufferAttribute
  private readonly vel: InstancedBufferAttribute
  private readonly geo: InstancedBufferGeometry
  private readonly mat: ShaderMaterial

  private readonly tGeo = new BufferGeometry()
  private readonly tMat: ShaderMaterial
  private readonly tPos: BufferAttribute
  private readonly tLook: BufferAttribute
  private readonly trails = Array.from({ length: TRAILS }, () => ({ on: false, fade: 0, wide: 0.6, n: 1, color: new Color('#fff'), p: new Float32Array(TAIL * 3), t: 0 }))

  constructor(readonly max: number, fog: Fog) {
    const g = this.geo = new InstancedBufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3))
    g.setIndex([0, 1, 2, 0, 2, 3])
    const make = (n: number, name: string) => {
      const a = new InstancedBufferAttribute(new Float32Array(max * n), n)
      a.setUsage(DynamicDrawUsage)
      g.setAttribute(name, a)
      return a
    }
    this.pos = make(4, 'aPos'); this.look = make(4, 'aLook'); this.col = make(3, 'aCol'); this.vel = make(3, 'aVel')
    g.instanceCount = 0
    const far = { value: [fog.near, fog.far] }
    this.mat = new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { uFog: { value: fog.color }, uFar: far }, ...premultiplied })
    const m = new Mesh(g, this.mat)
    m.frustumCulled = false
    m.renderOrder = 6
    m.name = 'bits'

    // Trails: a flat ribbon each, turned to the eye
    const verts = TRAILS * TAIL * 2
    this.tPos = new BufferAttribute(new Float32Array(verts * 3), 3)
    this.tLook = new BufferAttribute(new Float32Array(verts * 4), 4)
    this.tPos.setUsage(DynamicDrawUsage); this.tLook.setUsage(DynamicDrawUsage)
    const side = new Float32Array(verts), idx: number[] = []
    for (let t = 0; t < TRAILS; t++) for (let k = 0; k < TAIL; k++) {
      const a = (t * TAIL + k) * 2
      side[a] = -1; side[a + 1] = 1
      if (k < TAIL - 1) idx.push(a, a + 1, a + 3, a, a + 3, a + 2)
    }
    this.tGeo.setAttribute('position', this.tPos)
    this.tGeo.setAttribute('aLook', this.tLook)
    this.tGeo.setAttribute('aSide', new BufferAttribute(side, 1))
    this.tGeo.setIndex(idx)
    this.tMat = new ShaderMaterial({
      vertexShader: 'attribute vec4 aLook; attribute float aSide; varying vec4 vL; varying float vS; void main() { vL = aLook; vS = aSide; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */`
        varying vec4 vL; varying float vS;
        void main() {
          float px = fwidth(vS) + 0.01;
          float al = vL.a * smoothstep(1.0, 1.0 - px * 1.5, abs(vS)) * (0.72 + 0.28 * smoothstep(0.55, 0.8, abs(vS)));
          if (al < 0.004) discard;
          gl_FragColor = vec4(vL.rgb, 1.0);
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * al, al);
        }`,
      ...premultiplied, side: 2
    })
    const t = new Mesh(this.tGeo, this.tMat)
    t.frustumCulled = false
    t.renderOrder = 5
    t.name = 'trails'
    this.root.add(m, t)
  }

  bit(x: number, y: number, z: number, vx: number, vy: number, vz: number, o: BitOpts): void {
    if (this.bits.length >= this.max) return
    const b = this.spare.pop() ?? {} as Bit
    const c = color(o.color), d = color(o.to ?? o.color)
    const size = o.size ?? 1
    Object.assign(b, {
      kind: o.kind ?? 0, age: 0, life: o.life ?? 0.8, x, y, z, vx, vy, vz, s0: size, s1: size * (o.grow ?? 1.8), seed: Math.random(), turn: Math.random() * 6.28,
      spin: (Math.random() - 0.5) * (o.spin ?? 1.4), drag: o.drag ?? 2.2, fall: o.fall ?? 0, r: c.r, g: c.g, b: c.b, r1: d.r, g1: d.g, b1: d.b
    })
    this.bits.push(b)
  }

  /** A ball goes off in a wall: flash, dust in the wall's colour, sparks. */
  impact(x: number, y: number, z: number, nz: number, dust: string, big: number): void {
    this.bit(x, y, z + nz * 0.8, 0, 0, 0, { kind: 3, life: 0.16, size: 3.6 * big, grow: 1.3, color: '#ffc23a' })
    for (let k = 0; k < 5 * big; k++) {
      const a = Math.random() * 6.28, f = 3 + Math.random() * 6
      this.bit(x, y, z + nz * 0.6, Math.cos(a) * f, Math.sin(a) * f + 2, nz * (3 + Math.random() * 7), { kind: 1, life: 0.3 + Math.random() * 0.25, size: 1.1 * big, grow: 1.6, color: '#ff8a1e', drag: 5 })
    }
    for (let k = 0; k < 9 * big; k++) {
      const a = Math.random() * 6.28, f = 2 + Math.random() * 7
      this.bit(x, y, z + nz * 0.5, Math.cos(a) * f, Math.sin(a) * f + 1.5, nz * (2 + Math.random() * 6), { life: 0.9 + Math.random() * 0.9, size: 1 + Math.random() * 0.8, grow: 2.3, color: k % 3 ? dust : '#f2e6da', to: '#d9cfd0', drag: 3.2, fall: -0.5 })
    }
    for (let k = 0; k < 12 * big; k++) {
      const a = Math.random() * 6.28, f = 8 + Math.random() * 16
      this.bit(x, y, z + nz * 0.5, Math.cos(a) * f, Math.sin(a) * f + 5, nz * (4 + Math.random() * 14), { kind: 2, life: 0.35 + Math.random() * 0.4, size: 0.34, grow: 0.3, color: '#ffb12e', drag: 1.2, fall: 18 })
    }
  }

  /** A module breaks or lands: a roll of dust. */
  dust(x: number, y: number, z: number, tint: string, big = 1): void {
    for (let k = 0; k < 4 * big; k++) {
      const a = Math.random() * 6.28, f = 2 + Math.random() * 5
      this.bit(x + Math.cos(a) * 1.4, y + (Math.random() - 0.3) * 2, z + Math.sin(a) * 1.4, Math.cos(a) * f, 0.6 + Math.random() * 2.4, Math.sin(a) * f, {
        life: 1.1 + Math.random() * 1.1, size: 1.3 + Math.random() * 1.1, grow: 2.1, color: k % 2 ? tint : '#efe6e0', to: '#ddd6d8', drag: 2.4, fall: -0.4
      })
    }
  }

  /** Out of a barrel: `dx dy dz` its way. */
  muzzle(x: number, y: number, z: number, dx: number, dy: number, dz: number, big: number): void {
    this.bit(x + dx, y + dy, z + dz, 0, 0, 0, { kind: 3, life: 0.12, size: 2.5 * big, grow: 1.4, color: '#ffb52a' })
    for (let k = 0; k < 4; k++) {
      const f = 8 + Math.random() * 14
      this.bit(x, y, z, dx * f, dy * f, dz * f, { kind: 1, life: 0.16 + Math.random() * 0.12, size: 0.7 * big, grow: 1.7, color: '#ff8a1e', drag: 5 })
    }
    for (let k = 0; k < 7; k++) {
      const f = 4 + Math.random() * 15, j = 2.2
      this.bit(x + dx * 0.5, y + dy * 0.5, z + dz * 0.5, dx * f + (Math.random() - 0.5) * j, dy * f + (Math.random() - 0.2) * j, dz * f + (Math.random() - 0.5) * j, {
        life: 0.7 + Math.random() * 0.8, size: 0.6 * big, grow: 2.8, color: '#f4f1ee', to: '#cfcad2', drag: 4.4, fall: -0.8
      })
    }
  }

  burst(x: number, y: number, z: number, tint: string, big = 1): void {
    this.bit(x, y, z, 0, 0, 0, { kind: 3, life: 0.18, size: 3.4 * big, grow: 1.4, color: tint })
    for (let k = 0; k < 14 * big; k++) {
      const a = Math.random() * 6.28, b = Math.random() * 3.14, f = 7 + Math.random() * 13
      this.bit(x, y, z, Math.cos(a) * Math.sin(b) * f, Math.cos(b) * f, Math.sin(a) * Math.sin(b) * f, { kind: k % 3 ? 2 : 1, life: 0.4 + Math.random() * 0.3, size: k % 3 ? 0.4 : 0.9, grow: k % 3 ? 0.4 : 1.4, color: tint, drag: 2, fall: k % 3 ? 14 : 0 })
    }
  }

  trailStart(color: string, wide: number, x: number, y: number, z: number): number {
    let n = this.trails.findIndex(t => !t.on && t.fade <= 0)
    if (n < 0) n = 0
    const t = this.trails[n]!
    t.on = true; t.fade = 1; t.wide = wide; t.n = 1; t.t = 0
    t.color.set(color)
    for (let k = 0; k < TAIL; k++) t.p.set([x, y, z], k * 3)
    return n
  }

  trailTo(n: number, x: number, y: number, z: number, dt: number): void {
    const t = this.trails[n]
    if (!t?.on) return
    t.t += dt
    if (t.t > 0.016) { t.t = 0; t.p.copyWithin(3, 0, (TAIL - 1) * 3); t.n = Math.min(TAIL, t.n + 1) }
    t.p[0] = x; t.p[1] = y; t.p[2] = z
  }

  trailEnd(n: number): void { if (this.trails[n]) this.trails[n]!.on = false }

  update(dt: number): void {
    const bits = this.bits
    for (let n = bits.length - 1; n >= 0; n--) {
      const b = bits[n]!
      b.age += dt
      if (b.age >= b.life) { bits[n] = bits[bits.length - 1]!; bits.pop(); this.spare.push(b); continue }
      const d = Math.exp(-b.drag * dt)
      b.vx *= d; b.vy = b.vy * d - b.fall * dt; b.vz *= d
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt
      if (b.y < 0.1) { b.y = 0.1; b.vy *= -0.3 }
      b.turn += b.spin * dt
    }
    for (const t of this.trails) if (!t.on && t.fade > 0) t.fade -= dt * 4
  }

  draw(cam: Camera): void {
    const { bits } = this
    const p = this.pos.array as Float32Array, l = this.look.array as Float32Array, c = this.col.array as Float32Array, v = this.vel.array as Float32Array
    for (let n = 0; n < bits.length; n++) {
      const b = bits[n]!, k = b.age / b.life
      const e = 1 - (1 - k) * (1 - k)
      p[n * 4] = b.x; p[n * 4 + 1] = b.y; p[n * 4 + 2] = b.z; p[n * 4 + 3] = b.s0 + (b.s1 - b.s0) * e
      l[n * 4] = b.kind; l[n * 4 + 1] = k; l[n * 4 + 2] = b.seed; l[n * 4 + 3] = b.turn
      c[n * 3] = b.r + (b.r1 - b.r) * k; c[n * 3 + 1] = b.g + (b.g1 - b.g) * k; c[n * 3 + 2] = b.b + (b.b1 - b.b) * k
      v[n * 3] = b.vx; v[n * 3 + 1] = b.vy; v[n * 3 + 2] = b.vz
    }
    this.geo.instanceCount = bits.length
    if (bits.length) for (const a of [this.pos, this.look, this.col, this.vel]) { a.clearUpdateRanges(); a.addUpdateRange(0, bits.length * a.itemSize); a.needsUpdate = true }

    const tp = this.tPos.array as Float32Array, tl = this.tLook.array as Float32Array
    let any = false
    for (let t = 0; t < TRAILS; t++) {
      const s = this.trails[t]!
      const base = t * TAIL * 2
      const shown = s.fade > 0
      if (shown) any = true
      for (let k = 0; k < TAIL; k++) {
        const a = (base + k * 2) * 3, q = (base + k * 2) * 4
        const j = Math.min(k, s.n - 1)
        const x = s.p[j * 3]!, y = s.p[j * 3 + 1]!, z = s.p[j * 3 + 2]!
        const o = Math.min(j + 1, s.n - 1), i = Math.max(0, j - 1)
        d1.set(s.p[i * 3]! - s.p[o * 3]!, s.p[i * 3 + 1]! - s.p[o * 3 + 1]!, s.p[i * 3 + 2]! - s.p[o * 3 + 2]!)
        d2.set(cam.position.x - x, cam.position.y - y, cam.position.z - z).cross(d1).normalize()
        const f = 1 - k / (TAIL - 1)
        const w = shown ? s.wide * (0.72 + 0.28 * f) : 0
        tp[a] = x - d2.x * w; tp[a + 1] = y - d2.y * w; tp[a + 2] = z - d2.z * w
        tp[a + 3] = x + d2.x * w; tp[a + 4] = y + d2.y * w; tp[a + 5] = z + d2.z * w
        // (It begins behind the ball: seen from the gun it would lie over it.)
        const al = shown ? 0.62 * f * f * Math.max(0, s.fade) * Math.min(1, Math.max(0, k - 1) * 0.4) : 0
        for (const u of [q, q + 4]) { tl[u] = s.color.r; tl[u + 1] = s.color.g; tl[u + 2] = s.color.b; tl[u + 3] = al }
      }
    }
    if (any || this.tDrawn) { this.tPos.needsUpdate = this.tLook.needsUpdate = true }
    this.tDrawn = any
  }

  private tDrawn = true

  dispose(): void { this.geo.dispose(); this.mat.dispose(); this.tGeo.dispose(); this.tMat.dispose() }
}
const d1 = new Vector3(), d2 = new Vector3()
