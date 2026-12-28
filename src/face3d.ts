import * as T from 'three'
import { DEFAULT, keys, shapeKeys, styles, beards, shaved, type Choice, type Figure, type CameraView } from './types'
import { Character, loadFigure, floor, collarLine, eyeLine, headScale } from './figure'
import { StrandIndex } from './strands'
import { backdrop, lights, Radiance } from './lighting'
import { angles, height, width, type Angle, type Photo, type Sight } from './vision'

function contactShadow() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const c = canvas.getContext('2d')!
  function patch(x:number, y:number, w:number, d:number, alpha:number) {
    c.save()
    c.translate(x,y)
    c.scale(w,d)
    const gradient = c.createRadialGradient(0,0,.07,0,0,1)
    gradient.addColorStop(0,'rgba(14,12,12,'+alpha+')')
    gradient.addColorStop(.48,'rgba(18,17,19,'+alpha*.6+')')
    gradient.addColorStop(1,'rgba(21,18,16,0)')
    c.fillStyle = gradient
    c.fillRect(-1,-1,2,2)
    c.restore()
  }
  patch(128,120,128,112,.52)
  for (const x of [87,169]) {
    patch(x,131,43,89,.62)
    patch(x,135,23,70,.9)
  }
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  const plane = new T.Mesh(new T.PlaneGeometry(8,6),
    new T.MeshBasicMaterial({ map:tex,transparent:true,depthWrite:false }))
  // Give the ground patch a little depth in an otherwise straight-on elevation.
  plane.rotation.x = -Math.PI*.5+.19
  plane.position.set(0,-8.25,-5)
  return plane
}

const emitsLight = (p: Figure) =>
  (p.hair!==shaved && p.hairGlow>0) || (p.beard!==0 && p.beardGlow>0) ||
  p.skinGlow+p.shirtGlow+p.pantsGlow>0

const tall = (hair: number) => [11,13,14,15,17,19].includes(hair)
const wide = (hair: number) => hair===12 || hair===15 || hair===18

const normalFrame = () => ({
  height:24.32, width:8.54, crown:3.86, legs:12.82, hips:5.2, head:1, face:2.7
})

// Paint, glow and other material changes leave the vertex buffer intact.
// Reuse its measured extent even when another part of the body is sculpted.
const extents = new WeakMap<T.BufferAttribute,{version:number,top:number,bottom:number,diameter:number,sphere:T.Sphere}>()
function extent(pos: T.BufferAttribute) {
  const saved = extents.get(pos)
  if (saved?.version===pos.version) return saved
  const v = pos.array
  let top = -Infinity, bottom = Infinity, r2 = 0
  for (let i=0;i<v.length;i+=3) {
    top = Math.max(top,v[i+1])
    bottom = Math.min(bottom,v[i+1])
    r2 = Math.max(r2,v[i]*v[i]+v[i+2]*v[i+2])
  }
  const sphere = new T.Sphere(new T.Vector3(0,(top+bottom)/2,0),Math.sqrt(r2+((top-bottom)/2)**2))
  const result = {version:pos.version,top,bottom,diameter:2*Math.sqrt(r2),sphere}
  extents.set(pos,result)
  return result
}

// Refit after sculpting. Three tests this bound independently for the
// viewer and the light, so offscreen parts can still cast visible shadows.
function prepareView(person: Character, distant = false, crop?: T.OrthographicCamera) {
  const scale = person.root.scale.y
  const offset = person.root.position.y
  for (const part of person.root.children) {
    if (!part.visible || !(part instanceof T.Mesh)) continue
    const g = part.geometry
    const bounds = extent(g.attributes.position)
    g.boundingSphere = bounds.sphere
    if (!(g.index instanceof StrandIndex)) continue
    // A long beard's sphere can overlap a leg crop even when every strand
    // is outside it. Y is exact because the turntable only rotates about Y.
    if (crop && !part.castShadow) {
      const y = offset+part.position.y*scale-crop.position.y
      if (y+bounds.bottom*scale>crop.top || y+bounds.top*scale<crop.bottom) {
        g.setDrawRange(0,0)
        continue
      }
    }
    g.index.select(g,distant)
  }
}

