import { GIFEncoder, quantize, applyPalette } from 'gifenc'
import type { Portraits } from './face3d'
import type { Figure } from './types'

const SIZE = 384
const FRAMES = 60
const STEP_MS = 50
const MAX_BYTES = 4_950_000
// Offscreen capture should not wait on display refreshes when a browser
// stops repainting the tab. Still yield between frames for input and cancel.
const scheduler = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler
const yieldControl = () => scheduler?.yield?.() ?? new Promise<void>(resolve => setTimeout(resolve,0))

export async function turntableGif(scene: Portraits, final: Figure, signal: AbortSignal,
  progress: (percent: number) => void) {
  await yieldControl()
  signal.throwIfAborted()
  const view = scene.turntable(final,SIZE)
  const capture = (i: number) => view.frame(2*Math.PI*i/FRAMES)
  const frames: Uint8Array[] = []
  try {
    // Sample all sides once, so the palette doesn't flicker as the hair and
    // beard come into view. Store the rest at one byte per pixel.
    const sampleCount = 6
    const stride = 12
    const sample = new Uint8Array(SIZE*SIZE*4*sampleCount/stride)
    const saved = new Map<number,Uint8Array>()
    let n = 0
    for (let i=0; i<FRAMES; i+=FRAMES/sampleCount) {
      signal.throwIfAborted()
      const rgba = capture(i)
      for (let j=0; j<rgba.length; j+=stride*4) {
        sample.set(rgba.subarray(j,j+4),n)
        n += 4
      }
      saved.set(i,rgba)
      progress(saved.size)
      await yieldControl()
    }
    signal.throwIfAborted()
    const palette = quantize(sample,256)
    for (let i=0; i<FRAMES; i++) {
      signal.throwIfAborted()
      frames.push(applyPalette(saved.get(i) ?? capture(i),palette))
      saved.delete(i)
      progress(sampleCount+Math.floor((i+1)*76/FRAMES))
      await yieldControl()
    }
    // Keep one full revolution and its duration even on unusually complex
    // portraits that exceed the mobile GIF upload limit.
    for (const step of [1,2,3]) {
      const gif = GIFEncoder()
      for (let i=0; i<frames.length; i+=step) {
        signal.throwIfAborted()
        gif.writeFrame(frames[i],SIZE,SIZE,{
          palette:i===0 ? palette : undefined, delay:STEP_MS*step, repeat:0
        })
        if (i%4===0) {
          if (step===1) progress(82+Math.floor(i*17/FRAMES))
          await yieldControl()
        }
      }
      gif.finish()
      const data = gif.bytes()
      if (data.byteLength<=MAX_BYTES) {
        progress(100)
        return new File([data],'AvatarClash.gif',{type:'image/gif'})
      }
    }
    throw new Error('GIF exceeds the attachment limit')
  } finally {
    view.dispose()
  }
}
