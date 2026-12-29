import { BufferAttribute, Color, CylinderGeometry, Group, Matrix4, Mesh, MeshBasicMaterial, type BufferGeometry, type Vector3 } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { makeFlameBank } from '../../fx/flameCone'
import { bbox, plate, topDisc, torus, xform, paint, paintBy, merge } from '../kit'
import { toonVC, outlineMat } from '../toon'
import { PAL } from '../palette'
import type { Particles, ParticleSpec } from '../../fx/particles'
import type { Theme } from '../../world/themes'

/**
 * ─── Stage vents: the nozzle and its jet ─────────────────────────────────────
 *
 * A vent (`Terrain.vents`, driven by `sim/stages/vents.ts`) is a nozzle in a
 * wall — a jet across the cell in front of it — or a grate in the floor — a
 * column over its own cell. Built in a local frame whose +Z is the jet's
 * way (a floor vent's is +Y), then turned onto it by the sim.
 *
 * All vents of a room are one bank (`buildVents`): one toon mesh plus its
 * outline, one mesh of lamps (the telegraph: each lamp's own colour) and one
 * of fire (each jet's own power and length), which the sim sets each frame,
 * so nothing is created while it runs. The look (`VentLook`) carries every
 * colour, so a frost thrower is the same nozzle with other colours.
 */

/** A vent's colours: the jet's three layers (outer to core), the lamp at
 *  rest, warning and roaring, and the motes it spits. */
export interface VentLook {
  jet: readonly [string, string, string]
  lampIdle: string
  lampWarn: string
  lampHot: string
  mote: string
}

export const FIRE_LOOK: VentLook = {
  jet: ['#ff5a1f', '#ffa23a', '#fff27a'],
  lampIdle: '#6a3414', lampWarn: '#ffb04a', lampHot: '#fff3c4', mote: '#ffb04a'
}

/** A wall jet's length and a floor column's height (m). */
export const JET_LEN = 3.1
export const COLUMN_H = 3.2

const assemble = (parts: BufferGeometry[]): Group => {
  const g = new Group()
  const geo = merge(parts)
  g.add(new Mesh(geo, toonVC()))
  const o = new Mesh(geo, outlineMat(0.025))
  o.renderOrder = -1
  g.add(o)
  return g
}

/** Where a vent stands: a wall vent's mouth on its wall, a floor vent's grate
 *  centre; jetting along the unit (dx, dz), or straight up when both are 0. */
export interface VentAt { x: number; y: number; z: number; dx: number; dz: number }

export interface VentMesh {
  /** The mouth's lamp (dim, pulsing, white-hot). */
  lamp(c: Color): void
  /** The jet's fire: `power` 0 is out; its length and width, 1 = full. */
  fire(power: number, long?: number, wide?: number): void
  /** Spit `n` motes out of the mouth along the jet (the pooled particles,
   *  one scratch spec). */
  spit(n: number, speed: number): void
}

/** A room's vents, drawn together. */
export interface VentBank {
  root: Group
  vents: VentMesh[]
  /** The mission clock, for the fire. */
  tick(time: number): void
}

/** A wall jet's fire starts this far off its wall (m). */
const MOUTH = 0.7
const _m = new Matrix4()

/** One vent's body and lamp, and its two fire cones: the full flame, and a
 *  hotter, shorter core inside it. Its own frame: +z (a floor vent: +y) is the jet's way. */
const ventParts = (theme: Theme, wall: boolean): { toon: BufferGeometry[]; lamp: BufferGeometry; fire: BufferGeometry[] } => {
  const stripes = (px: number, py: number) => (Math.floor((px + py) * 3) & 1 ? theme.hazard : theme.crateTrim)
  const toon: BufferGeometry[] = []
  let lamp: BufferGeometry
  if (wall) {
    // A block on the wall, a striped collar, a stubby nozzle out of it.
    toon.push(xform(paint(bbox(1.1, 1.3, 0.4, 0.1), theme.pilaster), [0, 0, 0.2]))
    for (let n = 0; n < 6; n++) toon.push(plate(0.2, 0.24, 0.46, n & 1 ? theme.hazard : theme.crateTrim, [(n - 2.5) * 0.2, -0.66, 0.25], `yYZ${n ? '' : 'x'}${n < 5 ? '' : 'X'}`))
    toon.push(xform(paint(topDisc(0.24, 0.4, 10, 0.06), PAL.gunmetal), [0, 0, 0.35], [Math.PI / 2, 0, 0]))
    lamp = xform(torus(0.2, 0.05, 4, 14), [0, 0, 0.76])
  } else {
    // A round grate flush with the floor, a striped rim, the nozzle ring.
    toon.push(xform(paint(topDisc(1.0, 0.1, 18, 0.04), PAL.gunmetal), [0, -0.02, 0]))
    toon.push(paintBy(xform(torus(1.02, 0.08, 4, 28), [0, 0.07, 0], [Math.PI / 2, 0, 0]), (px, _py, pz) => stripes(Math.atan2(pz, px) * 1.2, 0)))
    for (let n = 0; n < 4; n++) {
      toon.push(plate(1.7, 0.05, 0.1, theme.crateTrim, [0, 0.09, -0.6 + n * 0.4], 'xXYzZ'))
    }
    lamp = xform(torus(0.3, 0.06, 4, 16), [0, 0.12, 0], [Math.PI / 2, 0, 0])
  }
  const len = wall ? JET_LEN : COLUMN_H
  // Open cylinders WITH their UVs (v: mouth → tip).
  const sizes = wall ? [[0.3, 1.05, 1], [0.16, 0.5, 0.62]] : [[0.5, 1.2, 1], [0.26, 0.55, 0.62]]
  const fire = sizes.map(([r0, r1, l]) => {
    const h = len * l!
    const g = new CylinderGeometry(r1!, r0!, h, 20, 6, true).translate(0, h / 2, 0)
    return wall ? g.rotateX(Math.PI / 2).translate(0, 0, MOUTH) : g
  })
  return { toon, lamp: paint(lamp, '#ffffff'), fire }
}

