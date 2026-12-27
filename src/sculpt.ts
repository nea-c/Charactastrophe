import type { TypedArray } from 'three'
import { excess, type Figure, type Key } from './types'

const clamp = (x: number) => Math.min(1,Math.max(0,x))
const smooth = (x: number) => {
  const t = clamp(x)
  return t*t*(3-2*t)
}
export const unit = (n: number) => (Math.max(0,Math.min(100,n))-50)/50
export const stature = (p: Figure) => 1+unit(p.height)*.137+excess(p.height)*.27
export const legLift = (p: Figure) => unit(p.legs)*1.24+excess(p.legs)*3.15
export const neckLift = (p: Figure) => unit(p.neck)*(p.neck<50 ? .30 : .43)+
  excess(p.neck)*(p.neck<0 ? .65 : 3.16)
export const headScale = (p: Figure) => 1+unit(p.headSize)*.235+
  excess(p.headSize)*(p.headSize<0 ? .38 : .86)

// Keep the authored morphs inside their original range. For the thinnest
// limbs, fade back towards the natural cross-section before narrowing it.
export function weight(key: Key, value: number) {
  if (value<0 && (key==='upperArm' || key==='forearm' || key==='calf' || key==='thigh')) {
    return -1-excess(value)
  }
  const e = excess(value)
  if (key==='browTilt') return unit(value)+e*1.65
  if (key==='browHeight') return unit(value)+e*.12
  if (key==='noseHeight') return unit(value)+e*(e<0 ? .74 : 1.98)
  if (key==='noseTip') return unit(value)+e*1.52
  if (key==='chin') return unit(value)+e*(e<0 ? .56 : 1.58)
  return unit(value)
}

const torso: Key[] = ['shoulders','upperArm','forearm','belly','chest']
const lower: Key[] = ['thigh','calf']
const features: Key[] = [
  'eyeSize','eyeTilt','eyeGap','browHeight','browTilt','noseHeight','noseWidth','noseTip',
  'chin','cheeks','lipSize','mouthWidth','jawWidth'
]

export function extraKeys(name: string) {
  if (name==='Skin' || name==='Eyes' || name==='Brows' || name==='Lashes') return features
  if (name==='Arms' || name==='Jersey' || name==='Binding') return torso
  if (name==='Trousers') return lower
  return []
}

function armsAndTorso(p: Figure, base: ArrayLike<number>, v: TypedArray, arms: boolean) {
  const shoulder = excess(p.shoulders)
  const upper = excess(p.upperArm), forearm = excess(p.forearm)
  const chest = excess(p.chest), belly = excess(p.belly)
  for (let i=0;i<v.length;i+=3) {
    const x = Math.abs(base[i]), y = base[i+1], z = base[i+2], sign = Math.sign(base[i])
    const taper = smooth((5.94-y)/.76)
    const arm = arms ? 1-smooth((y-4.07)/.88)*(1-smooth((x-1.65)/.46)) : 0
    const core = smooth(x/1.73)
    const wide = smooth((y-2.7)/1.83)*taper
    const ribs = chest*smooth((y-2.4)/1.63)*smooth((5.94-y)/1.28)
    const waist = belly*smooth((y-.72)/1.34)*smooth((4.36-y)/1.68)
    // Use the same field on either side of the tank top's seams.
    const spread = shoulder*(shoulder<0 ? .44 : 1.42)
    const mass = (ribs+waist)*(ribs+waist<0 ? .48 : .99)
    const width = spread*(wide*core+(1-wide)*arm*taper)
    v[i] += sign*(width+mass*core)
    v[i+2] += (v[i+2]-.1)*(ribs*.51+waist*(waist<0 ? .54 : .91))*(1-arm)
    if (!arm || (!upper && !forearm)) continue
    const elbow = smooth((y-2.63)/.78)
    const a = elbow*smooth((4.96-y)/1.02)
    const b = (1-elbow)*smooth((y-.08)/1.21)
    const widen = a*upper*(upper<0 ? .78 : 1.38)+b*forearm*(forearm<0 ? .76 : 1.65)
    const axis = y>3.07 ? 2.512-.313*(y-3.07) : 2.53+.111*(3.07-y)
    const depth = y>3.07 ? .132-.031*(y-3.07) : .142+.134*(2.82-y)
    v[i] += sign*arm*((x-axis)*widen+.31*Math.max(0,widen))
    v[i+2] += arm*(z-depth)*widen
  }
}

