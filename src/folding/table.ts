import * as THREE from 'three'
import { Line2 } from 'three/addons/lines/Line2.js'
import { LineGeometry } from 'three/addons/lines/LineGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { Sharpness } from '../app/sharpness'
import { sideOf, uncovered, type Point } from '../fold/geometry'
import { outline, type Paper } from '../fold/paper'
import { matTexture } from './matTexture'

/** Metres between layers. */
const LAYER = 0.0001
/** Marks sit barely above the paper: seen at a slant, height would shift them off their corner. */
const MARK = 0.001
const RED = 0xe8432e
const INK = 0x17302d
/** Room around the sheet, including a dart wing that hangs below its bottom edge. */
const EDGES: Array<[number, number]> = [[-0.118, 0.305], [0.118, 0.305], [-0.118, -0.02], [0.118, -0.02]]
/** The same around a sheet lying on its long side. */
const WIDE: typeof EDGES = [[-0.16, 0.22], [0.16, 0.22], [-0.16, -0.02], [0.16, -0.02]]
const LOUPE = 128
const ZOOM = 2.5

/** The two ends of the latest fold's crease. */
export function hinge(paper: Paper): [Point, Point] {
  const { line, moved } = paper.latest!
  const along: Point = [-line.normal[1], line.normal[0]]
  const spots = moved.flatMap((i) => outline(paper.faces[i]!))
    .filter((p) => Math.abs(sideOf(line, p)) < 1e-4)
    .map((p) => p[0] * along[0] + p[1] * along[1])
  const at = (t: number): Point =>
    [line.normal[0] * line.offset + along[0] * t, line.normal[1] * line.offset + along[1] * t]
  return [at(Math.min(...spots)), at(Math.max(...spots))]
}

/** Everything drawn on the folding table. The paper lies in the xy plane with z up. */
export class Table {
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(30, 1, 0.2, 10)
  private readonly magnifier = new THREE.PerspectiveCamera()
  private readonly paper = new THREE.Group()
  private readonly edges: THREE.LineSegments
  private readonly sides: THREE.Mesh[]
  private readonly target = marker(new THREE.RingGeometry(0.0055, 0.0072, 40), RED)
  private readonly targetDot = marker(new THREE.CircleGeometry(0.0012, 16), RED)
  private readonly handles: THREE.Group[]
  private readonly guides = new THREE.Group()
  private readonly sharpness: Sharpness
  private readonly path: Line2
  private readonly scraps = new THREE.Group()
  private wide = false
  private lift = 0
  private seen = ''

