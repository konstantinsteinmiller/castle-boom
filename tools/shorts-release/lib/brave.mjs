/**
 * The user's own Brave (or Chrome) with remote debugging switched on at
 * brave://inspect/#remote-debugging. The new-style switch serves no
 * /json/version: only the browser WebSocket named in the profile's
 * DevToolsActivePort file works.
 */
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

export const browserEndpoint = () => {
  const local = process.env.LOCALAPPDATA ?? resolve(process.env.HOME ?? '', 'AppData/Local')
  const profiles = [
    process.env.BROWSER_USER_DATA,
    resolve(local, 'BraveSoftware/Brave-Browser/User Data'),
    resolve(local, 'Google/Chrome/User Data')
  ].filter(Boolean)
  for (const dir of profiles) {
    const f = resolve(dir, 'DevToolsActivePort')
    if (!existsSync(f)) continue
    const [port, path] = readFileSync(f, 'utf8').split(/\r?\n/)
    if (port && path) return `ws://127.0.0.1:${port.trim()}${path.trim()}`
  }
  throw new Error('no DevToolsActivePort: switch on remote debugging at brave://inspect/#remote-debugging')
}
