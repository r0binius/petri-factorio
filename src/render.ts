import { entry, hopPath, segments, type Pt, type Seg } from './geometry'
import { PLACE_R, TRANS, shapeOf, type Arc, type PNode } from './model'

const NS = 'http://www.w3.org/2000/svg'
// Ids and values come from other peers: never put them into HTML unescaped.
const attr = (s: string) => s.replace(/[&"<]/g, c => `&#${c.charCodeAt(0)};`)
// Distinct, colour-blind-friendlier set; an arc takes the colour of its place, so one item = one colour.
export const PALETTE = ['#e6194b', '#3cb44b', '#4363d8', '#f58231', '#911eb4', '#0fa3b1', '#f032e6', '#9a6324']
const colorOf = (id: string, n: PNode) => PALETTE[(n.color ?? [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)) % PALETTE.length]

export const markers = () =>
  PALETTE.map((c, i) => `<marker id="m${i}" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="12" markerHeight="12" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0,0L10,5L0,10z" fill="${c}"/></marker>`).join('')


/** Arc polylines, clipped to the node borders. */
function route(a: Arc, from: PNode, to: PNode): Pt[] {
  const pts = a.points?.length ? a.points.map(p => ({ ...p })) : [{ x: from.x, y: from.y }, { x: to.x, y: to.y }]
  const n = pts.length
  pts[0] = entry(pts[1], pts[0], from, shapeOf(from))
  pts[n - 1] = entry(pts[n - 2], pts[n - 1], to, shapeOf(to))
  return pts
}

export function renderArcs(layer: SVGGElement, nodes: Map<string, PNode>, arcs: Map<string, Arc>, selected?: string) {
  const drawn: Seg[] = []
  let html = ''
  for (const [id, a] of [...arcs].sort(([x], [y]) => (x < y ? -1 : 1))) {
    const from = nodes.get(a.from), to = nodes.get(a.to)
    if (!from || !to) continue
    const pts = route(a, from, to)
    const d = hopPath(pts, drawn)
    drawn.push(...segments(pts))
    const color = from.kind === 'place' ? colorOf(a.from, from) : colorOf(a.to, to)
    const mid = pts[Math.floor((pts.length - 1) / 2)], mid2 = pts[Math.floor((pts.length - 1) / 2) + 1]
    const steep = Math.abs(mid2.y - mid.y) > Math.abs(mid2.x - mid.x) // put the weight beside, not on, a vertical line
    html += `<g class="arc${id === selected ? ' sel' : ''}" data-arc="${attr(id)}">
      <path class="hit" d="${d}"/>
      <path d="${d}" stroke="${color}" marker-end="url(#m${PALETTE.indexOf(color)})"/>
      <text x="${(mid.x + mid2.x) / 2 + (steep ? 9 : 0)}" y="${(mid.y + mid2.y) / 2 + (steep ? 4 : -6)}" text-anchor="${steep ? 'start' : 'middle'}" fill="${color}">${Number(a.weight)}</text>
    </g>`
  }
  layer.innerHTML = html
}

// Classic notation: up to 5 tokens as dots, more as a number; next to an icon only a badge fits.
const DOTS: Pt[][] = [[], [{ x: 0, y: 0 }], [{ x: -7, y: 0 }, { x: 7, y: 0 }], [{ x: 0, y: -7 }, { x: -7, y: 5 }, { x: 7, y: 5 }],
  [{ x: -7, y: -7 }, { x: 7, y: -7 }, { x: -7, y: 7 }, { x: 7, y: 7 }], [{ x: -8, y: -8 }, { x: 8, y: -8 }, { x: 0, y: 0 }, { x: -8, y: 8 }, { x: 8, y: 8 }]]
export const tokenMarks = (n: number, icon: boolean) =>
  !n ? '' : icon ? `<text class="badge" x="${PLACE_R - 2}" y="${-PLACE_R + 6}">${n}</text>` : n <= 5 ? DOTS[Math.max(0, n)].map(p => `<circle cx="${p.x}" cy="${p.y}" r="${n === 1 ? 7 : 5}"/>`).join('') : `<text y="6">${n}</text>`

const els = new Map<string, SVGGElement>()

/** Nodes are keyed DOM elements so icons do not reload on every change. */
export function renderNodes(layer: SVGGElement, nodes: Map<string, PNode>, selected?: string) {
  for (const [id, g] of els) if (!nodes.has(id)) { g.remove(); els.delete(id) }
  for (const [id, n] of nodes) {
    let g = els.get(id)
    if (!g || g.dataset.kind !== n.kind) {
      g?.remove()
      g = document.createElementNS(NS, 'g') as SVGGElement
      g.dataset.node = id
      g.dataset.kind = n.kind
      g.innerHTML = (n.kind === 'place'
        ? `<circle r="${PLACE_R}"/><image x="-16" y="-16" width="32" height="32"/><g class="tokens"></g>`
        : `<rect x="${-TRANS.w}" y="${-TRANS.h}" width="${TRANS.w * 2}" height="${TRANS.h * 2}"/>`) +
        `<text class="label" y="${(n.kind === 'place' ? PLACE_R : TRANS.h) + 16}"/>`
      layer.append(g)
      els.set(id, g)
    }
    g.setAttribute('transform', `translate(${n.x},${n.y})`)
    g.classList.toggle('sel', id === selected)
    g.querySelector('.label')!.textContent = n.label
    const img = g.querySelector('image'), tokens = g.querySelector('.tokens')
    if (!img || !tokens) continue // transitions carry no icon or tokens
    if ((img.getAttribute('href') ?? '') !== (n.icon ? `/icons/${n.icon}` : '')) {
      if (n.icon) img.setAttribute('href', `/icons/${n.icon}`); else img.removeAttribute('href')
    }
    const key = `${n.tokens}/${!!n.icon}`
    if (tokens.getAttribute('data-n') !== key) {
      tokens.setAttribute('data-n', key)
      tokens.innerHTML = tokenMarks(Math.floor(Number(n.tokens)) || 0, !!n.icon)
    }
  }
}