function trousers(p: Figure, base: ArrayLike<number>, v: TypedArray) {
  const thigh = excess(p.thigh), calf = excess(p.calf)
  for (let i=0;i<v.length;i+=3) {
    const y=base[i+1]
    const knee=smooth((-y-2.84)/1.07)
    const upper=(1-knee)*smooth((.65-y)/1.77)*thigh
    const lower=knee*smooth((y+7.12)/1.49)*calf
    const stretch=upper+lower
    const mid=Math.sign(base[i])*(1+.19*knee)
    if (stretch<0) {
      v[i] += (base[i]-mid)*stretch*.72
      v[i+2] += (base[i+2]-.15)*stretch*.74
    } else {
      v[i] *= 1+.62*stretch
      v[i+2] += (v[i+2]-.17)*stretch*.92
    }
  }
}

// Warp the lids, lashes and eyeballs through the same local field. The
// rational radial mapping stays monotone even at the two extreme settings.
function face(p: Figure, name: string, base: ArrayLike<number>, v: TypedArray) {
  const eye = excess(p.eyeSize)
  const lens = eye>0 ? 1+3.3*eye : 1+.61*eye
  const tilt = excess(p.eyeTilt)
  const gap = excess(p.eyeGap), chin=excess(p.chin), jaw=excess(p.jawWidth)
  const lips=excess(p.lipSize), mouth=excess(p.mouthWidth), cheeks=excess(p.cheeks)
  const nose=excess(p.noseWidth)
  const pupil=.296+.054*unit(p.eyeGap)
  const brow=excess(p.browHeight)
  for (let i=0;i<v.length;i+=3) {
    const by=base[i+1], bz=base[i+2], ax=Math.abs(base[i])
    if (bz<.08 || by>8.27) continue
    const side=Math.sign(v[i])
    const x=Math.abs(v[i]), y=v[i+1]
    const front=smooth((bz-.65)/.52)
    if ((eye || gap || tilt || brow) && front && by>7.02) {
      const dx=x-pupil, dy=y-7.535
      const r=Math.hypot(dx/(dx<0 ? pupil : .42),dy/.405)
      if (r<1) {
        const k=front*(lens/(1+(lens-1)*r)-1)
        v[i]+=side*dx*k
        v[i+1]+=dy*k*(eye<0 ? .9 : 1.14)
        if (eye<0 && name==='Brows') v[i+2]-=.066*eye*(1-r)
        v[i+2]+=.102*Math.max(0,eye)*(1-r)
        v[i+1]+=.6*tilt*dx*smooth((1-r)*2)
      }
      v[i] += side*.136*gap*front*smooth(x/.25)*smooth((.8-x)/.32)*smooth((.5-Math.abs(dy))/.31)
      if (name==='Brows') {
        v[i+1]+=brow*(brow<0 ? .095 : .139)
        v[i+2]+=.083*Math.abs(brow)
      }
    }
    if (name!=='Skin') continue
    if (nose && by>6.96 && by<7.5) {
      const mask=front*smooth((.41-ax)/.24)*smooth((.245-Math.abs(by-7.16))/.16)
      v[i]*=1+nose*.61*mask
    }
    if ((mouth || lips) && by<7.11 && by>6.44) {
      const m=front*smooth((.325-Math.abs(by-6.83))/.22)*smooth((.58-ax)/.27)
      v[i]*=1+mouth*(mouth<0 ? .47 : .59)*m
      v[i+1]+=(y-6.83)*m*lips*(lips<0 ? .61 : .83)
      v[i+2]+=m*lips*(lips<0 ? .025 : .18)
    }
    if (cheeks || jaw || chin) {
      const cheek=smooth((.52-Math.abs(by-7.1))/.36)*smooth((ax-.18)/.38)*smooth((bz-.17)/.59)
      const mandible=smooth((.56-Math.abs(by-6.61))/.42)*smooth((bz-.06)/.52)*smooth((by-6.13)/.3)
      v[i] *= Math.max(.56,1+cheek*cheeks*.34+mandible*jaw*.51)
      v[i+2]+=cheeks*cheek*.10+chin*mandible*(chin<0 ? .045 : .22)
    }
  }
}

export function exaggerate(name: string, p: Figure, base: ArrayLike<number>, v: TypedArray) {
  if (name==='Trousers') trousers(p,base,v)
  else if (name==='Arms' || name==='Jersey' || name==='Binding') armsAndTorso(p,base,v,name==='Arms')
  else face(p,name,base,v)
}
