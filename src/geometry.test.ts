import { expect, test } from 'vitest'
import { cross, entry, hopPath } from './geometry'

const P = (x: number, y: number) => ({ x, y })

test('cross finds proper crossings only', () => {
  expect(cross([P(0, 0), P(10, 0)], [P(5, -5), P(5, 5)])?.p).toEqual(P(5, 0))
  expect(cross([P(0, 0), P(10, 0)], [P(0, 1), P(10, 1)])).toBeNull() // parallel
  expect(cross([P(0, 0), P(10, 0)], [P(10, 0), P(10, 5)])).toBeNull() // shared endpoint
  expect(cross([P(0, 0), P(10, 0)], [P(5, 1), P(5, 5)])).toBeNull() // apart
})

test('hopPath inserts one arc per crossing', () => {
  const d = hopPath([P(0, 0), P(100, 0)], [[P(50, -10), P(50, 10)], [P(80, -10), P(80, 10)]])
  expect(d.match(/A/g)).toHaveLength(2)
  expect(d).toContain('L44,0 A6,6')
  expect(hopPath([P(0, 0), P(100, 0)], [])).toBe('M0,0 L100,0')
})

test('hopPath skips crossings too close to an end', () => {
  expect(hopPath([P(0, 0), P(100, 0)], [[P(3, -10), P(3, 10)]])).not.toContain('A')
})

test('entry hits circle and square borders', () => {
  expect(entry(P(100, 0), P(0, 0), P(0, 0), { r: 24 })).toEqual(P(24, 0))
  expect(entry(P(100, 10), P(0, 10), P(0, 0), { w: 7, h: 26 })).toEqual(P(7, 10))
  expect(entry(P(0, -100), P(0, 0), P(0, 0), { w: 7, h: 26 })).toEqual(P(0, -26))
  expect(entry(P(100, 50), P(0, 50), P(0, 0), { r: 24 })).toEqual(P(0, 50)) // miss
})
