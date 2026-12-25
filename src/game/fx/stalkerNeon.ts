import { Color, Group, Mesh, Vector4, type Object3D, type ShaderMaterial } from 'three'
import { sceneQuality } from '../engine/quality'
import { TELL_GLSL } from './floorTell'
import { FloorTrack } from './floorTrack'
import { NEON_PINK, NeonWave, lightMaterial, sheet, ticking } from './neonWave'
import type { Particles } from './particles'

/**
 * ─── The Glitch Stalker's light ──────────────────────────────────────────────
 *
 * The Neon Master's (`neonWave.ts`) in its pink and cyan: his tubes and
 * equaliser bars run out from under it where a blink lands, as far as it cuts,
 * and its two blades leave their crescents in the air (`strike`). Its own is
 * the static it comes and goes in (`rift`: a column of lit cells that falls
 * apart, or draws together), and the laser grid (`lasers`): lines on the floor
 * that glow up as their turn comes, then a curtain of tubes standing on each
 * while it hurts, and the burn it leaves; and the track its wheel draws on the
 * floor as it rides (`track`). The whole grid is one draw, so is the track. It all
 * moves in the shaders: only uniforms change.
 */

export const STALKER_CYAN = '#3ff4ff'
/** The most lines a grid has. */
export const LASERS = 14
/** How high a curtain stands (m): there is no way over it. */
export const LASER_TALL = 1.5
/** How long a line glows on after it has fired (s). */
const BURN_S = 0.55
const RIFTS = 6
/** The wheel's track: its points, how far apart (m), how long it glows (s). */
const TRACK = 36
const TRACK_GAP = 0.34
const TRACK_S = 1.5
const RIFT_S = 0.42
const RIFT_TALL = 2.5
/** How fast the ring runs out from a strike (m/s). */
const RING_OUT = 9

