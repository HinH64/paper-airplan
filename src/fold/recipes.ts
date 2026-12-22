import { apply, distance, lineBringing, lineThrough, reflection, type Point } from './geometry'
import { crease, fold, newSheet, turnOver, type Fold, type Paper } from './paper'

/** One fold: take the corner at `from` and lay it on `to`. */
export interface Pull {
  /** Always a corner of the paper as it lies, since that is what a player can take hold of. */
  from: Point
  to: Point
  layers?: number | 'all'
  /** Press the crease, then open it again. */
  open?: boolean
  /**
   * A point on the crease where the other hand would hold the paper. The corner swings around
   * it, so a slip changes how far the paper turns but not where the crease starts.
   */
  pivot?: Point
}

export interface Step {
  /** What to do, in the player's words. */
  text: string
  /** Turn the paper over before folding. */
  turnFirst?: boolean
  /** Folds of one step touch different corners, so they can be made in any order. */
  pulls: Pull[]
}

export interface Recipe {
  id: string
  name: string
  /** One line on how it flies and how to throw it. */
  about: string
  /** Who designed it, where that is known. */
  designer?: string
  /** Paper weight in grams per square metre. */
  grams: number
  /** Degrees of upward bend on the trailing edges that suit it, to start from. */
  bend: number
  steps: Step[]
}

export const foldOf = ({ from, to, layers = 'all' }: Pull): Fold =>
  ({ line: lineBringing(from, to), grab: from, layers })

export const runPull = (paper: Paper, pull: Pull): Paper =>
  (pull.open ? crease : fold)(paper, foldOf(pull))

export const runStep = (paper: Paper, step: Step): Paper =>
  step.pulls.reduce(runPull, step.turnFirst ? turnOver(paper) : paper)

/** The paper before the first step and after each one. */
export function runRecipe(recipe: Recipe, sheet = newSheet()): Paper[] {
  const stages = [sheet]
  for (const step of recipe.steps) stages.push(runStep(stages.at(-1)!, step))
  return stages
}

const mirror = ([x, y]: Point): Point => [-x, y]
const mirrored = (pull: Pull): Pull => ({
  ...pull, from: mirror(pull.from), to: mirror(pull.to), pivot: pull.pivot && mirror(pull.pivot),
})
const bothSides = (pull: Pull): Pull[] => [pull, mirrored(pull)]

const centreCrease = (half: number, height: number): Step => ({
  text: '左右對摺，壓出中線，再打開。',
  pulls: [{ from: [half, height], to: [-half, height], open: true, pivot: [0, 0] }],
})

/** Turned over first, so the folded corners end up outside and the wings are smooth on top. */
const halve = (half: number, nose: Point): Step => ({
  text: '翻面，再沿中線對摺。',
  turnFirst: true,
  pulls: [{ from: [half, 0], to: [-half, 0], pivot: nose }],
})

