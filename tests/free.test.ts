import { describe, expect, it } from 'vitest'
import { flightModel, readPlane } from '../src/bridge/plane'
import { fly } from '../src/flight/simulate'
import {
  aim, EXAMPLE, finish, freshSheet, handles, limitWings, perform, remake, usualWings, type Act,
} from '../src/fold/free'
import { distance, type Point } from '../src/fold/geometry'
import { defects, outline, type Paper } from '../src/fold/paper'
import { dartRecipe, nakamuraRecipe, runRecipe, type Recipe } from '../src/fold/recipes'
import { readStroke } from '../src/fold/scissors'

const DEG = Math.PI / 180
const [W, H] = [0.105, 0.297]
const setup = { dihedral: 10 * DEG, clips: 0, clipAt: 0.02 }
const trim = { left: 2 * DEG, right: 2 * DEG }
const near = (a: Point, b: Point) => expect(distance(a, b), `${a} is not ${b}`).toBeLessThan(1e-4)
const run = (paper: Paper, act: Act | null) => perform(paper, act!).at(-1)!

function random(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
}

/** Drags the handle nearest one point to near another, as a finger would. */
function drag(paper: Paper, from: Point, to: Point, symmetric = true): Paper {
  const handle = handles(paper).reduce((a, b) => (distance(b.at, from) < distance(a.at, from) ? b : a))
  near(handle.at, from)
  return run(paper, aim(paper, handle, [to[0] + 0.002, to[1] - 0.002], symmetric))
}
/** Two papers with the same outline points. */
function alike(paper: Paper, recipe: Recipe, stage: number) {
  const other = runRecipe(recipe)[stage]!.faces.flatMap(outline)
  for (const p of paper.faces.flatMap(outline)) {
    expect(Math.min(...other.map((q) => distance(p, q))), `${p}`).toBeLessThan(5e-4)
  }
}

describe('handles', () => {
  it('sit on every corner and edge of a blank sheet', () => {
    const found = handles(freshSheet(false))
    expect(found.filter((h) => !h.inward)).toHaveLength(4)
    expect(found.filter((h) => h.inward)).toHaveLength(4)
    for (const { at, inward } of found) if (inward) expect(inward[0] * -at[0] + inward[1] * (H / 2 - at[1])).toBeGreaterThan(0)
  })

  it('follow the outline after folding and cutting, the same on both sides', () => {
    let paper = drag(freshSheet(false), [W, H], [0, H - W])
    paper = drag(paper, [0, H], [0, 0.1])
    paper = drag(paper, [0.0995, 0.1975], [0.02, 0.12])
    const lines = readStroke(paper, [[-0.13, 0.05], [-0.06, -0.02]])!
    paper = run(paper, { kind: 'cut', lines, both: true })
    const rim = handles(paper).filter((h) => h.layers === 'all')
    for (const { at } of rim) {
      expect(rim.some((h) => distance(h.at, [-at[0], at[1]]) < 0.001), `${at}`).toBe(true)
    }
    expect(rim.some((h) => distance(h.at, [-W, 0.025]) < 0.001)).toBe(true)
  })

  it('offer the corner of a flap that lies inside the outline', () => {
    const drop = W + 0.01
    let paper = run(freshSheet(false), EXAMPLE[0]!)
    paper = drag(paper, [0, H], [0, H - 2 * drop])
    const flap = handles(paper).find((h) => h.layers === 1 && Math.abs(h.at[0]) < 1e-6)
    expect(flap?.at[1]).toBeCloseTo(H - 2 * drop, 2)
  })
})

