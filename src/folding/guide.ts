import { area, cut, distance, lineThrough, middleOf, sideOf, type Point, type Polygon } from '../fold/geometry'
import { canUnfold, fold, layersAt, newSheet, outline, turnOver, unfold, type Paper } from '../fold/paper'
import { foldOf, runPull, type Pull, type Recipe, type Step } from '../fold/recipes'

/** Metres. Inside this distance the target draws the corner in, the closer the stronger. */
export const SNAP = 0.006
/** A corner let go farther from its target than this goes back. */
export const TOLERANCE = 0.009
/** A crease may move aside by this much to stay clear of paper it should not carry. */
const DODGE = 0.012
const DODGE_STEP = 0.0005

export interface FoldRecord {
  step: number
  /** Metres between where the corner went and where it belonged. */
  miss: number
  /** Share of the crease that was pressed, 0 to 1. */
  pressed: number
  /** Made by the game rather than the player. */
  assisted: boolean
}

/** Progress through a recipe on real, imperfect paper. Never changed in place. */
export interface Session {
  recipe: Recipe
  paper: Paper
  step: number
  /** Pulls of the current step already made. */
  made: readonly number[]
  /** Whether the turn this step begins with has been done. */
  turned: boolean
  records: readonly FoldRecord[]
  previous: Session | null
}

export interface Task {
  index: number
  /** The recipe's pull, starting from where the corner really is. */
  pull: Pull
  exact: ExactPull
}

/** What a pull takes hold of when every fold before it is perfect, on the original sheet. */
interface ExactPull {
  corner: Point
  lifted: Polygon[]
}

export const begin = (recipe: Recipe): Session =>
  ({ recipe, paper: newSheet(), step: 0, made: [], turned: false, records: [], previous: null })

export const currentStep = (session: Session): Step | undefined => session.recipe.steps[session.step]
export const needsTurn = (session: Session) => Boolean(currentStep(session)?.turnFirst && !session.turned)
export const turn = (session: Session): Session =>
  ({ ...session, paper: turnOver(session.paper), turned: true })

/** The folds the player can make now. */
export function tasks(session: Session): Task[] {
  if (needsTurn(session)) return []
  return (currentStep(session)?.pulls ?? []).flatMap((pull, index) => {
    if (session.made.includes(index)) return []
    const exact = exactPulls(session.recipe)[session.step]![index]!
    const from = realCorner(session.paper, pull.from, exact.corner)
    const task = { index, pull: { ...pull, from }, exact }
    // A corner held by its pivot can only reach the target's direction, not always its distance.
    return [{ ...task, pull: { ...task.pull, to: landing(task, pull.to) } }]
  })
}

const known = new WeakMap<Recipe, ExactPull[][]>()

function exactPulls(recipe: Recipe): ExactPull[][] {
  let steps = known.get(recipe)
  if (steps) return steps
  let paper = newSheet()
  steps = recipe.steps.map((step) => {
    if (step.turnFirst) paper = turnOver(paper)
    return step.pulls.map((pull): ExactPull => {
      const top = paper.faces[layersAt(paper, pull.from)[0]!]!
      const spots = outline(top)
      const nearest = spots.reduce((best, p, i) =>
        distance(p, pull.from) < distance(spots[best]!, pull.from) ? i : best, 0)
      const result = fold(paper, foldOf(pull))
      paper = runPull(paper, pull)
      return {
        corner: top.sheet[nearest]!,
        lifted: result.latest!.moved.map((i) => result.faces[i]!.sheet),
      }
    })
  })
  known.set(recipe, steps)
  return steps
}

/** The visible corner that best matches the one meant, by place and by which bit of paper it is. */
function realCorner(paper: Paper, ideal: Point, onSheet: Point): Point {
  return paper.faces.flatMap((face, layer) => outline(face).flatMap((point, i) =>
    layersAt(paper, point)[0] === layer
      ? [{ point, score: distance(point, ideal) + distance(face.sheet[i]!, onSheet) }]
      : [])).sort((a, b) => a.score - b.score)[0]!.point
}

