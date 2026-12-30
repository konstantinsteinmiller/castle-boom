import { CHARGE, FOES } from './logic'
import { advance, lively, newFight, press, release, type Fight } from './fight'
import { mix, readFigure, rows, tipOf, type Figure, type FigureData, type FigureName } from './figures'
import figures from './figures.json'
import { BALL, BITS, DYING, FAR, FEET, HEART, LINE, FOE_X, PITCH, PIVOT, VIEW, WIDE, bitAt, breath, cameraAt, clamp, heroAt, foeMove, foePose, project, shotAt } from './stage'

/**
 * The mini-game itself: the figures, the drawer, the fight. It touches no page: it is given a canvas and says what happens (`Said`), so it
 * runs just as well on a worker of its own (`index.ts`), where the game's start-up cannot hold up a shot.
 *
 *   · nothing here waits: the shader compiles beside the rest (a cold driver takes a second for it), the figures are read in short steps;
 *   · a shot is drawn as often as the screen can show it; standing about, breathing, gets 12 pictures a second, 8 while its thread is busy;
 *   · where a picture costs too much a shot gets half as many, and if that does not help the game asks to leave.
 */
/** Milliseconds of script a picture may cost, on average over so many of them, before the mini-game gives way: half the pictures, then none. */
const TOO_SLOW = 7
const JUDGED = 24
/** Seconds between two pictures: while something moves (a 120 Hz screen gets every other), the same on a slow device, idle, idle on a busy thread. */
const LIVELY = 0.011
const HALF = 0.031
const IDLE = 0.08
const BUSY = 0.12

const SKIN_VS = `attribute vec3 p,n,s,b,c;uniform vec4 m[75];uniform vec4 u,r;uniform vec3 k;uniform float i;varying vec3 C,N;
vec3 B(float f,vec4 v){int j=int(f)*3;return vec3(dot(m[j],v),dot(m[j+1],v),dot(m[j+2],v));}
vec3 S(vec4 v){return mix(B(b.x,v),B(b.y,v),b.z);}
mat2 R(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
void main(){vec3 q=S(vec4(p,1.))+S(vec4(s,0.))*i,o=S(vec4(n,0.));q*=u.z;q.xy=R(r.z)*q.xy;o.xy=R(r.z)*o.xy;q.xy+=u.xy;
q.xz=R(-r.x)*q.xz;o.xz=R(-r.x)*o.xz;q.y-=${PIVOT};q.yz=R(r.y)*q.yz;o.yz=R(r.y)*o.yz;q.y+=${PIVOT};
float z=k.x-q.z;gl_Position=vec4((q.x+r.w)*k.x/k.y*${(1 / WIDE).toFixed(4)},(q.y-k.z)*k.x/k.y,(z-k.x+i*2.5)*.25*z,z);C=c;N=o;}`
const SKIN_FS = `precision mediump float;varying vec3 C,N;uniform vec3 e;void main(){vec3 n=normalize(N);
vec3 c=C*mix(vec3(.7,.66,.82),vec3(1.12),smoothstep(.1,.16,dot(n,vec3(-.2,.6,.77))));c+=smoothstep(.62,.72,1.-n.z)*smoothstep(0.,.5,n.y)*.16;
gl_FragColor=vec4(mix(mix(c,vec3(1.),e.y),vec3(.06,.047,.1),e.x),1.)*e.z;}`
const FLAT_VS = 'attribute vec2 p;attribute vec4 c;varying vec4 C;void main(){C=c;gl_Position=vec4(p,0.,1.);}'
const FLAT_FS = 'precision mediump float;varying vec4 C;void main(){gl_FragColor=C;}'

type Rgb = readonly [number, number, number]
const INK: Rgb = [0.055, 0.071, 0.16]
const GOLD: Rgb = [1, 0.8, 0.25]
const PALE: Rgb = [1, 0.99, 0.92]
const FIRE: Rgb = [1, 0.48, 0.12]
const IRON: Rgb = [0.17, 0.19, 0.27]
const SHINE: Rgb = [0.5, 0.56, 0.7]
const BRICK: Rgb = [0.94, 0.22, 0.31]