const LASER_VERT = /* glsl */`
#define N ${LASERS}
uniform vec4 uLine[N]; // from x, z to x, z
uniform float uFire[N]; // when it fires, after the first
uniform float uAct;   // since the first one's turn (s); below 0: the wind-up
uniform float uOn;    // how long one burns
uniform float uHalf;
attribute vec4 aCut; // along it, across it (or up), which line, 1: its curtain
varying vec4 vAt;    // metres along, across (or up), how long it is, which part
varying vec2 vTurn;  // since it fired (s), its turn
void main() {
  int i = int(aCut.z + 0.5);
  vec4 l = uLine[i];
  vec2 way = l.zw - l.xy;
  float len = length(way);
  float since = uAct - uFire[i];
  bool up = aCut.w > 0.5;
  bool off = len < 0.01 || since > uOn + (up ? 0.08 : ${BURN_S.toFixed(2)}) || (up && since < 0.0);
  vec2 d = way / max(len, 0.01);
  float side = (aCut.y * 2.0 - 1.0) * uHalf;
  vec2 at = l.xy + way * aCut.x + (up ? vec2(0.0) : vec2(-d.y, d.x) * side);
  float y = up ? aCut.y * ${LASER_TALL.toFixed(2)} : 0.05;
  vAt = vec4(aCut.x * len, up ? y : side, len, aCut.w);
  vTurn = vec2(since, uFire[i]);
  gl_Position = off ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(at.x, y, at.y, 1.0);
}
`
const LASER_FRAG = /* glsl */`
uniform float uAct;
uniform float uWarn; // 0..1: the wind-up
uniform float uOn;
uniform float uHalf;
uniform vec3 uRed;
varying vec4 vAt;
varying vec2 vTurn;
${TELL_GLSL}
void main() {
  float ends = min(vAt.x, vAt.z - vAt.x);
  float since = vTurn.x;
  if (vAt.w > 0.5) {
    // The curtain: four tubes between a lamp at either end
    float on = smoothstep(0.0, 0.03, since) * (1.0 - smoothstep(uOn, uOn + 0.08, since));
    float hum = 0.75 + 0.25 * sin(vAt.x * 5.0 - uTime * 40.0);
    vec4 a = tube(uPink, vAt.y - 0.14, 0.12);
    vec4 b = tube(uRed, vAt.y - 0.54, 0.10);
    vec4 c = tube(uPink, vAt.y - 0.94, 0.10);
    vec4 e = tube(uRed, vAt.y - 1.32, 0.08);
    vec4 t = a.a > b.a ? a : b;
    t = t.a > c.a ? t : c;
    t = t.a > e.a ? t : e;
    float haze = 0.20 * hum * (1.0 - vAt.y / ${LASER_TALL.toFixed(2)});
    float post = (1.0 - smoothstep(0.10, 0.14, ends)) * step(vAt.y, 1.42);
    lay(mix(mix(uRed, t.rgb, smoothstep(0.0, 0.2, t.a)), vec3(1.0, 0.86, 0.95), post), max(max(t.a, haze), post) * on);
    return;
  }
  // The floor: its two edges, as wide as it hurts, and what fills between them
  float x = abs(vAt.y);
  vec4 edge = tube(uRed, x - uHalf + 0.05, 0.075);
  float tip = smoothstep(0.0, 0.25, ends);
  if (since < 0.0) {
    // The wind-up: a pulse runs through them in the order they will fire in
    float beat = 0.5 + 0.5 * sin(uTime * (8.0 + 10.0 * uWarn) - vTurn.y * 9.0);
    float due = uAct < 0.0 ? 0.0 : 1.0 - smoothstep(0.0, 0.66, -since);
    float a = uAct < 0.0 ? 0.35 + 0.35 * uWarn + 0.25 * beat * uWarn : 0.55 + 0.45 * due;
    vec4 t = tellLane(uRed, vec2(x, vAt.x), uHalf - 0.04, vAt.z, due, due, uTime, 0.0);
    t.a *= a;
    tellOut(t);
    return;
  }
  // Lit, then burnt in, and out
  float burn = 1.0 - smoothstep(uOn * 0.6, uOn + ${BURN_S.toFixed(2)}, since);
  float hot = 1.0 - smoothstep(uOn, uOn + 0.1, since);
  lay(mix(mix(uRed, uPink, 0.5), vec3(1.0, 0.84, 0.96), hot * (1.0 - x / uHalf)), max(edge.a, 0.55 + 0.35 * hot) * burn * burn * tip);
}
`

const RIFT_VERT = /* glsl */`
uniform float uAge;    // 0..1
uniform float uGather; // 1: it draws together, 0: it falls apart
attribute vec4 aCut;
varying vec2 vAt;
void main() {
  float a = aCut.x * 6.2831853;
  float open = uGather > 0.5 ? 1.0 - uAge : uAge;
  // (the lower part of it keeps together longer)
  float r = 0.46 + (0.15 + 0.55 * aCut.y) * open * open;
  vAt = aCut.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(sin(a) * r, 0.03 + aCut.y * ${RIFT_TALL.toFixed(2)} * (0.82 + 0.18 * open), cos(a) * r, 1.0);
}
`
const RIFT_FRAG = /* glsl */`
uniform float uAge;
uniform float uGather;
uniform float uSeed;
varying vec2 vAt;
float rnd(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + uSeed) * 43758.5453); }
void main() {
  // Cells of a bad picture: whole rows slip sideways, another picture 20 times a second
  float t = floor(uTime * 20.0);
  float row = floor(vAt.y * 30.0);
  float slip = rnd(vec2(row, t)) > 0.7 ? floor(rnd(vec2(t, row)) * 9.0) : 0.0;
  float col = floor(vAt.x * 26.0 + slip);
  float full = uGather > 0.5 ? smoothstep(0.0, 0.75, uAge) * (1.0 - smoothstep(0.92, 1.0, uAge)) : (1.0 - uAge) * (1.0 - uAge);
  float lit = step(1.0 - 0.62 * full, rnd(vec2(floor(col / 3.0), row + t * 3.0)));
  float gap = step(0.16, fract(vAt.y * 30.0));
  float bar = step(0.93 - 0.05 * full, rnd(vec2(row, t + 5.0)));
  vec3 c = rnd(vec2(row, floor(col / 3.0))) > 0.42 ? uViolet : uPink;
  lay(mix(c, vec3(1.0), bar * 0.6), max(lit * 0.8, bar * full) * gap);
}
`

