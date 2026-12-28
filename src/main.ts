import './style.css'
import { Battle } from './battle'
import { Club } from './club'
import { namedText, spectatorMode } from './room-ui'
import { displayName, HIDDEN_NAME, loadIdentity, nickname, saveIdentity, type Identity } from './identity'
import { Editor, by, all } from './editor'
import { Portraits } from './face3d'
import { setupGuide } from './guide'
import { winner, MATCH_MS, type Match, type Side } from './match'
import { DEFAULT, type Figure, type Difficulty } from './types'
import { sound } from './sound'
import type { Mode } from './network'
import { applyLanguage, initialLanguage, localized, t, type Language, type Message } from './i18n'
import { decodeResult, encodeResult, type MatchResult, type MatchSource } from './result'
import { matchLabel, prepareImage, preparePost } from './post'
import { RELEASE } from './version'

const pose: Figure = {
  ...DEFAULT, hair:5, hairColor:0x512e1c, beard:3, beardColor:0x512e1c, shirt:0x294b55, shirtMetal:58, skin:0x935836,
  upperArm:76, chest:68, shoulders:69,
  jawWidth:72, chin:57, browHeight:32, browTilt:68, noseHeight:62,
  eyeSize:43, cheeks:27, mouthWidth:64, lipSize:39, faceWidth:57, gloss:36
}

const notice = by('#notice')
const waitLabel = by('#wait-label')
const word = by<HTMLInputElement>('#room-input')
const nick = by<HTMLInputElement>('#nickname')
const streamer = by<HTMLInputElement>('#streamer')
const notes = by<HTMLDialogElement>('#patch-notes')
const quick = by<HTMLButtonElement>('#btn-quick')
const join = by<HTMLButtonElement>('#btn-room')
const rematch = by<HTMLButtonElement>('#btn-rematch')
const leave = by<HTMLButtonElement>('#leave')
const clock = by('#clock')
const countdown = by('#countdown')
const canvas = by<HTMLCanvasElement>('#portraits')
let scene: Portraits
let editor: Editor
let difficulty: Difficulty = 'normal'
let battle: Battle | undefined
let club: Club | undefined
let lastSecond = -10
let invited = ''
let rivalName = ''
let screen = 'lobby'
let copyTimer = 0
let noticeMessage: Message | null = 'loading'

function setNotice(message: Message | null) {
  noticeMessage = message
  notice.textContent = message ? t(message) : ''
}

function updateOnline() {
  const name = nickname(nick.value)
  quick.disabled = join.disabled = !name || by<HTMLButtonElement>('#btn-cpu').disabled
  if (name && noticeMessage==='enterName') setNotice(null)
}

function identityMenu() {
  const saved = loadIdentity()
  nick.value = saved.name
  streamer.checked = saved.streamer
  const remember = () => {
    saveIdentity({name:nickname(nick.value),streamer:streamer.checked})
    updateOnline()
  }
  nick.oninput = remember
  streamer.onchange = () => {
    remember()
    club?.hideNames(streamer.checked)
  }
  updateOnline()
}

function updateSoundLabel() {
  by('#volume-toggle span').textContent = t(sound.muted ? 'off' : 'on')
  by('#volume-toggle').setAttribute('aria-pressed',String(!sound.muted))
}

function languageMenu() {
  const render = (language: Language, remember = false) => {
    applyLanguage(language,remember)
    updateSoundLabel()
    setNotice(noticeMessage)
  }
  render(initialLanguage())
  for (const button of all('[data-language]')) {
    button.onclick = () => render(button.dataset.language as Language,true)
  }
  by('#app').hidden = false
}

const stages = {lobby:'.lobby-art',club:'.lobby-art',guide:'.guide-art',game:'.pair',result:'.trio'}

function updateAddress(code?: string) {
  const url = new URL(location.href)
  for (const key of ['room','mode','result']) url.searchParams.delete(key)
  if (code) url.searchParams.set('result',code)
  if (url.href!==location.href && location.protocol!=='file:') history.replaceState(null,'',url)
}

