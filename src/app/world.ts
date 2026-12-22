import * as THREE from 'three'
import { Line2 } from 'three/addons/lines/Line2.js'
import { LineGeometry } from 'three/addons/lines/LineGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'

const HORIZON = 0xffc9a3
const MAT_WIDTH = 24
const MAT_LENGTH = 80
/** How far the mat extends behind the thrower. */
const MAT_BEHIND = 8

/** The hall: a giant cutting mat under a coral sky, ringed with folded-paper hills. */
export function buildWorld(scene: THREE.Scene, anisotropy: number) {
  scene.fog = new THREE.Fog(HORIZON, 25, 110)
  scene.add(sky(), floor(anisotropy), ...hills(), ...markers())
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd9a58a, 1.9))

  const sun = new THREE.DirectionalLight(0xfff4de, 2.4)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  sun.shadow.camera.left = sun.shadow.camera.bottom = -0.8
  sun.shadow.camera.right = sun.shadow.camera.top = 0.8
  sun.shadow.camera.far = 30
  sun.shadow.bias = -0.0005
  scene.add(sun, sun.target)
  return {
    /** Keeps the small shadow map centred on the plane. */
    follow(position: THREE.Vector3) {
      sun.target.position.copy(position)
      sun.position.copy(position).add(new THREE.Vector3(1.2, 9, 1.5))
    },
  }
}

function sky() {
  const geometry = new THREE.SphereGeometry(300, 24, 16)
  const low = new THREE.Color(HORIZON)
  const high = new THREE.Color(0xe85d4a)
  const y = geometry.attributes.position!
  const colors = Array.from({ length: y.count }, (_, i) =>
    low.clone().lerp(high, Math.min(1, Math.max(0, y.getY(i) / 170))).toArray()).flat()
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false,
  }))
}

function floor(anisotropy: number) {
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const pen = canvas.getContext('2d')!
  pen.fillStyle = '#0f6b66'
  pen.fillRect(0, 0, size, size)
  // One tile is a metre: fine lines every 10 cm, a heavy one around the edge.
  pen.strokeStyle = '#ffffff24'
  pen.lineWidth = 2
  for (let i = 1; i < 10; i++) {
    const at = (i / 10) * size
    pen.beginPath()
    pen.moveTo(at, 0); pen.lineTo(at, size)
    pen.moveTo(0, at); pen.lineTo(size, at)
    pen.stroke()
  }
  pen.strokeStyle = '#ffffff90'
  pen.lineWidth = 8
  pen.strokeRect(0, 0, size, size)

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(MAT_WIDTH, MAT_LENGTH)
  texture.anisotropy = anisotropy
  const mat = new THREE.Mesh(
    new THREE.PlaneGeometry(MAT_WIDTH, MAT_LENGTH),
    new THREE.MeshStandardMaterial({ map: texture, roughness: 1 }),
  )
  mat.receiveShadow = true
  const table = new THREE.Mesh(
    new THREE.PlaneGeometry(700, 700),
    new THREE.MeshStandardMaterial({ color: 0xf6b48c, roughness: 1 }),
  )
  table.position.y = -0.03
  table.receiveShadow = true
  mat.position.z = table.position.z = MAT_BEHIND - MAT_LENGTH / 2
  mat.rotation.x = table.rotation.x = -Math.PI / 2
  const group = new THREE.Group()
  group.add(mat, table)
  return group
}

function hills() {
  const shades = [0xf4907a, 0xf7a78c, 0xee7c68, 0xfbd0b4]
  const spots: Array<[x: number, z: number, radius: number, height: number]> = []
  for (let i = 0; i < 9; i++) {
    const wobble = (i * 37) % 11
    spots.push([-24 - wobble, 8 - i * 11, 8 + (i * 5) % 6, 6 + (i * 7) % 8])
    spots.push([26 + wobble, 2 - i * 11, 8 + (i * 3) % 6, 5 + (i * 5) % 8])
    spots.push([-44 + i * 11, -88 - wobble, 10 + (i * 5) % 5, 9 + (i * 7) % 11])
  }
  return spots.map(([x, z, radius, height], i) => {
    const hill = new THREE.Mesh(
      new THREE.ConeGeometry(radius, height, 4),
      new THREE.MeshStandardMaterial({ color: shades[i % shades.length]!, roughness: 1, flatShading: true }),
    )
    hill.position.set(x, height / 2 - 0.05, z)
    hill.rotation.y = i * 0.7
    return hill
  })
}

/** Paper flags every five metres. */
function markers() {
  const flags: THREE.Object3D[] = []
  for (let metres = 5; metres <= 60; metres += 5) {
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
