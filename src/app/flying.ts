import * as THREE from 'three'
import { describe, flightModel, type Setup } from '../bridge/plane'
import type { FlightModel, Trim } from '../flight/model'
import { launch, measure, Simulator, STEP, type FlightResult, type FlightState } from '../flight/simulate'
import { DELTA } from '../fold/delta'
import { advise } from './advice'
import { GOALS, judge, place } from './goals'
import { buildPlane, disposePlane } from './planeMesh'
import {
  defaultSettings, freshTuning, loadBest, loadGoal, loadSettings, saveBest, saveGoal, saveSettings, SLIDERS, type MadePlane,
} from './settings'
import { Sharpness } from './sharpness'
import { sound } from './sound'
import { buildWorld, Trail } from './world'

const DEG = Math.PI / 180
const HAND_HEIGHT = 1.5
const MIN_SPEED = 3
/** Pulls shorter than this put the plane back in the hand. */
const MIN_PULL = 0.08
const MIN_ANGLE = -20
const MAX_ANGLE = 75
const SAMPLE_EVERY = 16
/** Seconds a new plane takes to open its wings. */
const OPENING = 1.3

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const canvas = $<HTMLCanvasElement>('hall')
const readout = $('readout')
const resultCard = $('result')
const tunePanel = $<HTMLFormElement>('tune')
const calm = matchMedia('(prefers-reduced-motion: reduce)')

type Phase = 'open' | 'aim' | 'fly' | 'settle' | 'result'
let phase: Phase = 'aim'
const settings = loadSettings()
let best = 0
let pull = 0
let angle = 8
let dragStart: { x: number; y: number; id: number } | null = null
let sim: Simulator | null = null
let path: FlightState[] = []
let steps = 0
let owed = 0
let result: FlightResult | null = null
/** The throw before this one, by whichever plane. */
let earlier: { name: string; result: FlightResult } | null = null
let settleTime = 0
let openTime = 0

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
const sharpness = new Sharpness(renderer)
renderer.shadowMap.enabled = true
const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(45, 1, 0.02, 400)
const world = buildWorld(scene, renderer.capabilities.getMaxAnisotropy())
const lastTrail = new Trail(scene, 0xfffdf7, 3, 0.45)
const trail = new Trail(scene, 0xffc93c, 5)
const arrow = new THREE.ArrowHelper(new THREE.Vector3(0, 0, -1), new THREE.Vector3(), 1, 0x17302d)
scene.add(arrow)

let made: MadePlane
let model: FlightModel
let plane = new THREE.Group()
let trim: Trim
const lookAt = new THREE.Vector3(0, HAND_HEIGHT, -0.4)

/** `open` runs from 0, wings folded against the body, to 1, ready to fly. */
function rebuildPlane(open = 1) {
  const flat = -90
  const setup: Setup = {
    dihedral: (flat + (settings.dihedral - flat) * open) * DEG,
    clips: settings.clips,
    clipAt: settings.clipAt / 1000,
  }
  model = flightModel(made.plane, setup)
  trim = {
    left: (settings.bend - settings.skew / 2) * DEG,
    right: (settings.bend + settings.skew / 2) * DEG,
  }
  scene.remove(plane)
  disposePlane(plane)
  plane = buildPlane(made.plane, setup, trim, model.centerOfMass)
  scene.add(plane)
}

const throwSpeed = () => MIN_SPEED + (settings.power - MIN_SPEED) * pull
const positions = (states: FlightState[]) => states.map((s) => s.position)

function showBest() {
  $('plane-name').textContent = made.name
  $('best').textContent = best > 0 ? `最佳 ${best.toFixed(2)} 米` : '未有紀錄'
}

let goalIndex = loadGoal() % GOALS.length
/** The circle to land in. Only the design the player shapes has something to aim it at so far. */
const goal = () => (made.recipe === DELTA.id ? GOALS[goalIndex]! : null)

function showGoal() {
  const now = goal()
  world.setTarget(now)
  $('goal').hidden = !now
  if (now) $('goal').textContent = `第 ${goalIndex + 1} 關，共 ${GOALS.length} 關：降落在 ${place(now)}`
}

