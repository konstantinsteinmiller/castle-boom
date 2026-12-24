import { Color, CustomBlending, DoubleSide, FrontSide, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, Vector3, type BufferGeometry, type IUniform } from 'three'
import { sceneQuality } from '../engine/quality'
import { GroundWave } from './groundWave'
import { sheet, ticking } from './neonWave'
import type { Particles } from './particles'

/**
 * ─── Dr. Vex's core (all he sends outwards that is no Master's) ──────────────
 *
 * Crimson light with a white-hot heart: a wall of it that runs out from him
 * exactly where it hits, over a floor that glows in cracks behind it (the roar,
 * the charged blast, the dive), and the beam out of his core that sweeps the
 * arena. Under the beam the floor shows the very ground it bites: as a warning
 * first, then alight. The shapes are made in the vertex shader: nothing is
 * uploaded per frame.
 */

/** How far a wave can run (m), how high its wall stands, how far the glow trails it. */
export const VEX_REACH = 13
export const WALL_TALL = 1.05
const TRAIL = 2.6
/** The beam's own thickness (m, to each side), its halo against that. */
const BEAM_R = 0.13
const HALO = 2.6
/** How long the beam takes to die once nobody asks for it (s). */
const FADE_S = 0.14

/** Half the angle the beam bites at `r` m from him (rad): the sweep's own rule. */
export const sweepHalf = (r: number): number => 0.1 + 0.8 / Math.max(2, r)

const HEAD = /* glsl */`
uniform float uTime;
uniform vec3 uHot;
uniform vec3 uRed;
uniform vec3 uDeep;
void lay(vec3 c, float a) {
  if (a <= 0.003) discard;
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  // Light, but it covers what is behind it: his arena is red as well
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * 0.85);
}
`
const coreMaterial = (vertexShader: string, fragment: string, uniforms: Record<string, IUniform>, side: typeof DoubleSide | typeof FrontSide = DoubleSide): ShaderMaterial => new ShaderMaterial({
  uniforms: {
    uTime: { value: 0 }, uHot: { value: new Color('#fff0e6') }, uRed: { value: new Color('#ff2236') }, uDeep: { value: new Color('#7a0418') }, ...uniforms
  },
  vertexShader,
  fragmentShader: HEAD + fragment,
  transparent: true,
  depthWrite: false,
  side,
  blending: CustomBlending,
  blendSrc: OneFactor,
  blendDst: OneMinusSrcAlphaFactor
})

const WAVE_VERT = /* glsl */`
uniform float uFront;
uniform float uReach;
attribute vec4 aCut; // round it, across it; 0 the wall, 1 the floor behind it
varying vec2 vAt; // the angle; the share of its height, or of the trail
varying float vKind;
varying float vOut; // metres from its middle
void main() {
  float r = min(max(0.0, uFront), uReach);
  float a = aCut.x * 6.2831853;
  float up = min(1.0, 0.35 + uFront * 0.5) * ${WALL_TALL.toFixed(2)};
  vAt = vec2(a, aCut.y);
  vKind = aCut.z;
  vOut = aCut.z < 0.5 ? r - 0.14 * aCut.y : max(0.0, r - (1.0 - aCut.y) * ${TRAIL.toFixed(2)});
  vec3 p = vec3(sin(a) * vOut, aCut.z < 0.5 ? 0.03 + aCut.y * up : 0.05, cos(a) * vOut);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`
const WAVE_FRAG = /* glsl */`
uniform float uFront;
uniform float uReach;
uniform float uWake;
varying vec2 vAt;
varying float vKind;
varying float vOut;
void main() {
  float on = uFront < 0.0 ? 0.0 : 1.0 - clamp((uFront - uReach) / (uWake * 0.6), 0.0, 1.0);
  float a = vAt.x;
  float v = vAt.y;
  if (vKind < 0.5) {
    // Tongues of it, no two alike, licking up (whole numbers: closed all round)
    float lick = 0.5 + 0.2 * sin(a * 17.0 + uTime * 9.0) + 0.17 * sin(a * 41.0 - uTime * 13.0) + 0.13 * sin(a * 73.0 + uTime * 21.0);
    float body = 1.0 - smoothstep(lick * 0.55, lick, v);
    vec3 c = mix(uHot, uRed, smoothstep(0.04, 0.26, v / max(0.2, lick)));
    c = mix(c, uDeep, smoothstep(0.55, 1.0, v / max(0.2, lick)));
    lay(c, body * on);
  } else {
    // The floor it went over: a hot edge, then cracks that cool
    float edge = smoothstep(0.90, 0.985, v);
    float vein = abs(sin(a * 19.0 + 1.6 * sin(vOut * 2.3) + 0.7 * sin(vOut * 5.9 + a * 3.0)));
    float cross_ = abs(sin(vOut * 2.9 + 1.3 * sin(a * 11.0)));
    float crack = max(1.0 - smoothstep(0.0, 0.16, vein), 0.8 * (1.0 - smoothstep(0.0, 0.13, cross_)));
    vec3 c = mix(uRed, uHot, max(edge, crack * smoothstep(0.55, 0.95, v)));
    lay(c, max(edge, v * v * (0.20 + 0.75 * crack)) * on * smoothstep(0.0, 0.5, vOut));
  }
}
`