const TRACK_FRAG = /* glsl */`
void main() {
  // Two thin lines of light, the tread between them
  vec4 e = tube(uViolet, abs(vAt.x) - 0.72, 0.42);
  float mid = 0.30 * (1.0 - smoothstep(0.3, 0.8, abs(vAt.x)));
  lay(mix(uPink, e.rgb, e.a), max(e.a, mid) * min(1.0, vAt.y * 1.5));
}
`

interface Rift { mesh: Mesh; mat: ShaderMaterial; age: number; life: number }

/** One line of the grid: where it runs, and when it fires after the first (s). */
export interface Laser { x0: number; z0: number; x1: number; z1: number; fireAt: number }

export class StalkerNeon {
  readonly root = new Group()
  /** His ring and crescents, in its colours. */
  readonly wave: NeonWave
  private readonly low = sceneQuality() === 'low'
  private readonly rifts: Rift[] = []
  private readonly grid: Mesh
  private readonly gridMat: ShaderMaterial
  private readonly trail = new FloorTrack({ points: TRACK, gap: TRACK_GAP, life: TRACK_S, half: 0.3 }, TRACK_FRAG, { uViolet: { value: new Color(STALKER_CYAN) } })
  private said = 0
  private last = 0
  /** Drawn once with nothing to see, so nothing is compiled in the fight. */
  private warm = 2

  /** `reach`: how far a strike cuts; `half`, `on`: a laser's half width (m) and how long it burns (s). */
  constructor(private readonly fx: Pick<Particles, 'emit'>, floor: number, private readonly reach: number, half: number, private readonly on: number) {
    this.root.position.y = floor
    this.wave = new NeonWave({ reach, gap: this.low ? 0.7 : 0.5, second: STALKER_CYAN, floor })
    this.root.add(this.wave.root)
    const cut = sheet(Array.from({ length: LASERS }, (_, k) => [{ u: 1, v: 1, more: [k, 0] as const }, { u: 1, v: 1, more: [k, 1] as const }]).flat())
    this.gridMat = lightMaterial(LASER_VERT, LASER_FRAG, {
      uLine: { value: Array.from({ length: LASERS }, () => new Vector4()) }, uFire: { value: new Array<number>(LASERS).fill(0) },
      uAct: { value: -1 }, uWarn: { value: 0 }, uOn: { value: on }, uHalf: { value: half }, uRed: { value: new Color('#ff2d6a') }
    })
    this.grid = ticking(new Mesh(cut, this.gridMat), this.gridMat, 5)
    this.grid.visible = false
    this.root.add(this.grid)
    this.root.add(this.trail.mesh)
    const round = sheet([{ u: this.low ? 14 : 24, v: 3 }])
    for (let k = 0; k < RIFTS; k++) {
      const mat = lightMaterial(RIFT_VERT, RIFT_FRAG, { uAge: { value: 1 }, uGather: { value: 0 }, uSeed: { value: k * 1.7 }, uViolet: { value: new Color(STALKER_CYAN) } })
      const mesh = ticking(new Mesh(round, mat), mat, 7)
      mesh.visible = false
      this.rifts.push({ mesh, mat, age: -1, life: RIFT_S })
      this.root.add(mesh)
    }
  }

  /** The two frames in which it is drawn unseen, to compile it. */
  get warming(): boolean {
    return this.warm > 0
  }

