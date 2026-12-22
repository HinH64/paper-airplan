import type { FlightResult } from '../flight/simulate'
import { length, rotate } from '../flight/vec'

const SOFT_THROW = 7.5
const STEEP_THROW = 40

/**
 * One suggestion after a flight, using the same rules folders use on real paper planes. With a
 * circle to aim at, only what went wrong counts: turning may be wanted, and farther is not better.
 */
export function advise(result: FlightResult, aiming = false): string {
  const { path } = result
  const first = path[0]
  if (!first) return ''
  const pitch = path.map((s) =>
    Math.asin(Math.max(-1, Math.min(1, rotate(s.attitude, [0, 0, -1])[1]))) * 180 / Math.PI)
  const start = pitch[0]!
  const highest = Math.max(...pitch)
  // A diving plane drops its nose early; every plane does so in the end.
  const early = path.findIndex((s) => s.time >= 0.6)
  const drop = start - pitch.at(early < 0 ? -1 : early)!

  if (start > STEEP_THROW) return '擲得太斜，速度很快用完。試試擲得平一點。'
  if (highest > 60) return '機頭抬得太高，失去控制。試試減少後緣上彎，或在機頭夾迴紋針。'
  if (!aiming && Math.abs(result.drift) > Math.max(0.6, result.distance * 0.08)) {
    const [side, other] = result.drift > 0 ? ['右', '左'] : ['左', '右']
    return `飛機向${side}偏。把「左右差異」調向${other}一點，或加大上反角。`
  }
  if (highest - start > 20) return '飛機先衝高再掉下來。試試減少後緣上彎，或在機頭夾迴紋針。'
  if (drop > 15) {
    return length(first.velocity) < SOFT_THROW
      ? '擲得太輕，升力不夠。試試拉遠一點再放手。'
      : '機頭向下俯衝。試試把後緣向上彎一點，或拿走機頭的迴紋針。'
  }
  return aiming ? '' : '飛得很穩。試試改變角度或力度，看看能否再遠一點。'
}
