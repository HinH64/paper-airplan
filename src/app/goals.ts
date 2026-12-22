import type { FlightResult } from '../flight/simulate'
import { DELTA } from '../fold/delta'
import { FREE } from '../fold/free'

/** A circle on the gym floor to land in. All in metres. */
export interface Goal {
  distance: number
  /** Positive is to the right of the throw. */
  side: number
  radius: number
}

/** Each one asks for a different plane or a different throw; the last two need a turn. */
export const GOALS: readonly Goal[] = [
  { distance: 8, side: 0, radius: 1.5 },
  { distance: 13, side: 0, radius: 1.2 },
  { distance: 18, side: 0, radius: 1.2 },
  { distance: 10, side: -2, radius: 1.2 },
  { distance: 14, side: 2.5, radius: 1 },
]

export const aims = (craft: string) => craft === DELTA.id || craft === FREE.id

export const place = ({ distance, side }: Goal) =>
  `${distance} 米${side === 0 ? '正中' : `，偏${side > 0 ? '右' : '左'} ${Math.abs(side)} 米`}`

export function judge(result: FlightResult, goal: Goal): { hit: boolean; text: string; tip: string } {
  const long = result.distance - goal.distance
  const right = result.drift - goal.side
  if (Math.hypot(long, right) <= goal.radius) return { hit: true, text: '落在圈內！', tip: '' }
  const parts = [
    Math.abs(long) > goal.radius / 2 && `${long > 0 ? '遠' : '近'}了 ${Math.abs(long).toFixed(1)} 米`,
    Math.abs(right) > goal.radius / 2 && `偏${right > 0 ? '右' : '左'} ${Math.abs(right).toFixed(1)} 米`,
  ].filter(Boolean)
  const tip = Math.abs(right) > Math.abs(long)
    ? goal.side === 0 ? '把「左右差異」調近對稱。' : '調「左右差異」就會轉彎。機身留高一點，轉得更明顯。'
    : long > 0 ? '擲輕一點。' : '擲大力一點，或者重摺一架機頭較尖的。'
  return { hit: false, text: `未落在圈內：${parts.join('，')}。`, tip }
}
