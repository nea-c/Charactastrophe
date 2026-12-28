import {
  DEFAULT, choices, groups, hairOrder, isChoice, isPaint, limit, minimum, shapePage,
  type CameraView, type Choice, type Figure, type Key
} from './types'
import { hex } from './palette'
import { choiceName, label, localized, sectionName, t } from './i18n'
import { Picker, paintMarkup } from './paint'
import { sound } from './sound'
import { BREAK_COUNT, canBreak, type Match, type Side } from './match'
import type { Battle } from './battle'
import type { CameraPose, Portraits } from './face3d'

export const by = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!
export const all = <T extends HTMLElement = HTMLElement>(selector: string) =>
  Array.from(document.querySelectorAll<T>(selector))

// Colour shortcuts lead to the actual dye page. Use that page when both
// the shortcut and the editor list the same key.
const locations = new Map<Key,{category:number,page:number,title:()=>string}>()
groups.forEach((group,category) => group.pages.forEach((panel,page) => {
  for (const key of panel.items) {
    const finish = key.endsWith('Metal') || key.endsWith('Glow')
    const title = () => (finish ? sectionName(panel.name)+localized('の',' ') : '')+label(key)[0]
    locations.set(key,{category,page,title})
  }
}))

function slider(k: Key) {
  const [name,low,high] = label(k)
  return `<div class="row" data-key="${k}">
    <div class="item"><span>${name}</span><span class="flag"></span></div>
    <div class="value-controls">
      <button data-step="-1" aria-label="${localized(name+'を下げる','Decrease '+name)}"></button>
      <b></b><button data-step="1" aria-label="${localized(name+'を上げる','Increase '+name)}"></button>
    </div>
    <div class="slide">
      <div class="line"><i></i></div>
      <input type="range" min="0" max="100" step="1" aria-label="${name}" data-slider="${k}">
    </div>
    <div class="ends"><span>${low}</span><span>${high}</span></div>
  </div>`
}

function choice(key: Choice, pictures: string[]) {
  const order = key==='hair' ? hairOrder : choices.beard.map((_,i) => i)
  const buttons = order.map(i => {
    const name = choiceName(key,i)
    return `<button data-option="${i}" aria-label="${name}" title="${name}">
      <img src="${pictures[i]}" alt="" draggable="false">
    </button>`
  }).join('')
  return `<div class="picker" data-key="${key}">
    <div class="hair-label"><span class="value"></span><span class="flag"></span></div>
    <div role="group" aria-label="${label(key)[0]}" class="swatches">${buttons}</div>
  </div>`
}

export interface Panel {
  category: number
  page: number
  active?: Key
  camera: CameraPose
}

export class Editor {
  onChange?: () => void
  private current: Figure = {...DEFAULT}
  private battle?: Battle
  private match?: Match
  private side: Side = 0
  private skill = by<HTMLButtonElement>('#break-limit')
  private opponentSkill = by('#rival-break')
  private stock = by('#breaks-left')
  private ready = false
  private rivalUses = 0
  private noticeTimer = 0
  private mine: Key | null = null
  private rival: Key | null = null
  private pointer: number | null = null
  private releaseTimer = 0
  private activity = by('#activity')
  private lastEdit: Key | null = null
  private activityTimer = 0
  private category = 0
  private page = 0
  private pages: HTMLElement[] = []
  private sections: HTMLElement[] = []
  private items: HTMLElement[] = []
  private patches: HTMLElement[] = []
  private picker?: Picker
  private camera: CameraView = 'upper'
  private active?: Key

