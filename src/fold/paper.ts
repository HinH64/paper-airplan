import {
  apply, area, combine, contains, cut, isMirrored, middleOf, overlaps, reflection, sharedEdge,
  sideOf, STAY, type Line, type Move, type Point, type Polygon,
} from './geometry'

/** A flat, uncreased piece of the sheet. */
export interface Face {
  /** Convex outline on the original, unfolded sheet. */
  sheet: Polygon
  /** Where folding has taken this piece. Mirrored means its back is facing up. */
  move: Move
}

/**
 * A flat-folded sheet. Values are never changed in place: every operation returns a new paper,
 * so keeping an earlier one is all that undo needs.
 */
export interface Paper {
  width: number
  height: number
  /** From the bottom layer to the top. */
  faces: readonly Face[]
  /** The paper as it was before the latest fold still in place, for opening it again. */
  before: Paper | null
  /** Which faces the latest fold carried over, and across what line, for animating it. */
  latest: { line: Line; moved: readonly number[]; direction: Direction } | null
}

export type Direction = 'over' | 'behind'

export interface Fold {
  line: Line
  /** A point on the moving side, picking the paper to pull. */
  grab: Point
  /** How many layers to take hold of there, counted from the side being folded. */
  layers?: number | 'all'
  /** `over` is a valley fold toward the viewer, `behind` a mountain fold away. */
  direction?: Direction
}

export function newSheet(width = 0.21, height = 0.297): Paper {
  const half = width / 2
  const sheet: Polygon = [[-half, 0], [half, 0], [half, height], [-half, height]]
  return { width, height, faces: [{ sheet, move: STAY }], before: null, latest: null }
}

/** A face's outline where it lies now. */
export const outline = (face: Face): Polygon => face.sheet.map((p) => apply(face.move, p))

export const showsBack = (face: Face) => isMirrored(face.move)

/** Indexes of the faces under a point, top layer first. */
export function layersAt(paper: Paper, p: Point): number[] {
  return paper.faces
    .flatMap((face, i) => (contains(outline(face), p) ? [i] : []))
    .reverse()
}

/** Where a point of the original sheet is now. */
export function locate(paper: Paper, sheetPoint: Point): Point {
  const face = paper.faces.find((f) => contains(f.sheet, sheetPoint))
  if (!face) throw new Error('That point is not on the sheet')
  return apply(face.move, sheetPoint)
}

/**
 * Folds along a line.
 *
 * Only the grabbed layers have to be named. Whatever is joined to them on the moving side, or
 * lies in their way, is carried along, so a fold never tears the paper or passes through it.
 */
export function fold(paper: Paper, { line, grab, layers = 'all', direction = 'over' }: Fold): Paper {
  if (direction === 'behind') {
    // A mountain fold is a valley fold seen from the back.
    const mirrored = (p: Point): Point => [-p[0], p[1]]
    const folded = fold(turnOver(paper), {
      line: { normal: mirrored(line.normal), offset: line.offset },
      grab: mirrored(grab),
      layers,
    })
    const count = folded.faces.length
    return {
      ...turnOver(folded),
      before: paper,
      latest: {
        line, direction,
        moved: folded.latest!.moved.map((i) => count - 1 - i),
      },
    }
  }

  if (sideOf(line, grab) <= 0) throw new Error('The grabbed point is not on the moving side')

  const pieces = paper.faces.map((face) =>
    cut(face.sheet, (p) => sideOf(line, apply(face.move, p))))
  const movable = pieces.flatMap(({ positive }, index) => positive
    ? [{ index, sheet: positive, shape: positive.map((p) => apply(paper.faces[index]!.move, p)) }]
    : [])

  const held = movable.filter((piece) => contains(piece.shape, grab)).reverse()
  const waiting = layers === 'all' ? [...movable] : held.slice(0, layers)
  if (!held.length || !waiting.length) throw new Error('There is no paper to grab there')

  const moving = new Set(waiting)
  for (let piece = waiting.pop(); piece; piece = waiting.pop()) {
    for (const other of movable) {
      if (moving.has(other)) continue
      const above = other.index > piece.index && overlaps(other.shape, piece.shape)
      if (above || joined(piece.sheet, other.sheet, paper.faces[piece.index]!.move, line)) {
        moving.add(other)
        waiting.push(other)
      }
    }
  }

  const carried = new Set([...moving].map((piece) => piece.index))
  const staying = paper.faces.flatMap((face, i): Face[] => {
    if (!carried.has(i)) return [face]
    const rest = pieces[i]!.negative
    return rest ? [{ ...face, sheet: rest }] : []
  })
  const mirror = reflection(line)
  // Turning a stack over puts its top layer at the bottom.
  const turned = movable.filter((piece) => moving.has(piece)).reverse().map((piece): Face => ({
    sheet: piece.sheet,
    move: combine(paper.faces[piece.index]!.move, mirror),
  }))
  return {
    ...paper,
    faces: [...staying, ...turned],
    before: paper,
    latest: { line, direction, moved: turned.map((_, i) => staying.length + i) },
  }
}

