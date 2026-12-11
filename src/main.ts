import * as Y from 'yjs'
import type { Pt } from './geometry'
import type { Arc, Kind, PNode } from './model'
import { markers, renderArcs, renderNodes } from './render'
import { connect } from './sync'

const $ = <T extends Element>(s: string) => document.querySelector(s) as T

// --- document & sync -------------------------------------------------------
if (!/^#[\w-]{8,64}$/.test(location.hash)) location.hash = crypto.randomUUID()
const room = location.hash.slice(1)
const doc = new Y.Doc()
const nodes = doc.getMap<PNode>('nodes')
const arcs = doc.getMap<Arc>('arcs')
const undo = new Y.UndoManager([nodes, arcs])
connect(doc, room, online => {
  $('#status').textContent = online ? 'online' : 'offline'
  $('#status').classList.toggle('off', !online)
})
addEventListener('hashchange', () => location.reload())

// --- view ------------------------------------------------------------------
const svg = $<SVGSVGElement>('#canvas')
const viewG = $<SVGGElement>('#view')
const ghost = $<SVGLineElement>('#ghost')
$('#defs').innerHTML = markers()
const view = { x: 40, y: 40, k: 1 }
let selected: string | undefined
let mode: Kind | 'select' | 'arc' = 'select'

function draw() {
  viewG.setAttribute('transform', `translate(${view.x},${view.y}) scale(${view.k})`)
  const ns = new Map(nodes.entries())
  renderArcs($('#arcs'), ns, new Map(arcs.entries()), selected)
  renderNodes($('#nodes'), ns, selected)
  isolate()
}
doc.on('update', draw)

// Hover isolation: a node shows everything it consumes and feeds, an arc its two ends; the rest fades.
let hovered: string | undefined
function isolate() {
  svg.classList.toggle('focus', !!hovered)
  svg.querySelectorAll('.hl').forEach(el => el.classList.remove('hl'))
  if (!hovered) return
  const near = new Set([hovered])
  for (const [aid, a] of arcs) {
    if (aid !== hovered && a.from !== hovered && a.to !== hovered) continue
    near.add(a.from).add(a.to).add(aid)
  }
  for (const id of near) svg.querySelector(`[data-node="${id}"], [data-arc="${id}"]`)?.classList.add('hl')
}
svg.addEventListener('pointerover', e => {
  const el = (e.target as Element).closest<HTMLElement>('[data-node], [data-arc]')
  const id = el?.dataset.node ?? el?.dataset.arc
  if (id !== hovered) { hovered = id; isolate() }
})
svg.addEventListener('pointerleave', () => { hovered = undefined; isolate() })

function setMode(m: typeof mode) {
  mode = m
  svg.dataset.mode = m // not a class: 'arc' would match the arc styles
  document.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', (b as HTMLElement).dataset.mode === m))
}
setMode('select')

const world = (e: { clientX: number; clientY: number }): Pt => {
  const r = svg.getBoundingClientRect()
  return { x: (e.clientX - r.left - view.x) / view.k, y: (e.clientY - r.top - view.y) / view.k }
}

function fit() {
  const all = [...nodes.values()]
  if (!all.length) return
  const xs = all.map(n => n.x), ys = all.map(n => n.y), r = svg.getBoundingClientRect()
  const [x0, x1, y0, y1] = [Math.min(...xs) - 60, Math.max(...xs) + 60, Math.min(...ys) - 60, Math.max(...ys) + 70]
  view.k = Math.min(1.5, r.width / (x1 - x0), r.height / (y1 - y0))
  view.x = (r.width - (x1 - x0) * view.k) / 2 - x0 * view.k
  view.y = (r.height - (y1 - y0) * view.k) / 2 - y0 * view.k
  draw()
}

// --- edits -----------------------------------------------------------------
const id = () => crypto.randomUUID()

function addNode(kind: Kind, p: Pt) {
  const nid = id()
  // Places take colours round-robin so neighbouring item flows rarely share one.
  const color = [...nodes.values()].filter(n => n.kind === 'place').length
  nodes.set(nid, { kind, x: Math.round(p.x), y: Math.round(p.y), label: '', tokens: 0, ...(kind === 'place' && { color }) })
  return nid
}

function addArc(from: string, to: string) {
  const a = nodes.get(from), b = nodes.get(to)
  if (!a || !b || a.kind === b.kind) return // Petri nets only connect place <-> transition
  for (const [aid, arc] of arcs) if (arc.from === from && arc.to === to) return void (selected = aid)
  selected = id()
  arcs.set(selected, { from, to, weight: 1 })
}

function moveNode(nid: string, p: Pt) {
  doc.transact(() => {
    nodes.set(nid, { ...nodes.get(nid)!, x: Math.round(p.x), y: Math.round(p.y) })
    // A routed arc no longer fits once an end moves: fall back to a straight line until the next auto-layout.
    for (const [aid, a] of arcs) if (a.points && (a.from === nid || a.to === nid)) arcs.set(aid, { ...a, points: undefined })
  })
}

function remove(sel: string) {
  doc.transact(() => {
    if (nodes.has(sel)) {
      nodes.delete(sel)
      for (const [aid, a] of arcs) if (a.from === sel || a.to === sel) arcs.delete(aid)
    } else arcs.delete(sel)
  })
  selected = undefined
}

async function autoLayout() {
  const { layout } = await import('./layout') // elkjs is ~1.4 MB, load on first use
  const { pos, routes } = await layout(new Map(nodes.entries()), new Map(arcs.entries()))
  doc.transact(() => {
    for (const [nid, p] of pos) if (nodes.has(nid)) nodes.set(nid, { ...nodes.get(nid)!, ...p })
    for (const [aid, pts] of routes) if (arcs.has(aid)) arcs.set(aid, { ...arcs.get(aid)!, points: pts })
  })
  fit()
}

// --- pointer ---------------------------------------------------------------
type Drag =
  | { t: 'pan'; sx: number; sy: number; vx: number; vy: number }
  | { t: 'move'; nid: string; dx: number; dy: number }
  | { t: 'arc'; from: string }
let drag: Drag | undefined
let lastDown: { id?: string; t: number; x?: number; y?: number } = { t: -Infinity }

svg.addEventListener('pointerdown', e => {
  if (e.button !== 0) return
  svg.focus()
  const target = e.target as Element
  const nid = (target.closest('[data-node]') as HTMLElement | null)?.dataset.node
  const aid = (target.closest('[data-arc]') as HTMLElement | null)?.dataset.arc
  const p = world(e)
  // Own double-click detection: the arc layer is redrawn on pointerdown, so the browser's dblclick never fires there.
  const hit = nid ?? aid
  if (hit && hit === lastDown.id && e.timeStamp - lastDown.t < 400) {
    lastDown = { t: -Infinity }
    setTimeout(() => (nid ? editNode(nid) : editWeight(aid!)))
    return
  }
  lastDown = { id: hit, t: e.timeStamp, x: e.clientX, y: e.clientY }
  svg.setPointerCapture(e.pointerId)
  if (nid) {
    selected = nid
    const n = nodes.get(nid)!
    if (mode === 'arc' || e.shiftKey) {
      drag = { t: 'arc', from: nid }
      ghost.setAttribute('x1', String(n.x)); ghost.setAttribute('y1', String(n.y))
      ghost.setAttribute('x2', String(p.x)); ghost.setAttribute('y2', String(p.y))
    } else drag = { t: 'move', nid, dx: n.x - p.x, dy: n.y - p.y }
  } else if (aid) {
    selected = aid
  } else if (mode === 'place' || mode === 'transition') {
    selected = addNode(mode, p)
  } else {
    selected = undefined
    drag = { t: 'pan', sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y }
  }
  draw()
})

svg.addEventListener('pointermove', e => {
  if (Math.hypot(e.clientX - lastDown.x!, e.clientY - lastDown.y!) > 4) lastDown.t = -Infinity // a drag is not half a double-click
  if (!drag) return
  const p = world(e)
  if (drag.t === 'pan') {
    view.x = drag.vx + e.clientX - drag.sx; view.y = drag.vy + e.clientY - drag.sy
    draw()
  } else if (drag.t === 'move') moveNode(drag.nid, { x: p.x + drag.dx, y: p.y + drag.dy })
  else { ghost.setAttribute('x2', String(p.x)); ghost.setAttribute('y2', String(p.y)) }
})

svg.addEventListener('pointerup', e => {
  if (drag?.t === 'arc') {
    ghost.removeAttribute('x1'); ghost.removeAttribute('x2'); ghost.removeAttribute('y1'); ghost.removeAttribute('y2')
    const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-node]') as HTMLElement | null
    const from = drag.from
    doc.transact(() => {
      if (over?.dataset.node) addArc(from, over.dataset.node)
      else if (!over) { // dropped on empty canvas: create the opposite node there
        const p = world(e), src = nodes.get(from)!
        if (Math.hypot(p.x - src.x, p.y - src.y) > 40) addArc(from, addNode(src.kind === 'place' ? 'transition' : 'place', p))
      }
    })
  }
  drag = undefined
  draw()
})

