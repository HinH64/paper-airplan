import { describe, expect, it } from 'vitest'
import { describe as facts, flightModel, readPlane, type FoldedPlane, type Setup } from '../src/bridge/plane'
import { build, DELTA, STANDARD } from '../src/fold/delta'
import { fly } from '../src/flight/simulate'
import type { Point } from '../src/fold/geometry'
import { newSheet } from '../src/fold/paper'
import { dartRecipe, nakamuraRecipe, RECIPES, runRecipe, type Craft, type Recipe } from '../src/fold/recipes'
import { begin, commit, currentStep, landing, needsTurn, tasks, turn } from '../src/folding/guide'
import { HALL } from '../src/app/world'
import { buildDart } from './handDart'

const DEG = Math.PI / 180
const setup: Setup = { dihedral: 10 * DEG, clips: 0, clipAt: 0.02 }
const planeOf = (recipe: Recipe) => readPlane(runRecipe(recipe).at(-1)!, recipe.grams)
const dart = planeOf(dartRecipe())
const nakamura = planeOf(nakamuraRecipe())
const flyPlane = (plane = dart, how: Partial<Setup> = {}, skew = 0, speed = 11) =>
  fly(flightModel(plane, { ...setup, ...how }),
    { left: (2 - skew / 2) * DEG, right: (2 + skew / 2) * DEG },
    { speed, elevation: 5 * DEG, height: 1.5 })

const mirror = ([x, y]: Point): Point => [-x, y]
const mirrored = (recipe: Recipe): Recipe => ({
  ...recipe,
  steps: recipe.steps.map((step) => ({
    ...step,
    pulls: step.pulls.map((p) => ({ ...p, from: mirror(p.from), to: mirror(p.to) })),
  })),
})
/** A dart whose first wing was swung this many metres short of its mark, about the nose. */
function crooked(slip: number): Recipe {
  const recipe = dartRecipe()
  const [wing] = recipe.steps[4]!.pulls
  const { to, pivot } = wing!
  const reach = pivot![1] - to[1]
  const angle = slip / reach
  recipe.steps[4]!.pulls = [{
    ...wing!, to: [-reach * Math.sin(angle), pivot![1] - reach * Math.cos(angle)],
  }]
  return recipe
}

/** Folds as a player would, missing every target by up to `slip` metres. */
function foldLoosely(recipe: Recipe, slip: number, seed: number, grams = 80) {
  let state = seed * 2654435761 >>> 0
  const random = () => (state = Math.imul(state ^ state >>> 15, 1 | state) + 0x6d2b79f5 >>> 0) / 2 ** 32
  let session = begin(recipe)
  while (currentStep(session)) {
    if (needsTurn(session)) { session = turn(session); continue }
    const task = tasks(session)[0]!
    const [angle, miss] = [random() * 2 * Math.PI, random() * slip]
    const { to } = task.pull
    session = commit(session, task, landing(task,
      [to[0] + Math.cos(angle) * miss, to[1] + Math.sin(angle) * miss]), { assisted: false })
  }
  return readPlane(session.paper, grams)
}

describe('a folded dart', () => {
  it('matches the hand-written one', () => {
    const made = flightModel(dart, setup)
    const { model } = buildDart()
    expect(made.mass).toBeCloseTo(model.mass, 9)
    for (const i of [0, 1, 2]) {
      expect(made.centerOfMass[i]!).toBeCloseTo(model.centerOfMass[i]!, 4)
      expect(made.inertia[i]![i]! / model.inertia[i]![i]!).toBeCloseTo(1, 2)
    }
    const hand = fly(model, { left: 2 * DEG, right: 2 * DEG }, { speed: 11, elevation: 5 * DEG, height: 1.5 })
    expect(Math.abs(flyPlane().distance / hand.distance - 1)).toBeLessThan(0.02)
    expect(Math.abs(flyPlane().drift)).toBeLessThan(0.01)
  })

  it('veers when a wing is folded crooked, and trimming brings it back', () => {
    const plane = planeOf(crooked(0.004))
    const { drift } = flyPlane(plane)
    expect(Math.abs(drift)).toBeGreaterThan(0.5)
    // The app tells the player which way: the wing that meets the air more steeply rises.
    expect(Math.sign(drift)).toBe(-Math.sign(facts(plane).twist))
    const trims = Array.from({ length: 41 }, (_, i) => Math.abs(flyPlane(plane, {}, (i - 20) / 10).drift))
    expect(Math.min(...trims)).toBeLessThan(Math.abs(drift) * 0.3)
  })

  it('veers the other way when folded in a mirror', () => {
    const one = flyPlane(planeOf(crooked(0.004)))
    const other = flyPlane(planeOf(mirrored(crooked(0.004))))
    expect(other.drift).toBeCloseTo(-one.drift, 3)
    expect(other.distance).toBeCloseTo(one.distance, 3)
  })

  it('is held steadier by raised wings', () => {
    const plane = planeOf(crooked(0.001))
    const drift = (dihedral: number) => Math.abs(flyPlane(plane, { dihedral: dihedral * DEG }).drift)
    expect(drift(25)).toBeLessThan(drift(10) * 0.6)
  })
})

