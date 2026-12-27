import { bounded, isChoice, isPaint, isStep, keys, limit, shaved, type Difficulty, type Figure, type Key } from './types'
import { fromHSV, hsv, pack } from './palette'
import { BREAK_COUNT, canBreak, MATCH_MS, type Input } from './match'

export const width = 112
export const height = 140
export const angles = ['full','chest','legs','face','side','hair','beard'] as const
export type Angle = typeof angles[number]
export type Photo = Uint8Array
export type Sight = {
  reference: Record<Angle,Photo>
  preview: (figure: Figure, angle: Angle) => Photo
}

type Zone = [Angle,number,number,number,number]
const hair: Zone = ['hair',.04,.02,.96,.55]
const jaw: Zone = ['beard',.08,.13,.92,.97]
const eyes: Zone = ['face',.22,.355,.78,.50]
const brow: Zone = ['face',.21,.32,.79,.43]
const nose: Zone = ['face',.37,.45,.63,.62]
const mouth: Zone = ['face',.32,.575,.68,.73]
const torso: Zone = ['chest',.23,.30,.77,.77]
const leg: Zone = ['legs',.21,.18,.79,.79]
const cheek: Zone = ['face',.29,.465,.71,.622]
const zones: Record<Key,Zone> = {
  shoulders:['chest',.06,.21,.94,.47], chest:torso, belly:['chest',.25,.50,.75,.82],
  upperArm:['chest',.015,.32,.985,.6], forearm:['chest',0,.53,1,.91],
  height:['full',.25,.03,.75,.84], neck:['chest',.34,.12,.66,.38],
  legs:['full',.3,.24,.7,.86], thigh:['legs',.21,.14,.79,.54], calf:['legs',.18,.53,.82,.85],
  headSize:['chest',.23,0,.77,.34], hair, beard:jaw, beardColor:jaw, beardMetal:jaw, beardGlow:jaw, hairColor:hair, hairMetal:hair, hairGlow:hair,
  eyeSize:eyes, eyeGap:eyes, eyeTilt:eyes, browHeight:brow, browTilt:brow,
  noseHeight:['side',.32,.39,.89,.62], noseWidth:nose, noseTip:['side',.32,.46,.89,.65],
  mouthWidth:mouth, lipSize:mouth, faceWidth:['face',.10,.23,.90,.80],
  cheeks:cheek, jawWidth:jaw, chin:['side',.38,.59,.87,.87],
  skin:cheek, skinGlow:cheek, skinMetal:cheek, gloss:cheek,
  shirt:torso, shirtGlow:torso, shirtMetal:torso, pants:leg, pantsGlow:leg, pantsMetal:leg
}

function bounds(zone: Zone) {
  const [,x0,y0,x1,y1] = zone
  return [Math.floor(x0*width),Math.floor((1-y1)*height),Math.ceil(x1*width),Math.ceil((1-y0)*height)]
}

// A pixel votes only where a local adjustment makes a visible difference.
// Transparent pixels carry silhouette information. No whole-picture score is computed.
function prefer(old: Photo, trial: Photo, ref: Photo, zone: Zone) {
  const [x0,y0,x1,y1] = bounds(zone)
  let closer = 0, further = 0
  for (let y=y0; y<y1; y++) {
    for (let x=x0; x<x1; x++) {
      const i = 4*(y*width+x)
      const before = old[i+3]>105, after = trial[i+3]>105
      if (before!==after) {
        if (after === (ref[i+3]>105)) closer += 5
        else further += 5
        continue
      }
      if (!before || ref[i+3]<105) continue
      let change = 0
      for (let c=i; c<i+3; c++) change += Math.abs(old[c]-ref[c])-Math.abs(trial[c]-ref[c])
      if (change>7) closer++
      if (change< -7) further++
    }
  }
  return closer>1.09*further+1
}

// Sample a visible patch and choose approximate dyes by eye, then try them in the same light.
function tint(photo: Photo,key: Key) {
  const area: Zone = key==='hairColor' ? ['hair',.35,.21,.65,.38] :
    key==='beardColor' ? ['beard',.39,.315,.61,.59] :
    key==='shirt' ? ['chest',.43,.434,.57,.63] :
    key==='pants' ? ['legs',.40,.27,.47,.49] : ['face',.30,.49,.39,.57]
  const [x0,y0,x1,y1] = bounds(area)
  const sum = [0,0,0]
  let n = 0
  for (let y=y0; y<y1; y++) {
    for (let x=x0; x<x1; x++) {
      const i = 4*(y*width+x)
      if (photo[i+3]<210) continue
      for (let k=0; k<3; k++) sum[k] += photo[i+k]
      n++
    }
  }
  const [r,g,b] = sum.map(v => Math.round(v/Math.max(1,n)))
  return pack(r,g,b)
}

