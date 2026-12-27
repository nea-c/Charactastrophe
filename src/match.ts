import { DEFAULT, bounded, excess, finishes, isChoice, isPaint, isStep, keys, limit, paints, shapeKeys, shapeGroup, shapePage, shaved, type Figure, type Key } from './types'
import { pack, rgb } from './palette'
import { previousDyes } from './result-v1'

export const MATCH_MS = 180_000
export const READY_MS = 3000
// The result header identifies the rules used when the match was played.
export const BREAK_LIMITS = {1:5, 2:2, 3:5} as const
export type Rules = keyof typeof BREAK_LIMITS
export const CURRENT_RULES = 3
export const BREAK_COUNT = BREAK_LIMITS[CURRENT_RULES]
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

export function canBreak(used: readonly Key[], key: Key, rules: Rules = CURRENT_RULES) {
  if (!shapePage.has(key) || used.length>=BREAK_LIMITS[rules]) return false
  if (rules===3) return !used.includes(key)
  // Legacy links allowed one choice per tab (v1) or per category (v2).
  const groups = rules===1 ? shapePage : shapeGroup
  return !used.some(k => groups.get(k)===groups.get(key))
}

const factor: Partial<Record<Key,number>> = {
  shoulders:1.25, upperArm:1.25, chest:1.25, belly:1.25, forearm:1.12,
  hair:1.25, beard:1.25, gloss:.73
}

function colorGap(a: number, b: number) {
  const [r,g,blue] = rgb(a), [u,v,w] = rgb(b)
  return Math.hypot(r-u,g-v,blue-w)
}

function gap(key: Key, a: number, b: number) {
  if (isChoice(key)) return a === b ? 0 : .48
  if (isPaint(key)) return .55*Math.min(1,colorGap(a,b)/100)
  if (key.endsWith('Metal') || key.endsWith('Glow')) return Math.abs(a-b)*.007
  return Math.abs(a-b)*.01
}

// Only the final comparison needs the two recipes. No running total is kept.
export function winner(match: Match): Side | null {
  const {figure,goal,original,rules} = match
  let margin = 0
  for (const key of keys) {
    // A hidden dye must not win or lose points. Inactive finishes look matte.
    const bald = key.startsWith('hair') && key!=='hair' && figure.hair===shaved
    const bare = key.startsWith('beard') && key!=='beard' && !figure.beard
    if ((bald || bare) && isPaint(key)) continue
    const actual = bald || bare ? 0 : figure[key]
    const value = bounded(key,actual)
    const difference = (target: Figure) => {
      if ((key==='hairColor' && target.hair===shaved) || (key==='beardColor' && !target.beard)) return .55
      return gap(key,value,target[key])
    }
    const first = difference(original[0])
    const second = difference(original[1])
    let points = (second-first)*(factor[key] ?? 1)
    if (actual!==value) {
      // Only the player who extended their target in this direction gets the
      // bonus. Apply it after weighting so every feature has the same cap.
      const beyond = excess(actual)
      const side = goal.findIndex(target => excess(target[key])*beyond>0)
      if (side!==-1) {
        if (rules===3) points += (side===0 ? 1 : -1)*MAX_BREAK_BONUS*Math.abs(beyond)
        else points *= 1+Math.abs(beyond)
      }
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

export function targets(seed: number, rules: Rules = CURRENT_RULES): [Figure,Figure] {
  const random = randomSeries(seed)
  const pick = <T>(options: readonly T[]) => options[Math.floor(random()*options.length)]
  const a = {...DEFAULT}, b = {...DEFAULT}
  const build: Key[] = ['shoulders','chest','upperArm','forearm','calf','thigh']
  const bodySide = random() < .5 ? -1 : 1
  for (const key of shapeKeys) {
    const amount = Math.round(13+random()*34)
    const sign = build.includes(key) && random()<.74 ? bodySide : random()<.5 ? -1 : 1
    a[key] += sign*amount
    b[key] -= sign*amount
  }
  for (const key of ['hair','beard'] as const) {
    const n = limit(key)
    a[key] = 1+Math.floor(random()*n)
    b[key] = 1+(a[key]+Math.floor(random()*(n-1)))%n
  }
  const left = random()<.5 ? a : b
  const right = left === a ? b : a
  if (random()<.6 && left.hair !== shaved) {
    left.beard = 0
    right.hair = 0
  }
  const shift = Math.round(22+random()*45)
  const [r,g,blue] = rgb(DEFAULT.skin)
  const green = Math.round(shift*.88)
  const cool = Math.round(shift*.72)
  left.skin = pack(r+shift,g+green,blue+cool)
  right.skin = pack(r-shift,g-green,blue-cool)
  const shine = 13+Math.round(random()*14)
  a.gloss += shine
  b.gloss -= shine
  // Sample the full RGB space. Keep both goals equally far from the starting
  // colour in the scoring system and visibly distinct from each other.
  const dye = (start: number, other?: number) => {
    let color: number
    do {
      color = Math.floor(random()*0x1000000)
    } while (colorGap(color,start)<100 || (other!==undefined && colorGap(color,other)<=100))
    return color
  }
  for (const key of ['hairColor','beardColor','shirt','pants'] as const) {
    if (rules===1) {
      const pool = previousDyes[key].filter(c => colorGap(c,DEFAULT[key])>=100)
      a[key] = pick(pool)
      b[key] = pick(pool.filter(c => colorGap(c,a[key])>100))
    } else {
      a[key] = dye(DEFAULT[key])
      b[key] = dye(DEFAULT[key],a[key])
    }
  }
  // When a special finish is present, both players have the same amount to change.
  for (const effect of [0,1] as const) {
    if (random() > (effect === 0 ? .47 : .32)) continue
    const visible = (p: Figure) => paints.filter(c =>
      (c!=='hairColor' || p.hair!==shaved) && (c!=='beardColor' || p.beard!==0))
    const surface = pick(visible(a))
    const other = pick(visible(b).filter(c => c!==surface))
    const amount = Math.round(effect === 0 ? 68+random()*32 : 35+random()*43)
    a[finishes[surface][effect]] = amount
    b[finishes[other][effect]] = amount
  }
  return [a,b]
}

export class Match {
  readonly original: [Figure,Figure]
  readonly goal: [Figure,Figure]
  readonly figure: Figure = {...DEFAULT}
  readonly snapshots: Figure[] = []
  readonly opened = new Set<Key>()
  readonly breaks: Breaks = [[],[]]
  readonly inputs: [Input,Input] = [{key:null,value:0},{key:null,value:0}]

  constructor(readonly seed: number, readonly rules: Rules = CURRENT_RULES) {
    this.original = targets(seed,rules)
    this.goal = [{...this.original[0]},{...this.original[1]}]
  }

  // Record the last shared state before each minute boundary. The final
  // portrait is the very same figure used for the verdict.
  capture(elapsed: number) {
    while (this.snapshots.length < PHOTO_COUNT-1 && elapsed >= (this.snapshots.length+1)*PHOTO_MS) {
      this.snapshots.push({...this.figure})
    }
  }

  remaining(side: Side) {
    return BREAK_LIMITS[this.rules]-this.breaks[side].length
  }

  private addBreak(side: Side, key: Key) {
    if (!canBreak(this.breaks[side],key,this.rules)) return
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