/** Whether two pieces are one sheet somewhere other than along the fold itself. */
function joined(a: Polygon, b: Polygon, move: Move, line: Line): boolean {
  const edge = sharedEdge(a, b)
  return edge !== null && edge.some((p) => sideOf(line, apply(move, p)) > 1e-5)
}

export const canUnfold = (paper: Paper) => paper.before !== null

/** Opens the latest fold still in place, leaving its creases in the paper. */
export function unfold(paper: Paper): Paper {
  const { before } = paper
  if (!before) throw new Error('Nothing is folded')
  const faces = before.faces.flatMap((parent) =>
    paper.faces
      .filter((face) => contains(parent.sheet, middleOf(face.sheet)))
      .map((face): Face => ({ sheet: face.sheet, move: parent.move })))
  return { ...before, faces }
}

/** Folds and opens again, leaving only a crease. */
export const crease = (paper: Paper, how: Fold) => unfold(fold(paper, how))

/** Turns the whole paper over like a page, about the vertical centre line. */
export const turnOver = (paper: Paper): Paper =>
  reposition(paper, [-1, 0, 0, 1, 0, 0], true)

/** Turns the paper on the table. Positive angles are counter-clockwise, in radians. */
export function rotatePaper(paper: Paper, angle: number, about: Point = [0, 0]): Paper {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  const [x, y] = about
  return reposition(paper, [cos, sin, -sin, cos, x - cos * x + sin * y, y - sin * x - cos * y], false)
}

function reposition(paper: Paper, move: Move, reversed: boolean): Paper {
  const faces = paper.faces.map((face) => ({ ...face, move: combine(face.move, move) }))
  return {
    ...paper,
    faces: reversed ? faces.reverse() : faces,
    // Opening a fold later must leave the paper the way it has since been turned.
    before: paper.before && reposition(paper.before, move, reversed),
    latest: null,
  }
}

export interface Crease {
  /** On the original sheet. */
  from: Point
  to: Point
  /** Seen from the front of the sheet; `flat` creases have been opened again. */
  kind: 'valley' | 'mountain' | 'flat'
}

/** Every line pressed into the sheet: its crease pattern. */
export function creases(paper: Paper): Crease[] {
  return paper.faces.flatMap((a, i) => paper.faces.slice(i + 1).flatMap((b): Crease[] => {
    const edge = sharedEdge(a.sheet, b.sheet)
    if (!edge) return []
    const [from, to] = edge
    if (showsBack(a) === showsBack(b)) return [{ from, to, kind: 'flat' }]
    // Fronts face each other across a valley, so the lower of the two has its front up.
    return [{ from, to, kind: showsBack(a) ? 'mountain' : 'valley' }]
  }))
}

