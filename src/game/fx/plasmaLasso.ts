import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, Group, IcosahedronGeometry, Mesh, ShaderMaterial, Vector3 } from 'three'

/**
 * ─── The Crimson's plasma lasso (#237) ──────────────────────────────────────
 *
 * His signature: a rope of plasma out of his cannon, swung over his head,
 * thrown, closed round its catch and yanked. One tube of `POINTS` rings bent
 * along a curve in the vertex shader (the first `ROPE` of them the rope, the
 * rest the noose), drawn twice: a solid cord with a dark rim, which reads on
 * snow and sky alike, and a soft light round it; a knot closes the noose. Beads of light run down the
 * rope to the noose, faster while it holds.
 *
 * `spin`, `fly` and `hold` set the curve for one moment of the throw; nothing
 * here keeps a clock, so the sim's step and the frame may both ask.
 */

const POINTS = 56
/** The rope's share of the points; the rest go once round the noose. */
export const ROPE = 34
const SIDES = 6
/** The cord's radius (m), and its light's. */
const CORD = 0.05
const HALO = 0.2
/** The knot where the rope meets the noose (m): it covers the tube's open end. */
const KNOT = 0.105

export const LASSO_COLORS = { hot: '#f2feff', glow: '#4be6ff', deep: '#0d3fc4', bead: '#ffd24a' }

const VERT = /* glsl */`
uniform vec3 uPts[${POINTS}];
uniform float uR;
uniform float uOn;
attribute vec2 aRing;
varying float vFace;
varying float vS;
void main() {
  int k = int(aRing.x + 0.5);
  vec3 p = uPts[k];
  vec3 t = uPts[min(k + 1, ${POINTS - 1})] - uPts[max(k - 1, 0)];
  t = length(t) > 1e-4 ? normalize(t) : vec3(0.0, 0.0, 1.0);
  vec3 a = abs(t.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
  vec3 u = normalize(cross(t, a));
  vec3 w = cross(u, t);
  vec3 n = u * cos(aRing.y) + w * sin(aRing.y);
  vS = aRing.x / ${(POINTS - 1).toFixed(1)};
  vec4 mv = modelViewMatrix * vec4(p + n * uR * uOn, 1.0);
  vFace = abs(dot(normalize(normalMatrix * n), normalize(-mv.xyz)));
  gl_Position = projectionMatrix * mv;
}
`
const KNOT_VERT = /* glsl */`
uniform vec3 uPts[${POINTS}];
uniform float uR;
uniform float uOn;
varying float vFace;
varying float vS;
void main() {
  vS = ${(ROPE / (POINTS - 1)).toFixed(4)};
  vec4 mv = modelViewMatrix * vec4(uPts[${ROPE}] + position * uR * uOn, 1.0);
  vFace = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz)));
  gl_Position = projectionMatrix * mv;
}
`
const BEADS = /* glsl */`
uniform vec3 uHot;
uniform vec3 uGlow;
uniform vec3 uDeep;
uniform vec3 uBead;
uniform float uTime;
uniform float uRun;
uniform float uOn;
varying float vFace;
varying float vS;
float bead() {
  float x = fract(vS * 9.0 - uTime * uRun);
  return smoothstep(0.32, 0.0, abs(x - 0.5));
}
`
const CORD_FRAG = /* glsl */`
${BEADS}
void main() {
  float b = bead();
  vec3 c = mix(uDeep, uGlow, smoothstep(0.12, 0.5, vFace));
  c = mix(c, uHot, smoothstep(0.55, 0.9, vFace));
  c = mix(c, uBead, b * 0.75);
  gl_FragColor = vec4(c, 1.0);
}
`
const HALO_FRAG = /* glsl */`
${BEADS}
void main() {
  float k = vFace * vFace * vFace * (0.4 + 0.5 * bead()) * uOn;
  gl_FragColor = vec4(mix(uGlow, uBead, bead() * 0.5) * k, k);
}
`

let tube: BufferGeometry | null = null
const tubeGeo = (): BufferGeometry => {
  if (tube) return tube
  const ring = new Float32Array(POINTS * SIDES * 2)
  const index: number[] = []
  for (let k = 0; k < POINTS; k++) {
    for (let s = 0; s < SIDES; s++) {
      ring.set([k, (s / SIDES) * Math.PI * 2], (k * SIDES + s) * 2)
      if (k === POINTS - 1) continue
      const a = k * SIDES + s
      const b = k * SIDES + (s + 1) % SIDES
      // (Wound to face out: the shader turns the ring the other way round the curve)
      index.push(a, a + SIDES, b, b, a + SIDES, b + SIDES)
    }
  }
  tube = new BufferGeometry()
  tube.setAttribute('position', new BufferAttribute(new Float32Array(POINTS * SIDES * 3), 3))
  tube.setAttribute('aRing', new BufferAttribute(ring, 2))
  tube.setIndex(index)
  return tube
}

let ball: BufferGeometry | null = null
const knotGeo = (): BufferGeometry => (ball ??= new IcosahedronGeometry(1, 2))

const _a = new Vector3()
const _u = new Vector3()
const _w = new Vector3()
const _n = new Vector3()
const _k = new Vector3()
const UP = new Vector3(0, 1, 0)
const TAU = Math.PI * 2

