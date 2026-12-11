import { expect, test } from 'vitest'
import * as Y from 'yjs'
import { addArc, addNode, cleanArc, cleanNode, moveNode, remove, type Arc, type PNode } from './model'

const net = () => {
  const doc = new Y.Doc()
  return { doc, nodes: doc.getMap<PNode>('nodes'), arcs: doc.getMap<Arc>('arcs') }
}
const sync = (a: Y.Doc, b: Y.Doc) => {
  Y.applyUpdate(b, Y.encodeStateAsUpdate(a))
  Y.applyUpdate(a, Y.encodeStateAsUpdate(b))
}

test('arcs only join a place and a transition, once', () => {
  const { nodes, arcs } = net()
  const p = addNode(nodes, 'place', { x: 0, y: 0 }), q = addNode(nodes, 'place', { x: 50, y: 0 })
  const t = addNode(nodes, 'transition', { x: 100, y: 0 })
  expect(addArc(nodes, arcs, p, q)).toBeUndefined()
  const aid = addArc(nodes, arcs, p, t)
  expect(addArc(nodes, arcs, p, t)).toBe(aid)
  expect(arcs.size).toBe(1)
})

test('removing a node removes its arcs', () => {
  const { nodes, arcs } = net()
  const p = addNode(nodes, 'place', { x: 0, y: 0 }), t = addNode(nodes, 'transition', { x: 100, y: 0 })
  addArc(nodes, arcs, p, t)
  remove(nodes, arcs, t)
  expect([nodes.size, arcs.size]).toEqual([1, 0])
})

test('moving a node someone else deleted does not bring it back', () => {
  const a = net(), b = net()
  const p = addNode(a.nodes, 'place', { x: 0, y: 0 })
  sync(a.doc, b.doc)
  remove(a.nodes, a.arcs, p)
  sync(a.doc, b.doc)
  moveNode(b.nodes, b.arcs, p, { x: 10, y: 10 }) // b was still dragging
  sync(a.doc, b.doc)
  expect(a.nodes.has(p)).toBe(false)
})

test('import keeps only well-formed entries, with safe values', () => {
  expect(cleanNode({ kind: 'blob', x: 0, y: 0 })).toBeUndefined()
  expect(cleanNode({ kind: 'place', x: 0 })).toBeUndefined()
  expect(cleanNode({ kind: 'place', x: 1, y: 2, tokens: '<img onerror=x>', label: 5 }))
    .toEqual({ kind: 'place', x: 1, y: 2, label: '5', tokens: 0 })
  expect(cleanArc({ from: 'a', to: 'b', weight: '<b>' })).toEqual({ from: 'a', to: 'b', weight: 1 })
  expect(cleanArc({ from: 'a', to: 'b', weight: 3, points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] })?.points).toHaveLength(2)
  expect(cleanArc({ from: 'a' })).toBeUndefined()
})
