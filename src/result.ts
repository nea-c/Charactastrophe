import { BREAK_COUNT, canBreak, Match, PHOTO_COUNT, targets, type Breaks, type Side } from './match'
import { archivedTargets } from './legacy-targets'
import { bounded, DEFAULT, isPaint, keys, paints } from './types'

// Stored in the shared result. A peer-supplied nickname never sets the
// match type or the CPU difficulty. Keep this list in wire order.
const sources = [
  {mode:'quick'}, {mode:'room'}, {mode:'local'},
  {mode:'cpu',difficulty:'easy'},
  {mode:'cpu',difficulty:'normal'},
  {mode:'cpu',difficulty:'hard'}
] as const

export type MatchSource = typeof sources[number]

export interface MatchResult {
  match: Match
  side: Side
  winningSide: Side | null
  source: MatchSource | undefined // Only older links lack a recorded source.
  format?: typeof LEGACY | typeof BALANCED | typeof FULL_RGB | typeof FORMAT
}

// Header: format (5 bits), winner (2 bits), sharing player's side (1 bit).
// Store the decision so later balance changes cannot change a shared verdict.
const LEGACY = 4
const BALANCED = 5
const FULL_RGB = 6
const FORMAT = 7
const DRAW = 2
const maxBreaks = 2*BREAK_COUNT
const maxFrame = keys.length + 2*paints.length + maxBreaks
const MAX_LENGTH = Math.ceil((8+maxBreaks+PHOTO_COUNT*maxFrame)*4/3)

function base64url(data: number[]) {
  return btoa(String.fromCharCode(...data)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
}

export function encodeResult({match,side,winningSide,source,format=FORMAT}: MatchResult) {
  const { seed, breaks, snapshots, figure, opened } = match
  const header = (format<<3) | ((winningSide ?? DRAW)<<1) | side
  const bytes = [header,seed>>>24,seed>>>16&255,seed>>>8&255,seed&255]
  for (const list of breaks) {
    bytes.push(list.length,...list.map(key => keys.indexOf(key)))
  }
  for (const frame of [...snapshots,figure]) {
    for (const key of keys) {
      const value = frame[key]
      if (isPaint(key)) bytes.push(value>>>16,value>>>8&255,value&255)
      else if (opened.has(key)) bytes.push((value+100)>>>8,(value+100)&255)
      else bytes.push(value)
    }
  }
  if (source) {
    bytes.push(sources.findIndex(s => s.mode===source.mode &&
      (s.mode!=='cpu' || source.mode==='cpu' && s.difficulty===source.difficulty)))
  }
  return base64url(bytes)
}

export function decodeResult(code: string | null): MatchResult | undefined {
  if (!code || code.length>MAX_LENGTH || !/^[a-zA-Z0-9_-]+$/.test(code)) return
  try {
    const data = atob(code.replaceAll('-','+').replaceAll('_','/'))
    let i = 0
    const read = () => {
      if (i>=data.length) throw new RangeError()
      return data.charCodeAt(i++)
    }
    const header = read()
    const decision = (header>>1)&3
    const format = header>>3
    if ((format!==FORMAT && format!==FULL_RGB && format!==BALANCED && format!==LEGACY) || decision>DRAW) return
    const winningSide = decision===DRAW ? null : decision as Side
    const side = (header&1) as Side
    const seed = read()*0x1000000+read()*0x10000+read()*256+read()
    const original = format===FORMAT ? undefined :
      format===FULL_RGB ? targets(seed,'rgb') : archivedTargets(seed,format===LEGACY)
    const match = new Match(seed,original)
    const breaks: Breaks = [[],[]]
    for (const list of breaks) {
      const count = read()
      if (count>BREAK_COUNT) return
      for (let j=0; j<count; j++) {
        const key = keys[read()]
        if (!key || !canBreak(list,key)) return
        list.push(key)
      }
    }
    match.restoreBreaks(breaks)
    for (let j=0; j<PHOTO_COUNT; j++) {
      const frame = {...DEFAULT}
      for (const key of keys) {
        const extended = match.opened.has(key)
        const value = isPaint(key) ? read()*65536+read()*256+read() :
          extended ? read()*256+read()-100 : read()
        if (bounded(key,value,extended)!==value) return
        frame[key] = value
      }
      if (j===PHOTO_COUNT-1) Object.assign(match.figure,frame)
      else match.snapshots.push(frame)
    }
    const source = format===LEGACY ? undefined : sources[read()]
    if (format!==LEGACY && (!source || (source.mode==='cpu' && side!==0))) return
    const result: MatchResult = {match,side,winningSide,source,format}
    if (i!==data.length || encodeResult(result)!==code) return
    return result
  } catch {
    // Incomplete base64 data and truncated links return to the title screen.
    return
  }
}

export function resultUrl(code: string) {
  const url = new URL('https://charactastrophe.neac.work/')
  url.searchParams.set('result',code)
  return url.href
}
