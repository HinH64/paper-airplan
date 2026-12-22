import { describe, expect, it } from 'vitest'
import { buildDart } from './handDart'
import { apply, area, cut, distance, lineBringing, lineThrough, sideOf, type Point } from '../src/fold/geometry'
import { record, redo, startHistory, undo } from '../src/fold/history'
import {
  crease, creases, defects, fold, layersAt, locate, newSheet, outline, rotatePaper, showsBack,
  turnOver, unfold, type Paper,
} from '../src/fold/paper'
import { dartRecipe, nakamuraRecipe, RECIPES, runRecipe, suzanneRecipe } from '../src/fold/recipes'

const W = 0.21
const H = 0.297
const near = (a: Point, b: Point) => expect(distance(a, b)).toBeLessThan(1e-6)
const corners = (paper: Paper) => paper.faces.flatMap(outline)
const bounds = (paper: Paper) => {
  const [xs, ys] = [0, 1].map((i) => corners(paper).map((p) => p[i]!)) as [number[], number[]]
  return { left: Math.min(...xs), right: Math.max(...xs), bottom: Math.min(...ys), top: Math.max(...ys) }
}
/** Repeatable random numbers. */
function random(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
}

it('cuts a shape without losing or doubling any paper, even along a tiny edge', () => {
  // The last two corners are 0.015 mm apart, on either side of the cut.
  const shape: Point[] = [[0.105, 0.18342], [0.105, 0.297], [0.0000142, 0.297], [0.0000142, 0.296985]]
  const line = lineThrough([0.105, 0.24987], [0.0000142, 0.296991], [0.105, 0])
  const { positive, negative } = cut(shape, (p) => sideOf(line, p))
  expect(area(positive!) + area(negative!)).toBeCloseTo(area(shape), 10)
})

describe('folding', () => {
  it('carries a corner exactly onto its target', () => {
    const target: Point = [0, H - W / 2]
    const paper = fold(newSheet(), { line: lineBringing([W / 2, H], target), grab: [W / 2, H] })
    near(locate(paper, [W / 2, H]), target)
    near(locate(paper, [-W / 2, H]), [-W / 2, H])
    expect(paper.faces).toHaveLength(2)
    expect(showsBack(paper.faces[1]!)).toBe(true)
    expect(defects(paper)).toEqual([])
  })

  it('puts a valley fold on top and a mountain fold underneath', () => {
    const how = { line: lineBringing([W / 2, H], [0, H - W / 2]), grab: [W / 2, H] as Point }
    const spot: Point = [0.02, H - W / 2 + 0.01]
    const over = fold(newSheet(), how)
    const behind = fold(newSheet(), { ...how, direction: 'behind' })
    expect(layersAt(over, spot).map((i) => showsBack(over.faces[i]!))).toEqual([true, false])
    expect(layersAt(behind, spot).map((i) => showsBack(behind.faces[i]!))).toEqual([false, true])
    near(locate(behind, [W / 2, H]), [0, H - W / 2])
    expect(creases(over).map((c) => c.kind)).toEqual(['valley'])
    expect(creases(behind).map((c) => c.kind)).toEqual(['mountain'])
  })

  it('folds only the grabbed layer when it is free to move', () => {
    const half = fold(newSheet(), { line: { normal: [1, 0], offset: 0 }, grab: [0.05, 0.1] })
    const how = { line: lineThrough([-0.05, 0], [-0.05, 1], [-0.1, 0]), grab: [-0.1, 0.1] as Point }
    const one = fold(half, { ...how, layers: 1 })
    const both = fold(half, { ...how, layers: 'all' })
    expect(one.latest!.moved).toHaveLength(1)
    expect(both.latest!.moved).toHaveLength(2)
    near(locate(one, [-W / 2, 0]), [-W / 2, 0])
    near(locate(one, [W / 2, 0]), [W / 2 - 0.1, 0])
  })

  it('takes joined layers along instead of tearing them', () => {
    // Folded in half, then grabbed by the spine: the two layers are one sheet there.
    const half = fold(newSheet(), { line: { normal: [1, 0], offset: 0 }, grab: [0.05, 0.1] })
    const spine = fold(half, {
      line: lineThrough([-0.05, 0], [-0.05, 1], [0, 0]), grab: [-0.01, 0.1], layers: 1,
    })
    expect(spine.latest!.moved).toHaveLength(2)
    expect(defects(spine)).toEqual([])
  })

  it('leaves the original paper untouched and refuses empty grabs', () => {
    const sheet = newSheet()
    const copy = structuredClone(sheet)
    fold(sheet, { line: { normal: [1, 0], offset: 0 }, grab: [0.05, 0.1] })
    expect(sheet).toEqual(copy)
    expect(() => fold(sheet, { line: { normal: [1, 0], offset: 0 }, grab: [-0.05, 0.1] })).toThrow()
    expect(() => fold(sheet, { line: { normal: [1, 0], offset: 0 }, grab: [0.5, 0.1] })).toThrow()
  })
})

