import { loadBest } from '../app/settings'
import { sound } from '../app/sound'
import { distance, type Point } from '../fold/geometry'
import type { Paper } from '../fold/paper'
import { runRecipe, type Recipe } from '../fold/recipes'
import { between, hintAt, REACH, springing, type Bench, type Shell } from './bench'
import {
  begin, closeEnough, commit, currentStep, folded, landing, needsTurn, snap, summarize, tasks, turn,
  type Session, type Task,
} from './guide'
import { hinge } from './table'

/** Folding a known design by laying each corner on its mark. */
export function guidedBench(recipe: Recipe, shell: Shell): Bench {
  const { table } = shell
  let session: Session = begin(recipe)
  let hint = ''
  let drag: { task: Task; drop: Point; near: boolean; paper: Paper } | null = null

  /** The remaining folds of this step, worked out once per paper. */
  let known: { session: Session; tasks: Task[] } | null = null
  function open(): Task[] {
    if (known?.session !== session) known = { session, tasks: tasks(session) }
    return known.tasks
  }

  function ready(message = '') {
    hint = message
    if (needsTurn(session)) {
      const { paper } = session
      sound.turn()
      shell.animate(0.8, (t) => table.show({ ...paper, latest: null }, Math.PI, t), () => {
        session = turn(session)
        ready(message)
      })
      return
    }
    table.clearMarks()
    table.show(session.paper)
    table.setCreases(open().map((task) => hinge(folded(session.paper, task, task.pull.to))), true)
    showPanel()
  }

  function finish(task: Task, drop: Point, paper: Paper, assisted: boolean) {
    const next = commit(session, task, drop, { assisted })
    const record = next.records.at(-1)!
    const message = assisted ? '' : `偏差 ${(record.miss * 1000).toFixed(1)} 毫米。下一摺：把黑點拖到紅圈。`
    const settle = () => {
      session = next
      ready(message)
      if (!currentStep(session)) sound.finished()
    }
    sound.fold()
    // A fold made by hand is already down, so it only springs up a little as it is pressed flat.
    const angle = assisted ? (t: number) => Math.PI * t : springing
    shell.animate(assisted ? 0.8 : 0.3, (t) => table.show(paper, angle(t)), () => {
      if (task.pull.open) shell.animate(0.7, (t) => table.show(paper, Math.PI * (1 - t)), settle)
      else settle()
    })
  }

  function helpFold() {
    const task = open()[0]!
    finish(task, task.pull.to, folded(session.paper, task, task.pull.to), true)
  }

  function demonstrate() {
    const task = open()[0]!
    const paper = folded(session.paper, task, task.pull.to)
    shell.animate(2.2, (t) => {
      // Over, a pause to look, and back again.
      const swing = Math.min(1, Math.min(t, 1 - t) / 0.38)
      table.show(paper, Math.PI * swing)
    }, () => ready('輪到你：把黑點拖到紅圈。'))
  }

  function goBack() {
    session = session.previous!
    ready()
  }

  function start() {
    session = begin(recipe)
    ready()
  }

  function introduce() {
    const best = loadBest(recipe.id)
    return recipe.about + (best > 0 ? `最佳 ${best.toFixed(2)} 米。` : '')
  }

  function showPanel() {
    const step = currentStep(session)
    if (!step) {
      const { own, total, averageMiss, worst } = summarize(session)
      shell.setPanel({
        step: `${recipe.name}摺好了。`,
        hint: own
          ? `${total} 摺之中你親手摺了 ${own} 摺，平均偏差 ${(averageMiss * 1000).toFixed(1)} 毫米，最大在第 ${worst!.step + 1} 步。`
          : '這架由電腦代摺。試試自己摺一架。',
        back: { label: '上一步', act: goBack },
        demo: { label: '再摺一架', act: start },
        main: { label: '拿去試飛', act: () => shell.finish(session.paper) },
      })
      return
    }
    shell.setPanel({
      step: `第 ${session.step + 1} 步，共 ${recipe.steps.length} 步：${step.text}`,
      hint: hint || (session.previous ? '把黑點拖到紅圈。' : introduce()),
      back: session.previous
        ? { label: '上一步', act: goBack }
        : shell.skip(() => runRecipe(recipe).at(-1)!),
      demo: { label: '示範', act: demonstrate },
      main: { label: '幫我摺', act: helpFold },
    })
  }

  return {
    craft: recipe,
    previews: false,
    start,
    resume: () => (currentStep(session) ? ready() : start()),
    down(at) {
      const gap = (task: Task) => distance(table.toScreen(task.pull.from), at)
      const task = [...open()].sort((a, b) => gap(a) - gap(b))[0]
      if (!task) return false
      if (gap(task) > REACH) {
        hint = '由黑點開始拖。'
        showPanel()
        return false
      }
      table.clearMarks()
      drag = { task, drop: task.pull.from, near: false, paper: session.paper }
      return true
    },
    move(at) {
      if (!drag) return
      const { from, to } = drag.task.pull
      const aimed = landing(drag.task, table.toTable(at))
      if (distance(aimed, from) < 0.004) {
        Object.assign(drag, { drop: from, near: false, paper: session.paper })
        return
      }
      const drop = snap(aimed, to)
      const near = closeEnough(aimed, to)
      if (near && !drag.near) sound.tick()
      Object.assign(drag, { drop, near, paper: folded(session.paper, drag.task, drop) })
    },
    up(_, cancelled) {
      if (!drag) return
      const { task, drop, near, paper } = drag
      drag = null
      if (near && !cancelled) finish(task, drop, paper, false)
      else if (paper === session.paper) ready()
      else {
        shell.animate(0.35, (t) => table.show(paper, Math.PI * (1 - t)), () =>
          ready('離紅圈太遠，紙彈回去了。再試一次。'))
      }
    },
    frame(now) {
      if (drag) {
        table.show(drag.paper)
        table.setTarget(drag.task.pull.to, drag.near ? 1.25 : 1)
        table.setHandles([drag.drop])
        table.setCreases(drag.paper === session.paper ? [] : [hinge(drag.paper)], false)
        return drag.drop
      }
      // Show the way: one dot sets off from its corner toward the ring, again and again.
      const [first, second] = open()
      if (first) {
        const { from, to } = first.pull
        table.setHandles([from, second?.pull.from ?? between(from, to, shell.calm() ? 0 : hintAt(now))])
        table.setTarget(to, 1 + 0.12 * Math.sin(now / 220))
      }
      return null
    },
    progress: () => ({
      step: session.step,
      done: !currentStep(session),
      pulls: drag ? [] : open().map(({ pull }) => ({ from: table.toScreen(pull.from), to: table.toScreen(pull.to) })),
    }),
  }
}
