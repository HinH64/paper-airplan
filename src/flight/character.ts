import { totalLoad } from './aero'
import type { FlightModel, Trim } from './model'
import { GRAVITY } from './simulate'

export interface Character {
  /**
   * How far the centre of mass sits ahead of the point where lift changes act, as a share of the
   * wing's average length from front to back. Negative planes tumble.
   */
  stability: number
  /** Metres per second at which it glides steadily by itself, or null if it cannot. */
  cruise: number | null
}

const DEG = Math.PI / 180

/** Works out how a plane will behave without flying it. */
export function character(model: FlightModel, trim: Trim): Character {
  // Every load grows with speed squared, so one metre per second tells the whole story.
  const at = (angle: number) => {
    const { force, torque } = totalLoad(model, trim, [0, -Math.sin(angle), -Math.cos(angle)], [0, 0, 0])
    return { lift: force[1], pitch: torque[0] }
  }
  const wings = model.strips.filter((s) => s.side !== 'body')
  const size = wings.reduce((sum, s) => sum + s.chord * s.width, 0)
  const tips = wings.map((s) => s.leadingEdge[0])
  const chord = size / (Math.max(...tips) - Math.min(...tips))

  const [low, high] = [at(1 * DEG), at(5 * DEG)]
  const stability = -(high.pitch - low.pitch) / (high.lift - low.lift) / chord

  for (let angle = 0; angle < 20; angle += 0.25) {
    const [one, two] = [at(angle * DEG), at((angle + 0.25) * DEG)]
    if (one.pitch < 0 || two.pitch >= 0) continue
    const lift = one.lift + (two.lift - one.lift) * one.pitch / (one.pitch - two.pitch)
    return { stability, cruise: lift > 0 ? Math.sqrt(model.mass * GRAVITY / lift) : null }
  }
  return { stability, cruise: null }
}
