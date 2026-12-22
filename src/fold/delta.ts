import {
  apply, area, distance, lineBringing, lineThrough, reflection, sideOf, type Line, type Point,
} from './geometry'
import { crease, fold, newSheet, outline, parentsIn, snip, turnOver, type Paper } from './paper'
import type { Craft } from './recipes'

/**
 * Our own long-distance design: a delta whose sizes the player chooses. A folded band and two
 * corners put the weight in the nose, and scissors can reshape it once it is folded in half.
 */
export const DELTA: Craft = {
  id: 'long-wind',
  name: '長風',
  about: '尺寸由你決定，還可以用剪刀改裝。',
  grams: 100,
  bend: 1.5,
}

const HALF = 0.105
const HEIGHT = 0.297
/** Depth of the body where the wing crease leaves the leading edge, in metres. */
const FRONT = 0.006

export interface Design {
  /** Metres folded down along the top. */
  band: number
  /** Degrees between the centre line and each slanted edge. */
  lean: number
  /** Metres of body left under the wing at the tail. */
  tail: number
  /** Scissor cuts, each made of one or two lines, on the paper as it lies folded in half. */
  cuts: ReadonlyArray<readonly Line[]>
}
export type Size = 'band' | 'lean' | 'tail'

export const STANDARD: Design = { band: 0.065, lean: 30, tail: 0.03, cuts: [] }
export const LIMITS: Record<Size, { min: number; max: number; step: number }> = {
  band: { min: 0.02, max: 0.08, step: 0.001 },
  // Any narrower and each corner would lie across the other's crease.
  lean: { min: 30, max: 48, step: 1 },
  tail: { min: 0.015, max: 0.05, step: 0.001 },
}

/** The paper at each point where the game stops or animates. */
export interface Stages {
  sheet: Paper
  banded: Paper
  oneCorner: Paper
  cornered: Paper
  halved: Paper
  cut: Paper
  oneWing: Paper
  finished: Paper
}

const mirror = ([x, y]: Point): Point => [-x, y]
const noseOf = ({ band }: Design): Point => [0, HEIGHT - band]

export function build(design: Design): Stages {
  const pull = (paper: Paper, from: Point, to: Point) =>
    fold(paper, { line: lineBringing(from, to), grab: from })

  const sheet = crease(newSheet(2 * HALF, HEIGHT), {
    line: lineBringing([HALF, HEIGHT], [-HALF, HEIGHT]), grab: [HALF, HEIGHT],
  })
  const top: Point = [HALF, HEIGHT]
  const banded = pull(sheet, top, landing('band', design))
  const corner: Point = [HALF, noseOf(design)[1]]
  const oneCorner = pull(banded, corner, landing('lean', design))
  const cornered = pull(oneCorner, mirror(corner), mirror(landing('lean', design)))
  const halved = pull(turnOver(cornered), [HALF, 0], [-HALF, 0])
  const cut = design.cuts.reduce((paper, lines) => snip(paper, lines).paper, halved)

  // Each wing is one half of the paper, in as many parts as the scissors left.
  const line = wingCrease(design)
  const half = cut.latest!.moved
  const oneWing = fold(cut, { line, grab: wingCorner(cut), layers: half })
  const turned = turnOver(oneWing)
  const other = parentsIn(cut, turned).flatMap((parent, i) => (half.includes(parent) ? [] : [i]))
  const finished = fold(turned, {
    line: { normal: mirror(line.normal), offset: line.offset },
    grab: mirror(wingCorner(cut)),
    layers: other,
  })
  return { sheet, banded, oneCorner, cornered, halved, cut, oneWing, finished }
}

function wingCrease(design: Design): Line {
  const nose = noseOf(design)
  const start: Point = [-FRONT, nose[1] - FRONT / Math.tan(design.lean * Math.PI / 180)]
  return lineThrough(start, [-design.tail, 0], [-HALF, 0])
}

/** The corner of the paper farthest from the spine, lowest first: what a hand would take. */
function wingCorner(cut: Paper): Point {
  const points = cut.latest!.moved.flatMap((i) => outline(cut.faces[i]!))
  const reach = Math.min(...points.map((p) => p[0]))
  return points.filter((p) => p[0] < reach + 0.001).reduce((low, p) => (p[1] < low[1] ? p : low))
}

/** The corner the player drags to choose a size, as the paper lies before that fold. */
export function corner(size: Size, design: Design, cut: Paper): Point {
  if (size === 'band') return [HALF, HEIGHT]
  if (size === 'lean') return [HALF, noseOf(design)[1]]
  return wingCorner(cut)
}

/** Where that corner ends up. */
export function landing(size: Size, design: Design, cut?: Paper): Point {
  if (size === 'band') return [HALF, HEIGHT - 2 * design.band]
  if (size === 'lean') {
    const [x, y] = noseOf(design)
    const angle = (2 * design.lean - 90) * Math.PI / 180
    return [x + HALF * Math.sin(angle), y - HALF * Math.cos(angle)]
  }
  return apply(reflection(wingCrease(design)), wingCorner(cut!))
}

/** Every place the corner can be put, with the size each one gives. */
export function choices(size: Size, design: Design, cut: Paper): Array<{ value: number; at: Point }> {
  const { min, max, step } = LIMITS[size]
  return Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => {
    const value = min + i * step
    return { value, at: landing(size, { ...design, [size]: value }, cut) }
  })
}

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
