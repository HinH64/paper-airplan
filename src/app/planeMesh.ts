import * as THREE from 'three'
import type { Dart, Point2 } from '../bridge/dart'
import type { Trim } from '../flight/model'

const FLAP = 0.025
const top = new THREE.MeshStandardMaterial({ color: 0xfffdf7, roughness: 0.9, side: THREE.FrontSide })
const underside = new THREE.MeshStandardMaterial({ color: 0xffc93c, roughness: 0.9, side: THREE.BackSide })
const bodyPaper = new THREE.MeshStandardMaterial({ color: 0xffc93c, roughness: 0.9, side: THREE.DoubleSide })
const crease = new THREE.LineBasicMaterial({ color: 0x17302d, transparent: true, opacity: 0.45 })

const mix = (a: Point2, b: Point2, t: number): Point2 =>
  [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]

/** Builds the dart around its centre of mass, so the group can take the simulated pose directly. */
export function buildPlane(dart: Dart, trim: Trim): THREE.Group {
  const group = new THREE.Group()
  const center = new THREE.Vector3(...dart.model.centerOfMass)
  const [nose, shoulder, corner, tail] = dart.wing as [Point2, Point2, Point2, Point2]

  for (const side of [1, -1] as const) {
    const at = (p: Point2) => new THREE.Vector3(
      side * p[1] * Math.cos(dart.dihedral), p[1] * Math.sin(dart.dihedral), p[0],
    ).sub(center)
    const inner = at([tail[0] - FLAP, 0])
    const outer = at(mix(corner, shoulder, FLAP / (corner[0] - shoulder[0])))
    const hinge = outer.clone().sub(inner).normalize()
    const angle = side > 0 ? -trim.right : trim.left
    const bent = (p: Point2) => at(p).sub(inner).applyAxisAngle(hinge, angle).add(inner)

    // Wound so the front face points up on both wings.
    const add = (corners: THREE.Vector3[]) => {
      const geometry = polygon(side > 0 ? corners : [...corners].reverse())
      group.add(paper(geometry, top), paper(geometry, underside), outline(corners))
    }
    add([at(nose), inner, outer, at(shoulder)])
    add([inner, bent(tail), bent(corner), outer])
  }

  const keel = dart.body.map((p) => new THREE.Vector3(0, p[1], p[0]).sub(center))
  group.add(paper(polygon(keel), bodyPaper), outline(keel))
  return group
}

export function disposePlane(group: THREE.Group) {
  group.traverse((object) => {
    if (object instanceof THREE.Mesh || object instanceof THREE.Line) object.geometry.dispose()
  })
}

function polygon(points: THREE.Vector3[]) {
  const geometry = new THREE.BufferGeometry().setFromPoints(points)
  geometry.setIndex(points.slice(2).flatMap((_, i) => [0, i + 1, i + 2]))
  geometry.computeVertexNormals()
  return geometry
}

function paper(geometry: THREE.BufferGeometry, material: THREE.Material) {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.castShadow = true
  return mesh
}

const outline = (points: THREE.Vector3[]) =>
  new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), crease)