function showAim() {
  readout.textContent = pull >= MIN_PULL
    ? `${throwSpeed().toFixed(1)} m/s，${angle > 0 ? '向上' : angle < 0 ? '向下' : '水平'} ${Math.abs(Math.round(angle))}°`
    : '按住畫面向左拉，放手擲出'
}

function startAim() {
  if (result) {
    earlier = { name: made.name, result }
    lastTrail.draw(positions(result.path))
    result = null
  }
  trail.clear()
  path = []
  phase = 'aim'
  pull = 0
  sim = null
  resultCard.hidden = true
  rebuildPlane()
  showGoal()
  showAim()
}

function throwPlane() {
  if (phase !== 'aim' || pull < MIN_PULL) return
  toggleTune(false)
  sim = new Simulator(model, trim, launch({
    speed: throwSpeed(), elevation: angle * DEG, height: HAND_HEIGHT,
  }))
  path = [sim.state]
  steps = 0
  owed = 0
  phase = 'fly'
  sound.throwPlane(pull)
}

function advanceFlight(dt: number) {
  if (!sim) return
  owed += dt * settings.pace
  while (owed >= STEP) {
    owed -= STEP
    sim.step()
    if (++steps % SAMPLE_EVERY === 0) path.push(sim.state)
    const landing = sim.touchdown()
    if (landing) {
      path.push(sim.state)
      result = measure(path, landing)
      settleTime = 0
      phase = 'settle'
      sound.wind(null)
      sound.land()
      break
    }
  }
  trail.draw(positions(path))
  const { position, time, velocity } = sim.state
  if (phase === 'fly') sound.wind(Math.hypot(...velocity))
  readout.textContent = `${Math.max(0, -position[2]).toFixed(1)} 米　${time.toFixed(1)} 秒`
}

/** After first contact the score is fixed; this only slides the plane to rest on one wing. */
const slide = new THREE.Vector3()
const resting = new THREE.Quaternion()
function settle(dt: number) {
  if (!sim) return
  if (settleTime === 0) {
    const [vx, , vz] = sim.state.velocity
    slide.set(vx, 0, vz).multiplyScalar(0.5)
    const lean = 50 * DEG
    resting.setFromEuler(new THREE.Euler(0, Math.atan2(-vx, -vz), lean, 'YXZ'))
  }
  settleTime += dt
  const slow = Math.max(0, slide.length() - 7 * dt)
  slide.setLength(slow)
  plane.position.addScaledVector(slide, dt)
  plane.quaternion.slerp(resting, 1 - Math.exp(-9 * dt))
  const c = model.centerOfMass
  const low = Math.min(...model.contactPoints.map((p) =>
    new THREE.Vector3(p[0] - c[0], p[1] - c[1], p[2] - c[2]).applyQuaternion(plane.quaternion).y))
  plane.position.y = 0.004 - low
  if (settleTime > 0.9) showResult()
}

function showResult() {
  if (!result) return
  phase = 'result'
  readout.textContent = ''
  const record = result.distance > best
  if (record) {
    best = result.distance
    saveBest(made.recipe, best)
    showBest()
    sound.record()
  }
  $('distance').textContent = `${result.distance.toFixed(2)} 米`
  $('air-time').textContent = `${result.airTime.toFixed(2)} 秒`
  $('max-height').textContent = `${result.maxHeight.toFixed(1)} 米`
  const drift = Math.abs(result.drift)
  $('drift').textContent = drift < 0.05 ? '沒有' : `${result.drift > 0 ? '右' : '左'} ${drift.toFixed(1)} 米`
  $('earlier').hidden = !earlier
  if (earlier) {
    const more = result.distance - earlier.result.distance
    const name = earlier.name === made.name ? '' : `（${earlier.name}）`
    $('compare').textContent = `上次${name} ${earlier.result.distance.toFixed(2)} 米，`
      + (Math.abs(more) < 0.05 ? '差不多遠。' : `今次${more > 0 ? '遠' : '近'}了 ${Math.abs(more).toFixed(2)} 米。`)
  }
  const aim = goal()
  const verdict = aim && judge(result, aim)
  $('verdict').hidden = !verdict
  if (verdict) {
    const last = goalIndex === GOALS.length - 1
    $('verdict').textContent = verdict.text + (verdict.hit ? last ? '全部過關！' : '下一關已準備好。' : '')
    if (verdict.hit) {
      if (!record) sound.record()
      goalIndex = (goalIndex + 1) % GOALS.length
      saveGoal(goalIndex)
    }
  }
  $('tip').textContent = (record ? '新紀錄！' : '') + (verdict?.hit ? '' : advise(result, verdict !== null) || verdict?.tip || '')
  resultCard.hidden = false
}