function show(next: keyof typeof stages) {
  if (notes.open) notes.close()
  if (next==='club') {
    by('#club-tools').append(by('.streamer'),by('#btn-notes'))
    rivalName = ''
    for (const el of all('#opponent,[data-watch-side],#verdict,.result-labels [data-text]')) el.replaceChildren()
  } else if (next==='lobby' && by('#club-tools').childElementCount) {
    quick.before(by('.streamer'))
    by('.lobby-inner').append(by('#btn-notes'))
  }
  if (screen==='result' && next!=='result') {
    by('#btn-post').onclick = null
    by('#btn-copy-image').onclick = null
    updateAddress()
  }
  if (next!=='game') spectatorMode(false)
  screen = next
  for (const id of Object.keys(stages)) by('#'+id).hidden = id !== next
  by(stages[next]).prepend(canvas)
}

function lobby(message: Message | null = null) {
  sound.cancelStart()
  club?.close()
  club = undefined
  battle?.close()
  battle = undefined
  editor.end()
  by('#waiting').hidden = true
  waitLabel.classList.remove('searching')
  by('#lobby-menu').hidden = false
  setNotice(message)
  by('#moments').replaceChildren()
  rivalName = ''
  for (const el of all('#opponent,#members,#tables,#club-status,[data-watch-side],#verdict,.result-labels [data-text]')) {
    el.replaceChildren()
  }
  updateOnline()
  show('lobby')
  scene.show(pose)
  scene.view('face',-.36)
  updateAddress()
}

function time(elapsed: number) {
  editor.time(elapsed)
  const left = Math.max(0,Math.ceil((MATCH_MS-Math.max(0,elapsed))/1000))
  const second = elapsed<0 ? -Math.ceil(-elapsed/1000) : left
  if (lastSecond === second) return
  clock.textContent = Math.floor(left/60)+':'+String(left%60).padStart(2,'0')
  if (second<0) {
    countdown.hidden = false
    countdown.textContent = String(-second)
    sound.countIn(-elapsed)
  } else {
    countdown.hidden = true
    if (lastSecond<0) sound.countIn(0)
    if (second<=5 && second>0) sound.urgent()
  }
  clock.classList.toggle('urgent',second>=0 && second<=5)
  lastSecond = second
}

function draw(match: Match, side: Side) {
  editor.update(match,side)
  scene.change(match.figure,match.goal[side])
}

function result(data: MatchResult, shared = false, names?: string[]) {
  editor.end()
  const {match,side,winningSide,source} = data
  const me = match.goal[side], them = match.goal[1-side]
  if (!shared) sound.end()
  const verdict = t(winningSide===null ? 'draw' : winningSide===side ? 'win' : 'loss')
  const code = encodeResult(data)
  updateAddress(code)
  const spectator = !!names
  const sourceLabel = by('#result-source')
  sourceLabel.hidden = !source
  if (source) {
    const {kind,detail} = matchLabel(source)
    sourceLabel.dataset.mode = source.mode
    by('#match-type').textContent = kind
    by('#match-detail').textContent = detail
  }
  for (const action of all<HTMLButtonElement>('#btn-post,#btn-copy-image')) {
    action.onclick = null
    action.disabled = action.hidden = shared || spectator || !source
  }
  if (!shared && !spectator && source) {
    preparePost(source,code,verdict)
    prepareImage(scene,{...match.figure})
  }
  if (names && winningSide!==null) namedText(by('#verdict'),names[winningSide],localized('の勝利',' wins'))
  else by('#verdict').textContent = verdict
  const target = localized('の目標','’s Target')
  const left = by('.result-labels [data-text="myTarget"]')
  const right = by('.result-labels [data-text="theirTarget"]')
  const rival = names ? names[1-side] : shared ? '' : rivalName
  if (names) namedText(left,names[side],target)
  else left.textContent = t(shared ? 'creatorTarget' : 'myTarget')
  if (source?.mode==='cpu') right.textContent = t('cpuTarget')
  else if (rival) namedText(right,rival,target)
  else right.textContent = t('theirTarget')
  rematch.hidden = rematch.disabled = shared || spectator
  by('#btn-back-lobby').className = rematch.hidden ? 'play' : 'match'
  by('#btn-back-lobby').textContent = t(club ? 'backRoom' : 'menu')
  rematch.textContent = t('rematch')
  show('result')
  const frames = [...match.snapshots,match.figure]
  const photos = scene.compare(me,match.figure,them,match.snapshots)
  const label = by('#moment-label')
  label.textContent = t('complete')
  const buttons: HTMLButtonElement[] = photos.map((photo,i) => {
    const last = i===photos.length-1
    const minute = (i+1)+localized('分',' min')
    const title = last ? t('complete') : minute+localized('経過','')
    const button = document.createElement('button')
    button.dataset.moment = String(i)
    button.setAttribute('aria-pressed',String(last))
    button.setAttribute('aria-label',last ? t('lastPhoto') : title)
    const img = new Image()
    img.src = photo
    img.alt = ''
    img.draggable = false
    button.append(img,last ? t('complete') : minute)
    button.onclick = () => {
      buttons.forEach(el => el.setAttribute('aria-pressed',String(el===button)))
      label.textContent = title
      scene.review(frames[i])
    }
    return button
  })
  by('#moments').replaceChildren(...buttons)
}