export class PlasmaLasso {
  readonly root = new Group()
  /** The curve now (its parent's frame). */
  readonly points = Array.from({ length: POINTS }, () => new Vector3())
  private readonly mats: ShaderMaterial[] = []
  private readonly shared = {
    uPts: { value: this.points }, uTime: { value: 0 }, uRun: { value: 1 }, uOn: { value: 1 },
    uHot: { value: new Color(LASSO_COLORS.hot) }, uGlow: { value: new Color(LASSO_COLORS.glow) },
    uDeep: { value: new Color(LASSO_COLORS.deep) }, uBead: { value: new Color(LASSO_COLORS.bead) }
  }

  constructor() {
    for (const [r, frag] of [[CORD, CORD_FRAG], [HALO, HALO_FRAG]] as const) {
      const light = r === HALO
      const mat = new ShaderMaterial({
        uniforms: { ...this.shared, uR: { value: r } }, vertexShader: VERT, fragmentShader: frag, toneMapped: false,
        transparent: light, depthWrite: !light
      })
      if (light) mat.blending = AdditiveBlending
      const m = new Mesh(tubeGeo(), mat)
      // (The shader bends it: its box says nothing.)
      m.frustumCulled = false
      if (light) m.renderOrder = 7
      this.mats.push(mat)
      this.root.add(m)
    }
    const knot = new ShaderMaterial({ uniforms: { ...this.shared, uR: { value: KNOT } }, vertexShader: KNOT_VERT, fragmentShader: CORD_FRAG, toneMapped: false })
    const k = new Mesh(knotGeo(), knot)
    k.frustumCulled = false
    this.mats.push(knot)
    this.root.add(k)
    this.root.visible = false
  }

  /** The noose: a circle of radius `r` round `c`, facing `n`, begun where the rope meets it. */
  private noose(c: Vector3, n: Vector3, r: number, turn: number, wobble: number): void {
    _u.crossVectors(n, Math.abs(n.y) > 0.9 ? _w.set(1, 0, 0) : UP).normalize()
    _w.crossVectors(_u, n)
    for (let k = ROPE; k < POINTS; k++) {
      const a = turn + ((k - ROPE) / (POINTS - 1 - ROPE)) * TAU
      const q = r * (1 + wobble * Math.sin(a * 3 + turn * 2))
      this.points[k]!.copy(c).addScaledVector(_u, Math.cos(a) * q).addScaledVector(_w, Math.sin(a) * q)
    }
  }

  /** The rope from `from` to the noose's first point: `slack` m of sag and `wave` m of snake in it. */
  private rope(from: Vector3, slack: number, wave: number, time: number): void {
    const to = _k.copy(this.points[ROPE]!)
    _a.subVectors(to, from)
    _n.crossVectors(_a, UP)
    if (_n.lengthSq() < 1e-6) _n.set(1, 0, 0)
    _n.normalize()
    for (let k = 0; k < ROPE; k++) {
      const s = k / ROPE
      const bell = Math.sin(Math.PI * s)
      this.points[k]!.copy(from).addScaledVector(_a, s)
        .addScaledVector(_n, bell * wave * Math.sin(s * 11 - time * 26))
      this.points[k]!.y += -slack * bell + bell * wave * 0.6 * Math.cos(s * 9 - time * 23)
    }
  }

  private show(time: number, run: number, on: number): void {
    this.shared.uTime.value = time
    this.shared.uRun.value = run
    this.shared.uOn.value = on
    this.root.visible = on > 0.01
  }

  /** Swung over his head: `k` 0..1 as the noose opens. `from`: the muzzle. */
  spin(from: Vector3, k: number, time: number): void {
    const a = time * 17
    _k.set(from.x + Math.cos(a) * 0.22 * k, from.y + 0.25 + 0.6 * k, from.z + Math.sin(a) * 0.22 * k)
    _n.set(Math.cos(a) * 0.28, 1, Math.sin(a) * 0.28).normalize()
    this.noose(_a.copy(_k), _n.clone(), 0.12 + 0.95 * k, a, 0.08)
    this.rope(from, 0, 0.05 * k, time)
    this.show(time, 1.2, Math.min(1, k * 4))
  }

  /** In the air: the noose at `at`, flying on along the throw, the rope paid out behind it. */
  fly(from: Vector3, at: Vector3, r: number, k: number, time: number): void {
    _n.subVectors(at, from).setY(0).normalize().multiplyScalar(0.55).setY(0.85).normalize()
    this.noose(at, _n.clone(), r, time * 12, 0.1)
    this.rope(from, 0.35 * (1 - k), 0.42 * (1 - k * 0.6), time)
    this.show(time, 2.4, 1)
  }

  /** Closed round its catch (`c`, `r` its girth): taut, humming; `on` fades it out as it lets go. */
  hold(from: Vector3, c: Vector3, r: number, tug: number, on: number, time: number): void {
    _n.set(Math.sin(time * 9) * 0.12, 1, Math.cos(time * 8) * 0.12).normalize()
    // The rope leaves the noose on the side he pulls from
    const turn = Math.atan2(from.z - c.z, from.x - c.x)
    this.noose(c, _n.clone(), r * (1 + 0.03 * Math.sin(time * 60)), turn, 0.03)
    this.rope(from, 0.22 * (1 - tug), 0.05 + 0.05 * tug, time * 1.6)
    this.show(time, 4.5, on)
  }

  hide(): void {
    this.root.visible = false
  }

  dispose(): void {
    for (const m of this.mats) m.dispose()
    this.root.removeFromParent()
  }
}
