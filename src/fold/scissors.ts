import { area, distance, lineThrough, sideOf, type Line, type Point } from './geometry'
import { outline, snip, type Paper } from './paper'

/** A stroke needs at least this length, in metres, to count as a cut. */
const SHORTEST = 0.012

/**
 * Turns a drawn stroke into a cut: a straight one trims off the smaller side, a bent one takes
 * out the wedge inside its bend. Null when it does not cut anything.
 */
export function readStroke(paper: Paper, stroke: readonly Point[]): Line[] | null {
  const [from, to] = [stroke[0], stroke.at(-1)]
  if (!from || !to) return null
  const chord = distance(from, to)
  const away = (p: Point) => chord < 1e-4 ? distance(from, p)
    : Math.abs(sideOf(lineThrough(from, to, [from[0] + 1, from[1] + 1.234]), p))
  const bend = stroke.reduce((best, p) => (away(p) > away(best) ? p : best), from)
  if (Math.max(chord, away(bend)) < SHORTEST) return null

  let lines: Line[]
  if (away(bend) > 0.22 * chord && away(bend) > 0.005) {
    if (chord < 0.003) return null
    lines = [lineThrough(bend, from, to), lineThrough(bend, to, from)]
  } else {
    const line = lineThrough(from, to, [from[0] + 1, from[1] + 1.234])
    const other: Line = { normal: [-line.normal[0], -line.normal[1]], offset: -line.offset }
    const taken = (side: Line) => snip(paper, [side]).paper.trimmed
    const inside = paper.faces.flatMap(outline).map((p) => sideOf(line, p))
    if (Math.max(...inside) < 1e-3 || Math.min(...inside) > -1e-3) return null
    lines = [taken(line) < taken(other) ? line : other]
  }
  const removed = snip(paper, lines).scraps.reduce((sum, shape) => sum + area(shape), 0)
  return removed > 5e-6 ? lines : null
}
