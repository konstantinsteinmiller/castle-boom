import { Group, IcosahedronGeometry, Mesh, type Object3D } from 'three'
import { sceneQuality } from '../engine/quality'
import { Bursts, flights, noise, pieces, type Chunk } from './debris'
import { MagnetWave } from './magnetWave'
import type { Particles } from './particles'
import { scrapPiece } from './scrapWave'
import { Volley, scrapLump } from './volley'

/**
 * ─── The Lodestone Golem's field ─────────────────────────────────────────────
 *
 * The Magnet Master's field (`magnetWave.ts`), where the golem has it: the
 * lines that run into it while it pulls, the coil its slam sends out, and the
 * twisted pair of lines its scrap hangs on (`wave.tether`): from its core as
 * the field wakes, from its hand as the pieces gather, and behind each as it
 * flies. Where one lands or a magnet strikes the floor, iron and sandstone
 * splinter (`burst`).
 */

const STONE = ['#a08c70', '#85735b', '#b8a485', '#6d5f4d'] as const
/** Bent plates, cogs, nuts and pipes, and every third a lump of its own stone. */
const bit = (k: number, rnd: () => number): Chunk =>
  k % 3 === 0 ? [[new IcosahedronGeometry(0.42, 0).scale(1, 0.75, 0.85), STONE[(k / 3) % STONE.length]!]] : scrapPiece(2 + (Math.floor((k / 3) * 2) % 4), rnd)

/** Lumps of a barrage at once, and how fast one falls (m/s). */
const RAIN = 44
export const RAIN_V = 19

/** At once: a volley of five, or both magnets and the floor between them. */
const BURSTS = 6

export class GolemField {
  /** Its own, over its own room's floor. */
  readonly wave = new MagnetWave(false)
  readonly root = new Group()
  readonly bits: Bursts
  /** The scrap that comes down in its barrage. */
  readonly rain = new Volley(scrapLump(), RAIN)
  private readonly fx: Pick<Particles, 'emit'>
  /** Drawn once with nothing to see, so nothing is compiled in the fight. */
  private warm = 2

  constructor(fx: Pick<Particles, 'emit'>, readonly floor: number) {
    const low = sceneQuality() === 'low'
    this.root.add(this.wave.root)
    this.root.add(this.rain.root)
    this.wave.root.position.y = floor
    this.bits = new Bursts(pieces(flights(low ? 7 : 13, noise(83)), 47, bit), low, this.root, BURSTS)
    // (The wave's sparks are said over a floor at 0)
    this.fx = { emit: p => fx.emit({ ...p, y: p.y + floor }) }
  }

  /** A line from (ax, ay, az) to (bx, by, bz), in the world: said every tick while it holds. */
  tether(k: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, power = 1, arch = 0.5): void {
    this.wave.tether(k, ax, ay - this.floor, az, bx, by - this.floor, bz, power, arch)
  }

  /** A lump falls onto (x, z), there in `t` s, a little from the side. */
  drop(x: number, z: number, t: number, size: number): void {
    const a = x * 5.1 + z * 3.3
    const [dx, dz] = [Math.sin(a) * 0.16, Math.cos(a) * 0.16]
    const l = Math.hypot(dx, 1, dz)
    const long = RAIN_V * t
    this.rain.launch(x - (dx / l) * long, this.floor + 0.2 + long / l, z - (dz / l) * long, dx / l, -1 / l, dz / l, long, RAIN_V, size)
  }

  burst(x: number, y: number, z: number, size: number): void {
    this.bits.burst(x, y, z, size, this.floor)
  }

  /** Everything gone, at once. */
  clear(): void {
    this.wave.halt()
    this.rain.clear()
  }

  update(dt: number): void {
    this.wave.update(dt, this.fx)
    this.bits.update(dt)
    this.rain.update(dt)
    if (this.warm > 0) this.warmUp(--this.warm > 0)
  }

  private hidden: Object3D[] = []
  private warmUp(on: boolean): void {
    if (on) {
      this.root.traverse((o) => { if (!o.visible) this.hidden.push(o) })
      for (const o of this.hidden) o.visible = true
      return
    }
    // (What the fight has shown since stays: it says so itself every tick)
    for (const o of this.hidden) o.visible = false
    this.hidden = []
  }

  dispose(): void {
    this.root.removeFromParent()
    this.root.traverse((o) => { (o as Mesh).geometry?.dispose() })
  }
}