const BEAM_VERT = /* glsl */`
uniform float uLong;
attribute vec4 aCut; // round it, along it; 0 its heart, 1 its halo
varying vec3 vN;
varying vec3 vV;
varying vec2 vAt; // metres along it, heart or halo
void main() {
  float a = aCut.x * 6.2831853;
  vec3 n = vec3(cos(a), sin(a), 0.0);
  float z = aCut.y * uLong;
  // Thin where it leaves him, breathing along its way
  float r = ${BEAM_R.toFixed(2)} * (aCut.z < 0.5 ? 1.0 : ${HALO.toFixed(1)}) * (0.45 + 0.55 * smoothstep(0.0, 1.2, z)) * (1.0 + 0.12 * sin(z * 3.1 - uTime * 31.0));
  vec4 p = modelViewMatrix * vec4(n.x * r, n.y * r, z, 1.0);
  vN = normalMatrix * n;
  vV = -p.xyz;
  vAt = vec2(z, aCut.z);
  gl_Position = projectionMatrix * p;
}
`
const BEAM_FRAG = /* glsl */`
uniform float uLong;
uniform float uGrow;
varying vec3 vN;
varying vec3 vV;
varying vec2 vAt;
void main() {
  float f = abs(dot(normalize(vN), normalize(vV)));
  float ends = 1.0 - smoothstep(uLong - 1.6, uLong, vAt.x);
  if (vAt.y < 0.5) lay(mix(uRed, uHot, smoothstep(0.25, 0.7, f)), ends * uGrow);
  else {
    float run = 0.75 + 0.25 * sin(vAt.x * 2.2 - uTime * 40.0);
    lay(uRed, f * f * 0.62 * run * ends * uGrow);
  }
}
`

const FLOOR_VERT = /* glsl */`
uniform float uLong;
attribute vec4 aCut; // across, along
varying vec2 vAt; // -1..1 across, metres out
varying float vWide; // metres to each side here
void main() {
  float r = mix(1.0, uLong, aCut.y);
  float half_ = 0.1 + 0.8 / max(2.0, r); // (sweepHalf)
  float a = (aCut.x * 2.0 - 1.0) * half_;
  vAt = vec2(aCut.x * 2.0 - 1.0, r);
  vWide = half_ * r;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(sin(a) * r, 0.045, cos(a) * r, 1.0);
}
`
const FLOOR_FRAG = /* glsl */`
uniform float uLong;
uniform float uGrow;
uniform float uLive; // 0 the warning, 1 the beam is on
uniform float uDue;  // 0..1: how near it is
varying vec2 vAt;
varying float vWide;
void main() {
  float x = abs(vAt.x);
  float edge = 1.0 - smoothstep(0.05, 0.11, (1.0 - x) * vWide);
  float ends = smoothstep(1.0, 1.7, vAt.y) * (1.0 - smoothstep(uLong - 0.8, uLong, vAt.y));
  // Before: arrows running out along it, filling up. Then: alight under the beam
  float v = fract((vAt.y + x * vWide * 0.8) * 0.7 - uTime * 3.2);
  float chev = smoothstep(0.0, 0.06, v) * (1.0 - smoothstep(0.40, 0.46, v)) * step(x, 0.86);
  float full = 1.0 - smoothstep(uDue * uLong - 0.3, uDue * uLong, vAt.y);
  float warn = max(edge * 0.9, chev * (0.22 + 0.4 * full) + 0.14 * full);
  float heat = 1.0 - x;
  float lit = max(edge * 0.75, 0.16 + 0.75 * heat * heat * (0.8 + 0.2 * sin(vAt.y * 5.0 - uTime * 27.0)));
  vec3 c = mix(uRed, uHot, uLive * smoothstep(0.55, 1.0, heat) * 0.8);
  lay(c, mix(warn, lit, uLive) * ends * uGrow);
}
`

export class VexWave extends GroundWave {
  private readonly ray: Mesh
  private readonly bite: Mesh
  private readonly rayMat: ShaderMaterial
  private readonly biteMat: ShaderMaterial
  private seen = 0
  private live = false
  private grow = 0
  private readonly to = new Vector3()

