import { validName } from './identity'

export const CAPACITY = 10
export const TABLE_COUNT = CAPACITY/2

export interface Member {
  id: string
  number: number
  name: string
  watching: string
  live?: boolean
}

export interface Table {
  seats: string[]
  game: string
  finished: boolean
}

export interface Board {
  members: Member[]
  tables: Table[]
}

export type Request =
  | {action:'sit', table:number}
  | {action:'stand'}
  | {action:'watch', player:string, live?:boolean}
  | {action:'return'}
  | {action:'finish' | 'replay', game:string}

const empty = (): Table => ({seats:[],game:'',finished:false})
export const findTable = (board: Board, id: string) => board.tables.find(t => t.seats.includes(id))
export const member = (board: Board, id: string) => board.members.find(p => p.id===id)

export function newBoard(id: string, name: string): Board {
  return {members:[{id,name,number:1,watching:''}],tables:Array.from({length:TABLE_COUNT},empty)}
}

export function admit(board: Board, id: string, name: string) {
  if (!validName(name) || member(board,id) || board.members.length>=CAPACITY) return false
  let number = 1
  while (board.members.some(p => p.number===number)) number++
  board.members.push({id,name,number,watching:''})
  return true
}

function clearTable(board: Board, table: Table) {
  for (const p of board.members) {
    if (table.seats.includes(p.watching)) p.watching = ''
  }
  Object.assign(table,empty())
}

export function depart(board: Board, id: string) {
  const table = findTable(board,id)
  if (table) clearTable(board,table)
  board.members = board.members.filter(p => p.id!==id)
}

// Only the room coordinator assigns seats. A racing third request cannot
// replace either player or move the requester to a different table.
export function applyRequest(board: Board, id: string, request: Request) {
  const player = member(board,id)
  if (!player || !request) return false
  const current = findTable(board,id)
  switch (request.action) {
    case 'sit': {
      if (current || player.watching || !Number.isInteger(request.table)) return false
      const table = board.tables[request.table]
      if (!table || table.seats.length>=2) return false
      table.seats.push(id)
      if (table.seats.length===2) {
        table.game = Array.from(crypto.getRandomValues(new Uint32Array(3)),n => n.toString(36)).join('')
      }
      return true
    }
    case 'watch':
      if (current || !findTable(board,request.player)?.game) return false
      player.watching = request.player
      player.live = request.live===true
      return true
    case 'stand':
      if (!current || current.game) return false
      clearTable(board,current)
      return true
    case 'return':
      if (current && !current.finished) return false
      if (current) clearTable(board,current)
      player.watching = ''
      return true
    case 'finish':
    case 'replay':
      if (!current?.game || current.game!==request.game || current.seats[0]!==id) return false
      current.finished = request.action==='finish'
      return true
    default:
      return false
  }
}

function validId(id: unknown): id is string {
  return typeof id==='string' && id.length>0 && id.length<=96
}

export function validBoard(board: Board, from: string) {
  if (!board || !Array.isArray(board.members) || !Array.isArray(board.tables) ||
    board.members.length>CAPACITY || board.members[0]?.id!==from ||
    board.tables.length!==TABLE_COUNT) return false
  const ids = new Set<string>(), numbers = new Set<number>()
  for (const player of board.members) {
    if (!player || !validId(player.id) || !validName(player.name) || ids.has(player.id) ||
      !Number.isInteger(player.number) || player.number<1 || player.number>CAPACITY ||
      numbers.has(player.number) || typeof player.watching!=='string') return false
    ids.add(player.id)
    numbers.add(player.number)
  }
  const seated = new Set<string>()
  for (const table of board.tables) {
    if (!table || !Array.isArray(table.seats) || table.seats.length>2 ||
      typeof table.finished!=='boolean' || typeof table.game!=='string') return false
    if (table.seats.length===2 ? !validId(table.game) : table.game!=='' || table.finished) return false
    for (const id of table.seats) {
      if (!ids.has(id) || seated.has(id)) return false
      seated.add(id)
    }
  }
  return board.members.every(p => !p.watching || !seated.has(p.id) && !!findTable(board,p.watching)?.game)
}
