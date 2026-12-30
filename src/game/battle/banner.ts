import { BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, MeshLambertMaterial, SRGBColorSpace } from 'three'
import { getRenderer } from '../engine/renderer'

/** The king's shield, hung on his walls: his face under the crown, in the castle's colour. */
export const makeBanner = (color: string): { geo: BufferGeometry; mat: MeshLambertMaterial } => {
  const S = 256
  const cv = document.createElement('canvas')
  cv.width = cv.height = S
  const c = cv.getContext('2d')!
  const base = new Color(color)
  const shade = (f: number): string => `#${base.clone().multiplyScalar(f).getHexString()}`
  const shield = (o: number): void => {
    c.beginPath()
    c.moveTo(18 + o, 14 + o); c.lineTo(S - 18 - o, 14 + o); c.lineTo(S - 18 - o, 150)
    c.quadraticCurveTo(S - 26 - o, 216 - o * 0.4, S / 2, 246 - o)
    c.quadraticCurveTo(26 + o, 216 - o * 0.4, 18 + o, 150)
    c.closePath()
  }
  c.fillStyle = shade(0.42); shield(0); c.fill()
  c.fillStyle = '#fff2dc'; shield(9); c.fill()
  c.fillStyle = shade(0.92); shield(19); c.fill()
  const ink = '#2b1a24'
  const blob = (fill: string, path: () => void, w = 8): void => { c.beginPath(); path(); c.closePath(); c.lineWidth = w; c.lineJoin = 'round'; c.strokeStyle = ink; c.stroke(); c.fillStyle = fill; c.fill() }
  // Hair and beard, face, crown
  blob('#f2efe8', () => { c.moveTo(74, 96); c.lineTo(182, 96); c.lineTo(192, 140); c.lineTo(180, 176); c.lineTo(156, 206); c.lineTo(128, 220); c.lineTo(100, 206); c.lineTo(76, 176); c.lineTo(64, 140) })
  blob('#f0b48a', () => { c.moveTo(86, 104); c.lineTo(170, 104); c.lineTo(168, 146); c.lineTo(150, 162); c.lineTo(106, 162); c.lineTo(88, 146) }, 5)
  blob('#f2efe8', () => { c.moveTo(128, 154); c.lineTo(166, 162); c.lineTo(158, 178); c.lineTo(128, 172); c.lineTo(98, 178); c.lineTo(90, 162) }, 5)
  blob('#ffcf3a', () => { c.moveTo(70, 100); c.lineTo(60, 44); c.lineTo(94, 70); c.lineTo(128, 34); c.lineTo(162, 70); c.lineTo(196, 44); c.lineTo(186, 100) })
  c.fillStyle = ink
  for (const x of [108, 148]) { c.beginPath(); c.ellipse(x, 130, 6, 8, 0, 0, 7); c.fill() }
  c.lineWidth = 8; c.strokeStyle = '#f2efe8'
  c.beginPath(); c.moveTo(94, 114); c.lineTo(120, 121); c.moveTo(162, 114); c.lineTo(136, 121); c.stroke()
  c.fillStyle = '#e23c4e'; c.beginPath(); c.moveTo(128, 72); c.lineTo(138, 84); c.lineTo(128, 96); c.lineTo(118, 84); c.fill()

  const map = new CanvasTexture(cv)
  map.colorSpace = SRGBColorSpace
  map.anisotropy = getRenderer().capabilities.getMaxAnisotropy()
  const geo = new BufferGeometry()
  // Hung from its upper edge, its foot blown out a little: three strips
  const pos: number[] = [], uv: number[] = [], idx: number[] = []
  const w = 1.02, h = 2.1
  for (let r = 0; r <= 3; r++) {
    const f = r / 3, z = 0.52 + 0.12 * Math.sin(f * 2.4)
    pos.push(-w, -h * f, z, w, -h * f, z)
    uv.push(0, 1 - f, 1, 1 - f)
    if (r < 3) { const a = r * 2; idx.push(a + 2, a + 3, a, a, a + 3, a + 1) }
  }
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  // (Lit like the rest, and never lost in shade: it says whose castle this is.)
  const mat = new MeshLambertMaterial({ map, alphaTest: 0.5, side: DoubleSide })
  return { geo, mat }
}
