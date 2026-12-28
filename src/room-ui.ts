import { all, by } from './editor'
import { localized, t } from './i18n'
import { HIDDEN_NAME } from './identity'
import { CAPACITY, TABLE_COUNT, findTable, member, type Board, type Request, type Table } from './tables'

export type PlayerName = string | { number: number, name: string }

export function playerName(board: Board, id: string, showNumber = false): PlayerName {
  const p = member(board,id)!
  const duplicate = board.members.some(other => other.id!==id && other.name===p.name)
  if (!showNumber && p.name && !duplicate) return p.name
  return {number:p.number,name:p.name || HIDDEN_NAME}
}

function playerNumber(number: number) {
  const label = document.createElement('b')
  label.className = 'player-number'
  label.textContent = number+'P'
  return label
}

export function namedText(el: HTMLElement, name: PlayerName, suffix: string, prefix = '') {
  const text = document.createElement('bdi')
  text.className = 'screen-name'
  if (typeof name==='string') text.textContent = name
  else text.append(playerNumber(name.number),' ',name.name)
  el.replaceChildren(prefix,text,suffix)
}

export const tableName = (i: number) => localized((i+1)+'番台','Table '+(i+1))

export function prepareRoom(code: string) {
  by('#club-code').textContent = code
  by('#club-count').textContent = '– / '+CAPACITY
  by('#club-status').textContent = t('entering')
  by('#club-ready').hidden = true
  by('#club-tools').inert = false
  by('.room-heading').inert = false
  by('#club-copy').textContent = t('copy')
  by('#members').replaceChildren()
  by('#tables').innerHTML = Array.from({length:TABLE_COUNT},(_,i) =>
    `<li data-table="${i}">
      <b class="table-number">${String(i+1).padStart(2,'0')}</b>
      <span class="place"></span>
      <svg class="versus" aria-hidden="true" viewBox="0 0 36 36">
        <g fill="currentColor">
          <path id="blade-${i}" d="M3 2 9 5 26 23 23 26 5 9ZM20 28 28 20 30 22 22 30ZM25 28 28 25 34 31 31 34Z"/>
          <use href="#blade-${i}" transform="translate(36 0) scale(-1 1)"/>
        </g>
      </svg>
      <span class="place"></span>
      <button disabled class="match">${t('sit')}</button>
    </li>`).join('')
}

// A player keeps the same number when switching between seats and watching.
export function showTables(board: Board, id: string, request: (req: Request) => void, showPlayerNumbers: boolean) {
  const own = findTable(board,id)
  const watched = member(board,id)?.watching
  const busy = !!own || !!watched
  by('#club-count').textContent = board.members.length+' / '+CAPACITY
  by('#club-status').textContent = own?.game ? '' : t(own ? 'seatWait' : 'roomGuide')
  by('#club-ready').hidden = !own?.game
  by('.room-heading').inert = !!own?.game
  by('#club-tools').inert = !!own?.game
  all('#tables li').forEach((row,i) => {
    const table = board.tables[i]
    const mine = own===table
    const waiting = table.seats.length===1
    const switching = watched && table.seats.includes(watched)
    row.classList.toggle('reserved',mine)
    row.classList.toggle('occupied',!!table.game)
    row.querySelectorAll<HTMLElement>('.place').forEach((el,j) => {
      const player = table.seats[j]
      el.classList.toggle('vacant',!player)
      el.classList.toggle('self',player===id)
      if (player) namedText(el,playerName(board,player,showPlayerNumbers),'')
      else el.textContent = t('vacant')
      if (player===id) {
        const me = document.createElement('small')
        me.textContent = t('me')
        el.append(me)
      }
    })
    const button = row.querySelector('button')!
    button.disabled = !!own?.game || (busy && !mine && !switching) || table.finished
    button.className = !mine && waiting ? 'play' : 'match'
    const live = mine ? 'playing' : 'watch'
    button.textContent = t(switching ? 'stand' : table.finished ? 'finished' : table.game ? live : mine ? 'stand' : 'sit')
    button.setAttribute('aria-label',tableName(i)+' '+button.textContent)
    button.onclick = () => {
      if (switching) request({action:'return'})
      else if (table.game) request({action:'watch',player:table.seats[0]})
      else if (mine) request({action:'stand'})
      else request({action:'sit',table:i})
    }
  })
  const ordered = [...board.members].sort((a,b) => a.number-b.number)
  by('#members').replaceChildren(...ordered.map(p => {
    const row = document.createElement('li')
    const table = findTable(board,p.watching || p.id)
    row.classList.toggle('self',p.id===id)
    row.classList.toggle('playing',!!table?.game && !p.watching)
    const name = document.createElement('bdi')
    name.className = 'screen-name'
    name.textContent = p.name || HIDDEN_NAME
    row.append(playerNumber(p.number),name)
    if (p.id===id) {
      const me = document.createElement('span')
      me.textContent = t('me')
      row.append(me)
    }
    const state = document.createElement('span')
    state.textContent = table ? tableName(board.tables.indexOf(table))+' '+
      t(p.watching ? 'watching' : table.finished ? 'finished' : table.game ? 'playing' : 'standby') : t('standby')
    row.append(state)
    return row
  }))
}

export function watchControls(board: Board, table: Table, id: string, request: (req: Request) => void) {
  const title = tableName(board.tables.indexOf(table))+' '+t('watching')
  by('#watch-title').textContent = title
  all('[data-watch-side]').forEach((el,i) => {
    const player = table.seats[i]
    const name = playerName(board,player)
    namedText(el,name,localized('視点',' View'))
    el.setAttribute('aria-pressed',String(id===player))
    el.onclick = () => request({action:'watch',player})
  })
}

export function spectatorMode(on: boolean) {
  by('#game').classList.toggle('spectating',on)
  by('#watch-bar').hidden = !on
  for (const area of all('#game .parts,#game #settings,#game .pair')) area.inert = on
  if (on) by('#leave').hidden = true
}