/** A program, its places bound in the order given. */
const program = (gl: WebGLRenderingContext, vs: string, fs: string, places: string): WebGLProgram => {
  const p = gl.createProgram()!
  for (const [kind, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
    const s = gl.createShader(kind)!
    gl.shaderSource(s, src)
    gl.compileShader(s)
    gl.attachShader(p, s)
  }
  ;[...places].forEach((n, i) => gl.bindAttribLocation(p, i, n))
  gl.linkProgram(p)
  return p
}

/** What the game tells whoever holds it: the graphics chip's name (answered with `false`: not on that one), the foe it has got to,
 *  no way to draw here, first picture made, better go, context lost. */
export type Said = { gpu: string } | { at: number } | 'no' | 'up' | 'leave' | 'gone'
export interface Start { start: number, calm: boolean, smooth: boolean, w: number, h: number }
export interface Play { press: () => void, release: (shoot: boolean) => void, size: (w: number, h: number) => void, stop: () => void }

/** Read once a page: a journey's screen shows the same figures again. */
const read = new Map<FigureName, Figure>()
const figure = (n: FigureName): Figure => {
  let f = read.get(n)
  if (!f) { f = readFigure((figures as unknown as Record<FigureName, FigureData>)[n]!); read.set(n, f) }
  return f
}

export const play = (canvas: HTMLCanvasElement | OffscreenCanvas, o: Start, say: (what: Said) => unknown): Play => {
  let gl!: WebGLRenderingContext
  let over = false
  const { calm } = o

  const f: Fight = newFight(o.start)
  const hero = new Float32Array(25 * 7) // the gunner's pose as it is now: it follows, it never jumps
  const still = new Float32Array(25 * 7)
  let raf = 0
  let step: ReturnType<typeof setTimeout> | undefined
  let last = 0
  let acc = 0
  let due = false // a press wants its picture now
  let pace = 0.016
  let cost = 0
  let pictures = 0
  let light = false // half the pictures

  let skin: WebGLProgram, flat: WebGLProgram
  let place: Record<'m' | 'u' | 'r' | 'k' | 'i' | 'e', WebGLUniformLocation | null>
  let loose: WebGLBuffer
  const loaded = new Map<FigureName, { buffer: WebGLBuffer, bones: Float32Array, f: Figure }>()
  const load = (name: FigureName) => {
    let l = loaded.get(name)
    if (!l) {
      const f = figure(name)
      l = { f, buffer: gl.createBuffer()!, bones: new Float32Array(f.bones * 12) }
      gl.bindBuffer(gl.ARRAY_BUFFER, l.buffer)
      gl.bufferData(gl.ARRAY_BUFFER, f.corners, gl.STATIC_DRAW)
      loaded.set(name, l)
    }
    return l
  }

  const drawFigure = (name: FigureName, pose: Float32Array, at: { x: number, y?: number, size?: number, lean?: number, white?: number, alpha?: number }, [cam, shake]: [number, number]): void => {
    const { f: model, buffer, bones } = load(name)
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    for (let i = 0; i < 5; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 60, i * 12) }
    rows(model, pose, bones)
    gl.uniform4fv(place.m, bones)
    gl.uniform4f(place.u, at.x, at.y ?? 0, at.size ?? 1, 0)
    gl.uniform4f(place.r, cam, PITCH, at.lean ?? 0, shake)
    gl.uniform3f(place.k, FAR, VIEW / 2, VIEW * (0.5 - FEET))
    // The ink: the same figure a little fatter, seen from behind, and a little further off (or it shows through the seams); then the figure itself.
    for (const ink of [1, 0]) {
      gl.cullFace(ink ? gl.FRONT : gl.BACK)
      gl.uniform1f(place.i, ink * LINE)
      gl.uniform3f(place.e, ink, at.white ?? 0, at.alpha ?? 1)
      gl.drawArrays(gl.TRIANGLES, 0, model.count)
    }
  }
  /** A flat shape over the figures, in the stage's metres (0 is the middle, up from the feet). */
  const flats = new Float32Array(6 * 4096)
  let filled = 0
  const drawFlat = (points: number[], [r, g, b]: Rgb, a: number): void => {
    // (A fan, written as triangles: all shapes of a picture go over in one piece and are one draw.)
    for (let i = 2; i < points.length - 2 && filled + 18 <= flats.length; i += 2) {
      for (const o of [0, i, i + 2]) {
        flats[filled++] = points[o]! * 2 / VIEW / WIDE
        flats[filled++] = (points[o + 1]! / VIEW + FEET) * 2 - 1
        flats[filled++] = r * a; flats[filled++] = g * a; flats[filled++] = b * a; flats[filled++] = a
      }
    }
  }
  /** The game's flat shapes: ink, colour, a pale core (`fat`: how much of its size each layer gets). */
  const layers = (shape: (fat: number) => number[], colour: Rgb, a: number, ink = 0.03, core = 0.5): void => {
    drawFlat(shape(ink), INK, a)
    drawFlat(shape(0), colour, a)
    if (core) drawFlat(shape(-core), PALE, a)
  }
  const star = (x: number, y: number, R: number, inner: number, points: number, turn: number) => (fat: number): number[] => {
    const out = [x, y], k = fat < 0 ? R * (1 + fat) : R + fat * 1.6
    for (let i = 0; i <= points * 2; i++) { const q = i % 2 ? k * inner + Math.max(0, fat) : k, a = turn + i * Math.PI / points; out.push(x + Math.cos(a) * q, y + Math.sin(a) * q) }
    return out
  }
  const disc = (x: number, y: number, r: number) => (fat: number): number[] => {
    const out = [x, y]
    for (let i = 0; i <= 20; i++) { const a = i * Math.PI / 10; out.push(x + Math.cos(a) * (r + fat), y + Math.sin(a) * (r + fat)) }
    return out
  }
  /** What a shot leaves behind it: round at the ball, a point at its end. */
  const drop = (x: number, y: number, r: number, tail: number, turn: number) => (fat: number): number[] => {
    const out: number[] = [], q = fat < 0 ? r * (1 + fat) : r + fat, l = fat < 0 ? tail * (1 + fat) : tail + fat * 3
    for (let i = 0; i <= 12; i++) { const a = turn - Math.PI / 2 + i * Math.PI / 12; out.push(x + Math.cos(a) * q, y + Math.sin(a) * q) }
    out.push(x - Math.cos(turn) * l, y - Math.sin(turn) * l)
    return out
  }

  /** Moves the gunner on by `d` seconds, and says where his gun's mouth is now. */
  const follow = (d: number): void => {
    const { poses } = figure('hero'), l = load('hero'), h = heroAt(f), [a, b, k] = breath(f.t)
    mix(hero, h.pose < 0 ? mix(poses[a]!, poses[b]!, k, still) : poses[h.pose]!, 1 - Math.exp(-d * h.rate), hero)
    const tip = tipOf(rows(l.f, hero, l.bones), l.f.tip!)
    f.mouth = [h.x + tip[0], tip[1], tip[2]]
  }

  const between = new Float32Array(25 * 7)
  const struck = new Float32Array(25 * 7)
  const draw = (): void => {
    const m = foeMove(f)
    const eye = cameraAt(f, m.back, calm)
    const { x } = heroAt(f)

    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.enable(gl.DEPTH_TEST)
    gl.enable(gl.CULL_FACE)
    gl.useProgram(skin)
    const { poses } = figure(f.kind), [a, b, k] = breath(f.t + 0.67)
    const pose = mix(poses[a]!, poses[b]!, k, between.subarray(0, poses[a]!.length)), hit = foePose(f)
    if (poses[hit.to] && hit.much > 0) mix(pose, mix(poses[hit.from]!, poses[hit.to]!, hit.k, struck.subarray(0, pose.length)), hit.much, pose)
    drawFigure(f.kind, pose, m, eye)
    drawFigure('hero', hero, { x }, eye)

    filled = 0
    const held = f.hold >= 0 ? f.t - f.hold : 0
    const [mx, my] = project(...f.mouth, ...eye)
    // The charge at the gun's mouth: it grows, gold, then fire; full, four points stand round it.
    if (held > 0.14 && f.up >= 1) {
      const full = held >= CHARGE, c = clamp((held - 0.14) / (CHARGE - 0.14)), r = 0.05 + 0.085 * c + (full ? 0.012 * Math.sin(f.t * 22) : 0)
      if (full) layers(star(mx, my, r * 2.5, 0.42, 4, f.t * 2.2), PALE, 1, 0.026, 0)
      layers(star(mx, my, r, 0.98, 12, 0), full ? FIRE : GOLD, 1, 0.026)
    }
    for (const s of f.shots) {
      const { x: sx, y: sy, turn, alpha } = shotAt(f, s, ...eye)
      // (It leaves the mouth: no tail behind it into the gun.)
      const out = Math.sqrt((sx - mx) ** 2 + (sy - my) ** 2)
      const r = BALL[+s.big]!
      layers(drop(sx, sy, r * 0.8, Math.min(out + 0.05, s.big ? 0.95 : 0.6), turn), s.big ? FIRE : PALE, alpha, 0.022, s.big ? 0.4 : 0)
      layers(disc(sx, sy, r), IRON, alpha, 0.022, 0)
      drawFlat(disc(sx - r * 0.3, sy + r * 0.36, r * 0.28)(0), SHINE, alpha)
    }
    const shot = f.t - f.shotAt
    if (shot < 0.08) layers(star(mx + 0.05, my, (f.shotBig ? 0.42 : 0.3) * (1 - shot * 5), 0.42, 6, f.shotAt * 9), f.shotBig ? FIRE : GOLD, 1)
    const hurt = f.t - f.hitAt
    if (hurt < 0.24) {
      const u = hurt / 0.24, [hx, hy] = project(FOE_X - 0.18, HEART[f.kind], 0, ...eye)
      layers(star(hx, hy, (f.hitBig ? 0.46 : 0.28) * (0.55 + u * 0.75) * (1 - u * u * 0.75), 0.4, 8, f.hitAt * 7), f.hitBig ? FIRE : GOLD, 1)
    }
    const dead = f.t - f.deadAt
    if (f.hp <= 0 && dead < DYING) {
      for (let i = 0; i < BITS; i++) {
        const p = bitAt(f, i, dead)
        // Coins (of the keep only bricks), and bricks.
        if (i % 3 === 1 && f.kind !== 'keep') { layers(disc(p.x, p.y, p.r), GOLD, 1, 0.022, 0); drawFlat(star(p.x, p.y, p.r * 0.5, 1, 4, 0)(0), PALE, 1) } else {
          const bar = (l: number, w: number) => (fat: number): number[] => { const c = Math.cos(p.turn), s = Math.sin(p.turn), L = l + fat, q = w + fat; return [-L, -q, L, -q, L, q, -L, q].reduce<number[]>((out, v, j, all) => { if (j % 2 === 0) out.push(p.x + v * c - all[j + 1]! * s, p.y + v * s + all[j + 1]! * c); return out }, []) }
          layers(bar(p.r * 1.2, p.r * 0.62), BRICK, 1, 0.022, 0)
        }
      }
    }
    if (!filled) return
    gl.disable(gl.DEPTH_TEST)
    gl.disable(gl.CULL_FACE)
    gl.useProgram(flat)
    gl.bindBuffer(gl.ARRAY_BUFFER, loose)
    gl.bufferData(gl.ARRAY_BUFFER, flats.subarray(0, filled), gl.DYNAMIC_DRAW)
    gl.enableVertexAttribArray(1)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 24, 0)
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 24, 8)
    for (const i of [2, 3, 4]) gl.disableVertexAttribArray(i)
    gl.drawArrays(gl.TRIANGLES, 0, filled / 6)
  }

  const on = (d: number): void => {
    const { n, hitAt } = f
    advance(f, d)
    follow(d)
    if (f.n !== n) say({ at: f.n })
    // The next one will be wanted: read while this one is still being shot at, in a moment of its own.
    if (f.hitAt !== hitAt) { const next = FOES[(f.n + 1) % FOES.length]!; if (!loaded.has(next)) step = setTimeout(() => { if (!over) load(next) }, 60) }
  }
  /** The time since the last picture belongs to what was; a press begins at its beginning, and wants its picture now. */
  const input = (what: () => void): void => {
    if (over || !raf) return
    on(acc)
    acc = 0
    what()
    due = true
  }

  const loop = (now: number): void => {
    raf = requestAnimationFrame(loop)
    // (A thread that stood still for longer than this goes on from where it was.)
    const dt = Math.max(0, Math.min(0.1, (now - last) / 1000))
    last = now
    acc += dt
    // How long a frame takes here just now: long, when the game's own start is at work on the same thread.
    pace += (dt - pace) * 0.1
    if (!due && acc < (lively(f) ? light ? HALF : LIVELY : pace > 0.04 ? BUSY : IDLE)) return
    due = false
    const began = performance.now()
    on(acc)
    acc = 0
    draw()
    cost += performance.now() - began
    if (++pictures < JUDGED) return
    if (cost / pictures > TOO_SLOW) { if (light) say('leave'); else light = true }
    pictures = cost = 0
  }

  /** Whether the shader is ready, asked without waiting for it (`COMPLETION_STATUS_KHR`); a browser that cannot say gets a moment. */
  let beside: unknown = null
  let patience = 4
  const compiled = (): boolean => (beside ? [skin, flat].every(p => gl.getProgramParameter(p, 0x91B1)) : --patience < 0)

  // Made in short steps, so that a page it shares its thread with gets its turns in between. A step that says no is asked again.
  const steps: (() => boolean | void)[] = [
    () => {
      // `failIfMajorPerformanceCaveat` is the browser's own word for "no graphics chip, all on the processor".
      let c: WebGLRenderingContext | null = null
      try { c = canvas.getContext('webgl', { alpha: true, antialias: o.smooth, failIfMajorPerformanceCaveat: true }) as WebGLRenderingContext | null } catch { /* no WebGL to ask */ }
      if (!c || typeof requestAnimationFrame !== 'function') { over = true; say('no'); return }
      gl = c
      const info = gl.getExtension('WEBGL_debug_renderer_info')
      const wanted = say({ gpu: String((info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : null) ?? gl.getParameter(gl.RENDERER) ?? '') })
      if (wanted === false) { over = true; gl.getExtension('WEBGL_lose_context')?.loseContext(); return }
      canvas.addEventListener('webglcontextlost', () => { if (!over) say('gone') })
      beside = gl.getExtension('KHR_parallel_shader_compile')
      skin = program(gl, SKIN_VS, SKIN_FS, 'pnsbc')
      flat = program(gl, FLAT_VS, FLAT_FS, 'pc')
    },
    () => { hero.set(figure('hero').poses[0]!) },
    () => { figure(f.kind) },
    () => compiled(),
    () => {
      if (!gl.getProgramParameter(skin, gl.LINK_STATUS) || !gl.getProgramParameter(flat, gl.LINK_STATUS)) { say('gone'); return }
      const at = (p: WebGLProgram, name: string) => gl.getUniformLocation(p, name)
      place = { m: at(skin, 'm[0]'), u: at(skin, 'u'), r: at(skin, 'r'), k: at(skin, 'k'), i: at(skin, 'i'), e: at(skin, 'e') }
      loose = gl.createBuffer()!
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      load('hero')
      load(f.kind)
    },
    () => {
      last = performance.now()
      canvas.width = o.w
      canvas.height = o.h
      draw()
      raf = requestAnimationFrame(loop)
      say('up')
    }
  ]
  const nextStep = (): void => {
    const again = steps[0]!() === false
    if (over) return
    if (!again) steps.shift()
    if (steps.length) step = setTimeout(nextStep, again ? 40 : 0)
  }
  nextStep()

  return {
    press: () => input(() => press(f)),
    release: shoot => input(() => release(f, shoot)),
    size: (w, h) => {
      o.w = w; o.h = h
      if (over || !raf || (canvas.width === w && canvas.height === h)) return
      canvas.width = w; canvas.height = h
      draw()
    },
    stop: () => {
      over = true
      if (raf) cancelAnimationFrame(raf)
      clearTimeout(step)
      // The game's own context gets the memory back now, not when the collector comes by.
      gl?.getExtension('WEBGL_lose_context')?.loseContext()
    }
  }
}
