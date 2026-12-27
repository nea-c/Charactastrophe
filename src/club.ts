import type { Battle } from './battle'
import { by, type Editor } from './editor'
import { t } from './i18n'
import type { Match, Side } from './match'
import { CustomRoom } from './room'
import { playerName, prepareRoom, showTables, tableName, watchControls } from './room-ui'
import { liveFrame, readFrame } from './spectator'
import { findTable, member, type Board, type Request } from './tables'

type Frame = NonNullable<ReturnType<typeof readFrame>>
interface Events {
  pair: (host: boolean, name: string, send: (data: string) => void) => Battle
  back: (interrupted: boolean) => void
  watch: (frame: Frame, side: Side, fresh: boolean, names: string[]) => void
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
  private names: string[] = []
  private frame?: Frame
  private broadcast = 0
  private last = ''
  private lastSent = 0
  private returning = false

  constructor(word: string, private editor: Editor, private events: Events) {
    prepareRoom(word)
    this.room = new CustomRoom({
      changed: (board,id) => this.changed(board,id),
      duel: data => this.battle?.message(data),
      screen: (from,data) => this.receive(from,data),
      failed: events.failed
    })
    void this.room.enter(word)
  }

  private request = (request: Request) => {
    if (request.action==='return') this.returning = true
    this.room.request(request)
  }

  private changed(board: Board, id: string) {
    const table = findTable(board,id)
    const watching = member(board,id)!.watching
    showTables(board,id,this.request)
    if (table?.game) {
      if (table.game!==this.game) {
        this.game = table.game
        this.host = table.seats[0]===id
        this.finished = false
        this.match = undefined
        const name = tableName(board.tables.indexOf(table))
        const token = table.game
        this.battle = this.events.pair(this.host,name,data => this.room.duel(token,data))
      }
      // Nothing is streamed for a table with no spectators.
      const spectators = board.members.some(p => p.watching===id)
      if (spectators) {
        this.last = ''
        if (!this.broadcast) this.broadcast = window.setInterval(() => this.sendFrame(),80)
        this.sendFrame()
      } else this.stopStream()
      return
    }
    if (watching) {
      const target = findTable(board,watching)!
      if (watching!==this.watching) {
        this.watching = watching
        this.frame = undefined
        this.selected = target.seats[0]===watching ? 0 : 1
        this.names = target.seats.map(peer => playerName(board,peer))
      }
      watchControls(board,target,watching,this.request)
      by('#club-status').textContent = t('watching')+'　'+playerName(board,watching)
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
    this.last = ''
    if (this.host && replay) this.request({action:'replay',game:this.game})
    this.sendFrame()
  }

  finish() {
    this.finished = true
    this.sendFrame()
    if (this.host) this.request({action:'finish',game:this.game})
  }

  private sendFrame() {
    if (!this.broadcast || !this.match || !this.battle) return
    // While the scene is still, only the once-per-second clock needs an update.
    const time = Math.floor(this.battle.elapsed()/1000)*1000
    const state = liveFrame(this.match,time,this.editor,this.finished)
    // Keep the final result available if it reached a spectator before the
    // updated seating chart on a different WebRTC channel.
    if (state===this.last && Date.now()-this.lastSent<2000) return
    this.last = state
    this.lastSent = Date.now()
    this.room.stream(this.game,state)
  }

  private receive(from: string, data: string) {
    if (this.watching!==from || this.game) return
    const frame = readFrame(data,this.frame?.match)
    if (!frame) return
    const fresh = frame.match!==this.frame?.match
    if (!fresh && this.frame && (frame.elapsed<this.frame.elapsed || !this.frame.panel)) return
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
    window.clearInterval(this.broadcast)
    this.broadcast = 0
    this.last = ''
  }

  private clear() {
    this.stopStream()
    this.battle?.close()
    this.battle = undefined
    this.game = this.watching = ''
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
