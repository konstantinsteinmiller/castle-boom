import {
  BufferAttribute, BufferGeometry, Color, CustomBlending, Mesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry,
  ShaderMaterial, UniformsLib, Vector2, type IUniform
} from 'three'
import { TELL_GLSL } from '../../fx/floorTell'

/**
 * ─── What every platform that moves, drops or bites is made of ───────────────
 *
 * (Owner, 2026-12-25: the falling slabs "look very low-effort".) Crumbling
 * slabs, lifts, carts, drawbridges, magnet rails and shock panels share one
 * look, drawn with the pen of the marks on the floor (`fx/floorTell.ts`):
 *
 *  - `skirt`: a hazard-striped band round a plate's sides, each stripe its own
 *    face. (Stripes painted onto a rounded box's few corners smear.)
 *  - `PlateMark`: what its top says, one quad:
 *      `trap`   a striped rim with teeth pointing in, cracks, and a fill that
 *               closes in from the rim as it gives way;
 *      `move`   corner brackets in its lamps' colour, and arrows the way it
 *               goes (up and down: frames that run out or in);
 *      `shock`  a striped rim, a bolt, and the fill before it goes live;
 *      `lane`   the floor marks' own lane, arrows the way it drags.
 */

export const HAZARD = '#ffb81f'
const HAZARD_DARK = '#1b1d28'

/** A striped band round a plate `2 hx` × `2 hz` (m), from y0 up to y1: only
 *  the four walls, slanted stripes about `step` wide. */
export const skirt = (hx: number, hz: number, y0: number, y1: number, step = 0.34, light = HAZARD, dark = HAZARD_DARK): BufferGeometry => {
  const pos: number[] = []
  const nor: number[] = []
  const col: number[] = []
  const idx: number[] = []
  const tint = [new Color(light), new Color(dark)]
  const lean = (y1 - y0) * 0.8
  for (const [ax, az, nx, nz, half, off] of [
    [1, 0, 0, 1, hx, hz], [-1, 0, 0, -1, hx, hz], [0, -1, 1, 0, hz, hx], [0, 1, -1, 0, hz, hx]
  ] as const) {
    const n = Math.max(2, Math.round((2 * half) / step))
    const w = (2 * half) / n
    const clampU = (u: number): number => Math.max(-half, Math.min(half, u))
    for (let k = -1; k <= n; k++) {
      const u0 = -half + k * w
      const [b0, b1, t0, t1] = [clampU(u0), clampU(u0 + w), clampU(u0 + lean), clampU(u0 + w + lean)]
      if (b1 - b0 < 1e-4 && t1 - t0 < 1e-4) continue
      const at = pos.length / 3
      for (const [u, y] of [[b0, y0], [b1, y0], [t1, y1], [t0, y1]] as const) {
        pos.push(ax * u + nx * off, y, az * u + nz * off)
        nor.push(nx, 0, nz)
        const c = tint[(k + 2) & 1]!
        col.push(c.r, c.g, c.b)
      }
      idx.push(at, at + 1, at + 2, at, at + 2, at + 3)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3))
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3))
  g.setIndex(idx)
  return g
}

export type PlateKind = 'trap' | 'move' | 'shock' | 'lane'
const KIND: Record<PlateKind, number> = { trap: 0, move: 1, shock: 2, lane: 3 }

const VERT = /* glsl */`
#include <common>
#include <fog_pars_vertex>
uniform vec2 uHalf;
varying vec2 vP;
void main() {
  vP = position.xz * uHalf;
  vec4 mvPosition = modelViewMatrix * vec4(vP.x, 0.0, vP.y, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`
