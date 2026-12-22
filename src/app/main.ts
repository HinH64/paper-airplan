import { readPlane } from '../bridge/plane'
import { runRecipe, type Recipe } from '../fold/recipes'
import type { Paper } from '../fold/paper'
import * as folding from '../folding/screen'
import * as flying from './flying'
import { loadPlane, savePlane } from './settings'
import { wireMuteButtons } from './sound'

/** The game's loop: fold a plane, tune and throw it, then fold another. */
let made = loadPlane()

function fly(recipe: Recipe, paper: Paper) {
  made = {
    recipe: recipe.id, name: recipe.name, bend: recipe.bend, plane: readPlane(paper, recipe.grams),
  }
  savePlane(made)
  folding.leave()
  flying.enter(made, true)
}

wireMuteButtons()
folding.onFinish(fly)
folding.onSkip((recipe) => {
  if (!made) return fly(recipe, runRecipe(recipe).at(-1)!)
  folding.leave()
  flying.enter(made, false)
})
flying.onRefold(() => {
  flying.leave()
  folding.enter(true)
})
folding.enter(made !== null)
