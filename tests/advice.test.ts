import { expect, it } from 'vitest'
import { advise } from '../src/app/advice'
import { buildDart } from '../src/bridge/dart'
import { fly } from '../src/flight/simulate'

const DEG = Math.PI / 180

it.each([
  ['a good throw', {}, '飛得很穩'],
  ['a soft throw', { speed: 6 }, '擲得太輕'],
  ['a steep throw', { elevation: 60 }, '擲得太斜'],
  ['a heavy nose', { nose: 50 }, '俯衝'],
  ['a light nose', { nose: -40 }, '失去控制'],
  ['too much up bend', { bend: 8 }, '先衝高'],
  ['a right-hand bend', { skew: 2 }, '向右偏'],
  ['a left-hand bend', { skew: -2 }, '向左偏'],
])('recognises %s', (_, change, expected) => {
  const { speed, elevation, nose, bend, skew } =
    { speed: 11, elevation: 8, nose: 0, bend: 2, skew: 0, ...change }
  const { model } = buildDart({ noseWeightShift: nose / 1000 })
  const trim = { left: (bend - skew / 2) * DEG, right: (bend + skew / 2) * DEG }
  const result = fly(model, trim, { speed, elevation: elevation * DEG, height: 1.5 })
  expect(advise(result)).toContain(expected)
})
