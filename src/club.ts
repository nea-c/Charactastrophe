import type { Battle } from './battle'
import { by, type Editor } from './editor'
import { t } from './i18n'
import type { Identity } from './identity'
import type { Match, Side } from './match'
import { CustomRoom } from './room'
import { namedText, playerName, prepareRoom, showTables, tableName, watchControls, type PlayerName } from './room-ui'
import { readFrame, ViewStream, type Screen } from './spectator'
import { findTable, member, type Board, type Request } from './tables'

interface Events {
  pair: (host: boolean, table: string, rival: PlayerName, send: (data: string) => void) => Battle
  back: (interrupted: boolean) => void
  watch: (frame: Screen, side: Side, fresh: boolean, names: PlayerName[]) => void
  failed: (reason: 'roomFull' | 'lost') => void
}

export class Club {
  private room: CustomRoom
  private game = ''
  private host = false
  private battle?: Battle
  private match?: Match
  private finished = false
  private watching = ''
  private selected: Side = 0
  private names: PlayerName[] = []
  private frame?: Screen
  private stream?: ViewStream
  private compact = false
  private clock = 0
  private queued = false
  private returning = false

  constructor(word: string, private identity: Identity, private editor: Editor, private events: Events) {
    prepareRoom(word)
    this.room = new CustomRoom(identity.name,{
      changed: (board,id) => {
        // Mask every view, including the spectator's controls and result.
        // Keep the original roster intact in case we become the coordinator.
        const visible = this.identity.streamer ? {
          ...board, members:board.members.map(p => p.id===id ? p : {...p,name:''})
        } : board
        this.changed(visible,id)
      },
      duel: data => this.battle?.message(data),
      screen: (from,data) => this.receive(from,data),
      failed: events.failed
    })
    void this.room.enter(word)
  }

  hideNames(hidden: boolean) {
    this.identity.streamer = hidden
    this.room.display()
  }

  private request = (request: Request) => {
    if (request.action==='return') this.returning = true
    // Rooms with an earlier coordinator or viewer still accept full frames.
    this.room.request(request.action==='watch' ? {...request,live:true} : request)
  }

  private changed(board: Board, id: string) {
    const table = findTable(board,id)
    const watching = member(board,id)!.watching
    showTables(board,id,this.request,this.identity.streamer)
    if (table?.game) {
      if (table.game!==this.game) {
        this.game = table.game
        this.host = table.seats[0]===id
        this.finished = false
        this.match = undefined
        const name = tableName(board.tables.indexOf(table))
        const rival = playerName(board,table.seats[this.host ? 1 : 0])
        const token = table.game
        this.battle = this.events.pair(this.host,name,rival,data => this.room.duel(token,data))
      }
      // Nothing is streamed for a table with no spectators.
      const spectators = board.members.filter(p => p.watching===id)
      if (spectators.length) {
        this.stream ??= new ViewStream()
        this.compact = spectators.every(p => p.live===true)
        this.editor.onChange = this.changedView
        this.sendFrame(true)
      } else this.stopStream()
      return
    }
    if (watching) {
      const target = findTable(board,watching)!
      if (watching!==this.watching) {
        this.watching = watching
        this.frame = undefined
        this.selected = target.seats[0]===watching ? 0 : 1
      }
      this.names = target.seats.map(peer => playerName(board,peer))
      watchControls(board,target,watching,this.request)
      namedText(by('#club-status'),this.names[this.selected],'',t('watching')+'　')
      return
    }
    if (this.game || this.watching || this.returning) {
      const interrupted = !this.returning
      this.clear()
      this.events.back(interrupted)
    }
  }

  start(match: Match) {
    this.match = match
    const replay = this.finished
    this.finished = false
    if (this.host && replay) this.request({action:'replay',game:this.game})
    this.sendFrame(true)
  }

  finish() {
    this.finished = true
    this.sendFrame(true)
    if (this.host) this.request({action:'finish',game:this.game})
  }

  // A tab change may also release a slider and switch cameras. Send the
  // resulting view at the end of that same event, before the next paint.
  private changedView = () => {
    if (this.queued || this.finished) return
    this.queued = true
    queueMicrotask(() => {
      this.queued = false
      if (!this.finished) this.sendFrame(false)
    })
  }

  private sendFrame(full: boolean) {
    if (!this.stream || !this.match || !this.battle) return
    const elapsed = this.battle.elapsed()
    const time = Math.floor(elapsed/1000)*1000
    const data = this.stream.send(this.match,time,this.editor,this.finished,full,this.compact)
    if (data) this.room.stream(this.game,data)
    if (full) {
      // A late join or route change can miss the first state. Refresh on
      // clock boundaries, and keep the final result available after play.
      window.clearTimeout(this.clock)
      const wait = this.finished ? 2000 : Math.ceil(time+1000-elapsed)
      this.clock = window.setTimeout(() => this.sendFrame(true),wait)
    }
  }

  private receive(from: string, data: string) {
    if (this.watching!==from || this.game) return
    const frame = readFrame(data,this.frame)
    if (!frame) return
    const fresh = frame.match!==this.frame?.match
    this.frame = frame
    this.events.watch(frame,this.selected,fresh,this.names)
  }

  back() {
    if (!this.game && !this.watching) {
      this.events.back(false)
      return
    }
    this.request({action:'return'})
  }

  private stopStream() {
    window.clearTimeout(this.clock)
    this.editor.onChange = undefined
    this.stream = undefined
  }

  private clear() {
    this.stopStream()
    this.battle?.close()
    this.battle = undefined
    this.game = this.watching = ''
    this.names = []
    this.match = undefined
    this.frame = undefined
    this.returning = false
    this.finished = false
  }

  close() {
    this.clear()
    this.room.close()
  }
}
