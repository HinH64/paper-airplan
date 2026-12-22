import { readPlane } from '../bridge/plane'
import { loadDesign, saveDesign } from '../app/settings'
import { sound } from '../app/sound'
import {
  build, choices, corner, DELTA, landing, LIMITS, readStroke, STANDARD, type Design, type Size,
} from '../fold/delta'
import { distance, type Point } from '../fold/geometry'
import { snip, type Paper } from '../fold/paper'
import { between, hintAt, REACH, springing, type Bench, type Button, type Shell } from './bench'
import { judge, usable } from './judge'
import { MiniPlane } from './mini'
import { hinge } from './table'

const DEG = Math.PI / 180
type Phase = Size | 'cut' | 'done'

/** Metres a finger may stray from the red line and still choose a point on it. */
const STRAY = 0.05

const centimetres = (metres: number) => `${(metres * 100).toFixed(1)} 厘米`
const QUESTIONS: Record<Size, { ask: string; tell: (value: number) => string }> = {
  band: { ask: '頂邊摺下多少？', tell: (v) => `摺下 ${centimetres(v)}。愈多，機頭愈重。` },
  lean: { ask: '機頭要多尖？', tell: (v) => `每邊 ${v}°。愈尖愈快，愈闊愈飄。` },
  tail: { ask: '機身留多高？', tell: (v) => `留 ${centimetres(v)}。愈矮，機翼愈大。` },
}