/** Eases a corner toward its target without ever quite removing the player's own error. */
export function snap(at: Point, target: Point): Point {
  const miss = distance(at, target)
  if (miss >= SNAP) return at
  const keep = miss / SNAP
  return [target[0] + (at[0] - target[0]) * keep, target[1] + (at[1] - target[1]) * keep]
}

export const closeEnough = (at: Point, target: Point) => distance(at, target) <= TOLERANCE

/** Where a corner pulled toward a point really goes: held by its pivot, it can only swing. */
export function landing({ pull: { from, pivot } }: Task, at: Point): Point {
  if (!pivot) return at
  const reach = distance(at, pivot)
  if (reach < 1e-6) return from
  const k = distance(from, pivot) / reach
  return [pivot[0] + (at[0] - pivot[0]) * k, pivot[1] + (at[1] - pivot[1]) * k]
}

/**
 * The paper with this corner laid at a point, still folded even if the step will open it.
 *
 * After sloppy folds the exact crease can clip the spine or a neighbouring flap, which would
 * drag along paper that should stay. Hands feel that and fold just beside it, and so does this.
 */
export function folded(paper: Paper, task: Task, at: Point): Paper {
  const { pull, exact } = task
  const how = foldOf({ ...pull, to: landing(task, at) })
  const enough = exact.lifted.reduce((sum, shape) => sum + area(shape), 0) * 0.2
  let best = fold(paper, how)
  let least = strayPaper(best, exact.lifted)
  for (let aside = DODGE_STEP; least > enough && aside <= DODGE; aside += DODGE_STEP) {
    const line = { ...how.line, offset: how.line.offset + aside }
    if (sideOf(line, how.grab) <= DODGE_STEP) break
    const attempt = fold(paper, { ...how, line })
    const stray = strayPaper(attempt, exact.lifted)
    if (stray < least) [best, least] = [attempt, stray]
  }
  return best
}

/** Square metres carried by the latest fold that the recipe would have left behind. */
function strayPaper(paper: Paper, intended: Polygon[]): number {
  return paper.latest!.moved.reduce((sum, i) => {
    const { sheet } = paper.faces[i]!
    return sum + area(sheet) - intended.reduce((shared, shape) => shared + sharedArea(sheet, shape), 0)
  }, 0)
}

function sharedArea(a: Polygon, b: Polygon): number {
  const inside = middleOf(b)
  let rest: Polygon | null = a
  for (let i = 0; i < b.length && rest; i++) {
    const [p, q] = [b[i]!, b[(i + 1) % b.length]!]
    if (distance(p, q) < 1e-5) continue
    const edge = lineThrough(p, q, inside)
    rest = cut(rest, (r) => sideOf(edge, r)).positive
  }
  return rest ? area(rest) : 0
}

export function commit(
  session: Session, task: Task, at: Point, how: { pressed: number; assisted: boolean },
): Session {
  const result = folded(session.paper, task, at)
  const step = currentStep(session)!
  const made = [...session.made, task.index]
  const finished = made.length === step.pulls.length
  return {
    ...session,
    paper: task.pull.open && canUnfold(result) ? unfold(result) : result,
    step: session.step + (finished ? 1 : 0),
    made: finished ? [] : made,
    turned: finished ? false : session.turned,
    records: [...session.records, { step: session.step, miss: distance(landing(task, at), task.pull.to), ...how }],
    previous: session,
  }
}

export interface Summary {
  own: number
  total: number
  /** Metres; zero when every fold was assisted. */
  averageMiss: number
  worst: FoldRecord | null
  pressed: number
}

export function summarize({ records }: Session): Summary {
  const own = records.filter((r) => !r.assisted)
  const mean = (values: number[]) => values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0
  return {
    own: own.length,
    total: records.length,
    averageMiss: mean(own.map((r) => r.miss)),
    worst: own.reduce<FoldRecord | null>((w, r) => (w && w.miss >= r.miss ? w : r), null),
    pressed: mean(own.map((r) => r.pressed)),
  }
}
