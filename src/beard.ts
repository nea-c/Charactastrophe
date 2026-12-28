import * as T from 'three'
import { ribbonIndices, StrandIndex, strandMaterial } from './strands'

const limit = (x: number) => Math.max(0,Math.min(1,x))
interface Strand {
  a:number
  b:number
  c:number
  u:number
  v:number
  w:number
  x:number
  y:number
  z:number
  wave:number
  dx:number
  dy:number
  dz:number
  len:number
  thickness:number
  light:number
  region:number
}

// Bind individual tapered hairs to triangles of the face in its neutral pose.
// The roots move with the cheeks, lips and jaw, including combinations of edits.
function follicles(g: T.BufferGeometry): Strand[] {
  const pos = g.attributes.position
  const t = g.index!.array
  const rows: Strand[] = []
  let seed = 81107
  function rand() {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0
    return seed/4294967296
  }
  const p = new T.Vector3(), q = p.clone(), r = p.clone()
  const tri = new T.Triangle(p,q,r)
  for (let i = 0; i < t.length; i += 3) {
    const a = t[i], b = t[i+1], c = t[i+2]
    p.fromBufferAttribute(pos,a)
    q.fromBufferAttribute(pos,b)
    r.fromBufferAttribute(pos,c)
    if (p.y < 6.12 || p.y > 7.58 || p.z < .32) continue
    const count = Math.floor(18100*tri.getArea()+rand())
    for (let j = 0; j < count; j++) {
      const u = 1-Math.sqrt(rand()), v = rand()*(1-u), w = 1-u-v
      const x = p.x*u+q.x*v+r.x*w
      const y = p.y*u+q.y*v+r.y*w
      const z = p.z*u+q.z*v+r.z*w
      const ax = Math.abs(x)
      const sign = Math.sign(x)
      if (z < .54 || ax > .707) continue
      const upper = 7.02-.13*ax-.94*ax*ax
      const lower = 6.954-.24*ax-1.4*ax*ax
      const moustache = z>1.29 && ax<.312 && y<upper && y>lower && ax>.007
      const below = 6.575+.128*limit(1-ax/.117)
      const goatee = z>.93 && ax<.19+(6.64-y)*.29 && y<below
      const line = 6.593 + .75*limit((ax-.158)/.51)**1.58
      const cheek = y < Math.max(line,below) && z > .54+.31*limit((6.98-y)/.55)
      if (!moustache && !goatee && !cheek) continue
      const region = moustache ? 1 : goatee ? 2 : 3
      if (region===3 && rand()>.68*limit((line-y+.022)/.09)) continue
      const len = (moustache ? .113 : goatee ? .145 : .066)*(.56+.60*rand())
      const dir = moustache ? .53*sign : -.42*x
      rows.push({
        a,b,c,u,v,w,x,y,z,wave:rand()*2-1,region,len,light:.42+rand()**3*1.3,
        dx:dir + (rand()-.5)*.37,
        dy:-.82-rand()*.22, dz:.14*rand(),
        thickness:.00132+rand()*.0022
      })
    }
  }
  // Neighbouring heights move together when the neck stretches. Keep those
  // hairs contiguous so that their upload can be a single subrange.
  return rows.sort((a,b) => a.y-b.y)
}

const divisions = [0,2,2,2,1,2,4,10,6,4,2,3,3,4,2,5,6,14,5,8]

function uses(style: number, s: Strand) {
  const x = Math.abs(s.x)
  const line = 6.593+.75*limit((x-.158)/.51)**1.58
  const top = s.region===1
  const chin = s.region===2
  switch (style) {
    case 1: return top
    case 2: return chin
    case 3: case 4: return true
    case 5: return top && x<.271 && s.y<6.98-.17*x-1.38*x*x
    case 6: case 7: case 8: case 9: return top
    case 10: return chin && x<.097 && s.y>6.52
    case 11: return top || (x<.34 && (x>.207 || chin))
    case 12: return !top && x>.54 && s.y>6.78-.9*(x-.55)
    case 13: return !top && x>.33 && s.y>6.36
    case 14: return !top && s.y<line-.13+.2*limit((x-.47)/.21)
    case 15: return chin && x<.123+.23*(6.6-s.y)
    case 16: return (chin || (s.y<6.5 && x<.385)) && x>.021
    case 17: return chin && s.z>1.05
    case 18: return true
    case 19: return top || (chin && x<.192)
    default: return false
  }
}

