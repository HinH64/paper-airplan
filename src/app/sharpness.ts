import type { WebGLRenderer } from 'three'

const SAMPLE = 40
/** Milliseconds a frame may take on average before the picture is drawn with fewer pixels. */
const SLOW = 25

/** Trades sharpness for smoothness on phones that cannot keep up. */
export class Sharpness {
  private frames = 0
  private total = 0

  constructor(private readonly renderer: WebGLRenderer) {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  }

  /** Call once a frame with the time since the last. Returns true when the resolution changed. */
  watch(milliseconds: number): boolean {
    // A long gap means the page was away, not that drawing was slow.
    if (milliseconds > 250) return false
    this.total += milliseconds
    if (++this.frames < SAMPLE) return false
    const average = this.total / this.frames
    this.frames = this.total = 0
    const ratio = this.renderer.getPixelRatio()
    if (average < SLOW || ratio <= 1) return false
    this.renderer.setPixelRatio(Math.max(1, ratio - 0.5))
    return true
  }
}
