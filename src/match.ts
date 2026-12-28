import { DEFAULT, bounded, excess, isChoice, isPaint, isStep, keys, limit, shapePage, shaved, type Figure, type Key } from './types'
import { colorGap, fromHSV } from './palette'

export const MATCH_MS = 180_000
export const READY_MS = 3000
export const BREAK_COUNT = 5
const MAX_BREAK_BONUS = .1
export const PHOTO_MS = 60_000
export const PHOTO_COUNT = MATCH_MS / PHOTO_MS
export type Side = 0 | 1
export interface Input {
  key: Key | null
  value: number
}

export type Command = Input | { action:'break', key:Key }
export type Breaks = [Key[],Key[]]

export function canBreak(used: readonly Key[], key: Key) {
  return shapePage.has(key) && used.length<BREAK_COUNT && !used.includes(key)
}

const factor: Partial<Record<Key,number>> = {
  shoulders:1.25, upperArm:1.25, chest:1.25, belly:1.25, forearm:1.12,
  hair:1.25, beard:1.25, gloss:.73
}

function gap(key: Key, a: number, b: number) {
  if (isChoice(key)) return a === b ? 0 : .48
  if (isPaint(key)) return .55*Math.min(1,colorGap(a,b)/100)
  if (key.endsWith('Metal') || key.endsWith('Glow')) return Math.abs(a-b)*.007
  return Math.abs(a-b)*.01
}

// Only the final comparison needs the two recipes. No running total is kept.
export function winner(match: Match): Side | null {
  const {figure,goal,original} = match
  const ignoreHair = original.some(p => p.hair===shaved)
  const ignoreBeard = original.some(p => !p.beard)
  let margin = 0
  for (const key of keys) {
    // A style is still contested. Its dye and both finishes count only
    // when both targets show the corresponding part.
    const hair = key.startsWith('hair') && key!=='hair'
    const beard = key.startsWith('beard') && key!=='beard'
    if ((hair && ignoreHair) || (beard && ignoreBeard)) continue
    // A hidden dye must not win or lose points. Inactive finishes look matte.
    const bald = hair && figure.hair===shaved
    const bare = beard && !figure.beard
    if ((bald || bare) && isPaint(key)) continue
    const actual = bald || bare ? 0 : figure[key]
    const value = bounded(key,actual)
    const first = gap(key,value,original[0][key])
    const second = gap(key,value,original[1][key])
    let points = (second-first)*(factor[key] ?? 1)
    if (actual!==value) {
      // The targets can now extend in the same direction. Award each
      // matching extension independently so equal bonuses cancel out.
      const beyond = excess(actual)
      const bonus = MAX_BREAK_BONUS*Math.abs(beyond)
      if (excess(goal[0][key])*beyond>0) points += bonus
      if (excess(goal[1][key])*beyond>0) points -= bonus
    }
    margin += points
  }
  return Math.abs(margin) < 1e-7 ? null : margin>0 ? 0 : 1
}

export function randomSeries(seed: number) {
  let s = seed|0
  return () => {
    s = (Math.imul(s,1664525)+1013904223) >>> 0
    return s/4294967296
  }
}

// Both peers, spectators and shared links replay the same independent
// draws. A goal can match the starting avatar or the other player's goal.
export function targets(seed: number, skinMode: 'mixed' | 'rgb' = 'mixed'): [Figure,Figure] {
  const random = randomSeries(seed)
  const roll = () => {
    const goal = {...DEFAULT}
    for (const key of keys) goal[key] = Math.floor(random()*(limit(key)+1))
    return goal
  }
  // Draw both full recipes first. Format 6 links use these exact values.
  const goals: [Figure,Figure] = [roll(),roll()]
  if (skinMode==='rgb') return goals
  for (const goal of goals) {
    if (random()>=.8) continue
    const tone = random()
    const hue = 13+15*random()
    const saturation = .54+.10*random()-.37*tone
    goal.skin = fromHSV(hue,saturation,.30+.70*tone)
    goal.skinMetal = Math.floor(random()*11)
    goal.skinGlow = Math.floor(random()*6)
  }
  return goals
}

export class Match {
  readonly goal: [Figure,Figure]
  readonly figure: Figure = {...DEFAULT}
  readonly snapshots: Figure[] = []
  readonly opened = new Set<Key>()
  readonly breaks: Breaks = [[],[]]
  readonly inputs: [Input,Input] = [{key:null,value:0},{key:null,value:0}]

  constructor(readonly seed: number, readonly original = targets(seed)) {
    this.goal = [{...original[0]},{...original[1]}]
  }

  // Record the last shared state before each minute boundary. The final
  // portrait is the very same figure used for the verdict.
  capture(elapsed: number) {
    while (this.snapshots.length < PHOTO_COUNT-1 && elapsed >= (this.snapshots.length+1)*PHOTO_MS) {
      this.snapshots.push({...this.figure})
    }
  }

  remaining(side: Side) {
    return BREAK_COUNT-this.breaks[side].length
  }

  private addBreak(side: Side, key: Key) {
    if (!canBreak(this.breaks[side],key)) return
    this.breaks[side].push(key)
    this.opened.add(key)
    this.goal[side][key] = this.original[side][key]>50 ? 200 : -100
  }

  // Rebuild from the shared seed and confirmed selections before replaying
  // the guest's pending edits. Only the selected keys travel over the link.
  restoreBreaks(confirmed: Breaks) {
    if (confirmed.every((list,i) => list.length===this.breaks[i].length &&
      list.every((key,j) => key===this.breaks[i][j]))) return
    this.opened.clear()
    for (const side of [0,1] as const) {
      Object.assign(this.goal[side],this.original[side])
      this.breaks[side] = []
      for (const key of confirmed[side]) this.addBreak(side,key)
    }
  }

  apply(side: Side, command: Command, elapsed = 0) {
    if (elapsed<0 || elapsed>=MATCH_MS) return
    if ('action' in command) {
      this.addBreak(side,command.key)
      return
    }
    const {key} = command
    const value = key ? bounded(key,command.value,this.opened.has(key)) : 0
    this.inputs[side] = {key,value}
    if (!key) return
    const other = this.inputs[side === 0 ? 1 : 0]
    const contested = other.key === key && !isStep(key)
    this.figure[key] = bounded(key,contested ? (value+other.value)/2 : value,this.opened.has(key))
  }
}
