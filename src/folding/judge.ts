import { describe, flightModel, readPlane, type FoldedPlane } from '../bridge/plane'
import { character } from '../flight/character'
import { build, DELTA, type Design } from '../fold/delta'

const DEG = Math.PI / 180
/** Share of the sheet that must be left for a plane to be worth folding. */
const LEAST = 0.55

/** How a plane would fly with the bends it starts out with. */
export function judge(plane: FoldedPlane) {
  const model = flightModel(plane, { dihedral: 10 * DEG, clips: 0, clipAt: 0 })
  const bend = DELTA.bend * DEG
  return { ...character(model, { left: bend, right: bend }), span: describe(plane).span }
}

/** The design if it can really be folded and flown, or null. A cut may take a whole wing. */
export function usable(design: Design | null): Design | null {
  if (!design) return null
  try {
    const { finished } = build(design)
    if (finished.trimmed > (1 - LEAST) * finished.width * finished.height) return null
    const { stability, span } = judge(readPlane(finished, DELTA.grams))
    return Number.isFinite(stability) && span > 0.05 ? design : null
  } catch {
    return null
  }
}
