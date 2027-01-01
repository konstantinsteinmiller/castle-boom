import {
  BackSide, BufferAttribute, BufferGeometry, CanvasTexture, Color, Fog, Group, IcosahedronGeometry, Mesh, MeshBasicMaterial, MeshLambertMaterial,
  RepeatWrapping, ShaderMaterial, SphereGeometry, SRGBColorSpace, Vector3
} from 'three'
import { mulberry32, type Rng } from '../world/rng'
import { inView, type Sight } from './sight'
import type { LandId } from '../data/castles'

/**
 * ─── The land between two walls ──────────────────────────────────────────────
 *
 * Snow or sand or grass, a road to the castle's gate, a river, the player's
 * round of sand in its ring of boulders, trees, mountains and a painted sky.
 * All of it still: four draws and the ground.
 */

/** Where the player's fort stands (its front's plane), and the river's middle. */
export const FORT_Z = 62
export const RIVER_Z = 40
const RIVER_HALF = 5.2
const YARD_R = 15.5
export const YARD_Z = FORT_Z + 4.5

export interface LandLook {
  ground: string; groundDark: string; road: string; edge: string
  sky: string; horizon: string; cloud: string
  rock: string; cap: string; hill: string; hillCap: string
  leaf: string; leafTop: string; trunk: string
  water: string; waterLine: string
  sun: string; sunPower: number; skyLight: string; groundLight: string; ambient: number
}

export const LANDS: Record<LandId, LandLook> = {
  snow: {
    ground: '#eef3fb', groundDark: '#c6d6f0', road: '#e2bd78', edge: '#ffffff', sky: '#2f8fa8', horizon: '#bfe2ea', cloud: '#ffffff',
    rock: '#8f9ab8', cap: '#f4f8ff', hill: '#8a97b4', hillCap: '#e4ecfa', leaf: '#4d7a72', leafTop: '#eef5ff', trunk: '#5b4a44',
    water: '#6fb6ee', waterLine: '#c4e6ff', sun: '#fff0d4', sunPower: 3.30, skyLight: '#cfe2ff', groundLight: '#8a78b8', ambient: 1.95
  },
  meadow: {
    ground: '#8ccf5e', groundDark: '#5fae4c', road: '#e6c382', edge: '#c8ec90', sky: '#3f9ee0', horizon: '#cfeeff', cloud: '#ffffff',
    rock: '#9a9db0', cap: '#a9d978', hill: '#7da8a0', hillCap: '#a6d088', leaf: '#3f9a4a', leafTop: '#9fdc5c', trunk: '#6d4c34',
    water: '#4bb4ea', waterLine: '#c8f2ff', sun: '#fff2c8', sunPower: 3.35, skyLight: '#d6ecff', groundLight: '#7a8a68', ambient: 1.90
  },
  desert: {
    ground: '#efc88a', groundDark: '#dba566', road: '#c98d54', edge: '#ffe2b0', sky: '#46a6c4', horizon: '#ffe6bc', cloud: '#fff4e0',
    rock: '#c08a66', cap: '#efc890', hill: '#c88f6c', hillCap: '#eec08a', leaf: '#5f9a58', leafTop: '#a8cc6a', trunk: '#8a6a48',
    water: '#3fc0c0', waterLine: '#c4fff0', sun: '#ffeabc', sunPower: 3.45, skyLight: '#ffe8cc', groundLight: '#a87a78', ambient: 1.85
  },
  autumn: {
    ground: '#d8b45c', groundDark: '#b98a42', road: '#a87a50', edge: '#f0d488', sky: '#6a9cc4', horizon: '#ffe2c4', cloud: '#fff2e4',
    rock: '#8c8898', cap: '#d8a850', hill: '#94829a', hillCap: '#dca868', leaf: '#d8642c', leafTop: '#ffb03c', trunk: '#5e4232',
    water: '#4f9cd0', waterLine: '#d0ecff', sun: '#ffe4b4', sunPower: 3.35, skyLight: '#ffe6d6', groundLight: '#8a6a80', ambient: 1.85
  },
  dusk: {
    ground: '#a9a6dc', groundDark: '#8480c0', road: '#d0a088', edge: '#d8d4ff', sky: '#41408c', horizon: '#ffb49c', cloud: '#ffc8d0',
    rock: '#6e6c9c', cap: '#cfcaf4', hill: '#66609c', hillCap: '#c4a8dc', leaf: '#4a5a98', leafTop: '#a8a4ec', trunk: '#4a3c5c',
    water: '#5a78dc', waterLine: '#ffd0dc', sun: '#ffcfa8', sunPower: 3.15, skyLight: '#d4ccff', groundLight: '#8a5c98', ambient: 2.00
  }
}