svg.addEventListener('wheel', e => {
  e.preventDefault()
  const r = svg.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top
  const k = Math.min(4, Math.max(0.15, view.k * Math.exp(-e.deltaY * 0.0015)))
  view.x = mx - (mx - view.x) * (k / view.k); view.y = my - (my - view.y) * (k / view.k); view.k = k
  draw()
}, { passive: false })

function editWeight(aid: string) {
  const w = Number(prompt('Gewicht der Kante', String(arcs.get(aid)!.weight)))
  if (Number.isInteger(w) && w > 0 && arcs.has(aid)) arcs.set(aid, { ...arcs.get(aid)!, weight: w })
}

// --- node dialog -----------------------------------------------------------
const dialog = $<HTMLDialogElement>('#edit')
const form = dialog.querySelector('form')!
const iconGrid = $<HTMLDivElement>('#icons')
const icons: Promise<{ name: string; file: string }[]> = fetch('/icons.json').then(r => r.json())
let pickedIcon: string | undefined

async function showIcons(q: string) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const hits = (await icons).filter(i => words.every(w => i.name.toLowerCase().includes(w))).slice(0, 120)
  iconGrid.innerHTML = hits.map(i =>
    `<button type="button" data-file="${i.file}" data-name="${i.name.replace(/"/g, '&quot;')}" title="${i.name.replace(/"/g, '&quot;')}" class="${i.file === pickedIcon ? 'on' : ''}"><img src="/icons/${i.file}" alt="${i.name.replace(/"/g, '&quot;')}" loading="lazy"></button>`).join('')
}
form.search.addEventListener('input', () => showIcons(form.search.value))
iconGrid.addEventListener('click', e => {
  const b = (e.target as Element).closest('button') as HTMLButtonElement | null
  if (!b) return
  const prevName = iconGrid.querySelector('.on')?.getAttribute('data-name')
  if (!form.label.value || form.label.value === prevName) form.label.value = b.dataset.name!
  pickedIcon = b.dataset.file
  iconGrid.querySelectorAll('.on').forEach(x => x.classList.remove('on'))
  b.classList.add('on')
})

