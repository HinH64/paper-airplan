import type { FlightModel, Side, Strip } from '../src/flight/model'
import type { Mat3, Vec3 } from '../src/flight/vec'

/**
 * Hand-written classic dart, standing in until the folding engine can produce one.
 *
 * Both 22.5° edges start at the nose, and folding a wing down onto the keel puts its crease
 * halfway, at 11.25°. "Along" runs from the nose down that crease; "out" is the distance from
 * it, positive on the wing and negative on the body.
 */
const DEG = Math.PI / 180
const EDGE = 22.5 * DEG
const CREASE = EDGE / 2

export type Point2 = readonly [along: number, out: number]

export interface DartOptions {
  /** Metres. */
  sheetWidth?: number
  sheetLength?: number
  /** Grams per square metre. */
  paperWeight?: number
  /** Radians each wing rises above level. */
  dihedral?: number
  /** Moves the centre of mass toward the nose, in metres. */
  noseWeightShift?: number
}

export interface Dart {
  model: FlightModel
  wing: Point2[]
  body: Point2[]
  dihedral: number
}

export function buildDart(options: DartOptions = {}): Dart {
  const {
    sheetWidth = 0.21, sheetLength = 0.297, paperWeight = 80,
    dihedral = 10 * DEG, noseWeightShift = 0,
  } = options
  const half = sheetWidth / 2

  // A point of the folded half-sheet, x from the centre crease and s from the nose.
  const onCrease = (x: number, s: number): Point2 => {
    const r = Math.hypot(x, s)
    const angle = Math.atan2(x, s) - CREASE
    return [r * Math.cos(angle), r * Math.sin(angle)]
  }
  const nose: Point2 = [0, 0]
  const creaseTail = onCrease(sheetLength * Math.tan(CREASE), sheetLength)
  const wing = [
    nose, onCrease(half, half / Math.tan(EDGE)), onCrease(half, sheetLength), creaseTail,
  ]
  const body = [nose, creaseTail, onCrease(0, sheetLength)]

  // Wings hinge on the crease; the body hangs straight down from it.
  const place = (p: Point2, side: 1 | -1): Vec3 => p[1] >= 0
    ? [side * p[1] * Math.cos(dihedral), p[1] * Math.sin(dihedral), p[0]]
    : [0, p[1], p[0]]

  const masses = sampleSheet(half, sheetLength, paperWeight / 1000)
    .flatMap(([x, s, m]) => {
      const p = onCrease(x, s)
      return [{ at: place(p, 1), m }, { at: place(p, -1), m }]
    })
  const mass = masses.reduce((sum, p) => sum + p.m, 0)
  const paperCenter = [0, 1, 2].map(
    (i) => masses.reduce((sum, p) => sum + p.at[i]! * p.m, 0) / mass,
  ) as unknown as Vec3
  const centerOfMass: Vec3 = [paperCenter[0], paperCenter[1], paperCenter[2] - noseWeightShift]

  const wingArea = 2 * area(wing)
  const wingAspect = (2 * Math.max(...wing.map((p) => p[1]))) ** 2 / wingArea
  const keel = -Math.min(...body.map((p) => p[1]))
  // The wings act as an end plate, so the body works like half of a surface twice as tall.
  const bodyAspect = (2 * keel) ** 2 / (2 * area(body))

  const strips: Strip[] = [
    ...slice(wing, 8, 'right', wingAspect, (p) => place(p, 1),
      [-Math.sin(dihedral), Math.cos(dihedral), 0]),
    ...slice(wing, 8, 'left', wingAspect, (p) => place(p, -1),
      [Math.sin(dihedral), Math.cos(dihedral), 0]),
    ...slice(body, 6, 'body', bodyAspect, (p) => place(p, 1), [1, 0, 0]),
  ]

  return {
    model: {
      mass,
      centerOfMass,
      inertia: inertiaAbout(masses, paperCenter),
      strips,
      contactPoints: [
        ...wing.map((p) => place(p, 1)),
        ...wing.slice(1, 3).map((p) => place(p, -1)),
        place(body[2]!, 1),
      ],
    },
    wing, body, dihedral,
  }
}

/** Spreads the sheet into small masses and folds each through steps 2 and 3. */
function sampleSheet(half: number, sheetLength: number, density: number) {
  const nx = 42
  const ns = 120
  const cell = (half / nx) * (sheetLength / ns) * density
  const out: Array<[x: number, s: number, mass: number]> = []
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < ns; j++) {
      const x = ((i + 0.5) / nx) * half
      const s = ((j + 0.5) / ns) * sheetLength
      const r = Math.hypot(x, s)
      let angle = Math.atan2(x, s)
      for (const crease of [45 * DEG, EDGE]) if (angle > crease) angle = 2 * crease - angle
      out.push([r * Math.sin(angle), r * Math.cos(angle), cell])
    }
  }
  return out
}

function inertiaAbout(masses: Array<{ at: Vec3; m: number }>, c: Vec3): Mat3 {
  let xx = 0, yy = 0, zz = 0, xy = 0, xz = 0, yz = 0
  for (const { at, m } of masses) {
    const x = at[0] - c[0], y = at[1] - c[1], z = at[2] - c[2]
    xx += m * (y * y + z * z)
    yy += m * (x * x + z * z)
    zz += m * (x * x + y * y)
    xy -= m * x * y
    xz -= m * x * z
    yz -= m * y * z
  }
  return [[xx, xy, xz], [xy, yy, yz], [xz, yz, zz]]
}

function area(polygon: Point2[]): number {
  return Math.abs(polygon.reduce((sum, p, i) => {
    const q = polygon[(i + 1) % polygon.length]!
    return sum + p[0] * q[1] - q[0] * p[1]
  }, 0)) / 2
}

/** Cuts a convex outline into slices of equal width, each parallel to the crease. */
function slice(
  polygon: Point2[], count: number, side: Side, aspectRatio: number,
  place: (p: Point2) => Vec3, normal: Vec3,
): Strip[] {
  const outs = polygon.map((p) => p[1])
  const low = Math.min(...outs)
  const width = (Math.max(...outs) - low) / count
  return Array.from({ length: count }, (_, i) => {
    const out = low + (i + 0.5) * width
    const hits = polygon.flatMap((p, k) => {
      const q = polygon[(k + 1) % polygon.length]!
      const crosses = (p[1] - out) * (q[1] - out) < 0
      return crosses ? [p[0] + ((out - p[1]) / (q[1] - p[1])) * (q[0] - p[0])] : []
    })
    const front = Math.min(...hits)
    return {
      side, normal, width, aspectRatio,
      leadingEdge: place([front, out]),
      chordDir: [0, 0, 1],
      chord: Math.max(...hits) - front,
      // On a slender swept surface lift grows with the span, which pushes it aft of the
      // quarter-chord point of an ordinary wing.
      liftPoint: 0.25 + 0.25 / (1 + aspectRatio / 2),
    }
  })
}
