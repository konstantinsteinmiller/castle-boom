import { BufferAttribute, BufferGeometry, Color, Group, Mesh, Vector2, Vector3, Vector4, type Object3D, type ShaderMaterial } from 'three'
import { sceneQuality } from '../engine/quality'
import { TELL_GLSL } from './floorTell'
import { FloorTrack } from './floorTrack'
import { GROOVE_FRAG } from './gyroHeat'
import { lightMaterial, sheet, ticking } from './neonWave'

/**
 * ─── The Sentinel Prototype's fire ───────────────────────────────────────────
 *
 * The arc its beam will sweep lies on the floor first, arrows running the way
 * it will go (`arc`); the beam out of its eye has a white heart and burns a
 * line that cools where it strikes (`ray`); a shell leaves a scorched hole
 * with glowing cracks (`crater`); a drone that breaks leaves its shield in
 * splinters of glass (`splinter`). Uniforms only: nothing is uploaded per
 * frame, and each kind is one draw however many there are.
 */

/** Holes at once (a barrage and what is left of the last), how long one glows (s). */
export const CRATERS = 12
const CRATER_S = 3.2
/** Shields breaking at once, how long their splinters fly (s). */
export const BREAKS = 3
const SPLINTER_S = 1.1
const RAY_R = 0.11

const ARC_VERT = /* glsl */`
uniform float uFrom;  // the angle it starts from
uniform float uSpan;  // how far it sweeps, and which way
uniform float uOut;
attribute vec4 aCut;
varying vec2 vAt;     // metres off its middle, turned so the sweep's own middle lies ahead
void main() {
  // (A little over on every side: the shape itself is cut in the pixels)
  float half_ = uSpan * 0.5;
  float a = half_ * (aCut.x * 2.0 - 1.0) * 1.03;
  float r = mix(1.4, uOut * 1.03, aCut.y);
  vAt = vec2(sin(a), cos(a)) * r;
  float b = a + uFrom + half_;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(sin(b) * r, 0.05, cos(b) * r, 1.0);
}
`
const ARC_FRAG = /* glsl */`
uniform float uSpan;
uniform float uOut;
uniform float uShow;
uniform float uDue;   // 0..1, how near the beam is
uniform float uGone;  // 0..1, how much of it the beam has swept
uniform vec3 uRed;
varying vec2 vAt;
${TELL_GLSL}
void main() {
  float t = atan(vAt.x, vAt.y) / uSpan + 0.5;
  vec4 c = tellSweep(uRed, length(vAt), t, abs(uSpan), 1.5, uOut, uDue, 0.0, uTime);
  // Swept, it is over
  c.a *= smoothstep(uGone - 0.01, uGone + 0.02, t) * uShow;
  tellOut(c);
}
`

const RAY_VERT = /* glsl */`
uniform float uLong;
attribute vec4 aCut; // round it, along it; 0 its heart, 1 its halo
varying vec3 vN;
varying vec3 vV;
varying vec2 vAt;
void main() {
  float a = aCut.x * 6.2831853;
  vec3 n = vec3(cos(a), sin(a), 0.0);
  float z = aCut.y * uLong;
  float r = ${RAY_R.toFixed(2)} * (aCut.z < 0.5 ? 1.0 : 2.7) * (1.0 + 0.16 * sin(z * 4.0 - uTime * 37.0));
  vec4 p = modelViewMatrix * vec4(n.x * r, n.y * r, z, 1.0);
  vN = normalMatrix * n;
  vV = -p.xyz;
  vAt = vec2(z, aCut.z);
  gl_Position = projectionMatrix * p;
}
`
const RAY_FRAG = /* glsl */`
uniform float uLong;
uniform float uGrow;
uniform vec3 uRed;
varying vec3 vN;
varying vec3 vV;
varying vec2 vAt;
void main() {
  float f = abs(dot(normalize(vN), normalize(vV)));
  if (vAt.y < 0.5) lay(mix(uRed, vec3(1.0, 0.95, 0.92), smoothstep(0.2, 0.65, f)), uGrow);
  else {
    // Pulses down it
    float run = 0.7 + 0.3 * sin(vAt.x * 2.6 - uTime * 44.0);
    lay(uRed, f * f * 0.6 * run * uGrow);
  }
}
`

