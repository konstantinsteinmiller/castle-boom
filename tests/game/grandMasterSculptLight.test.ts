// @vitest-environment jsdom
// Every fight test of the Grand Master once more, on the sculpted light body.
process.env.GM_SCULPT = 'lite/'
await import('./grandMaster.test')
