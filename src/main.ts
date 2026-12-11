import * as Y from 'yjs'
import type { Pt } from './geometry'
import { addArc, addNode, cleanArc, cleanNode, moveNode, remove, type Arc, type Kind, type PNode } from './model'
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
// Setting the hash above fires hashchange too; only reload for a different room.
addEventListener('hashchange', () => location.hash.slice(1) !== room && location.reload())

// --- view ------------------------------------------------------------------
const svg = $<SVGSVGElement>('#canvas')
const viewG = $<SVGGElement>('#view')
const ghost = $<SVGLineElement>('#ghost')
$('#defs').innerHTML = markers()
const view = { x: 40, y: 40, k: 1 }
let selected: string | undefined
let mode: Kind | 'select' | 'arc' = 'select'

// Pan and zoom only move the view; no need to rebuild the arcs.
const applyView = () => viewG.setAttribute('transform', `translate(${view.x},${view.y}) scale(${view.k})`)

function draw() {
  applyView()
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
  for (const id of near) svg.querySelector(`[data-node="${CSS.escape(id)}"], [data-arc="${CSS.escape(id)}"]`)?.classList.add('hl')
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
  applyView()
}

// --- edits -----------------------------------------------------------------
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
    selected = addNode(nodes, mode, p)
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
    applyView()
  } else if (drag.t === 'move') moveNode(nodes, arcs, drag.nid, { x: p.x + drag.dx, y: p.y + drag.dy })
  else { ghost.setAttribute('x2', String(p.x)); ghost.setAttribute('y2', String(p.y)) }
})

svg.addEventListener('pointerup', e => {
  if (drag?.t === 'arc') {
    ghost.removeAttribute('x1'); ghost.removeAttribute('x2'); ghost.removeAttribute('y1'); ghost.removeAttribute('y2')
    const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-node]') as HTMLElement | null
    const from = drag.from, src = nodes.get(from)
    doc.transact(() => {
      let aid: string | undefined
      if (over?.dataset.node) aid = addArc(nodes, arcs, from, over.dataset.node)
      else if (!over && src) { // dropped on empty canvas: create the opposite node there
        const p = world(e)
        if (Math.hypot(p.x - src.x, p.y - src.y) > 40) aid = addArc(nodes, arcs, from, addNode(nodes, src.kind === 'place' ? 'transition' : 'place', p))
      }
      if (aid) selected = aid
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
  applyView()
}, { passive: false })

function editWeight(aid: string) {
  const w = Number(prompt('Gewicht der Kante', String(arcs.get(aid)!.weight)))
  if (Number.isInteger(w) && w > 0 && arcs.has(aid)) arcs.set(aid, { ...arcs.get(aid)!, weight: w })
}

// --- node dialog -----------------------------------------------------------
const dialog = $<HTMLDialogElement>('#edit')
const form = dialog.querySelector('form')!
const iconGrid = $<HTMLDivElement>('#icons')
const icons: Promise<{ name: string; file: string }[]> = fetch('/icons.json').then(r => r.json()).catch(() => [])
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
function download(blob: Blob, ext: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `petri-${room.slice(0, 8)}.${ext}`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href))
}
$<HTMLButtonElement>('#export').onclick = () =>
  download(new Blob([JSON.stringify({ nodes: nodes.toJSON(), arcs: arcs.toJSON() }, null, 1)], { type: 'application/json' }), 'json')

/** The whole net as PNG, independent of the current pan/zoom. */
async function exportPng() {
  if (!nodes.size) return
  const boxes = [$<SVGGElement>('#arcs').getBBox(), $<SVGGElement>('#nodes').getBBox()].filter(b => b.width || b.height)
  const pad = 20, x = Math.min(...boxes.map(b => b.x)) - pad, y = Math.min(...boxes.map(b => b.y)) - pad
  const w = Math.max(...boxes.map(b => b.x + b.width)) - x + pad, h = Math.max(...boxes.map(b => b.y + b.height)) - y + pad
  const clone = svg.cloneNode(true) as SVGSVGElement
  clone.removeAttribute('id') // #canvas sizes it to 100% of the page
  clone.classList.remove('focus')
  clone.querySelectorAll('.sel').forEach(el => el.classList.remove('sel'))
  clone.querySelector('#ghost')?.remove()
  clone.querySelector('#view')!.removeAttribute('transform')
  Object.entries({ xmlns: 'http://www.w3.org/2000/svg', viewBox: `${x} ${y} ${w} ${h}`, width: `${w}`, height: `${h}`, style: 'font: 14px system-ui, sans-serif' })
    .forEach(([k, v]) => clone.setAttribute(k, v))
  // An SVG drawn as image loads nothing external: inline the styles and icons.
  const style = document.createElementNS('http://www.w3.org/2000/svg', 'style')
  style.textContent = [...document.styleSheets].flatMap(s => [...s.cssRules].map(r => r.cssText)).join('\n')
  clone.prepend(style)
  await Promise.all([...clone.querySelectorAll('image[href]')].map(async img => {
    const blob = await (await fetch(img.getAttribute('href')!)).blob()
    img.setAttribute('href', await new Promise<string>(ok => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.readAsDataURL(blob) }))
  }))
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const scale = 2 // crisp on high-DPI screens and when zoomed in
    const canvas = Object.assign(document.createElement('canvas'), { width: w * scale, height: h * scale })
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    canvas.toBlob(b => b && download(b, 'png'))
  } catch (err) { alert(`Bild-Export fehlgeschlagen: ${err}`) }
  finally { URL.revokeObjectURL(url) }
}
$<HTMLButtonElement>('#png').onclick = exportPng
$<HTMLInputElement>('#import').onchange = async e => {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  try {
    const data = JSON.parse(await file.text())
    if (!data?.nodes || !data?.arcs || typeof data.nodes !== 'object' || typeof data.arcs !== 'object') throw new Error('nodes/arcs fehlen')
    if (nodes.size && !confirm('Aktuelles Netz durch Import ersetzen?')) return
    doc.transact(() => {
      nodes.clear(); arcs.clear()
      for (const [k, v] of Object.entries(data.nodes)) { const n = cleanNode(v); if (n) nodes.set(k, n) }
      for (const [k, v] of Object.entries(data.arcs)) { const a = cleanArc(v); if (a) arcs.set(k, a) }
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
  else if ((e.key === 'Delete' || e.key === 'Backspace') && selected) { remove(nodes, arcs, selected); selected = undefined; draw() }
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