/** A rock or a tree in the soup: its triangles, and the ball round it. */
interface Lump { tree: boolean; from: number; to: number; x: number; y: number; z: number; r: number; seen: boolean }

class Soup {
  private readonly pos: number[] = []
  private readonly col: number[] = []
  tri(a: Vector3, b: Vector3, c: Vector3, ca: Color, cb = ca, cc = ca): void {
    this.pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z)
    this.col.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b)
  }
  get triangles(): number { return this.pos.length / 9 }
  /** All that was added since triangle `from`, as one thing. */
  lump(from: number, tree: boolean): Lump {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
    for (let n = from * 9; n < this.pos.length; n++) { const k = n % 3, v = this.pos[n]!; lo[k] = Math.min(lo[k]!, v); hi[k] = Math.max(hi[k]!, v) }
    const mid = lo.map((v, k) => (v + hi[k]!) / 2)
    return { tree, from, to: this.triangles, x: mid[0]!, y: mid[1]!, z: mid[2]!, r: Math.hypot(...hi.map((v, k) => v - mid[k]!)), seen: true }
  }
  build(): BufferGeometry {
    const geo = new BufferGeometry()
    geo.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3))
    geo.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3))
    geo.computeVertexNormals()
    return geo
  }
}

const up = new Vector3(0, 1, 0)

const boulder = (s: Soup, rng: Rng, x: number, z: number, r: number, tall: number, rock: Color, cap: Color): void => {
  const ico = new IcosahedronGeometry(1, 1)
  const p = ico.getAttribute('position')
  const seen = new Map<string, Vector3>()
  const turn = rng() * 6.28
  const at = (n: number): Vector3 => {
    const key = `${p.getX(n).toFixed(3)},${p.getY(n).toFixed(3)},${p.getZ(n).toFixed(3)}`
    let v = seen.get(key)
    if (!v) {
      const f = 0.74 + rng() * 0.46
      v = new Vector3(p.getX(n) * f, Math.max(-0.35, p.getY(n) * f), p.getZ(n) * f).applyAxisAngle(up, turn)
      v.set(x + v.x * r, v.y * r * tall, z + v.z * r)
      seen.set(key, v)
    }
    return v
  }
  const e = new Vector3(), f = new Vector3(), c = new Color()
  for (let n = 0; n < p.count; n += 3) {
    const a = at(n), b = at(n + 1), d = at(n + 2)
    e.subVectors(b, a); f.subVectors(d, a); e.cross(f).normalize()
    c.copy(e.y > 0.62 ? cap : rock).multiplyScalar(0.86 + rng() * 0.2)
    s.tri(a, b, d, c)
  }
  ico.dispose()
}

const cone = (s: Soup, rng: Rng, x: number, y: number, z: number, r: number, h: number, n: number, low: Color, high: Color): void => {
  const tip = new Vector3(x + (rng() - 0.5) * r * 0.2, y + h, z + (rng() - 0.5) * r * 0.2)
  const ring = Array.from({ length: n }, (_, k) => {
    const a = k / n * Math.PI * 2 + 0.3, f = 0.85 + rng() * 0.3
    return new Vector3(x + Math.cos(a) * r * f, y + (rng() - 0.5) * r * 0.16, z + Math.sin(a) * r * f)
  })
  const foot = new Vector3(x, y + 0.1 * h, z)
  const dark = low.clone().multiplyScalar(0.6)
  for (let k = 0; k < n; k++) {
    const a = ring[k]!, b = ring[(k + 1) % n]!
    s.tri(b, a, tip, low, low, high)
    s.tri(a, b, foot, dark)
  }
}

