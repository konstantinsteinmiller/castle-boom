// pnpm build:trace — the game with timers in it, into dist-trace/. Never uploaded.
import { spawnSync } from 'node:child_process'
const r = spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--mode', 'itch', '--base=./', '--outDir=dist-trace', '--emptyOutDir', '--sourcemap'], {
  stdio: 'inherit',
  // (No board to fetch, no analytics: nothing leaves the machine)
  env: { ...process.env, PERF_TRACE: '1', VITE_LEADERBOARD_URL: '' }
})
process.exit(r.status ?? 1)
