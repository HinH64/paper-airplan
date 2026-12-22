import { distance, lineBringing, type Point } from '../fold/geometry'
import { record, startHistory, undo, type History } from '../fold/history'
import {
  canUnfold, fold, layersAt, newSheet, outline, turnOver, unfold, type Paper,
} from '../fold/paper'
import { dartRecipe, nakamuraRecipe, runStep, type Step } from '../fold/recipes'
import { drawCrease, drawHandle, drawPaper, drawTarget, toScreen, toTable, type Frame, type Look } from './view'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const canvas = $<HTMLCanvasElement>('view')
const pen = canvas.getContext('2d')!
const calm = matchMedia('(prefers-reduced-motion: reduce)')

type Mode = 'touch' | 'steps' | 'free'
type Method = 'direct' | 'raised' | 'loupe'
let mode: Mode = 'touch'

/** Pixels. A fingertip covers roughly this much, so grabbing is this forgiving. */
const REACH = 48
const RAISE = 64
/** A folded dart wing hangs this far below the sheet's bottom edge. */
const WING_OVERHANG = 0.014
/** Shorter drags are a change of mind, not a fold. */
const MIN_DRAG = 0.004

// Dragging a corner -------------------------------------------------------

interface Drag { id: number; from: Point; finger: Point; at: Point; layers: 1 | 'all'; method: Method }
let drag: Drag | null = null

function follow(finger: Point, method: Method): Point {
  return toTable(frame(), method === 'raised' ? [finger[0], finger[1] - RAISE] : finger)
}

/** The paper as it would be if the corner were let go now. */
function pulled(paper: Paper): Paper {
  if (!drag || distance(drag.from, drag.at) < MIN_DRAG) return paper
  return fold(paper, { line: lineBringing(drag.from, drag.at), grab: drag.from, layers: drag.layers })
}

/** The nearest uncovered corner within reach of the finger. */
function cornerNear(paper: Paper, finger: Point): Point | null {
  const corners = paper.faces.flatMap((face, i) =>
    outline(face).filter((p) => layersAt(paper, p)[0] === i))
  const gap = (p: Point) => distance(toScreen(frame(), p), finger)
  const nearest = corners.sort((a, b) => gap(a) - gap(b))[0]
  return nearest && gap(nearest) < REACH ? nearest : null
}

// Touch test --------------------------------------------------------------

const SHEET = newSheet()
const TARGET: Point = [0, SHEET.height - SHEET.width / 2]
const METHODS: Array<{ key: Method; name: string }> = [
  { key: 'direct', name: '直接' }, { key: 'raised', name: '上移' }, { key: 'loupe', name: '放大鏡' },
]
let method: Method = 'direct'
const errors: Record<Method, number[]> = { direct: [], raised: [], loupe: [] }
let touchPaper = SHEET
let touchNote = '抓住紙的上角，拖到紅色十字，然後放手。三種方法各試幾次。'

function finishTouch(folded: Paper, at: Point) {
  const miss = distance(at, TARGET) * 1000
  errors[method].push(miss)
  touchPaper = folded
  touchNote = `偏差 ${miss.toFixed(1)} 毫米。再抓紙角試下一次，平均偏差會列在下面。`
  showTouch()
}

function showTouch() {
  $('touch-note').textContent = touchNote
  for (const { key } of METHODS) {
    const tries = errors[key]
    const button = $(`method-${key}`)
    button.setAttribute('aria-pressed', String(key === method))
    button.querySelector('small')!.textContent = tries.length
      ? `${(tries.reduce((a, b) => a + b, 0) / tries.length).toFixed(1)} mm（${tries.length} 次）`
      : '未試'
  }
}

// Step by step ------------------------------------------------------------

const RECIPES = [dartRecipe(), nakamuraRecipe()]
let recipe = RECIPES[0]!
let stages: Paper[] = [SHEET]

interface Motion { seconds: number; draw: (t: number) => { paper: Paper; look: Look } }
let motions: Motion[] = []
let motionTime = 0

const folding = (paper: Paper): Motion =>
  ({ seconds: 0.7, draw: (t) => ({ paper, look: { angle: Math.PI * t } }) })
const opening = (paper: Paper): Motion =>
  ({ seconds: 0.6, draw: (t) => ({ paper, look: { angle: Math.PI * (1 - t) } }) })
const turning = (before: Paper, after: Paper): Motion => ({
  seconds: 0.6,
  draw: (t) => ({ paper: t < 0.5 ? before : after, look: { turn: Math.abs(Math.cos(Math.PI * t)) } }),
})

