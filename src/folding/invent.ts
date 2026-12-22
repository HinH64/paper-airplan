import { readPlane, type FoldedPlane } from '../bridge/plane'
import { loadInvention, saveInvention } from '../app/settings'
import { sound } from '../app/sound'
import {
  aim, centreEnds, EXAMPLE, finish, FREE, freshSheet, handles, limitWings, perform, remake,
  usualWings, wingEnds, type Act, type Handle, type Invention, type WingLine,
} from '../fold/free'
import { distance, type Point } from '../fold/geometry'
import { snip, type Paper } from '../fold/paper'
import { readStroke } from '../fold/scissors'
import { centimetres, REACH, springing, turnOverThen, type Bench, type Button, type Shell } from './bench'
import { startingBend } from './judge'
import { hinge } from './table'

/** Share of the sheet that must stay in one piece for the next fold to have something to hold. */
const LEAST = 0.1

/** The paper after everything done so far, and how it got there. */
interface Moment { paper: Paper; act: Act | null; previous: Moment | null }

/** Folding with no steps to follow: any corner or edge, to anywhere, as often as wanted. */
export function inventBench(shell: Shell): Bench {
  const { table } = shell
  let wide = false
  let now: Moment = { paper: freshSheet(wide), act: null, previous: null }
  /** Set once the paper is folded in half. */
  let wings: WingLine | null = null
  let made: { oneWing: Paper; finished: Paper } | null = null
  let last = safe(loadInvention())
  let bend = FREE.bend

  let symmetric = true
  let cutting = false
  let hint = ''
  let drag: { handle: Handle; finger: Point; act: Act | null; shown: Paper; moved: boolean } | null = null
  let pinch: 'front' | 'tail' | null = null
  let stroke: Point[] | null = null
  let grips: Handle[] = []

  const acts = (): Act[] => {
    const list: Act[] = []
    for (let at: Moment | null = now; at; at = at.previous) if (at.act) list.unshift(at.act)
    return list
  }
  const halved = () => wings !== null
  const invention = (): Invention => ({ wide, acts: acts(), wings: wings! })

  // Preview ---------------------------------------------------------------

  /** The plane this paper would make if it were finished now. */
  function planeFrom(paper: Paper): FoldedPlane | null {
    try {
      const half = wings ? paper : perform(paper, { kind: 'halve' }).at(-1)!
      return readPlane(finish(half, wings ?? usualWings(half)).finished, FREE.grams)
    } catch {
      return null
    }
  }

  /** Paper whose preview is still to be drawn while a finger drags, and when there is time for it. */
  let waiting: Paper | null = null
  let restUntil = 0

  function preview(paper: Paper) {
    waiting = null
    const plane = planeFrom(paper)
    if (plane) bend = startingBend(plane)
    shell.preview.show(plane, bend, paper.trimmed)
    return plane
  }

  // Panel -----------------------------------------------------------------

  function ready(message = '') {
    hint = message
    table.setSheet(wide)
    table.clearMarks()
    table.show(made ? made.finished : now.paper)
    grips = made || halved() ? [] : handles(now.paper)
    const plane = preview(now.paper)
    if (!made) showCreases()
    showPanel(plane !== null)
  }

  function showCreases() {
    const line = wings ? wingEnds(now.paper, wings) : centreEnds(now.paper)
    table.setCreases(line.length === 2 ? [line as [Point, Point]] : [], true)
  }

  function showPanel(possible = true) {
    const readymade = () => remake(last ?? {
      wide: false, acts: [...EXAMPLE, { kind: 'halve' }], wings: { front: 0.005, tail: 0.03 },
    })
    // Five buttons share the row here, so this one gets a shorter name.
    const back: Button = now.previous ? { label: '上一步', act: goBack } : { ...shell.skip(readymade), label: '試飛' }
    const scissors: Button = {
      label: '剪刀', on: cutting,
      act() { cutting = !cutting; ready() },
    }
    const mirrored: Button = {
      label: '對稱', on: symmetric,
      act() { symmetric = !symmetric; ready(symmetric ? '兩邊會一起摺、一起剪。' : '只摺一邊、只剪一邊。') },
    }

    if (made) {
      const count = acts().filter((act) => act.kind === 'fold').length
      const cuts = acts().filter((act) => act.kind === 'cut').length
      shell.setPanel({
        step: '你發明的飛機摺好了。',
        hint: `自己想的 ${count} 摺${cuts ? `，剪了 ${cuts} 刀` : ''}。`,
        back: { label: '上一步', act() { made = null; ready() } },
        demo: { label: '再摺一架', act: start },
        main: {
          label: '拿去試飛',
          act() {
            last = invention()
            saveInvention(last)
            shell.finish(made!.finished)
          },
        },
      })
    } else if (wings) {
      shell.setPanel({
        step: '機翼線放哪裡？',
        hint: hint || (cutting ? '畫直線剪走一邊，畫 V 形剪出缺口。' : '拖兩個黑點，紅線以外的紙就是機翼。'),
        back,
        tools: [scissors],
        main: { label: '摺機翼', act: possible ? foldBoth : null },
      })
    } else {
      const fresh = !now.previous
      shell.setPanel({
        step: fresh ? '由你發明一架飛機' : cutting ? '剪哪裡？' : '下一摺，由你決定',
        hint: hint || (cutting ? '畫直線剪走一邊，畫 V 形剪出缺口。'
          : fresh ? '拖黑點去任何地方，例如把一角拖到中線。'
          : possible ? '繼續摺，或者對摺做機身。' : '紅線兩邊都要有紙，才可以對摺。'),
        back,
        tools: fresh ? [
          last ? { label: '上次', act: () => recall(last!, '這是你上次的摺法。按「上一步」可以由任何一步改起。') }
            : { label: '範例', act: () => recall({ wide: false, acts: EXAMPLE, wings: { front: 0, tail: 0 } }, '這是飛鏢的摺法。繼續摺，或按「上一步」改。') },
          { label: wide ? '直放' : '橫放', act() { wide = !wide; start(wide) } },
          mirrored,
        ] : [
          { label: '翻面', act: () => turn() },
          scissors,
          mirrored,
        ],
        main: { label: '對摺', act: possible ? foldInHalf : null },
      })
    }
  }

  // Doing and undoing -----------------------------------------------------

  const note = (act: Act, paper: Paper) => { now = { paper, act, previous: now } }

  function goBack() {
    if (now.act?.kind === 'halve') wings = null
    now = now.previous!
    ready()
  }

  function start(across = false) {
    wide = across
    now = { paper: freshSheet(wide), act: null, previous: null }
    wings = made = null
    cutting = false
    ready()
  }

  /** Lays out an earlier design up to its last free fold, ready to be changed. */
  function recall(design: Invention, message: string) {
    start(design.wide)
    for (const act of design.acts) {
      if (act.kind === 'halve') break
      note(act, perform(now.paper, act).at(-1)!)
    }
    sound.fold()
    ready(message)
  }

  function turn() {
    const { paper } = now
    sound.turn()
    shell.animate(0.7, (t) => table.show({ ...paper, latest: null }, Math.PI, t), () => {
      note({ kind: 'turn' }, perform(paper, { kind: 'turn' })[0]!)
      ready()
    })
  }

  function foldInHalf() {
    const act: Act = { kind: 'halve' }
    const { paper } = now
    const after = perform(paper, act)[1]!
    cutting = false
    turnOverThen(shell, paper, after, () => {
      note(act, after)
      // An earlier design folded again starts with its own wings.
      const known = last && JSON.stringify(last.acts.filter((a) => a.kind !== 'cut')) ===
        JSON.stringify(acts().filter((a) => a.kind !== 'cut'))
      wings = known ? limitWings(after, last!.wings) : usualWings(after)
      ready()
    })
  }

  function foldBoth() {
    const { oneWing, finished } = finish(now.paper, wings!)
    sound.fold()
    shell.animate(0.6, (t) => table.show(oneWing, Math.PI * t), () => {
      turnOverThen(shell, oneWing, finished, () => {
        made = { oneWing, finished }
        ready()
        sound.finished()
      })
    })
  }

  function settle(act: Act) {
    const [one, two] = perform(now.paper, act)
    const done = () => {
      note(act, two ?? one!)
      ready()
    }
    sound.fold()
    shell.animate(0.3, (t) => table.show(one!, springing(t)), () => {
      if (!two) return done()
      sound.fold()
      shell.animate(0.45, (t) => table.show(two, Math.PI * t), done)
    })
  }

  function cutAlong(points: Point[]) {
    const { paper } = now
    const lines = readStroke(paper, points)
    if (!lines) return ready('這一刀沒有剪到紙。由紙外面畫到另一邊。')
    // Folded in half, both sides lie on top of each other and are cut at once anyway.
    const act: Act = { kind: 'cut', lines, both: symmetric && !halved() }
    const [after] = perform(paper, act)
    if (paper.width * paper.height * (1 - LEAST) < after!.trimmed || (halved() && !planeFrom(after!))) {
      return ready('這樣剪，剩下的紙摺不成飛機。')
    }
    sound.snip()
    const { scraps } = snip(paper, lines)
    note(act, after!)
    if (wings) wings = limitWings(after!, wings)
    table.show(after!)
    shell.animate(0.5, (t) => table.setScraps(scraps, t), () => {
      table.setScraps([], 0)
      ready('剪好了。')
    })
  }

  // Input -----------------------------------------------------------------

  const nearest = (points: Point[], at: Point) => {
    const gaps = points.map((p) => distance(table.toScreen(p), at))
    const best = gaps.indexOf(Math.min(...gaps))
    return (gaps[best] ?? Infinity) > REACH ? -1 : best
  }

  return {
    get craft() { return { ...FREE, bend } },
    previews: true,
    start: () => start(),
    resume: () => (made ? start() : ready()),
    down(at) {
      if (made) return false
      if (cutting) {
        stroke = [table.toTable(at)]
        return true
      }
      const best = nearest(wings ? wingEnds(now.paper, wings) : grips.map((grip) => grip.at), at)
      if (best < 0) {
        hint = '由黑點開始拖。'
        showPanel(planeFrom(now.paper) !== null)
        return false
      }
      if (wings) pinch = best === 0 ? 'front' : 'tail'
      else {
        drag = { handle: grips[best]!, finger: grips[best]!.at, act: null, shown: now.paper, moved: false }
        table.clearMarks()
      }
      return true
    },
    move(at) {
      const point = table.toTable(at)
      if (stroke) {
        if (distance(point, stroke.at(-1)!) > 0.0015) stroke.push(point)
        table.setPath(stroke, 'cut')
      } else if (pinch && wings) {
        const next = limitWings(now.paper, { ...wings, [pinch]: Math.round(-point[0] * 1000) / 1000 })
        if (next[pinch] === wings[pinch]) return
        wings = next
        sound.notch()
        showCreases()
        hint = `機頭留 ${centimetres(wings.front)}，機尾留 ${centimetres(wings.tail)}。`
        showPanel(preview(now.paper) !== null)
      } else if (drag) Object.assign(drag, { finger: point, moved: true })
    },
    up(_, cancelled) {
      if (stroke) {
        const points = stroke
        stroke = null
        table.setPath(null, 'cut')
        if (cancelled) ready()
        else cutAlong(points)
      } else if (pinch) {
        pinch = null
        ready(hint)
      } else if (drag) {
        follow()
        const { act } = drag
        drag = null
        if (act && !cancelled) settle(act)
        else ready(cancelled ? '' : '這樣摺不到，紙彈回去了。拖遠一點，或者換個方向。')
      }
    },
    frame(time) {
      if (waiting && time > restUntil) {
        const began = performance.now()
        preview(waiting)
        // Thick papers take a while; leave most of the time to following the finger.
        restUntil = time + 5 * (performance.now() - began)
      }
      if (stroke) return stroke.at(-1)!
      if (drag) {
        follow()
        const { act, handle, shown } = drag
        const at = act?.kind === 'fold' ? act.to : handle.at
        table.show(shown)
        table.setHandles([at])
        table.setCreases(act ? [hinge(shown)] : [], false)
        return at
      }
      if (made || cutting) table.setHandles([])
      else if (wings) table.setHandles(wingEnds(now.paper, wings))
      else {
        table.setHandles(
          grips.filter((g) => !g.inward).map((g) => g.at), grips.filter((g) => g.inward).map((g) => g.at),
        )
      }
      return null
    },
    progress: () => ({
      kind: made ? 'done' : wings ? 'wings' : 'fold',
      done: made !== null,
      acts: acts(),
      wings,
      grips: grips.map(({ at, layers, inward }) => ({ at, layers, edge: inward !== null, screen: table.toScreen(at) })),
      screen: (points: Point[]) => points.map((p) => table.toScreen(p)),
    }),
  }

  /** Works out the fold under the finger, at most once a frame. */
  function follow() {
    if (!drag?.moved) return
    drag.moved = false
    const act = aim(now.paper, drag.handle, drag.finger, symmetric)
    const before = drag.act
    drag.act = act
    if (!act) {
      drag.shown = now.paper
      if (before) waiting = now.paper
      return
    }
    const stages = perform(now.paper, act)
    drag.shown = stages[0]!
    waiting = stages.at(-1)!
  }
}

/** A saved design, if it still folds. */
function safe(design: Invention | null): Invention | null {
  if (!design) return null
  try {
    readPlane(remake(design))
    return design
  } catch {
    return null
  }
}
