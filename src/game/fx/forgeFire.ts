import { BufferGeometry, Float32BufferAttribute, Mesh, ShaderMaterial, UniformsLib, UniformsUtils } from 'three'

/**
 * The fire in the lab's forge: three sheets of flame one behind the other in
 * the hearth's mouth, and the firebox walls glowing with them. Flat bands of
 * colour with torn edges, as everything here is drawn; 12 triangles, one draw.
 * In the niche's own frame (`buildForge`): x to the right, z out to the hall.
 */
const X = -0.88
const HALF = 0.45
const Y0 = 0.815
const Y1 = 1.66

const VERT = /* glsl */`
attribute vec4 aFire;
varying vec4 vFire;
#include <fog_pars_vertex>
void main() {
  vFire = aFire;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`
// vFire: across −1…1, up 0…1, which sheet (0 the walls, 1…3 back to front), wall's depth
const FRAG = /* glsl */`
uniform float uTime;
uniform float uFlick;
varying vec4 vFire;
#include <fog_pars_fragment>
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
}
void main() {
  float s = vFire.z;
  vec3 c;
  float a = 1.0;
  if (s < 0.5) {
    // Soot at the top, the fire's own light low down
    float k = clamp(uFlick * (1.0 - 0.75 * vFire.y) * vFire.w, 0.0, 1.0);
    c = mix(vec3(0.075, 0.012, 0.008), vec3(0.62, 0.105, 0.012), k);
  } else {
    float x = vFire.x, y = vFire.y, t = uTime * (0.85 + 0.2 * s) + s * 17.3;
    // It sways as it rises, and tears off in tongues
    x += (noise(vec2(y * 2.0 - t * 1.3, s * 5.0)) - 0.5) * 0.5 * y;
    float n = 0.62 * noise(vec2(x * 2.7 + s * 9.0, y * 1.7 - t * 1.9)) + 0.38 * noise(vec2(x * 6.0 - s * 4.0, y * 3.6 - t * 3.1));
    float tall = (s < 1.5 ? 1.05 : s < 2.5 ? 0.86 : 0.58) * (0.9 + 0.12 * uFlick);
    float k = tall * (1.0 - 0.62 * x * x) * (0.3 + 1.15 * n) - y;
    float w = max(fwidth(k), 0.004);
    a = smoothstep(-w, w, k) * (1.0 - smoothstep(0.9, 1.0, abs(vFire.x)));
    vec3 red = vec3(0.80, 0.095, 0.012), amber = vec3(1.0, 0.24, 0.025), gold = vec3(1.0, 0.52, 0.07), pale = vec3(1.0, 0.86, 0.42);
    float d = k + (s - 2.0) * 0.12;
    c = mix(red, amber, smoothstep(0.08 - w, 0.08 + w, d));
    c = mix(c, gold, smoothstep(0.27 - w, 0.27 + w, d));
    c = mix(c, pale, smoothstep(0.46 - w, 0.46 + w, d));
  }
  gl_FragColor = vec4(c, a);
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`

export class ForgeFire {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>
  private t = 0
  /** How bright it burns right now, round 1: the light on the floor follows it. */
  flick = 1

  constructor() {
    const pos: number[] = []
    const fire: number[] = []
    const idx: number[] = []
    /** Corners: bottom left, bottom right, top right, top left. `w`: how near the flames, left and right. */
    const quad = (l: [number, number], r: [number, number], sheet: number, w0 = 1, w1 = 1): void => {
      const o = pos.length / 3
      for (const [[x, z], u, v, w] of [[l, -1, 0, w0], [r, 1, 0, w1], [r, 1, 1, w1], [l, -1, 1, w0]] as const) {
        pos.push(X + x, v ? Y1 : Y0, z)
        fire.push(u, v, sheet, w)
      }
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3)
    }
    quad([-HALF, 0.36], [HALF, 0.36], 0)
    quad([-HALF, 1.44], [-HALF, 0.36], 0, 0.45, 1)
    quad([HALF, 0.36], [HALF, 1.44], 0, 1, 0.45)
    // (Back to front: they blend in this order)
    quad([-HALF, 0.62], [HALF, 0.62], 1)
    quad([-HALF, 0.88], [HALF, 0.88], 2)
    quad([-HALF, 1.12], [HALF, 1.12], 3)
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(pos, 3))
    g.setAttribute('aFire', new Float32BufferAttribute(fire, 4))
    g.setIndex(idx)
    this.mesh = new Mesh(g, new ShaderMaterial({
      uniforms: { ...UniformsUtils.clone(UniformsLib.fog), uTime: { value: 0 }, uFlick: { value: 1 } },
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, fog: true, toneMapped: false
    }))
  }

  update(dt: number): void {
    // (Wrapped: a phone's shader loses its small steps on a large time)
    this.t = (this.t + dt) % 600
    const t = this.t
    this.flick = 1 + 0.1 * Math.sin(t * 7.3) + 0.08 * Math.sin(t * 12.7 + 1) + 0.06 * Math.sin(t * 21.1 + 2)
    const u = this.mesh.material.uniforms
    u.uTime!.value = t
    u.uFlick!.value = this.flick
  }

  dispose(): void {
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
