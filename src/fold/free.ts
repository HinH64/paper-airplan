import {
  area, contains, depth, distance, lineBringing, lineThrough, sharedEdge, sideOf,
  type Line, type Point,
} from './geometry'
import { fold, layersAt, newSheet, outline, snip, turnOver, type Paper } from './paper'
import type { Craft } from './recipes'
import { foldWings, halve, isNear, wingCorner } from './wings'

/** A plane of the player's own invention: any folds, in any order, then a body and two wings. */
export const FREE: Craft = {
  id: 'free',
  name: '自創',
  about: '沒有步驟，由你發明。',
  grams: 80,
  bend: 2,
}

/** One thing done to the paper. Plain data, so a design can be saved and folded again. */
export type Act =
  /** `both` repeats the fold on the other side of the centre line. */
  | { kind: 'fold'; from: Point; to: Point; layers: 'all' | 1; both: boolean }
  | { kind: 'cut'; lines: readonly Line[]; both: boolean }
  | { kind: 'turn' }
  | { kind: 'halve' }

/** Where the wing creases cross the top and the bottom of the halved paper: metres from the spine. */
export interface WingLine { front: number; tail: number }

export interface Invention {
  /** Whether the sheet lies with its long side across. */
  wide: boolean
  acts: readonly Act[]
  wings: WingLine
}

const mirror = ([x, y]: Point): Point => [-x, y]
const mirrorLine = ({ normal, offset }: Line): Line => ({ normal: mirror(normal), offset })
const corners = (paper: Paper) => paper.faces.flatMap(outline)

export const freshSheet = (wide: boolean) => (wide ? newSheet(0.297, 0.21) : newSheet())

/** The paper after each part of an act: a fold made on both sides has two. */
export function perform(paper: Paper, act: Act): Paper[] {
  switch (act.kind) {
    case 'turn': return [turnOver(paper)]
    case 'halve': {
      const { turned, halved } = halve(paper)
      return [turned, halved]
    }
    case 'cut': {
      const cuts = act.both ? [act.lines, act.lines.map(mirrorLine)] : [act.lines]
      return [cuts.reduce((rest, lines) => snip(rest, lines).paper, paper)]
    }
    case 'fold': {
      const one = pull(paper, act.from, act.to, act.layers)
      return act.both ? [one, pull(one, mirror(act.from), mirror(act.to), act.layers)] : [one]
    }
  }
}

/** Smallest flap worth folding, in square metres. */
const SCRAP = 3e-5
/** More pieces than this is thicker than fingers can crease. */
const THICKEST = 160

function pull(paper: Paper, from: Point, to: Point, layers: 'all' | 1): Paper {
  const folded = fold(paper, { line: lineBringing(from, to), grab: from, layers })
  const moved = folded.latest!.moved.reduce((sum, i) => sum + area(folded.faces[i]!.sheet), 0)
  const all = folded.faces.reduce((sum, face) => sum + area(face.sheet), 0)
  if (moved < SCRAP || all - moved < SCRAP) throw new Error('Nothing worth folding')
  if (folded.faces.length > THICKEST) throw new Error('Too thick to fold')
  return folded
}

// Handles -------------------------------------------------------------------

/** A place to take hold of the paper. */
export interface Handle {
  at: Point
  /** Everything beyond the crease, or only the flap that shows. */
  layers: 'all' | 1
  /** Set on the middle of an edge, which folds parallel to itself: the way in from there. */
  inward: Point | null
}

/** Points closer than this, in metres, are one place to a finger. */
const SAME = 0.003

/** Every corner and edge of the paper as it lies, and the corners of flaps on top of it. */
export function handles(paper: Paper): Handle[] {
  const points = corners(paper)
  const rim = hull(points)
  const found: Handle[] = rim.map((at) => ({ at, layers: 'all', inward: null }))
  rim.forEach((a, i) => {
    const b = rim[(i + 1) % rim.length]!
    const size = distance(a, b)
    const middle: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    if (size < 0.03 || !paper.faces.some((face) => depth(outline(face), middle) > -0.001)) return
    found.push({ at: middle, layers: 'all', inward: [-(b[1] - a[1]) / size, (b[0] - a[0]) / size] })
  })
  for (const at of points) {
    if (isNear(found.map((h) => h.at), at, SAME) || !isFlapCorner(paper, at)) continue
    found.push({ at, layers: 1, inward: null })
  }
  return found
}

