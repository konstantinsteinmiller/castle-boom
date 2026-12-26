import {
  CanvasTexture, Color, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, LinearFilter,
  LinearMipmapLinearFilter, Matrix4, PlaneGeometry, Quaternion, ShaderMaterial, SRGBColorSpace, Vector3
} from 'three'
import { drawVexFace } from '../models/street'

/**
 * ─── Dr. Vex's advertising in the sky (#231) ─────────────────────────────────
 *
 * On a strong device the city's big ships carry his ads: a cloth banner under
 * the zeppelin, two screens hung in a V under each freighter, a poster on
 * either side of a cargo hauler's container. No words, in any language: his
 * face, a crossed-out Flux, his own brand of energy cell.
 *
 * One instanced mesh for all of them (one draw call, 16 triangles a panel), one
 * 512 px sheet painted once. The panels ride their ship: `place` takes the
 * ship's matrix and writes its panels'.
 */

/** One panel on its ship (ship space, facing +z): where it hangs. */
export interface SkyAd {
  m: Matrix4
  /** The ad on its front and on its back (0–2). */
  front: number
  back: number
  /** How far the cloth billows (m; 0 = a rigid screen). */
  wave: number
  /** A screen that changes its ad now and then. */
  flips: boolean
}

export const AD_ASPECT = 1.6
/** The zeppelin's banner (m): how high it is, and where its upper pole hangs. */
export const BANNER_H = 16
export const BANNER_TOP = -10.4
/** The freighter's screens (m), their tilt off the vertical, their top edge. */
export const SCREEN_H = 18
export const SCREEN_TILT = 0.36
export const SCREEN_TOP: readonly [number, number] = [7.6, -2.9]
/** How far below its centre a ship reaches with its ads (m). */
export const BLIMP_AD_BELOW = -BANNER_TOP + BANNER_H + 0.8
export const FREIGHTER_AD_BELOW = -SCREEN_TOP[1] + SCREEN_H * Math.cos(SCREEN_TILT) + 0.8

const UP_Y = new Vector3(0, 1, 0)
const FWD = new Vector3(0, 0, 1)

/** A panel `h` high centred at (x, y, z), facing sideways (`side`), its face
 *  tipped down by `tilt`. */
const panel = (side: 1 | -1, x: number, y: number, z: number, h: number, tilt = 0): Matrix4 =>
  new Matrix4().compose(
    new Vector3(x, y, z),
    new Quaternion().setFromAxisAngle(FWD, -side * tilt).multiply(new Quaternion().setFromAxisAngle(UP_Y, side * Math.PI / 2)),
    new Vector3(h * AD_ASPECT, h, 1)
  )

// (His face on the side that looks at the level as it circles.)
export const blimpAds = (): SkyAd[] => [
  { m: panel(1, 0, BANNER_TOP - BANNER_H / 2, 0, BANNER_H), front: 1, back: 0, wave: 1, flips: false }
]

export const freighterAds = (): SkyAd[] => ([1, -1] as const).map((side, i) => ({
  m: panel(side, side * (SCREEN_TOP[0] - Math.sin(SCREEN_TILT) * SCREEN_H / 2), SCREEN_TOP[1] - Math.cos(SCREEN_TILT) * SCREEN_H / 2, 0, SCREEN_H, SCREEN_TILT),
  front: i * 2,
  back: i * 2,
  wave: 0,
  flips: true
}))

export const haulerAds = (): SkyAd[] => ([1, -1] as const).map((side, i) => ({
  m: panel(side, side * 1.84, -2.4, -1, 2.05), front: 2 - i, back: 2 - i, wave: 0, flips: false
}))

// ─── The sheet: three ads, one above the other ───────────────────────────────

const W = 512
const H = 320
export const AD_COUNT = 3
const INK = '#26040c'

const frame = (g: CanvasRenderingContext2D): void => {
  g.lineJoin = 'miter'
  g.lineWidth = 34
  g.strokeStyle = INK
  g.strokeRect(0, 0, W, H)
  g.lineWidth = 12
  g.strokeStyle = '#ffc93c'
  g.strokeRect(14, 14, W - 28, H - 28)
}

/** Sun rays out of a point, two tones: the look of a poster. */
const rays = (g: CanvasRenderingContext2D, x: number, y: number, a: string, b: string): void => {
  g.fillStyle = a
  g.fillRect(0, 0, W, H)
  g.fillStyle = b
  const n = 14
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(x + Math.cos(t) * 700, y + Math.sin(t) * 700)
    g.lineTo(x + Math.cos(t + Math.PI / n) * 700, y + Math.sin(t + Math.PI / n) * 700)
    g.closePath()
    g.fill()
  }
}