const FRAG = /* glsl */`
#include <common>
#include <fog_pars_fragment>
uniform vec2 uHalf;
uniform vec3 uColor;
uniform vec2 uDir;   // the way it goes, in the plate; (0, 0): up or down
uniform float uUp;   // up +1, down −1, at rest 0
uniform float uKind;
uniform float uK;    // 0..1: how near it is to going off
uniform float uHot;
uniform float uTime;
varying vec2 vP;
${TELL_GLSL}
const vec3 STRIPE = vec3(1.0, 0.479, 0.014);
float box(vec2 q, vec2 b, float r) { vec2 e = abs(q) - b + r; return length(max(e, 0.0)) + min(max(e.x, e.y), 0.0) - r; }
float seg(vec2 p, vec2 a, vec2 b) { vec2 v = b - a; return length(p - a - v * clamp(dot(p - a, v) / dot(v, v), 0.0, 1.0)); }
vec4 over(vec4 under, vec3 c, float a) {
  float al = a + under.a * (1.0 - a);
  return vec4((c * a + under.rgb * under.a * (1.0 - a)) / max(al, 0.0001), al);
}
// A shape in col with its ink round it
vec4 inked(vec4 u, vec3 col, float s, float px) {
  u = over(u, TELL_INK, tellCover(s - 0.03 - px * 0.5, px) * 0.8);
  return over(u, col, tellCover(s - px * 0.3, px));
}
void main() {
  float d = box(vP, uHalf - 0.05, 0.16);
  float px = max(fwidth(d), 0.0005) * 0.7;
  vec4 c = vec4(0.0);
  vec3 lit = mix(uColor, vec3(1.0), 0.05 + 0.45 * uHot);
  if (uKind > 2.5) {
    bool alongX = abs(uDir.x) > abs(uDir.y);
    vec2 q = alongX ? vec2(vP.y, vP.x * uDir.x) : vec2(vP.x, vP.y * uDir.y);
    vec2 h = (alongX ? uHalf.yx : uHalf) - 0.3;
    c = tellLane(uColor, vec2(q.x, q.y + h.y), h.x, h.y * 2.0, 1.0, uHot, uTime * 1.5, 0.0);
  } else if (uKind > 0.5 && uKind < 1.5) {
    // Brackets at the corners
    vec2 a = uHalf - abs(vP);
    float arm = min(0.62, min(uHalf.x, uHalf.y) * 0.5);
    float s = max(abs(d + 0.17) - 0.05, max(a.x, a.y) - arm);
    c = inked(c, lit, s, px);
    float go = dot(uDir, uDir);
    if (go > 0.1) {
      // Three arrows the way it goes
      vec2 q = vec2(dot(vP, vec2(-uDir.y, uDir.x)), dot(vP, uDir));
      float gap = 0.5;
      float v = q.y + abs(q.x) * 0.8 - uTime * abs(uUp) * 1.2;
      float shape = max(abs((fract(v / gap) - 0.5) * gap) - 0.075, abs(q.x) - 0.36);
      shape = max(shape, abs(q.y + abs(q.x) * 0.8 - 0.14) - 0.74);
      c = inked(c, lit, shape * 0.78, max(px, fwidth(q.y) * 0.7));
    } else {
      // Frames that run out as it rises, in as it sinks
      float room = min(uHalf.x, uHalf.y) - 0.42;
      float e = box(vP, vec2(room), 0.14) + room;       // 0 in the middle .. room at the edge
      float gap = room / 2.0;
      float v = (fract((e - uTime * uUp * 0.9) / gap) - 0.5) * gap;
      float shape = max(max(abs(v) - 0.045, e - room), 0.16 - e);
      c = inked(c, lit, shape, px);
    }
  } else {
    // The striped rim
    float wide = 0.2;
    float inside = tellCover(d, px);
    float sx = max(fwidth(vP.x + vP.y), 0.0005) * 0.7;
    float st = abs(fract((vP.x + vP.y) / 0.62) - 0.5) * 0.62 - 0.155;
    float rim = tellCover(max(d, -d - wide), px);
    vec3 hue = mix(STRIPE, uColor, step(0.001, uK) * 0.85);
    // The fill closes in from the rim
    float deep = min(uHalf.x, uHalf.y) - 0.05;
    float front = wide + (deep - wide) * uK;
    float f = inside * tellCover(-d - front, px) * step(0.001, uK);
    c = over(c, uColor, f * (0.34 + 0.3 * uHot));
    c = over(c, lit, tellCover(abs(-d - front) - 0.03, px) * step(0.001, uK) * step(uK, 0.985) * inside);
    // Teeth pointing in, longer the nearer it is
    vec2 e = abs(vP) - uHalf;
    float along = e.x > e.y ? vP.y : vP.x;
    float t = abs(fract(along / 0.5) - 0.5) * 2.0;
    float bite = 0.09 + 0.16 * uK;
    float teeth = (-d - wide - bite * max(0.0, 1.0 - t * 1.5)) * 0.72;
    c = inked(c, mix(hue, lit, step(0.001, uK)), max(max(teeth, d), wide - 0.02 + d), px);
    if (uKind < 0.5) {
      // Cracks across it, running on as it gives
      vec2 q = vP / uHalf;
      vec2 m = vP + 0.05 * vec2(sin(vP.y * 9.0), sin(vP.x * 11.0));
      vec2 h = uHalf * 0.72;
      float w = 0.012 + 0.022 * uK;
      float far = length(q) - 0.62 - 0.6 * uK;
      float k = seg(m, h * vec2(-1.0, -0.42), h * vec2(-0.12, 0.08));
      k = min(k, seg(m, h * vec2(-0.12, 0.08), h * vec2(0.34, -0.22)));
      k = min(k, seg(m, h * vec2(0.34, -0.22), h * vec2(1.0, 0.16)));
      k = min(k, seg(m, h * vec2(-0.12, 0.08), h * vec2(-0.34, 0.95)));
      k = min(k, seg(m, h * vec2(0.34, -0.22), h * vec2(0.2, -0.95)));
      k = min(k, seg(m, h * vec2(0.34, -0.22), h * vec2(0.62, 0.7)) + 0.004);
      c = over(c, TELL_INK, tellCover(max(k - w, far * 0.6), px) * tellCover(d + wide, px) * 0.92);
      c = over(c, lit, tellCover(max(k - w * 0.45, far * 0.6), px) * tellCover(d + wide, px) * uK);
    } else {
      float b = seg(vP, vec2(0.17, -0.5), vec2(-0.15, 0.03));
      b = min(b, seg(vP, vec2(-0.15, 0.03), vec2(0.15, -0.03)));
      b = min(b, seg(vP, vec2(0.15, -0.03), vec2(-0.17, 0.5)));
      c = inked(c, lit, b - 0.055, px);
    }
    c = over(c, mix(TELL_INK, hue, tellCover(st * 0.707, sx)), rim);
    c = over(c, TELL_INK, tellCover(abs(d + wide) - 0.014, px) * 0.9);
  }
  if (c.a < 0.004) discard;
  gl_FragColor = vec4(c.rgb, 1.0);
  #include <colorspace_fragment>
  #include <fog_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * c.a, c.a);
}
`