  constructor(private readonly canvas: HTMLCanvasElement, private readonly loupe: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
    this.sharpness = new Sharpness(this.renderer)
    this.renderer.shadowMap.enabled = true
    this.sizeLoupe()

    const mat = new THREE.Mesh(
      new THREE.PlaneGeometry(4, 4),
      new THREE.MeshStandardMaterial({
        map: matTexture(40, 40, this.renderer.capabilities.getMaxAnisotropy()), roughness: 1,
      }),
    )
    mat.position.z = -0.0005
    mat.receiveShadow = true

    const shape = new THREE.BufferGeometry()
    const paper = { roughness: 0.95, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }
    this.sides = [
      new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ ...paper, color: 0xfffdf7, side: THREE.FrontSide })),
      new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ ...paper, color: 0xffc93c, side: THREE.BackSide })),
    ]
    for (const side of this.sides) side.castShadow = side.receiveShadow = true
    this.edges = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0.5 }),
    )
    this.paper.add(...this.sides, this.edges)
    for (const object of [...this.sides, this.edges]) object.frustumCulled = false

    this.path = new Line2(new LineGeometry(), PATHS.choice)
    this.path.renderOrder = 9
    this.path.frustumCulled = false
    this.handles = Array.from({ length: 40 }, () => {
      const group = new THREE.Group()
      group.add(
        marker(new THREE.CircleGeometry(0.0052, 32), 0xfffdf7),
        marker(new THREE.CircleGeometry(0.004, 32), INK, 12),
      )
      return group
    })

    const sun = new THREE.DirectionalLight(0xfff6e6, 2.3)
    sun.position.set(-0.35, 0.65, 1.2)
    sun.target.position.set(0, 0.14, 0)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    Object.assign(sun.shadow.camera, { left: -0.3, right: 0.3, top: 0.3, bottom: -0.3, near: 0.5, far: 2.2 })
    sun.shadow.normalBias = 0.0004
    this.scene.add(
      mat, this.paper, this.target, this.targetDot, ...this.handles, this.guides,
      this.path, this.scraps,
      sun, sun.target, new THREE.HemisphereLight(0xffffff, 0x9fc4bd, 1.7),
    )
    this.clearMarks()
  }

  private sizeLoupe() {
    this.loupe.width = this.loupe.height = LOUPE * this.renderer.getPixelRatio()
  }

  /** Call once a frame with the milliseconds since the last. */
  keepUp(milliseconds: number) {
    if (!this.sharpness.watch(milliseconds)) return
    this.sizeLoupe()
    this.seen = ''
  }

  /** Says which way the sheet lies, for the next `fit`. */
  setSheet(wide: boolean) {
    this.wide = wide
  }

  /** Fits the sheet between the header and the panel. */
  fit(top: number, bottom: number) {
    const { clientWidth: w, clientHeight: h } = this.canvas
    const state = [w, h, top, bottom, this.wide].join()
    if (!w || !h || state === this.seen) return
    this.seen = state
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.clearViewOffset()
    const room = h - top - bottom
    const middle = new THREE.Vector3(0, this.wide ? 0.1 : 0.1425, 0)
    for (let distance = 0.4; distance < 4; distance *= 1.02) {
      this.camera.position.set(0, middle.y - 0.24 * distance, 0.97 * distance)
      this.camera.lookAt(middle)
      this.camera.updateMatrixWorld()
      const fits = (this.wide ? WIDE : EDGES).every(([x, y]) => {
        const p = new THREE.Vector3(x, y, 0).project(this.camera)
        return Math.abs(p.x) < 1 && Math.abs(p.y) < room / h
      })
      if (fits) break
    }
    this.lift = h / 2 - (top + room / 2)
    this.camera.setViewOffset(w, h, 0, this.lift, w, h)
  }

  toScreen([x, y]: Point): Point {
    const p = new THREE.Vector3(x, y, 0).project(this.camera)
    return [(p.x + 1) / 2 * this.canvas.clientWidth, (1 - p.y) / 2 * this.canvas.clientHeight]
  }

  toTable([x, y]: Point): Point {
    const ray = new THREE.Raycaster()
    ray.setFromCamera(new THREE.Vector2(
      x / this.canvas.clientWidth * 2 - 1, 1 - y / this.canvas.clientHeight * 2,
    ), this.camera)
    const hit = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), new THREE.Vector3())
    return hit ? [hit.x, hit.y] : [0, 0]
  }

  /**
   * Shows a paper with its latest fold swung to an angle: π lies flat, 0 is not folded yet.
   * `turn` runs from 0 to 1 as the whole paper is turned over.
   */
  show(paper: Paper, angle = Math.PI, turn = 0) {
    const moved = new Set(paper.latest?.moved)
    const line = paper.latest?.line
    const raised = Math.PI - angle
    const hingeHeight = (paper.faces.length - moved.size) * LAYER
    const [sin, cos] = [Math.sin(raised), Math.cos(raised)]
    const place = ([x, y]: Point, layer: number): [number, number, number] => {
      const height = layer * LAYER
      if (!line || raised === 0 || !moved.has(layer)) return [x, y, height]
      const [nx, ny] = line.normal
      const out = -sideOf(line, [x, y])
      const above = height - hingeHeight
      const slide = out - (out * cos - above * sin)
      return [x + nx * slide, y + ny * slide, hingeHeight + out * sin + above * cos]
    }

    const triangles: number[] = []
    const lines: number[] = []
    paper.faces.forEach((face, layer) => {
      const points = outline(face).map((p) => place(p, layer))
      points.forEach((p, i) => {
        const next = (i + 1) % points.length
        for (const part of uncovered(paper.seams, face.sheet[i]!, face.sheet[next]!)) {
          for (const t of part) lines.push(...p.map((v, k) => v + (points[next]![k]! - v) * t))
        }
        if (i > 1) triangles.push(...points[0]!, ...points[i - 1]!, ...p)
      })
    })
    const shape = this.sides[0]!.geometry
    shape.setAttribute('position', new THREE.Float32BufferAttribute(triangles, 3))
    shape.computeVertexNormals()
    this.edges.geometry.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3))

    this.paper.rotation.y = Math.PI * turn
    this.paper.position.z = Math.sin(Math.PI * turn) * 0.11 + (turn > 0.5 ? paper.faces.length * LAYER : 0)
  }

  clearMarks() {
    this.target.visible = this.targetDot.visible = false
    for (const handle of this.handles) handle.visible = false
    this.path.visible = false
    this.clearGuides()
  }

  private clearGuides() {
    for (const line of this.guides.children as Line2[]) line.geometry.dispose()
    this.guides.clear()
  }

  setTarget(at: Point | null, pulse = 1) {
    this.target.visible = this.targetDot.visible = at !== null
    if (!at) return
    for (const mark of [this.target, this.targetDot]) mark.position.set(at[0], at[1], MARK)
    this.target.scale.setScalar(pulse)
  }

  /** A line to choose a point on, or the way the scissors will go. */
  setPath(points: Point[] | null, kind: keyof typeof PATHS) {
    this.path.visible = points !== null && points.length > 1
    if (!points || !this.path.visible) return
    this.path.geometry.dispose()
    this.path.geometry = new LineGeometry()
    this.path.geometry.setPositions(points.flatMap((p) => [...p, MARK]))
    this.path.material = PATHS[kind]
  }

  /** Paper that has just been cut off, sliding away as `t` goes from 0 to 1. */
  setScraps(shapes: ReadonlyArray<readonly Point[]>, t: number) {
    if (this.scraps.children.length !== shapes.length) {
      for (const scrap of this.scraps.children as THREE.Mesh[]) scrap.geometry.dispose()
      this.scraps.clear()
      for (const shape of shapes) {
        const outline = new THREE.Shape(shape.map(([x, y]) => new THREE.Vector2(x, y)))
        this.scraps.add(new THREE.Mesh(new THREE.ShapeGeometry(outline), SCRAP))
      }
    }
    this.scraps.position.set(-0.05 * t, -0.03 * t, MARK)
    SCRAP.opacity = 1 - t
  }

  /** Dots to drag. `small` ones come after the others. */
  setHandles(points: Point[], small: Point[] = []) {
    this.handles.forEach((handle, i) => {
      const at = points[i] ?? small[i - points.length]
      handle.scale.setScalar(i < points.length ? 1 : 0.65)
      handle.visible = Boolean(at)
      if (at) handle.position.set(at[0], at[1], MARK)
    })
  }

  /** Dashed creases to make, or a solid one while the paper follows the finger. */
  setCreases(creases: Array<[Point, Point]>, dashed: boolean) {
    this.clearGuides()
    for (const [a, b] of creases) {
      const geometry = new LineGeometry()
      geometry.setPositions([...a, MARK, ...b, MARK])
      const line = new Line2(geometry, dashed ? DASHED : SOLID)
      line.computeLineDistances()
      line.renderOrder = 8
      line.frustumCulled = false
      this.guides.add(line)
    }
  }

  render(magnify: Point | null) {
    this.loupe.hidden = !magnify
    if (magnify) this.renderLoupe(this.toScreen(magnify))
    this.renderer.render(this.scene, this.camera)
  }

  get pixelRatio() { return this.renderer.getPixelRatio() }

  /**
   * Draws another picture into a corner of the main canvas and copies it out to its own. Call
   * before `render`, which covers the corner again.
   */
  drawAside(scene: THREE.Scene, camera: THREE.Camera, target: HTMLCanvasElement, w: number, h: number) {
    this.renderer.setViewport(0, 0, w, h)
    this.renderer.setScissor(0, 0, w, h)
    this.renderer.setScissorTest(true)
    this.renderer.render(scene, camera)
    this.renderer.setScissorTest(false)
    const { width, height } = target
    target.getContext('2d')!.drawImage(
      this.canvas, 0, this.canvas.height - height, width, height, 0, 0, width, height,
    )
    this.renderer.setViewport(0, 0, this.canvas.clientWidth, this.canvas.clientHeight)
  }

  private renderLoupe([x, y]: Point) {
    const { clientWidth: w, clientHeight: h } = this.canvas
    const span = LOUPE / ZOOM
    this.magnifier.copy(this.camera, false)
    this.magnifier.setViewOffset(w, h, x - span / 2, y - span / 2 + this.lift, span, span)
    this.drawAside(this.scene, this.magnifier, this.loupe, LOUPE, LOUPE)

    // Above the finger, or beside it where there is no room above.
    const above = y - LOUPE - 52
    const left = above > 8
      ? Math.min(w - LOUPE - 8, Math.max(8, x - LOUPE / 2))
      : x > w / 2 ? x - LOUPE - 52 : x + 52
    this.loupe.style.transform = `translate(${left}px, ${above > 8 ? above : Math.max(8, y - LOUPE / 2)}px)`
  }
}

const DASHED = new LineMaterial({
  color: RED, linewidth: 3, dashed: true, dashSize: 0.006, gapSize: 0.004, depthTest: false,
})
const SOLID = new LineMaterial({ color: RED, linewidth: 2.5, depthTest: false })

const PATHS = {
  choice: new LineMaterial({ color: RED, linewidth: 6, transparent: true, opacity: 0.75, depthTest: false }),
  cut: new LineMaterial({ color: INK, linewidth: 3, depthTest: false }),
}
const SCRAP = new THREE.MeshBasicMaterial({ color: 0xffe3a0, transparent: true, side: THREE.DoubleSide })

function marker(geometry: THREE.BufferGeometry, color: number, order = 11) {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color, depthTest: false }))
  mesh.renderOrder = order
  return mesh
}