  /** A column of static at (x, z): drawing together for something to come out of
   *  (`gather`), or falling apart where something was. `s`: how long (s). */
  rift(x: number, z: number, gather: boolean, s = RIFT_S): void {
    const r = this.rifts.find(q => q.age < 0) ?? this.rifts.reduce((a, b) => (b.age > a.age ? b : a))
    r.age = 0
    r.life = s
    r.mesh.position.set(x, 0, z)
    r.mesh.visible = true
    r.mat.uniforms.uAge!.value = 0
    r.mat.uniforms.uGather!.value = gather ? 1 : 0
  }

  /** Columns of static standing now. */
  get rifted(): number {
    return this.rifts.filter(r => r.age >= 0).length
  }

  /** Its wheel stands at (x, z), riding this hard (0..1): said every tick. */
  track(x: number, z: number, hard: number): void {
    this.trail.say(x, z, hard)
  }

  /** How much of its track glows (0..1, its brightest). */
  get tracked(): number {
    return this.trail.lit
  }

  /** The two crescents of a cut alone, where it cuts from. */
  cut(x: number, z: number, yaw: number): void {
    this.wave.slash(x, 1.25, z, yaw, 1, NEON_PINK)
    this.wave.slash(x, 0.95, z, yaw, -1, STALKER_CYAN)
  }

  /** It lands on its ring: the light runs out as far as it cuts, both blades through the air. */
  strike(x: number, z: number, yaw: number): void {
    this.wave.cast(x, z, this.reach, RING_OUT)
    this.cut(x, z, yaw)
  }

  /** A grid of these lines from now on. */
  lay(lines: readonly Laser[]): void {
    const { uLine, uFire } = this.gridMat.uniforms
    this.last = 0
    for (let k = 0; k < LASERS; k++) {
      const l = lines[k]
      ;(uLine!.value as Vector4[])[k]!.set(l?.x0 ?? 0, l?.z0 ?? 0, l?.x1 ?? 0, l?.z1 ?? 0)
      ;(uFire!.value as number[])[k] = l?.fireAt ?? 0
      if (l) this.last = Math.max(this.last, l.fireAt)
    }
  }

  /** The grid laid down last: said every tick, `warn` 0..1 through its wind-up,
   *  then `act` s since the first line's turn (below 0 before). Fallen silent
   *  in the act it burns out by itself. */
  lasers(warn: number, act: number): void {
    const u = this.gridMat.uniforms
    this.said = 0.05
    u.uWarn!.value = warn
    u.uAct!.value = act < 0 ? -1 : act
    this.grid.visible = true
  }

  /** Is any of the grid drawn? */
  get lit(): boolean {
    return this.grid.visible
  }

  /** The ring and the grid gone, at once; the static goes by itself. */
  clear(): void {
    this.wave.halt()
    this.grid.visible = false
  }

  update(dt: number): void {
    this.wave.update(dt, this.fx)
    if (this.warm > 0) {
      this.warmUp(--this.warm > 0)
      return
    }
    for (const r of this.rifts) {
      if (r.age < 0) continue
      r.age += dt / r.life
      r.mat.uniforms.uAge!.value = Math.min(1, r.age)
      if (r.age < 1) continue
      r.age = -1
      r.mesh.visible = false
    }
    this.trail.update(dt)
    if (!this.grid.visible) return
    this.said -= dt
    if (this.said > 0) return
    const u = this.gridMat.uniforms
    if (u.uAct!.value >= 0) u.uAct!.value += dt
    if (u.uAct!.value < 0 || u.uAct!.value > this.last + this.on + BURN_S) this.grid.visible = false
  }

  private hidden: Object3D[] = []
  private warmUp(on: boolean): void {
    if (on) {
      this.root.traverse((o) => { if (!o.visible) this.hidden.push(o) })
      for (const o of this.hidden) o.visible = true
      return
    }
    // (What has begun since stays)
    for (const o of this.hidden) if (!this.rifts.some(r => r.mesh === o && r.age >= 0)) o.visible = false
    this.hidden = []
  }

  dispose(): void {
    this.root.removeFromParent()
    this.root.traverse((o) => { (o as Mesh).geometry?.dispose() })
  }
}
