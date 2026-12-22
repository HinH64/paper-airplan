import type { FoldedPlane } from '../bridge/plane'
import { centimetres } from './bench'
import { judge } from './judge'
import { MiniPlane } from './mini'
import type { Table } from './table'

/** Square metres in a sheet of A4. */
const SHEET = 0.21 * 0.297
const $ = (id: string) => document.getElementById(id)!

/** The finished plane, and how it would fly, while it is still being folded. */
export class Preview {
  private readonly mini = new MiniPlane($('mini') as HTMLCanvasElement)

  /** `bend` is in degrees and `trimmed` in square metres. Null while it cannot become a plane. */
  show(plane: FoldedPlane | null, bend: number, trimmed: number) {
    $('mini').classList.toggle('none', !plane)
    const facts = plane && judge(plane, bend)
    const mark = (id: string, share: number | null) => {
      $(id).hidden = share === null
      $(id).style.left = `${Math.min(1, Math.max(0, share ?? 0)) * 100}%`
    }
    const sound = facts && Number.isFinite(facts.stability) ? facts : null
    const steady = sound !== null && sound.stability >= 0.03
    mark('pace-mark', !sound || !steady ? null : (sound.cruise === null ? 1 : (sound.cruise - 3) / 10))
    mark('steady-mark', sound && sound.stability / 0.24)
    if (plane) this.mini.set(plane, bend * Math.PI / 180)
    $('figures').textContent = !sound ? '這樣還未做得成飛機。'
      : !steady ? '機頭太輕，很可能會翻筋斗。'
      : sound.cruise === null ? '機頭太重，很可能會俯衝。'
      : `翼展 ${centimetres(sound.span)}${trimmed > 0 ? `，剪走 ${Math.max(1, Math.round(trimmed / SHEET * 100))}%` : ''}`
  }

  draw(table: Table) { this.mini.draw(table) }
}
