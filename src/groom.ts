import * as T from 'three'

const {sin,cos,sqrt,PI} = Math
const tau = PI*2
type Point = [number,number,number]
const vec = (p: Point) => new T.Vector3(...p)

// Comb layered ribbons along guide curves. A fold across the strand makes the
// specular highlight follow the lock when the player turns the head.
export function groom(style: number) {
  let seed = style*79231+7731
  const random = () => {
    seed = (Math.imul(1664525,seed)+1013904223)>>>0
    return seed/4294967296
  }
  const jitter = () => random()*2-1
  const pos: number[] = [], normals: number[] = [], colors: number[] = [], faces: number[] = []
  const along = vec([0,0,0]), across = along.clone(), out = along.clone()
  const strand = (path: (t:number) => Point, size: number, steps: number, fade = .7) => {
    const points = Array.from({length:steps+1},(_,k) => vec(path(k/steps)))
    const off = pos.length/3
    const shade = .43+random()**1.55*1.24
    const spin = random()*tau
    across.set(sin(spin),.2*jitter(),cos(spin))
    for (let i=0; i<=steps; i++) {
      along.subVectors(points[Math.min(i+1,steps)],points[Math.max(0,i-1)]).normalize()
      out.crossVectors(along,across).normalize()
      across.crossVectors(out,along).normalize()
      const t = i/steps
      const width = size*(1-.96*T.MathUtils.smoothstep(t,fade,1))
      const value = shade*(.21+.79*T.MathUtils.smoothstep(t,0,.33))*(1-.34*t)
      for (const side of [-1,0,1]) {
        const p = points[i].clone().addScaledVector(across,width*side)
        if (side===0) p.addScaledVector(out,.38*width)
        const n = out.clone().addScaledVector(across,.68*side).normalize()
        pos.push(p.x,p.y,p.z)
        normals.push(n.x,n.y,n.z)
        const light = value*(side===0 ? 1.17 : .84)
        colors.push(light,light,light)
        if (i && side!==1) {
          const j = off+i*3+side+1
          faces.push(j-3,j,j-2,j-2,j,j+1)
        }
      }
    }
  }

  if (style===11) {
    // The crest grows along an arc from the nape to the forehead.
    for (let i=0; i<1160; i++) {
      const a = -1.85+random()*2.93
      const x = jitter()*.194
      const h = (.55+.55*cos(a*.97))*(.96+.39*random())*(1.02-1.37*Math.abs(x))
      const s = sin(a), c = cos(a), bend = .05*jitter()
      strand(t => [
        x*(1-.61*t)+t*t*(bend+.094*sin(9*a)),
        7.58+c*(.91+h*t)+.19*t,
        .39+s*(.89+.7*h*t)-.34*t*t
      ],.009+random()*.022,9,.44)
    }
  }
  if (style===12) {
    for (const side of [-1,1]) {
      for (let i=0; i<590; i++) {
        const a = random()*tau
        const r = sqrt(random()), h = 1.94+1.16*random(), back = random()*.21
        strand(t => {
          const curve = t*2.8+a
          const spread = r*(.096+.27*sin(PI*t)**.7+.125*t)
          return [
            side*(.50+1.03*(1-Math.exp(-4*t))+.17*sin(7.2*t)+cos(curve)*spread*.88),
            8.05+.86*sin(4.86*t)-h*t*t+sin(curve)*spread*(1-t),
            .19+.63*t+.31*sin(t*5)+sin(curve)*spread-back
          ]
        },.005+.016*random(),20,.59)
      }
    }
  }
  if (style===13) {
    for (const side of [-1,1]) {
      for (let i=0; i<425; i++) {
        const a = tau*random(), r = .34+.20*random(), phase = random()*.44
        strand(t => {
          const angle = (1.8+phase)*tau*t+a
          const rad = r*sin(PI*t)
          return [
            side*(.75+.095*sin(t*3.6)+rad*sin(angle)),
            8.52-.49*cos(PI*t)+.08*cos(angle+.44)*sin(PI*t),
            .14+rad*cos(angle)
          ]
        },.007+random()*.021,28,.82)
      }
    }
  }
  if (style===14) {
    // Sweep a thick front roll high over the forehead.
    for (let i=0; i<1020; i++) {
      const offset = jitter()
      const x = offset*.608
      const height = 1.02+.36*random()-.41*offset**2
      const forward = .24*jitter()
      const wave = .048*jitter()
      strand(t => {
        const a = t*PI*1.43
        return [
          x*(1-.22*cos(a))+.085*sin(1.75*a)+wave,
          8.11+height*sin(t*PI*.94)+.085*t,
          .09+1.53*t+sin(a*.50)*.43+forward*t-.19*offset**2-.12*sin(2.02*a)
        ]
      },.011+random()*.026,17,.81)
    }
  }
  if (style===15) {
    // A staggered crown of spiked locks, with stray hairs around the tips.
    for (let ring=0; ring<3; ring++) {
      const count = [13,10,5][ring]
      for (let i=0; i<count; i++) {
        const angle = (i+.35*ring)*tau/count
        const slope = .32+ring*.46+.11*jitter()+.189*cos(angle)
        const h = 1.67+.36*random()
        for (let j=0; j<49; j++) {
          const a = angle+.36*jitter()
          const b = slope+.32*jitter()
          const reach = h*(.84+.25*random())
          strand(t => {
            const phi = T.MathUtils.lerp(a,angle,t)+t*.21
            const theta = T.MathUtils.lerp(b,slope,t)
            const r = .64+t*(reach-.64)
            return [
              r*sin(phi)*cos(theta),
              7.63+r*sin(theta)+t**2*.32,
              .31+r*cos(phi)*cos(theta)
            ]
          },.01+.03*random(),10,.39)
        }
      }
    }
  }
  if (style===16) {
    // Layered fringe coming down from a slightly off-centre crown.
    for (let i=0; i<1870; i++) {
      const angle = random()*tau
      const fringe = T.MathUtils.smoothstep(cos(angle),.32,.80)
      const length = 1.95-.52*fringe+.072*jitter()+.055*sin(16*angle)
      const volume = .96+.10*random()
      const bend = .088*jitter()+.09
      strand(t => {
        const a = angle+.24*sin(t*2.9)+bend*t+.029*sin(angle*9.4+t*4.8)
        const elevation = .17+t*length
        const r = sin(elevation)*volume
        return [
          .94*sin(a)*r-.078*(1-t),
          7.71+1.18*volume*cos(elevation)+.079*fringe,
          .38+1.19*cos(a)*r+.043*sin(4*t)
        ]
      },.014+.026*random(),12,.62)
    }
  }
  if (style===17) {
    // A narrow, bound topknot that folds forwards above the crown.
    for (let i=0; i<760; i++) {
      const a = random()*tau, r = sqrt(random()), twist = jitter()*.05
      const tip = random()*.25
      strand(t => {
        const k = a+2.1*t
        const span = r*(.142+.11*sin(PI*t)**2+.055*t)
        return [
          span*cos(k)+twist*t,
          8.44+.60*sin(t*2.77)+t*.09+sin(k)*span*t,
          -.03+1.16*t*t+sin(k)*span*(1-t)+t*tip
        ]
      },.007+.019*random(),16,.72)
    }
  }
  if (style===18) {
    // Two rows of spiral ringlets over each shoulder.
    for (const side of [-1,1]) {
      for (let section=0; section<3; section++) {
        for (let i=0; i<178; i++) {
          const a = random()*tau, r = sqrt(random())*.128
          const tip = random()*.39, drift = jitter()*.06
          strand(t => {
            const phase = 5.6*PI*t+1.74*section+.27*cos(a)+side*.45
            const outer = 1-Math.exp(-10*t)
            const radius = .225*(1-.57*t)+r*cos(a)
            return [
              side*(.53+outer*(.46+.123*section+radius*cos(phase))+.09*t+drift),
              8.15+.33*sin(PI*t*2.1)-(2.52+section*.135+tip)*t+sin(a)*r*.59,
              .46+(.68-section*.44)*outer+sin(phase)*radius+.27*t*t
            ]
          },.009+random()*.023,26,.79)
        }
      }
    }
  }
  if (style===19) {
    for (const side of [-1,1]) {
      for (let i=0; i<584; i++) {
        const a = random()*tau, r = sqrt(random()), sweep = random()*.16
        strand(t => {
          const curve = 3.85*t+a
          const width = r*(.42*(1-t)**.71+.012)
          return [
            side*(.54+1.04*t-.34*t*t+.16*sin(4.5*t)+width*cos(curve)),
            8.12+1.49*t-.22*sin(t*PI)+sweep*t+.39*width*cos(curve),
            .33+width*sin(curve)-.33*sin(t*2.63)+.26*t*t
          ]
        },.011+.024*random(),15,.54)
      }
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('normal',new T.Float32BufferAttribute(normals,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.setIndex(faces)
  return g
}