function motionsFor(paper: Paper, step: Step): Motion[] {
  const list: Motion[] = []
  if (step.turnFirst) {
    list.push(turning(paper, turnOver(paper)))
    paper = turnOver(paper)
  }
  for (const { open, ...how } of step.folds) {
    const folded = fold(paper, how)
    list.push(folding(folded))
    if (open) list.push(opening(folded))
    paper = open ? unfold(folded) : folded
  }
  return list
}

const play = (list: Motion[]) => { motions = calm.matches ? [] : list; motionTime = 0 }

function showSteps() {
  RECIPES.forEach((r, i) => $(`recipe-${i}`).setAttribute('aria-pressed', String(r === recipe)))
  const done = stages.length - 1
  const next = recipe.steps[done]
  $('step-text').textContent = next
    ? `第 ${done + 1} 步，共 ${recipe.steps.length} 步：${next.text}`
    : '完成。打開兩邊機翼就可以飛。'
  $<HTMLButtonElement>('step-back').disabled = done === 0
  $<HTMLButtonElement>('step-next').disabled = !next
}

// Free folding ------------------------------------------------------------

let history: History = startHistory(SHEET)
let freeLayers: 1 | 'all' = 1

function change(next: Paper, motion: Motion) {
  history = record(history, next)
  play([motion])
  showFree()
}

function showFree() {
  const paper = history.present
  $('free-note').textContent = paper.latest || history.past.length
    ? `現在有 ${paper.faces.length} 塊紙面。`
    : '拖動任何紙角都可以摺。'
  $('free-layers').textContent = freeLayers === 1 ? '只摺上層' : '全部一起摺'
  $<HTMLButtonElement>('free-open').disabled = !canUnfold(paper)
  $<HTMLButtonElement>('free-undo').disabled = history.past.length === 0
}

// Drawing -----------------------------------------------------------------

let box = { width: 1, height: 1 }
let middle = 1
let roomHeight = 1

function resize() {
  const ratio = Math.min(devicePixelRatio, 2)
  const { clientWidth: width, clientHeight: height } = canvas
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
  }
  pen.setTransform(ratio, 0, 0, ratio, 0, 0)
  box = { width, height }
  const top = 76
  roomHeight = height - $('panel').offsetHeight - top
  middle = top + roomHeight / 2
}

function frame(): Frame {
  const scale = Math.max(200, Math.min((box.width - 40) / SHEET.width, (roomHeight - 24) / (SHEET.height + WING_OVERHANG)))
  return { x: box.width / 2, y: middle + ((SHEET.height - WING_OVERHANG) / 2) * scale, scale }
}

function drawTable(f: Frame) {
  pen.fillStyle = '#0f6b66'
  pen.fillRect(0, 0, box.width, box.height)
  const cell = f.scale / 100
  for (const [every, colour] of [[1, '#ffffff14'], [5, '#ffffff38']] as const) {
    pen.strokeStyle = colour
    pen.lineWidth = 1
    pen.beginPath()
    for (let x = f.x % (cell * every); x < box.width; x += cell * every) { pen.moveTo(x, 0); pen.lineTo(x, box.height) }
    for (let y = f.y % (cell * every); y < box.height; y += cell * every) { pen.moveTo(0, y); pen.lineTo(box.width, y) }
    pen.stroke()
  }
}

function drawScene(f: Frame) {
  if (mode === 'touch') {
    drawPaper(pen, f, pulled(touchPaper))
    drawTarget(pen, toScreen(f, TARGET))
  } else if (mode === 'free') {
    if (motions[0]) drawMotion(f)
    else drawPaper(pen, f, pulled(history.present))
  } else if (motions[0]) {
    drawMotion(f)
  } else {
    const paper = stages.at(-1)!
    drawPaper(pen, f, paper)
    const next = recipe.steps[stages.length - 1]
    // Creases for the other face make no sense until the paper has been turned.
    if (next && !next.turnFirst) for (const { line } of next.folds) drawCrease(pen, f, paper, line)
  }
  if (drag) drawHandle(pen, toScreen(f, drag.at))
}

function drawMotion(f: Frame) {
  const motion = motions[0]!
  const t = Math.min(1, motionTime / motion.seconds)
  const { paper, look } = motion.draw(t * t * (3 - 2 * t))
  drawPaper(pen, f, paper, look)
}

function drawLoupe(f: Frame) {
  if (!drag || drag.method !== 'loupe') return
  const [x, y] = toScreen(f, drag.at)
  const radius = 62
  const zoom = 2.5
  const cx = Math.min(box.width - radius - 8, Math.max(radius + 8, x))
  // Above the finger, or beside it when there is no room above.
  const above = y - radius - 58
  const cy = above > radius + 8 ? above : y
  const aside = above > radius + 8 ? cx : x > box.width / 2 ? x - radius - 58 : x + radius + 58
  pen.save()
  pen.beginPath()
  pen.arc(aside, cy, radius, 0, Math.PI * 2)
  pen.clip()
  const near: Frame = {
    scale: f.scale * zoom, x: aside - drag.at[0] * f.scale * zoom, y: cy + drag.at[1] * f.scale * zoom,
  }
  drawTable(near)
  drawScene(near)
  pen.restore()
  pen.beginPath()
  pen.arc(aside, cy, radius, 0, Math.PI * 2)
  pen.strokeStyle = '#17302d'
  pen.lineWidth = 4
  pen.stroke()
}