/** One more fire cone's attributes for `makeFlameBank`. */
const flame = (g: BufferGeometry, k: number, layer: number, v: VentAt): BufferGeometry => {
  const n = g.getAttribute('position').count
  const wall = v.dx !== 0 || v.dz !== 0
  const fill = (name: string, x: number, y: number, z: number): void => {
    const a = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) a.set([x, y, z], i * 3)
    g.setAttribute(name, new BufferAttribute(a, 3))
  }
  fill('aRoot', v.x + v.dx * MOUTH, v.y, v.z + v.dz * MOUTH)
  fill('aAxis', v.dx, wall ? 0 : 1, v.dz)
  fill('aFlame', k, layer, ((k * 2 + layer) * 7.31) % 50)
  return g
}

/** The vents of one room in four draws (body, ink, lamps, fire), however many
 *  they are (owner, 2026-12-29: the Blaze Master's room drew each by itself,
 *  three to five draws a vent). At most `BANK_MOST` of them. */
export const buildVents = (theme: Theme, look: VentLook, fx: Particles, at: readonly VentAt[]): VentBank => {
  const toon: BufferGeometry[] = []
  const lamps: BufferGeometry[] = []
  const fires: BufferGeometry[] = []
  const lampAt: number[] = [0]
  at.forEach((v, k) => {
    const wall = v.dx !== 0 || v.dz !== 0
    const p = ventParts(theme, wall)
    _m.makeRotationY(wall ? Math.atan2(v.dx, v.dz) : 0).setPosition(v.x, v.y, v.z)
    for (const g of p.toon) toon.push(g.applyMatrix4(_m))
    lamps.push(p.lamp.applyMatrix4(_m))
    lampAt.push(lampAt[k]! + p.lamp.getAttribute('position').count)
    p.fire.forEach((g, layer) => fires.push(flame(g.applyMatrix4(_m), k, layer, v)))
  })
  const root = assemble(toon)
  // (Hidden far off on a weak device like any small prop, though its vents
  // stand all over the room: `mission.ts` `roomSmall`)
  root.userData.small = true
  root.userData.vents = at
  const lampGeo = merge(lamps)
  const tint = lampGeo.getAttribute('color') as BufferAttribute
  root.add(new Mesh(lampGeo, new MeshBasicMaterial({ vertexColors: true, toneMapped: false })))
  const fireMat = makeFlameBank(look.jet)
  const burn = fireMat.uniforms.uBurn!.value as Vector3[]
  const jets = new Mesh(mergeGeometries(fires)!, fireMat)
  jets.renderOrder = 5
  jets.visible = false
  root.add(jets)
  // Motes: world-space velocities along the jet, through one scratch spec.
  const mote = new Color(look.mote)
  const spec: ParticleSpec = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, color: mote, size: 0.45, sizeEnd: 0.08, life: 0.35, gravity: 0, drag: 0.5 }
  const vents = at.map(({ x, y, z, dx, dz }, k): VentMesh => {
    const wall = dx !== 0 || dz !== 0
    let lit: Color | null = null
    const lamp = (c: Color): void => {
      if (c === lit) return
      lit = c
      for (let i = lampAt[k]!; i < lampAt[k + 1]!; i++) tint.setXYZ(i, c.r, c.g, c.b)
      tint.needsUpdate = true
    }
    lamp(new Color(look.lampIdle))
    const ox = x + dx * 0.75
    const oz = z + dz * 0.75
    const oy = wall ? y : y + 0.2
    return {
      lamp,
      fire(power, long = 1, wide = 1) {
        burn[k]!.set(power, long, wide)
      },
      spit(n, speed) {
        for (let q = 0; q < n; q++) {
          const a = (Math.random() - 0.5) * 0.9
          const b = (Math.random() - 0.5) * 0.9
          spec.x = ox
          spec.y = oy
          spec.z = oz
          if (wall) {
            spec.vx = dx * speed - dz * a * speed * 0.3
            spec.vz = dz * speed + dx * a * speed * 0.3
            spec.vy = b * speed * 0.3
          } else {
            spec.vx = a * speed * 0.3
            spec.vz = b * speed * 0.3
            spec.vy = speed
          }
          spec.size = 0.35 + Math.random() * 0.3
          fx.emit(spec)
        }
      }
    }
  })
  return {
    root,
    vents,
    tick(time) {
      fireMat.uniforms.uTime!.value = time
      jets.visible = burn.some(b => b.x >= 0.01)
    }
  }
}