function start(mode: Mode | 'room' | 'cpu') {
  if (!scene || battle || club) return
  if (screen==='guide') lobby()
  const identity = {name:displayName(nick.value),streamer:streamer.checked}
  if (mode!=='cpu' && !identity.name) {
    updateOnline()
    setNotice('enterName')
    nick.focus()
    return
  }
  const code = word.value.trim().slice(0,24)
  if (!code && (mode==='room' || mode==='local')) {
    word.focus()
    setNotice('empty')
    return
  }
  setNotice(null)
  by('#lobby-menu').hidden = true
  by('#waiting').hidden = false
  waitLabel.classList.toggle('searching',mode!=='cpu')
  waitLabel.textContent = t(mode==='local' ? 'waitingLocal' : 'searching')
  by('#invite').hidden = mode!=='local'
  by('#word').textContent = t('roomCode')+localized('　','  ')+code
  by('#opponent').textContent = mode==='cpu' ? localized('CPU　','CPU · ')+t(difficulty) :
    t(mode==='local' ? 'localMatch' : 'onlineMatch')
  by('#copy').textContent = t('copy')
  const url = new URL(location.href)
  url.searchParams.set('room',code)
  if (mode==='local') url.searchParams.set('mode','local')
  else url.searchParams.delete('mode')
  invited = url.toString()
  if (mode==='room') {
    enterClub(code,identity)
    return
  }
  makeBattle(mode).open(mode,code,identity.name)
}

function makeBattle(mode: Mode | 'room' | 'cpu') {
  const source: MatchSource = mode==='cpu' ? {mode,difficulty} : {mode}
  battle = new Battle({
    connected(name) {
      if (name) {
        rivalName = streamer.checked ? HIDDEN_NAME : name
        namedText(by('#opponent'),rivalName,'',t('rival')+localized('　',' · '))
      }
      setNotice(null)
      if (mode!=='room') {
        waitLabel.classList.remove('searching')
        waitLabel.textContent = t('connected')
      }
      if (mode!=='cpu') sound.ready()
    },
    observe: target => scene.observe(target),
    start(match,side) {
      leave.hidden = leave.disabled = mode!=='cpu'
      by('#moments').replaceChildren()
      spectatorMode(false)
      show('game')
      sound.cancelStart()
      lastSecond = -10
      editor.begin(battle!)
      scene.show(match.figure,match.goal[side])
      club?.start(match)
    },
    update:draw,
    time,
    finish(match,side) {
      club?.finish()
      result({match,side,winningSide:winner(match),source})
    },
    again() {
      if (!rematch.disabled) rematch.textContent = t('accept')
    },
    disconnected() {
      if (screen==='result') {
        rematch.disabled = true
        rematch.textContent = t('departed')
      } else {
        lobby('lost')
      }
    }
  },source.mode==='cpu' ? source.difficulty : undefined)
  return battle
}

function enterClub(code: string, identity: Identity) {
  show('club')
  club = new Club(code,identity,editor,{
    pair(host,table,rival,send) {
      if (notes.open) notes.close()
      rivalName = rival
      namedText(by('#opponent'),rival,'',table+localized('　対 ',' · vs '))
      const player = makeBattle('room')
      player.joinTable(host,send)
      return player
    },
    back(interrupted) {
      battle = undefined
      sound.cancelStart()
      if (interrupted && screen==='result') {
        rematch.disabled = true
        rematch.textContent = t('departed')
        return
      }
      editor.end()
      by('#moments').replaceChildren()
      show('club')
      if (interrupted) by('#club-status').textContent = t('lost')
    },
    watch({match,elapsed,panel,updated},side,fresh,names) {
      if (!panel) {
        result({match,side,winningSide:winner(match),source:{mode:'room'}},false,names)
        return
      }
      if (fresh || screen!=='game') {
        sound.cancelStart()
        lastSecond = -10
        show('game')
        spectatorMode(true)
        editor.begin()
        scene.show(match.figure,match.goal[side])
        namedText(by('#opponent'),names[side],'',t('watching')+localized('　',' · '))
      }
      editor.follow(panel)
      if (updated) draw(match,side)
      time(elapsed)
    },
    failed:lobby
  })
}

