import type { FlightModel, Side, Strip } from '../flight/model'
import { add, cross, dot, scale, sub, type Mat3, type Vec3 } from '../flight/vec'
import { apply, area, covered, sideOf, type Line, type Point } from '../fold/geometry'
import { parentsIn, type Paper } from '../fold/paper'

/**
 * A point on one panel of an opened plane. "Along" runs from the nose down the panel's crease;
 * "out" is the distance from it, positive on a wing and negative on the body.
 */
export type PanelPoint = readonly [along: number, out: number]

export interface Panel {
  /** Pieces of the sheet from the lowest layer to the highest; on the body, outermost first. */
  layers: PanelPoint[][]
  /** Edges between pieces where there is no crease to see. */
  seams?: Array<[PanelPoint, PanelPoint]>
  /** Where the panel's crease starts, in the plane's own frame. */
  start: Vec3
  /** Radians the crease rises toward the nose. Zero unless the two wings were folded unalike. */
  incidence: number
}

/** A folded plane ready to be opened. Plain data, so it can be saved. */
export interface FoldedPlane {
  /** Kilograms per square metre of the sheet it was folded from. */
  sheetWeight: number
  left: Panel
  right: Panel
  /** The two halves of the body, each hanging under its own wing. */
  bodyLeft: Panel
  bodyRight: Panel
}
export type PanelName = 'left' | 'right' | 'bodyLeft' | 'bodyRight'

export const wingOf = (name: PanelName): 'left' | 'right' =>
  name === 'left' || name === 'bodyLeft' ? 'left' : 'right'
const isWing = (name: PanelName) => name === 'left' || name === 'right'
export const PANELS: readonly PanelName[] = ['left', 'right', 'bodyLeft', 'bodyRight']

/**
 * Finds the wings and body of a paper whose last three folds were: in half, one wing, the other
 * wing. The nose must point up the table.
 */
