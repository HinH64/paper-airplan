import { describe, expect, it } from 'vitest'
import { GOALS, judge } from '../src/app/goals'
import { flightModel, readPlane } from '../src/bridge/plane'
import { character } from '../src/flight/character'
import { fly } from '../src/flight/simulate'
import {
  build, choices, corner, DELTA, landing, LIMITS, STANDARD, type Design, type Size,
} from '../src/fold/delta'
import { distance, uncovered, type Point } from '../src/fold/geometry'
import { defects, outline } from '../src/fold/paper'
import { readStroke } from '../src/fold/scissors'
import { usable } from '../src/folding/judge'

const DEG = Math.PI / 180
const setup = { dihedral: 10 * DEG, clips: 0, clipAt: 0.02 }
const model = (design: Design) => flightModel(readPlane(build(design).finished, DELTA.grams), setup)
const trim = (bend: number, skew = 0) => ({ left: (bend - skew / 2) * DEG, right: (bend + skew / 2) * DEG })
const throwIt = (design: Design, speed: number, elevation = 5, bend = DELTA.bend, skew = 0) =>
  fly(model(design), trim(bend, skew), { speed, elevation: elevation * DEG, height: 1.5 })
const faults = (design: Design) => Object.values(build(design)).flatMap(defects)

/** Repeatable random numbers. */
function random(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
}

describe('sizes', () => {
  it('fold cleanly at every choice', () => {
    for (const size of Object.keys(LIMITS) as Size[]) {
      for (const { value } of choices(size, STANDARD, build(STANDARD).cut)) {
        expect(faults({ ...STANDARD, [size]: value }), `${size} ${value}`).toEqual([])
      }
    }
  })

  it('put the dragged corner where the red line says', () => {
    const stages = build(STANDARD)
    const after = { band: stages.banded, lean: stages.oneCorner, tail: stages.oneWing }
    for (const size of Object.keys(LIMITS) as Size[]) {
      const at = landing(size, STANDARD, stages.cut)
      const points = after[size].faces.flatMap(outline)
      expect(Math.min(...points.map((p) => distance(p, at))), size).toBeLessThan(1e-6)
      expect(distance(at, corner(size, STANDARD, stages.cut))).toBeGreaterThan(0.01)
    }
  })

  it('change how the plane flies', () => {
    const wide = { ...STANDARD, lean: 44 }
    const [slow, fast] = [wide, STANDARD].map((d) => character(model(d), trim(DELTA.bend)))
    expect(slow!.cruise!).toBeLessThan(fast!.cruise! - 2)
    expect(slow!.stability).toBeLessThan(fast!.stability - 0.05)
    expect(throwIt(wide, 7).airTime).toBeGreaterThan(1.3 * throwIt(STANDARD, 7).airTime)
    expect(throwIt(STANDARD, 14).distance).toBeGreaterThan(throwIt(wide, 14).distance + 3)
  })
})

describe('scissors', () => {
  const { halved } = build(STANDARD)
  const cutBy = (...stroke: Point[]) => readStroke(halved, stroke)

  it('trim the smaller side along a straight stroke, the same on both wings', () => {
    const lines = cutBy([-0.12, 0.03], [-0.07, -0.01])!
    expect(lines).toHaveLength(1)
    const { finished } = build({ ...STANDARD, cuts: [lines] })
    expect(finished.trimmed).toBeGreaterThan(1e-4)
    expect(finished.trimmed).toBeLessThan(1e-3)
    const { strips } = model({ ...STANDARD, cuts: [lines] })
    const wing = (side: string) => strips.filter((s) => s.side === side).reduce((sum, s) => sum + s.chord * s.width, 0)
    expect(wing('left')).toBeCloseTo(wing('right'), 8)
  })

  it('take a notch out along a bent stroke', () => {
    expect(cutBy([-0.09, -0.01], [-0.07, 0.05], [-0.05, -0.01])).toHaveLength(2)
  })

  it('leave no crease where a notch had to split a face', () => {
    const cuts = [cutBy([-0.09, -0.01], [-0.07, 0.05], [-0.05, -0.01])!]
    const { cut, finished } = build({ ...STANDARD, cuts })
    expect(cut.seams.length).toBeGreaterThan(0)
    const lines = (paper: typeof cut) => paper.faces.flatMap(({ sheet }) => sheet.flatMap((p, k) => {
      const q = sheet[(k + 1) % sheet.length]!
      const at = (t: number): Point => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]
      return uncovered(paper.seams, p, q).map(([s, t]) => [at(s), at(t)] as const)
    }))
    // Above the notch its two halves meet, and nothing is drawn there before or after folding.
    for (const paper of [cut, finished]) {
      for (const [from, to] of cut.seams) {
        const middle: Point = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]
        for (const [a, b] of lines(paper)) {
          const alongside = Math.abs((b[0] - a[0]) * (to[1] - from[1]) - (b[1] - a[1]) * (to[0] - from[0]))
            < 1e-3 * distance(a, b) * distance(from, to)
          const covers = distance(a, middle) + distance(middle, b) < distance(a, b) + 1e-9
          expect(alongside && covers).toBe(false)
        }
      }
    }
    expect(readPlane(finished).left.seams).not.toHaveLength(0)
  })

  it('ignore strokes that miss the paper or are too short', () => {
    expect(cutBy([-0.2, 0.1], [-0.2, 0.2])).toBeNull()
    expect(cutBy([-0.05, 0.1], [-0.052, 0.1])).toBeNull()
    expect(cutBy([-0.05, 0.1])).toBeNull()
  })

  it('leave clean paper whatever is drawn', () => {
    const next = random(7)
    let made = 0
    for (let i = 0; i < 250; i++) {
      let design: Design = {
        band: 0.02 + next() * 0.06, lean: 30 + next() * 18, tail: 0.015 + next() * 0.035, cuts: [],
      }
      for (let k = 0; k < 3; k++) {
        const spot = (): Point => [-0.13 + next() * 0.15, -0.02 + next() * 0.28]
        const lines = readStroke(build(design).cut, next() < 0.5 ? [spot(), spot()] : [spot(), spot(), spot()])
        if (!lines) continue
        const after = { ...design, cuts: [...design.cuts, lines] }
        // The game turns down cuts that leave too little to fly.
        if (!usable(after)) continue
        design = after
        made++
      }
      expect(faults(design), JSON.stringify(design)).toEqual([])
      expect(Number.isFinite(character(model(design), trim(DELTA.bend)).stability)).toBe(true)
    }
    expect(made).toBeGreaterThan(200)
  }, 30000)
})

describe('goals', () => {
  // A tall body turns; the plane as it comes can only fly straight.
  const tall = { ...STANDARD, tail: 0.05 }
  it.each(GOALS.map((goal) => [goal] as const))('$distance m, $side to the side, can be reached', (goal) => {
    const design = goal.side ? tall : STANDARD
    const plane = model(design)
    const hit = [8, 10, 12, 14].some((speed) => [0, 10, 20].some((elevation) =>
      (goal.side ? [1, 2, 3, 5] : [0]).some((skew) => [1.5, 3].some((bend) =>
        judge(fly(plane, trim(bend, Math.sign(goal.side) * skew), { speed, elevation: elevation * DEG, height: 1.5 }), goal).hit))))
    expect(hit).toBe(true)
  })

  it('say which way a miss went', () => {
    const goal = { distance: 10, side: 0, radius: 1 }
    const near = { ...throwIt(STANDARD, 6), distance: 7, drift: 2 }
    expect(judge(near, goal)).toMatchObject({ hit: false, text: '未落在圈內：近了 3.0 米，偏右 2.0 米。' })
  })
})