/** Problems that real paper could not have. Always empty; tests hold every operation to it. */
export function defects(paper: Paper): string[] {
  const found: string[] = []
  const total = paper.faces.reduce((sum, face) => sum + area(face.sheet), 0)
  if (Math.abs(total - paper.width * paper.height) > 1e-7) found.push(`area is ${total}`)
  paper.faces.forEach((a, i) => {
    if (area(a.sheet) < 1e-10) found.push(`face ${i} is a sliver`)
    paper.faces.slice(i + 1).forEach((b, k) => {
      if (overlaps(a.sheet, b.sheet)) found.push(`faces ${i} and ${i + 1 + k} use the same paper`)
      const edge = sharedEdge(a.sheet, b.sheet)
      const torn = edge?.some((p) => {
        const [s, t] = [apply(a.move, p), apply(b.move, p)]
        return Math.hypot(s[0] - t[0], s[1] - t[1]) > 5e-5
      })
      if (torn) found.push(`torn between faces ${i} and ${i + 1 + k}`)
    })
  })
  return [...found, ...crossings(paper)]
}

/**
 * Places where the layer order would need paper to pass through paper. Two layers can only
 * collide where one of them is joined to another, so every join is compared with the layers
 * lying across it and with the other joins running along the same line.
 */
function crossings(paper: Paper): string[] {
  const { faces } = paper
  const shapes = faces.map(outline)
  const joins = faces.flatMap((a, i) => faces.slice(i + 1).flatMap((b, n) => {
    const edge = sharedEdge(a.sheet, b.sheet)
    if (!edge) return []
    const ends = edge.map((p) => apply(a.move, p)) as [Point, Point]
    return [{ low: i, high: i + 1 + n, ends, folded: showsBack(a) !== showsBack(b) }]
  }))

  const throughJoin = joins.flatMap(({ low, high, ends: [p, q] }) =>
    shapes.slice(low + 1, high).flatMap((shape, m) => {
      const across = cut(shape, sideOfSegment(p, q))
      if (!across.positive || !across.negative) return []
      // The layer spans the join's line, but only collides where the join itself runs.
      const spots = [0.1, 0.3, 0.5, 0.7, 0.9].map((t): Point =>
        [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t])
      return spots.some((spot) => contains(shape, spot))
        ? [`layer ${low + 1 + m} passes through the join of ${low} and ${high}`]
        : []
    }))

  const throughEachOther = joins.flatMap((one, i) => joins.slice(i + 1).flatMap((two) => {
    if (!alongEachOther(one.ends, two.ends)) return []
    const side = sideOfSegment(...one.ends)
    const isLeft = (face: number) => side(middleOf(shapes[face]!)) > 0
    const between = (x: number, { low, high }: typeof one) => x > low && x < high
    let bad: boolean
    if (one.folded && two.folded) {
      bad = isLeft(one.low) === isLeft(two.low) && between(two.low, one) !== between(two.high, one)
    } else if (!one.folded && !two.folded) {
      const [a, b] = isLeft(one.low) ? [one.low, one.high] : [one.high, one.low]
      const [c, d] = isLeft(two.low) ? [two.low, two.high] : [two.high, two.low]
      bad = a < c !== b < d && a !== c && b !== d
    } else {
      const [bent, flat] = one.folded ? [one, two] : [two, one]
      const beside = isLeft(flat.low) === isLeft(bent.low) ? flat.low : flat.high
      bad = between(beside, bent)
    }
    return bad ? [`joins ${one.low}-${one.high} and ${two.low}-${two.high} pass through each other`] : []
  }))
  return [...throughJoin, ...throughEachOther]
}

/** Signed distance from the line through two points. */
function sideOfSegment(p: Point, q: Point): (r: Point) => number {
  const size = Math.hypot(q[0] - p[0], q[1] - p[1])
  return (r) => ((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])) / size
}

/** Whether two segments lie on one line and overlap. */
function alongEachOther([p, q]: [Point, Point], other: [Point, Point]): boolean {
  if (other.some((r) => Math.abs(sideOfSegment(p, q)(r)) > 2e-5)) return false
  const size = Math.hypot(q[0] - p[0], q[1] - p[1])
  const [s, t] = other.map((r) =>
    ((r[0] - p[0]) * (q[0] - p[0]) + (r[1] - p[1]) * (q[1] - p[1])) / size) as [number, number]
  return Math.min(size, Math.max(s, t)) - Math.max(0, Math.min(s, t)) > 1e-4
}
