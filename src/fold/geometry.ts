/** Metres. On a fresh sheet x runs left to right from the centre line and y runs up from the bottom. */
export type Point = readonly [x: number, y: number]
export type Polygon = readonly Point[]

/** A hundredth of a millimetre: closer than this counts as touching. */
export const EPS = 1e-5

/** Square metres. */
const CRUMB = 1e-10

export const midpoint = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
export const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])

/** A rigid move of the plane, possibly mirrored: x' = a·x + c·y + e, y' = b·x + d·y + f. */
export type Move = readonly [a: number, b: number, c: number, d: number, e: number, f: number]

export const STAY: Move = [1, 0, 0, 1, 0, 0]

export const apply = (m: Move, p: Point): Point =>
  [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]]

/** Does `first`, then `then`. */
export function combine(first: Move, then: Move): Move {
  const [e, f] = apply(then, [first[4], first[5]])
  return [
    then[0] * first[0] + then[2] * first[1], then[1] * first[0] + then[3] * first[1],
    then[0] * first[2] + then[2] * first[3], then[1] * first[2] + then[3] * first[3],
    e, f,
  ]
}

export const isMirrored = (m: Move) => m[0] * m[3] - m[1] * m[2] < 0

/** An oriented line. The paper on its positive side is the part that moves. */
export interface Line {
  normal: Point
  offset: number
}

export const sideOf = (line: Line, p: Point) =>
  line.normal[0] * p[0] + line.normal[1] * p[1] - line.offset

/** The crease that carries `from` onto `to`: their perpendicular bisector. */
export function lineBringing(from: Point, to: Point): Line {
  const size = distance(from, to)
  if (size < EPS) throw new Error('A fold needs two different points')
  const normal: Point = [(from[0] - to[0]) / size, (from[1] - to[1]) / size]
  const middle = midpoint(from, to)
  return { normal, offset: normal[0] * middle[0] + normal[1] * middle[1] }
}

/** The crease through two points, moving whichever side holds `moving`. */
export function lineThrough(a: Point, b: Point, moving: Point): Line {
  const size = distance(a, b)
  if (size < EPS) throw new Error('A crease needs two different points')
  const normal: Point = [(b[1] - a[1]) / size, (a[0] - b[0]) / size]
  const line = { normal, offset: normal[0] * a[0] + normal[1] * a[1] }
  return sideOf(line, moving) > 0
    ? line
    : { normal: [-normal[0], -normal[1]], offset: -line.offset }
}

export function reflection({ normal: [x, y], offset }: Line): Move {
  return [1 - 2 * x * x, -2 * x * y, -2 * x * y, 1 - 2 * y * y, 2 * offset * x, 2 * offset * y]
}

export function area(polygon: Polygon): number {
  return Math.abs(polygon.reduce((sum, p, i) => {
    const q = polygon[(i + 1) % polygon.length]!
    return sum + p[0] * q[1] - q[0] * p[1]
  }, 0)) / 2
}

/** The average corner, which is always inside a convex polygon. */
export const middleOf = (polygon: Polygon): Point => [
  polygon.reduce((sum, p) => sum + p[0], 0) / polygon.length,
  polygon.reduce((sum, p) => sum + p[1], 0) / polygon.length,
]

/**
 * Cuts a convex polygon in two. `side` gives each corner's signed distance from the cut, so a
 * shape can be cut in sheet coordinates by a line drawn on the folded paper.
 * A part is null when the cut only grazes the polygon.
 */
export function cut(
  polygon: Polygon, side: (p: Point) => number,
): { positive: Polygon | null; negative: Polygon | null } {
  const sides = polygon.map((p) => {
    const s = side(p)
    return Math.abs(s) < EPS ? 0 : s
  })
  if (sides.every((s) => s <= 0)) return { positive: null, negative: polygon }
  if (sides.every((s) => s >= 0)) return { positive: polygon, negative: null }
  settleTouchingEdges(sides, polygon.map(side))

  const positive: Point[] = []
  const negative: Point[] = []
  polygon.forEach((p, i) => {
    const k = (i + 1) % polygon.length
    const q = polygon[k]!
    const [s, t] = [sides[i]!, sides[k]!]
    if (s >= 0) positive.push(p)
    if (s <= 0) negative.push(p)
    if (s * t < 0) {
      const u = s / (s - t)
      const crossing: Point = [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u]
      positive.push(crossing)
      negative.push(crossing)
    }
  })
  // A crumb is left on the larger part; moving it separately would change nothing visible.
  if (area(positive) < CRUMB) return { positive: null, negative: polygon }
  if (area(negative) < CRUMB) return { positive: polygon, negative: null }
  return { positive, negative }
}

