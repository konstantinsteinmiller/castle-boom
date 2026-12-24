import { BufferGeometry, Color, Mesh, ShaderMaterial, SphereGeometry } from 'three'
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { sceneQuality } from '../engine/quality'
import { arcTime } from './arcs'

/**
 * ─── The Tide Master's water in flight ───────────────────────────────────────
 *
 * A bubble (`ball`: slow, to be shot down) and a drop driven tip first, its
 * tail drawn out behind it (`dart`: his homing salvo). Deep blue within, a
 * bright skin with a thin dark edge, a window of light on it: it must read as
 * water on his pale floor, where light alone burns out to a white disc. One
 * material for all, the wobble is the vertex shader's.
 */
export type WaterShape = 'ball' | 'dart'

const VERT = /* glsl */`
uniform float uTime;
varying vec3 vN;
varying vec3 vV;
void main() {
  vec3 q = position;
  q += normal * 0.014 * (sin(q.y * 17.0 + uTime * 9.0) + sin(q.x * 13.0 - uTime * 7.0) + sin(q.z * 9.0 + uTime * 11.0));
  vec4 p = modelViewMatrix * vec4(q, 1.0);
  vN = normalMatrix * normal;
  vV = -p.xyz;
  gl_Position = projectionMatrix * p;
}
`
const FRAG = /* glsl */`
uniform vec3 uDeep;
uniform vec3 uMid;
uniform vec3 uSkin;
uniform vec3 uEdge;
varying vec3 vN;
varying vec3 vV;
void main() {
  vec3 n = normalize(vN);
  float f = max(0.0, dot(n, normalize(vV)));
  // How far from its middle, as seen (0..1)
  float out_ = sqrt(max(0.0, 1.0 - f * f));
  // Light falls in at the top and gathers at the foot
  vec3 c = mix(uDeep, uMid, smoothstep(0.35, -0.75, n.y));
  c = mix(c, uSkin, smoothstep(0.66, 0.86, out_));
  c = mix(c, uEdge, smoothstep(0.92, 0.985, out_));
  float glint = smoothstep(0.90, 0.93, dot(n, normalize(vec3(-0.45, 0.58, 0.68))));
  glint = max(glint, 0.8 * smoothstep(0.965, 0.98, dot(n, normalize(vec3(0.5, -0.5, 0.7)))));
  c = mix(c, vec3(1.0), glint);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  gl_FragColor.a = max(glint, mix(0.72, 0.96, smoothstep(0.4, 0.9, out_)));
}
`

const ball = (r: number, x: number, y: number, z: number, w: number, h: number): BufferGeometry => {
  const g = new SphereGeometry(r, w, h)
  g.translate(x, y, z)
  return g
}

const bare = (...a: Parameters<typeof ball>): BufferGeometry => {
  const g = ball(...a)
  g.deleteAttribute('uv')
  return g
}

/** The shape's one geometry (+Z the way it flies). */
export const waterGeometry = (shape: WaterShape): BufferGeometry => {
  const low = sceneQuality() === 'low'
  if (shape === 'ball') {
    // A big one with two small ones riding it
    return mergeGeometries([ball(0.3, 0, 0, 0, low ? 16 : 24, low ? 11 : 15), ball(0.1, 0.33, 0.2, 0.04, 9, 7), ball(0.065, -0.3, -0.24, 0.12, 8, 6)])!
  }
  const g = new SphereGeometry(0.2, low ? 16 : 22, low ? 12 : 16)
  g.rotateX(Math.PI / 2)
  const p = g.attributes.position!
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i)
    if (z >= 0) continue
    // Behind its middle it draws out to a point
    const k = -z / 0.2
    const thin = 1 - 0.55 * k * k
    p.setXYZ(i, p.getX(i) * thin, p.getY(i) * thin, z * (1 + 2.1 * k))
  }
  // (Sewn shut first: else its skin shows a line where the sphere's edges meet)
  g.deleteAttribute('normal')
  g.deleteAttribute('uv')
  const drop = mergeVertices(g)
  drop.computeVertexNormals()
  // Drops torn off its tail
  return mergeGeometries([drop, bare(0.055, 0.07, 0.06, -0.62, 7, 5), bare(0.04, -0.06, -0.03, -0.78, 6, 5)])!
}

let mat: ShaderMaterial | null = null
const geos = new Map<WaterShape, BufferGeometry>()

export const buildWaterShot = (shape: WaterShape): Mesh => {
  mat ??= new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uDeep: { value: new Color('#0d5fc4') }, uMid: { value: new Color('#3fc6f2') },
      uSkin: { value: new Color('#c2f6ff') }, uEdge: { value: new Color('#0b3f86') }
    },
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false
  })
  let g = geos.get(shape)
  if (!g) { g = waterGeometry(shape); geos.set(shape, g) }
  const m = mat
  const mesh = new Mesh(g, m)
  mesh.renderOrder = 6.5
  mesh.onBeforeRender = () => {
    m.uniforms.uTime!.value = arcTime()
    m.uniformsNeedUpdate = true
  }
  return mesh
}