  constructor(private scene: Portraits, private pictures: Record<Choice,string[]>) {
    scene.onGesture = () => this.onChange?.()
    by('.parts').innerHTML = groups.map(({icon},i) =>
      `<button data-category="${i}"><svg class="icon" aria-hidden="true"><use href="#${icon}"/></svg><span></span></button>`
    ).join('')
    this.sections = all('.parts button')
    this.sections.forEach((el,i) => el.onclick = () => this.open(i,0))
    for (const el of all('[data-view]')) {
      el.onclick = () => this.view(el.dataset.view as CameraView)
    }
    this.skill.onclick = () => {
      if (this.active) this.battle?.activate(this.active)
    }
    const settings = by('#settings')
    // Selecting the name or focusing the slider must not edit the shared model.
    const select = (e: Event) => {
      const row = (e.target as Element).closest<HTMLElement>('.row')
      const key = row?.dataset.key as Key | undefined
      if (key && key!==this.active && shapePage.has(key)) {
        this.active = key
        this.refresh()
        this.onChange?.()
      }
    }
    settings.addEventListener('focusin',select)
    settings.addEventListener('click',select)
    settings.addEventListener('pointerdown',e => {
      if (!this.battle?.playing() || e.button!==0) return
      const el = (e.target as Element).closest<HTMLInputElement>('[data-slider]')
      if (!el) return
      if (this.pointer!==null) {
        e.preventDefault()
        return
      }
      this.pointer = e.pointerId
      el.setPointerCapture(e.pointerId)
      this.move(el.dataset.slider as Key,Number(el.value))
    })
    settings.addEventListener('input',e => {
      const el = e.target as HTMLInputElement
      const key = el.dataset.slider as Key
      if (!key) return
      if (!this.battle?.playing()) {
        this.refresh()
        return
      }
      this.move(key,Number(el.value))
      if (this.pointer===null) this.deferRelease()
    })
    const stop = (e: PointerEvent) => {
      if (e.pointerId===this.pointer) this.release()
    }
    window.addEventListener('pointerup',stop,true)
    window.addEventListener('pointercancel',stop,true)
    settings.addEventListener('lostpointercapture',stop,true)
    window.addEventListener('blur',() => this.release())
    settings.addEventListener('click',e => {
      const el = (e.target as Element).closest<HTMLElement>('[data-option],[data-step]')
      if (!el || !this.battle?.playing()) return
      const key = el.closest<HTMLElement>('[data-key]')!.dataset.key as Key
      if (el.dataset.step) {
        this.move(key,this.current[key]+Number(el.dataset.step))
      } else {
        this.move(key,Number(el.dataset.option))
      }
      this.deferRelease()
    })
  }

  private move(key: Key, value: number) {
    window.clearTimeout(this.releaseTimer)
    if (isChoice(key)) sound.select(true)
    else if (!isPaint(key)) sound.step(key,value)
    if (key!==this.mine) {
      if (['legs','thigh','calf'].includes(key) && this.camera!=='legs') this.view('legs')
      if (['height','neck'].includes(key) && this.camera==='legs') this.view('full')
    }
    this.active = key
    this.battle?.move(key,value)
  }

  private deferRelease() {
    this.releaseTimer = window.setTimeout(() => this.release(),320)
  }

  private release() {
    window.clearTimeout(this.releaseTimer)
    this.pointer = null
    if (this.mine) this.battle?.move(null)
  }

  begin(battle?: Battle) {
    this.end()
    this.sections.forEach((el,i) => {
      el.querySelector('span')!.textContent = sectionName(groups[i].name)
    })
    this.battle = battle
    this.current = {...DEFAULT}
    this.open(0,0)
  }

  end() {
    window.clearTimeout(this.releaseTimer)
    this.pointer = null
    this.battle = undefined
    this.match = undefined
    this.ready = false
    this.rivalUses = 0
    window.clearTimeout(this.noticeTimer)
    this.skill.disabled = true
    this.skill.dataset.state = 'ready'
    this.stock.textContent = String(BREAK_COUNT)
    this.skill.querySelector('span')!.textContent = t('limit')
    this.opponentSkill.hidden = true
    this.picker = undefined
    this.mine = this.rival = null
    window.clearTimeout(this.activityTimer)
    this.indicate(null)
  }

  private markView(view: CameraView) {
    this.camera = view
    for (const el of all('[data-view]')) {
      el.setAttribute('aria-pressed',String(el.dataset.view===view))
    }
  }

  private view(view: CameraView, focus?: Choice) {
    this.markView(view)
    this.scene.view(view,undefined,focus)
    this.onChange?.()
  }

