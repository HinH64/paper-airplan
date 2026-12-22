import type { Mat3, Vec3 } from './vec'

/**
 * The contract between folding and flying. SI units throughout.
 *
 * Body frame: +x is the right wing, +y is up, −z is the nose. The origin is the nose tip.
 */
export interface FlightModel {
  mass: number
  centerOfMass: Vec3
  /** About the centre of mass, in the body frame. */
  inertia: Mat3
  strips: Strip[]
  /** Points that can touch the ground: nose, wing tips, keel. */
  contactPoints: Vec3[]
}

export type Side = 'left' | 'right' | 'body'

/** A thin slice of a flat surface, running from its leading to its trailing edge. */
export interface Strip {
  side: Side
  /** Middle of the slice's leading edge. */
  leadingEdge: Vec3
  /** Unit vector from the leading to the trailing edge. */
  chordDir: Vec3
  /** Unit vector; for a wing it points up. */
  normal: Vec3
  chord: number
  width: number
  /** Aspect ratio of the whole surface this slice belongs to. */
  aspectRatio: number
  /** Where lift acts at small angles, as a fraction of the chord. */
  liftPoint: number
}

/** Trailing-edge bend in radians. Positive is up, which raises the nose. */
export interface Trim {
  left: number
  right: number
}
