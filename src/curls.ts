import * as T from 'three'
import { ribbonIndices, StrandIndex } from './strands'

// Seed coiled locks on the character's own scalp in the neutral pose.
export function curls(face: T.BufferGeometry) {
  const {position,normal} = face.attributes
  const faces = face.index!.array
  const verts: number[] = [], normals: number[] = [], shades: number[] = []
  const steps = 11
  let seed = 45887
  const rand = () => {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    return seed/4294967296
  }
  const tri = new T.Triangle()
  const base = new T.Vector3(), axis = base.clone(), p = base.clone(), dir = base.clone()
  const up = base.clone(), across = base.clone(), tangent = base.clone()
  const add = (x: T.Vector3, n: T.Vector3, shade: number) => {
    verts.push(x.x,x.y,x.z)
    normals.push(n.x,n.y,n.z)
    shades.push(shade)
  }
  for (let i=0; i<faces.length; i+=3) {
    const a=faces[i], b=faces[i+1], c=faces[i+2]
    if (position.getY(a)<6.68) continue
    tri.a.fromBufferAttribute(position,a)
    tri.b.fromBufferAttribute(position,b)
    tri.c.fromBufferAttribute(position,c)
    const count=Math.floor(tri.getArea()*960+rand())
    for (let j=0; j<count; j++) {
      const u=1-Math.sqrt(rand()), v=rand()*(1-u), w=1-u-v
      base.copy(tri.a).multiplyScalar(u).addScaledVector(tri.b,v).addScaledVector(tri.c,w)
      const {x,y,z}=base
      const hairline = 6.93+T.MathUtils.smoothstep(z,-.1,1.36)*1.16+.22*Math.abs(x)
      if (y<hairline || (Math.abs(x)>.684 && y<7.66 && z>.11)) continue
      axis.set(
        normal.getX(a)*u+normal.getX(b)*v+normal.getX(c)*w,
        normal.getY(a)*u+normal.getY(b)*v+normal.getY(c)*w,
        normal.getZ(a)*u+normal.getZ(b)*v+normal.getZ(c)*w
      ).normalize()
      if (axis.y<-.55) continue
      up.set(0,1,0)
      if(Math.abs(axis.y)>.91) up.set(1,0,0)
      across.crossVectors(up,axis).normalize()
      up.crossVectors(axis,across).normalize()
      const margin = T.MathUtils.smoothstep(y-hairline,0,.31)
      const length = (.048+.307*margin)*(.82+rand()*.25)
      const curl = (.014+rand()*.027)*(.37+.63*margin)
      const phase=rand()*Math.PI*2
      const turns=rand()*4+8.8
      const light=.42+rand()*.98
      for(let k=0; k<=steps; k++) {
        const t=k/steps, theta=t*turns+phase
        const co=Math.cos(theta), si=Math.sin(theta)
        p.copy(base).addScaledVector(axis,(.16+.83*t)*length)
          .addScaledVector(across,co*curl).addScaledVector(up,si*curl)
        dir.copy(axis).addScaledVector(across,co*.86).addScaledVector(up,si*.86).normalize()
        tangent.copy(across).multiplyScalar(co).addScaledVector(up,si)
        const thickness=(.018-.013*t)*(k===steps ? .18 : 1)
        const shade=(.24+.76*t)*light
        add(p.addScaledVector(tangent,-thickness),dir,shade)
        add(p.addScaledVector(tangent,thickness*2),dir,shade)
      }
    }
  }
  const g = new T.BufferGeometry()
  const count = verts.length/(6*(steps+1))
  g.setIndex(new StrandIndex(ribbonIndices(new Uint8Array(count).fill(steps),2,true)))
  g.setAttribute('position',new T.Float32BufferAttribute(verts,3))
  g.setAttribute('normal',new T.Float32BufferAttribute(normals,3))
  g.setAttribute('shade',new T.Float32BufferAttribute(shades,1))
  return g
}
