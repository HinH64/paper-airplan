import type { FoldedPlane } from '../bridge/plane'
import { CRAFTS } from '../fold/crafts'
import type { Design } from '../fold/delta'
import type { Invention } from '../fold/free'

/** What the player changes on a plane between throws. */
export interface Tuning {
  /** Degrees. */
  dihedral: number
  bend: number
  /** Degrees the right trailing edge is bent beyond the left. */
  skew: number
  clips: number
  /** Millimetres from the nose to the clips. */
  clipAt: number
}

export interface Settings extends Tuning {
  /** Metres per second at full pull. */
  power: number
  /** Playback speed; it does not change the physics. */
  pace: number
}

/** Where a new plane starts, whatever the last one needed. */
export const freshTuning = (bend: number): Tuning => ({ dihedral: 10, bend, skew: 0, clips: 0, clipAt: 20 })
export const defaultSettings = (bend: number): Settings => ({ ...freshTuning(bend), power: 14, pace: 0.6 })

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`)

export const SLIDERS: Array<{
  key: keyof Settings; label: string; min: number; max: number; step: number; show: (n: number) => string
}> = [
  { key: 'dihedral', label: '機翼上反角', min: -20, max: 45, step: 1, show: (n) => `${signed(n)}°` },
  { key: 'bend', label: '後緣彎曲', min: -10, max: 15, step: 0.5, show: (n) => n === 0 ? '平直' : `向${n > 0 ? '上' : '下'} ${Math.abs(n)}°` },
  { key: 'skew', label: '左右差異', min: -5, max: 5, step: 0.1, show: (n) => n === 0 ? '對稱' : `${n > 0 ? '右' : '左'}邊高 ${Math.abs(n).toFixed(1)}°` },
  { key: 'clips', label: '迴紋針', min: 0, max: 3, step: 1, show: (n) => n === 0 ? '不用' : `${n} 個` },
  { key: 'clipAt', label: '迴紋針位置', min: 10, max: 250, step: 5, show: (n) => `離機頭 ${(n / 10).toFixed(1)} 厘米` },
  { key: 'power', label: '最大擲出速度', min: 6, max: 18, step: 1, show: (n) => `${n} m/s` },
  { key: 'pace', label: '播放速度', min: 0.2, max: 1, step: 0.1, show: (n) => n === 1 ? '真實速度' : `${n.toFixed(1)} 倍` },
]

const SETTINGS_KEY = 'paper-airplan:settings'
const BEST_KEY = 'paper-airplan:best'

function read(key: string): unknown {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') } catch { return null }
}
function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* Storage is optional. */ }
}

export function loadSettings(): Settings {
  const saved = (read(SETTINGS_KEY) ?? {}) as Partial<Record<keyof Settings, unknown>>
  const settings = defaultSettings(2)
  for (const { key, min, max } of SLIDERS) {
    const value = saved[key]
    if (typeof value === 'number' && value >= min && value <= max) settings[key] = value
  }
  return settings
}
export const saveSettings = (settings: Settings) => write(SETTINGS_KEY, settings)

/** Each design keeps its own record. */
export function loadBest(recipe: string): number {
  const best = read(`${BEST_KEY}:${recipe}`)
  return typeof best === 'number' && best > 0 ? best : 0
}
export const saveBest = (recipe: string, best: number) => write(`${BEST_KEY}:${recipe}`, best)

export interface MadePlane {
  recipe: string
  name: string
  /** Degrees of bend this design starts from. */
  bend: number
  plane: FoldedPlane
}

/** The key names the format, so a plane saved in an older one is simply not found. */
const PLANE_KEY = 'paper-airplan:plane:2'
export function loadPlane(): MadePlane | null {
  const made = read(PLANE_KEY) as MadePlane | null
  // A design may have been taken out of the game since.
  return CRAFTS.some(({ id }) => id === made?.recipe) ? made : null
}
export const savePlane = (made: MadePlane) => write(PLANE_KEY, made)

/** The player's last design, to fold again or change. The key names the format. */
const DESIGN_KEY = 'paper-airplan:design:1'
export const loadDesign = () => read(DESIGN_KEY) as Design | null
export const saveDesign = (design: Design) => write(DESIGN_KEY, design)

const INVENTION_KEY = 'paper-airplan:invention:1'
export const loadInvention = () => read(INVENTION_KEY) as Invention | null
export const saveInvention = (invention: Invention) => write(INVENTION_KEY, invention)

const GOAL_KEY = 'paper-airplan:goal'
export function loadGoal(): number {
  const goal = read(GOAL_KEY)
  return typeof goal === 'number' && goal >= 0 ? Math.floor(goal) : 0
}
export const saveGoal = (goal: number) => write(GOAL_KEY, goal)