export function readPlane(paper: Paper, gramsPerSquareMetre = 80): FoldedPlane {
  const oneWing = paper.before
  const halved = oneWing?.before
  const flat = halved?.before
  if (!paper.latest || !oneWing?.latest || !halved?.latest || !flat) {
    throw new Error('A plane needs a fold in half and two wings')
  }
  const spine = halved.latest
  const fromAbove = spine.direction === 'over'

  // While the paper is only folded in half it lies in one plane: the body's. Everything is
  // measured there, before the wings swing out of it.
  const inHalved = parentsIn(halved, paper)
  const inOneWing = parentsIn(oneWing, paper)
  const inFlat = parentsIn(flat, paper)
  const movedIsRight = spine.line.normal[0] > 0 === fromAbove
  const wings = [oneWing.latest, paper.latest]
  const pieces = paper.faces.map((face, i) => {
    const points = face.sheet.map((p) => apply(halved.faces[inHalved[i]!]!.move, p))
    return {
      points,
      seams: points.flatMap((p, k): Array<[Point, Point]> => {
        const next = (k + 1) % points.length
        const [x, y] = [points[next]![0] - p[0], points[next]![1] - p[1]]
        return covered(paper.seams, face.sheet[k]!, face.sheet[next]!)
          .map(([s, t]) => [[p[0] + x * s, p[1] + y * s], [p[0] + x * t, p[1] + y * t]])
      }),
      size: area(points),
      right: spine.moved.includes(inHalved[i]!) === movedIsRight,
      wing: paper.latest!.moved.includes(i) ? 1 : oneWing.latest!.moved.includes(inOneWing[i]!) ? 0 : null,
      layer: fromAbove ? inFlat[i]! : -inFlat[i]!,
    }
  }).sort((a, b) => a.layer - b.layer)

  const onRight = [0, 1].map((wing) => pieces.reduce((sum, p) =>
    p.wing === wing ? sum + (p.right ? p.size : -p.size) : sum, 0) > 0)
  if (onRight[0] === onRight[1]) throw new Error('Both wings are on the same side')
  const lines = {
    right: wings[onRight[0] ? 0 : 1]!.line,
    left: wings[onRight[0] ? 1 : 0]!.line,
  }

  // The plane's frame is halfway between the two wing creases, starting level with the nose.
  const forward = {
    left: towardNose(lines.left), right: towardNose(lines.right),
  }
  const middle = unit([forward.left[0] + forward.right[0], forward.left[1] + forward.right[1]])
  const spineSide = spine.line.normal
  const rising: Point = middle[1] * spineSide[0] - middle[0] * spineSide[1] > 0
    ? [-middle[1], middle[0]] : [middle[1], -middle[0]]
  const nose = Math.max(...pieces.flatMap((p) => p.points.map((q) => dot2(q, middle))))
  const starts = { left: atNose(lines.left, middle, nose), right: atNose(lines.right, middle, nose) }
  const origin: Point = [
    (starts.left[0] + starts.right[0]) / 2, (starts.left[1] + starts.right[1]) / 2,
  ]

  const wing = (side: 'left' | 'right'): Panel => {
    const line = lines[side]
    const [ahead, start] = [forward[side], starts[side]]
    const index = onRight[0] === (side === 'right') ? 0 : 1
    const own = pieces.filter((p) => p.wing === index)
    const at = (q: Point): PanelPoint => [dot2(start, ahead) - dot2(q, ahead), sideOf(line, q)]
    return {
      layers: own.map((p) => p.points.map(at)),
      seams: own.flatMap((p) => p.seams.map(([a, b]): [PanelPoint, PanelPoint] => [at(a), at(b)])),
      start: [0, dot2(start, rising) - dot2(origin, rising), 0],
      incidence: Math.atan2(dot2(ahead, rising), dot2(ahead, middle)),
    }
  }
  const body = (right: boolean): Panel => {
    const own = pieces.filter((p) => p.wing === null && p.right === right)
    const at = (q: Point): PanelPoint => [nose - dot2(q, middle), dot2(q, rising) - dot2(origin, rising)]
    return {
      layers: own.map((p) => p.points.map(at)),
      seams: own.flatMap((p) => p.seams.map(([a, b]): [PanelPoint, PanelPoint] => [at(a), at(b)])),
      start: [0, 0, 0],
      incidence: 0,
    }
  }
  return {
    sheetWeight: gramsPerSquareMetre / 1000,
    left: wing('left'), right: wing('right'), bodyLeft: body(false), bodyRight: body(true),
  }
}

const dot2 = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1]
const unit = ([x, y]: Point): Point => [x / Math.hypot(x, y), y / Math.hypot(x, y)]

function towardNose({ normal: [x, y] }: Line): Point {
  return x > 0 ? [-y, x] : [y, -x]
}

/** The point of a crease that is level with the nose. */
function atNose(line: Line, middle: Point, nose: number): Point {
  const ahead = towardNose(line)
  const base: Point = [line.normal[0] * line.offset, line.normal[1] * line.offset]
  const t = (nose - dot2(base, middle)) / dot2(ahead, middle)
  return [base[0] + ahead[0] * t, base[1] + ahead[1] * t]
}

export interface Axes {
  start: Vec3
  /** Unit vectors: from nose to tail along the crease, away from it, and out of the top. */
  aft: Vec3
  out: Vec3
  normal: Vec3
}

/** Where a panel sits once each wing is raised to `dihedral` radians above level. */
export function axesOf(plane: FoldedPlane, name: PanelName, dihedral: number): Axes {
  const { start, incidence } = plane[name]
  const side = wingOf(name) === 'right' ? 1 : -1
  const aft: Vec3 = [0, -Math.sin(incidence), Math.cos(incidence)]
  const up: Vec3 = [0, Math.cos(incidence), Math.sin(incidence)]
  // Each half of the body has its top, unfolded, side against the other half.
  if (!isWing(name)) return { start, aft, out: up, normal: [-side, 0, 0] }
  const [cos, sin] = [Math.cos(dihedral), Math.sin(dihedral)]
  return {
    start, aft,
    out: add([side * cos, 0, 0], scale(up, sin)),
    normal: add([-side * sin, 0, 0], scale(up, cos)),
  }
}

