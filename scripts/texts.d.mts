export type Found = { from: number; to: number; key: string; parts: [number, number][]; kind: 'js' | 'text' | 'quoted' | 'bare' | 'hand' }
export const wanted: (file: string) => boolean
export const texts: (code: string, file: string) => Found[]
export const wrap: (code: string, file: string, known: Set<string>, from: string) => string | null
