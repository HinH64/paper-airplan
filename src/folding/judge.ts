import { describe, flightModel, readPlane, type FoldedPlane } from '../bridge/plane'
import { character } from '../flight/character'
import { build, DELTA, type Design } from '../fold/delta'

const DEG = Math.PI / 180
/** Share of the sheet that must be left for a plane to be worth folding. */
const LEAST = 0.55

/** How a plane would fly with its trailing edges bent up by some degrees. */
export function judge(plane: FoldedPlane, degrees: number) {
  const model = flightModel(plane, { dihedral: 10 * DEG, clips: 0, clipAt: 0 })
  const bend = degrees * DEG
  return { ...character(model, { left: bend, right: bend }), span: describe(plane).span }
}

/** The least bend that lets a new plane glide at a speed someone could throw it at. */
export function startingBend(plane: FoldedPlane): number {
  const suits = (bend: number) => {
    const { cruise } = judge(plane, bend)
    return cruise !== null && cruise < 12
  }
  return [2, 3, 4, 6, 8].find(suits) ?? 2
}

/** The design if it can really be folded and flown, or null. A cut may take a whole wing. */
export function usable(design: Design | null): Design | null {
  if (!design) return null
  try {
    const { finished } = build(design)
    if (finished.trimmed > (1 - LEAST) * finished.width * finished.height) return null
    const { stability, span } = judge(readPlane(finished, DELTA.grams), DELTA.bend)
    return Number.isFinite(stability) && span > 0.05 ? design : null
  } catch {
    return null
  }
}