// Each style follows the sculpted lip, chin and cheek triangles. Curved tips
// are authored in local head units so the beard keeps its shape with height.
function path(out: T.Vector3, style: number, s: Strand, t: number) {
  const {x,y,z,dx,dy,dz,wave} = s
  const ax = Math.abs(x), dir = x<0 ? -1 : 1
  const upper = s.region===1
  const phase = s.light*38.3
  const sway = Math.sin(phase+t*6.1)
  const len = s.len
  const loose = .93+.09*wave+.09*len
  const f = t*t
  let u = dx*len*t, v = dy*len*t, w = (.34+dz)*len*t
  if (style===3 || style===4) {
    const factor = style===3 ? .86 : .166
    u *= factor
    v *= factor
    w *= factor
  } else if (style===5 || style===10 || style===14) {
    const factor = style===5 ? .35 : .57
    u *= factor
    v *= factor
    w *= factor
  } else if (style===6) {
    u = dir*(.25+.27*ax)*t*loose
    v = -(.045+.95*ax)*t+.038*Math.sin(t*3.14)
    w = (.185-.29*ax+.066*wave)*t
  } else if (style===7) {
    const gather = Math.sin(t*Math.PI*.5)
    const curl = limit((t-.52)/.48)*4.34
    const radius = .139+.033*wave*(1-f)
    u = dir*((.54-ax)*gather+radius*Math.sin(curl))
    v = (6.84-y)*gather+radius*(1-Math.cos(curl))+.056*wave*Math.sin(3.14*t)
    w = (1.57-z)*gather+.056*wave*Math.sin(3.14*t)
  } else if (style===8 || (style===19 && upper)) {
    const drop = style===8 ? .67 : 1.06
    u = dir*((.43-.51*ax)*(1-(1-t)**3)+.055*wave*t+.045*sway*f)
    v = -.067*t-drop*loose*f*(.12+3*ax)
    w = .141*t+.048*wave*t+.076*sway*f
  } else if (style===9) {
    u = dx*.15*t
    v = -(.20+.34*ax+.077*wave)*t
    w = .165*Math.sin(t*2.6)+.066*t
  } else if (style===11) {
    if (upper) {
      u = dir*(.115-.27*ax)*t
      v = -(.074+2.91*ax*ax+.028*wave)*t
      w = (.057+.02*wave)*t
    } else {
      u = -.09*x*t
      v *= .82
    }
  } else if (style===12 || style===13) {
    const side = style===12 ? .042 : .235
    u = dir*(side+.038*wave)*t
    v = -(style===12 ? .145 : .39+.103*wave)*loose*t
    w = (.10+.07*wave)*t
  } else if (style===15) {
    u = -x*t*.91+.026*sway*t
    v = -(.51+.21*wave+.61*(y-6.32))*t
    w = (.19+.082*wave)*t
  } else if (style===16) {
    u = dir*((.305-ax)*t+.157*f)+.043*sway*t
    v = -(.58+.134*wave+.51*(y-6.2))*t
    w = (.22+.13*wave)*t+.09*Math.sin(t*3.14)
  } else if (style===17) {
    const braid = t*3.87*Math.PI+Math.floor(s.light*47)%3*2.094
    const radius = .113-.031*t
    const gather = limit(t*4.23)
    u = (-x+Math.sin(braid)*radius+.040*wave)*gather
    v = -(1.02+.068*wave)*t-(y-6.32)*gather
    w = .235*t+(1.31-z+.079*Math.sin(2*braid)+.042*Math.sin(phase))*gather
  } else if (style===18) {
    if (upper) {
      u *= 1.6
      v *= 1.26
      w *= 1.47
    } else {
      const bottom = 5.34+.52*ax+.42*ax*ax
      u = (-.69*x*f+.032*sway+.056*wave)*t
      v = -(y-bottom+.138*wave)*t
      w = (.1+(.245+.64*(1.31-z))*t+.089*wave)*t
    }
  } else if (style===19) {
    u = (-x*.94+.061*sway+.066*wave)*t
    v = -(y-5.13+.181*wave)*t
    w = (.41+.085*wave+.066*sway)*t
  }
  return out.set(u,v,w)
}

interface Layout {
  roots: Strand[]
  anchors: number[]
  steps: number
  offset: Float32Array
  index: ReturnType<typeof ribbonIndices>
}

function arrange(style: number, source: Strand[]): Layout {
  const steps = divisions[style]
  const roots = source.filter(s => uses(style,s))
  const offset = new Float32Array(roots.length*(steps+1)*3)
  const index = ribbonIndices(new Uint8Array(roots.length).fill(steps),2)
  let p=0
  const curve = new T.Vector3()
  const anchors = new Set<number>()
  for (const s of roots) {
    anchors.add(s.a).add(s.b).add(s.c)
    for (let i=0; i<=steps; i++) {
      path(curve,style,s,i/steps)
      offset[p++] = curve.x
      offset[p++] = curve.y
      offset[p++] = curve.z
    }
  }
  return {roots,anchors:[...anchors],steps,offset,index}
}

export class Whiskers {
  private mesh: T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>
  private seen = -1
  private type = -1
  private lastScale = 0
  private lastVertical = 0
  private attached = new Float32Array()
  private changed: Uint8Array
  readonly material = strandMaterial(.78)

  constructor(private skin: T.BufferGeometry, group: T.Group, private layout: (type: number) => Layout) {
    this.changed = new Uint8Array(skin.attributes.position.count)
    this.mesh = new T.Mesh(new T.BufferGeometry(),this.material)
    this.mesh.name = 'Beard'
    group.add(this.mesh)
  }

