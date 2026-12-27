import * as T from 'three'
import { Whiskers } from './beard'
import { curls } from './curls'
import { groom } from './groom'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { exaggerate, extraKeys, headScale, legLift, neckLift, stature, unit, weight } from './sculpt'
import { DEFAULT, excess, finishes, shaved, type Figure, type Paint, type Key } from './types'

type Maps = Record<string, T.Texture>
type Surface = T.MeshStandardMaterial
interface Delta {
  key: Key
  amount: number
  index: Uint32Array
  offset: Float32Array
}

interface Section {
  name: string
  template: T.BufferGeometry
  deltas: Delta[]
  head: boolean
  body: boolean
  lower: boolean
}

const clamp = (x: number) => Math.min(1, Math.max(0, x))
const soft = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x))
export { headScale, legLift, neckLift, stature }
export const floor = -8.32
export const collarLine = (p: Figure) => floor + (6.22 - floor + legLift(p)) * stature(p)
export const eyeLine = (p: Figure) =>
  collarLine(p) + neckLift(p) * stature(p) + 1.32 * headScale(p)

function readSection(mesh: T.Mesh): Section {
  const source = mesh.geometry
  const template = new T.BufferGeometry()
  for (const [key, attr] of Object.entries(source.attributes)) {
    template.setAttribute(key, attr)
  }
  template.setIndex(source.index)
  const deltas: Delta[] = []
  // Each sculpt only touches a fraction of the vertices. Keep the non-zero data.
  for (const [name, i] of Object.entries(mesh.morphTargetDictionary ?? {})) {
    const arr = source.morphAttributes.position![i].array
    const index: number[] = []
    const offset: number[] = []
    for (let j = 0; j < arr.length; j += 3) {
      if (!arr[j] && !arr[j + 1] && !arr[j + 2]) continue
      index.push(j)
      offset.push(arr[j], arr[j + 1], arr[j + 2])
    }
    deltas.push({
      key: name.slice(0,-2) as Key,
      amount: name.endsWith('Lo') ? -1 : 1,
      index: new Uint32Array(index),
      offset: new Float32Array(offset)
    })
  }
  const name = mesh.name
  const body = /^(Skin|Arms|Jersey|Binding)$/.test(name)
  const lower = /^(Shoes|Trousers)$/.test(name)
  return { name, template, deltas, head: !body && !lower, body, lower }
}

export async function loadFigure(base = './models/') {
  const loader = new T.TextureLoader()
  const names = ['skin','Eyes','Trousers',
    'Brows','Lashes','Shoes', ...[0,1,2,3,4,6,7,8,9].map(i => 'Hair'+i)]
  const maps: Maps = {}
  const [data] = await Promise.all([
    new GLTFLoader().loadAsync(base + 'fighter.glb'),
    ...names.map(async name => {
      const map = await loader.loadAsync(base + name + '.webp')
      map.colorSpace = T.SRGBColorSpace
      map.flipY = false
      map.anisotropy = 4
      maps[name] = map
    })
  ])
  const parts: Section[] = []
  data.scene.traverse(node => {
    if (node instanceof T.Mesh) parts.push(readSection(node))
  })
  const skin = parts.find(s => s.name === 'Skin')!.template
  const beard = Whiskers.roots(skin)
  const locks = curls(skin)
  parts.push({ name:'Coils', template:locks, deltas:[], body:false, head:true, lower:false })
  for (const i of [11,12,13,14,15,16,17,18,19]) {
    parts.push({ name:'Locks'+i, template:groom(i), deltas:[], body:false, head:true, lower:false })
  }
  return () => new Character(parts, maps, beard)
}