  private open(category: number, page: number) {
    this.release()
    const {pages} = groups[category]
    const selected = pages[page]
    const {paint,items} = selected
    const settings = by('#settings')
    this.picker = undefined
    this.active = items[0]
    this.sections.forEach((el,i) => el.setAttribute('aria-pressed',String(category===i)))
    const tabs = pages.map(({name,paint},i) =>
      `<button data-page="${i}" aria-pressed="${page===i}">
        ${paint ? `<i data-patch="${paint}"></i>` : ''}${sectionName(name)}</button>`
    ).join('')
    const head = `<div class="subs">${tabs}</div>`
    const kind = items[0]
    if (isChoice(kind)) {
      const color = items[1]
      settings.innerHTML = `<div class="hair-area">${head}${choice(kind,this.pictures[kind])}
        <button class="hair-color" data-key="${color}">
          <span>${label(color)[0]}</span><span class="flag"></span><i data-patch="${color}"></i><span>${sectionName('色・質感')}</span>
        </button></div>`
      by('.hair-color').onclick = () => this.open(3,groups[3].pages.findIndex(p => p.paint===color))
    } else if (paint) {
      settings.innerHTML = `<div class="finishes">${head}${paintMarkup(paint)}
        <div class="rows">${items.slice(1).map(slider).join('')}</div></div>`
      this.picker = new Picker(by('.dye'),(n,hold) => {
        this.move(paint,n)
        if (!hold) this.deferRelease()
      },() => this.release(),() => !!this.battle?.playing())
    } else {
      settings.innerHTML = `${head}<div class="rows">${items.map(slider).join('')}</div>`
    }
    this.category = category
    this.page = page
    this.skill.hidden = !shapePage.has(kind)
    const controls = this.skill.hidden ? settings : by('#settings > .subs')
    controls.append(this.skill)
    this.pages = all('.subs [data-page]')
    this.pages.forEach((el,i) => el.onclick = () => this.open(category,i))
    this.indicate(this.lastEdit)
    settings.scrollTop = 0
    this.items = all('[data-key]')
    this.patches = all('[data-patch]')
    const focus = isChoice(kind) ? kind : paint==='hairColor' ? 'hair' : paint==='beardColor' ? 'beard' : undefined
    this.view(selected.view,focus)
    this.refresh()
  }

  private indicate(key: Key | null) {
    this.lastEdit = key
    const location = key ? locations.get(key) : undefined
    this.sections.forEach((el,i) => el.classList.toggle('incoming',location?.category===i))
    this.pages.forEach((el,i) => el.classList.toggle('incoming',
      location?.category===this.category && location.page===i))
    this.activity.hidden = !location
    this.activity.querySelector('span')!.textContent = location?.title() ?? ''
  }

  time(elapsed: number) {
    const ready = this.battle?.playing(elapsed) ?? false
    if (this.ready!==ready) {
      this.ready = ready
      this.showSkill()
    }
  }

  private showSkill() {
    if (!this.match || !this.active) return
    const used = this.match.breaks[this.side]
    const remaining = this.match.remaining(this.side)
    const available = canBreak(used,this.active)
    const state = !remaining ? 'empty' : available ? 'ready' : used.includes(this.active) ? 'spent' : 'unavailable'
    const caption = state==='spent' ? localized('突破済','Used') : t(remaining ? 'limit' : 'exhausted')
    const item = label(this.active)[0]
    const title = !remaining ? t('noUses') :
      available ? localized(item+'を限界突破','Limit Break · '+item) :
      state==='spent' ? localized(item+'は突破済み','Limit Break already used on '+item) : t('shapesOnly')
    const captionEl = this.skill.querySelector('span')!
    const disabled = !this.ready || !available
    if (this.skill.disabled!==disabled) this.skill.disabled = disabled
    if (this.skill.dataset.state!==state) this.skill.dataset.state = state
    if (captionEl.textContent!==caption) captionEl.textContent = caption
    if (this.stock.textContent!==String(remaining)) this.stock.textContent = String(remaining)
    if (this.skill.title!==title) this.skill.title = title
    const description = title+localized('　残り'+remaining+'回',', '+remaining+' left')
    if (this.skill.getAttribute('aria-label')!==description) this.skill.setAttribute('aria-label',description)
  }

