import { RECIPES, type Craft } from '../fold/recipes'
import type { Point } from '../fold/geometry'
import type { Paper } from '../fold/paper'
import type { Bench, Button, Panel, Shell } from './bench'
import { guidedBench } from './guided'
import { inventBench } from './invent'
import { Preview } from './preview'
import { Table } from './table'
import { workshopBench } from './workshop'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const canvas = $<HTMLCanvasElement>('table')
const table = new Table(canvas, $<HTMLCanvasElement>('loupe'))
const calm = matchMedia('(prefers-reduced-motion: reduce)')

let active = false
/** Whether an earlier plane is waiting in the hall. */
let havePlane = false
let animation: { seconds: number; time: number; draw: (t: number) => void; then: () => void } | null = null
let pointer: number | null = null
let panel: Panel | null = null
let finish: (craft: Craft, paper: Paper) => void = () => {}
let skip: (craft: Craft, readymade: () => Paper) => void = () => {}

const shell: Shell = {
  table,
  preview: new Preview(),
  animate(seconds, draw, then) {
    table.clearMarks()
    animation = { seconds: calm.matches ? 0 : seconds, time: 0, draw, then }
    showButtons()
  },
  setPanel(next) {
    panel = next
    $('step').textContent = next.step
    $('hint').textContent = next.hint
    showButtons()
  },
  skip: (readymade) => ({
    label: havePlane ? '返回試飛' : '直接試飛',
    act: () => skip(bench.craft, readymade),
  }),
  finish: (paper) => finish(bench.craft, paper),
  calm: () => calm.matches,
}

const benches: Bench[] = [...RECIPES.map((recipe) => guidedBench(recipe, shell)), workshopBench(shell), inventBench(shell)]
let bench = benches[0]!

/** Each button on the page and what it stands for on the current panel. */
const BUTTONS: Record<string, () => Button | undefined> = {
  back: () => panel?.back,
  demo: () => panel?.demo,
  'tool-0': () => panel?.tools?.[0],
  'tool-1': () => panel?.tools?.[1],
  'tool-2': () => panel?.tools?.[2],
  main: () => panel?.main,
}
function showButtons() {
  for (const [id, find] of Object.entries(BUTTONS)) {
    const button = $<HTMLButtonElement>(id)
    const shown = find()
    button.hidden = !shown
    if (!shown) continue
    button.textContent = shown.label
    button.disabled = !shown.act || animation !== null || pointer !== null
    if (shown.on === undefined) button.removeAttribute('aria-pressed')
    else button.setAttribute('aria-pressed', String(shown.on))
  }
}
for (const [id, find] of Object.entries(BUTTONS)) {
  $(id).addEventListener('click', () => { if (!animation) find()?.act?.() })
}

function choose(next: Bench) {
  bench = next
  animation = null
  table.setScraps([], 0)
  table.setSheet(false)
  $('bench').hidden = !bench.previews
  benches.forEach((each, i) => $(`craft-${i}`).setAttribute('aria-pressed', String(each === bench)))
}

$('recipes').innerHTML = benches.map(({ craft }, i) =>
  `<button id="craft-${i}" type="button">${craft.name}</button>`).join('')
benches.forEach((each, i) => $(`craft-${i}`).addEventListener('click', () => {
  if (pointer !== null) return
  choose(each)
  bench.start()
}))

// Input -------------------------------------------------------------------

const finger = (event: PointerEvent): Point => [event.clientX, event.clientY]

canvas.addEventListener('pointerdown', (event) => {
  if (animation || pointer !== null || !bench.down(finger(event))) return
  pointer = event.pointerId
  canvas.setPointerCapture(pointer)
  showButtons()
})
canvas.addEventListener('pointermove', (event) => {
  if (event.pointerId === pointer) bench.move(finger(event))
})
function release(event: PointerEvent) {
  if (event.pointerId !== pointer) return
  pointer = null
  bench.up(finger(event), event.type === 'pointercancel')
  showButtons()
}
canvas.addEventListener('pointerup', release)
canvas.addEventListener('pointercancel', release)

// Coming and going --------------------------------------------------------

export const onFinish = (go: typeof finish) => { finish = go }
/** Leaving without folding, from the first step. */
export const onSkip = (go: typeof skip) => { skip = go }

export function enter(planeWaiting: boolean) {
  havePlane = planeWaiting
  $('fold-screen').hidden = false
  active = true
  bench.resume()
  before = performance.now()
  requestAnimationFrame(frame)
}

export function leave() {
  active = false
  $('fold-screen').hidden = true
}

// Loop --------------------------------------------------------------------

let before = performance.now()
function frame(now: number) {
  if (!active) return
  const dt = Math.min(0.05, Math.max(0, (now - before) / 1000))
  table.keepUp(now - before)
  before = now
  table.fit(66, $('panel').offsetHeight + 6)

  if (bench.previews) shell.preview.draw(table)
  let magnify: Point | null = null
  if (animation) {
    const { seconds, draw, then } = animation
    animation.time += dt
    const t = seconds ? Math.min(1, animation.time / seconds) : 1
    draw(t * t * (3 - 2 * t))
    if (t >= 1) {
      animation = null
      then()
    }
  } else {
    magnify = bench.frame(now)
  }
  table.render(magnify)
  requestAnimationFrame(frame)
}

choose(bench)

// Browser tests can look at progress without reading pixels.
Object.assign(window, { foldProgress: () => ({ busy: animation !== null, pulls: [], ...bench.progress() }) })