// Camera ------------------------------------------------------------------

const wantPosition = new THREE.Vector3()
const wantLook = new THREE.Vector3()
const heading = new THREE.Vector3()
const probe = new THREE.PerspectiveCamera()

function aimCamera() {
  // Seen from the side, with the throw going to the right of the screen.
  const wide = Math.max(0.55, 0.38 / (Math.tan(camera.fov * DEG / 2) * camera.aspect))
  const distance = Math.max(1.3, wide * 2)
  wantLook.set(0, HAND_HEIGHT - 0.03, -0.22)
  wantPosition.set(distance, HAND_HEIGHT + 0.22, 0.05)
}

/** From behind and above, where both wings, their trailing edges and any clips can be seen. */
function closeCamera() {
  const back = Math.max(0.85, 0.62 / camera.aspect)
  wantLook.set(0, HAND_HEIGHT - 0.01, 0)
  wantPosition.set(0.34 * back, HAND_HEIGHT + 0.25 * back, 0.44 * back)
}

function chaseCamera() {
  const v = sim!.state.velocity
  heading.set(v[0], v[1] * 0.35, v[2]).normalize()
  wantPosition.copy(plane.position).addScaledVector(heading, -1.15)
  wantPosition.y = Math.max(0.35, wantPosition.y + 0.38)
  wantLook.copy(plane.position).addScaledVector(heading, 0.6)
}

/** Backs away until the whole flight fits in the part of the screen the card leaves free. */
function resultCamera() {
  const portrait = camera.aspect < 1
  const flown = [...path, ...(earlier?.result.path ?? [])]
  const points = [...flown.map((s) => new THREE.Vector3(...s.position)), new THREE.Vector3(0, 0, 0), plane.position]
  const aim = goal()
  if (aim) points.push(new THREE.Vector3(aim.side, 0, -aim.distance))
  const box = new THREE.Box3().setFromPoints(points)
  box.getCenter(wantLook)
  const direction = portrait ? new THREE.Vector3(0.75, 0.6, 1) : new THREE.Vector3(1, 0.32, 0.25)
  direction.normalize()
  probe.copy(camera, false)
  probe.clearViewOffset()
  for (let distance = 2; distance < 90; distance *= 1.08) {
    wantPosition.copy(wantLook).addScaledVector(direction, distance)
    probe.position.copy(wantPosition)
    probe.lookAt(wantLook)
    probe.updateMatrixWorld()
    const fits = points.every((p) => {
      const q = p.clone().project(probe)
      return Math.abs(q.x) < 0.84 && Math.abs(q.y) < 0.46 && q.z < 1
    })
    if (fits) break
  }
}

let lift = 0
let shift = 0
function moveCamera(dt: number) {
  let rate = 5
  if (phase === 'open' || (phase === 'aim' && !tunePanel.hidden)) closeCamera()
  else if (phase === 'aim') aimCamera()
  else if (phase === 'result') { resultCamera(); rate = 3 }
  else if (phase === 'fly') { chaseCamera(); rate = 6 }
  const ease = calm.matches && phase !== 'fly' ? 1 : 1 - Math.exp(-rate * dt)
  camera.position.lerp(wantPosition, ease)
  lookAt.lerp(wantLook, ease)
  camera.lookAt(lookAt)

  // Slide the picture out from under whatever covers part of the screen.
  const covered = phase === 'result' ? 0.17 : !tunePanel.hidden && camera.aspect < 1 ? 0.24 : 0
  lift += (covered - lift) * ease
  const beside = !tunePanel.hidden && camera.aspect >= 1 ? 0.15 : 0
  shift += (beside - shift) * ease
  const { clientWidth: w, clientHeight: h } = canvas
  camera.setViewOffset(w, h, w * shift, h * lift, w, h)
}