function editNode(nid: string) {
  const n = nodes.get(nid)!
  pickedIcon = n.icon
  form.label.value = n.label
  form.tokens.value = String(n.tokens)
  dialog.querySelectorAll<HTMLElement>('.place-only').forEach(el => (el.hidden = n.kind !== 'place'))
  form.search.value = n.label
  showIcons(n.label)
  // Read the form on submit, not on close: close fires async, after a quick re-open could have refilled it.
  form.onsubmit = e => {
    const action = (e.submitter as HTMLButtonElement).value
    if (action !== 'ok' && action !== 'clear-icon') return
    const cur = nodes.get(nid)
    if (!cur) return // deleted by the other person meanwhile
    nodes.set(nid, {
      ...cur, label: form.label.value.trim(), tokens: Math.max(0, Math.floor(Number(form.tokens.value) || 0)),
      icon: action === 'clear-icon' ? undefined : pickedIcon,
    })
  }
  dialog.showModal()
  form.label.select()
}

// --- toolbar & keys --------------------------------------------------------
document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach(b => (b.onclick = () => setMode(b.dataset.mode as typeof mode)))
$<HTMLButtonElement>('#layout').onclick = autoLayout
$<HTMLButtonElement>('#fit').onclick = fit
$<HTMLButtonElement>('#undo').onclick = () => undo.undo()
$<HTMLButtonElement>('#redo').onclick = () => undo.redo()
$<HTMLButtonElement>('#share').onclick = () => navigator.clipboard.writeText(location.href)
$<HTMLButtonElement>('#export').onclick = () => {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ nodes: nodes.toJSON(), arcs: arcs.toJSON() }, null, 1)], { type: 'application/json' }))
  a.download = `petri-${room.slice(0, 8)}.json`
  a.click()
}
$<HTMLInputElement>('#import').onchange = async e => {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  try {
    const data = JSON.parse(await file.text()) as { nodes: Record<string, PNode>; arcs: Record<string, Arc> }
    if (typeof data.nodes !== 'object' || typeof data.arcs !== 'object') throw new Error('nodes/arcs fehlen')
    if (nodes.size && !confirm('Aktuelles Netz durch Import ersetzen?')) return
    doc.transact(() => {
      nodes.clear(); arcs.clear()
      for (const [k, v] of Object.entries(data.nodes)) nodes.set(k, v)
      for (const [k, v] of Object.entries(data.arcs)) arcs.set(k, v)
    })
    fit()
  } catch (err) { alert(`Import fehlgeschlagen: ${err}`) }
}

addEventListener('keydown', e => {
  if (dialog.open || (e.target as Element).matches('input, textarea')) return
  const mod = e.ctrlKey || e.metaKey
  if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? undo.redo() : undo.undo() }
  else if (mod && e.key === 'y') { e.preventDefault(); undo.redo() }
  else if (mod) return
  else if ((e.key === 'Delete' || e.key === 'Backspace') && selected) { remove(selected); draw() }
  else if (e.key === 'Escape') setMode('select')
  else if (e.key === 'Enter' && selected && nodes.has(selected)) editNode(selected)
  else {
    const m = ({ v: 'select', p: 'place', t: 'transition', a: 'arc' } as const)[e.key.toLowerCase() as 'v']
    if (m) setMode(m)
    else if (e.key === 'l') autoLayout()
    else if (e.key === 'f') fit()
  }
})

draw()
// Fit once when the room's stored state arrives, unless the user already started editing.
const initialFit = (_: Uint8Array, origin: unknown) => {
  doc.off('update', initialFit)
  if (origin === 'remote') requestAnimationFrame(fit)
}
doc.on('update', initialFit)