// Compare silhouette boundaries by scanline. Uniform color changes should not
// be interpreted as an improvement in shoulder width or leg length.
function shapeVote(before: Photo, trial: Photo, ref: Photo, zone: Zone, key: Key) {
  const [x0,y0,x1,y1] = bounds(zone)
  let better = 0, worse = 0
  const vote = (a: number, b: number, target: number, weight: number) => {
    const gain = Math.abs(a-target)-Math.abs(b-target)
    if (gain>0) better+=Math.min(4,gain)*weight
    else if (gain<0) worse+=Math.min(4,-gain)*weight
  }
  const outline = (image: Photo, row: number, dir: number) => {
    const at = (x: number) => image[(row*width+x)*4+3]>105
    const mid = width/2
    let edge = dir<0 ? x0 : x1-1
    while (edge!==mid && !at(edge)) edge-=dir
    let arm = edge
    while (arm!==mid && at(arm)) arm-=dir
    let core = mid
    while (core!==edge && at(core)) core+=dir
    return [Math.abs(edge-mid), Math.abs(arm-edge), Math.abs(mid-core)]
  }
  for (let y=y0; y<y1; y++) {
    for (const dir of [-1,1]) {
      const a=outline(before,y,dir), b=outline(trial,y,dir), r=outline(ref,y,dir)
      if (key==='chest' || key==='belly') vote(a[2],b[2],r[2],5)
      if (key==='upperArm' || key==='forearm') vote(a[1],b[1],r[1],3)
      vote(a[0],b[0],r[0],2)
    }
  }
  return better+worse>2 && better!==worse ? better>worse : undefined
}

function localFeature(pic: Photo, i: number) {
  const luminance = (j: number) => (pic[j]+2*pic[j+1]+pic[j+2])*.25
  const d = 2*width*4
  const y = luminance(i)
  return y-(luminance(i-8)+luminance(i+8)+luminance(i-d)+luminance(i+d))*.25
}

// Look for moving edges around the eyes, mouth and nose, independently of skin tone.
function visualChoice(a: Photo, b: Photo, ref: Photo, zone: Zone, key: Key) {
  if (isPaint(key) || key.endsWith('Glow') || key.endsWith('Metal') || key==='gloss') {
    return prefer(a,b,ref,zone)
  }
  if (!isChoice(key) && zone[0]!=='face') {
    const edge = shapeVote(a,b,ref,zone,key)
    if (edge!==undefined) return edge
  }
  const [x0,y0,x1,y1] = bounds(zone)
  let yes=0, no=0
  for (let y=Math.max(2,y0); y<Math.min(height-2,y1); y++) {
    for (let x=Math.max(2,x0); x<Math.min(width-2,x1); x++) {
      const i=(y*width+x)*4
      const first=a[i+3]>105, second=b[i+3]>105, goal=ref[i+3]>105
      if (first!==second) {
        if (second===goal) yes+=14
        else no+=14
        continue
      }
      if (!first || !goal) continue
      const r=localFeature(ref,i)
      const prev=localFeature(a,i), next=localFeature(b,i)
      const contrast = Math.abs(prev-r)-Math.abs(next-r)
      if (contrast>1.75) yes+=Math.min(3,contrast/3)
      if (contrast< -1.75) no+=Math.min(3,-contrast/3)
      if (isChoice(key)) {
        let change=0
        for (let k=i;k<i+3;k++) change+=Math.abs(a[k]-ref[k])-Math.abs(b[k]-ref[k])
        if (change>12) yes+=1.3
        if (change< -12) no+=1.3
      }
    }
  }
  return yes+no>4 ? yes>no*1.015 : prefer(a,b,ref,zone)
}

const firstPass: Key[] = [
  'shirt','pants','hairColor','hair','skin','beard','beardColor','height','legs','shoulders',
  'upperArm','thigh','chest','belly','calf','forearm','headSize','faceWidth','jawWidth','neck',
  'eyeSize','browHeight','eyeGap','browTilt','noseHeight','chin','mouthWidth','lipSize',
  'eyeTilt','noseWidth','noseTip','cheeks','shirtMetal','shirtGlow','pantsMetal','pantsGlow',
  'hairMetal','hairGlow','skinMetal','skinGlow','beardMetal','beardGlow','gloss'
]

// Only the shared editor is observed. Every remembered value was selected
// from an actual rendered trial in this round.
class Practice {
  private last?: Figure
  private edits = new Map<Key,number>()
  private learned = new Map<Key,number>()
  private cooldown = new Map<Key,number>()
  private todo: Key[] = []
  private responses = 0