// Loop --------------------------------------------------------------------

function placePlane() {
  if (phase === 'open' || phase === 'aim') {
    const aim = new THREE.Vector3(0, Math.sin(angle * DEG), -Math.cos(angle * DEG))
    plane.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), angle * DEG)
    plane.position.set(0, HAND_HEIGHT, 0).addScaledVector(aim, -0.12 * pull)
    arrow.visible = pull >= MIN_PULL
    arrow.position.copy(plane.position).addScaledVector(aim, 0.2)
    arrow.setDirection(aim)
    arrow.setLength(0.08 + 0.32 * pull, 0.05, 0.03)
    return
  }
  arrow.visible = false
  if (phase === 'fly' && sim) {
    plane.position.set(...sim.state.position)
    plane.quaternion.set(...sim.state.attitude)
  }
}

function resize() {
  const { clientWidth: w, clientHeight: h } = canvas
  const ratio = renderer.getPixelRatio()
  if (!w || !h || (canvas.width === Math.floor(w * ratio) && canvas.height === Math.floor(h * ratio))) return
  renderer.setSize(w, h, false)
  camera.aspect = w / h
  camera.fov = w < h ? 55 : 45
  camera.updateProjectionMatrix()
}

let before = performance.now()
function frame(now: number) {
  if (!active) return
  const dt = Math.min(0.05, Math.max(0, (now - before) / 1000))
  sharpness.watch(now - before)
  before = now
  resize()
  if (phase === 'open') openWings(dt)
  if (phase === 'fly') advanceFlight(dt)
  placePlane()
  if (phase === 'settle') settle(dt)
  world.follow(plane.position)
  moveCamera(dt)
  world.seenFrom(camera.position)
  renderer.render(scene, camera)
  requestAnimationFrame(frame)
}

// Input -------------------------------------------------------------------

canvas.addEventListener('pointerdown', (event) => {
  if (phase === 'result') startAim()
  if (phase !== 'aim' || dragStart) return
  dragStart = { x: event.clientX, y: event.clientY, id: event.pointerId }
  canvas.setPointerCapture(event.pointerId)
})
canvas.addEventListener('pointermove', (event) => {
  if (event.pointerId !== dragStart?.id) return
  const back = dragStart.x - event.clientX
  const down = event.clientY - dragStart.y
  const reach = Math.min(260, Math.min(canvas.clientWidth, canvas.clientHeight) * 0.5)
  // Pulling the wrong way is not a throw.
  pull = back > 0 ? Math.min(1, Math.hypot(back, down) / reach) : 0
  if (pull >= MIN_PULL) {
    angle = Math.min(MAX_ANGLE, Math.max(MIN_ANGLE, Math.atan2(down, back) / DEG))
  }
  showAim()
})
canvas.addEventListener('pointerup', (event) => {
  if (event.pointerId !== dragStart?.id) return
  dragStart = null
  throwPlane()
  if (phase === 'aim') { pull = 0; showAim() }
})
canvas.addEventListener('pointercancel', (event) => {
  if (event.pointerId !== dragStart?.id) return
  dragStart = null
  pull = 0
  showAim()
})

addEventListener('keydown', (event) => {
  if (!active) return
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLButtonElement) return
  const change = { ArrowUp: [1, 0], ArrowDown: [-1, 0], ArrowRight: [0, 0.05], ArrowLeft: [0, -0.05] }[event.key]
  if (event.key === ' ' || event.key === 'Enter') {
    event.preventDefault()
    if (phase === 'result') startAim()
    else if (phase === 'aim' && pull < MIN_PULL) { pull = 0.7; showAim() }
    else throwPlane()
  } else if (change && phase === 'aim') {
    event.preventDefault()
    if (pull < MIN_PULL) pull = 0.7
    else {
      angle = Math.min(MAX_ANGLE, Math.max(MIN_ANGLE, Math.round(angle) + change[0]!))
      pull = Math.min(1, Math.max(MIN_PULL, pull + change[1]!))
    }
    showAim()
  }
})

