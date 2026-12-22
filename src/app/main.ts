import { readPlane } from '../bridge/plane'
import type { Craft } from '../fold/recipes'
import type { Paper } from '../fold/paper'
import * as folding from '../folding/screen'
import * as flying from './flying'
import { loadPlane, savePlane } from './settings'
import { wireMuteButtons } from './sound'

/** The game's loop: fold a plane, tune and throw it, then fold another. */
let made = loadPlane()

function fly(craft: Craft, paper: Paper) {
  made = {
    recipe: craft.id, name: craft.name, bend: craft.bend, plane: readPlane(paper, craft.grams),
  }
  savePlane(made)
  folding.leave()
  flying.enter(made, true)
}

wireMuteButtons()
folding.onFinish(fly)
folding.onSkip((craft, readymade) => {
  if (!made) return fly(craft, readymade())
  folding.leave()
  flying.enter(made, false)
})
flying.onRefold(() => {
  flying.leave()
  folding.enter(true)
})
folding.enter(made !== null)
