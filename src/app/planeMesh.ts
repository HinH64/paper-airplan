import * as THREE from 'three'
import {
  axesOf, clipPosition, locateOn, spanAt,
  PANELS, type FoldedPlane, type PanelPoint, type Setup,
} from '../bridge/plane'
import type { Trim } from '../flight/model'
import { add, scale, type Vec3 } from '../flight/vec'
import { cut, uncovered } from '../fold/geometry'

/** How much of the trailing edge is bent, in metres. */
const FLAP = 0.025
/** Space drawn between layers, about the thickness of paper. */
const LAYER = 0.00012
const paper = { roughness: 0.9, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }
const front = new THREE.MeshStandardMaterial({ ...paper, color: 0xfffdf7, side: THREE.FrontSide })
const back = new THREE.MeshStandardMaterial({ ...paper, color: 0xffc93c, side: THREE.BackSide })
const crease = new THREE.LineBasicMaterial({ color: 0x17302d, transparent: true, opacity: 0.45 })
const wire = new THREE.MeshStandardMaterial({ color: 0xe8432e, roughness: 0.35 })

/** Draws the plane around its centre of mass, so the group can take the simulated pose directly. */
export function buildPlane(plane: FoldedPlane, setup: Setup, trim: Trim, centerOfMass: Vec3): THREE.Group {
  const triangles: number[] = []
  const lines: number[] = []
  for (const name of PANELS) {
    const axes = axesOf(plane, name, setup.dihedral)
    const { layers, seams = [] } = plane[name]
    const wing = name === 'left' || name === 'right'
    const bend = wing ? bender(layers, name === 'right' ? -trim.right : trim.left) : null
    layers.forEach((layer, k) => {
      // The body's layers stack outward from where its halves meet.
      const lift = scale(axes.normal, (wing ? k : k - layers.length) * LAYER)
      const at = (p: PanelPoint) => add(locateOn(axes, p), lift)
      const draw = (shape: readonly PanelPoint[], points: Vec3[]) => points.forEach((p, i) => {
        const next = (i + 1) % points.length
        for (const part of uncovered(seams, shape[i]!, shape[next]!)) {
          for (const t of part) lines.push(...p.map((v, k) => v + (points[next]![k]! - v) * t))
        }
        if (i > 1) triangles.push(...points[0]!, ...points[i - 1]!, ...p)
      })
      if (!bend) return draw(layer, layer.map(at))
      const { positive, negative } = cut(layer, bend.behind)
      if (negative) draw(negative, negative.map(at))
      if (positive) draw(positive, positive.map((p) => bend.turn(at, p)))
    })
  }

  const group = new THREE.Group()
  const inner = new THREE.Group()
  inner.position.set(-centerOfMass[0], -centerOfMass[1], -centerOfMass[2])
  group.add(inner)

  const shape = new THREE.BufferGeometry()
  shape.setAttribute('position', new THREE.Float32BufferAttribute(triangles, 3))
  shape.computeVertexNormals()
  for (const material of [front, back]) {
    const mesh = new THREE.Mesh(shape, material)
    mesh.castShadow = true
    inner.add(mesh)
  }
  const edges = new THREE.BufferGeometry()
  edges.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3))
  inner.add(new THREE.LineSegments(edges, crease))
  for (let i = 0; i < setup.clips; i++) {
    const clip = new THREE.Mesh(new THREE.TubeGeometry(CLIP_PATH, 60, 0.0005, 6), wire)
    const [x, y, z] = clipPosition(plane, setup.clipAt)
    clip.position.set(x + 0.0018, y + i * 0.0025, z + i * 0.004)
    inner.add(clip)
  }
  return group
}

/** Splits a wing along the hinge of its bent trailing edge and turns the part behind it. */
function bender(layers: PanelPoint[][], angle: number) {
  const reach = Math.max(...layers.flat().map((p) => p[1]))
  const hingeAt = (out: number): PanelPoint => [(spanAt(layers, out, 1)?.[1] ?? 0) - FLAP, out]
  const a = hingeAt(reach * 0.05)
  // A notch pulls the edge forward, so the point farthest back shows where the edge really runs.
  const b = [0.35, 0.5, 0.65].map((share) => hingeAt(reach * share))
    .reduce((best, p) => ((p[0] - a[0]) / p[1] > (best[0] - a[0]) / best[1] ? p : best))
  const size = Math.hypot(b[0] - a[0], b[1] - a[1])
  return {
    behind: (p: PanelPoint) => ((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / size,
    turn(at: (p: PanelPoint) => Vec3, p: PanelPoint): Vec3 {
      const from = new THREE.Vector3(...at(a))
      const hinge = new THREE.Vector3(...at(b)).sub(from).normalize()
      return new THREE.Vector3(...at(p)).sub(from).applyAxisAngle(hinge, angle).add(from).toArray()
    },
  }
}

/** A small clip's bent wire, lying along the body. */
const CLIP_PATH = new THREE.CatmullRomCurve3([
  [-9, -3], [9, -3], [12, 0], [9, 3], [-11, 3], [-14, 0.5], [-11, -2], [6, -2], [8, 0], [6, 1.8], [-7, 1.8],
].map(([z, y]) => new THREE.Vector3(0, y! / 1000, z! / 1000)))

export function disposePlane(group: THREE.Group) {
  group.traverse((object) => {
    if (object instanceof THREE.Mesh || object instanceof THREE.LineSegments) object.geometry.dispose()
  })
}