const flat = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2)

/** What a plate's top says: one quad, lay it a hair over the plate. */
export class PlateMark {
  readonly mesh: Mesh<PlaneGeometry, ShaderMaterial>
  /** Its colour (a lamp's, a grid's): the sim writes it. */
  readonly color: Color
  private readonly u: Record<string, IUniform>

  constructor(kind: PlateKind, w: number, d: number, color: string) {
    this.color = new Color(color)
    this.u = {
      ...UniformsLib.fog,
      fogColor: { value: new Color() }, fogNear: { value: 1 }, fogFar: { value: 2000 }, fogDensity: { value: 0 },
      uHalf: { value: new Vector2(w / 2, d / 2) }, uColor: { value: this.color }, uDir: { value: new Vector2() }, uUp: { value: 0 },
      uKind: { value: KIND[kind] }, uK: { value: 0 }, uHot: { value: 0 }, uTime: { value: 0 }
    }
    this.mesh = new Mesh(flat, new ShaderMaterial({
      uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG,
      transparent: true, depthWrite: false, toneMapped: false, fog: true,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor
    }))
    // (The shader sizes it.)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 1
    this.mesh.name = 'plateMark'
  }

  /** `k` 0..1: how near it is to going off; `hot` 0..1 whitens it. */
  set(k: number, time: number, hot = 0): this {
    this.u.uK!.value = k
    this.u.uHot!.value = hot
    this.u.uTime!.value = time % 1000
    return this
  }

  /** The way it goes, in its own plane (0, 0: straight up or down); `up`:
   *  up or ahead 1, down −1, standing 0. */
  way(x: number, z: number, up: number): this {
    ;(this.u.uDir!.value as Vector2).set(x, z)
    this.u.uUp!.value = up
    return this
  }
}
