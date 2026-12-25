/**
 * The ice that closes over the screen's edge while Flux is frozen
 * (`FrostVignette.vue`): a cold haze, ferns of frost growing in from the rim
 * and shards standing in the corners, in the flat two tones and ink line of
 * the game's own ice. Painted once into a canvas; shown and hidden from there
 * by opacity alone, so it costs a weak phone nothing but one layer.
 */
type P = readonly [number, number]
const TAU = Math.PI * 2

export const paintFrost = (c: CanvasRenderingContext2D, w: number, h: number): void => {
  let s = 20261225
  const rnd = (): number => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
  const m = Math.min(w, h)
  c.clearRect(0, 0, w, h)
  c.lineCap = 'round'
  c.lineJoin = 'round'

  // The haze: off each edge, deeper in the corners, clear in the middle
  const deep = m * 0.3
  for (const [x0, y0, x1, y1] of [[0, 0, deep, 0], [w, 0, w - deep, 0], [0, 0, 0, deep], [0, h, 0, h - deep]] as const) {
    const g = c.createLinearGradient(x0, y0, x1, y1)
    g.addColorStop(0, 'rgba(206, 242, 255, 0.72)')
    g.addColorStop(0.35, 'rgba(130, 204, 255, 0.34)')
    g.addColorStop(1, 'rgba(120, 196, 255, 0)')
    c.fillStyle = g
    c.fillRect(0, 0, w, h)
  }

  // A bright line of ice along the very edge
  c.strokeStyle = 'rgba(236, 250, 255, 0.75)'
  c.lineWidth = m * 0.012
  c.strokeRect(0, 0, w, h)

  // A fern: a stem, and twigs off it at the crystal's own 60°
  const fern = (x: number, y: number, a: number, long: number, wide: number, deepness: number): void => {
    const steps = 7
    let [px, py] = [x, y]
    let turn = a
    for (let k = 0; k < steps; k++) {
      const f = k / steps
      turn += (rnd() - 0.5) * 0.16
      const [qx, qy] = [px + Math.cos(turn) * long / steps, py + Math.sin(turn) * long / steps]
      c.lineWidth = Math.max(0.6, wide * (1 - f * 0.8))
      c.beginPath()
      c.moveTo(px, py)
      c.lineTo(qx, qy)
      c.stroke()
      if (deepness > 0 && k > 0) for (const side of [-1, 1]) fern(qx, qy, turn + side * TAU / 6, long * (0.42 - 0.3 * f) * (0.7 + rnd() * 0.5), wide * 0.55, deepness - 1)
      px = qx
      py = qy
    }
  }
  const around = 2 * (w + h)
  const every = m * 0.105
  const roots: Array<readonly [number, number, number, number]> = []
  for (let d = every * 0.5; d < around; d += every * (0.75 + rnd() * 0.5)) {
    const [x, y, a] = d < w ? [d, 0, TAU / 4] : d < w + h ? [w, d - w, TAU / 2] : d < 2 * w + h ? [2 * w + h - d, h, -TAU / 4] : [0, around - d, 0]
    // Long by the corners, none half way along; leaning in from the corner
    const near = Math.hypot(Math.min(x, w - x), Math.min(y, h - y)) / (m * 0.62)
    if (near > 1) continue
    const lean = Math.atan2(h / 2 - y, w / 2 - x)
    const off = Math.atan2(Math.sin(lean - a), Math.cos(lean - a))
    roots.push([x, y, a + off * 0.55 + (rnd() - 0.5) * 0.5, m * (0.30 - 0.21 * near) * (0.75 + rnd() * 0.5)])
  }
  for (const [ink, thick] of [['rgba(64, 132, 214, 0.45)', 2.3], ['rgba(240, 252, 255, 0.8)', 1]] as const) {
    const was = s
    c.strokeStyle = ink
    for (const [x, y, a, long] of roots) fern(x, y, a, long, m * 0.0042 * thick, 2)
    s = was
  }

  // Shards, fanned out of each corner, the far ones first
  const shard = (x: number, y: number, a: number, long: number, wide: number): void => {
    const p = (u: number, v: number): P => [x + Math.cos(a) * u - Math.sin(a) * v, y + Math.sin(a) * u + Math.cos(a) * v]
    const face = (q: readonly P[], fill: string): void => {
      c.beginPath()
      q.forEach((o, k) => (k ? c.lineTo(o[0], o[1]) : c.moveTo(o[0], o[1])))
      c.closePath()
      c.fillStyle = fill
      c.fill()
    }
    const back = -long * 0.4
    const all = [p(back, -wide), p(long * 0.68, -wide * 0.8), p(long, 0), p(long * 0.62, wide * 0.8), p(back, wide)]
    face(all, 'rgba(122, 200, 250, 0.90)')
    c.strokeStyle = 'rgba(12, 28, 72, 0.85)'
    c.lineWidth = Math.max(1.2, m * 0.0048)
    c.stroke()
    face([p(back, -wide), p(long * 0.68, -wide * 0.8), p(long, 0), p(long * 0.5, -wide * 0.1), p(back, -wide * 0.1)], 'rgba(232, 250, 255, 0.95)')
    face([p(back, wide * 0.45), p(long * 0.5, wide * 0.35), p(long, 0), p(long * 0.62, wide * 0.8), p(back, wide)], 'rgba(66, 146, 226, 0.92)')
  }
  for (const [x, y, a] of [[0, 0, TAU / 8], [w, 0, TAU * 3 / 8], [w, h, TAU * 5 / 8], [0, h, TAU * 7 / 8]] as const) {
    for (const [off, long] of [[-0.62, 0.17], [0.62, 0.17], [-0.36, 0.23], [0.4, 0.21], [-0.04, 0.29]] as const) {
      shard(x, y, a + off + (rnd() - 0.5) * 0.1, m * long * (0.9 + rnd() * 0.25), m * (0.02 + long * 0.075))
    }
  }
}