describe('paper clips', () => {
  it('add weight where they are put', () => {
    const plain = flightModel(dart, setup)
    const nose = flightModel(dart, { ...setup, clips: 2, clipAt: 0.02 })
    const tail = flightModel(dart, { ...setup, clips: 2, clipAt: 0.25 })
    expect(nose.mass - plain.mass).toBeCloseTo(0.0008, 9)
    expect(nose.centerOfMass[2]).toBeLessThan(plain.centerOfMass[2] - 0.01)
    expect(tail.centerOfMass[2]).toBeGreaterThan(plain.centerOfMass[2] + 0.01)
  })

  it('make the plane dive from the nose', () => {
    expect(flyPlane(dart, { clips: 3 }).distance).toBeLessThan(flyPlane().distance * 0.8)
  })

  it('stay on a plane shorter than the slider', () => {
    const model = flightModel(nakamura, { ...setup, clips: 1, clipAt: 0.25 })
    expect(Number.isFinite(model.centerOfMass[1])).toBe(true)
    expect(model.centerOfMass[2]).toBeLessThan(0.1)
  })
})

describe('the three designs, as they come', () => {
  const all: Array<[Craft, FoldedPlane]> = [
    ...RECIPES.map((recipe): [Craft, FoldedPlane] => [recipe, planeOf(recipe)]),
    [DELTA, readPlane(build(STANDARD).finished, DELTA.grams)],
  ]
  const throwAt = (speed: number) => Object.fromEntries(all.map(([recipe, plane]) => [recipe.id,
    fly(flightModel(plane, setup), { left: recipe.bend * DEG, right: recipe.bend * DEG },
      { speed, elevation: 5 * DEG, height: 1.5 })]))

  it('suit different throws', () => {
    const [soft, hard] = [throwAt(7), throwAt(14)]
    // The Nakamura lock floats on a gentle throw and loses control on a hard one.
    expect(soft.nakamura!.airTime).toBeGreaterThan(1.5 * Math.max(soft.dart!.airTime, soft['long-wind']!.airTime))
    expect(hard.nakamura!.distance).toBeLessThan(0.75 * hard.dart!.distance)
    // The delta needs the hard one, and then goes farthest.
    expect(hard['long-wind']!.distance).toBeGreaterThan(hard.dart!.distance + 2)
    expect(soft['long-wind']!.distance).toBeLessThan(soft.nakamura!.distance * 0.8)
  })

  it('stay inside the hall however they are thrown', () => {
    for (const [, plane] of all) {
      for (const dihedral of [0, 25]) {
        const model = flightModel(plane, { ...setup, dihedral: dihedral * DEG })
        for (const elevation of [5, 30, 75]) for (const bend of [1, 6, 15]) for (const skew of [0, 0.6, 5]) {
          const trim = { left: (bend - skew / 2) * DEG, right: (bend + skew / 2) * DEG }
          for (const { position: [x, y, z] } of fly(model, trim, { speed: 18, elevation: elevation * DEG, height: 1.5 }).path) {
            expect(Math.abs(x)).toBeLessThan(HALL.side - 1)
            expect(y).toBeLessThan(HALL.ceiling - 1.2)
            expect(z).toBeGreaterThan(HALL.far + 2)
            expect(z).toBeLessThan(HALL.behind - 1)
          }
        }
      }
    }
  }, 20000)
})

describe('a folded Nakamura lock', () => {
  it('flies slower and stays up longer than the dart', () => {
    const glide = flyPlane(nakamura, {}, 0, 8)
    expect(glide.distance).toBeGreaterThan(8)
    expect(glide.airTime).toBeGreaterThan(flyPlane(dart, {}, 0, 8).airTime * 1.3)
  })
})

describe('any plane a player can finish', () => {
  it.each(RECIPES.map((r) => [r.id, r] as const))('%s can be opened and thrown', (_, recipe) => {
    for (let seed = 1; seed <= 25; seed++) {
      const plane = foldLoosely(recipe, 0.009, seed, recipe.grams)
      const model = flightModel(plane, setup)
      expect(model.mass).toBeCloseTo(0.21 * 0.297 * recipe.grams / 1000, 8)
      expect(Math.abs(facts(plane).twist)).toBeLessThan(6 * DEG)
      const result = flyPlane(plane)
      expect(result.distance).toBeGreaterThan(1)
      expect(result.distance).toBeLessThan(25)
    }
  })

  it('survives being saved', () => {
    expect(JSON.parse(JSON.stringify(dart))).toEqual(dart)
  })

  it('must have two wings', () => {
    expect(() => readPlane(newSheet())).toThrow()
    expect(() => readPlane(runRecipe(dartRecipe()).at(-2)!)).toThrow()
  })
})
