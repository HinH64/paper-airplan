import { sideOf, type Line, type Point } from '../fold/geometry'
import { outline, showsBack, type Paper } from '../fold/paper'

const FRONT = '#fffdf7'
const BACK = '#ffc93c'
const INK = '#17302d'

/** Maps metres on the table to pixels on the canvas. */
export interface Frame { x: number; y: number; scale: number }

export const toScreen = (f: Frame, p: Point): Point => [f.x + p[0] * f.scale, f.y - p[1] * f.scale]
export const toTable = (f: Frame, p: Point): Point => [(p[0] - f.x) / f.scale, (f.y - p[1]) / f.scale]

export interface Look {
  /** Angle of the latest fold: 0 is still open, π is folded flat. */
  angle?: number
  /** Turning the whole paper over: 1 is face on, 0 is edge on. */
  turn?: number
}

/** Draws the paper from above. A part-way fold is what the turning flap looks like from there. */
export function drawPaper(pen: CanvasRenderingContext2D, f: Frame, paper: Paper, look: Look = {}) {
  const { angle = Math.PI, turn = 1 } = look
  const lifted = new Set(angle < Math.PI ? paper.latest?.moved : [])
  const line = paper.latest?.line
  const place = (p: Point, i: number): Point => {
    if (lifted.has(i) && line) {
      const beyond = sideOf(line, p) * (1 + Math.cos(angle))
      p = [p[0] - line.normal[0] * beyond, p[1] - line.normal[1] * beyond]
    }
    return toScreen(f, [p[0] * turn, p[1]])
  }

  let order = paper.faces.map((_, i) => i)
  if (lifted.size && angle < Math.PI / 2) {
    // Until it passes upright, the flap's layers still lie in their old order.
    const flap = order.filter((i) => lifted.has(i)).reverse()
    const rest = order.filter((i) => !lifted.has(i))
    order = paper.latest!.direction === 'over' ? [...rest, ...flap] : [...flap, ...rest]
  }

  pen.lineJoin = 'round'
  for (const i of order) {
    const face = paper.faces[i]!
    const back = showsBack(face) !== (lifted.has(i) && angle < Math.PI / 2)
    pen.beginPath()
    outline(face).forEach((p, k) => {
      const [x, y] = place(p, i)
      if (k) pen.lineTo(x, y)
      else pen.moveTo(x, y)
    })
    pen.closePath()
    pen.fillStyle = back ? BACK : FRONT
    pen.fill()
    pen.strokeStyle = '#17302d70'
    pen.lineWidth = 1
    pen.stroke()
  }
}

/** A dashed crease, drawn a little past the paper on both sides. */
export function drawCrease(pen: CanvasRenderingContext2D, f: Frame, paper: Paper, line: Line) {
  const along: Point = [-line.normal[1], line.normal[0]]
  // Where the line crosses the paper, measured along it.
  const reach = paper.faces.map(outline).flatMap((shape) => shape.flatMap((p, i) => {
    const q = shape[(i + 1) % shape.length]!
    const [s, t] = [sideOf(line, p), sideOf(line, q)]
    if (s * t > 0 || Math.abs(s - t) < 1e-9) return []
    const u = s / (s - t)
    return [(p[0] + (q[0] - p[0]) * u) * along[0] + (p[1] + (q[1] - p[1]) * u) * along[1]]
  }))
  if (!reach.length) return
  const at = (t: number): Point => toScreen(f, [
    line.normal[0] * line.offset + along[0] * t, line.normal[1] * line.offset + along[1] * t,
  ])
  pen.save()
  pen.strokeStyle = '#e8432e'
  pen.lineWidth = 2.5
  pen.setLineDash([9, 6])
  pen.beginPath()
  pen.moveTo(...at(Math.min(...reach) - 0.008))
  pen.lineTo(...at(Math.max(...reach) + 0.008))
  pen.stroke()
  pen.restore()
}

export function drawTarget(pen: CanvasRenderingContext2D, [x, y]: Point) {
  pen.strokeStyle = '#e8432e'
  pen.lineWidth = 2
  pen.beginPath()
  pen.arc(x, y, 12, 0, Math.PI * 2)
  pen.moveTo(x - 18, y); pen.lineTo(x + 18, y)
  pen.moveTo(x, y - 18); pen.lineTo(x, y + 18)
  pen.stroke()
}

export function drawHandle(pen: CanvasRenderingContext2D, [x, y]: Point) {
  pen.beginPath()
  pen.arc(x, y, 7, 0, Math.PI * 2)
  pen.fillStyle = INK
  pen.fill()
  pen.strokeStyle = FRONT
  pen.lineWidth = 2
  pen.stroke()
}