  constructor() {
    const low = sceneQuality() === 'low'
    const round = low ? 56 : 112
    super(sheet([{ u: round, v: 5, more: [1, 0] }, { u: round, v: low ? 3 : 5 }]), () => [
      coreMaterial(WAVE_VERT, WAVE_FRAG, { uFront: { value: 0 }, uReach: { value: VEX_REACH }, uWake: { value: 1 } })
    ], VEX_REACH, TRAIL, (geo, m) => ticking(new Mesh(geo, m), m, 5))
    const own = (): Record<string, IUniform> => ({ uLong: { value: 1 }, uGrow: { value: 0 } })
    // (The halo first: over the heart it would dull it)
    const tube = sheet([{ u: low ? 10 : 16, v: low ? 14 : 28, more: [1, 0] }, { u: low ? 8 : 12, v: low ? 14 : 28 }])
    this.rayMat = coreMaterial(`uniform float uTime;\n${BEAM_VERT}`, BEAM_FRAG, own(), FrontSide)
    this.ray = this.shown(tube, this.rayMat, 7)
    this.biteMat = coreMaterial(FLOOR_VERT, FLOOR_FRAG, { ...own(), uLive: { value: 0 }, uDue: { value: 0 } })
    this.bite = this.shown(sheet([{ u: 6, v: 14 }]), this.biteMat, 4)
  }

  private shown(geo: BufferGeometry, mat: ShaderMaterial, order: number): Mesh {
    const m = ticking(new Mesh(geo, mat), mat, order)
    m.visible = false
    this.root.add(m)
    return m
  }

  /**
   * The beam out of his core at (x, y, z), the way `ang`, `long` m: only its
   * mark on the floor while `due` runs 0..1, then (`due` 1) the beam itself.
   * (cx, cz) is his middle, what the sweep turns about. Said every tick.
   */
  beam(x: number, y: number, z: number, cx: number, cz: number, ang: number, long: number, due: number): void {
    this.seen = 0.03
    this.live = due >= 1
    this.bite.position.set(cx, 0, cz)
    this.bite.rotation.y = ang
    this.biteMat.uniforms.uLong!.value = long
    this.biteMat.uniforms.uLive!.value = this.live ? 1 : 0
    this.biteMat.uniforms.uDue!.value = due
    this.to.set(cx + Math.sin(ang) * long, 0.5, cz + Math.cos(ang) * long)
    this.ray.position.set(x, y, z)
    this.ray.lookAt(this.to)
    this.rayMat.uniforms.uLong!.value = this.to.distanceTo(this.ray.position)
  }

  /** What shows of the beam now: its mark on the floor, the beam itself. */
  get sweeping(): { mark: boolean; beam: boolean } {
    return { mark: this.bite.visible, beam: this.ray.visible }
  }

  override update(dt: number, fx: Pick<Particles, 'emit'>): void {
    super.update(dt, fx)
    this.seen -= dt
    this.grow = Math.max(0, Math.min(1, this.grow + (this.seen > 0 ? dt / 0.1 : -dt / FADE_S)))
    this.bite.visible = this.grow > 0
    this.ray.visible = this.grow > 0 && this.live
    this.rayMat.uniforms.uGrow!.value = this.biteMat.uniforms.uGrow!.value = this.grow
    if (this.seen <= 0 || !this.live) return
    // Embers off the floor under it
    const { x, z } = this.bite.position
    for (let k = 0; k < (this.low ? 1 : 3); k++) {
      const r = 1.5 + Math.random() * 12
      const a = this.bite.rotation.y + (Math.random() - 0.5) * 0.5 * sweepHalf(r)
      fx.emit({
        x: x + Math.sin(a) * r, y: 0.1, z: z + Math.cos(a) * r, vx: (Math.random() - 0.5) * 2, vy: 1.5 + Math.random() * 3, vz: (Math.random() - 0.5) * 2,
        color: Math.random() < 0.6 ? '#ff5a3a' : '#ff2a44', size: 0.17, sizeEnd: 0.03, life: 0.5, gravity: 6
      })
    }
  }

  /** Embers thrown up along the front. */
  protected crest(x: number, z: number, r: number, _speed: number, fx: Pick<Particles, 'emit'>): void {
    for (let k = 0; k < (this.low ? 1 : 3); k++) {
      const a = Math.random() * Math.PI * 2
      fx.emit({
        x: x + Math.sin(a) * r, y: 0.3, z: z + Math.cos(a) * r, vx: Math.sin(a) * 2, vy: 2 + Math.random() * 3, vz: Math.cos(a) * 2,
        color: Math.random() < 0.6 ? '#ff5a3a' : '#ff2a44', size: 0.2, sizeEnd: 0.03, life: 0.5, gravity: 7
      })
    }
  }
}
