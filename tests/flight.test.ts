import { describe, expect, it } from 'vitest'
import { buildDart, type DartOptions } from '../src/bridge/dart'
import { fly, GRAVITY, launch, Simulator } from '../src/flight/simulate'
import { length, rotate } from '../src/flight/vec'

const DEG = Math.PI / 180
const normalThrow = { speed: 11, elevation: 5 * DEG, height: 1.5 }
const trim = (left: number, right = left) => ({ left: left * DEG, right: right * DEG })
const flyDart = (options: DartOptions = {}, bend = trim(2), t = normalThrow) =>
  fly(buildDart(options).model, bend, t)

/** Degrees the nose points above the horizon at each recorded moment. */
const pitches = (result: ReturnType<typeof fly>) =>
  result.path.map((s) => Math.asin(rotate(s.attitude, [0, 0, -1])[1]) / DEG)

describe('dart geometry', () => {
  const { model, wing } = buildDart()

  it('weighs as much as a sheet of A4', () => {
    expect(model.mass).toBeCloseTo(0.21 * 0.297 * 0.08, 6)
  })

  it("matches Fold'N Fly's measured dart within 10%", () => {
    const wingspan = 2 * Math.max(...wing.map((p) => p[1]))
    const area = model.strips.filter((s) => s.side !== 'body')
      .reduce((sum, s) => sum + s.chord * s.width, 0)
    expect(Math.abs(wingspan / 0.111 - 1)).toBeLessThan(0.1)
    expect(Math.abs(area / 0.01685 - 1)).toBeLessThan(0.1)
    expect(Math.abs(model.centerOfMass[2] / 0.157 - 1)).toBeLessThan(0.1)
  })
})

describe('flight', () => {
  it('carries a normal throw 8–20 m', () => {
    const result = flyDart()
    expect(result.distance).toBeGreaterThan(8)
    expect(result.distance).toBeLessThan(20)
    expect(result.airTime).toBeGreaterThan(1)
    expect(result.airTime).toBeLessThan(2.5)
  })

  it('dives when the centre of mass is too far forward', () => {
    const balanced = flyDart()
    const heavy = flyDart({ noseWeightShift: 0.05 })
    expect(heavy.distance).toBeLessThan(balanced.distance * 0.85)
    // Compare at the same moment: the balanced plane is still flying when the heavy one lands.
    const moment = heavy.path.length - 2
    expect(pitches(heavy)[moment]!).toBeLessThan(pitches(balanced)[moment]! - 10)
  })

  it('loses control when the centre of mass is too far back', () => {
    const result = flyDart({ noseWeightShift: -0.04 })
    expect(Math.max(...pitches(result))).toBeGreaterThan(60)
    expect(result.distance).toBeLessThan(flyDart().distance * 0.6)
  })

  it('flies straight when symmetrical', () => {
    expect(Math.abs(flyDart().drift)).toBeLessThan(0.01)
  })

  it('turns toward the wing whose trailing edge is bent up more, equally both ways', () => {
    const left = flyDart({}, trim(2.5, 1.5))
    const right = flyDart({}, trim(1.5, 2.5))
    expect(left.drift).toBeLessThan(-0.3)
    expect(right.drift).toBeCloseTo(-left.drift, 2)
  })

  it('raises the nose when both trailing edges are bent up', () => {
    const tops = [0, 2, 4, 6].map((bend) => flyDart({}, trim(bend)).maxHeight)
    expect(tops).toEqual([...tops].sort((a, b) => a - b))
    expect(tops[3]! - tops[0]!).toBeGreaterThan(0.5)
  })
})

describe('physics', () => {
  it('never gains energy from still air', () => {
    const { model } = buildDart()
    for (const bend of [trim(2), trim(8, 3)]) {
      const { path } = fly(model, bend, { ...normalThrow, elevation: 30 * DEG })
      const energy = path.map((s) => {
        const [i, spin] = [model.inertia, s.spin]
        const turning = spin.reduce((sum, w, a) =>
          sum + w * (i[a]![0]! * spin[0] + i[a]![1]! * spin[1] + i[a]![2]! * spin[2]), 0) / 2
        return model.mass * (GRAVITY * s.position[1] + length(s.velocity) ** 2 / 2) + turning
      })
      for (let k = 1; k < energy.length; k++) {
        expect(energy[k]!).toBeLessThanOrEqual(energy[k - 1]! * 1.0005)
      }
    }
  })

  it('gives the same flight with a finer time step', () => {
    const { model } = buildDart()
    const after = (steps: number) => {
      const sim = new Simulator(model, trim(2, 2.5), launch(normalThrow))
      for (let i = 0; i < steps; i++) sim.step(1 / steps)
      return sim.state.position
    }
    const coarse = after(960)
    const fine = after(3840)
    for (const axis of [0, 1, 2] as const) expect(Math.abs(coarse[axis] - fine[axis])).toBeLessThan(0.03)
  })

  it('stays finite for wild settings', () => {
    for (const noseWeightShift of [-0.05, 0.06]) {
      for (const dihedral of [-20 * DEG, 45 * DEG]) {
        for (const bend of [trim(-15, 15), trim(15)]) {
          for (const elevation of [-20 * DEG, 75 * DEG]) {
            const result = flyDart({ noseWeightShift, dihedral }, bend, { speed: 18, elevation, height: 1.5 })
            expect(Number.isFinite(result.distance)).toBe(true)
            expect(result.airTime).toBeLessThan(20)
          }
        }
      }
    }
  })
})