const tree = (s: Soup, rng: Rng, x: number, z: number, h: number, look: LandLook): void => {
  const trunk = new Color(look.trunk), leaf = new Color(look.leaf), top = new Color(look.leafTop)
  const t = h * 0.07
  for (let k = 0; k < 5; k++) {
    const a = k / 5 * 6.283, b = (k + 1) / 5 * 6.283
    const p = (q: number, y: number) => new Vector3(x + Math.cos(q) * t, y, z + Math.sin(q) * t)
    s.tri(p(b, 0), p(a, 0), p(a, h * 0.3), trunk)
    s.tri(p(b, 0), p(a, h * 0.3), p(b, h * 0.3), trunk)
  }
  if (rng() < 0.72) {
    for (let k = 0; k < 3; k++) cone(s, rng, x, h * (0.2 + k * 0.23), z, h * (0.3 - k * 0.065), h * 0.38, 7, leaf, top)
  } else {
    // A round one
    const r = h * 0.26
    const ico = new IcosahedronGeometry(1, 1)
    const p = ico.getAttribute('position')
    const c = new Color(), v = [new Vector3(), new Vector3(), new Vector3()]
    for (let n = 0; n < p.count; n += 3) {
      for (let k = 0; k < 3; k++) v[k]!.set(x + p.getX(n + k) * r, h * 0.52 + p.getY(n + k) * r * 1.1, z + p.getZ(n + k) * r)
      const high = (v[0]!.y + v[1]!.y + v[2]!.y) / 3 > h * 0.6
      c.copy(high ? top : leaf).multiplyScalar(0.9 + rng() * 0.16)
      s.tri(v[0]!, v[1]!, v[2]!, c)
    }
    ico.dispose()
  }
}

const mountain = (s: Soup, rng: Rng, x: number, z: number, r: number, h: number, look: LandLook): void => {
  const n = 9, rows = 4
  const rock = new Color(look.hill), cap = new Color(look.hillCap)
  const pts: Vector3[][] = []
  for (let q = 0; q <= rows; q++) {
    const f = q / rows
    pts.push(Array.from({ length: n }, (_, k) => {
      const a = k / n * Math.PI * 2
      const w = r * Math.pow(1 - f, 0.85) * (0.8 + rng() * 0.42) * (q === rows ? 0 : 1)
      return new Vector3(x + Math.cos(a) * w * 1.3, h * Math.pow(f, 1.12) * (q === rows ? 1 : 0.86 + rng() * 0.26), z + Math.sin(a) * w)
    }))
  }
  const c = new Color()
  for (let q = 0; q < rows; q++) for (let k = 0; k < n; k++) {
    const a = pts[q]![k]!, b = pts[q]![(k + 1) % n]!, d = pts[q + 1]![k]!, e = pts[q + 1]![(k + 1) % n]!
    for (const [i, j, l] of [[b, a, d], [b, d, e]] as const) {
      const y = (i.y + j.y + l.y) / 3 / h
      c.copy(y > 0.58 + rng() * 0.12 ? cap : rock).multiplyScalar(0.92 + rng() * 0.12)
      s.tri(i, j, l, c)
    }
  }
}

const sky = (look: LandLook, rng: Rng): Mesh => {
  const cv = document.createElement('canvas')
  cv.width = 2048; cv.height = 1024
  const c = cv.getContext('2d')!
  const g = c.createLinearGradient(0, 0, 0, 1024)
  g.addColorStop(0, look.sky)
  g.addColorStop(0.36, look.sky)
  g.addColorStop(0.53, look.horizon)
  g.addColorStop(1, look.horizon)
  c.fillStyle = g
  c.fillRect(0, 0, 2048, 1024)
  const col = new Color(look.cloud), shade = new Color(look.cloud).lerp(new Color(look.sky), 0.35)
  const rgba = (k: Color, a: number): string => `rgba(${Math.round(k.r * 255)},${Math.round(k.g * 255)},${Math.round(k.b * 255)},${a})`
  // (Painted as sRGB: the colours are read back unconverted.)
  col.convertLinearToSRGB(); shade.convertLinearToSRGB()
  const puff = (x: number, y: number, r: number, k: Color, a: number): void => {
    for (const ox of [0, -2048, 2048]) {
      if (x + ox + r < 0 || x + ox - r > 2048) continue
      const q = c.createRadialGradient(x + ox, y, r * 0.1, x + ox, y, r)
      q.addColorStop(0, rgba(k, a)); q.addColorStop(0.86, rgba(k, a)); q.addColorStop(1, rgba(k, 0))
      c.fillStyle = q
      c.fillRect(x + ox - r, y - r, r * 2, r * 2)
    }
  }
  for (let n = 0; n < 9; n++) {
    const x = (n + rng() * 0.8) * 2048 / 9, y = 270 + rng() * 165, w = 60 + rng() * 100
    // One cloud: its underside in shade, the same heap again a little higher in the light
    const heap = Array.from({ length: 26 }, () => { const q = (rng() - 0.5) * 2; return [q * w * 0.9, (1 - q * q) * w * 0.3 * rng(), w * (0.1 + rng() * 0.13) * (1.1 - q * q * 0.35)] as const })
    for (const [ox, up, r] of heap) puff(x + ox, y - up + r * 0.34, r, shade, 1)
    for (const [ox, up, r] of heap) puff(x + ox, y - up, r * 0.97, col, 1)
  }
  const map = new CanvasTexture(cv)
  map.colorSpace = SRGBColorSpace
  map.wrapS = RepeatWrapping
  const m = new Mesh(new SphereGeometry(430, 32, 20), new MeshBasicMaterial({ map, side: BackSide, fog: false, depthWrite: false }))
  m.renderOrder = -10
  m.name = 'sky'
  return m
}

