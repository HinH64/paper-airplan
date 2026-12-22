import { distance, lineBringing, lineThrough, type Point } from './geometry'
import { crease, fold, newSheet, turnOver, type Fold, type Paper } from './paper'

export interface Step {
  /** What to do, in the player's words. */
  text: string
  /** Folds made in this step. `open` ones are pressed and opened again. */
  folds: Array<Fold & { open?: boolean }>
  /** Turn the paper over before folding. */
  turnFirst?: boolean
}

export interface Recipe {
  name: string
  steps: Step[]
}

export function runStep(paper: Paper, step: Step): Paper {
  const start = step.turnFirst ? turnOver(paper) : paper
  return step.folds.reduce((now, { open, ...how }) => (open ? crease : fold)(now, how), start)
}

/** The paper before the first step and after each one. */
export function runRecipe(recipe: Recipe, sheet = newSheet()): Paper[] {
  const stages = [sheet]
  for (const step of recipe.steps) stages.push(runStep(stages.at(-1)!, step))
  return stages
}

const drag = (from: Point, to: Point): Fold => ({ line: lineBringing(from, to), grab: from })
const mirror = ([x, y]: Point): Point => [-x, y]
/** The same drag on the right and on the left. */
const bothSides = (from: Point, to: Point) => [drag(from, to), drag(mirror(from), mirror(to))]

const centreCrease = (width: number, height: number): Step => ({
  text: '左右對摺，壓出中線，再打開。',
  folds: [{ ...drag([width / 2, height], [-width / 2, height]), open: true }],
})

const HALF_AWAY: Step = {
  text: '沿中線向後對摺，摺好的紙角留在外面。',
  folds: [{ line: { normal: [1, 0], offset: 0 }, grab: [0.03, 0.01], direction: 'behind' }],
}

/** Steps from Fold'N Fly's Basic Dart. */
export function dartRecipe(width = 0.21, height = 0.297): Recipe {
  const half = width / 2
  const nose: Point = [0, height]
  const shoulder: Point = [half, height - half]
  // After folding in half the plane lies left of the centre line, slanted edge outward.
  const edge = distance(nose, shoulder) * 0.9
  const EDGE_ANGLE = Math.PI / 8
  const onEdge: Point = [-edge * Math.sin(EDGE_ANGLE), height - edge * Math.cos(EDGE_ANGLE)]
  const wing: Fold = { ...drag(onEdge, [0, height - edge]), layers: 1 }
  const otherWing: Fold = { ...drag(mirror(onEdge), [0, height - edge]), layers: 1 }

  return {
    name: '經典飛鏢',
    steps: [
      centreCrease(width, height),
      { text: '把上方兩角摺到中線。', folds: bothSides([half, height], [0, height - half]) },
      {
        text: '把兩條斜邊再摺到中線。',
        folds: bothSides(shoulder, [0, height - distance(nose, shoulder)]),
      },
      HALF_AWAY,
      { text: '把上層機翼摺下，斜邊對齊機身底邊。', folds: [wing] },
      { text: '翻面，另一邊機翼照樣摺。', folds: [otherWing], turnFirst: true },
    ],
  }
}

/**
 * Steps from the Exploratorium's Nakamura lock. It gives only the one-inch tip; the other
 * measurements are ours, chosen so the corners meet just above the tip's crease.
 */
export function nakamuraRecipe(width = 0.21, height = 0.297): Recipe {
  const half = width / 2
  /** Where the tip folds down, a little below the triangle. */
  const drop = half + 0.01
  const top = height - drop
  const tip: Point = [0, top - drop]
  const lock = 0.0254
  /** Half the width of the blunt nose. */
  const blunt = 0.02
  const corner: Point = [half, top]
  const meet: Point = [0, top - Math.sqrt(half * half - width * blunt)]
  const tipUp: Fold = { ...drag(tip, [0, tip[1] + 2 * lock]), layers: 1 }
  const wing = (side: 1 | -1): Fold => ({
    line: lineThrough([side * blunt, 0], [side * blunt, 1], [side * half, 0]),
    grab: [side * half * 0.95, 0.02],
    layers: 1,
  })

  return {
    name: '中村鎖',
    steps: [
      centreCrease(width, height),
      { text: '把上方兩角摺到中線。', folds: bothSides([half, height], [0, height - half]) },
      { text: '把整個尖端向下摺，摺線比三角形底邊低 1 厘米。', folds: [drag([0, height], tip)] },
      { text: '把尖端向上摺約 2.5 厘米，壓線後再打開。', folds: [{ ...tipUp, open: true }] },
      { text: '把上方兩角摺到中線，機頭留一段平頭。', folds: bothSides(corner, meet) },
      { text: '把尖端沿摺痕向上摺，扣住兩角。', folds: [tipUp] },
      HALF_AWAY,
      { text: '把上層機翼摺下，摺線與機身平行。', folds: [wing(-1)] },
      { text: '翻面，另一邊機翼照樣摺。', folds: [wing(1)], turnFirst: true },
    ],
  }
}