// Tuning panel ------------------------------------------------------------

function toggleTune(open: boolean) {
  tunePanel.hidden = !open
  $('open-tune').hidden = open
  $('open-tune').setAttribute('aria-expanded', String(open))
}

function refreshSliders() {
  $('field-clipAt').hidden = settings.clips === 0
  for (const { key, show } of SLIDERS) {
    $<HTMLInputElement>(`tune-${key}`).value = String(settings[key])
    $(`tune-${key}-value`).textContent = show(settings[key])
  }
}

$('sliders').innerHTML = SLIDERS.map(({ key, label, min, max, step }) => `
  <label class="slider" id="field-${key}" for="tune-${key}">
    <span>${label}<output id="tune-${key}-value" for="tune-${key}"></output></span>
    <input id="tune-${key}" type="range" min="${min}" max="${max}" step="${step}">
  </label>`).join('')

for (const { key } of SLIDERS) {
  $<HTMLInputElement>(`tune-${key}`).addEventListener('input', (event) => {
    settings[key] = Number((event.target as HTMLInputElement).value)
    saveSettings(settings)
    refreshSliders()
    if (phase === 'aim') rebuildPlane()
  })
}
$('open-tune').addEventListener('click', () => {
  if (phase === 'result') startAim()
  if (phase === 'aim') toggleTune(true)
})
$('close-tune').addEventListener('click', () => toggleTune(false))
$('reset').addEventListener('click', () => {
  Object.assign(settings, defaultSettings(made.bend))
  saveSettings(settings)
  refreshSliders()
  if (phase === 'aim') rebuildPlane()
})
tunePanel.addEventListener('submit', (event) => event.preventDefault())
$('again').addEventListener('click', () => { startAim(); canvas.focus() })

// Coming and going --------------------------------------------------------

function openWings(dt: number) {
  openTime += dt
  const t = Math.min(1, openTime / OPENING)
  rebuildPlane(t * t * (3 - 2 * t))
  if (t >= 1) startAim()
}

let active = false
/** Shows the hall with a plane in hand. A newly folded one opens its wings first. */
export function enter(plane: MadePlane, fresh: boolean) {
  // Put away the last throw under its own plane's name before taking the new one.
  if (result) startAim()
  made = plane
  best = loadBest(made.recipe)
  if (fresh) {
    Object.assign(settings, freshTuning(made.bend))
    saveSettings(settings)
  }
  const { span, twist } = describe(made.plane)
  const uneven = Math.abs(twist) / DEG
  $('facts').textContent = `翼展 ${(span * 100).toFixed(1)} 厘米。` + (uneven < 0.05
    ? '兩邊機翼一樣平。'
    : `${twist > 0 ? '右' : '左'}翼摺高了 ${uneven.toFixed(1)}°，會向${twist > 0 ? '左' : '右'}偏。`)
  $('fly-screen').hidden = false
  toggleTune(false)
  refreshSliders()
  showBest()
  startAim()
  if (fresh && !calm.matches) {
    phase = 'open'
    openTime = 0
    readout.textContent = ''
    rebuildPlane(0)
  }
  resize()
  if (phase === 'open') closeCamera()
  else aimCamera()
  camera.position.copy(wantPosition)
  lookAt.copy(wantLook)
  active = true
  before = performance.now()
  requestAnimationFrame(frame)
}

export function leave() {
  active = false
  dragStart = null
  sound.wind(null)
  $('fly-screen').hidden = true
}

export const onRefold = (go: () => void) => $('refold').addEventListener('click', go)

// Browser tests can look at the flight without reading pixels.
Object.assign(window, { flightProgress: () => ({ active, phase, result: result && { ...result, path: null } }) })