/**
 * When both ends of a short edge sit on the cut, giving both to both parts would count the
 * paper between them twice. Only the nearest stays on the cut; the rest take their neighbour's side.
 */
function settleTouchingEdges(sides: number[], raw: number[]) {
  const n = sides.length
  const first = sides.findIndex((s) => s !== 0)
  for (let i = 1; i < n; i++) {
    const run: number[] = []
    while (i < n && sides[(first + i) % n] === 0) run.push((first + i++) % n)
    if (run.length < 2) continue
    const before = Math.sign(sides[(run[0]! + n - 1) % n]!)
    const after = Math.sign(sides[(run.at(-1)! + 1) % n]!)
    const nearest = run.reduce((best, k) => Math.abs(raw[k]!) < Math.abs(raw[best]!) ? k : best)
    const split = run.indexOf(nearest)
    run.forEach((k, at) => {
      if (before === after || at !== split) sides[k] = (at < split ? before : after) * EPS
    })
  }
}

/** Whether two convex polygons share more than an edge or a corner. */
export function overlaps(a: Polygon, b: Polygon): boolean {
  // Separating axis test: disjoint shapes always have a gap facing one of their edges.
  for (const [one, other] of [[a, b], [b, a]] as const) {
    const inside = middleOf(one)
    for (let i = 0; i < one.length; i++) {
      const p = one[i]!
      const q = one[(i + 1) % one.length]!
      if (distance(p, q) < EPS) continue
      const edge = lineThrough(p, q, inside)
      if (other.every((r) => sideOf(edge, r) < EPS)) return false
    }
  }
  return true
}

export const contains = (polygon: Polygon, p: Point) => depth(polygon, p) > -EPS

/** Distance from a point to a convex polygon's nearest edge line, negative outside. */
export function depth(polygon: Polygon, p: Point): number {
  const inside = middleOf(polygon)
  return polygon.reduce((least, a, i) => {
    const b = polygon[(i + 1) % polygon.length]!
    return distance(a, b) < EPS ? least : Math.min(least, sideOf(lineThrough(a, b, inside), p))
  }, Infinity)
}

/** The stretch of edge two polygons have in common, or null. */
export function sharedEdge(a: Polygon, b: Polygon): [Point, Point] | null {
  for (let i = 0; i < a.length; i++) {
    const p = a[i]!
    const q = a[(i + 1) % a.length]!
    const size = distance(p, q)
    if (size < EPS) continue
    const along: Point = [(q[0] - p[0]) / size, (q[1] - p[1]) / size]
    const measure = (r: Point): [along: number, away: number] => {
      const [x, y] = [r[0] - p[0], r[1] - p[1]]
      return [x * along[0] + y * along[1], Math.abs(x * along[1] - y * along[0])]
    }
    for (let k = 0; k < b.length; k++) {
      const [s, sAway] = measure(b[k]!)
      const [t, tAway] = measure(b[(k + 1) % b.length]!)
      if (sAway > EPS || tAway > EPS) continue
      const from = Math.max(0, Math.min(s, t))
      const to = Math.min(size, Math.max(s, t))
      if (to - from > 2 * EPS) {
        return [
          [p[0] + along[0] * from, p[1] + along[1] * from],
          [p[0] + along[0] * to, p[1] + along[1] * to],
        ]
      }
    }
  }
  return null
}

export type Segment = readonly [Point, Point]

/** The stretches of the edge from p to q that lie along a segment, as shares of its length. */
export function covered(segments: readonly Segment[], p: Point, q: Point): Array<[number, number]> {
  const size = distance(p, q)
  if (size < EPS) return []
  const along: Point = [(q[0] - p[0]) / size, (q[1] - p[1]) / size]
  return segments.flatMap((ends): Array<[number, number]> => {
    const measured = ends.map(([x, y]) => [x - p[0], y - p[1]] as const)
    if (measured.some(([x, y]) => Math.abs(x * along[1] - y * along[0]) > 1e-6)) return []
    const [s, t] = measured.map(([x, y]) => (x * along[0] + y * along[1]) / size) as [number, number]
    const [from, to] = [Math.max(0, Math.min(s, t)), Math.min(1, Math.max(s, t))]
    return (to - from) * size > 1e-6 ? [[from, to]] : []
  })
}

/** The rest of the edge: the parts that no segment lies along. */
export function uncovered(segments: readonly Segment[], p: Point, q: Point): Array<[number, number]> {
  const gaps: Array<[number, number]> = []
  let reached = 0
  for (const [from, to] of covered(segments, p, q).sort((a, b) => a[0] - b[0])) {
    if (from > reached) gaps.push([reached, from])
    reached = Math.max(reached, to)
  }
  if (reached < 1) gaps.push([reached, 1])
  return gaps
}