/** Folding our own design, where every fold is a choice and scissors are allowed. */
export function workshopBench(shell: Shell): Bench {
  const { table } = shell
  const mini = new MiniPlane(document.getElementById('mini') as HTMLCanvasElement)
  let design: Design = STANDARD
  let stages = build(design)
  let last = usable(loadDesign())
  let phase: Phase = 'band'
  let hint = ''
  let drag: { value: number | null; options: ReturnType<typeof choices> } | null = null
  let stroke: Point[] | null = null

  const paperNow = (): Paper => ({
    band: stages.sheet, lean: stages.banded, cut: stages.cut, tail: stages.cut, done: stages.finished,
  })[phase]
  const paperAfter = (size: Size): Paper =>
    ({ band: stages.banded, lean: stages.cornered, tail: stages.oneWing })[size]
  const suggested = (size: Size) => (last ?? STANDARD)[size]

  function set(change: Partial<Design>) {
    design = { ...design, ...change }
    stages = build(design)
    preview()
  }

  function ready(message = '') {
    hint = message
    table.clearMarks()
    table.show(paperNow())
    if (phase === 'cut') table.setCreases([hinge(stages.oneWing)], true)
    if (phase !== 'cut' && phase !== 'done') {
      table.setPath(choices(phase, design, stages.cut).map((c) => c.at), 'choice')
    }
    showPanel()
  }

  // Panel -----------------------------------------------------------------

  function preview() {
    const plane = readPlane(stages.finished, DELTA.grams)
    mini.set(plane, DELTA.bend * DEG)
    const { cruise, stability, span } = judge(plane)
    const mark = (id: string, share: number) => {
      document.getElementById(id)!.style.left = `${Math.min(1, Math.max(0, share)) * 100}%`
    }
    mark('pace-mark', cruise === null ? 0 : (cruise - 3) / 10)
    mark('steady-mark', stability / 0.24)
    const trimmed = stages.cut.trimmed * 1e4
    document.getElementById('figures')!.textContent = stability < 0.03 || cruise === null
      ? '太不穩定，很可能會翻筋斗。'
      : `翼展 ${centimetres(span)}${trimmed > 0 ? `，剪走 ${trimmed.toFixed(0)} 平方厘米` : ''}`
  }

  function showPanel() {
    if (phase === 'done') {
      shell.setPanel({
        step: `你的${DELTA.name}摺好了。`,
        hint: `頂帶 ${centimetres(design.band)}，機頭 ${design.lean}°，機身 ${centimetres(design.tail)}${design.cuts.length ? `，剪了 ${design.cuts.length} 刀` : ''}。`,
        back: { label: '上一步', act: goBack },
        demo: { label: '再摺一架', act: start },
        main: {
          label: '拿去試飛',
          act() {
            last = design
            saveDesign(design)
            shell.finish(stages.finished)
          },
        },
      })
      return
    }
    const back: Button = phase === 'band'
      ? shell.skip(() => build(last ?? STANDARD).finished)
      : { label: '上一步', act: goBack }
    if (phase === 'cut') {
      const old = last?.cuts ?? []
      shell.setPanel({
        step: '想改裝就剪一刀，兩邊會一起剪。',
        hint: hint || '畫直線剪走一邊，畫 V 形剪出缺口。',
        back,
        demo: { label: '照上次剪', act: old.length && !design.cuts.length ? () => repeatCuts(old) : null },
        main: { label: '摺機翼', act() { phase = 'tail'; ready() } },
      })
      return
    }
    const size = phase
    shell.setPanel({
      step: QUESTIONS[size].ask,
      hint: hint || (last ? '拖黑點到紅線上任何位置。紅圈是上次的位置。' : '拖黑點到紅線上任何位置，由你決定。'),
      back,
      demo: { label: '隨機', act: () => fold(size, randomSize(size), true) },
      main: { label: last ? '照上次' : '用標準', act: () => fold(size, suggested(size), true) },
    })
  }

  // Folding ---------------------------------------------------------------

  /** Makes a fold at the chosen size, then everything after it that needs no decision. */
  function fold(size: Size, value: number, assisted: boolean) {
    set({ [size]: value })
    const after = paperAfter(size)
    const next = () => {
      if (size === 'band') { phase = 'lean'; ready() }
      else if (size === 'lean') halve()
      else foldOtherWing()
    }
    sound.fold()
    if (!assisted) shell.animate(0.3, (t) => table.show(after, size === 'lean' ? Math.PI : springing(t)), next)
    else if (size !== 'lean') shell.animate(0.7, (t) => table.show(after, Math.PI * t), next)
    else {
      shell.animate(0.5, (t) => table.show(stages.oneCorner, Math.PI * t), () => {
        sound.fold()
        shell.animate(0.5, (t) => table.show(after, Math.PI * t), next)
      })
    }
  }

  function turnOverThen(paper: Paper, next: Paper, then: () => void) {
    sound.turn()
    shell.animate(0.65, (t) => table.show({ ...paper, latest: null }, Math.PI, t), () => {
      sound.fold()
      shell.animate(0.6, (t) => table.show(next, Math.PI * t), then)
    })
  }
  const halve = () => turnOverThen(stages.cornered, stages.halved, () => { phase = 'cut'; ready() })
  const foldOtherWing = () => turnOverThen(stages.oneWing, stages.finished, () => {
    phase = 'done'
    ready()
    sound.finished()
  })

  function goBack() {
    if (phase === 'cut' && design.cuts.length) {
      set({ cuts: design.cuts.slice(0, -1) })
      return ready('上一刀已還原。')
    }
    phase = ({ band: 'band', lean: 'band', cut: 'lean', tail: 'cut', done: 'tail' } as const)[phase]
    ready()
  }

  function start() {
    design = { ...(last ?? STANDARD), cuts: [] }
    stages = build(design)
    phase = 'band'
    preview()
    ready()
  }

  // Scissors --------------------------------------------------------------

  function cutAlong(points: Point[]) {
    const lines = readStroke(stages.cut, points)
    if (!lines) return ready('這一刀沒有剪到紙。由紙外面畫到另一邊。')
    const cuts = [...design.cuts, lines]
    if (!usable({ ...design, cuts })) return ready('剪走太多就飛不起來，這一刀不算。')
    drop(cuts, snip(stages.cut, lines).scraps)
  }

  function repeatCuts(cuts: Design['cuts']) {
    let paper = stages.cut
    const scraps = cuts.flatMap((lines) => {
      const result = snip(paper, lines)
      paper = result.paper
      return result.scraps
    })
    if (!usable({ ...design, cuts })) return ready('這次的尺寸不同，上次的剪法會剪走太多。')
    drop(cuts, scraps)
  }

  function drop(cuts: Design['cuts'], scraps: ReturnType<typeof snip>['scraps']) {
    sound.snip()
    set({ cuts })
    table.show(stages.cut)
    shell.animate(0.5, (t) => table.setScraps(scraps, t), () => {
      table.setScraps([], 0)
      ready('剪好了。可以再剪，或者摺機翼。')
    })
  }

  return {
    craft: DELTA,
    start,
    resume() {
      if (phase === 'done') return start()
      preview()
      ready()
    },
    down(at) {
      if (phase === 'done') return false
      if (phase === 'cut') {
        stroke = [table.toTable(at)]
        return true
      }
      if (distance(table.toScreen(corner(phase, design, stages.cut)), at) > REACH) {
        hint = '由黑點開始拖。'
        showPanel()
        return false
      }
      drag = { value: null, options: choices(phase, design, stages.cut) }
      table.setCreases([], false)
      return true
    },
    move(at) {
      const point = table.toTable(at)
      if (stroke) {
        if (distance(point, stroke.at(-1)!) > 0.0015) stroke.push(point)
        table.setPath(stroke, 'cut')
        return
      }
      if (!drag || phase === 'cut' || phase === 'done') return
      const best = drag.options.reduce((a, b) => (distance(b.at, point) < distance(a.at, point) ? b : a))
      const held = distance(best.at, point) > STRAY ? null : best.value
      if (held === drag.value) return
      drag.value = held
      if (held !== null) {
        set({ [phase]: held })
        sound.notch()
      }
      hint = held === null ? '' : QUESTIONS[phase].tell(held)
      showPanel()
    },
    up(_, cancelled) {
      if (stroke) {
        const points = stroke
        stroke = null
        table.setPath(null, 'cut')
        if (cancelled) ready()
        else cutAlong(points)
        return
      }
      if (!drag || phase === 'cut' || phase === 'done') return
      const { value } = drag
      drag = null
      if (value === null || cancelled) ready(cancelled ? '' : '離紅線太遠，紙彈回去了。再試一次。')
      else fold(phase, value, false)
    },
    frame(now) {
      mini.draw(table)
      if (phase === 'cut' || phase === 'done') return stroke?.at(-1) ?? null
      const from = corner(phase, design, stages.cut)
      if (drag) {
        const after = paperAfter(phase)
        const chosen = drag.value !== null
        table.show(chosen ? after : paperNow())
        const at = landing(phase, design, stages.cut)
        table.setHandles([chosen ? at : from])
        table.setTarget(null)
        table.setCreases(chosen ? [hinge(after)] : [], false)
        return chosen ? at : from
      }
      const to = landing(phase, { ...design, [phase]: suggested(phase) }, stages.cut)
      table.setHandles([from, between(from, to, shell.calm() ? 0 : hintAt(now))])
      table.setTarget(last ? to : null)
      return null
    },
    progress: () => ({
      phase,
      done: phase === 'done',
      design,
      corner: phase === 'cut' || phase === 'done' ? null : table.toScreen(corner(phase, design, stages.cut)),
      options: phase === 'cut' || phase === 'done' ? []
        : choices(phase, design, stages.cut).map(({ value, at }) => ({ value, at: table.toScreen(at) })),
      screen: (points: Point[]) => points.map((p) => table.toScreen(p)),
    }),
  }
}

function randomSize(size: Size): number {
  const { min, max, step } = LIMITS[size]
  return min + step * Math.floor(Math.random() * (Math.round((max - min) / step) + 1))
}
