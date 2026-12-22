import * as THREE from 'three'
import { Line2 } from 'three/addons/lines/Line2.js'
import { LineGeometry } from 'three/addons/lines/LineGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

/** Metres. Roomy enough that no throw the game allows can reach a wall or the ceiling. */
export const HALL = { side: 18, far: -40, behind: 10, ceiling: 13.5 }
const LONG = HALL.behind - HALL.far
const MIDDLE = (HALL.behind + HALL.far) / 2

const AIR = 0xffd9bd
const PEACH = 0xfbc3a2
const CORAL = 0xee7c68
const DEEP = 0xd9604f
const CREAM = 0xfffdf7
const SUN = 0xffc93c
const INK = 0x17302d
const LIGHT = 0xfff6dc

/** A school gym built from coloured paper. */
export function buildWorld(scene: THREE.Scene, anisotropy: number) {
  scene.background = new THREE.Color(AIR)
  scene.fog = new THREE.Fog(AIR, 30, 130)
  const beams = roof()
  const target = new THREE.Group()
  scene.add(target)
  scene.add(floor(anisotropy), courtLines(), shell(), fittings(), beams, ...markers())
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd9a58a, 1.9))

  const sun = new THREE.DirectionalLight(0xfff4de, 2.2)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  sun.shadow.camera.left = sun.shadow.camera.bottom = -0.8
  sun.shadow.camera.right = sun.shadow.camera.top = 0.8
  sun.shadow.camera.far = 30
  sun.shadow.bias = -0.0005
  scene.add(sun, sun.target)
  return {
    /** Paints a circle to land in, or takes it away. */
    setTarget(at: { distance: number; side: number; radius: number } | null) {
      for (const ring of target.children as THREE.Mesh[]) ring.geometry.dispose()
      target.clear()
      if (!at) return
      for (const [outer, color, lift] of [[1, DEEP, 0], [0.72, CREAM, 0.002], [0.42, SUN, 0.004]] as const) {
        const ring = new THREE.Mesh(
          new THREE.CircleGeometry(at.radius * outer, 48), new THREE.MeshBasicMaterial({ color }),
        )
        ring.rotation.x = -Math.PI / 2
        ring.position.y = 0.006 + lift
        target.add(ring)
      }
      target.position.set(at.side, 0, -at.distance)
    },
    /** Clears the beams out of the way when the camera looks in from above them. */
    seenFrom(camera: THREE.Vector3) { beams.visible = camera.y < HALL.ceiling - 1.5 },
    /** Keeps the small shadow map centred on the plane. */
    follow(position: THREE.Vector3) {
      sun.target.position.copy(position)
      sun.position.copy(position).add(new THREE.Vector3(1.2, 9, 1.5))
    },
  }
}

function floor(anisotropy: number) {
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const pen = canvas.getContext('2d')!
  // Boards run the length of the hall, with their ends staggered.
  const boards = 8
  const board = size / boards
  for (let i = 0; i < boards; i++) {
    const end = (i * 197) % size
    for (const [from, length, shade] of [[end, size / 2, i * 5 % 8], [end + size / 2, size / 2, i * 3 % 8 + 2]] as const) {
      pen.fillStyle = `hsl(175 58% ${24 + shade * 0.45}%)`
      for (const wrap of [0, -size]) pen.fillRect(i * board, from + wrap, board - 1.5, length - 1.5)
    }
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(HALL.side, LONG / 4)
  texture.anisotropy = anisotropy
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2 * HALL.side, LONG),
    new THREE.MeshStandardMaterial({ map: texture, roughness: 0.8 }),
  )
  mesh.rotation.x = -Math.PI / 2
  mesh.position.z = MIDDLE
  mesh.receiveShadow = true
  return mesh
}