const CRATER_VERT = /* glsl */`
uniform vec4 uHole[${CRATERS}]; // x, z, its radius, how old (0..1; 1: none)
attribute vec4 aCut;
varying vec3 vAt;  // -1..1 twice, its age
varying float vNo;
void main() {
  vec4 h = uHole[int(aCut.z + 0.5)];
  vec2 q = aCut.xy * 2.0 - 1.0;
  vAt = vec3(q, h.w);
  vNo = aCut.z;
  // (Each a hair over the last: two that overlap do not fight)
  gl_Position = h.w >= 1.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(h.x + q.x * h.z, 0.03 + aCut.z * 0.001, h.y + q.y * h.z, 1.0);
}
`
const CRATER_FRAG = /* glsl */`
varying vec3 vAt;
varying float vNo;
void main() {
  float r = length(vAt.xy);
  float a = atan(vAt.y, vAt.x) + vNo * 1.7;
  float torn = 0.72 + 0.10 * sin(a * 5.0) + 0.07 * sin(a * 11.0 + 1.3) + 0.05 * sin(a * 19.0);
  if (r > 1.0) discard;
  float hole = 1.0 - smoothstep(torn * 0.72, torn, r);
  // Cracks out of it, and an ember rim, both cooling
  float vein = abs(sin(a * 4.5 + 1.4 * sin(r * 6.0 + vNo)));
  float crack = (1.0 - smoothstep(0.0, 0.10 + 0.10 * (1.0 - r), vein)) * smoothstep(0.1, 0.35, r) * (1.0 - smoothstep(0.7, 1.0, r));
  float rim = exp(-abs(r - torn * 0.62) * 13.0);
  float cool = 1.0 - vAt.z;
  float hot = max(rim * 0.8, crack) * cool * cool;
  vec3 c = mix(vec3(0.75, 0.10, 0.03), vec3(1.0, 0.66, 0.24), hot);
  float soot = hole * 0.95;
  lay(mix(vec3(0.015, 0.01, 0.015), c, step(0.05, hot) * min(1.0, hot * 1.6)), max(soot, hot) * smoothstep(0.0, 0.25, cool));
}
`

const GLASS_VERT = /* glsl */`
uniform vec4 uAt[${BREAKS}]; // where its middle was, how long ago (s; negative: none)
uniform vec2 uWay[${BREAKS}]; // which way the pane looked
attribute vec3 aMid;   // the splinter's middle on the pane; which break
attribute vec3 aRand;
varying vec3 vEdge;
varying float vAge;
void main() {
  int k = int(aMid.z + 0.5);
  float t = uAt[k].w;
  vec2 w = uWay[k];
  vec3 out_ = vec3(w.x, 0.0, w.y);
  vec3 right = vec3(w.y, 0.0, -w.x);
  // Tumbling about its own middle, thrown out and up, and down again
  float a = t * (5.0 + 9.0 * aRand.x);
  vec3 ax = normalize(aRand - 0.5 + vec3(0.01));
  vec3 q = position;
  q = q * cos(a) + cross(ax, q) * sin(a) + ax * dot(ax, q) * (1.0 - cos(a));
  vec2 m = aMid.xy * (1.0 + t * (3.0 + 3.0 * aRand.y));
  vec3 p = uAt[k].xyz + right * (m.x + q.x) + vec3(0.0, m.y + q.y, 0.0) + out_ * (q.z + t * (1.0 + 3.2 * aRand.z));
  p.y = max(0.05, p.y + t * (1.2 + 1.6 * aRand.x) - 6.5 * t * t);
  vEdge = vec3(gl_VertexID % 3 == 0 ? 1.0 : 0.0, gl_VertexID % 3 == 1 ? 1.0 : 0.0, gl_VertexID % 3 == 2 ? 1.0 : 0.0);
  vAge = t / ${SPLINTER_S.toFixed(2)};
  gl_Position = t < 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`