// Fit unusually large sculpts as one group. All panes still share exactly
// the same units per pixel. Archived frames also share a single camera.
function includeFigure(bounds: ReturnType<typeof normalFrame>, person: Character) {
  const p = person.state
  if (!shapeKeys.some(k => p[k]<0 || p[k]>100)) return
  const scale = person.root.scale.y, offset = person.root.position.y
  let top = floor
  for (const obj of person.root.children) {
    if (!obj.visible || !(obj instanceof T.Mesh)) continue
    const size = extent(obj.geometry.attributes.position)
    const width = size.diameter+.58
    const y = (size.top+obj.position.y)*scale+offset
    top = Math.max(top,y)
    bounds.width = Math.max(bounds.width,width)
    if (obj.name==='Trousers') {
      bounds.legs = Math.max(bounds.legs,y-floor+1.12)
      bounds.hips = Math.max(bounds.hips,width)
    }
    if (obj.name==='Skin') bounds.face = Math.max(bounds.face,size.diameter-.42)
  }
  bounds.height = Math.max(bounds.height,top-floor+1.15)
  bounds.crown = Math.max(bounds.crown,top-collarLine(p)+.38)
  bounds.head = Math.max(bounds.head,headScale(p)/1.235)
}

export interface CameraPose {
  mode: CameraView
  rotation: number
  pan: number
  zoom: number
  focus?: Choice
}

export class Portraits {
  onGesture?: () => void
  private renderer: T.WebGLRenderer
  private scene = new T.Scene()
  private camera = new T.PerspectiveCamera(25,1,.1,95)
  private comparison = new T.OrthographicCamera(-1,1,1,-1,.1,95)
  private people: Character[]
  private shadow = contactShadow()
  private room: ReturnType<typeof backdrop>
  private radiance?: Radiance
  private photoTarget = new T.WebGLRenderTarget(width,height,{depthBuffer:true})
  private bounds = normalFrame()
  private referenceBounds = normalFrame()
  private rotation = 0
  private zoom = 1
  private pan = 0
  private focus?: Choice
  private mode: CameraView = 'upper'
  private count = 1
  private pending?: { current: Figure, target?: Figure }
  private dirty = 3
  private frame = 0
  private width = 0
  private height = 0
  private cssWidth = 0
  private cssHeight = 0
  private shadowView?: { avatar: Character, pose: Figure, rotation: number, distant: boolean }
  private fingers = new Map<number, {x:number,y:number}>()
  private observer: ResizeObserver

  static async create(canvas: HTMLCanvasElement) {
    const [create, hall] = await Promise.all([
      loadFigure(), new T.TextureLoader().loadAsync('./models/hall.webp')
    ])
    return new Portraits(canvas,create,hall)
  }

  private constructor(readonly canvas: HTMLCanvasElement, private make: () => Character, hall: T.Texture) {
    this.renderer = new T.WebGLRenderer({
      canvas, antialias:true, preserveDrawingBuffer:true, powerPreference:'high-performance'
    })
    this.renderer.setScissorTest(true)
    this.renderer.setClearColor(0,0)
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = T.PCFSoftShadowMap
    this.renderer.toneMapping = T.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1
    this.room = backdrop(hall)
    this.people = [make(),make()]
    this.scene.add(...this.people.map(m => m.root),this.shadow,this.room)
    lights(this.scene,this.renderer)
    this.people.forEach(person => person.reflect(this.scene.environment!))
    this.photoTarget.texture.colorSpace = T.SRGBColorSpace
    if (this.renderer.extensions.has('EXT_color_buffer_float')) this.radiance = new Radiance()
    this.observer = new ResizeObserver(() => {
      this.cssWidth = 0
      this.draw()
    })
    this.observer.observe(canvas)
    canvas.addEventListener('webglcontextrestored', () => {
      this.shadowView = undefined
      this.draw()
    })
    this.gestures()
  }

