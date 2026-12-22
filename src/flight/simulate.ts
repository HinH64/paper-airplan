import { totalLoad } from './aero'
import type { FlightModel, Trim } from './model'
import {
  add, axisAngle, conjugate, cross, invert, mulMat, mulQuat, normalizeQuat, rotate, scale, sub,
  type Mat3, type Quat, type Vec3,
} from './vec'

export const GRAVITY = 9.81
export const STEP = 1 / 960

export interface FlightState {
  time: number
  /** Centre of mass, world frame: +y up, the throw goes toward −z. */
  position: Vec3
  velocity: Vec3
  attitude: Quat
  /** Radians per second, body frame. */
  spin: Vec3
}

export interface Throw {
  speed: number
  /** Radians above the horizon. */
  elevation: number
  height: number
}

export function launch({ speed, elevation, height }: Throw): FlightState {
  const attitude = axisAngle([1, 0, 0], elevation)
  return {
    time: 0,
    position: [0, height, 0],
    velocity: rotate(attitude, [0, 0, -speed]),
    attitude,
    spin: [0, 0, 0],
  }
}

export class Simulator {
  private readonly inverseInertia: Mat3

  constructor(readonly model: FlightModel, readonly trim: Trim, public state: FlightState) {
    this.inverseInertia = invert(model.inertia)
  }

  /** Advances one fixed step. */
  step(dt = STEP): void {
    const { model } = this
    const { attitude, spin } = this.state
    const bodyVelocity = rotate(conjugate(attitude), this.state.velocity)
    const { force, torque } = totalLoad(model, this.trim, bodyVelocity, spin)

    const acceleration = add(scale(rotate(attitude, force), 1 / model.mass), [0, -GRAVITY, 0])
    const gyroscopic = cross(spin, mulMat(model.inertia, spin))
    const nextSpin = add(spin, scale(mulMat(this.inverseInertia, sub(torque, gyroscopic)), dt))
    const velocity = add(this.state.velocity, scale(acceleration, dt))

    const turn = mulQuat(attitude, [nextSpin[0], nextSpin[1], nextSpin[2], 0])
    this.state = {
      time: this.state.time + dt,
      position: add(this.state.position, scale(velocity, dt)),
      velocity,
      attitude: normalizeQuat([
        attitude[0] + turn[0] * dt / 2,
        attitude[1] + turn[1] * dt / 2,
        attitude[2] + turn[2] * dt / 2,
        attitude[3] + turn[3] * dt / 2,
      ]),
      spin: nextSpin,
    }
  }

  /** The body-frame point in world coordinates. */
  toWorld(point: Vec3): Vec3 {
    const { position, attitude } = this.state
    return add(position, rotate(attitude, sub(point, this.model.centerOfMass)))
  }

  /** The lowest contact point once any part has reached the floor, otherwise null. */
  touchdown(): Vec3 | null {
    let lowest: Vec3 | null = null
    for (const point of this.model.contactPoints) {
      const world = this.toWorld(point)
      if (world[1] <= 0 && (!lowest || world[1] < lowest[1])) lowest = world
    }
    return lowest
  }
}

export interface FlightResult {
  /** Distance down the hall to first contact. Sideways or backward travel does not count. */
  distance: number
  /** Positive is to the right of the throw. */
  drift: number
  airTime: number
  maxHeight: number
  path: FlightState[]
}

export function measure(path: FlightState[], landing: Vec3): FlightResult {
  return {
    distance: Math.max(0, -landing[2]),
    drift: landing[0],
    airTime: path.at(-1)?.time ?? 0,
    maxHeight: path.reduce((top, s) => Math.max(top, s.position[1]), 0),
    path,
  }
}

/** Runs a whole flight at once. The app steps a Simulator itself so it can draw each frame. */
export function fly(model: FlightModel, trim: Trim, t: Throw, maxTime = 30): FlightResult {
  const sim = new Simulator(model, trim, launch(t))
  const path = [sim.state]
  let landing = sim.touchdown()
  for (let i = 1; !landing && sim.state.time < maxTime; i++) {
    sim.step()
    if (i % 16 === 0) path.push(sim.state)
    landing = sim.touchdown()
  }
  path.push(sim.state)
  return measure(path, landing ?? sim.state.position)
}
