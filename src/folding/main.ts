import { distance, type Point } from '../fold/geometry'
import type { Paper } from '../fold/paper'
import { dartRecipe, nakamuraRecipe } from '../fold/recipes'
import {
  begin, closeEnough, commit, currentStep, folded, landing, needsTurn, snap, summarize, tasks, turn,
  type Session, type Task,
} from './guide'
import { hinge, Table } from './table'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const canvas = $<HTMLCanvasElement>('view')
const table = new Table(canvas, $<HTMLCanvasElement>('loupe'))
const calm = matchMedia('(prefers-reduced-motion: reduce)')

/** Pixels: how near a finger must come to a corner, and to a crease it is pressing. */
const REACH = 56
const RUB = 32
/** A fresh fold springs up to this angle until its crease is pressed. */
const SPRUNG = Math.PI * 0.84
const PRESS_PARTS = 24

const RECIPES = [dartRecipe(), nakamuraRecipe()]
let session: Session = begin(RECIPES[0]!)

type Activity =
  | { kind: 'ready' }
  | { kind: 'drag'; task: Task; pointer: number; drop: Point; near: boolean; paper: Paper }
  | { kind: 'press'; task: Task; drop: Point; paper: Paper; crease: [Point, Point]; covered: boolean[]; last: Point | null }
  | { kind: 'moving'; seconds: number; time: number; draw: (t: number) => void; then: () => void }
  | { kind: 'done' }
let activity: Activity = { kind: 'ready' }
let hint = ''

