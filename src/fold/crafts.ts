import { DELTA } from './delta'
import { RECIPES, type Craft } from './recipes'

/** Every plane in the game, in the order they are offered. */
export const CRAFTS: readonly Craft[] = [...RECIPES, DELTA]
