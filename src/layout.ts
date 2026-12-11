import ELK, { type ElkExtendedEdge } from 'elkjs/lib/elk.bundled.js'
import type { Pt } from './geometry'
import { sizeOf, type Arc, type PNode } from './model'

const elk = new ELK()

/** Layered left-to-right layout with orthogonal routing; returns node centres and arc polylines. */
export async function layout(nodes: Map<string, PNode>, arcs: Map<string, Arc>) {
  const g = await elk.layout({
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'RIGHT',
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.spacing.nodeNode': '50',
      'elk.layered.spacing.nodeNodeBetweenLayers': '110',
      'elk.spacing.edgeEdge': '14',
      'elk.layered.spacing.edgeEdgeBetweenLayers': '14',
    },
    children: [...nodes].map(([id, n]) => ({
      id, ...sizeOf(n),
      // The label sits under the node; give ELK its size so arcs and neighbours keep clear of it.
      labels: n.label ? [{ text: n.label, width: n.label.length * 7.5, height: 20 }] : [],
      layoutOptions: { 'elk.nodeLabels.placement': 'OUTSIDE V_BOTTOM H_CENTER' },
    })),
    edges: [...arcs].filter(([, a]) => nodes.has(a.from) && nodes.has(a.to))
      .map(([id, a]) => ({ id, sources: [a.from], targets: [a.to] })),
  })
  const pos = new Map<string, Pt>(g.children!.map(c => [c.id, { x: c.x! + c.width! / 2, y: c.y! + c.height! / 2 }]))
  const routes = new Map<string, Pt[]>((g.edges as ElkExtendedEdge[]).map(e => {
    const s = e.sections![0]
    return [e.id, [s.startPoint, ...(s.bendPoints ?? []), s.endPoint]]
  }))
  return { pos, routes }
}