function move(seconds: number, draw: (t: number) => void, then: () => void) {
  table.clearMarks()
  activity = { kind: 'moving', seconds: calm.matches ? 0 : seconds, time: 0, draw, then }
  updatePanel()
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t

// Flow --------------------------------------------------------------------

function ready(message = '') {
  hint = message
  if (needsTurn(session)) {
    const { paper } = session
    move(0.8, (t) => table.show({ ...paper, latest: null }, Math.PI, t), () => {
      session = turn(session)
      ready(message)
    })
    return
  }
  table.clearMarks()
  table.show(session.paper)
  activity = { kind: currentStep(session) ? 'ready' : 'done' }
  if (activity.kind === 'ready') {
    table.setCreases(open().map((task) => hinge(folded(session.paper, task, task.pull.to))), true)
  }
  updatePanel()
}

/** The remaining folds of this step, worked out once per paper. */
let known: { session: Session; tasks: Task[] } | null = null
function open(): Task[] {
  if (known?.session !== session) known = { session, tasks: tasks(session) }
  return known.tasks
}

function letGo(task: Task, drop: Point, paper: Paper) {
  move(0.22, (t) => table.show(paper, mix(Math.PI, SPRUNG, t)), () => {
    activity = {
      kind: 'press', task, drop, paper, crease: hinge(paper),
      covered: Array.from({ length: PRESS_PARTS }, () => false), last: null,
    }
    hint = '沿紅線劃一下，把摺痕壓實。'
    table.setPress(activity.crease, activity.covered)
    updatePanel()
  })
}

function finish(task: Task, drop: Point, paper: Paper, pressed: number, assisted: boolean, from: number) {
  const next = commit(session, task, drop, { pressed, assisted })
  const record = next.records.at(-1)!
  const message = assisted ? '' : `偏差 ${(record.miss * 1000).toFixed(1)} 毫米。下一摺：把黑點拖到紅圈。`
  const settle = () => { session = next; ready(message) }
  move(assisted ? 0.8 : 0.15, (t) => table.show(paper, mix(from, Math.PI, t)), () => {
    if (task.pull.open) move(0.7, (t) => table.show(paper, Math.PI * (1 - t)), settle)
    else settle()
  })
}

function donePressing() {
  if (activity.kind !== 'press') return
  const { task, drop, paper, covered } = activity
  finish(task, drop, paper, covered.filter(Boolean).length / covered.length, false, SPRUNG)
}

function helpFold() {
  const [task] = open()
  if (activity.kind !== 'ready' || !task) return
  finish(task, task.pull.to, folded(session.paper, task, task.pull.to), 1, true, 0)
}

function demonstrate() {
  const [task] = open()
  if (activity.kind !== 'ready' || !task) return
  const paper = folded(session.paper, task, task.pull.to)
  move(2.2, (t) => {
    // Over, a pause to look, and back again.
    const swing = Math.min(1, Math.min(t, 1 - t) / 0.38)
    table.show(paper, Math.PI * swing)
  }, () => ready('輪到你：把黑點拖到紅圈。'))
}

function goBack() {
  if (activity.kind === 'press') return ready('再試一次。')
  if (!session.previous || (activity.kind !== 'ready' && activity.kind !== 'done')) return
  session = session.previous
  ready()
}

function start(index: number) {
  session = begin(RECIPES[index]!)
  ready()
}

// Panel -------------------------------------------------------------------

function updatePanel() {
  const step = currentStep(session)
  const { kind } = activity
  if (kind === 'done') {
    const { own, total, averageMiss, worst } = summarize(session)
    $('step').textContent = `${session.recipe.name}摺好了。`
    $('hint').textContent = own
      ? `${total} 摺之中你親手摺了 ${own} 摺，平均偏差 ${(averageMiss * 1000).toFixed(1)} 毫米，最大在第 ${worst!.step + 1} 步。`
      : '這架由電腦代摺。試試自己摺一架。'
  } else if (step) {
    $('step').textContent = `第 ${session.step + 1} 步，共 ${session.recipe.steps.length} 步：${step.text}`
    $('hint').textContent = hint || '把黑點拖到紅圈。'
  }
  $('main').textContent = kind === 'done' ? '再摺一架' : kind === 'press' ? '壓好了' : '幫我摺'
  $<HTMLButtonElement>('main').disabled = kind === 'moving' || kind === 'drag'
  $<HTMLButtonElement>('demo').disabled = kind !== 'ready'
  $<HTMLButtonElement>('back').disabled =
    kind === 'moving' || kind === 'drag' || (kind !== 'press' && !session.previous)
  RECIPES.forEach((recipe, i) =>
    $(`recipe-${i}`).setAttribute('aria-pressed', String(recipe === session.recipe)))
}

// Input -------------------------------------------------------------------

const finger = (event: PointerEvent): Point => [event.clientX, event.clientY]

canvas.addEventListener('pointerdown', (event) => {
  const at = finger(event)
  if (activity.kind === 'press') {
    activity.last = at
    canvas.setPointerCapture(event.pointerId)
    rub(at)
    return
  }
  if (activity.kind !== 'ready') return
  const gap = (task: Task) => distance(table.toScreen(task.pull.from), at)
  const task = [...open()].sort((a, b) => gap(a) - gap(b))[0]
  if (!task || gap(task) > REACH) {
    hint = '由黑點開始拖。'
    updatePanel()
    return
  }
  canvas.setPointerCapture(event.pointerId)
  table.clearMarks()
  activity = {
    kind: 'drag', task, pointer: event.pointerId, drop: task.pull.from, near: false, paper: session.paper,
  }
  updatePanel()
})

canvas.addEventListener('pointermove', (event) => {
  if (activity.kind === 'press' && activity.last) rub(finger(event))
  if (activity.kind !== 'drag' || event.pointerId !== activity.pointer) return
  const { task } = activity
  const { from, to } = task.pull
  const aimed = landing(task, table.toTable(finger(event)))
  if (distance(aimed, from) < 0.004) {
    Object.assign(activity, { drop: from, near: false, paper: session.paper })
    return
  }
  const drop = snap(aimed, to)
  Object.assign(activity, { drop, near: closeEnough(aimed, to), paper: folded(session.paper, task, drop) })
})

function release(event: PointerEvent) {
  if (activity.kind === 'press') activity.last = null
  if (activity.kind !== 'drag' || event.pointerId !== activity.pointer) return
  const { task, drop, near, paper } = activity
  if (near && event.type === 'pointerup') letGo(task, drop, paper)
  else if (paper === session.paper) ready()
  else {
    move(0.35, (t) => table.show(paper, Math.PI * (1 - t)), () =>
      ready('離紅圈太遠，紙彈回去了。再試一次。'))
  }
}
canvas.addEventListener('pointerup', release)
canvas.addEventListener('pointercancel', release)

function rub(at: Point) {
  if (activity.kind !== 'press') return
  const { crease: [a, b], covered, last } = activity
  const from = last ?? at
  let changed = false
  covered.forEach((done, i) => {
    if (done) return
    const t = (i + 0.5) / covered.length
    const spot = table.toScreen([mix(a[0], b[0], t), mix(a[1], b[1], t)])
    if (gapToPath(spot, from, at) < RUB) { covered[i] = true; changed = true }
  })
  activity.last = at
  if (!changed) return
  table.setPress(activity.crease, covered)
  if (covered.every(Boolean)) donePressing()
}

/** Distance from a point to the stroke between two pointer positions. */
function gapToPath(p: Point, a: Point, b: Point): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
  const size = dx * dx + dy * dy
  const t = size ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / size)) : 0
  return distance(p, [a[0] + dx * t, a[1] + dy * t])
}

