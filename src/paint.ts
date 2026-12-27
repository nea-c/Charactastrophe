import { fromHSV, hex, hsv, pack, palette, rgb } from './palette'
import type { Paint } from './types'
import { label, t } from './i18n'
import { sound } from './sound'

export function paintMarkup(key: Paint) {
  const tiles = palette[key].map(color =>
    `<button class="chip" data-pick="${color}" style="--chip:${hex(color)}" aria-label="${hex(color)}"></button>`
  ).join('')
  const fields = ['R','G','B'].map((name,i) =>
    `<label><span>${name}</span><input type="number" data-rgb="${i}" aria-label="${name}"
      min="0" max="255" inputmode="numeric" autocomplete="off"></label>`
  ).join('')
  return `<div class="dye" data-key="${key}">
    <div class="painter">
      <div class="ring" aria-label="${t('hue')}" tabindex="0">
        <i class="hue-tip"></i>
        <div class="sv" aria-label="${t('sv')}" tabindex="0"><i></i></div>
      </div>
      <div class="channels">
        <div class="color-label"><span>${label(key)[0]}</span></div>
        <div class="sample"><span class="flag"></span></div>
        ${fields}
      </div>
    </div>
    <div class="palette" role="group" aria-label="${t('swatches')}">${tiles}</div>
  </div>`
}

const clamp = (v: number) => Math.max(0,Math.min(1,v))
export class Picker {
  private root: HTMLElement
  private ring: HTMLElement
  private square: HTMLElement
  private fields: HTMLInputElement[]
  private hue = 0
  private sat = 0
  private bright = 0
  private color = -1
  private sent = -1
  private drag: number | undefined

  constructor(
    root: HTMLElement,
    private apply: (n:number, hold:boolean) => void,
    release: () => void,
    enabled: () => boolean
  ) {
    this.root = root
    this.ring = root.querySelector('.ring')!
    this.square = root.querySelector('.sv')!
    this.fields = Array.from(root.querySelectorAll('input'))
    for (const tile of root.querySelectorAll<HTMLButtonElement>('.chip')) {
      tile.onclick = () => {
        if (!enabled()) return
        sound.select(true)
        this.apply(Number(tile.dataset.pick),false)
      }
    }
    for (const field of this.fields) {
      field.onfocus = () => field.select()
      field.oninput = () => {
        if (!enabled() || field.value==='') return
        const values = rgb(this.color)
        const val = Math.max(0,Math.min(255,Math.round(field.valueAsNumber)))
        if (!Number.isFinite(val)) return
        if (field.valueAsNumber!==val) field.value = String(val)
        values[Number(field.dataset.rgb)] = val
        this.apply(pack(values[0],values[1],values[2]),false)
      }
      field.onblur = () => { field.value = String(rgb(this.color)[Number(field.dataset.rgb)]) }
      field.onkeydown = e => { if (e.key==='Enter') field.blur() }
    }

    const stop = (e: PointerEvent) => {
      if (e.pointerId!==this.drag) return
      this.drag = undefined
      release()
    }
    for (const handle of [this.square,this.ring]) {
      const locate = (e: PointerEvent) => {
        const rect = handle.getBoundingClientRect()
        const x = (e.clientX-rect.left)/rect.width, y = (e.clientY-rect.top)/rect.height
        if (handle===this.ring) {
          this.hue = (Math.atan2(y-.5,x-.5)*180/Math.PI+450)%360
        } else {
          this.sat = clamp(x)
          this.bright = 1-clamp(y)
        }
        this.pick(true)
      }
      handle.onpointerdown = e => {
        e.stopPropagation()
        if (e.button!==0 || this.drag!==undefined || !enabled()) return
        this.drag = e.pointerId
        handle.setPointerCapture(e.pointerId)
        sound.select()
        locate(e)
      }
      handle.onpointermove = e => {
        e.stopPropagation()
        if (this.drag===e.pointerId && enabled()) locate(e)
      }
      handle.onlostpointercapture = stop
      handle.onpointercancel = stop
      handle.onpointerup = stop
      handle.onkeydown = e => {
        e.stopPropagation()
        if (!enabled() || !e.key.startsWith('Arrow')) return
        e.preventDefault()
        const step = e.key==='ArrowLeft' || e.key==='ArrowDown' ? -1 : 1
        if (handle===this.ring) this.hue = (this.hue+step*3+360)%360
        else if (e.key==='ArrowLeft' || e.key==='ArrowRight') this.sat = clamp(this.sat+step*.01)
        else this.bright = clamp(this.bright+step*.01)
        this.pick(false)
      }
    }
  }

  private pick(hold: boolean) {
    const next = fromHSV(this.hue,this.sat,this.bright)
    this.sent = next
    this.paint()
    this.apply(next,hold)
  }

  private paint() {
    this.root.style.setProperty('--tone',this.hue+'deg')
    this.root.style.setProperty('--sat',this.sat*100+'%')
    this.root.style.setProperty('--light',(1-this.bright)*100+'%')
  }

  show(color: number) {
    if (color!==this.sent && color!==this.color) {
      const [h,s,v] = hsv(color,this.hue)
      this.hue = h
      this.sat = s
      this.bright = v
      this.paint()
    }
    this.sent = -1
    if (color===this.color) return
    this.color = color
    this.root.style.setProperty('--selected-color',hex(color))
    const values = rgb(color)
    this.fields.forEach((field,i) => {
      if (field!==document.activeElement) field.value = String(values[i])
    })
    this.root.querySelectorAll<HTMLButtonElement>('.chip').forEach(el => {
      el.setAttribute('aria-pressed',String(Number(el.dataset.pick)===color))
    })
  }
}
