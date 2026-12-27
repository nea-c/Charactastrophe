import { all, by } from './editor'
import type { Portraits } from './face3d'
import { label } from './i18n'
import { DEFAULT, limit, type Figure } from './types'

const example: Figure = {
  ...DEFAULT, hair: 7, hairColor: 0x952e15, beard: 7, beardColor: 0x762411,
  shirt: 0x913628, shirtMetal: 32, skin: 0xe3a875, eyeSize: 77, eyeTilt: 71,
  jawWidth: 33, faceWidth: 41, noseWidth: 32, browTilt: 33, shoulders: 42, upperArm: 35
}

// Use the same camera and deformation range as a match, without starting a battle.
export function setupGuide(scene: Portraits, pose: Figure, navigate: (open: boolean) => void) {
  const root = by('#guide')
  const launch = by<HTMLButtonElement>('#btn-guide')
  const tabs = all<HTMLButtonElement>('[data-lesson]')
  const neck = [80,limit('neck',true)]

  function select(tab: HTMLButtonElement) {
    const page = tab.dataset.lesson
    for (const el of tabs) {
      const selected = el===tab
      el.setAttribute('aria-selected',String(selected))
      el.tabIndex = selected ? 0 : -1
      by('#lesson-'+el.dataset.lesson).hidden = !selected
    }
    by('.guide-copy').scrollTop = 0
    by('.guide-labels').hidden = page==='limit' || page==='modes'
    by('.guide-compare').hidden = by('.guide-values').hidden = page!=='limit'
    if (page==='limit') {
      all('.guide-values div').forEach((el,i) => {
        el.querySelector('span')!.textContent = label('neck')[0]
        el.querySelector('b')!.textContent = String(neck[i])
      })
      scene.show({...example,neck:neck[0]},{...example,neck:neck[1]})
      scene.view('upper',-.21)
    } else if (page==='modes') {
      scene.show(pose)
      scene.view('face',-.36)
    } else {
      scene.show(pose,example)
      if (page==='controls') scene.view('face',-.18,'hair')
      else scene.view('upper')
    }
  }

  function back() {
    navigate(false)
    launch.focus({preventScroll:true})
  }

  launch.disabled = false
  launch.onclick = () => {
    navigate(true)
    select(tabs[0])
    tabs[0].focus({preventScroll:true})
  }
  by('#guide-back').onclick = back
  document.addEventListener('keydown',e => {
    if (!root.hidden && e.key==='Escape') back()
  })
  tabs.forEach((tab,i) => {
    tab.onclick = () => select(tab)
    tab.onkeydown = event => {
      const index = event.key==='ArrowLeft' ? (i+tabs.length-1)%tabs.length :
        event.key==='ArrowRight' ? (i+1)%tabs.length :
        event.key==='Home' ? 0 : event.key==='End' ? tabs.length-1 : -1
      if (index===-1) return
      event.preventDefault()
      tabs[index].focus()
      select(tabs[index])
    }
  })
}