// Recalculate smooth normals across UV seams after the local sculpt has changed.
function normals(g: T.BufferGeometry, shared: Float32Array) {
  const v = g.getAttribute('position').array
  const n = g.getAttribute('normal')
  const weld = g.getAttribute('_weld')?.array
  const t = g.index!.array
  shared.fill(0)
  for (let i = 0; i < t.length; i += 3) {
    const a = t[i], b = t[i+1], c = t[i+2]
    const ai = a*3, bi = b*3, ci = c*3
    const x = v[bi]-v[ai], y = v[bi+1]-v[ai+1], z = v[bi+2]-v[ai+2]
    const u = v[ci]-v[ai], q = v[ci+1]-v[ai+1], w = v[ci+2]-v[ai+2]
    const nx = y*w-z*q, ny = z*u-x*w, nz = x*q-y*u
    const p = weld ? weld[a]*3 : ai
    const qn = weld ? weld[b]*3 : bi
    const r = weld ? weld[c]*3 : ci
    shared[p] += nx
    shared[p+1] += ny
    shared[p+2] += nz
    shared[qn] += nx
    shared[qn+1] += ny
    shared[qn+2] += nz
    shared[r] += nx
    shared[r+1] += ny
    shared[r+2] += nz
  }
  for (let i = 0; i < n.count; i++) {
    const k = (weld ? weld[i] : i)*3
    const x = shared[k], y = shared[k+1], z = shared[k+2]
    const len = Math.sqrt(x*x+y*y+z*z) || 1
    n.array[i*3] = x/len
    n.array[i*3+1] = y/len
    n.array[i*3+2] = z/len
  }
  n.needsUpdate = true
}

function textile(color: number) {
  const mat = new T.MeshStandardMaterial({color, roughness:.795, side:T.DoubleSide})
  mat.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute vec3 rest;\nvarying vec3 vCloth;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nvCloth = rest;')
    shader.fragmentShader = 'varying vec3 vCloth;\n' + shader.fragmentShader.replace(
      '#include <color_fragment>',
      '#include <color_fragment>\n' +
      'vec2 weave = vec2((vCloth.x+vCloth.z*0.5)*195., vCloth.y*245.);\n' +
      'float thread = sin(weave.x)*cos(weave.y);\n' +
      'float aa = 1.-smoothstep(1.8,4.0,max(fwidth(weave.x),fwidth(weave.y)));\n' +
      'vec2 cloth = vec2(abs(vCloth.x),vCloth.y);\n' +
      'float shoulder = abs(cloth.x + (cloth.y-5.90)*1.66-.48)*.51;\n' +
      'float side = cloth.x-1.08-.17*smoothstep(2.6,4.1,cloth.y);\n' +
      'float edge = mix(1.,abs(side),1.-smoothstep(4.12,4.25,cloth.y));\n' +
      'float seam = min(min(shoulder,edge),abs(cloth.y-1.13));\n' +
      'float width = max(.002,.62*fwidth(seam));\n' +
      'float ridge = 1.-smoothstep(.008,.011+width,abs(seam-.018));\n' +
      'float crease = 1.-smoothstep(.004,.009+width,seam);\n' +
      'float panel = smoothstep(-.01,.01,side)*(1.-smoothstep(4.06,4.24,cloth.y));\n' +
      'diffuseColor.rgb *= (1.+.21*thread*aa+.14*ridge-.28*crease-.16*panel);\n')
  }
  return mat
}

function fibers(map: T.Texture, name: string) {
  const isBrows = name === 'Brows'
  const isLash = name === 'Lashes'
  const gains: Record<string,number> = {Hair0:8.9,Hair1:12,Hair2:10,Hair3:8.8,Hair4:5.9,Hair6:7,Hair7:12,Hair8:1.28,Hair9:12}
  const gain = gains[name] ?? 4.5
  const mat = new T.MeshStandardMaterial({
    map, color: 0xffffff, roughness:.72, side:T.DoubleSide,
    alphaTest: isBrows || isLash ? .045 : .23,
    transparent:true, depthWrite:!isBrows && !isLash,
    opacity: isBrows ? .78 : isLash ? .68 : 1
  })
  mat.forceSinglePass = true
  mat.onBeforeCompile = shader => {
    shader.uniforms.fiberGain = {value:gain}
    shader.fragmentShader = 'uniform float fiberGain;\n'+shader.fragmentShader.replace('#include <map_fragment>',
      'vec4 hairTex = texture2D(map, vMapUv);\n' +
      'float pigment = dot(hairTex.rgb,vec3(.30,.58,.12));\n' +
      'diffuseColor.rgb *= clamp(.047+fiberGain*pow(pigment,.68),.035,2.55);\n' +
      'diffuseColor.a *= hairTex.a;\n')
  }
  return mat
}

