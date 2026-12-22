import { distance, lineBringing, type Line, type Point } from './geometry'
import { fold, outline, parentsIn, turnOver, type Paper } from './paper'

const mirror = ([x, y]: Point): Point => [-x, y]

/** Folds a paper in half along its centre line, from the back, so its flaps end up outside. */
export function halve(flat: Paper): { turned: Paper; halved: Paper } {
  const turned = turnOver(flat)
  const grab = turned.faces.flatMap(outline).reduce((a, b) => (b[0] > a[0] ? b : a))
  const halved = fold(turned, { line: lineBringing([1, 0], [-1, 0]), grab })
  if (halved.latest!.moved.length === halved.faces.length) throw new Error('All the paper is on one side')
  return { turned, halved }
}

/**
 * Folds both wings of a halved paper along the same line. Each wing is one half of the paper, in
 * as many parts as the scissors left.
 */
export function foldWings(halved: Paper, line: Line): { oneWing: Paper; finished: Paper } {
  const half = halved.latest!.moved
  const oneWing = fold(halved, { line, grab: wingCorner(halved), layers: half })
  const turned = turnOver(oneWing)
  const other = parentsIn(halved, turned).flatMap((parent, i) => (half.includes(parent) ? [] : [i]))
  const finished = fold(turned, {
    line: { normal: mirror(line.normal), offset: line.offset },
    grab: mirror(wingCorner(halved)),
    layers: other,
  })
  return { oneWing, finished }
}

/** The corner of a halved paper farthest from the spine, lowest first: what a hand would take. */
export function wingCorner(halved: Paper): Point {
  const points = halved.latest!.moved.flatMap((i) => outline(halved.faces[i]!))
  const reach = Math.min(...points.map((p) => p[0]))
  return points.filter((p) => p[0] < reach + 0.001).reduce((low, p) => (p[1] < low[1] ? p : low))
}

export const isNear = (points: readonly Point[], p: Point, reach: number) =>
  points.some((q) => distance(p, q) < reach)