describe('opening, turning and undoing', () => {
  const corner = { line: lineBringing([W / 2, H], [0, H - W / 2]), grab: [W / 2, H] as Point }

  it('keeps the crease after opening a fold', () => {
    const paper = crease(newSheet(), corner)
    expect(bounds(paper)).toEqual(bounds(newSheet()))
    expect(creases(paper).map((c) => c.kind)).toEqual(['flat'])
    expect(defects(paper)).toEqual([])
  })

  it('opens several folds, last first, back to a flat creased sheet', () => {
    const stages = runRecipe(nakamuraRecipe())
    let paper = stages.at(-1)!
    while (paper.before) {
      paper = unfold(paper)
      expect(defects(paper)).toEqual([])
    }
    expect(creases(paper).every((c) => c.kind === 'flat')).toBe(true)
    expect(new Set(paper.faces.map(showsBack)).size).toBe(1)
  })

  it('stays turned when a fold is opened after turning', () => {
    const opened = unfold(turnOver(fold(newSheet(), corner)))
    expect(opened.faces.every(showsBack)).toBe(true)
    near(locate(opened, [W / 2, H]), [-W / 2, H])
  })

  it('returns to the start after turning over twice or rotating fully', () => {
    const paper = fold(newSheet(), corner)
    const twice = turnOver(turnOver(paper))
    let spun = paper
    for (let i = 0; i < 4; i++) spun = rotatePaper(spun, Math.PI / 2, [0.02, 0.1])
    for (const same of [twice, spun]) {
      corners(same).forEach((p, i) => near(p, corners(paper)[i]!))
    }
  })

  it('undoes and redoes to identical papers', () => {
    const stages = runRecipe(dartRecipe())
    let history = startHistory(stages[0]!)
    for (const stage of stages.slice(1)) history = record(history, stage)
    for (const stage of [...stages].reverse()) {
      expect(history.present).toBe(stage)
      history = undo(history)
    }
    for (const stage of stages.slice(1)) {
      history = redo(history)
      expect(history.present).toBe(stage)
    }
  })
})

describe('recipes', () => {
  it.each(RECIPES.map((r) => [r.id, r] as const))('%s folds cleanly at every step', (_, recipe) => {
    const stages = runRecipe(recipe)
    expect(stages).toHaveLength(recipe.steps.length + 1)
    for (const stage of stages) expect(defects(stage)).toEqual([])
  })

  it('folds the dart into the shape and balance the flight prototype uses', () => {
    const { wing, body, model } = buildDart()
    const stages = runRecipe(dartRecipe())
    const halved = stages[4]!
    // The prototype measures along the wing crease, 11.25° off the spine, and outward from it.
    const angle = Math.PI / 16
    const measure = ([x, y]: Point): Point => {
      const [out, back] = [Math.abs(x), H - y]
      return [back * Math.cos(angle) + out * Math.sin(angle), out * Math.cos(angle) - back * Math.sin(angle)]
    }
    const found = corners(halved).map(measure)
    for (const expected of [wing[0]!, wing[1]!, wing[2]!, body[2]!]) {
      expect(Math.min(...found.map((p) => distance(p, expected)))).toBeLessThan(1e-6)
    }
    expect(Math.abs(balance(halved, measure)[0] - model.centerOfMass[2])).toBeLessThan(2e-4)

    // Both wing edges end on the spine, exactly over each other.
    const finished = stages.at(-1)!
    for (const side of [1, -1]) near(locate(finished, [side * W / 2, H - W / 2]), [0, H - W / Math.SQRT2])
  })

  it("lines up the layers of Suzanne's nose, as its instructions promise", () => {
    const stages = runRecipe(suzanneRecipe())
    // After step five both corners meet on the centre line and the outline is a clean point.
    for (const side of [1, -1]) near(locate(stages[5]!, [side * W / 2, 0]), [side * W / 2, 0])
    const outside = stages[5]!.faces.flatMap(outline).filter(([x, y]) =>
      Math.abs(x) + y > H - W / 2 + 1e-6 || Math.abs(x) > W / 2 + 1e-6)
    expect(outside).toEqual([])
  })

  it('traps both corners of the Nakamura lock under the tip', () => {
    const stages = runRecipe(nakamuraRecipe())
    const locked = stages[6]!
    const tip = locate(locked, [0, H])
    for (const side of [1, -1]) {
      const spot: Point = [side * 0.003, tip[1] - 0.012]
      const layers = layersAt(locked, spot)
      const paperAt = (i: number) => locked.faces[i]!.sheet
      const holdsTip = layers.findIndex((i) => paperAt(i).some((p) => distance(p, [0, H]) < 1e-6))
      const holdsCorner = layers.findIndex((i) => locked.latest!.moved.includes(i) === false && showsBack(locked.faces[i]!) !== showsBack(locked.faces[0]!))
      expect(holdsTip).toBeGreaterThanOrEqual(0)
      expect(holdsCorner).toBeGreaterThan(holdsTip)
    }
    expect(balance(locked, (p) => p)[0]).toBeCloseTo(0, 9)
  })
})

