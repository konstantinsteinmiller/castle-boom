import type { Plugin } from 'vite'

export const perfTracePlugin: () => Plugin
export const readNames: (dir: string) => Record<string, string>