$('recipes').innerHTML = RECIPES.map((recipe, i) =>
  `<button id="recipe-${i}" type="button">${recipe.name}</button>`).join('')
RECIPES.forEach((_, i) => $(`recipe-${i}`).addEventListener('click', () => start(i)))
$('back').addEventListener('click', goBack)
$('demo').addEventListener('click', demonstrate)
$('main').addEventListener('click', () => {
  if (activity.kind === 'press') donePressing()
  else if (activity.kind === 'done') start(RECIPES.indexOf(session.recipe))
  else helpFold()
})

// Loop --------------------------------------------------------------------

let before = performance.now()
function frame(now: number) {
  const dt = Math.min(0.05, Math.max(0, (now - before) / 1000))
  before = now
  table.fit(66, $('panel').offsetHeight + 6)

  if (activity.kind === 'moving') {
    const { seconds, draw, then } = activity
    activity.time += dt
    const t = seconds ? Math.min(1, activity.time / seconds) : 1
    draw(t * t * (3 - 2 * t))
    if (t >= 1) then()
  } else if (activity.kind === 'ready') {
    // Show the way: one dot sets off from its corner toward the ring, again and again.
    const list = open()
    const first = list[0]
    if (first) {
      const t = calm.matches ? 0 : Math.max(0, Math.min(1, (now / 1000 % 2.6) / 1.5 - 0.2))
      const ease = t * t * (3 - 2 * t)
      const { from, to } = first.pull
      table.setHandles([from, list[1]?.pull.from ?? [mix(from[0], to[0], ease), mix(from[1], to[1], ease)]])
      table.setTarget(to, 1 + 0.12 * Math.sin(now / 220))
    }
  } else if (activity.kind === 'drag') {
    table.show(activity.paper)
    table.setTarget(activity.task.pull.to, activity.near ? 1.25 : 1)
    table.setHandles([activity.drop])
    table.setCreases(activity.paper === session.paper ? [] : [hinge(activity.paper)], false)
  }
  table.render(activity.kind === 'drag' ? activity.drop : null)
  requestAnimationFrame(frame)
}

// The console and browser tests can look at progress without reading pixels.
Object.assign(window, { foldProgress: () => ({
  kind: activity.kind, step: session.step,
  pulls: activity.kind === 'ready'
    ? open().map(({ pull }) => ({ from: table.toScreen(pull.from), to: table.toScreen(pull.to) }))
    : [],
  crease: activity.kind === 'press' ? activity.crease.map((p) => table.toScreen(p)) : null,
}) })

ready()
requestAnimationFrame(frame)
