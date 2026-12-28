import { DEFAULT, finishes, limit, paints, shapeKeys, shaved, type Figure, type Key } from './types'
import { colorGap, pack, rgb } from './palette'
import { randomSeries } from './match'

// Formats 4 and 5 stored the seed instead of the two targets. Replay
// their original draws in order so old links show the actual goals.
export function archivedTargets(seed: number, perPlayerFinishes: boolean): [Figure,Figure] {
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
    const surface = pick(perPlayerFinishes ? first : common)
    const other = pick((perPlayerFinishes ? second : common).filter(c => c!==surface))
    const amount = Math.round(effect === 0 ? 68+random()*32 : 35+random()*43)
    a[finishes[surface][effect]] = amount
    b[finishes[other][effect]] = amount
  }
  return [a,b]
}
