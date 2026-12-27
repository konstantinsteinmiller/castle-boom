import type { Plugin } from 'vite'

export const appendFights: (file: string, rows: ReadonlyArray<object>) => void
export const fightsPlugin: (path?: string) => Plugin