  private gestures() {
    const el = this.canvas
    const span = () => {
      const [a,b] = Array.from(this.fingers.values())
      return Math.hypot(a.x-b.x,a.y-b.y)
    }
    el.addEventListener('pointerdown', e => {
      if (e.button!==0 || this.fingers.size===2) return
      el.setPointerCapture(e.pointerId)
      this.fingers.set(e.pointerId,{x:e.clientX,y:e.clientY})
    })
    const release = (e: PointerEvent) => this.fingers.delete(e.pointerId)
    el.addEventListener('lostpointercapture',release)
    el.addEventListener('pointercancel',release)
    el.addEventListener('pointerup',release)
    el.addEventListener('pointermove',e => {
      const last = this.fingers.get(e.pointerId)
      if (!last) return
      const pinch = this.fingers.size===2
      const distance = pinch ? span() : 0
      this.fingers.set(e.pointerId,{x:e.clientX,y:e.clientY})
      if (pinch) {
        const [a,b] = Array.from(this.fingers.values())
        this.magnify(span()/Math.max(1,distance),(a.y+b.y)*.5)
      } else {
        this.rotation += (e.clientX-last.x)*5.1*this.count/el.clientWidth
        this.pan += (e.clientY-last.y)/el.clientHeight/this.zoom
        this.keepInView()
        this.draw()
        this.onGesture?.()
      }
    })
    el.addEventListener('wheel',e => {
      e.preventDefault()
      this.magnify(Math.exp(-.0012*e.deltaY*(e.deltaMode ? 16 : 1)),e.clientY)
    },{passive:false})
  }

  private keepInView() {
    const low = {legs:-.45,full:-.43,upper:-.70,face:-.58,profile:-.58}
    const high = {legs:.64,full:.43,upper:.39,face:.55,profile:.55}
    this.pan = T.MathUtils.clamp(this.pan,low[this.mode],high[this.mode])
  }

  private magnify(factor: number, y: number) {
    const box = this.canvas.getBoundingClientRect()
    const anchor = .5-(y-box.top)/box.height
    const previous = this.zoom
    this.zoom = T.MathUtils.clamp(previous*factor,.62,this.mode==='full' ? 5.2 : 3.25)
    this.pan += anchor*(1/previous-1/this.zoom)
    this.keepInView()
    this.draw()
    this.onGesture?.()
  }

  private third() {
    if (!this.people[2]) {
      const third = this.make()
      third.reflect(this.scene.environment!)
      this.people.push(third)
      this.scene.add(third.root)
    }
    return this.people[2]
  }

  show(current: Figure, target?: Figure) {
    this.pending = undefined
    this.cssWidth = 0
    this.count = target ? 2 : 1
    this.people[0].apply(current)
    this.referenceBounds = normalFrame()
    if (target) {
      this.people[1].apply(target)
      includeFigure(this.referenceBounds,this.people[1])
    }
    this.bounds = {...this.referenceBounds}
    includeFigure(this.bounds,this.people[0])
    this.draw()
  }

  compare(mine: Figure, final: Figure, theirs: Figure, earlier: Figure[] = []) {
    this.pending = undefined
    this.cssWidth = 0
    const size = 192
    this.count = 1
    this.mode = 'upper'
    this.rotation = this.pan = 0
    this.zoom = 1
    this.renderer.setSize(size,size,false)
    this.bounds = normalFrame()
    const photos = [...earlier,final].map(frame => {
      this.people[0].apply(frame)
      includeFigure(this.bounds,this.people[0])
      this.render(0,0,size,size,'snapshot')
      return this.canvas.toDataURL('image/webp',.94)
    })
    this.width = 0
    this.count = 3
    this.people[0].apply(mine)
    this.people[1].apply(final)
    this.third().apply(theirs)
    includeFigure(this.bounds,this.people[0])
    includeFigure(this.bounds,this.people[2])
    this.view('full')
    return photos
  }

