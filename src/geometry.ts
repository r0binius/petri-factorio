export type Pt = { x: number; y: number }
export type Seg = [Pt, Pt]

/** Proper crossing of two segments: returns the point and position t along `a`, or null (parallel, touching ends, apart). */
export function cross(a: Seg, b: Seg, eps = 1e-6): { p: Pt; t: number } | null {
  const [p, p2] = a, [q, q2] = b
  const rx = p2.x - p.x, ry = p2.y - p.y, sx = q2.x - q.x, sy = q2.y - q.y
  const den = rx * sy - ry * sx
  if (Math.abs(den) < eps) return null
  const t = ((q.x - p.x) * sy - (q.y - p.y) * sx) / den
  const u = ((q.x - p.x) * ry - (q.y - p.y) * rx) / den
  if (t <= eps || t >= 1 - eps || u <= eps || u >= 1 - eps) return null
  return { p: { x: p.x + t * rx, y: p.y + t * ry }, t }
}

export const segments = (pts: Pt[]): Seg[] => pts.slice(1).map((p, i) => [pts[i], p])

/** SVG path through `pts` that jumps over every segment in `under` with a semicircle of radius r. */
export function hopPath(pts: Pt[], under: Seg[], r = 6): string {
  let d = `M${pts[0].x},${pts[0].y}`
  for (const s of segments(pts)) {
    const len = Math.hypot(s[1].x - s[0].x, s[1].y - s[0].y)
    const ux = (s[1].x - s[0].x) / len, uy = (s[1].y - s[0].y) / len
    const hits = under.map(o => cross(s, o)).filter(h => h !== null).map(h => h.t * len).sort((a, b) => a - b)
    let last = -Infinity
    for (const at of hits) {
      if (at < r || at > len - r || at - last < 2 * r) continue // no room for a hop
      last = at
      const a = { x: s[0].x + ux * (at - r), y: s[0].y + uy * (at - r) }
      const b = { x: s[0].x + ux * (at + r), y: s[0].y + uy * (at + r) }
      d += ` L${a.x},${a.y} A${r},${r} 0 0 ${ux > 0 || (ux === 0 && uy < 0) ? 1 : 0} ${b.x},${b.y}`
    }
    d += ` L${s[1].x},${s[1].y}`
  }
  return d
}

/** Where a ray from `from` through `to` first enters a circle (r) or rectangle (half extents w, h) centred at c; `to` if it misses. */
export function entry(from: Pt, to: Pt, c: Pt, shape: { r: number } | { w: number; h: number }): Pt {
  const len = Math.hypot(to.x - from.x, to.y - from.y) || 1
  const u = { x: (to.x - from.x) / len, y: (to.y - from.y) / len }
  let s: number
  if ('r' in shape) {
    const fx = from.x - c.x, fy = from.y - c.y
    const b = fx * u.x + fy * u.y, disc = b * b - (fx * fx + fy * fy - shape.r ** 2)
    if (disc < 0) return to
    s = -b - Math.sqrt(disc)
  } else {
    let lo = -Infinity, hi = Infinity
    for (const [o, d, m, half] of [[from.x, u.x, c.x, shape.w], [from.y, u.y, c.y, shape.h]]) {
      if (Math.abs(d) < 1e-9) { if (Math.abs(o - m) > half) return to; continue }
      const t1 = (m - half - o) / d, t2 = (m + half - o) / d
      lo = Math.max(lo, Math.min(t1, t2)); hi = Math.min(hi, Math.max(t1, t2))
    }
    if (lo > hi) return to
    s = lo
  }
  return s < 0 ? to : { x: from.x + s * u.x, y: from.y + s * u.y }
}