  constructor(private expert: boolean) {}

  observe(current: Figure, now: number, active?: Key) {
    if (this.last) {
      for (const key of keys) {
        if (key===active || current[key]===this.last[key]) continue
        if (current[key]===this.learned.get(key)) this.edits.delete(key)
        else this.edits.set(key,now)
      }
    }
    this.last = {...current}
  }

  choose(figure: Figure, now: number, random: () => number) {
    const visible = (k: Key) => !(k!=='beard' && k.startsWith('beard') && !figure.beard) &&
      !(k!=='hair' && k.startsWith('hair') && figure.hair===shaved)
    const reaction = this.expert ? 520 : 1900
    const recent = Array.from(this.edits).filter(([k,time]) =>
      visible(k) && now-time>reaction && now>(this.cooldown.get(k) ?? 0))
    if (recent.length && this.responses<(this.expert ? 2 : 1)) {
      this.responses++
      const [key] = recent[Math.floor(random()*recent.length)]
      this.edits.delete(key)
      return key
    }
    this.responses=0
    if (!this.todo.length) {
      this.todo=[...firstPass]
      if (this.learned.size) {
        for (let i=0; i<this.todo.length; i++) {
          const end = Math.min(this.todo.length,i+6)
          const j = i+Math.floor(random()*(end-i))
          ;[this.todo[i],this.todo[j]] = [this.todo[j],this.todo[i]]
        }
      }
    }
    let key = this.todo.shift()!
    while (!visible(key) && this.todo.length) key=this.todo.shift()!
    this.edits.delete(key)
    return key
  }

  remember(key: Key, value: number, now: number) {
    this.learned.set(key,value)
    this.cooldown.set(key,now+(this.expert ? 1600 : 8500))
  }

  trials(key: Key, from: number, options: number[]) {
    const known=this.learned.get(key)
    const next: number[]=[]
    if (known!==undefined && known!==from) next.push(known)
    if (isChoice(key)) {
      if (known===undefined || known===from) next.push(...options)
    } else if (isPaint(key)) {
      if (known===undefined || known===from) next.push(...options)
      else next.push(...options.slice(0,2))
    } else if (key.endsWith('Metal') || key.endsWith('Glow')) {
      next.push(0,40,79,100)
    } else {
      if (known===undefined || known===from) next.push(14,36,65,87)
      const center = known ?? from
      next.push(center-9,center+9)
    }
    return Array.from(new Set(next.map(v=>bounded(key,v)))).filter(v=>v!==from)
  }
}

const tempos = {
  easy:   { wait:3800, pause:5700, roll:2700, miss:.26, tries:2, drag:1200, hold:530, preview:115 },
  normal: { wait:1750, pause:1840, roll:880, miss:.07, tries:9, drag:820, hold:460, preview:87 },
  hard:   { wait:680, pause:290, roll:295, miss:0, tries:20, drag:420, hold:265, preview:48 }
}

interface Look {
  key: Key
  base: Figure
  photo: Photo
  trials: number[]
  choice: number
}

const dramatic: Key[] = [
  'neck','upperArm','headSize','thigh','noseHeight','shoulders','eyeSize','legs','belly','forearm'
]

export class Cpu {
  private breakTimes: number[]
  private focus?: Key
  private extended = new Set<Key>()
  private practice?: Practice
  private config: typeof tempos.normal
  private next: number
  private watching?: Look
  private moving?: { key:Key, start:number, duration:number, from:number, to:number }
  private bag: Key[] = []

  constructor(private level: Difficulty, private eyes: Sight, private random = Math.random) {
    const interval = MATCH_MS/BREAK_COUNT
    this.breakTimes = Array.from({length:BREAK_COUNT},(_,i) =>
      (i+.23+random()*.53)*interval)
    if (level!=='easy') this.practice = new Practice(level==='hard')
    this.config = tempos[level]
    this.next = this.config.wait
  }

  nextBreak(elapsed: number, used: readonly Key[]) {
    if (this.moving || used.length>=BREAK_COUNT || elapsed<this.breakTimes[used.length]) return
    const candidates = dramatic.filter(key => canBreak(used,key))
    return candidates[Math.floor(this.random()*candidates.length)]
  }

  retarget(eyes: Sight, key: Key, elapsed: number) {
    this.eyes = eyes
    this.extended.add(key)
    this.focus = key
    this.watching = undefined
    this.next = elapsed
  }

  private choose() {
    if (!this.bag.length) {
      this.bag = [...keys,'hair','shirt','pants','hairColor','upperArm','shoulders','thigh','height','beard']
    }
    const i = Math.floor(this.random()*this.bag.length)
    return this.bag.splice(i,1)[0]
  }

