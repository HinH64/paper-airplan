export interface Settings {
  /** Millimetres the centre of mass moves toward the nose. */
  nose: number
  /** Degrees. */
  dihedral: number
  bend: number
  /** Degrees the right trailing edge is bent beyond the left. */
  skew: number
  /** Metres per second at full pull. */
  power: number
  /** Playback speed; it does not change the physics. */
  pace: number
}

export const DEFAULTS: Settings = { nose: 0, dihedral: 10, bend: 2, skew: 0, power: 14, pace: 0.6 }

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`)

export const SLIDERS: Array<{
  key: keyof Settings; label: string; min: number; max: number; step: number; show: (n: number) => string
}> = [
  { key: 'nose', label: '重心', min: -40, max: 60, step: 1, show: (n) => n === 0 ? '原位' : `向${n > 0 ? '前' : '後'} ${Math.abs(n)} mm` },
  { key: 'dihedral', label: '機翼上反角', min: -20, max: 45, step: 1, show: (n) => `${signed(n)}°` },
  { key: 'bend', label: '後緣彎曲', min: -10, max: 15, step: 0.5, show: (n) => n === 0 ? '平直' : `向${n > 0 ? '上' : '下'} ${Math.abs(n)}°` },
  { key: 'skew', label: '左右差異', min: -6, max: 6, step: 0.5, show: (n) => n === 0 ? '對稱' : `偏${n > 0 ? '右' : '左'} ${Math.abs(n)}°` },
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
  const settings = { ...DEFAULTS }
  for (const { key, min, max } of SLIDERS) {
    const value = saved[key]
    if (typeof value === 'number' && value >= min && value <= max) settings[key] = value
  }
  return settings
}
export const saveSettings = (settings: Settings) => write(SETTINGS_KEY, settings)

export function loadBest(): number {
  const best = read(BEST_KEY)
  return typeof best === 'number' && best > 0 ? best : 0
}
export const saveBest = (best: number) => write(BEST_KEY, best)