function courtLines() {
  const flat = (geometry: THREE.BufferGeometry, x: number, z: number) =>
    geometry.rotateX(-Math.PI / 2).translate(x, 0.003, z)
  const strip = (w: number, l: number, x: number, z: number) => flat(new THREE.PlaneGeometry(w, l), x, z)
  const [side, near, far] = [9, 4, -34]
  const middle = (near + far) / 2
  const lines = [
    strip(0.08, near - far, -side, middle), strip(0.08, near - far, side, middle),
    strip(2 * side, 0.08, 0, near), strip(2 * side, 0.08, 0, far),
    flat(new THREE.RingGeometry(2.72, 2.8, 48), 0, middle),
    ...[near - 5.8, far + 5.8].map((z) => flat(new THREE.RingGeometry(1.72, 1.8, 40), 0, z)),
  ]
  return new THREE.Mesh(mergeGeometries(lines), new THREE.MeshBasicMaterial({
    color: CREAM, transparent: true, opacity: 0.4,
  }))
}

/**
 * Walls and ceiling face inward only, so the camera can look in from outside when it backs away
 * to show a whole flight.
 */
function shell() {
  const parts: THREE.BufferGeometry[] = []
  const wall = (width: number, low: number, high: number, color: number, turn: number, x: number, z: number) =>
    parts.push(tint(new THREE.PlaneGeometry(width, high - low)
      .rotateY(turn).translate(x, (low + high) / 2, z), color))
  const { side, far, behind, ceiling } = HALL
  for (const [width, turn, x, z] of [
    [LONG, Math.PI / 2, -side, MIDDLE], [LONG, -Math.PI / 2, side, MIDDLE],
    [2 * side, 0, 0, far], [2 * side, Math.PI, 0, behind],
  ] as const) {
    wall(width, 0, 2.2, CORAL, turn, x, z)
    wall(width, 2.2, 2.5, CREAM, turn, x, z)
    wall(width, 2.5, ceiling, PEACH, turn, x, z)
  }
  parts.push(tint(new THREE.PlaneGeometry(2 * side, LONG)
    .rotateX(Math.PI / 2).translate(0, ceiling, MIDDLE), 0xf4a88c))

  // High windows along both sides.
  for (let z = behind - 5; z > far + 3; z -= 6) {
    for (const x of [-1, 1]) {
      for (const pane of [-1.05, 1.05]) {
        parts.push(tint(new THREE.PlaneGeometry(1.95, 2.8).rotateY(-x * Math.PI / 2)
          .translate(x * (side - 0.02), 6.2, z + pane), LIGHT))
      }
    }
  }
  // A folded plane painted on the end wall.
  const sheet = (points: Array<[number, number]>, color: number) => {
    const shape = new THREE.ShapeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))))
    parts.push(tint(shape.translate(0, 7, far + 0.03), color))
  }
  sheet([[-5, 0.6], [5, 2.6], [-1.6, -0.6]], CREAM)
  sheet([[5, 2.6], [-0.3, -1.1], [1.6, -2.4]], CREAM)
  sheet([[5, 2.6], [-1.6, -0.6], [-1.2, -2.6]], SUN)
  sheet([[5, 2.6], [-1.2, -2.6], [-0.3, -1.1]], DEEP)
  return new THREE.Mesh(mergeGeometries(parts), new THREE.MeshBasicMaterial({ vertexColors: true }))
}

/** Bench seats and a hoop. */
function fittings() {
  const { side, far } = HALL
  const parts: THREE.BufferGeometry[] = []
  for (const [from, to] of [[4, -9], [-11, -24], [-26, -37]] as const) {
    for (let row = 0; row < 5; row++) {
      const height = (row + 1) * 0.42
      parts.push(box(0.55, height, from - to, -side + 2.6 - row * 0.55, height / 2, (from + to) / 2, row % 2 ? DEEP : 0xf4907a))
    }
  }
  const hoop = far + 1.2
  parts.push(
    box(0.16, 0.16, 1.2, 0, 3.4, hoop - 0.6, INK),
    box(1.8, 1.1, 0.06, 0, 3.6, hoop, CREAM),
    box(0.6, 0.45, 0.02, 0, 3.4, hoop + 0.04, DEEP),
    tint(new THREE.TorusGeometry(0.23, 0.02, 6, 24), 0xe8432e)
      .rotateX(Math.PI / 2).translate(0, 3.05, hoop + 0.3),
  )
  return solid(parts)
}

