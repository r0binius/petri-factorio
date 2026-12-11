import type { Pt } from './geometry'

export type Kind = 'place' | 'transition'
export type PNode = { kind: Kind; x: number; y: number; label: string; icon?: string; tokens: number; color?: number }
export type Arc = { from: string; to: string; weight: number; points?: Pt[] }

export const PLACE_R = 24
export const TRANS = { w: 7, h: 26 } // half extents of the transition bar
export const shapeOf = (n: PNode) => (n.kind === 'place' ? { r: PLACE_R } : TRANS)
export const sizeOf = (n: PNode) => (n.kind === 'place' ? { width: PLACE_R * 2, height: PLACE_R * 2 } : { width: TRANS.w * 2, height: TRANS.h * 2 })