  private options(key: Key, from: number, ref: Photo) {
    const sample = this.random
    const tries = this.config.tries
    if (isChoice(key)) {
      const items = Array.from({length:limit(key)+1},(_,i) => i).filter(x => x!==from)
      for (let n=items.length-1; n>0; n--) {
        const j = Math.floor(sample()*(n+1))
        ;[items[j],items[n]] = [items[n],items[j]]
      }
      return items.slice(0,tries)
    }
    if (isPaint(key)) {
      const color = tint(ref,key)
      // Estimate from the pixels under the current light, then try nearby
      // levels of brightness, saturation and hue in the 3D preview.
      const [h,s,v] = hsv(color)
      const clamp = (n: number) => Math.max(0,Math.min(1,n))
      const guesses = new Set([color])
      const offsets = [
        [0,0,.16],[0,0,-.16],[0,.18,0],[0,-.18,0],
        [0,.16,.24],[0,-.15,-.24],[12,0,.1],[-12,0,.1],
        [0,0,.32],[0,0,-.32],[0,.26,-.2],[0,-.26,.2],
        [16,.14,0],[-16,.14,0],[7,0,-.08],[-7,0,-.08],
        [0,.1,.08],[0,-.1,-.08],[0,0,-.06]
      ]
      for (const [dh,ds,dv] of offsets) {
        guesses.add(fromHSV((h+dh+360)%360,clamp(s+ds),clamp(v+dv)))
      }
      return [...guesses].filter(n => n!==from).slice(0,tries)
    }
    const step = 19+Math.floor(sample()*24)
    const values = key.endsWith('Metal') || key.endsWith('Glow') ?
      [0,50+Math.floor(sample()*45)] : [from+step,from-step,from+(sample()<.5 ? -13 : 13)]
    return Array.from(new Set(values.map(n => bounded(key,n)))).filter(n => n!==from).slice(0,tries)
  }

  tick(current: Figure, elapsed: number): Input | undefined {
    if (elapsed<this.next) return
    const c = this.config
    this.practice?.observe(current,elapsed,this.moving?.key)
    if (this.moving) {
      const {key,start,duration,from,to} = this.moving
      const t = Math.min(1,(elapsed-start)/duration)
      if (t===1) {
        this.moving = undefined
        this.next = elapsed+c.pause+this.random()*c.roll
        return {key:null,value:0}
      }
      this.next = isStep(key) ? start+duration : elapsed+50
      const u = Math.min(1,t*1.19)
      const value = isStep(key) ? to : Math.round(from+(to-from)*u*u*(3-2*u))
      return {key,value}
    }

    // Spread preview renders across frames so they never block a human's entire drag.
    this.next = elapsed+c.preview
    if (!this.watching) {
      const key = this.focus ?? this.practice?.choose(current,elapsed,this.random) ?? this.choose()
      this.focus = undefined
      const base = {...current}
      const angle = zones[key][0]
      if (this.extended.has(key)) {
        // Only the chosen page and the new photos are known. Compare the two
        // possible silhouettes before dragging in the direction that looks closer.
        const extra = this.level==='hard' ? 100 : this.level==='normal' ? 75 : 48
        const [first,second] = this.random()<.5 ? [-extra,100+extra] : [100+extra,-extra]
        const photo = this.eyes.preview({...base,[key]:first},angle)
        this.watching = {key,base,photo,trials:[second],choice:first}
        return
      }
      const photo = this.eyes.preview(base,angle)
      const options = this.options(key,base[key],this.eyes.reference[angle])
      const trials = this.practice?.trials(key,base[key],options) ?? options
      this.watching = {key,base,photo,trials,choice:base[key]}
      return
    }
    const look = this.watching
    const {key,base,trials} = look
    const zone = zones[key], angle = zone[0]
    const value = trials.shift()
    if (value !== undefined) {
      const candidate = this.eyes.preview({...base,[key]:value},angle)
      const target = this.eyes.reference[angle]
      const change = this.practice ? visualChoice(look.photo,candidate,target,zone,key) :
        prefer(look.photo,candidate,target,zone)
      if (change) {
        look.choice = value
        look.photo = candidate
      }
      if (trials.length) return
      if (this.random()<c.miss) look.choice = value
    }
    this.watching = undefined
    this.practice?.remember(key,look.choice,elapsed)
    if (look.choice===base[key]) {
      this.next = this.practice ? elapsed+110 : elapsed+300+c.pause*.21
      return
    }
    this.moving = {
      key,from:current[key],to:look.choice,start:this.next,
      duration:isStep(key) ? c.hold : c.drag*(.87+.32*this.random())
    }
  }
}
