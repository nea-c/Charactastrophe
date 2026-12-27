import { peerConfig } from './network'
import { admit, applyRequest, CAPACITY, depart, findTable, member, newBoard, validBoard,
  type Board, type Request } from './tables'

interface Events {
  changed: (board: Board, id: string) => void
  duel: (data: string) => void
  screen: (player: string, data: string) => void
  failed: (reason: 'roomFull' | 'lost') => void
}

type Data = {kind:'duel' | 'screen', game:string, data:string}
type Envelope =
  | {kind:'board', since:number, revision:number, board:Board}
  | {kind:'join', name:string}
  | {kind:'leave' | 'full' | 'here'}
  | {kind:'request', request:Request}
  | {kind:'route', to:string, packet:Data}
  | {kind:'via', from:string, packet:Data}
  | Data

const quietLimit = 18_000
let closing: Promise<void> = Promise.resolve()

// The first member owns the seating chart. Every member has a copy so that
// the next member can take over without restarting the other tables.
export class CustomRoom {
  private id = ''
  private board: Board
  private since = Date.now()
  private revision = 0
  private ready = false
  private closed = false
  private discovery = 0
  private heartbeat = 0
  private seen = new Map<string,number>()
  private direct = new Set<string>()
  private post: (packet: Envelope, to?: string | string[]) => void = () => {}
  private leave: () => Promise<void> = async () => {}

  constructor(private name: string, private events: Events) {
    this.board = newBoard('',name)
  }

  private get leader() {
    return this.board.members[0].id
  }

  async enter(word: string) {
    try {
      const {joinRoom,selfId} = await import('trystero/mqtt')
      await closing
      if (this.closed) return
      this.id = selfId
      this.board = newBoard(selfId,this.name)
      const room = joinRoom(peerConfig(),'room-'+word.trim().toLowerCase())
      const [send,listen] = room.makeAction<string>('tables')
      this.post = (packet,to) => {
        if (this.closed || (typeof to==='string' && (to===this.id || !this.direct.has(to)))) return
        void send(JSON.stringify(packet),to).catch(() => {
          // A channel may have closed between membership and send. Peer
          // departures and the heartbeat update the board in that case.
        })
      }
      this.leave = () => room.leave()
      room.onPeerJoin(peer => {
        this.direct.add(peer)
        this.seen.set(peer,Date.now())
        window.setTimeout(() => {
          if (!this.closed && this.leader===this.id) this.announce(peer)
        },160)
      })
      room.onPeerLeave(peer => {
        this.direct.delete(peer)
        // Debounce duplicate channels created by concurrent signaling relays.
        window.setTimeout(() => {
          if (!this.closed && !this.direct.has(peer)) this.remove(peer)
        },750)
      })
      listen((raw,from) => {
        if (this.closed || typeof raw!=='string' || raw.length>8192) return
        let packet: Envelope
        try { packet = JSON.parse(raw) } catch { return }
        if (!packet || typeof packet.kind!=='string') return
        this.seen.set(from,Date.now())
        this.receive(packet,from)
      })
      this.discovery = window.setTimeout(() => {
        this.ready = true
        this.display()
      },800)
      this.heartbeat = window.setInterval(() => this.pulse(),2000)
      window.addEventListener('pagehide',this.close)
    } catch {
      if (!this.closed) this.fail('lost')
    }
  }

  private display() {
    if (this.ready && member(this.board,this.id)) this.events.changed(this.board,this.id)
  }

  private pulse() {
    for (const [peer,stamp] of this.seen) {
      if (Date.now()-stamp>quietLimit) this.remove(peer)
    }
    if (this.leader===this.id) this.announce()
    else this.post(member(this.board,this.id) ? {kind:'here'} : {kind:'join',name:this.name},this.leader)
  }

  private announce(to?: string) {
    this.post({kind:'board',since:this.since,revision:this.revision,board:this.board},to)
  }

  private publish() {
    this.revision++
    this.announce()
    this.display()
  }

  private remove(peer: string) {
    this.seen.delete(peer)
    if (!member(this.board,peer)) return
    if (this.leader===this.id) {
      depart(this.board,peer)
      this.publish()
    } else if (peer===this.leader) {
      depart(this.board,peer)
      if (!member(this.board,this.id)) {
        this.board = newBoard(this.id,this.name)
        this.since = Date.now()
      }
      // On takeover give all remaining clients time to report in.
      for (const p of this.board.members) {
        if (p.id!==this.id) this.seen.set(p.id,Date.now())
      }
      if (this.leader===this.id) this.publish()
      else {
        this.post({kind:'here'},this.leader)
        this.display()
      }
    }
  }

