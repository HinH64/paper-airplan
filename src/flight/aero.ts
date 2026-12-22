import type { FlightModel, Strip, Trim } from './model'
import { add, cross, dot, scale, sub, type Vec3 } from './vec'

export const AIR_DENSITY = 1.2

/** Skin friction on both faces plus the drag of thick folded edges and loose layers. */
const PROFILE_DRAG = 0.016
/** Normal-force coefficient of a small plate held square to the wind. */
const BROADSIDE = 1.3
/** Share of the lift slope a bent trailing edge can use, and where that force acts. */
const FLAP_POWER = 0.5
const FLAP_POINT = 0.8

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const smooth = (x: number) => { const t = clamp01(x); return t * t * (3 - 2 * t) }

/** Lift slope per radian (Helmbold), good from slender darts to broad gliders. */
export const liftSlope = (aspectRatio: number) =>
  (2 * Math.PI * aspectRatio) / (2 + Math.sqrt(4 + aspectRatio * aspectRatio))

/** Slender wings stall late because vortices hold the flow; broad ones let go early. */
const stallAngle = (aspectRatio: number) =>
  (32 - 21 * clamp01((aspectRatio - 1) / 4)) * (Math.PI / 180)

/** Lift added by leading-edge vortices, which fades out on broad wings. */
const vortexLift = (aspectRatio: number) => Math.PI * (1 - clamp01((aspectRatio - 1) / 4))

export interface Load { force: Vec3; torque: Vec3 }

/** Force and torque about the centre of mass, all in the body frame. */
export function stripLoad(
  strip: Strip, trim: Trim, centerOfMass: Vec3, velocity: Vec3, spin: Vec3,
): Load {
  const { chord, width, chordDir, normal, aspectRatio } = strip
  const at = (fraction: number) =>
    sub(add(strip.leadingEdge, scale(chordDir, chord * fraction)), centerOfMass)

  // Thin-plate theory: the angle that matters is the one felt at three-quarter chord.
  const wind = scale(add(velocity, cross(spin, at(0.75))), -1)
  const along = dot(wind, chordDir)
  const through = dot(wind, normal)
  const speed = Math.hypot(along, through)
  if (speed < 1e-6) return { force: [0, 0, 0], torque: [0, 0, 0] }

  const sin = through / speed
  const cos = along / speed
  const slope = liftSlope(aspectRatio)
  const angle = Math.asin(Math.min(1, Math.abs(sin)))
  const separated = smooth((angle - stallAngle(aspectRatio) + 0.09) / 0.18)

  const attached = slope * sin * Math.abs(cos) + vortexLift(aspectRatio) * sin * Math.abs(sin)
  const plate = attached * (1 - separated) + BROADSIDE * sin * separated
  // Lift moves from the front of the chord toward the middle as the plate turns broadside.
  // A signed cosine also handles a plane sliding backwards.
  const early = 0.5 - (0.5 - strip.liftPoint) * cos
  const late = 0.5 - 0.1 * cos
  const point = early * (1 - separated) + late * separated

  const pressure = 0.5 * AIR_DENSITY * speed * speed * chord * width
  const plateForce = add(
    scale(normal, pressure * plate),
    scale(chordDir, pressure * PROFILE_DRAG * cos),
  )
  let force = plateForce
  let torque = cross(at(point), plateForce)

  const bend = strip.side === 'body' ? 0 : trim[strip.side]
  if (bend !== 0 && cos > 0) {
    const flap = slope * FLAP_POWER * Math.sin(bend) * cos * cos * (1 - 0.7 * separated)
    const flapForce = add(
      scale(normal, -pressure * flap),
      scale(chordDir, pressure * Math.abs(flap * Math.sin(bend))),
    )
    force = add(force, flapForce)
    torque = add(torque, cross(at(FLAP_POINT), flapForce))
  }

  // Air resisting the strip's own rotation about its span.
  const span = cross(chordDir, normal)
  const rate = dot(spin, span)
  const damping = AIR_DENSITY * width * chord ** 3 *
    (slope / 32 * speed + BROADSIDE / 32 * chord * Math.abs(rate)) * rate
  return { force, torque: sub(torque, scale(span, damping)) }
}

export function totalLoad(model: FlightModel, trim: Trim, velocity: Vec3, spin: Vec3): Load {
  let force: Vec3 = [0, 0, 0]
  let torque: Vec3 = [0, 0, 0]
  for (const strip of model.strips) {
    const load = stripLoad(strip, trim, model.centerOfMass, velocity, spin)
    force = add(force, load.force)
    torque = add(torque, load.torque)
  }
  return { force, torque }
}