async function copyInvite(button: HTMLElement, fallback: HTMLElement) {
  window.clearTimeout(copyTimer)
  try {
    await navigator.clipboard.writeText(invited)
    button.textContent = t('copied')
    copyTimer = window.setTimeout(() => { button.textContent = t('copy') },1700)
  } catch {
    fallback.textContent = invited
    const range = document.createRange()
    range.selectNodeContents(fallback)
    window.getSelection()?.removeAllRanges()
    window.getSelection()?.addRange(range)
  }
}

function controls() {
  setupGuide(scene,pose,open => open ? show('guide') : lobby())
  document.addEventListener('click',e => {
    const button = (e.target as Element).closest('button')
    if (!button || button.disabled || button.matches('[data-option],[data-step],#volume-toggle')) return
    sound.select(button.matches('[data-mode],#btn-rematch,#btn-room,#btn-post,#break-limit'))
  },true)
  const levels = all('[data-level]')
  for (const el of levels) el.onclick = () => {
    difficulty = el.dataset.level as Difficulty
    levels.forEach(b => b.setAttribute('aria-pressed',String(el === b)))
  }
  for (const el of all<HTMLButtonElement>('[data-mode]')) {
    if (el.dataset.mode==='cpu') el.disabled = false
    el.onclick = () => start(el.dataset.mode as Mode | 'cpu')
  }
  updateOnline()
  by('#room-form').onsubmit = e => {
    e.preventDefault()
    start('room')
  }
  leave.onclick = () => {
    if (!leave.disabled && screen==='game') lobby()
  }
  by('#btn-back-lobby').onclick = () => club ? club.back() : lobby()
  by('#cancel').onclick = () => lobby()
  by('#club-exit').onclick = () => lobby()
  by('#watch-back').onclick = () => club?.back()
  by('#copy').onclick = () => copyInvite(by('#copy'),notice)
  by('#club-copy').onclick = () => copyInvite(by('#club-copy'),by('#club-status'))
  by('#volume-toggle').onclick = () => {
    sound.muted = !sound.muted
    updateSoundLabel()
    if (!sound.muted) sound.unlock()
  }
  rematch.onclick = () => {
    rematch.disabled = true
    rematch.textContent = t('waitingRematch')
    battle?.rematch()
  }
}

async function boot() {
  by('#version').textContent = RELEASE
  by('#patch-notes dt').textContent = RELEASE
  by('#btn-notes').onclick = () => notes.showModal()
  languageMenu()
  identityMenu()
  sound.prepare()
  document.addEventListener('visibilitychange',() => {
    if (document.hidden) sound.cancelStart()
  })
  window.addEventListener('pointerdown',() => sound.unlock())
  window.addEventListener('keydown',() => sound.unlock())
  const params = new URL(location.href).searchParams
  word.value = params.get('room')?.trim().slice(0,24) || String(1000+Math.floor(Math.random()*9000))
  // The 40 neutral previews are identical on every device. Load them
  // alongside the model instead of rendering and encoding them at startup.
  const [portraits,previews] = await Promise.all([
    Portraits.create(canvas), import('./thumbnails.json').catch(() => null)
  ])
  scene = portraits
  const pictures = previews?.default ?? scene.thumbnails()
  editor = new Editor(scene,pictures)
  scene.show(pose)
  scene.view('face',-.36)
  controls()
  setNotice(null)
  if (params.has('result')) {
    const shared = decodeResult(params.get('result'))
    if (shared) result(shared,true)
    else updateAddress()
  } else if (params.get('room')) start(params.get('mode') === 'local' ? 'local' : 'room')
}

void boot().catch(error => {
  setNotice('loadError')
  console.error(error)
})