describe('inventing', () => {
  it('can fold the classic dart by eye, exactly', () => {
    let paper = drag(freshSheet(false), [W, H], [0, H - W])
    alike(paper, dartRecipe(), 2)
    paper = drag(paper, [W, H - W], [0, H - W * Math.SQRT2])
    alike(paper, dartRecipe(), 3)
  })

  it('can fold the Nakamura lock, whose tip lifts alone', () => {
    const recipe = nakamuraRecipe()
    const drop = W + 0.01
    const exact = (paper: Paper, from: Point, to: Point) => {
      const handle = handles(paper).reduce((a, b) => (distance(b.at, from) < distance(a.at, from) ? b : a))
      return run(paper, aim(paper, handle, to, true))
    }
    const tip: Point = [0, H - 2 * drop]
    let paper = drag(freshSheet(false), [W, H], [0, H - W])
    paper = exact(paper, [0, H], tip)
    paper = exact(paper, [W, H - drop], [0, H - drop - Math.sqrt(W * W - 2 * W * 0.02)])
    paper = exact(paper, tip, [0, tip[1] + 0.0508])
    const { faces, latest } = paper
    // The tip came up over both corners without taking the rest of the paper along.
    expect(latest!.moved.length).toBeLessThan(faces.length / 2)
    const lifted = latest!.moved.flatMap((i) => outline(faces[i]!)).map((p) => p[1])
    expect(Math.max(...lifted)).toBeCloseTo(tip[1] + 0.0508, 3)
    expect(defects(paper)).toEqual([])
    const halved = run(paper, { kind: 'halve' })
    const plane = readPlane(finish(halved, usualWings(halved)).finished)
    expect(fly(flightModel(plane, setup), trim, { speed: 7, elevation: 5 * DEG, height: 1.5 }).distance).toBeGreaterThan(6)
    expect(recipe.id).toBe('nakamura')
  })

  it('stops an even fold before one side is caught up in the other', () => {
    for (const [from, to] of [[[W, H / 2], [-W, H / 2]], [[W, H], [-W, 0.25]]] as Array<[Point, Point]>) {
      const paper = drag(freshSheet(false), from, to)
      const points = paper.faces.flatMap(outline)
      expect(paper.faces).toHaveLength(3)
      expect(Math.max(...points.map((p) => p[0]))).toBeCloseTo(-Math.min(...points.map((p) => p[0])), 4)
    }
  })

  it('folds one side alone when asked', () => {
    const paper = drag(freshSheet(false), [W, H], [0, H - W], false)
    expect(paper.faces).toHaveLength(2)
  })

  it('gives an even plane from even folds', () => {
    const acts: Act[] = [...EXAMPLE, { kind: 'halve' }]
    const model = flightModel(readPlane(remake({ wide: false, acts, wings: { front: 0.005, tail: 0.03 } })), setup)
    expect(Math.abs(model.centerOfMass[0])).toBeLessThan(1e-9)
    const flight = fly(model, trim, { speed: 12, elevation: 5 * DEG, height: 1.5 })
    expect(Math.abs(flight.drift)).toBeLessThan(0.05)
    expect(flight.distance).toBeGreaterThan(9)
  })

  // Split so that the parts can run apart.
  it.each([1, 2, 3, 4, 5, 6])('survives anything a player does (%i)', (part) => {
    let folds = 0
    let halves = 0
    const slivers: string[] = []
    for (let seed = part * 1000; seed < part * 1000 + 60; seed++) {
      const next = random(seed)
      const wide = next() < 0.3
      let paper = freshSheet(wide)
      const acts: Act[] = []
      for (let k = 0; k < 7; k++) {
        const spot = (): Point => [(next() - 0.5) * 0.3, next() * 0.3]
        const choice = next()
        let act: Act | null = null
        if (choice < 0.12) act = { kind: 'turn' }
        else if (choice < 0.25) {
          const lines = readStroke(paper, next() < 0.5 ? [spot(), spot()] : [spot(), spot(), spot()])
          if (lines) act = { kind: 'cut', lines, both: next() < 0.7 }
        } else {
          const all = handles(paper)
          act = aim(paper, all[Math.floor(next() * all.length)]!, spot(), next() < 0.7)
        }
        if (!act) continue
        const after = perform(paper, act).at(-1)!
        if (after.trimmed > 0.8 * 0.297 * 0.21) continue
        paper = after
        acts.push(act)
        if (act.kind === 'fold') folds++
      }
      expect(defects(paper), `seed ${seed}`).toEqual([])
      // Paper that has left the centre line cannot be halved. All other paper must make a plane.
      let halved: Paper
      try { halved = run(paper, { kind: 'halve' }) } catch { continue }
      const wings = limitWings(halved, { front: next() * 0.03, tail: next() * 0.06 })
      halves++
      let plane
      try {
        plane = readPlane(remake({ wide, acts: [...acts, { kind: 'halve' }], wings }))
      } catch (error) {
        // Less than 12 mm on one side of the spine leaves nothing for a wing.
        const reach = (moved: boolean) => -Math.min(...halved.faces.flatMap((face, i) =>
          halved.latest!.moved.includes(i) === moved ? outline(face).map((p) => p[0]) : []))
        if (Math.min(reach(true), reach(false)) > 0.012) slivers.push(`${seed}: ${error}`)
        continue
      }
      const flight = fly(flightModel(plane, setup), trim, { speed: 12, elevation: 10 * DEG, height: 1.5 })
      expect(Number.isFinite(flight.distance + flight.drift + flight.airTime), `seed ${seed}`).toBe(true)
    }
    expect(folds).toBeGreaterThan(100)
    expect(halves).toBeGreaterThan(35)
    expect(slivers).toEqual([])
  }, 60000)
})