/** Beams and lamps. */
function roof() {
  const { side, far, ceiling } = HALL
  const parts: THREE.BufferGeometry[] = []
  for (let z = 6; z > far; z -= 6) {
    parts.push(
      box(2 * side, 0.14, 0.14, 0, ceiling - 0.2, z, DEEP),
      box(2 * side, 0.1, 0.1, 0, ceiling - 1, z, DEEP),
      ...[-9, 0, 9].map((x) => box(1.6, 0.12, 0.5, x, ceiling - 1.15, z + 3, LIGHT)),
    )
    for (let x = -side + 1.5, i = 0; x < side - 1; x += 3, i++) {
      parts.push(tint(new THREE.BoxGeometry(0.07, 1.2, 0.07), DEEP)
        .rotateZ(i % 2 ? 0.75 : -0.75).translate(x, ceiling - 0.6, z))
    }
  }
  return solid(parts)
}

const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: number) =>
  tint(new THREE.BoxGeometry(w, h, d), color).translate(x, y, z)

const solid = (parts: THREE.BufferGeometry[]) =>
  new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }))

/** Paints a whole geometry one colour, so differently coloured parts can share a mesh. */
function tint(geometry: THREE.BufferGeometry, color: number) {
  const { r, g, b } = new THREE.Color(color)
  const count = geometry.attributes.position!.count
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(
    Array.from({ length: count }, () => [r, g, b]).flat(), 3))
  return geometry
}

/** Paper flags every five metres. */
function markers() {
  const flags: THREE.Object3D[] = []
  for (let metres = 5; metres <= 35; metres += 5) {
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 128
    const pen = canvas.getContext('2d')!
    pen.fillStyle = metres % 10 === 0 ? '#ffc93c' : '#fffdf7'
    pen.fillRect(0, 0, 256, 128)
    pen.fillStyle = '#17302d'
    pen.font = 'bold 84px "Noto Sans TC", sans-serif'
    pen.textAlign = 'center'
    pen.textBaseline = 'middle'
    pen.fillText(`${metres} m`, 128, 70)
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    const flag = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture }))
    flag.scale.set(1, 0.5, 1)
    flag.position.set(-3, 0.95, -metres)
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.02, 0.8),
      new THREE.MeshStandardMaterial({ color: 0xfffdf7 }),
    )
    pole.position.set(-3, 0.4, -metres)
    const line = new THREE.Mesh(
      new THREE.PlaneGeometry(6, 0.05),
      new THREE.MeshBasicMaterial({ color: metres % 10 === 0 ? 0xffc93c : 0xfffdf7 }),
    )
    line.rotation.x = -Math.PI / 2
    line.position.set(0, 0.004, -metres)
    flags.push(flag, pole, line)
  }
  return flags
}

export class Trail {
  private line: Line2 | null = null
  private readonly material: LineMaterial

  constructor(private readonly scene: THREE.Scene, color: number, width: number, opacity = 1) {
    this.material = new LineMaterial({ color, linewidth: width, transparent: opacity < 1, opacity })
  }

  draw(points: ReadonlyArray<readonly [number, number, number]>) {
    this.clear()
    if (points.length < 2) return
    const geometry = new LineGeometry()
    geometry.setPositions(points.flatMap((p) => [...p]))
    this.line = new Line2(geometry, this.material)
    this.line.frustumCulled = false
    this.scene.add(this.line)
  }

  clear() {
    if (!this.line) return
    this.scene.remove(this.line)
    this.line.geometry.dispose()
    this.line = null
  }
}
