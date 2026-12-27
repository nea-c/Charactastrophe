import * as T from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

const screen = `varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 1., 1.);
}`

export function lights(scene: T.Scene, renderer: T.WebGLRenderer) {
  const pmrem = new T.PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  scene.environment = pmrem.fromScene(room,.018).texture
  room.dispose()
  pmrem.dispose()
  scene.add(new T.HemisphereLight(0xfff6ef,0x93aac2,.94))
  function light(color: number, strength: number, x: number, y: number, z: number) {
    const source = new T.DirectionalLight(color,strength)
    source.position.set(x*2.7,y*2.7,z*2.7)
    scene.add(source)
    return source
  }
  const key = light(0xffe8d3,2.36,-4.7,6.2,5.3)
  key.castShadow = true
  key.shadow.mapSize.set(1024,1024)
  Object.assign(key.shadow.camera,{left:-6,right:6,top:7.7,bottom:-7,near:1,far:50})
  key.shadow.normalBias = .023
  key.shadow.bias = -.00021
  key.shadow.intensity = .6
  key.target.position.set(0,4.5,0)
  scene.add(key.target)
  light(0xddeeff,.77,4.7,2.5,4)
  light(0xbfe5ff,3.35,2.2,4.8,-4.3)
  light(0xffd5a3,2.34,-4,1.6,-3)
}

export function backdrop(hall: T.Texture) {
  hall.colorSpace = T.SRGBColorSpace
  const mesh = new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms:{ hall:{value:hall}, pane:{value:new T.Vector4()} },
    depthTest:false, depthWrite:false,
    vertexShader:screen,
    fragmentShader:`
      varying vec2 vUv;
      uniform sampler2D hall;
      uniform vec4 pane;
      void main() {
        vec2 uv = vec2((vUv.x + pane.x)/pane.y, vUv.y);
        float closeup = pane.z;
        vec2 crop = vec2(.992,.96) - closeup*vec2(.11,.35);
        crop.x *= clamp(.85*pane.w, .72, 1.);
        vec2 p = (uv-.5)*crop+vec2(.5,.46-.027*closeup);
        vec3 c = textureLod(hall, p, 2.0+closeup*1.53).rgb;
        float fade = smoothstep(.0,.29,uv.y)*(1.-.47*smoothstep(.70,1.,uv.y));
        float falloff = 1.-.30*pow(2.*abs(.5-uv.x),2.);
        c = mix(c,vec3(.14,.205,.205),.16) * (.64+.36*fade)*falloff;
        if (pane.z<0.) c = vec3(.068,.085,.085)*(.76+vUv.y*.57);
        gl_FragColor = vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }))
  mesh.frustumCulled = false
  mesh.renderOrder = -100
  return mesh
}

// For emissive figures only, blend the highlights from several mip levels in
// linear light. Each portrait has its own render area, so one cannot light the other.
export class Radiance {
  private buffer = new T.WebGLRenderTarget(1,1,{
    type:T.HalfFloatType,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter
  })
  private quad = new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms:{ portrait:{value:this.buffer.texture}, glow:{value:1}, toneMappingExposure:{value:1} },
    vertexShader:screen, depthTest:false, depthWrite:false,
    fragmentShader:`
      #ifndef TONE_MAPPING
        #include <tonemapping_pars_fragment>
      #endif
      uniform sampler2D portrait;
      uniform float glow;
      varying vec2 vUv;
      vec3 spread(float level) {
        vec3 c = textureLod(portrait,vUv,level).rgb;
        return c*smoothstep(.7,2.2,max(c.r,max(c.g,c.b)));
      }
      void main() {
        vec3 base = texture2D(portrait,vUv).rgb;
        vec3 halo = .145*spread(3.) + .19*spread(4.5) + .17*spread(5.8);
        gl_FragColor = vec4(base+glow*halo,1.);
        #ifdef TONE_MAPPING
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        #else
          // The offscreen GIF target needs the same exposure and sRGB as the canvas.
          gl_FragColor = sRGBTransferOETF(vec4(ACESFilmicToneMapping(gl_FragColor.rgb),1.));
        #endif
      }`
  }))

  constructor() {
    this.quad.frustumCulled = false
  }

  draw(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.Camera, w: number, h: number,
    output: T.WebGLRenderTarget | null = null, glow = true) {
    this.quad.material.uniforms.glow.value = glow ? 1 : 0
    this.quad.material.uniforms.toneMappingExposure.value = renderer.toneMappingExposure
    this.buffer.setSize(w,h)
    renderer.setRenderTarget(this.buffer)
    renderer.render(scene,camera)
    renderer.setRenderTarget(output)
    renderer.render(this.quad,camera)
  }
}
