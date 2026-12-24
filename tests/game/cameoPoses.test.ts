// The Master cameos' hands (`models/cameoPoses.ts`), on the sculpts the game
// shows: round the lever's bar all through the haul, and never inside the head
// while it waves and scratches (owner, 2026-12-23: the hand clipped into it).
import { readFileSync } from 'node:fs'
import { Matrix4, Vector3, type BufferAttribute } from 'three'
import { describe, expect, it } from 'vitest'
import { MASTER_LEVER, leverTip } from '@/game/world/cameoSpots'
import { buildSculptedRig, parseSculpt } from '@/game/models/sculpted'
import { MASTER_BONES } from '@/game/models/masterBones'
import { PoseEase, poseLever, poseMasterScratch, posePanic, type CameoMaster } from '@/game/models/cameoPoses'
import { BOSSES } from '@/game/data/bosses'
import type { Rig } from '@/game/models/kit'

const read = (path: string) => {
  const f = readFileSync(path)
  return parseSculpt(f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) as ArrayBuffer)
}
const DATA = { blazeMaster: read('src/assets/models/lite/blaze-master.bin'), frostMaster: read('src/assets/models/lite/frost-master.bin') }
const boneIx = (n: string) => MASTER_BONES.findIndex(b => b[0] === n)

/** The head's triangles and the working forearm's vertices, each in its own bone's frame. */
const split = (id: CameoMaster) => {
  const d = DATA[id]
  const { position: p, skinIndex: s } = d.body.attributes as Record<string, BufferAttribute>
  const at = (n: string) => new Vector3(...d.bones.find(b => b[0] === n)!.slice(1) as [number, number, number])
  const v = (i: number, o: Vector3) => new Vector3().fromBufferAttribute(p!, i).sub(o)
  const h = at('head')
  const e = at('elbowL')
  const head: Vector3[][] = []
  const ix = d.body.index!.array
  for (let k = 0; k < ix.length; k += 3) if (s!.getX(ix[k]!) === boneIx('head')) head.push([v(ix[k]!, h), v(ix[k + 1]!, h), v(ix[k + 2]!, h)])
  const hand: Vector3[] = []
  for (let i = 0; i < p!.count; i++) if (s!.getX(i) === boneIx('elbowL')) hand.push(v(i, e))
  return { head, hand }
}
const PARTS = { blazeMaster: split('blazeMaster'), frostMaster: split('frostMaster') }
/** Its middle, from the head bone: the shell is seen whole from here. */
const MID = new Vector3(0, 0.17, 0)

/** How deep the hand is in the head (rig units; negative: how far off its nearest point is). */
const depth = (rig: Rig, id: CameoMaster): number => {
  rig.root.updateMatrixWorld(true)
  const m = new Matrix4().copy(rig.bones.head!.matrixWorld).invert().multiply(rig.bones.elbowL!.matrixWorld)
  let worst = -Infinity
  const w = new Vector3()
  const [e1, e2, q, r, c] = [0, 0, 0, 0, 0].map(() => new Vector3()) as [Vector3, Vector3, Vector3, Vector3, Vector3]
  for (const v of PARTS[id].hand) {
    w.copy(v).applyMatrix4(m).sub(MID)
    const l = w.length()
    if (l > 0.55) continue
    w.divideScalar(l)
    let shell = 0
    for (const [a, b, d] of PARTS[id].head as Array<[Vector3, Vector3, Vector3]>) {
      e1.subVectors(b, a); e2.subVectors(d, a); q.crossVectors(w, e2)
      const det = e1.dot(q)
      if (Math.abs(det) < 1e-9) continue
      r.subVectors(MID, a)
      const u = r.dot(q) / det
      if (u < 0 || u > 1) continue
      c.crossVectors(r, e1)
      const t = w.dot(c) / det
      if (t < 0 || u + t > 1) continue
      shell = Math.max(shell, e2.dot(c) / det)
    }
    worst = Math.max(worst, shell - l)
  }
  return worst
}

describe.each(['blazeMaster', 'frostMaster'] as const)('%s in his cameo', (id) => {
  const rig = buildSculptedRig(DATA[id])

  it('holds the bar all through the haul', () => {
    const grip = id === 'blazeMaster' ? new Vector3(0.03, -0.3, 0) : new Vector3(0, -0.31, -0.09)
    const s = BOSSES[id].scale
    for (let k = 0; k <= 1; k += 0.1) {
      expect(poseLever(rig, id, k), `out of reach at ${k.toFixed(1)}`).toBeLessThan(0.004)
      rig.root.updateMatrixWorld(true)
      const at = grip.clone().applyMatrix4(rig.bones.elbowL!.matrixWorld).multiplyScalar(s)
      const [y, z] = leverTip(k)
      expect(at.distanceTo(new Vector3(-MASTER_LEVER.side, y, z))).toBeLessThan(0.01)
      // Palm down over it.
      const palm = (id === 'blazeMaster' ? new Vector3(1, 0, 0) : new Vector3(0, 0, -1)).transformDirection(rig.bones.elbowL!.matrixWorld)
      expect(palm.y, `palm at ${k.toFixed(1)}`).toBeLessThan(-0.6)
    }
  })

  it('waves beside his head, never through it', () => {
    let worst = -Infinity
    for (let t = 3; t < 3.5; t += 0.05) { posePanic(rig, id, t); worst = Math.max(worst, depth(rig, id)) }
    expect(worst).toBeLessThan(-0.02)
  })

  it('scratches the helmet: on its shell, not in it', () => {
    let worst = -Infinity
    for (let t = 4.5; t < 5; t += 0.05) { poseMasterScratch(rig, id, t); worst = Math.max(worst, depth(rig, id)) }
    if (process.env.SHOW) console.log(id, 'scratch depth', worst.toFixed(3))
    expect(worst).toBeLessThan(0.012)
    expect(worst).toBeGreaterThan(-0.05)
  })

  it('and stays out of it on the way from one to the next', () => {
    const e = new PoseEase()
    const go = (from: () => void, to: (t: number) => void, secs: number, what: string) => {
      from()
      e.cut(rig, secs)
      for (let t = 0; t < secs; t += 1 / 60) {
        to(t)
        e.ease(rig, 1 / 60)
        expect(depth(rig, id), `${what} at ${t.toFixed(2)}`).toBeLessThan(0.012)
      }
    }
    go(() => poseLever(rig, id, 0), t => posePanic(rig, id, 3 + t), 0.22, 'lever to wave')
    go(() => posePanic(rig, id, 4.5), t => poseMasterScratch(rig, id, 4.5 + t, t), 0.3, 'wave to scratch')
  })
})