  static roots(skin: T.BufferGeometry) {
    const source = follicles(skin)
    const cache = new Map<number,Layout>()
    return (style: number) => {
      if (!cache.has(style)) cache.set(style,arrange(style,source))
      return cache.get(style)!
    }
  }

  update(style: number, scale: number, vertical: number, lift: number) {
    this.mesh.visible = style!==0
    if (!style) return
    this.mesh.position.y = lift
    const pos = this.skin.getAttribute('position') as T.BufferAttribute
    if (this.type===style && pos.version===this.seen) return
    const {roots,anchors,steps,offset,index} = this.layout(style)
    const fresh = this.type!==style
    if (fresh) {
      this.attached = new Float32Array(anchors.length*6)
      this.mesh.geometry.dispose()
      const geom = this.mesh.geometry = new T.BufferGeometry()
      const size = roots.length*(steps+1)*6
      for (const name of ['position','normal']) {
        geom.setAttribute(name,new T.BufferAttribute(new Float32Array(size),3))
      }
      geom.setAttribute('shade',new T.BufferAttribute(new Float32Array(size/3),1))
      geom.setIndex(new StrandIndex(index))
    }
    this.type = style
    this.seen = pos.version
    const n = this.skin.attributes.normal
    // A local change (for example to the lower jaw) only moves some roots.
    // Check each shared skin vertex once, including its surface normal.
    const all = fresh || scale!==this.lastScale || vertical!==this.lastVertical
    this.lastScale = scale
    this.lastVertical = vertical
    let at = 0, moved = false
    for (const vertex of anchors) {
      let dirty = all
      for (let i=vertex*3;i<vertex*3+3;i++) {
        const point = pos.array[i], normal = n.array[i]
        if (this.attached[at]!==point || this.attached[at+1]!==normal) dirty = true
        this.attached[at++] = point
        this.attached[at++] = normal
      }
      this.changed[vertex] = dirty ? 1 : 0
      if (dirty) moved = true
    }
    if (!moved) return
    const {position,normal,shade} = this.mesh.geometry.attributes
    const points = position.array, normals = normal.array
    let idx=0, j=0, first=points.length, end=0
    for (const s of roots) {
      const {a,b,c,u,v,w} = s
      if (!this.changed[a] && !this.changed[b] && !this.changed[c]) {
        j += (steps+1)*3
        idx += (steps+1)*6
        continue
      }
      first = Math.min(first,idx)
      const x = pos.getX(a)*u+pos.getX(b)*v+pos.getX(c)*w
      const y = pos.getY(a)*u+pos.getY(b)*v+pos.getY(c)*w
      const z = pos.getZ(a)*u+pos.getZ(b)*v+pos.getZ(c)*w
      const nx = n.getX(a)*u+n.getX(b)*v+n.getX(c)*w
      const ny = n.getY(a)*u+n.getY(b)*v+n.getY(c)*w
      const nz = n.getZ(a)*u+n.getZ(b)*v+n.getZ(c)*w
      for (let i=0; i<=steps; i++) {
        const t = i/steps
        const dx=offset[j++], dy=offset[j++], dz=offset[j++]
        const size = s.thickness*(style===4 ? .78 : steps>2 ? 1.79 : 1.26)*(1-.95*t*t*t)
        const cling = style===17 ? 1-limit(t*4.2) : 1-t*.65
        const lift = Math.max(0,-(nx*dx+ny*dy+nz*dz))*cling+.002
        const cx=x+scale*(dx+nx*lift), cy=y+vertical*(dy+ny*lift), cz=z+scale*(dz+nz*lift)
        const ax = size*(.26+.74*nz)
        const ay = size*(s.dx*.56+s.wave*.25)
        const az = -size*nx
        points[idx] = cx-ax
        points[idx+1] = cy-ay
        points[idx+2] = cz-az
        points[idx+3] = cx+ax
        points[idx+4] = cy+ay
        points[idx+5] = cz+az
        normals[idx] = normals[idx+3] = nx+s.wave*.23
        normals[idx+1] = normals[idx+4] = ny*(1-.72*t)+.13
        normals[idx+2] = normals[idx+5] = nz+.24*t
        if (fresh) {
          const value = s.light*(.44+.67*Math.sqrt(t))
          shade.setX(idx/3,value*.8)
          shade.setX(idx/3+1,value)
        }
        idx+=6
      }
      end = idx
    }
    for (const attribute of [position,normal]) {
      if (!fresh && attribute instanceof T.BufferAttribute) {
        // A culled beard may still have edits pending from earlier frames.
        const pending = attribute.updateRanges[0]
        if (pending) {
          const start = Math.min(first,pending.start)
          pending.count = Math.max(end,pending.start+pending.count)-start
          pending.start = start
        } else {
          attribute.addUpdateRange(first,end-first)
        }
      }
      attribute.needsUpdate = true
    }
  }
}