  private receive(packet: Envelope, from: string) {
    switch (packet.kind) {
      case 'board': {
        const {board,since,revision} = packet
        if (!Number.isSafeInteger(since) || !Number.isSafeInteger(revision) ||
          revision<0 || !validBoard(board,from)) return
        if (from!==this.leader) {
          // A newcomer can briefly advertise a one-person room. Prefer an
          // established room, then the older one, with a stable tie breaker.
          const established = board.members.length>1
          const ours = this.board.members.length>1
          if (established!==ours ? ours : since>this.since ||
            (since===this.since && from>this.leader)) return
        } else if (revision<this.revision || since!==this.since) return
        else if (revision===this.revision && member(this.board,this.id)) return
        const pending = findTable(this.board,this.id)
        const wanted = pending && !pending.game ? this.board.tables.indexOf(pending) : -1
        this.board = board
        this.since = since
        this.revision = revision
        if (!member(board,this.id)) {
          this.post({kind:'join',name:this.name},from)
          if (wanted>=0) this.post({kind:'request',request:{action:'sit',table:wanted}},from)
        } else this.display()
        return
      }
      case 'join':
        if (this.leader!==this.id) return
        if (member(this.board,from)) this.announce(from)
        else if (this.board.members.length>=CAPACITY) this.post({kind:'full'},from)
        else if (admit(this.board,from,packet.name)) this.publish()
        return
      case 'full':
        if (from===this.leader && !member(this.board,this.id)) this.fail('roomFull')
        return
      case 'leave':
        this.remove(from)
        return
      case 'here':
        if (this.leader===this.id && !member(this.board,from)) this.announce(from)
        return
      case 'request':
        if (this.leader===this.id && applyRequest(this.board,from,packet.request)) this.publish()
        return
      case 'route':
        if (this.leader===this.id && this.allowed(from,packet.to,packet.packet)) {
          this.post({kind:'via',from,packet:packet.packet},packet.to)
        }
        return
      case 'via':
        if (from===this.leader) this.deliver(packet.from,packet.packet)
        return
      case 'duel':
      case 'screen':
        this.deliver(from,packet)
    }
  }

  private allowed(from: string, to: string, packet: Data) {
    if (!packet || typeof packet.data!=='string' || packet.data.length>4096 || from===to) return false
    const table = findTable(this.board,from)
    if (!table?.game || table.game!==packet.game) return false
    if (packet.kind==='duel') return table.seats.includes(to)
    return packet.kind==='screen' && member(this.board,to)?.watching===from
  }

  private deliver(from: string, packet: Data) {
    if (!this.allowed(from,this.id,packet)) return
    if (packet.kind==='duel') this.events.duel(packet.data)
    else this.events.screen(from,packet.data)
  }

  // Most traffic flows directly between the two players. If they can both
  // reach the room coordinator but not each other, use that peer as a relay.
  private send(to: string, packet: Data) {
    if (this.direct.has(to)) this.post(packet,to)
    else if (this.leader!==this.id) this.post({kind:'route',to,packet},this.leader)
  }

  request(request: Request) {
    if (this.closed || !this.ready) return
    if (this.leader!==this.id) this.post({kind:'request',request},this.leader)
    else if (applyRequest(this.board,this.id,request)) this.publish()
  }

  duel(game: string, data: string) {
    const table = findTable(this.board,this.id)
    if (!table?.game || game!==table.game) return
    const opponent = table.seats.find(id => id!==this.id)!
    this.send(opponent,{kind:'duel',game,data})
  }

  stream(game: string, data: string) {
    if (findTable(this.board,this.id)?.game!==game) return
    const packet: Data = {kind:'screen',game,data}
    const receivers: string[] = []
    for (const p of this.board.members) {
      if (p.watching!==this.id) continue
      if (this.direct.has(p.id)) receivers.push(p.id)
      else this.send(p.id,packet)
    }
    // Trystero encodes the message once for all direct spectators.
    if (receivers.length) this.post(packet,receivers)
  }

  private fail(reason: 'roomFull' | 'lost') {
    this.close()
    this.events.failed(reason)
  }

  close = () => {
    if (this.closed) return
    this.post({kind:'leave'})
    this.closed = true
    window.clearTimeout(this.discovery)
    window.clearInterval(this.heartbeat)
    window.removeEventListener('pagehide',this.close)
    closing = this.leave().catch(() => {})
  }
}