export const locateOn = ({ start, aft, out }: Axes, [along, away]: PanelPoint): Vec3 =>
  add(start, add(scale(aft, along), scale(out, away)))

export interface Setup {
  /** Radians each wing rises above level. */
  dihedral: number
  clips: number
  /** Metres from the nose to the paper clips. */
  clipAt: number
}

/** A small paper clip, in kilograms. */
const CLIP = 0.0004

export function flightModel(plane: FoldedPlane, setup: Setup): FlightModel {
  const axes = Object.fromEntries(
    PANELS.map((name) => [name, axesOf(plane, name, setup.dihedral)]),
  ) as Record<PanelName, Axes>

  const masses = new Masses()
  for (const name of PANELS) {
    for (const layer of plane[name].layers) {
      masses.addSheet(layer.map((p) => locateOn(axes[name], p)), plane.sheetWeight)
    }
  }
  if (setup.clips > 0) masses.addPoint(clipPosition(plane, setup.clipAt), setup.clips * CLIP)

  const cuts = {
    left: slice(plane.left.layers, 8),
    right: slice(plane.right.layers, 8),
    body: slice([...plane.bodyLeft.layers, ...plane.bodyRight.layers], 6),
  }
  const size = (list: Slice[]) => list.reduce((sum, s) => sum + s.chord * s.width, 0)
  const height = (list: Slice[]) => {
    // Scissors can take a whole wing.
    if (!list.length) return 0
    const outs = list.map((s) => s.out)
    return Math.max(...outs) - Math.min(...outs) + (list[0]?.width ?? 0)
  }
  const wingAspect = (height(cuts.left) + height(cuts.right)) ** 2 / (size(cuts.left) + size(cuts.right))
  // The wings act as an end plate, so the body works like half of a surface twice as tall.
  const bodyAspect = (2 * height(cuts.body)) ** 2 / (2 * size(cuts.body))

  const strips = (side: Side, frame: Axes, aspectRatio: number): Strip[] =>
    cuts[side].map(({ front, out, chord, width }) => ({
      side, chord, width, aspectRatio,
      leadingEdge: locateOn(frame, [front, out]),
      chordDir: frame.aft,
      normal: frame.normal,
      // On a slender swept surface lift grows with the span, which pushes it aft of the
      // quarter-chord point of an ordinary wing.
      liftPoint: 0.25 + 0.25 / (1 + aspectRatio / 2),
    }))

  return {
    mass: masses.total,
    centerOfMass: masses.center(),
    inertia: masses.inertia(),
    strips: [
      ...strips('right', axes.right, wingAspect),
      ...strips('left', axes.left, wingAspect),
      ...strips('body', axes.bodyLeft, bodyAspect),
    ],
    contactPoints: PANELS.flatMap((name) =>
      corners(plane[name].layers).map((p) => locateOn(axes[name], p))),
  }
}

/** Clips grip the body halfway down, and never hang past its ends. */
export function clipPosition(plane: FoldedPlane, along: number): Vec3 {
  const body = [...plane.bodyLeft.layers, ...plane.bodyRight.layers]
  const tail = Math.max(...body.flat().map((p) => p[0]))
  const held = Math.min(Math.max(along, 0.005), tail - 0.005)
  const [bottom] = spanAt(body, held, 0) ?? [0]
  return [0, bottom / 2, held]
}

/** Lengths in metres, for telling the player about the plane they made. */
export function describe(plane: FoldedPlane) {
  const reach = (panel: Panel) => Math.max(...panel.layers.flat().map((p) => p[1]))
  return {
    span: reach(plane.left) + reach(plane.right),
    /** Radians the right wing meets the air more steeply than the left. */
    twist: plane.right.incidence - plane.left.incidence,
  }
}

