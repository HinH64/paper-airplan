/** Every sound is made on the spot from noise and simple tones, so there is nothing to download. */
const MUTE_KEY = 'paper-airplan:muted'

let context: AudioContext | null = null
let master: GainNode
let noise: AudioBuffer
let wind: { gain: GainNode; filter: BiquadFilterNode } | null = null
let muted = false
try { muted = localStorage.getItem(MUTE_KEY) === 'true' } catch { /* Storage is optional. */ }

/** Browsers only allow sound after the player has touched the page. */
function wake() {
  if (muted) return
  if (!context) {
    context = new AudioContext()
    master = context.createGain()
    master.gain.value = 0.6
    master.connect(context.destination)
    noise = context.createBuffer(1, context.sampleRate, context.sampleRate)
    const samples = noise.getChannelData(0)
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  }
  if (context.state !== 'running' && !document.hidden) void context.resume()
}
for (const event of ['pointerdown', 'pointerup', 'keydown']) addEventListener(event, wake, { capture: true })
document.addEventListener('visibilitychange', () => {
  if (document.hidden) void context?.suspend()
  else wake()
})

function hiss(
  { type, from, to = from, seconds, loudness, delay = 0, q = 1 }:
  { type: BiquadFilterType; from: number; to?: number; seconds: number; loudness: number; delay?: number; q?: number },
) {
  if (!context || muted) return
  const start = context.currentTime + delay
  const source = new AudioBufferSourceNode(context, { buffer: noise, loop: true })
  const filter = new BiquadFilterNode(context, { type, Q: q, frequency: from })
  filter.frequency.exponentialRampToValueAtTime(to, start + seconds)
  const gain = new GainNode(context, { gain: 0 })
  gain.gain.setValueAtTime(0, start)
  gain.gain.linearRampToValueAtTime(loudness, start + seconds * 0.2)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds)
  source.connect(filter).connect(gain).connect(master)
  source.start(start, Math.random() * 0.5)
  source.stop(start + seconds)
}

function note(frequency: number, delay: number, loudness = 0.16) {
  if (!context || muted) return
  const start = context.currentTime + delay
  for (const [multiple, share] of [[1, 1], [3.9, 0.18]] as const) {
    const tone = new OscillatorNode(context, { frequency: frequency * multiple })
    const gain = new GainNode(context, { gain: 0 })
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(loudness * share, start + 0.005)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.5 / multiple)
    tone.connect(gain).connect(master)
    tone.start(start)
    tone.stop(start + 0.55)
  }
}

export const sound = {
  /** A crease pressed flat: a short run of crackles. */
  fold() {
    for (let i = 0; i < 4; i++) {
      hiss({
        type: 'bandpass', from: 2600 + Math.random() * 2600, q: 0.8,
        seconds: 0.05 + Math.random() * 0.05, loudness: 0.12 + Math.random() * 0.1, delay: i * 0.045,
      })
    }
  },
  /** The whole sheet being turned over. */
  turn() { hiss({ type: 'bandpass', from: 900, to: 3000, seconds: 0.45, loudness: 0.12, q: 0.6 }) },
  /** A corner reaching its mark. */
  tick() { note(1180, 0, 0.05) },
  /** One step along a line of choices. */
  notch() { note(620, 0, 0.018) },
  /** Two blades closing. */
  snip() {
    hiss({ type: 'highpass', from: 3500, to: 6500, seconds: 0.07, loudness: 0.22 })
    hiss({ type: 'highpass', from: 5000, to: 2500, seconds: 0.09, loudness: 0.3, delay: 0.09 })
  },
  /** `power` from 0 to 1. */
  throwPlane(power: number) {
    hiss({ type: 'bandpass', from: 500, to: 1300 + 900 * power, seconds: 0.34, loudness: 0.12 + 0.3 * power, q: 0.9 })
  },
  /** Air over the wings, at a speed in metres per second; null stops it. */
  wind(speed: number | null) {
    if (!context || (speed === null && !wind)) return
    if (!wind) {
      const source = new AudioBufferSourceNode(context, { buffer: noise, loop: true })
      const filter = new BiquadFilterNode(context, { type: 'bandpass', Q: 0.7 })
      const gain = new GainNode(context, { gain: 0 })
      source.connect(filter).connect(gain).connect(master)
      source.start()
      wind = { gain, filter }
    }
    const strength = Math.min(1, (speed ?? 0) / 18)
    wind.gain.gain.setTargetAtTime(muted ? 0 : strength ** 2 * 0.2, context.currentTime, 0.06)
    wind.filter.frequency.setTargetAtTime(300 + 1100 * strength, context.currentTime, 0.06)
  },
  land() {
    hiss({ type: 'lowpass', from: 700, to: 200, seconds: 0.09, loudness: 0.6 })
    hiss({ type: 'bandpass', from: 2200, to: 1100, seconds: 0.4, loudness: 0.1, delay: 0.05 })
  },
  finished() { [523, 784].forEach((f, i) => note(f, i * 0.12)) },
  record() { [523, 659, 784, 1047].forEach((f, i) => note(f, i * 0.11)) },
}

/** Keeps every sound button showing the same state. */
export function wireMuteButtons() {
  const buttons = [...document.querySelectorAll<HTMLButtonElement>('.mute')]
  const show = () => buttons.forEach((button) => {
    button.setAttribute('aria-pressed', String(!muted))
    button.classList.toggle('off', muted)
  })
  buttons.forEach((button) => button.addEventListener('click', () => {
    muted = !muted
    try { localStorage.setItem(MUTE_KEY, String(muted)) } catch { /* Storage is optional. */ }
    if (muted) sound.wind(null)
    else { wake(); sound.tick() }
    show()
  }))
  show()
}