let before = performance.now()
function tick(now: number) {
  const dt = Math.min(0.05, (now - before) / 1000)
  before = now
  resize()
  if (motions[0]) {
    motionTime += dt
    if (motionTime >= motions[0].seconds) { motions.shift(); motionTime = 0 }
  }
  const f = frame()
  drawTable(f)
  drawScene(f)
  drawLoupe(f)
  requestAnimationFrame(tick)
}

// Input -------------------------------------------------------------------

canvas.addEventListener('pointerdown', (event) => {
  if (drag || mode === 'steps' || motions.length) return
  const finger: Point = [event.clientX, event.clientY]
  if (mode === 'touch') touchPaper = SHEET
  const paper = mode === 'touch' ? touchPaper : history.present
  let from = cornerNear(paper, finger)
  if (mode === 'touch' && from && from[1] < SHEET.height / 2) from = null
  if (!from) return
  drag = {
    id: event.pointerId, from, finger, at: from,
    layers: mode === 'touch' ? 'all' : freeLayers, method: mode === 'touch' ? method : 'loupe',
  }
  canvas.setPointerCapture(event.pointerId)
})
canvas.addEventListener('pointermove', (event) => {
  if (event.pointerId !== drag?.id) return
  const finger: Point = [event.clientX, event.clientY]
  // A tap that trembles should not make the corner jump.
  if (drag.at === drag.from && distance(finger, drag.finger) < 6) return
  drag.at = follow(finger, drag.method)
})
canvas.addEventListener('pointerup', (event) => {
  if (event.pointerId !== drag?.id) return
  const paper = mode === 'touch' ? touchPaper : history.present
  const folded = pulled(paper)
  const { at } = drag
  drag = null
  if (folded === paper) return
  if (mode === 'touch') finishTouch(folded, at)
  else { history = record(history, folded); showFree() }
})
canvas.addEventListener('pointercancel', () => { drag = null })

function setMode(next: Mode) {
  mode = next
  drag = null
  motions = []
  for (const key of ['touch', 'steps', 'free'] as const) {
    $(key).hidden = key !== mode
    $(`mode-${key}`).setAttribute('aria-pressed', String(key === mode))
  }
}
for (const key of ['touch', 'steps', 'free'] as const) {
  $(`mode-${key}`).addEventListener('click', () => setMode(key))
}

$('methods').innerHTML = METHODS.map(({ key, name }) =>
  `<button id="method-${key}" type="button">${name}<small></small></button>`).join('')
for (const { key } of METHODS) {
  $(`method-${key}`).addEventListener('click', () => { method = key; touchPaper = SHEET; showTouch() })
}

$('recipes').innerHTML = RECIPES.map((r, i) =>
  `<button id="recipe-${i}" type="button">${r.name}</button>`).join('')
RECIPES.forEach((r, i) => $(`recipe-${i}`).addEventListener('click', () => {
  recipe = r
  stages = [SHEET]
  motions = []
  showSteps()
}))
$('step-next').addEventListener('click', () => {
  const step = recipe.steps[stages.length - 1]
  if (!step) return
  const paper = stages.at(-1)!
  play(motionsFor(paper, step))
  stages = [...stages, runStep(paper, step)]
  showSteps()
})
$('step-back').addEventListener('click', () => {
  if (stages.length > 1) stages = stages.slice(0, -1)
  motions = []
  showSteps()
})

$('free-layers').addEventListener('click', () => { freeLayers = freeLayers === 1 ? 'all' : 1; showFree() })
$('free-open').addEventListener('click', () => {
  const paper = history.present
  if (!canUnfold(paper)) return
  // Turning the paper forgets how the fold moved, so only a fresh fold can be shown opening.
  if (paper.latest) change(unfold(paper), opening(paper))
  else { history = record(history, unfold(paper)); showFree() }
})
$('free-turn').addEventListener('click', () => {
  const paper = history.present
  change(turnOver(paper), turning(paper, turnOver(paper)))
})
$('free-undo').addEventListener('click', () => { motions = []; history = undo(history); showFree() })
$('free-reset').addEventListener('click', () => { motions = []; history = startHistory(SHEET); showFree() })

showTouch()
showSteps()
showFree()
setMode('touch')
requestAnimationFrame(tick)
