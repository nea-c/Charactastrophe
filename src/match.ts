import { DEFAULT, bounded, excess, finishes, isChoice, isPaint, isStep, keys, limit, paints, shapeKeys, shapePage, shaved, type Figure, type Key } from './types'
import { pack, rgb } from './palette'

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
      // Only the player who extended their target in this direction gets the
      // bonus. Apply it after weighting so every feature has the same cap.
      const beyond = excess(actual)
      const side = goal.findIndex(target => excess(target[key])*beyond>0)
      if (side!==-1) points += (side===0 ? 1 : -1)*MAX_BREAK_BONUS*Math.abs(beyond)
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

export function targets(seed: number, legacyFinishes = false): [Figure,Figure] {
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
    a[key] = dye(DEFAULT[key])
    b[key] = dye(DEFAULT[key],a[key])
  }
  // Give both players the same amount to change, on different surfaces
  // that can both score. Older shared links used each target's own list.
  const visible = (p: Figure) => paints.filter(c =>
    (c!=='hairColor' || p.hair!==shaved) && (c!=='beardColor' || p.beard!==0))
  const first = visible(a), second = visible(b)
  const common = first.filter(c => second.includes(c))
  for (const effect of [0,1] as const) {
    if (random() > (effect === 0 ? .47 : .32)) continue
    const surface = pick(legacyFinishes ? first : common)
    const other = pick((legacyFinishes ? second : common).filter(c => c!==surface))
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

  constructor(readonly seed: number, legacyFinishes = false) {
    this.original = targets(seed,legacyFinishes)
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
