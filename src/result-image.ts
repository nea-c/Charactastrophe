import * as T from 'three'
import { eyeLine, headScale, type Character } from './figure'

export const imageWidth = 1920
export const imageHeight = 1080
const closeWidth = 548
const fullWidth = imageWidth/2-closeWidth
const angle = -Math.PI*.215

// Project the sculpted vertices into each turntable view. The face follows
// the eyes even on an elongated neck. Both full-body views fit every part.
function measure(model: Character, rotation: number) {
  const eye = eyeLine(model.state), scale = headScale(model.state)
  const cos = Math.cos(rotation), sin = Math.sin(rotation)
  let left = Infinity, right = -Infinity, top = -Infinity, bottom = Infinity
  let faceLeft = Infinity, faceRight = -Infinity
  for (const part of model.root.children) {
    if (!part.visible || !(part instanceof T.Mesh)) continue
    const points = part.geometry.attributes.position.array
    const face = /^(Skin|Eyes|Brows|Lashes)$/.test(part.name)
    for (let i=0;i<points.length;i+=3) {
      const x = points[i]*cos+points[i+2]*sin
      const y = (points[i+1]+part.position.y)*model.root.scale.y+model.root.position.y
      left = Math.min(left,x)
      right = Math.max(right,x)
      top = Math.max(top,y)
      bottom = Math.min(bottom,y)
      if (face && y>eye-1.36*scale) {
        faceLeft = Math.min(faceLeft,x)
        faceRight = Math.max(faceRight,x)
      }
    }
  }
  return {left,right,top,bottom,faceX:(faceLeft+faceRight)/2,faceWidth:faceRight-faceLeft}
}

export function resultViews(model: Character) {
  const front = measure(model,0), turned = measure(model,angle)
  const {top,bottom} = front
  const scale = headScale(model.state), eye = eyeLine(model.state)
  const headSpan = Math.max(3.85*scale,
    Math.max(front.faceWidth,turned.faceWidth)*imageHeight/(.84*closeWidth))
  const crown = Math.min(top,eye+2.15*scale)
  const headY = Math.max(eye-.12*headSpan,crown-.42*headSpan)
  // Leave a little more space in front of the nose in the angled portrait.
  const turnedX = turned.faceX-.05*headSpan*closeWidth/imageHeight
  const bodySpan = Math.max((top-bottom)/.91,
    Math.max(front.right-front.left,turned.right-turned.left)*imageHeight/(.91*fullWidth))
  const bodyY = (bottom+top)/2
  return [
    {width:closeWidth,angle:0,x:front.faceX,y:headY,span:headSpan,full:false},
    {width:closeWidth,angle,x:turnedX,y:headY,span:headSpan,full:false},
    {width:fullWidth,angle:0,x:(front.left+front.right)/2,y:bodyY,span:bodySpan,full:true},
    {width:fullWidth,angle,x:(turned.left+turned.right)/2,y:bodyY,span:bodySpan,full:true}
  ]
}

export function putView(ctx: CanvasRenderingContext2D, pixels: Uint8Array, x: number, width: number) {
  // WebGL starts at the bottom left and ImageData starts at the top left.
  const line = width*4
  const row = new Uint8Array(line)
  for (let a=0,b=line*(imageHeight-1);a<b;a+=line,b-=line) {
    row.set(pixels.subarray(a,a+line))
    pixels.copyWithin(a,b,b+line)
    pixels.set(row,b)
  }
  const rgba = new Uint8ClampedArray(pixels.buffer as ArrayBuffer,0,line*imageHeight)
  ctx.putImageData(new ImageData(rgba,width,imageHeight),x,0)
  if (x) {
    ctx.fillStyle = '#171812bd'
    ctx.fillRect(x-2,0,4,imageHeight)
    ctx.fillStyle = '#d5b878'
    ctx.fillRect(x-1,0,2,imageHeight)
  }
}