/** Steps from Fold'N Fly's Basic Dart. */
export function dartRecipe(width = 0.21, height = 0.297): Recipe {
  const half = width / 2
  const nose: Point = [0, height]
  const shoulder: Point = [half, height - half]
  /** Where the slanted edge ends after the third step. */
  const wingCorner: Point = [-half, height - half / Math.tan(Math.PI / 8)]
  const wing: Pull = {
    from: wingCorner, to: [0, height - distance(nose, wingCorner)], layers: 1, pivot: nose,
  }
  return {
    id: 'dart',
    name: '經典飛鏢',
    about: '又快又直，步驟最少。',
    grams: 80,
    bend: 2,
    steps: [
      centreCrease(half, height),
      {
        text: '把上方兩角摺到中線。',
        pulls: bothSides({ from: [half, height], to: [0, height - half], pivot: nose }),
      },
      {
        text: '把兩條斜邊再摺到中線。',
        pulls: bothSides({ from: shoulder, to: [0, height - distance(nose, shoulder)], pivot: nose }),
      },
      halve(half, nose),
      { text: '把上層機翼摺下，斜邊對齊機身底邊。', pulls: [wing] },
      { text: '翻面，另一邊機翼照樣摺。', turnFirst: true, pulls: [mirrored(wing)] },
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
  const meet: Point = [0, top - Math.sqrt(half * half - width * blunt)]
  const tipUp: Pull = { from: tip, to: [0, tip[1] + 2 * lock], layers: 1 }
  // The wing crease runs parallel to the spine from the corner of the nose.
  const wing: Pull = {
    from: [-half, 0], to: [half - 2 * blunt, 0], layers: 1, pivot: [-blunt, top],
  }

  return {
    id: 'nakamura',
    name: '中村鎖',
    about: '輕輕擲，慢慢飄。太用力會衝高翻倒。',
    grams: 80,
    bend: 3,
    steps: [
      centreCrease(half, height),
      {
        text: '把上方兩角摺到中線。',
        pulls: bothSides({ from: [half, height], to: [0, height - half], pivot: [0, height] }),
      },
      { text: '把整個尖端向下摺到紅圈。', pulls: [{ from: [0, height], to: tip }] },
      { text: '把尖端向上摺約 2.5 厘米，壓線後再打開。', pulls: [{ ...tipUp, open: true }] },
      {
        text: '把上方兩角摺到中線，機頭留一段平頭。',
        pulls: bothSides({ from: [half, top], to: meet, pivot: [blunt, top] }),
      },
      { text: '把尖端沿摺痕向上摺，扣住兩角。', pulls: [tipUp] },
      halve(half, [0, top]),
      { text: '把上層機翼摺下，摺線與機身平行。', pulls: [wing] },
      { text: '翻面，另一邊機翼照樣摺。', turnFirst: true, pulls: [mirrored(wing)] },
    ],
  }
}

/**
 * John Collins's Suzanne, from his steps in Make: magazine, without its tape. They give no
 * measurements for the wing fold, so those are ours. Ask him before using the name in public.
 */
export function suzanneRecipe(width = 0.21, height = 0.297): Recipe {
  const half = width / 2
  /** Where the diagonals cross, which becomes the nose. */
  const nose: Point = [0, height - half]
  /** Where a diagonal meets the side of the sheet. Every slanted fold passes through here. */
  const hip: Point = [half, height - width]
  const leaned = width / Math.SQRT2
  /** Half the paper's width across the nose once both sides are folded in. */
  const brow = half * (1 - Math.tan(Math.PI / 8))
  /** Half the width left at the very top. */
  const crown = half - width * Math.tan(Math.PI / 8)
  /** Depth of the body where the wing crease leaves the leading edge, and at the tail. */
  const front = 0.012
  const tail = 0.03
  const wingStart: Point = [-front, nose[1] - front]
  const crease = lineThrough(wingStart, [-tail, 0], [-half, 0])
  const corner: Point = [-half, 0]
  const wing: Pull = { from: corner, to: apply(reflection(crease), corner), layers: 1, pivot: wingStart }
  const diagonal: Pull = { from: [half, height], to: [-half, height - width], open: true, pivot: [-half, height] }

  return {
    id: 'suzanne',
    name: 'Suzanne',
    about: '用較重的紙，用力擲飛得最遠。',
    designer: 'John Collins',
    // The weight he specifies.
    grams: 100,
    bend: 1.5,
    steps: [
      { text: '把右上角摺到左邊，壓出斜線，再打開。', pulls: [diagonal] },
      { text: '左上角也一樣，壓出另一條斜線，再打開。', pulls: [mirrored(diagonal)] },
      {
        text: '把左右兩邊摺到斜線上。',
        pulls: bothSides({ from: [half, height], to: [half - leaned, hip[1] + leaned], pivot: hip }),
      },
      { text: '在兩條斜線的交點，把頂部向下摺。', pulls: [{ from: [crown, height], to: [crown, height - width] }] },
      {
        text: '沿原有的斜線，把上方兩角摺到中線。',
        pulls: bothSides({ from: [brow, nose[1]], to: [0, nose[1] - brow], pivot: nose }),
      },
      halve(half, nose),
      { text: '把上層機翼摺下，機身留約 3 厘米高。', pulls: [wing] },
      { text: '翻面，另一邊機翼照樣摺。', turnFirst: true, pulls: [mirrored(wing)] },
    ],
  }
}

export const RECIPES: readonly Recipe[] = [dartRecipe(), nakamuraRecipe(), suzanneRecipe()]