const inked = (g: CanvasRenderingContext2D, fill: string, w = 11): void => {
  g.fillStyle = fill
  g.fill()
  g.lineJoin = 'round'
  g.lineWidth = w
  g.strokeStyle = INK
  g.stroke()
}

/** Flux's helmet, struck out: "no Flux here". */
const drawNoFlux = (g: CanvasRenderingContext2D): void => {
  const x = W / 2
  const y = H / 2
  rays(g, x, y, '#ffb52e', '#ff9a1f')
  for (const sd of [-1, 1]) {
    g.beginPath()
    g.ellipse(x + sd * 86, y + 14, 20, 34, 0, 0, Math.PI * 2)
    inked(g, '#c9d3e2')
  }
  g.beginPath()
  g.ellipse(x, y - 4, 86, 90, 0, Math.PI, 0)
  g.lineTo(x + 78, y + 52)
  g.quadraticCurveTo(x, y + 100, x - 78, y + 52)
  g.closePath()
  inked(g, '#f6f9ff')
  g.beginPath()
  g.roundRect(x - 72, y - 14, 144, 58, 26)
  inked(g, '#1b2133', 9)
  g.fillStyle = '#ffd23c'
  for (const sd of [-1, 1]) {
    g.beginPath()
    g.ellipse(x + sd * 32, y + 14, 15, 18, 0, 0, Math.PI * 2)
    g.fill()
  }
  // The ring and its bar, ink under red.
  for (const [w, c] of [[44, INK], [28, '#e3142c']] as const) {
    g.lineWidth = w
    g.strokeStyle = c
    g.lineCap = 'butt'
    g.beginPath()
    g.arc(x, y, 122, 0, Math.PI * 2)
    g.stroke()
    g.beginPath()
    g.moveTo(x - 86, y - 86)
    g.lineTo(x + 86, y + 86)
    g.stroke()
  }
}

/** Vex's own brand of energy cell: a can with his skull and a bolt. */
const drawCell = (g: CanvasRenderingContext2D): void => {
  rays(g, W * 0.36, H / 2, '#3b1a78', '#4d25a0')
  g.save()
  g.translate(W * 0.36, H / 2)
  g.rotate(-0.16)
  g.beginPath()
  g.roundRect(-30, -128, 60, 30, 8)
  inked(g, '#dfe6f2')
  g.beginPath()
  g.roundRect(-72, -106, 144, 218, 24)
  inked(g, '#e3142c')
  g.fillStyle = '#ff5a5e'
  g.fillRect(-56, -84, 18, 172)
  g.fillStyle = '#ffc93c'
  g.fillRect(-66, 72, 132, 20)
  // The skull.
  g.beginPath()
  g.ellipse(4, -18, 46, 44, 0, Math.PI * 0.85, Math.PI * 2.15)
  g.lineTo(28, 40)
  g.lineTo(-20, 40)
  g.closePath()
  inked(g, '#fff3e6', 8)
  g.fillStyle = INK
  for (const sd of [-1, 1]) {
    g.beginPath()
    g.ellipse(4 + sd * 19, -8, 12, 13, 0, 0, Math.PI * 2)
    g.fill()
  }
  for (let k = -1; k <= 1; k++) g.fillRect(1 + k * 13, 24, 6, 15)
  g.restore()
  // The bolt.
  const bx = W * 0.75
  const by = H / 2
  g.beginPath()
  g.moveTo(bx + 26, by - 116)
  g.lineTo(bx - 62, by + 14)
  g.lineTo(bx - 8, by + 14)
  g.lineTo(bx - 30, by + 116)
  g.lineTo(bx + 62, by - 26)
  g.lineTo(bx + 8, by - 26)
  g.closePath()
  inked(g, '#ffd93b', 14)
}

/** Paint ad `k` into a `W`×`H` area. */
export const drawSkyAd = (g: CanvasRenderingContext2D, k: number): void => {
  g.save()
  g.beginPath()
  g.rect(0, 0, W, H)
  g.clip()
  if (k === 0) drawVexFace(g, W, H)
  else if (k === 1) drawNoFlux(g)
  else drawCell(g)
  frame(g)
  g.restore()
}

let sheet: CanvasTexture | null = null
const adSheet = (): CanvasTexture | null => {
  if (sheet) return sheet
  // (No page to paint on in a test.)
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = W
  c.height = H * AD_COUNT
  const g = c.getContext('2d')
  if (g) {
    for (let k = 0; k < AD_COUNT; k++) {
      g.save()
      g.translate(0, k * H)
      drawSkyAd(g, k)
      g.restore()
    }
  }
  sheet = new CanvasTexture(c)
  sheet.colorSpace = SRGBColorSpace
  sheet.minFilter = LinearMipmapLinearFilter
  sheet.magFilter = LinearFilter
  sheet.anisotropy = 4
  return sheet
}

