import * as THREE from 'three'
import { buildPlane, disposePlane } from '../app/planeMesh'
import { flightModel, type FoldedPlane } from '../bridge/plane'
import type { Table } from './table'

/** A small view of the finished plane, kept up to date while it is still being folded. */
export class MiniPlane {
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(28, 1, 0.1, 5)
  private plane: THREE.Group | null = null
  private stale = true

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.scene.background = new THREE.Color(0xd3e3dd)
    const sun = new THREE.DirectionalLight(0xfff6e6, 2.2)
    sun.position.set(-0.4, 1, 0.5)
    this.scene.add(sun, new THREE.HemisphereLight(0xffffff, 0x9fc4bd, 1.8))
    this.camera.position.set(0.27, 0.36, 0.4)
    this.camera.lookAt(0, 0, -0.005)
  }

  set(plane: FoldedPlane, bend: number) {
    if (this.plane) {
      this.scene.remove(this.plane)
      disposePlane(this.plane)
    }
    const setup = { dihedral: Math.PI / 18, clips: 0, clipAt: 0 }
    const { centerOfMass } = flightModel(plane, setup)
    this.plane = buildPlane(plane, setup, { left: bend, right: bend }, centerOfMass)
    this.scene.add(this.plane)
    this.stale = true
  }

  /** Redraws only when the plane or the size of the picture has changed. */
  draw(table: Table) {
    const { clientWidth: w, clientHeight: h } = this.canvas
    if (!w || !h) return
    const sharp = table.pixelRatio
    if (this.canvas.width !== Math.round(w * sharp) || this.canvas.height !== Math.round(h * sharp)) {
      this.canvas.width = Math.round(w * sharp)
      this.canvas.height = Math.round(h * sharp)
      this.camera.aspect = w / h
      this.camera.updateProjectionMatrix()
      this.stale = true
    }
    if (!this.stale) return
    this.stale = false
    table.drawAside(this.scene, this.camera, this.canvas, w, h)
  }
}
