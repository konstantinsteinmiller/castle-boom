import type { Ctx } from '../ctx'
import { FROST_HALF, FROST_RANGE, FROST_T } from '../../sim/miniBoss/icebreakerBrute'

/** A danger mark on the floor as the bot dodges it: a circle that is live until `t` reaches `dur`. */
export interface Marker { mesh: { position: { x: number; y: number; z: number } }; t: number; dur: number; r: number; active: boolean; fade: number }

/** What `FloorMarkers` keeps of a mark (its shape lives in the tell's uniforms). */
interface Mark {
  tell: { mesh: { position: { x: number; y: number; z: number }; rotation: { y: number } }; u: { uShape: { value: number[] }; uForm: { value: number } } }
  t: number; dur: number; active: boolean; fade: number
}

/** The marks that are up now. A lane is the circle round its point nearest to Flux. */
export const marksOf = (c: Ctx): Marker[] => {
  const pool = (c.m as unknown as { markers?: { pool: Mark[] } }).markers?.pool ?? []
  return pool.filter(k => k.active).map((k): Marker => {
    const { mesh, u } = k.tell
    const at = mesh.position
    const [a, b] = u.uShape.value as [number, number]
    const o = { t: k.t, dur: k.dur, active: true, fade: k.fade }
    if (u.uForm.value !== 2) return { ...o, r: a, mesh: { position: at } }
    const sx = Math.sin(mesh.rotation.y)
    const sz = Math.cos(mesh.rotation.y)
    const s = Math.min(a, Math.max(0, (c.p.x - at.x) * sx + (c.p.z - at.z) * sz))
    return { ...o, r: b, mesh: { position: { x: at.x + sx * s, y: at.y, z: at.z + sz * s } } }
  }).concat(frostOf(c))
}

/** The Ice Golems' breath: the circle that fills their cone at Flux's distance. */
const frostOf = (c: Ctx): Marker[] => {
  const out: Marker[] = []
  for (const e of c.m.enemies) {
    if (!e.iceFoe || e.attack !== 'breath' || (e.state !== 'tele' && e.state !== 'act')) continue
    const d = Math.min(FROST_RANGE, Math.max(1, Math.hypot(c.p.x - e.x, c.p.z - e.z)))
    const left = e.state === 'tele' ? e.teleDur - e.st : 0
    out.push({
      mesh: { position: { x: e.x + Math.sin(e.yaw) * d, y: e.floor ?? 0, z: e.z + Math.cos(e.yaw) * d } },
      t: 0, dur: left + FROST_T, r: d * Math.tan(FROST_HALF) + 0.3, active: true, fade: 0
    })
  }
  return out
}
