// Runs in the page: where Flux can stand to see a room's machines. (A room's
// middle may be a pit: there the camera ends up outside the level.)
export const SPOTS = () => {
  window.__spots = (boss) => {
    const m = window.__trailer.m()
    if (boss) { const r = m.bossRoom; return [[(r.x0 + r.w / 2) * 3 + 6, (r.z0 + r.h / 2) * 3 + 6]] }
    const out = []
    const seen = new Set()
    for (const e of m.enemies) {
      if (e.boss || e.challenge || e.state === 'dead' || e.y > 0.6 || seen.has(e.room)) continue
      seen.add(e.room)
      out.push([e.x + 0.6, e.z + 0.6])
      if (out.length >= 6) break
    }
    return out
  }
}
