/**
 * The Lodestone Golem's field round the screen's edge while Flux's walk is
 * turned round (`FlipVignette.vue`): the red pole on the left, the blue one on
 * the right, field lines bowed from one to the other along the top and the
 * bottom, and on either side two arrows that point the wrong way past each
 * other. Flat colour on an ink line, like every sign of the game; painted once
 * into a canvas and shown by opacity alone.
 */
const RED = ['#ff4a5e', '#ffb0b8', '#a3182c'] as const
const BLUE = ['#4f9bff', '#bfe0ff', '#173f94'] as const
const INK = 'rgba(12, 16, 40, 0.9)'

export const paintFlip = (c: CanvasRenderingContext2D, w: number, h: number, small = false): void => {
  const m = Math.min(w, h)
  c.clearRect(0, 0, w, h)
  c.lineCap = 'round'
  c.lineJoin = 'round'

  // The haze of each pole off its own side, both along the top and the bottom
  const deep = m * 0.26
  const wash = (x0: number, y0: number, x1: number, y1: number, of: (a: number) => string, a: number): void => {
    const g = c.createLinearGradient(x0, y0, x1, y1)
    g.addColorStop(0, of(a))
    g.addColorStop(0.4, of(a * 0.42))
    g.addColorStop(1, of(0))
    c.fillStyle = g
    c.fillRect(0, 0, w, h)
  }
  wash(0, 0, deep * 1.3, 0, a => `rgba(255, 58, 84, ${a})`, 0.72)
  wash(w, 0, w - deep * 1.3, 0, a => `rgba(62, 134, 255, ${a})`, 0.72)
  wash(0, 0, 0, deep * 0.7, a => `rgba(150, 70, 220, ${a})`, 0.5)
  wash(0, h, 0, h - deep * 0.7, a => `rgba(150, 70, 220, ${a})`, 0.5)

  // Field lines from the red pole over to the blue one
  for (const up of [true, false]) {
    for (let k = 0; k < 4; k++) {
      const y0 = up ? h * (0.34 - k * 0.075) : h * (0.66 + k * 0.075)
      const top = up ? m * (0.1 - k * 0.026) : h - m * (0.1 - k * 0.026)
      const g = c.createLinearGradient(0, 0, w, 0)
      g.addColorStop(0, RED[0])
      g.addColorStop(0.42, RED[1])
      g.addColorStop(0.58, BLUE[1])
      g.addColorStop(1, BLUE[0])
      for (const [style, wide] of [[INK, 0.0105], [g, 0.0055]] as const) {
        c.strokeStyle = style
        c.lineWidth = Math.max(1, m * wide)
        c.beginPath()
        c.moveTo(-m * 0.02, y0)
        c.bezierCurveTo(m * 0.06, top, w * 0.2, top, w * 0.5, top)
        c.bezierCurveTo(w * 0.8, top, w - m * 0.06, top, w + m * 0.02, y0)
        c.stroke()
      }
    }
  }

  // Two arrows on either side, past each other
  const arrow = (x: number, y: number, dir: 1 | -1, size: number, hue: readonly [string, string, string]): void => {
    const p = (u: number, v: number): [number, number] => [x + dir * u * size, y + v * size]
    const face = (q: ReadonlyArray<[number, number]>, fill: string): void => {
      c.beginPath()
      q.forEach((o, k) => (k ? c.lineTo(...o) : c.moveTo(...o)))
      c.closePath()
      c.fillStyle = fill
      c.fill()
    }
    const all = [p(-1, -0.28), p(0.1, -0.28), p(0.1, -0.68), p(1, 0), p(0.1, 0.68), p(0.1, 0.28), p(-1, 0.28)]
    c.strokeStyle = INK
    c.lineWidth = Math.max(2.5, size * 0.3)
    face(all, hue[0])
    c.stroke()
    face(all, hue[0])
    face([p(-1, -0.28), p(0.1, -0.28), p(0.1, -0.68), p(1, 0), p(0.1, -0.12), p(-1, -0.12)], hue[1])
    face([p(-1, 0.14), p(0.1, 0.14), p(1, 0), p(0.1, 0.68), p(0.1, 0.28), p(-1, 0.28)], hue[2])
  }
  const size = m * 0.052
  // (On a phone the left pair further in: the tank button has that edge)
  const off = m * 0.105
  for (const [x, hue] of [[small ? m * 0.27 : off, RED], [w - off, BLUE]] as const) {
    arrow(x, h * 0.5 - size * 0.95, 1, size, hue)
    arrow(x, h * 0.5 + size * 0.95, -1, size, hue)
  }
}