/** `r`: how wide the yard round the fort is; `end`: how far behind the castle's front the road ends. */
const GROUND_GLSL = (r: number, end: number): string => /* glsl */`
uniform vec3 uGround, uDark, uRoad, uEdge;
varying vec3 vLand;
float h2(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
float n2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y);
}
vec3 landColor(vec3 p) {
  vec2 q = p.xz;
  float w = n2(q * 0.55) * 1.1 + n2(q * 1.7) * 0.4;
  vec3 c = mix(uGround, uDark, smoothstep(0.45, 0.8, n2(q * 0.07 + 3.1)) * 0.7);
  // The road from the gate to the river, wider where it opens on the castle
  float road = abs(q.x - 1.6 * sin(q.y * 0.13)) - 2.6 - 3.2 * smoothstep(9.0, 0.0, q.y) - w;
  road = max(road, q.y - ${(RIVER_Z - RIVER_HALF - 0.6).toFixed(1)});
  road = max(road, -q.y - ${end.toFixed(1)});
  // The yard
  float yard = length((q - vec2(0.0, ${YARD_Z.toFixed(1)})) * vec2(${(YARD_R / r).toFixed(3)}, 1.0)) - ${(YARD_R - 3.4).toFixed(1)} - w * 0.8;
  float d = min(road, yard);
  float px = max(fwidth(d), 0.002);
  vec3 sand = uRoad * (0.93 + 0.12 * n2(q * 0.9));
  c = mix(c, uEdge, smoothstep(0.55 + px, 0.55, d));
  c = mix(c, sand * 0.84, smoothstep(px, -px, d));
  c = mix(c, sand, smoothstep(px, -px, d + 0.38));
  // The bank: bare earth down to the water
  c = mix(c, sand * 0.62, smoothstep(-0.12, -0.7, p.y) * step(p.y, -0.1));
  return c;
}
`

export class Land {
  readonly root = new Group()
  readonly look: LandLook
  readonly fog: Fog
  private readonly water: ShaderMaterial
  private readonly made: { dispose(): void }[] = []
  private readonly lumps: Lump[]
  private readonly near: BufferGeometry
  private drawn = 0

