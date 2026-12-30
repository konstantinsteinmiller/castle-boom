import { GRAVITY } from './chunks'

/** A throw that leaves `from` and is at `to` after `t` seconds: its speed at the start. */
export const throwAt = (
  from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }, t: number, g = GRAVITY
): { x: number; y: number; z: number } => ({
  x: (to.x - from.x) / t,
  y: (to.y - from.y) / t + 0.5 * g * t,
  z: (to.z - from.z) / t
})

/** Seconds a ball needs over a distance: quick, but long enough to follow with the eye. */
export const flightTime = (distance: number, speed = 62): number => Math.min(2.2, Math.max(0.5, distance / speed))

/** How far the barrel tips up and turns for a throw (rad; yaw 0 looks along -z). */
export const barrelFor = (v: { x: number; y: number; z: number }): { yaw: number; pitch: number } => ({
  yaw: Math.atan2(-v.x, -v.z),
  pitch: Math.atan2(v.y, Math.hypot(v.x, v.z))
})
