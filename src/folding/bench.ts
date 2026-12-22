import type { Point } from '../fold/geometry'
import type { Paper } from '../fold/paper'
import type { Craft } from '../fold/recipes'
import type { Preview } from './preview'
import { sound } from '../app/sound'
import type { Table } from './table'

export interface Button {
  label: string
  /** Null while there is nothing for it to do. */
  act: (() => void) | null
  /** Set on a switch: whether it is on. */
  on?: boolean
}

export interface Panel {
  step: string
  hint: string
  back: Button
  /** Between the first and the last button; no more than three. */
  tools?: Button[]
  demo?: Button
  main: Button
}

/** What the folding screen offers whichever way of folding is on the table. */
export interface Shell {
  table: Table
  preview: Preview
  /** Plays an animation, with all input off, then goes on. `draw` gets 0 to 1, eased. */
  animate(seconds: number, draw: (t: number) => void, then: () => void): void
  setPanel(panel: Panel): void
  /** The button that leaves for the hall before any folding is done. */
  skip(readymade: () => Paper): Button
  finish(paper: Paper): void
  /** Whether to hold back movement that only decorates. */
  calm(): boolean
}

/** One way of folding a design. Points from the pointer are in screen pixels. */
export interface Bench {
  craft: Craft
  /** Whether it shows how the finished plane will look and fly. */
  previews: boolean
  /** Lays out a fresh sheet. */
  start(): void
  /** Shows the sheet again after a visit to the hall. */
  resume(): void
  /** Returns true to follow this pointer until it is let go. */
  down(at: Point): boolean
  move(at: Point): void
  up(at: Point, cancelled: boolean): void
  /** Draws the marks for this moment and returns where to hold the magnifier, if anywhere. */
  frame(now: number): Point | null
  /** For browser tests. */
  progress(): object
}

/** Pixels: how near a finger must come to a corner. */
export const REACH = 56

export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const between = (a: Point, b: Point, t: number): Point => [mix(a[0], b[0], t), mix(a[1], b[1], t)]

/** Where a hint dot is on its repeated way from a corner to its mark, 0 to 1. */
export function hintAt(now: number) {
  const t = Math.max(0, Math.min(1, (now / 1000 % 2.6) / 1.5 - 0.2))
  return t * t * (3 - 2 * t)
}

/** Radians a fresh fold springs up before it settles flat. */
const SPRING = 0.45
export const springing = (t: number) => Math.PI - SPRING * Math.sin(Math.PI * t)

/** Turns the paper over and then makes its next fold. */
export function turnOverThen(shell: Shell, paper: Paper, next: Paper, then: () => void) {
  const { table } = shell
  sound.turn()
  shell.animate(0.65, (t) => table.show({ ...paper, latest: null }, Math.PI, t), () => {
    sound.fold()
    shell.animate(0.6, (t) => table.show(next, Math.PI * t), then)
  })
}

export const centimetres = (metres: number) => `${(metres * 100).toFixed(1)} 厘米`