function materials(maps: Maps) {
  const skin = new T.MeshStandardMaterial({
    map:maps.skin,
    roughness:.64
  })
  const roots = {
    hairShade:{value:new T.Color()},
    beardShade:{value:new T.Color()},
    scalp:{value:new T.Vector2()}
  }
  skin.userData.roots = roots
  skin.onBeforeCompile = shader => {
    Object.assign(shader.uniforms,roots)
    shader.vertexShader = 'attribute vec3 rest;\nvarying vec3 vRest;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nvRest = rest;')
    shader.fragmentShader = 'varying vec3 vRest;\nuniform vec2 scalp;\nuniform vec3 hairShade;\nuniform vec3 beardShade;\n'+
      shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 cell = floor(vMapUv*3670.);
        float grain = fract(52.982*fract(dot(cell, vec2(.06711056,.00583715))));
        diffuseColor.rgb *= vec3(1.61,2.79,3.81)*(1.+.085*(grain-.5));

        // Shade the roots on the underlying scalp, including gaps between cards at the temples.
        float x = abs(vRest.x), y = vRest.y, z = vRest.z;
        float edge = 6.99+1.24*smoothstep(.1,1.37,z)+.12*x;
        edge -= .25*smoothstep(.42,.69,x)*(1.-smoothstep(.91,1.19,z));
        float ears = smoothstep(.65,.75,x)*(1.-smoothstep(7.56,7.82,y));
        float hairline = smoothstep(-.046,.052,y-edge+.047*(grain-.5))*(1.-ears)*scalp.x;
        float beardLine = 6.60+.75*pow(clamp((x-.158)/.51,0.,1.),1.58);
        float stubble = smoothstep(-.063,.081,beardLine-y+.057*(grain-.5));
        stubble *= smoothstep(.53,.68,z)*(1.-smoothstep(.664,.711,x))*smoothstep(6.23,6.41,y)*scalp.y;
        float shade = max(hairline,stubble*.69);
        vec3 fiberShade = hairline>stubble ? hairShade : beardShade;
        diffuseColor.rgb = mix(diffuseColor.rgb,fiberShade*(.42+.52*grain),shade);
      `).replace('#include <emissivemap_fragment>',`
        #include <emissivemap_fragment>
        totalEmissiveRadiance *= 1.-shade;
      `)
  }
  const eyes = new T.MeshStandardMaterial({map:maps.Eyes,roughness:.23,alphaTest:.45})
  eyes.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',
      'vec2 iris = vMapUv - (vMapUv.x>.5?vec2(.706,.303):vec2(.293,.71));\n' +
      'outgoingLight += vec3(1.85)*(1.-smoothstep(.009,.019,length(iris+vec2(.04,.038))));\n' +
      'outgoingLight += vec3(.75)*(1.-smoothstep(.004,.01,length(iris-vec2(.043,-.026))));\n' +
      '#include <opaque_fragment>\n')
  }
  const surfaces: Record<string,Surface> = {
    Skin:skin, Arms:skin,
    Coils:new T.MeshStandardMaterial({vertexColors:true,roughness:.92,side:T.DoubleSide}),
    Eyes:eyes,
    Jersey:textile(0x374355),
    Binding:textile(0x263142),
    Trousers:new T.MeshStandardMaterial({map:maps.Trousers, color:0xb2c0d0, roughness:.86, side:T.DoubleSide}),
    Shoes:new T.MeshStandardMaterial({map:maps.Shoes,color:0xbfc3cc,roughness:.72,side:T.DoubleSide})
  }
  for (const name of Object.keys(maps)) {
    if (/^(Hair|Lashes|Brows)/.test(name)) surfaces[name] = fibers(maps[name],name)
  }
  surfaces.Coils.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal *= faceDirection;')
  }
  surfaces.Trousers.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>',
      'vec3 wool = texture2D(map,vMapUv).rgb;\n' +
      'float thread = clamp(dot(wool,vec3(5.,10.,4.)),.14,2.08);\n' +
      'diffuseColor.rgb *= thread;\n')
  }
  return surfaces
}

function finish(material: Surface, p: Figure, key: Paint, roughness: number) {
  const [metal,glow] = finishes[key]
  const amount = clamp(p[metal]/100)
  const extra = excess(p[metal])
  material.color.setHex(p[key])
  material.metalness = amount
  const matte = extra<0 ? T.MathUtils.lerp(roughness,1,-extra) : roughness
  material.roughness = T.MathUtils.lerp(matte,.16-.134*Math.max(0,extra),amount)
  material.envMapIntensity = .055+amount*.96+(extra>0 ? extra*1.38 : extra*.055)
  material.emissive.copy(material.color)
  const high = Math.max(material.color.r,material.color.g,material.color.b)
  if (high<.002) material.emissive.setRGB(.5,.5,.5)
  else material.emissive.multiplyScalar(.86/Math.max(.045,high))
  material.emissiveIntensity = (p[glow]/100)**2.06*3.6
}

class Piece {
  mesh: T.Mesh
  private work?: Float32Array
  private previous?: Figure
  private extras: Key[]

  constructor(private section: Section, mat: Surface) {
    this.extras = extraKeys(section.name)
    const geom = new T.BufferGeometry()
    // Hidden hairstyles keep sharing the template until first selected.
    for (const [name,attr] of Object.entries(section.template.attributes)) {
      geom.setAttribute(name,attr)
    }
    geom.setIndex(section.template.index)
    if (section.body) {
      geom.setAttribute('rest',section.template.getAttribute('position'))
    }
    this.mesh = new T.Mesh(geom, mat)
    this.mesh.name = section.name
    this.mesh.castShadow = !/^(Brows|Lashes|Eyes)$/.test(section.name)
    if (section.name.startsWith('Hair')) {
      // Let the opaque core occlude the back cards before blending fine flyaway hairs.
      const solid = mat.clone()
      solid.onBeforeCompile = mat.onBeforeCompile
      solid.transparent = false
      solid.alphaTest = .56
      mat.alphaTest = .065
      mat.depthWrite = false
      const inner = new T.Mesh(geom,solid)
      inner.onBeforeRender = () => {
        solid.color.copy(mat.color)
        solid.metalness = mat.metalness
        solid.roughness = mat.roughness
        solid.envMapIntensity = mat.envMapIntensity
        solid.emissive.copy(mat.emissive)
        solid.emissiveIntensity = mat.emissiveIntensity
      }
      inner.frustumCulled = false
      this.mesh.add(inner)
    }
    this.mesh.receiveShadow = !/^(Hair|Brows|Lashes)/.test(section.name)
    this.mesh.frustumCulled = false
  }

  update(p: Figure) {
    const { name, head, body, lower, template, deltas } = this.section
    const cap = [12,13,14,16,17,18,19].includes(p.hair) ? 7 : p.hair===15 ? 1 : p.hair
    if (name==='Coils') this.mesh.visible = p.hair===5
    if (name.startsWith('Hair')) this.mesh.visible = name==='Hair'+cap
    if (name.startsWith('Locks')) this.mesh.visible = name==='Locks'+p.hair
    if (!this.mesh.visible) return
    // Lengthening the legs translates everything above the hips rigidly.
    // Hair and facial accessories follow the neck in the same way.
    if (!lower) this.mesh.position.y = legLift(p)+(head ? neckLift(p) : 0)
    const prev = this.previous
    if (prev && (!lower || prev.legs===p.legs) &&
      (lower || (prev.headSize===p.headSize && (head || prev.neck===p.neck) && prev.faceWidth===p.faceWidth && prev.height===p.height)) &&
      !deltas.some(d => p[d.key] !== prev[d.key]) &&
      !this.extras.some(k => excess(p[k])!==excess(prev[k]))) return
    this.previous = {...p}
    const geom = this.mesh.geometry
    if (!prev) {
      geom.setAttribute('position',template.getAttribute('position').clone())
      if (!template.hasAttribute('color')) {
        geom.setAttribute('normal',template.getAttribute('normal').clone())
        this.work = new Float32Array(geom.attributes.position.count*3)
      }
    }
    const pos = geom.getAttribute('position')
    const v = pos.array
    const base = template.getAttribute('position').array
    v.set(base)
    for (const {key, amount, index, offset} of deltas) {
      const w = weight(key,p[key])*amount
      if (w <= 0) continue
      for (let i = 0; i < index.length; i++) {
        const k = index[i]
        v[k] += w*offset[i*3]
        v[k+1] += w*offset[i*3+1]
        v[k+2] += w*offset[i*3+2]
      }
    }
    if (this.extras.some(k => excess(p[k])!==0)) exaggerate(name,p,base,v)
    const neck = head ? 0 : neckLift(p), lift = lower ? legLift(p) : 0
    const extension = neck>0 ? Math.max(0,neck-.43) : 0
    const scale = headScale(p)-1, vertical = headScale(p)/stature(p)-1
    const wide = unit(p.faceWidth)*.183+excess(p.faceWidth)*.38
    for (let i = 0; i < v.length; i += 3) {
      const y = base[i+1]
      if (lower) {
        v[i+1] += clamp((y+7.48)/7.35)*lift
        continue
      }
      if (body && y<=5.72) continue
      const mask = head ? 1 : body ? soft((y-5.72)/.68)*soft((1.4-Math.abs(base[i]))/.67) : 0
      const collar = head && y < 6.43 ? soft((y-5.47)/.96) : 1
      const face = mask*collar*(1-.48*soft((y-7.94)/.7))
      v[i] *= (1+scale*mask*collar)*(1+wide*face)
      const length = head ? extension : body ? extension*soft((y-6.15)/.32) : 0
      v[i+1] += ((v[i+1]-6.22)*vertical+neck-extension)*mask + length
      v[i+2] += (v[i+2]-.28)*scale*mask*collar
    }
    pos.needsUpdate = true
    if (this.work) normals(geom,this.work)
  }
}

export class Character {
  readonly root = new T.Group()
  private pieces: Piece[]
  private mats: Record<string, Surface>
  state: Figure = { ...DEFAULT }

  private beard: Whiskers
  constructor(sections: Section[], maps: Maps, beard: ReturnType<typeof Whiskers.roots>) {
    this.mats = materials(maps)
    this.pieces = sections.map(s => new Piece(s,this.mats[s.name] ?? this.mats.Coils))
    for (const piece of this.pieces) this.root.add(piece.mesh)
    const face = this.pieces.find(o => o.mesh.name === 'Skin')!.mesh
    this.beard = new Whiskers(face.geometry,this.root,beard)
    this.apply(DEFAULT)
  }

  reflect(map: T.Texture) {
    this.root.traverse(mesh => {
      if (mesh instanceof T.Mesh && mesh.material instanceof T.MeshStandardMaterial) {
        mesh.material.envMap = map
        if (/Brows|Eyes|Lashes|Shoes/.test(mesh.name)) mesh.material.envMapIntensity = .06
      }
    })
  }

  apply(p: Figure) {
    this.state = {...p}
    const gloss = clamp(p.gloss/100), more = excess(p.gloss)
    finish(this.mats.Skin,p,'skin',.89-.615*gloss-more*(more<0 ? .11 : .25))
    finish(this.mats.Jersey,p,'shirt',.79)
    finish(this.mats.Binding,p,'shirt',.73)
    this.mats.Binding.color.multiplyScalar(.63)
    finish(this.mats.Trousers,p,'pants',.86)
    for (const [k,mat] of Object.entries(this.mats)) {
      if (k.startsWith('Hair') || k==='Coils') finish(mat,p,'hairColor',k==='Coils' ? .84 : .70)
    }
    const dye = this.mats.Coils.color
    const roots = this.mats.Skin.userData.roots
    roots.hairShade.value.copy(dye)
    finish(this.beard.material,p,'beardColor',.78)
    roots.beardShade.value.copy(this.beard.material.color)
    roots.scalp.value.set(p.hair===shaved || p.hair===11 ? 0 : 1, p.beard===4 ? .49 : [3,18].includes(p.beard) ? 1 : 0)
    this.mats.Brows.color.setHex(0x231712).lerp(dye,.14)
    this.mats.Lashes.color.setHex(0x241814)
    for (const piece of this.pieces) piece.update(p)
    this.beard.update(p.beard,headScale(p),headScale(p)/stature(p),legLift(p))
    this.root.scale.set(1,stature(p),1)
    this.root.position.y = floor*(1-stature(p))
  }
}
