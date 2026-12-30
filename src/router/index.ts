import { createRouter, createWebHashHistory, createMemoryHistory, type RouteRecordRaw } from 'vue-router'

const routes: RouteRecordRaw[] = [
  { path: '/', name: 'main', component: () => import('@/views/GameScene.vue') },
  { path: '/:pathMatch(.*)*', redirect: '/' }
]

// ─── History mode ───────────────────────────────────────────────────────────
//
// MEMORY history on the Playgama build, hash history everywhere else.
//
// That archive is also the YouTube Playables submission, and Playables serves
// the game from a URL whose shape is not ours — something like
// `e2e.playables.usercontent.goog/<id>/…`. A history mode that READS the
// address bar to decide the initial route is therefore reading someone else's
// URL: it can resolve to a route that does not exist and render nothing, with
// the SDK contract fully satisfied. That is not hypothetical — it is how a
// 2026-09 submission failed while every MUST and SHOULD in YouTube's own test
// suite passed, which is the worst possible failure shape because no automated
// check reports it.
//
// Memory history never touches the address bar at all: the initial route is
// always `/`, which is what this app wants anyway. Nothing calls `useRouter`,
// `useRoute` or `router.push`, and there is not a single `<RouterLink>`: the
// router exists to mount one component.
//
// Hash history is KEPT elsewhere: the other portals ship and work on it. This
// is a fix for a measured Playables failure, not a blanket change.
const router = createRouter({
  // GameSnacks too: a partner's frame serves the game from a URL that is not
  // ours, and nothing in a release navigates.
  history: import.meta.env.VITE_APP_PLAYGAMA === 'true' || import.meta.env.VITE_APP_GAMESNACKS === 'true'
    ? createMemoryHistory()
    : createWebHashHistory(import.meta.env.BASE_URL),
  routes
})

export default router