  review(frame: Figure) {
    this.people[1].apply(frame)
    this.draw(2)
  }

  change(p: Figure, target?: Figure) {
    // Resolve every input in the match immediately. Only sculpt the last
    // visible state when several local and remote edits share one paint.
    this.pending = {current:p,target}
    this.draw(0)
  }

  private sculpt(p: Figure, target?: Figure) {
    let dirty = 0
    if (keys.some(k => this.people[0].state[k]!==p[k])) {
      this.people[0].apply(p)
      dirty |= 1
    }
    if (target && keys.some(k => this.people[1].state[k]!==target[k])) {
      this.people[1].apply(target)
      this.referenceBounds = normalFrame()
      includeFigure(this.referenceBounds,this.people[1])
      dirty |= 2
    }
    if (!dirty) return
    const before = this.bounds, next = {...this.referenceBounds}
    includeFigure(next,this.people[0])
    this.bounds = next
    // Only redraw the other pane if the active lens also needs to move.
    // A taller hairstyle affects an upper-body crop, for example, but
    // doesn't change the scale of a legs-only view.
    this.dirty |= this.lensChanged(before,next) ? 3 : dirty
  }

  private lensChanged(before: ReturnType<typeof normalFrame>, next: ReturnType<typeof normalFrame>) {
    switch (this.mode) {
      case 'full': return before.height!==next.height || before.width!==next.width
      case 'legs': return before.legs!==next.legs || before.hips!==next.hips
      case 'upper': return before.crown!==next.crown || before.width!==next.width
      default: return before.head!==next.head || (!this.focus && before.face!==next.face)
    }
  }

  view(mode: CameraView, rotation = mode==='profile' ? Math.PI/2 : 0, focus?: Choice) {
    this.focus = focus
    this.mode = mode
    this.rotation = rotation
    this.zoom = 1
    this.pan = 0
    this.draw()
  }

  pose(): CameraPose {
    const {mode,rotation,pan,zoom,focus} = this
    return {mode,rotation,pan,zoom,focus}
  }

  follow(camera: CameraPose) {
    const {mode,rotation,pan,zoom,focus} = camera
    if (mode===this.mode && rotation===this.rotation && pan===this.pan &&
      zoom===this.zoom && focus===this.focus) return
    this.mode = mode
    this.rotation = rotation
    this.pan = pan
    this.zoom = zoom
    this.focus = focus
    this.draw()
  }

  private draw(which = 7) {
    this.dirty |= which
    if (this.frame) return
    this.frame = requestAnimationFrame(() => {
      this.frame = 0
      if (this.pending) {
        this.sculpt(this.pending.current,this.pending.target)
        this.pending = undefined
      }
      if (!this.dirty) return
      if (!this.cssWidth) {
        this.cssWidth = this.canvas.clientWidth
        this.cssHeight = this.canvas.clientHeight
      }
      const density = Math.min(2,devicePixelRatio,2048/this.cssWidth)
      const w = Math.round(this.cssWidth*density)
      const h = Math.round(this.cssHeight*density)
      if (!w || !h) return
      if (w !== this.width || h !== this.height) {
        this.width = w
        this.height = h
        this.renderer.setSize(w,h,false)
        this.dirty = 7
      }
      for (let i = 0; i < this.count; i++) {
        if (!(this.dirty & (1<<i))) continue
        const start = Math.floor(i*w/this.count)
        const end = Math.floor((i+1)*w/this.count)
        this.render(i,start,end-start,h)
      }
      this.dirty = 0
    })
  }

