import { describe, expect, it } from 'vitest'
import { distance, type Point } from '../src/fold/geometry'
import { defects, outline } from '../src/fold/paper'
import { dartRecipe, nakamuraRecipe, runRecipe } from '../src/fold/recipes'
import {
  begin, closeEnough, commit, needsTurn, SNAP, snap, summarize, tasks, TOLERANCE, turn, type Session,
} from '../src/folding/guide'

/** Repeatable random numbers. */
function random(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
}

/** Follows a recipe to the end, missing every target by up to `slip` metres. */
function play(recipe: ReturnType<typeof dartRecipe>, slip: number, next: () => number): Session {
  let session = begin(recipe)
  for (let guard = 0; session.step < recipe.steps.length; guard++) {
    if (guard > 100) throw new Error('The recipe never finished')
    if (needsTurn(session)) session = turn(session)
    const open = tasks(session)
    const task = open[Math.floor(next() * open.length)]!
    const [angle, miss] = [next() * Math.PI * 2, next() * slip]
    const at: Point = [task.pull.to[0] + Math.cos(angle) * miss, task.pull.to[1] + Math.sin(angle) * miss]
    session = commit(session, task, at, { pressed: 1, assisted: false })
    const found = defects(session.paper)
    if (found.length) throw new Error(`step ${session.step}: ${found.join('; ')}`)
  }
  return session
}

const RECIPES = [['dart', dartRecipe()], ['nakamura', nakamuraRecipe()]] as const

describe('guided folding', () => {
  it.each(RECIPES)('gives the exact %s when every fold is exact', (_, recipe) => {
    const made = play(recipe, 0, () => 0).paper
    const exact = runRecipe(recipe).at(-1)!
    const points = exact.faces.flatMap(outline)
    for (const p of made.faces.flatMap(outline)) {
      expect(Math.min(...points.map((q) => distance(p, q)))).toBeLessThan(1e-6)
    }
  })

  it.each(RECIPES)('always reaches the end of the %s with shaky hands', (_, recipe) => {
    for (let seed = 1; seed <= 60; seed++) {
      const session = play(recipe, TOLERANCE, random(seed))
      const exact = runRecipe(recipe).at(-1)!
      // Every corner still ends up somewhere near where it belongs.
      const reach = (paper: typeof exact) => Math.max(...paper.faces.flatMap(outline).map((p) => p[1]))
      expect(Math.abs(reach(session.paper) - reach(exact)), `seed ${seed}`).toBeLessThan(0.05)
    }
  })

  it('steps back through every fold', () => {
    let session: Session | null = play(dartRecipe(), 0.004, random(5))
    let count = 0
    while (session.previous) { session = session.previous; count++ }
    expect(count).toBe(8)
    expect(session.paper.faces).toHaveLength(1)
  })
})

describe('snapping', () => {
  const target: Point = [0.01, 0.2]
  const off = (mm: number): Point => [target[0] + mm / 1000, target[1]]

  it('shrinks small errors but keeps some of them', () => {
    const small = distance(snap(off(2), target), target)
    expect(small).toBeGreaterThan(0)
    expect(small).toBeLessThan(0.001)
  })

  it('has no jump at its edge and leaves distant corners alone', () => {
    const inside = distance(snap(off(SNAP * 1000 - 0.01), target), target)
    expect(inside).toBeCloseTo(SNAP, 4)
    expect(snap(off(20), target)).toEqual(off(20))
  })

  it('turns away corners dropped far from the target', () => {
    expect(closeEnough(off(8), target)).toBe(true)
    expect(closeEnough(off(12), target)).toBe(false)
  })
})

it('sums up only the player\'s own folds', () => {
  const session = begin(dartRecipe())
  const summary = summarize({
    ...session,
    records: [
      { step: 0, miss: 0.002, pressed: 1, assisted: false },
      { step: 1, miss: 0.004, pressed: 0.5, assisted: false },
      { step: 1, miss: 0, pressed: 1, assisted: true },
    ],
  })
  expect(summary).toMatchObject({ own: 2, total: 3, averageMiss: 0.003, pressed: 0.75 })
  expect(summary.worst?.step).toBe(1)
})
