/**
 * The loading mini-game's pure rules: who comes when, how tough it is, what a shot does; and the input. No canvas, no storage.
 */
export const FOES = ['keep', 'mage', 'cannoneer', 'king'] as const
export type Foe = (typeof FOES)[number]
const HP = [4, 5, 6, 9]

/** The nth foe (0-based): the table in order, then again, tougher each round. */
export const foeAt = (n: number): { kind: Foe, hp: number } => {
  const i = n % FOES.length
  return { kind: FOES[i]!, hp: Math.round(HP[i]! * (1 + Math.floor(n / FOES.length) * 0.6)) }
}

/** Held so long (s), a shot is a charged one; it does so much. */
export const CHARGE = 0.45
export const CHARGED = 3
/** Left alone for so long (s) the gunner plays by himself. */
export const AUTO = 3

/**
 * A press anywhere in the window (a mouse button, a finger, a key) and its release, heard in the capture phase, so that nothing on the page
 * can swallow them. One of them holds the charge at a time, only its release fires; a cancel (the browser took the touch, the window lost
 * the focus) drops it: `up(false)`. Nothing outside `place` is prevented, so a loader's buttons still get their clicks; while a charge is
 * held a drag, a selection, a long-press menu, a scroll cannot take it away. Returns its own removal.
 */
export const bindInput = (win: Window, place: () => HTMLElement, down: () => void, up: (shoot: boolean) => void): (() => void) => {
  let who: number | string | null = null
  const press = (id: number | string): void => { if (who === null) { who = id; down() } }
  const release = (id: number | string | null, shoot: boolean): void => { if (who !== null && who === id) { who = null; up(shoot) } }
  const hold = (e: Event): void => { if (who !== null) e.preventDefault() }
  const heard: [string, (e: never) => void][] = [
    ['pointerdown', (e: PointerEvent) => {
      if (e.button > 0) return
      if (e.target instanceof Node && place().contains(e.target)) e.preventDefault()
      press(e.pointerId)
    }],
    ['pointerup', (e: PointerEvent) => release(e.pointerId, true)],
    ['pointercancel', (e: PointerEvent) => release(e.pointerId, false)],
    ['keydown', (e: KeyboardEvent) => { if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) press('k') }],
    ['keyup', () => release('k', true)],
    ['blur', () => release(who, false)],
    ['touchmove', hold], ['dragstart', hold], ['selectstart', hold], ['contextmenu', hold]
  ]
  const how = { capture: true, passive: false }
  for (const [n, f] of heard) win.addEventListener(n, f as EventListener, how)
  return () => { for (const [n, f] of heard) win.removeEventListener(n, f as EventListener, how) }
}