  private frameCamera(x: number, y: number, distance: number, aspect: number, span: number) {
    this.camera.position.set(x,y,distance)
    this.camera.aspect = aspect
    this.camera.fov = 2*Math.atan(span/(2*distance))*180/Math.PI
    this.camera.updateProjectionMatrix()
  }

  // All comparison panes use one world scale, even when the backing buffer
  // divides into unequal pixel widths. If an extreme shape needs a wider
  // lens, the reference and edited character always zoom out together.
  private comparisonCamera(p: Figure, w: number, h: number) {
    const aspect = Math.floor(this.width/this.count)/h
    const pad = Math.min(.125,(this.count===2 ? 61 : 44)/this.cssHeight)
    const face = this.mode==='face' || this.mode==='profile'
    const size = this.bounds
    let span: number, center: number
    if (this.mode==='full') {
      span = Math.max(size.height,9.2/aspect,size.width/aspect)
      center = floor+span*.5-.74
      if (this.count===3) center -= (span-size.height)*.32
    } else if (this.mode==='legs') {
      span = Math.max(size.legs,size.hips/aspect)
      center = floor+span*.5-.75
    } else if (this.mode==='upper') {
      span = Math.max(7.46+size.crown,size.width/aspect)
      center = collarLine(p)+size.crown-span*.5
    } else if (this.focus==='hair') {
      span = Math.max(5.36,3.72/aspect)*size.head
      center = eyeLine(p)+.39
    } else if (this.focus==='beard') {
      span = Math.max(4.08,2.64/aspect)*size.head
      center = eyeLine(p)-1.21*size.head
    } else {
      span = Math.max(3.65*size.head,size.face/aspect)
      center = eyeLine(p)-.18
    }
    span /= 1-pad
    const half = span/(2*this.zoom)
    const cam = this.comparison
    cam.top = half
    cam.bottom = -half
    cam.right = half*w/h
    cam.left = -cam.right
    const horizontal = face ? (this.focus==='hair' ? .3 : .62)*Math.sin(this.rotation) : 0
    cam.position.set(horizontal,center+span*(pad*.5+this.pan),32)
    cam.updateProjectionMatrix()
    return cam
  }

  private singleCamera(p: Figure, aspect: number, thumbnail?: Choice | 'snapshot') {
    let span = Math.max(4.65,3.75/aspect)
    let center = eyeLine(p)-.59
    if (thumbnail==='snapshot') {
      const scale = Math.max(1,headScale(p)/1.235)
      this.frameCamera(0,eyeLine(p)-1.25*scale,24,aspect,7.1*scale)
      return this.camera
    }
    if (thumbnail==='beard') {
      const long = p.beard>=15
      span = p.beard>=18 ? 3.39 : long ? 2.94 : 2.02
      center = eyeLine(p)-(p.beard>=18 ? 1.51 : long ? 1.34 : .92)
    } else if (thumbnail) {
      const crown = (tall(p.hair) ? 2.4 : p.hair===16 ? 1.68 : 1.29)*headScale(p)
      const breadth = (wide(p.hair) ? 4.15 : 2.53)*headScale(p)
      span = Math.max(2.06*Math.max(1,headScale(p))+crown,breadth/aspect)
      center = eyeLine(p)+(tall(p.hair) ? .32 : -.25)
    }
    const horizontal = .5*headScale(p)*Math.sin(this.rotation)
    this.frameCamera(horizontal,center+span*this.pan,10.5,aspect,span/this.zoom)
    return this.camera
  }