const GLASS_FRAG = /* glsl */`
varying vec3 vEdge;
varying float vAge;
void main() {
  float e = 1.0 - smoothstep(0.03, 0.12, min(vEdge.x, min(vEdge.y, vEdge.z)));
  lay(mix(vec3(0.10, 0.55, 0.85), vec3(0.80, 0.98, 1.0), e), (0.35 + 0.6 * e) * (1.0 - smoothstep(0.55, 1.0, vAge)));
}
`

/** A hexagonal pane in triangles, no two alike, `BREAKS` times over. */
const panes = (R: number, low: boolean): BufferGeometry => {
  const pos: number[] = []
  const mid: number[] = []
  const rand: number[] = []
  const hash = (n: number): number => { const s = Math.sin(n * 91.7) * 43758.5; return s - Math.floor(s) }
  const at = (ring: number, i: number): [number, number] => {
    const a = (i / 6) * Math.PI * 2
    const r = ring === 0 ? 0 : ring === 1 ? R * (0.42 + 0.16 * hash(i % 6)) : R
    return [Math.cos(a) * r, Math.sin(a) * r]
  }
  let n = 0
  for (let k = 0; k < BREAKS; k++) {
    for (let i = 0; i < 6; i++) {
      const [o, a, b, c, d] = [at(0, 0), at(1, i), at(1, i + 1), at(2, i), at(2, i + 1)]
      for (const tri of low ? [[o, c, d]] : [[o, a, b], [a, c, d], [a, d, b]]) {
        const m = [0, 1].map(q => tri.reduce((s, p) => s + p[q]!, 0) / 3)
        const s = [hash(++n), hash(n + 40), hash(n + 80)]
        for (const p of tri) {
          pos.push(p[0]! - m[0]!, p[1]! - m[1]!, 0)
          mid.push(m[0]!, m[1]!, k)
          rand.push(...s)
        }
      }
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('aMid', new BufferAttribute(new Float32Array(mid), 3))
  g.setAttribute('aRand', new BufferAttribute(new Float32Array(rand), 3))
  return g
}

const RED = '#ff2436'

export class SentinelFire {
  readonly root = new Group()
  private readonly fan: Mesh
  private readonly fanMat: ShaderMaterial
  private readonly beam: Mesh
  private readonly beamMat: ShaderMaterial
  private readonly burn: FloorTrack
  private readonly holes: Mesh
  private readonly hole: Vector4[]
  private readonly glass: Mesh
  private readonly pane: Vector4[]
  private readonly way: Vector2[]
  private next = 0
  private broke = 0
  private seen = 0
  private to = new Vector3()
  /** Drawn twice with nothing to see, so nothing is compiled in the fight. */
  private warm = 2
  private hidden: Object3D[] = []

  constructor(private readonly floor: number) {
    const low = sceneQuality() === 'low'
    this.root.position.y = floor
    const red = { uRed: { value: new Color(RED) } }
    this.fanMat = lightMaterial(ARC_VERT, ARC_FRAG, { ...red, uFrom: { value: 0 }, uSpan: { value: 1 }, uOut: { value: 1 }, uShow: { value: 0 }, uDue: { value: 0 }, uGone: { value: 0 } })
    this.fan = ticking(new Mesh(sheet([{ u: low ? 20 : 36, v: 3 }]), this.fanMat), this.fanMat, 2)
    this.beamMat = lightMaterial(RAY_VERT, RAY_FRAG, { ...red, uLong: { value: 1 }, uGrow: { value: 0 } })
    // (The halo first: over the heart it would dull it)
    this.beam = ticking(new Mesh(sheet([{ u: low ? 8 : 14, v: low ? 10 : 22, more: [1, 0] }, { u: low ? 7 : 10, v: low ? 10 : 22 }]), this.beamMat), this.beamMat, 7)
    this.burn = new FloorTrack({ points: 44, gap: 0.45, life: 1.5, half: 0.3 }, GROOVE_FRAG)
    this.hole = Array.from({ length: CRATERS }, () => new Vector4(0, 0, 1, 1))
    const holeMat = lightMaterial(CRATER_VERT, CRATER_FRAG, { uHole: { value: this.hole } })
    this.holes = ticking(new Mesh(sheet(this.hole.map((_, k) => ({ u: 1, v: 1, more: [k, 0] as const }))), holeMat), holeMat, 1)
    this.pane = Array.from({ length: BREAKS }, () => new Vector4(0, 0, 0, -1))
    this.way = Array.from({ length: BREAKS }, () => new Vector2(0, 1))
    const glassMat = lightMaterial(GLASS_VERT, GLASS_FRAG, { uAt: { value: this.pane }, uWay: { value: this.way } })
    this.glass = ticking(new Mesh(panes(0.52, low), glassMat), glassMat, 6)
    this.root.add(this.holes, this.fan, this.burn.mesh, this.glass, this.beam)
    for (const o of this.root.children) o.visible = false
  }

  /** The two frames in which it is drawn unseen, to compile it. */
  get warming(): boolean {
    return this.warm > 0
  }

  /** The arc round (x, z) from angle `from`, `span` rad on (its sign: which
   *  way), `out` m far: said every tick. `due`: how near the beam is (0..1);
   *  `gone`: how much of it is swept. */
  arc(x: number, z: number, from: number, span: number, out: number, show: number, due: number, gone = 0): void {
    const u = this.fanMat.uniforms
    this.fan.position.set(x, 0, z)
    u.uFrom!.value = from
    u.uSpan!.value = span
    u.uOut!.value = out
    u.uShow!.value = show
    u.uDue!.value = due
    u.uGone!.value = gone
    this.fan.visible = show > 0.01
  }

  /** The beam this tick, from its eye (x, y, z in the world) to the floor at (tx, tz). */
  ray(x: number, y: number, z: number, tx: number, tz: number): void {
    this.seen = 0.05
    this.beam.visible = true
    this.beam.position.set(x, y - this.floor, z)
    // (`lookAt` is in world places)
    this.beam.lookAt(this.to.set(tx, this.floor + 0.05, tz))
    this.beamMat.uniforms.uLong!.value = Math.hypot(tx - x, y - this.floor - 0.05, tz - z)
    this.burn.say(tx, tz, 1)
  }

  /** A shell has come down at (x, z). */
  crater(x: number, z: number, r = 1.15): void {
    this.hole[this.next++ % CRATERS]!.set(x, z, r, 0)
    this.holes.visible = true
  }

  /** A drone's shield breaks at (x, y, z), looking the way `yaw`. */
  splinter(x: number, y: number, z: number, yaw: number): void {
    const k = this.broke++ % BREAKS
    this.pane[k]!.set(x, y - this.floor, z, 0)
    this.way[k]!.set(Math.sin(yaw), Math.cos(yaw))
    this.glass.visible = true
  }

  /** What there is to see now. */
  get lit(): { arc: boolean; ray: boolean; burn: number; craters: number; splinters: number } {
    return {
      arc: this.fan.visible, ray: this.beam.visible, burn: this.burn.lit,
      craters: this.hole.filter(h => h.w < 1).length, splinters: this.pane.filter(p => p.w >= 0).length
    }
  }

  /** The arc and the beam gone at once; what is burnt cools by itself. */
  clear(): void {
    this.fan.visible = false
    this.beam.visible = false
    this.seen = 0
  }

  update(dt: number): void {
    if (this.warm > 0) {
      const on = --this.warm > 0
      if (on) this.hidden = this.root.children.filter(o => !o.visible)
      for (const o of this.hidden) o.visible = on
      if (on) return
      this.hidden = []
    }
    this.burn.update(dt)
    this.seen -= dt
    const u = this.beamMat.uniforms.uGrow!
    u.value = Math.max(0, Math.min(1, (u.value as number) + (this.seen > 0 ? dt / 0.08 : -dt / 0.12)))
    this.beam.visible = (u.value as number) > 0 || this.seen > 0
    if (this.holes.visible) {
      let left = false
      for (const h of this.hole) left = (h.w = Math.min(1, h.w + dt / CRATER_S)) < 1 || left
      this.holes.visible = left
    }
    if (this.glass.visible) {
      let left = false
      for (const p of this.pane) {
        if (p.w < 0) continue
        p.w += dt
        if (p.w > SPLINTER_S) p.w = -1
        else left = true
      }
      this.glass.visible = left
    }
  }

  dispose(): void {
    this.root.removeFromParent()
    this.root.traverse((o) => { (o as Mesh).geometry?.dispose() })
  }
}