  update(match: Match, side: Side) {
    this.match = match
    this.side = side
    if (this.battle) this.time(this.battle.elapsed())
    const rivalBreaks = match.breaks[1-side]
    if (rivalBreaks.length>this.rivalUses) {
      const key = rivalBreaks[rivalBreaks.length-1]
      const item = label(key)[0]
      this.opponentSkill.textContent = localized('相手　'+item+'を限界突破','Rival’s Limit Break · '+item)
      this.opponentSkill.hidden = false
      window.clearTimeout(this.noticeTimer)
      this.noticeTimer = window.setTimeout(() => { this.opponentSkill.hidden = true },2000)
    }
    this.rivalUses = rivalBreaks.length
    const mine = match.inputs[side].key
    const rival = match.inputs[1-side].key
    if (mine && mine===rival && (this.mine!==mine || this.rival!==mine)) sound.clash()
    if (rival!==this.rival) {
      window.clearTimeout(this.activityTimer)
      if (rival) this.indicate(rival)
      else this.activityTimer = window.setTimeout(() => this.indicate(null),780)
    }
    this.mine = mine
    this.rival = rival
    this.current = match.figure
    this.refresh()
    this.onChange?.()
  }

  panel(): Panel {
    return {category:this.category,page:this.page,active:this.active,camera:this.scene.pose()}
  }

  follow(panel: Panel) {
    if (this.battle) return
    const {category,page,active,camera} = panel
    if (this.category!==category || this.page!==page) this.open(category,page)
    if (this.active!==active) {
      this.active = active
      this.refresh()
    }
    if (this.camera!==camera.mode) this.markView(camera.mode)
    this.scene.follow(camera)
  }

  private refresh() {
    this.showSkill()
    for (const patch of this.patches) {
      const k = patch.dataset.patch as Key
      patch.style.backgroundColor = hex(this.current[k])
    }
    for (const row of this.items) {
      const key = row.dataset.key as Key
      const value = this.current[key]
      const local = key===this.mine, remote = key===this.rival
      row.classList.toggle('active',key===this.active)
      row.classList.toggle('local',local)
      row.classList.toggle('remote',remote)
      const opened = this.match?.opened.has(key) ?? false
      row.classList.toggle('opened',opened)
      const ownBreak = this.match?.breaks[this.side].includes(key)
      const rivalBreak = this.match?.breaks[1-this.side].includes(key)
      const mark = ownBreak ? t(rivalBreak ? 'bothBreak' : 'ownBreak') : rivalBreak ? t('theirBreak') : ''
      row.classList.toggle('rival-opened',!!rivalBreak && !ownBreak)
      const flag = row.querySelector('.flag')!
      const status = remote ? t(local ? 'clash' : 'rival') : mark
      if (flag.textContent!==status) flag.textContent = status
      if (isChoice(key)) {
        const text = row.querySelector('.value')!
        const name = choiceName(key,value)
        if (text.textContent===name) continue
        text.textContent = name
        row.querySelectorAll<HTMLButtonElement>('[data-option]').forEach(el => {
          el.setAttribute('aria-pressed',String(Number(el.dataset.option)===value))
        })
      } else if (isPaint(key)) {
        this.picker?.show(value)
      } else {
        const wide = opened
        const low = minimum(key,wide), high = limit(key,wide)
        if (local && remote && this.match) {
          const opposing = this.match.inputs[1-this.side].value
          const pct = (opposing-low)*100/(high-low)
          by('#settings').style.setProperty('--opposing',pct+'%')
        }
        const input = row.querySelector('input')!
        const number = row.querySelector('b')!
        const rangeChanged = input.min!==String(low) || input.max!==String(high)
        if (input.min!==String(low)) input.min = String(low)
        if (input.max!==String(high)) input.max = String(high)
        if (input.value!==String(value)) input.value = String(value)
        if (!rangeChanged && number.textContent===String(value)) continue
        row.classList.toggle('extended',wide)
        row.classList.toggle('extreme',value<0 || value>100)
        row.classList.toggle('negative',value<0)
        number.textContent = String(value)
        row.style.setProperty('--pct',(value-low)*100/(high-low)+'%')
        if (wide) {
          row.style.setProperty('--lo',-low*100/(high-low)+'%')
          row.style.setProperty('--hi',(100-low)*100/(high-low)+'%')
        }
      }
    }
  }
}
