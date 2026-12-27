/** Stands in for `hdFiles.ts` in a build without VITE_APP_HD_BOSSES=true
 *  (vite.config.ts): the bosses as drawn in code, none of the model files. */
export const SCULPTS: Partial<Record<string, string>> = {}
export const LITE_SCULPTS: Partial<Record<string, string>> = {}
export const HOLO_SCULPTS: Partial<Record<string, string>> = {}
export const SMALL_SCULPTS: Partial<Record<string, string>> = {}
export const FACES: Partial<Record<string, string>> = {}
export const FIGURE_SCULPTS: Partial<Record<string, string>> = {}
export const LITE_FIGURES: Partial<Record<string, string>> = {}
export const FIGURE_FACES: Partial<Record<string, string>> = {}
export const byBoss = (list: Record<string, string>): Record<string, string> => list