  /** `clear`: nothing lies before the castle (it moves). */
  constructor(id: LandId, seed: number, rich: boolean, castleHalf: number, fortHalf = 8, clear = false) {
    // Round the fort with room to spare; a bigger fort makes it wider, not deeper
    const wide = Math.max(YARD_R, fortHalf + 6.5)
    const look = this.look = LANDS[id]
    const rng = mulberry32(seed)
    this.fog = new Fog(new Color(look.horizon), 130, 470)

    // The ground: flat where things fall, cut by the river
    const xs: number[] = [], zs: number[] = []
    for (let x = -300; x <= 300; x += Math.abs(x) < 60 ? 6 : 30) xs.push(x)
    for (let z = -300; z <= 210; z += z > 28 && z < 52 ? 1 : Math.abs(z - 40) < 60 ? 6 : 30) zs.push(z)
    const pos: number[] = [], idx: number[] = []
    const depth = (x: number, z: number): number => {
      const d = Math.abs(z - RIVER_Z - 1.4 * Math.sin(x * 0.045)) - RIVER_HALF
      return -1.7 * Math.min(1, Math.max(0, 0.5 - d / 2.4))
    }
    for (const z of zs) for (const x of xs) pos.push(x, depth(x, z), z)
    for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) {
      const a = j * xs.length + i, b = a + 1, c = a + xs.length, d = c + 1
      idx.push(a, c, b, b, c, d)
    }
    const geo = new BufferGeometry()
    geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
    geo.setIndex(idx)
    geo.computeVertexNormals()
    const mat = new MeshLambertMaterial({ color: '#ffffff' })
    mat.customProgramCacheKey = () => `land${wide}${clear ? 'c' : ''}`
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uGround = { value: new Color(look.ground) }
      sh.uniforms.uDark = { value: new Color(look.groundDark) }
      sh.uniforms.uRoad = { value: new Color(look.road) }
      sh.uniforms.uEdge = { value: new Color(look.edge) }
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLand;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLand = position;')
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${GROUND_GLSL(wide, clear ? 90 : 2)}`)
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = landColor(vLand) * 0.78;')
    }
    const ground = new Mesh(geo, mat)
    ground.receiveShadow = true
    ground.name = 'ground'
    this.root.add(ground)
    this.made.push(geo, mat)

    // Water with a few drawn lines running along it
    this.water = new ShaderMaterial({
      uniforms: { uA: { value: new Color(look.water) }, uB: { value: new Color(look.waterLine) }, uFog: { value: this.fog.color }, uTime: { value: 0 } },
      vertexShader: 'varying vec3 vP; varying float vD; void main() { vP = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); vD = -mv.z; gl_Position = projectionMatrix * mv; }',
      fragmentShader: /* glsl */`
        uniform vec3 uA, uB, uFog; uniform float uTime; varying vec3 vP; varying float vD;
        void main() {
          float mid = vP.z - ${RIVER_Z.toFixed(1)} - 1.4 * sin(vP.x * 0.045);
          float row = floor(mid / 1.1), v = fract(mid / 1.1) - 0.5 + 0.16 * sin(vP.x * 0.6 + row * 2.0 + uTime);
          float run = fract(vP.x / 13.0 + row * 0.37 + uTime * (0.05 + 0.02 * mod(row, 3.0)));
          float len = 0.14 + 0.1 * fract(row * 0.71);
          float px = fwidth(mid / 1.1) + 0.001;
          float line = smoothstep(0.07 + px, 0.07, abs(v)) * smoothstep(0.0, 0.02, run) * smoothstep(len + 0.02, len, run);
          vec3 c = mix(uA, uB, line * 0.8);
          c = mix(c, uA * 0.72, smoothstep(${(RIVER_HALF - 2.2).toFixed(1)}, ${RIVER_HALF.toFixed(1)}, abs(mid)) * 0.5);
          c = mix(c, uFog, smoothstep(130.0, 470.0, vD));
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`
    })
    const w = new BufferGeometry()
    w.setAttribute('position', new BufferAttribute(new Float32Array([-300, -0.95, 30, 300, -0.95, 30, 300, -0.95, 50, -300, -0.95, 50]), 3))
    w.setIndex([0, 3, 1, 1, 3, 2])
    const river = new Mesh(w, this.water)
    river.name = 'river'
    this.root.add(river)
    this.made.push(w, this.water)

    // Stones and trees, one draw
    const near = new Soup(), lumps: Lump[] = []
    const lump = (tree: boolean): void => { lumps.push(near.lump(lumps[lumps.length - 1]?.to ?? 0, tree)) }
    const rock = new Color(look.rock), cap = new Color(look.cap)
    const ring = Math.round(26 * (0.5 + 0.5 * wide / YARD_R))
    for (let k = 0; k < ring; k++) {
      const a = (k + rng() * 0.4) / ring * Math.PI * 2
      // Open towards the castle: the balls leave there, and the river shows
      const z = YARD_Z + Math.sin(a) * YARD_R
      const r = Math.sin(a) < -0.55 ? 1.3 + rng() * 0.7 : 2.1 + rng() * 1.5
      boulder(near, rng, Math.cos(a) * (wide + rng() * 1.6), z, r, 0.75 + rng() * 0.4, rock, cap)
      lump(false)
    }
    for (const [x, z, r] of [[-9, 5.5, 3.1], [-12.5, 8, 2.2], [9.5, 6, 3.4], [13.5, 9.5, 2.3], [-castleHalf - 6, 3, 2.8], [castleHalf + 7, 1, 3.3], [-6.5, 9, 1.2], [7, 11, 1]] as const) {
      if (clear && Math.abs(x) < castleHalf + 4) continue
      boulder(near, rng, x, z, r, 0.7, rock, cap)
      lump(false)
    }
    for (let k = 0; k < (rich ? 64 : 30); k++) {
      const x = (rng() - 0.5) * 190, z = -60 + rng() * 170
      if (Math.abs(x) < castleHalf + 7 && z < 20) continue
      if (Math.abs(x) < 7 && z < RIVER_Z) continue
      if (Math.abs(z - RIVER_Z) < 8.5 || Math.hypot(x * YARD_R / wide, z - YARD_Z) < YARD_R + 6 || (Math.abs(x) < 24 && z > YARD_Z)) continue
      tree(near, rng, x, z, 3.2 + rng() * 3.4, look)
      lump(true)
    }
    const nearGeo = near.build()
    nearGeo.setIndex(new BufferAttribute(new Uint16Array(near.triangles * 3), 1))
    this.lumps = lumps
    this.near = nearGeo
    this.fill(false)
    const paint = new MeshLambertMaterial({ vertexColors: true })
    const nearMesh = new Mesh(nearGeo, paint)
    nearMesh.castShadow = nearMesh.receiveShadow = true
    nearMesh.name = 'stones'
    nearMesh.onBeforeShadow = () => { nearGeo.setDrawRange(0, Infinity) }
    nearMesh.onAfterShadow = () => { nearGeo.setDrawRange(0, this.drawn) }
    this.root.add(nearMesh)

    const far = new Soup()
    for (let k = 0; k < (rich ? 17 : 11); k++) {
      const a = -Math.PI * (0.02 + 0.96 * (k + 0.5 * rng()) / (rich ? 17 : 11))
      const d = 170 + rng() * 80
      mountain(far, rng, Math.cos(a) * d * 1.25, Math.sin(a) * d + 20, 46 + rng() * 40, 34 + rng() * 46, look)
    }
    const farGeo = far.build()
    const farMesh = new Mesh(farGeo, paint)
    farMesh.name = 'mountains'
    this.root.add(farMesh)
    this.made.push(nearGeo, farGeo, paint)

    const dome = sky(look, rng)
    this.root.add(dome)
    this.made.push(dome.geometry, dome.material as MeshBasicMaterial, (dome.material as MeshBasicMaterial).map!)
  }

  /** Before every picture: the rocks and trees in view first in the list, and only they are drawn (all of them for the shadows). */
  cull(sight: Sight | null, shadows: boolean): void {
    let stale = false
    for (const l of this.lumps) {
      const seen = !sight || inView(sight, l.x, l.y, l.z, l.r)
      if (seen !== l.seen) { l.seen = seen; stale = true }
    }
    if (stale || shadows !== this.shadows) this.fill(shadows)
  }

  private shadows = false
  private fill(shadows: boolean): void {
    this.shadows = shadows
    const index = this.near.getIndex()!, count = { rocks: 0, trees: 0, r: 0, t: 0 }
    let k = 0
    const put = (l: Lump): void => { for (let n = l.from * 3; n < l.to * 3; n++) index.array[k++] = n }
    for (const tree of [false, true]) {
      for (const l of this.lumps) if (l.seen && l.tree === tree) { put(l); if (tree) { count.trees++; count.t += l.to - l.from } else { count.rocks++; count.r += l.to - l.from } }
    }
    this.drawn = k
    if (shadows) for (const l of this.lumps) if (!l.seen) put(l)
    index.needsUpdate = true
    this.near.setDrawRange(0, this.drawn)
    // (For the list of what is drawn)
    this.near.userData.split = [['Rocks', count.r, count.rocks], ['Trees', count.t, count.trees]]
    const all = (tree: boolean): number => this.lumps.reduce((n, l) => n + (l.tree === tree ? l.to - l.from : 0), 0)
    this.near.userData.shadows = [['Rocks', all(false), 0], ['Trees', all(true), 0]]
  }

  update(time: number): void { this.water.uniforms.uTime!.value = time }
  dispose(): void { for (const m of this.made) m.dispose() }
}