/** The convex outline, anticlockwise, without points that hardly bend it. */
function hull(points: readonly Point[]): Point[] {
  // Layers folded together have corners a hair apart, which would hide which way the outline bends.
  const apart: Point[] = []
  for (const p of points) if (!isNear(apart, p, 1e-4)) apart.push(p)
  const sorted = apart.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const half = (list: Point[]) => {
    const chain: Point[] = []
    for (const p of list) {
      while (chain.length > 1 && turnsLeft(chain.at(-2)!, chain.at(-1)!, p) <= 1e-9) chain.pop()
      chain.push(p)
    }
    return chain.slice(0, -1)
  }
  const rim = [...half(sorted), ...half(sorted.reverse())]
  for (let i = 0; i < rim.length && rim.length > 3;) {
    const [a, p, b] = [rim.at(i - 1)!, rim[i]!, rim[(i + 1) % rim.length]!]
    const bulge = turnsLeft(a, p, b) / Math.max(distance(a, b), 1e-9)
    if (bulge < 0.0003 || distance(a, p) < 0.001) rim.splice(i, 1)
    else i++
  }
  return rim
}
const turnsLeft = (a: Point, b: Point, c: Point) =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])

/** Whether the top layer at a point has a corner there that a finger could lift. */
function isFlapCorner(paper: Paper, at: Point): boolean {
  const [top] = layersAt(paper, at)
  const face = paper.faces[top!]
  if (!face || !isNear(outline(face), at, 1e-5)) return false
  // Creases that have been opened again do not end a flap.
  const flap = [face]
  for (const one of flap) {
    for (const other of paper.faces) {
      if (!flap.includes(other) && other.move.every((v, i) => Math.abs(v - face.move[i]!) < 1e-6)
        && contains(outline(other), at) && sharedEdge(one.sheet, other.sheet)) flap.push(other)
    }
  }
  const around = Array.from({ length: 72 }, (_, i) => {
    const angle = i * Math.PI / 36
    const p: Point = [at[0] + 0.0005 * Math.cos(angle), at[1] + 0.0005 * Math.sin(angle)]
    return flap.some((part) => contains(outline(part), p))
  }).filter(Boolean).length
  return around < 34
}

// Folding by hand -------------------------------------------------------------

/** Metres within which a fold is drawn to the nose, the centre line or a corner. */
const MAGNET = 0.005

/**
 * Works out the fold for a handle dragged to a point, or null when that makes none. Folding both
 * sides at once keeps each crease on its own side of the centre line: a corner pulled too far
 * swings about the end of that line, as paper does around a thumb.
 */
export function aim(paper: Paper, handle: Handle, finger: Point, symmetric: boolean): Act | null {
  const act = foldTo(paper, handle, finger, symmetric)
  if (!act || works(paper, act)) return act
  if (!act.both) return null
  // Pulled too far for both sides to fold alike: stop at the last place where they do.
  const part = (share: number) => foldTo(paper, handle, [
    act.from[0] + (act.to[0] - act.from[0]) * share, act.from[1] + (act.to[1] - act.from[1]) * share,
  ], symmetric)
  const STEPS = 16
  for (let i = STEPS - 1; i > 0; i--) {
    let best = part(i / STEPS)
    if (!best || !works(paper, best)) continue
    for (let low = i / STEPS, high = (i + 1) / STEPS, k = 0; k < 6; k++) {
      const middle = (low + high) / 2
      const more = part(middle)
      if (more && works(paper, more)) [low, best] = [middle, more]
      else high = middle
    }
    return best
  }
  return null
}

type FoldAct = Extract<Act, { kind: 'fold' }>

function works(paper: Paper, act: FoldAct): boolean {
  try {
    const [first] = perform(paper, act)
    return !act.both || !tangled(first!)
  } catch {
    return false
  }
}

/** Whether the flap from one side ends up beyond the crease on the other, to be folded up in it. */
function tangled({ faces, latest }: Paper): boolean {
  const other = mirrorLine(latest!.line)
  return latest!.moved.some((i) => outline(faces[i]!).some((p) => sideOf(other, p) > 1e-6))
}

function foldTo(paper: Paper, handle: Handle, finger: Point, symmetric: boolean): FoldAct | null {
  const from = handle.at
  const central = Math.abs(from[0]) < 0.001
  const own = !symmetric || central
  const ends = centreEnds(paper)
  const to = handle.inward
    ? slide(paper, from, handle.inward, finger, own ? [] : ends)
    : drop(paper, handle, finger, symmetric, central, ends)
  if (!to || distance(from, to) < 0.004) return null

  // A corner with no twin on the other side folds alone.
  const both = !own && (handle.inward !== null || isNear(corners(paper), mirror(from), 0.001))
  return { kind: 'fold', from, to, layers: handle.layers, both }
}