/** The stretch covered by any layer along a line of constant `along` (axis 0) or `out` (axis 1). */
export function spanAt(layers: PanelPoint[][], value: number, axis: 0 | 1): [number, number] | null {
  const other = axis === 0 ? 1 : 0
  const hits = layers.flatMap((layer) => layer.flatMap((p, i) => {
    const q = layer[(i + 1) % layer.length]!
    const [s, t] = [p[axis] - value, q[axis] - value]
    return s * t < 0 || (s === 0 && t !== 0) ? [p[other] + (s / (s - t)) * (q[other] - p[other])] : []
  }))
  return hits.length > 1 ? [Math.min(...hits), Math.max(...hits)] : null
}

interface Slice { front: number; out: number; chord: number; width: number }

/** Cuts a panel's outline into slices of equal width, each parallel to the crease. */
function slice(layers: PanelPoint[][], count: number): Slice[] {
  const outs = layers.flat().map((p) => p[1])
  const low = Math.min(...outs)
  const width = (Math.max(...outs) - low) / count
  return Array.from({ length: count }, (_, i) => {
    const out = low + (i + 0.5) * width
    return stretches(layers, out).map(([front, back]) => ({ front, out, chord: back - front, width }))
  }).flat()
}

/** The paper met along a line parallel to the crease, in separate stretches where it is notched. */
function stretches(layers: PanelPoint[][], out: number): Array<[number, number]> {
  const joined: Array<[number, number]> = []
  const each = layers.flatMap((layer) => [spanAt([layer], out, 1) ?? []].filter((s) => s.length))
  for (const [from, to] of (each as Array<[number, number]>).sort((a, b) => a[0] - b[0])) {
    const last = joined.at(-1)
    if (last && from < last[1] + 1e-4) last[1] = Math.max(last[1], to)
    else joined.push([from, to])
  }
  return joined.filter(([from, to]) => to - from > 0.002)
}

/** The outermost points of a panel, enough to tell when it touches the floor. */
function corners(layers: PanelPoint[][]): PanelPoint[] {
  const points = layers.flat()
  const found = new Set<PanelPoint>()
  for (let i = 0; i < 12; i++) {
    const [x, y] = [Math.cos(i * Math.PI / 6), Math.sin(i * Math.PI / 6)]
    const reach = (p: PanelPoint) => p[0] * x + p[1] * y
    found.add(points.reduce((best, p) => (reach(p) > reach(best) + 1e-6 ? p : best)))
  }
  return [...found]
}

/** Adds up mass exactly, piece by piece. */
class Masses {
  total = 0
  private first: Vec3 = [0, 0, 0]
  private second: Mat3 = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]

  addPoint(at: Vec3, mass: number) {
    this.total += mass
    this.first = add(this.first, scale(at, mass))
    this.second = this.second.map((row, i) => add(row, scale(at, at[i]! * mass))) as unknown as Mat3
  }

  /** A flat convex sheet. A triangle's first and second moments equal those of four points. */
  addSheet(points: Vec3[], density: number) {
    for (let i = 2; i < points.length; i++) {
      const [a, b, c] = [points[0]!, points[i - 1]!, points[i]!]
      const twice = cross(sub(b, a), sub(c, a))
      const mass = Math.sqrt(dot(twice, twice)) / 2 * density
      for (const corner of [a, b, c]) this.addPoint(corner, mass / 12)
      this.addPoint(scale(add(a, add(b, c)), 1 / 3), mass * 3 / 4)
    }
  }

  center = (): Vec3 => scale(this.first, 1 / this.total)

  /** About the centre of mass. */
  inertia(): Mat3 {
    const c = this.center()
    const about = this.second.map((row, i) => sub(row, scale(c, c[i]! * this.total)))
    const trace = about[0]![0]! + about[1]![1]! + about[2]![2]!
    return about.map((row, i) => row.map((v, k) => (i === k ? trace - v : -v))) as unknown as Mat3
  }
}
