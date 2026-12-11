import type { Pt } from './geometry'
import type * as Y from 'yjs'

export type Kind = 'place' | 'transition'
export type PNode = { kind: Kind; x: number; y: number; label: string; icon?: string; tokens: number; color?: number }
export type Arc = { from: string; to: string; weight: number; points?: Pt[] }

export const PLACE_R = 24
export const TRANS = { w: 7, h: 26 } // half extents of the transition bar
export const shapeOf = (n: PNode) => (n.kind === 'place' ? { r: PLACE_R } : TRANS)
export const sizeOf = (n: PNode) => (n.kind === 'place' ? { width: PLACE_R * 2, height: PLACE_R * 2 } : { width: TRANS.w * 2, height: TRANS.h * 2 })

// --- edits on the shared maps (no DOM, so they can be tested) ---------------
type Nodes = Y.Map<PNode>
type Arcs = Y.Map<Arc>

export function addNode(nodes: Nodes, kind: Kind, p: Pt) {
  const nid = crypto.randomUUID()
  // Places take colours round-robin so neighbouring item flows rarely share one.
  const color = [...nodes.values()].filter(n => n.kind === 'place').length
  nodes.set(nid, { kind, x: Math.round(p.x), y: Math.round(p.y), label: '', tokens: 0, ...(kind === 'place' && { color }) })
  return nid
}

/** Returns the new or already existing arc's id; undefined if the ends cannot be joined. */
export function addArc(nodes: Nodes, arcs: Arcs, from: string, to: string) {
  const a = nodes.get(from), b = nodes.get(to)
  if (!a || !b || a.kind === b.kind) return // Petri nets only connect place <-> transition
  for (const [aid, arc] of arcs) if (arc.from === from && arc.to === to) return aid
  const aid = crypto.randomUUID()
  arcs.set(aid, { from, to, weight: 1 })
  return aid
}

export function moveNode(nodes: Nodes, arcs: Arcs, nid: string, p: Pt) {
  const n = nodes.get(nid)
  if (!n) return // deleted by someone else mid-drag: do not bring back a half node
  nodes.doc!.transact(() => {
    nodes.set(nid, { ...n, x: Math.round(p.x), y: Math.round(p.y) })
    // A routed arc no longer fits once an end moves: fall back to a straight line until the next auto-layout.
    for (const [aid, a] of arcs) if (a.points && (a.from === nid || a.to === nid)) arcs.set(aid, { ...a, points: undefined })
  })
}

export function remove(nodes: Nodes, arcs: Arcs, sel: string) {
  nodes.doc!.transact(() => {
    if (nodes.has(sel)) {
      nodes.delete(sel)
      for (const [aid, a] of arcs) if (a.from === sel || a.to === sel) arcs.delete(aid)
    } else arcs.delete(sel)
  })
}

// --- import: a backup file is untrusted, keep only well-formed entries ------
const count = (v: unknown, min: number) => Math.max(min, Math.floor(Number(v)) || min)

export function cleanNode(v: any): PNode | undefined {
  if ((v?.kind !== 'place' && v?.kind !== 'transition') || !Number.isFinite(v.x) || !Number.isFinite(v.y)) return
  return {
    kind: v.kind, x: v.x, y: v.y, label: String(v.label ?? ''), tokens: count(v.tokens, 0),
    ...(typeof v.icon === 'string' && { icon: v.icon }), ...(Number.isInteger(v.color) && { color: v.color }),
  }
}

export function cleanArc(v: any): Arc | undefined {
  if (typeof v?.from !== 'string' || typeof v?.to !== 'string') return
  const points = Array.isArray(v.points) && v.points.every((p: any) => Number.isFinite(p?.x) && Number.isFinite(p?.y))
    ? v.points.map((p: Pt) => ({ x: p.x, y: p.y })) : undefined
  return { from: v.from, to: v.to, weight: count(v.weight, 1), ...(points && { points }) }
}