// ─── The mesh ────────────────────────────────────────────────────────────────

const adMaterial = (fog: Color): ShaderMaterial => new ShaderMaterial({
  uniforms: { uSheet: { value: adSheet() }, uFog: { value: fog }, uTime: { value: 0 } },
  vertexShader: /* glsl */`
attribute vec4 aAd;
uniform float uTime;
varying vec2 vUv;
varying float vHaze;
flat varying vec3 vAd;
void main() {
  vec3 p = position;
  // The cloth billows between its two poles.
  p.z += aAd.z * sin( uv.x * 7.0 - uTime * 1.7 ) * sin( uv.y * 3.14159 );
  vec4 wp = modelMatrix * instanceMatrix * vec4( p, 1.0 );
  vUv = uv;
  vAd = vec3( aAd.xy, aAd.w );
  vHaze = 0.36 * smoothstep( 40.0, 340.0, distance( wp.xyz, cameraPosition ) );
  gl_Position = projectionMatrix * viewMatrix * wp;
}`,
  fragmentShader: /* glsl */`
uniform sampler2D uSheet;
uniform vec3 uFog;
uniform float uTime;
varying vec2 vUv;
varying float vHaze;
flat varying vec3 vAd;
void main() {
  // The back reads the right way round too.
  vec2 q = gl_FrontFacing ? vUv : vec2( 1.0 - vUv.x, vUv.y );
  float turn = uTime / 9.0;
  // A screen's change of ad: it closes to a line and opens on the next.
  float shut = vAd.z * ( 1.0 - smoothstep( 0.0, 0.05, abs( fract( turn ) - 0.5 ) ) );
  float ad = mod( ( gl_FrontFacing ? vAd.x : vAd.y ) + vAd.z * floor( turn + 0.5 ), ${AD_COUNT}.0 );
  vec2 s = vec2( q.x, ( ${AD_COUNT - 1}.0 - ad + clamp( q.y, 0.006, 0.994 ) ) / ${AD_COUNT}.0 );
  // (Gradients from the plain uv: the row's jump must not pick a coarse mip.)
  vec2 k = vec2( 1.0, 1.0 / ${AD_COUNT}.0 );
  vec3 c = textureGrad( uSheet, s, dFdx( vUv ) * k, dFdy( vUv ) * k ).rgb;
  c *= 1.0 - 0.94 * step( abs( q.y - 0.5 ) * 2.0, shut );
  gl_FragColor = vec4( mix( c, uFog, vHaze ), 1.0 );
  #include <colorspace_fragment>
}`,
  side: DoubleSide,
  fog: false,
  toneMapped: false
})

export interface SkyAds {
  mesh: InstancedMesh
  material: ShaderMaterial
  /** Hang a ship's ads on it: `ship` its matrix, or null while it is away. */
  place(slot: number, ship: Matrix4 | null): void
}

/** The ads of a list of ships (`ships[i]`: what ship i carries; its slot is i). */
export const buildSkyAds = (ships: SkyAd[][], fog: Color): SkyAds => {
  const all = ships.flat()
  const from: number[] = []
  let at = 0
  for (const s of ships) {
    from.push(at)
    at += s.length
  }
  const geo = new PlaneGeometry(1, 1, 8, 1)
  geo.deleteAttribute('normal')
  geo.setAttribute('aAd', new InstancedBufferAttribute(new Float32Array(all.flatMap(a => [a.front, a.back, a.wave, a.flips ? 1 : 0])), 4))
  const material = adMaterial(fog)
  const mesh = new InstancedMesh(geo, material, all.length)
  mesh.name = 'vex-ads'
  mesh.frustumCulled = false
  mesh.instanceMatrix.setUsage(DynamicDrawUsage)
  const hidden = new Matrix4().makeScale(0, 0, 0)
  for (let i = 0; i < all.length; i++) mesh.setMatrixAt(i, hidden)
  // None drawn before the first of its ships is in the sky.
  mesh.count = 0
  const m = new Matrix4()
  return {
    mesh,
    material,
    place: (slot, ship) => {
      if (ship) mesh.count = all.length
      const list = ships[slot]!
      for (let i = 0; i < list.length; i++) mesh.setMatrixAt(from[slot]! + i, ship ? m.multiplyMatrices(ship, list[i]!.m) : hidden)
      mesh.instanceMatrix.needsUpdate = true
    }
  }
}