function drop(
  paper: Paper, { at: from, layers }: Handle, finger: Point, symmetric: boolean, central: boolean,
  ends: Point[],
): Point | null {
  const marks = corners(paper).filter((p) => distance(p, from) > 0.004)
  if (symmetric && central) {
    const mark = marks.find((p) => Math.abs(p[1] - finger[1]) < MAGNET && Math.abs(p[0]) < 0.001)
    return [0, mark ? mark[1] : finger[1]]
  }
  if (distance(from, finger) < 0.004) return null

  if (layers === 'all') {
    const past = (end: Point) => sideOf(lineBringing(from, finger), end)
    const end = [...ends].sort((a, b) => past(b) - past(a))
      .find((p) => distance(p, from) > 0.01 && past(p) > -MAGNET && (symmetric || past(p) < MAGNET))
    if (end) {
      const reach = distance(from, end)
      const away = distance(finger, end)
      if (away < 0.002) return null
      const swung: Point = [
        end[0] + (finger[0] - end[0]) * reach / away, end[1] + (finger[1] - end[1]) * reach / away,
      ]
      const onLine: Point = [0, end[1] + Math.sign(swung[1] - end[1]) * reach]
      const to = [onLine, ...marks.filter((p) => Math.abs(distance(p, end) - reach) < 1e-4)]
        .find((p) => distance(p, swung) < MAGNET) ?? swung
      const line = lineBringing(from, to)
      return symmetric && ends.some((p) => sideOf(line, p) > 1e-6) ? null : to
    }
  }
  const mark = marks.find((p) => distance(p, finger) < MAGNET)
  return mark ?? (Math.abs(finger[0]) < MAGNET ? [0, finger[1]] : finger)
}

/** An edge moves straight in, and with a twin on the other side no farther than the centre. */
function slide(paper: Paper, from: Point, inward: Point, finger: Point, ends: Point[]): Point | null {
  const along = (p: Point) => (p[0] - from[0]) * inward[0] + (p[1] - from[1]) * inward[1]
  const reach = Math.min(...ends.map((p) => 2 * along(p)))
  const pulled = along(finger)
  const mark = [...corners(paper), ...ends].map(along)
    .filter((d) => d > 0.004 && Math.abs(d - pulled) < MAGNET)
    .sort((a, b) => Math.abs(a - pulled) - Math.abs(b - pulled))[0]
  const size = Math.min(mark ?? pulled, reach)
  return size < 0.004 ? null : [from[0] + inward[0] * size, from[1] + inward[1] * size]
}

/** The top and bottom of the paper on the centre line, if it lies there. */
export function centreEnds(paper: Paper): Point[] {
  const heights = paper.faces.flatMap((face) => {
    const shape = outline(face)
    return shape.flatMap((p, i) => {
      const q = shape[(i + 1) % shape.length]!
      if (Math.abs(p[0]) < 1e-6) return [p[1]]
      return p[0] * q[0] < 0 ? [p[1] + (q[1] - p[1]) * p[0] / (p[0] - q[0])] : []
    })
  })
  return heights.length ? [[0, Math.max(...heights)], [0, Math.min(...heights)]] : []
}

// Wings ---------------------------------------------------------------------

const extent = (halved: Paper) => {
  const points = corners(halved)
  const ys = points.map((p) => p[1])
  // The narrower half decides how far out a crease can run and still leave two wings.
  const reaches = [true, false].map((moved) => -Math.min(0, ...halved.faces.flatMap((face, i) =>
    halved.latest!.moved.includes(i) === moved ? outline(face).map((p) => p[0]) : [])))
  return { top: Math.max(...ys), bottom: Math.min(...ys), reach: Math.min(...reaches) }
}

/** The two ends of the wing crease, at the height of the nose and of the tail. */
export function wingEnds(halved: Paper, { front, tail }: WingLine): [Point, Point] {
  const { top, bottom } = extent(halved)
  return [[-front, top], [-tail, bottom]]
}

/** Keeps some body under the wings and some wing beside the body. */
export function limitWings(halved: Paper, { front, tail }: WingLine): WingLine {
  const { reach } = extent(halved)
  const most = Math.max(0.012, reach - 0.02, reach * 0.4)
  return {
    front: Math.min(most, Math.max(0.003, front)), tail: Math.min(most, Math.max(0.01, tail)),
  }
}

/** Wing creases that suit most planes, to start from. */
export function usualWings(halved: Paper): WingLine {
  const { top, reach } = extent(halved)
  const nearNose = corners(halved).filter((p) => p[1] > top - 0.002).map((p) => -p[0])
  return limitWings(halved, {
    front: Math.min(0.02, 0.005 + 0.3 * Math.max(...nearNose)), tail: Math.min(0.03, reach * 0.35),
  })
}

export function finish(halved: Paper, wings: WingLine) {
  const [top, bottom] = wingEnds(halved, limitWings(halved, wings))
  return foldWings(halved, lineThrough(top, bottom, wingCorner(halved)))
}

/** Folds a saved design again from a blank sheet. */
export function remake({ wide, acts, wings }: Invention): Paper {
  const halved = acts.reduce((paper, act) => perform(paper, act).at(-1)!, freshSheet(wide))
  return finish(halved, wings).finished
}

const [H, W] = [0.297, 0.105]
/** The classic dart, to take apart and change. */
export const EXAMPLE: readonly Act[] = [
  { kind: 'fold', from: [W, H], to: [0, H - W], layers: 'all', both: true },
  { kind: 'fold', from: [W, H - W], to: [0, H - W * Math.SQRT2], layers: 'all', both: true },
]