  private render(index: number, x: number, w: number, h: number, thumbnail?: Choice | 'snapshot') {
    const avatar = this.people[index]
    const p = avatar.state
    const aspect = w/h
    for (const other of this.people) other.root.visible = avatar === other
    this.shadow.visible = this.mode==='full' || this.mode==='legs'
    this.shadow.rotation.z = this.rotation
    this.room.visible = true
    avatar.root.rotation.y = this.rotation
    const face = this.mode==='face' || this.mode==='profile'
    const camera = thumbnail || this.count===1 ?
      this.singleCamera(p,aspect,thumbnail) : this.comparisonCamera(p,w,h)
    const crop = camera instanceof T.OrthographicCamera ? camera : undefined
    const distant = !face && !!crop && h*headScale(p)/(crop.top-crop.bottom)<75
    prepareView(avatar,distant,crop)
    const blur = thumbnail==='snapshot' ? .86 : thumbnail ? -1 : face ? 1 : this.mode==='full' ? 0 : this.mode==='legs' ? .16 : .51
    this.room.material.uniforms.pane.value.set(index,this.count,blur,aspect*this.count)
    this.renderer.setViewport(x,0,w,h)
    this.renderer.setScissor(x,0,w,h)
    // There is one light-space shadow map shared by the panes. A new
    // material or camera zoom leaves it valid for the same model and pose.
    const last = this.shadowView
    const shadow = this.renderer.shadowMap
    shadow.autoUpdate = !last || last.avatar!==avatar || last.rotation!==this.rotation || last.distant!==distant ||
      p.hair!==last.pose.hair || p.beard!==last.pose.beard || shapeKeys.some(k => p[k]!==last.pose[k])
    if (emitsLight(p) && this.radiance) this.radiance.draw(this.renderer,this.scene,camera,w,h)
    else this.renderer.render(this.scene,camera)
    shadow.autoUpdate = true
    this.shadowView = {avatar,pose:p,rotation:this.rotation,distant}
  }

  // The bot sees only these independent, low-resolution camera views. Neither
  // guessing a new value nor taking a picture modifies either displayed avatar.
  private capture(p: Figure, angle: Angle): Photo {
    const model = this.third()
    model.apply(p)
    prepareView(model)
    for (const avatar of this.people) avatar.root.visible = avatar===model
    model.root.rotation.y = angle==='side' ? 1.43 : 0
    this.shadow.visible = this.room.visible = false
    const size = headScale(p)
    const eye = eyeLine(p)
    if (angle==='full') this.frameCamera(0,floor+10.65,43,width/height,23)
    if (angle==='chest') this.frameCamera(0,eye-4,24,width/height,12)
    if (angle==='legs') this.frameCamera(0,floor+5.41,24,width/height,12.5)
    if (angle==='hair') this.frameCamera(0,eye+.22*size,11,width/height,5.32*size)
    if (angle==='beard') this.frameCamera(0,eye-1.39*size,11,width/height,3.13*size)
    if (angle==='face' || angle==='side') {
      this.frameCamera(angle==='side' ? .48*size : 0,eye-.16*size,11,width/height,3.25*size)
    }
    const r = this.renderer
    const pixels = new Uint8Array(width*height*4)
    const previous = r.getRenderTarget()
    r.shadowMap.enabled = false
    try {
      r.setRenderTarget(this.photoTarget)
      r.render(this.scene,this.camera)
      r.readRenderTargetPixels(this.photoTarget,0,0,width,height,pixels)
    } finally {
      r.setRenderTarget(previous)
      r.shadowMap.enabled = true
    }
    return pixels
  }

  observe(target: Figure): Sight {
    const reference = {} as Sight['reference']
    for (const angle of angles) reference[angle] = this.capture(target,angle)
    return {reference,preview:this.capture.bind(this)}
  }