/** Centre of mass of the folded paper, in whatever coordinates `measure` gives. */
function balance(paper: Paper, measure: (p: Point) => Point): Point {
  let [x, y, total] = [0, 0, 0]
  for (const face of paper.faces) {
    const shape = outline(face).map(measure)
    for (let i = 1; i + 1 < shape.length; i++) {
      const triangle = [shape[0]!, shape[i]!, shape[i + 1]!]
      const size = area(triangle)
      total += size
      x += size * (triangle[0]![0] + triangle[1]![0] + triangle[2]![0]) / 3
      y += size * (triangle[0]![1] + triangle[1]![1] + triangle[2]![1]) / 3
    }
  }
  return [x / total, y / total]
}

describe('the defect check itself', () => {
  const halved = fold(newSheet(), { line: { normal: [1, 0], offset: 0 }, grab: [0.05, 0.1] })
  const half = { ...halved, faces: halved.faces }

  it('notices torn, missing and doubled paper', () => {
    const [a, b] = half.faces as [Paper['faces'][number], Paper['faces'][number]]
    const shifted = { ...b, move: [...b.move.slice(0, 4), b.move[4] + 0.01, b.move[5]] as unknown as typeof b.move }
    expect(defects({ ...half, faces: [a, shifted] }).join()).toContain('torn')
    expect(defects({ ...half, faces: [a] }).join()).toContain('area')
    expect(defects({ ...half, faces: [a, b, b] }).join()).toContain('same paper')
  })

  it('notices a layer passing through a crease', () => {
    // Fold the bottom edge up over the halved paper, then slip the lowest layer into the middle.
    const paper = fold(half, { line: lineBringing([-0.05, 0], [-0.05, 0.1]), grab: [-0.05, 0] })
    expect(defects(paper)).toEqual([])
    const [first, ...rest] = paper.faces
    const shuffled = [...rest.slice(0, 2), first!, ...rest.slice(2)]
    expect(defects({ ...paper, faces: shuffled }).join()).toMatch(/pass(es)? through/)
  })
})

it('survives long runs of random folds, turns and openings', () => {
  for (let seed = 1; seed <= 150; seed++) {
    const next = random(seed)
    let paper = newSheet()
    for (let step = 0; step < 7; step++) {
      const choice = next()
      if (choice < 0.12) paper = turnOver(paper)
      else if (choice < 0.24) paper = rotatePaper(paper, next() * 6)
      else if (choice < 0.36 && paper.before) paper = unfold(paper)
      else {
        const face = paper.faces[Math.floor(next() * paper.faces.length)]!
        const grab = outline(face)[Math.floor(next() * face.sheet.length)]!
        const other = paper.faces[Math.floor(next() * paper.faces.length)]!
        const target = apply(other.move, other.sheet[0]!)
        const to: Point = [target[0] + (next() - 0.5) * 0.1, target[1] + (next() - 0.5) * 0.1]
        paper = fold(paper, {
          line: lineBringing(grab, to), grab,
          layers: next() < 0.6 ? 1 : 'all', direction: next() < 0.5 ? 'over' : 'behind',
        })
      }
      expect(defects(paper), `seed ${seed}, step ${step}`).toEqual([])
    }
  }
})