  thumbnails() {
    const old = this.people[1].state
    const size = 176
    this.mode = 'face'
    this.zoom = 1.05
    this.renderer.setSize(size,size,false)
    const hair = styles.map((_,hair) => {
      this.rotation = hair===4 ? .79 : hair===9 ? 2.43 : hair===11 ? -.83 : hair===14 || hair===17 ? -.98 : -.37
      if (hair===9) this.zoom = .61
      else this.zoom = [11,14,15,19].includes(hair) ? .90 : hair===12 || hair===18 ? .92 : .96
      this.people[1].apply({...DEFAULT,hair,hairColor:0x694533})
      this.render(1,0,size,size,'hair')
      return this.canvas.toDataURL('image/webp',.91)
    })
    this.zoom = 1
    const beard = beards.map((_,beard) => {
      this.rotation = [12,13,14].includes(beard) ? -.62 : -.08
      this.people[1].apply({...DEFAULT,hair:7,beard,beardColor:0x41291e})
      this.render(1,0,size,size,'beard')
      return this.canvas.toDataURL('image/webp',.91)
    })
    this.people[1].apply(old)
    this.width = 0
    this.view('face')
    return {hair,beard}
  }

  // Render a separate model into a square texture. The visible comparison,
  // its camera and the selected history frame never become part of the shared image.
  private portraitModel?: Character

  portrait(final: Figure, size = 768) {
    this.shadowView = undefined
    const model = this.portraitModel ??= this.make()
    model.reflect(this.scene.environment!)
    model.apply(final)
    prepareView(model)
    const target = new T.WebGLRenderTarget(size,size)
    if (!this.radiance) target.texture.colorSpace = T.SRGBColorSpace
    const eye = eyeLine(final)
    const scale = headScale(final)
    const pivot = .28
    let top = 1.32*scale, radius = 1.58*scale
    for (const part of model.root.children) {
      if (!part.visible || !(part instanceof T.Mesh)) continue
      const v = part.geometry.attributes.position.array
      for (let i=0; i<v.length; i+=3) {
        const y = (v[i+1]+part.position.y)*model.root.scale.y+model.root.position.y-eye
        if (y<-.65*scale) continue
        top = Math.max(top,y+.16*scale)
        radius = Math.max(radius,Math.hypot(v[i],v[i+2]-pivot)+.12*scale)
      }
    }
    const lower = (final.beard>=15 ? 2.18 : 1.94)*scale
    const center = eye+(top-lower)/2
    const half = Math.max(1.74*scale,(top+lower)/2,Math.min(radius,2.47*scale))
    const camera = new T.OrthographicCamera(-half,half,half,-half,.1,95)
    const r = this.renderer
    const glow = emitsLight(final)
    const line = size*4
    const row = new Uint8Array(line)
    const pixels = new Uint8Array(size*line)
    const previous = r.getRenderTarget()
    const visible = this.people.map(avatar => avatar.root.visible)
    const ground = this.shadow.visible
    const background = this.room.visible
    const pane = this.room.material.uniforms.pane.value
    const oldPane = pane.clone()
    try {
      for (const avatar of this.people) avatar.root.visible = false
      this.shadow.visible = false
      this.room.visible = true
      pane.set(0,1,1,1)
      this.scene.add(model.root)
      model.root.rotation.y = 0
      camera.position.set(0,center,32)
      if (this.radiance) this.radiance.draw(r,this.scene,camera,size,size,target,glow)
      else {
        r.setRenderTarget(target)
        r.render(this.scene,camera)
      }
      r.readRenderTargetPixels(target,0,0,size,size,pixels)
    } finally {
      r.setRenderTarget(previous)
      target.dispose()
      this.scene.remove(model.root)
      this.people.forEach((avatar,i) => { avatar.root.visible = visible[i] })
      this.shadow.visible = ground
      this.room.visible = background
      pane.copy(oldPane)
    }
    // WebGL reads from the bottom left. Canvas rows begin at the top.
    for (let a=0,b=pixels.length-line; a<b; a+=line,b-=line) {
      row.set(pixels.subarray(a,a+line))
      pixels.copyWithin(a,b,b+line)
      pixels.set(row,b)
    }
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer),size,size),0,0)
    return new Promise<Blob>((resolve,reject) => {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG export failed')),'image/png')
    })
  }
}
