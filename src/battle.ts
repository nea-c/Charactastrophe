import { Cpu, type Sight } from './vision'
import {
  BREAK_COUNT, canBreak, Match, MATCH_MS, PHOTO_COUNT, READY_MS,
  type Breaks, type Command, type Input, type Side
} from './match'
import { connect, type Link, type Mode } from './network'
import { bounded, isKey, keys, shapePage, type Key, type Difficulty, type Figure } from './types'

const MATCH_FOUND_MS = 3000

interface Events {
  connected: (opponent?: string) => void
  start: (match: Match, side: Side) => void
  observe: (goal: Match['figure']) => Sight
  time: (elapsed: number) => void
  update: (match: Match, side: Side) => void
  finish: (match: Match, side: Side) => void
  again: () => void
  disconnected: () => void
}
export interface State {
  inputs: [Input,Input]
  values: number[]
  breaks: Breaks
  final: boolean
  snapshots?: number[][]
}

type Message =
  | {kind:'ping', sent:number}
  | {kind:'pong', sent:number, now:number}
  | {kind:'start', seed:number, start:number}
  | {kind:'again', seed:number}
  | {kind:'intent', seed:number, seq:number, input:Command}
  | ({kind:'state', seed:number, rev:number, ack:number} & State)

function validInput(o: Input, opened?: Set<Key>) {
  if (!o || typeof o!=='object' || 'action' in o) return false
  const {key,value} = o
  if (key===null) return value===0
  return isKey(key) && Number.isInteger(value) && bounded(key,value,!opened || opened.has(key))===value
}

function validCommand(o: Command) {
  if (!o || typeof o!=='object') return false
  return 'action' in o ? o.action==='break' && shapePage.has(o.key) : validInput(o)
}

function validBreaks(lists: unknown): lists is Breaks {
  return Array.isArray(lists) && lists.length===2 &&
    lists.every(list => Array.isArray(list) && list.length<=BREAK_COUNT &&
      list.every((key,i) => isKey(key) && canBreak(list.slice(0,i),key)))
}

function validValues(list: unknown, opened: Set<Key>): list is number[] {
  return Array.isArray(list) && list.length===keys.length &&
    list.every((v,i) => Number.isInteger(v) && bounded(keys[i],v,opened.has(keys[i]))===v)
}

function asFigure(values: number[]): Figure {
  return Object.fromEntries(keys.map((key,i) => [key,values[i]])) as Figure
}

export function applyState(m: Match, packet: State): boolean {
  if (typeof packet.final!=='boolean') return false
  if (!validBreaks(packet.breaks)) return false
  const opened = new Set(packet.breaks.flat())
  if (!Array.isArray(packet.inputs) || packet.inputs.length!==2 ||
    !packet.inputs.every(o => validInput(o,opened))) return false
  if (!validValues(packet.values,opened)) return false
  if (packet.final) {
    const shots = packet.snapshots
    if (!Array.isArray(shots) || shots.length!==PHOTO_COUNT-1 || !shots.every(values => validValues(values,opened))) return false
    m.snapshots.splice(0,m.snapshots.length,...shots.map(asFigure))
  }
  m.restoreBreaks(packet.breaks)
  keys.forEach((k,i) => { m.figure[k] = packet.values[i] })
  m.inputs[0] = packet.inputs[0]
  m.inputs[1] = packet.inputs[1]
  return true
}

export function stateOf(m: Match, final: boolean): State {
  return {
    breaks:m.breaks,
    inputs:m.inputs,
    values:keys.map(k => m.figure[k]),
    snapshots:final ? m.snapshots.map(p => keys.map(k => p[k])) : undefined,
    final
  }
}

export class Battle {
  private link?: Link
  private match?: Match
  private cpu?: Cpu
  private side: Side = 0
  private startAt = 0
  private timer = 0
  private foundUntil = 0
  private roundTimer = 0
  private ended = false
  private closed = false
  private requested = false
  private accepted = false
  private sequence = 0
  private revision = 0
  private pending: Array<{seq:number,input:Command,elapsed:number}> = []
  private retry = 0
  private pingSent?: number
  private probes = 0
  private delay = Infinity
  private offset = 0

  constructor(private events: Events, private difficulty?: Difficulty) {}

  open(mode: Mode | 'cpu', word: string, name: string) {
    if (mode === 'cpu') {
      this.events.connected()
      this.newRound()
      return
    }
    this.link = connect(mode,word,name,{
      connected: (host,opponent) => this.paired(host,opponent),
      received: message => this.message(message),
      disconnected: () => {
        this.close()
        this.events.disconnected()
      }
    })
  }

  joinTable(host: boolean, send: (message: string) => void) {
    this.link = {send,close:() => {}}
    this.paired(host)
  }

  private paired(host: boolean, opponent?: string) {
    this.side = host ? 0 : 1
    this.events.connected(opponent)
    if (host) {
      this.foundUntil = performance.now()+MATCH_FOUND_MS
      this.syncClocks()
    }
  }

  message(message: string) {
    let packet: Message
    try { packet = JSON.parse(message) } catch { return }
    if (packet && typeof packet==='object' && !this.closed) this.receive(packet)
  }

  private send(packet: Message) {
    this.link?.send(JSON.stringify(packet))
  }

  private syncClocks() {
    this.probes = 0
    this.delay = Infinity
    this.ping()
  }

  private ping() {
    // A guest may receive its seat assignment just after the first ping.
    window.clearTimeout(this.retry)
    const sent = this.pingSent = performance.now()
    this.retry = window.setTimeout(() => this.ping(),1100)
    this.send({kind:'ping',sent})
  }

  private receive(packet: Message) {
    if (packet.kind === 'ping' && this.side === 1 && Number.isFinite(packet.sent)) {
      this.send({kind:'pong',sent:packet.sent,now:performance.now()})
      return
    }
    if (packet.kind === 'pong' && this.side === 0 && this.probes < 3) {
      if (this.pingSent===undefined || packet.sent!==this.pingSent || !Number.isFinite(packet.now)) return
      this.pingSent = undefined
      window.clearTimeout(this.retry)
      const now = performance.now()
      const rtt = now-packet.sent
      if (rtt < this.delay) {
        this.offset = packet.now-(packet.sent+now)*.5
        this.delay = rtt
      }
      if (++this.probes === 3) this.newRound()
      else this.ping()
      return
    }
    if (packet.kind === 'start' && this.side === 1 && (!this.match || (this.ended && this.requested))) {
      if (Number.isInteger(packet.seed) && Number.isFinite(packet.start)) this.begin(packet.seed,packet.start)
      return
    }
    const m = this.match
    if (!m || !('seed' in packet) || packet.seed !== m.seed) return
    if (packet.kind === 'again' && this.ended) {
      this.accepted = true
      this.events.again()
      if (this.side === 0 && this.requested) this.syncClocks()
      return
    }
    if (this.ended) return
    if (packet.kind === 'intent' && this.side === 0 && validCommand(packet.input)) {
      if (!Number.isSafeInteger(packet.seq) || packet.seq <= this.sequence) return
      this.sequence = packet.seq
      const elapsed = performance.now()-this.startAt
      if (this.playing(elapsed)) {
        m.capture(elapsed)
        m.apply(1,packet.input,elapsed)
        this.events.update(m,0)
      }
      this.snapshot(false)
    }
    if (packet.kind === 'state' && this.side === 1) {
      if (!Number.isSafeInteger(packet.rev) || packet.rev <= this.revision) return
      if (!Number.isSafeInteger(packet.ack) || packet.ack<0 || packet.ack>this.sequence) return
      if (!applyState(m,packet)) return
      this.revision = packet.rev
      if (packet.final) {
        this.done(m)
        return
      }
      // Local feedback is immediate. Reapply only requests the host has not processed yet.
      this.pending = this.pending.filter(change => change.seq > packet.ack)
      for (const {input,elapsed} of this.pending) {
        m.apply(1,input,elapsed)
      }
      this.events.update(m,1)
    }
  }

  private newRound() {
    if (this.closed) return
    // Only the host delays the start packet. The guest still follows its
    // synchronized timestamp, without adding a second wait on receipt.
    const remaining = this.foundUntil-performance.now()
    if (remaining>0) {
      this.roundTimer = window.setTimeout(() => this.newRound(),Math.ceil(remaining))
      return
    }
    this.foundUntil = 0
    const seed = crypto.getRandomValues(new Uint32Array(1))[0]
    const start = performance.now()+READY_MS
    this.send({kind:'start',seed,start:start+this.offset})
    this.begin(seed,start)
  }

  private begin(seed: number, start: number) {
    this.ended = false
    this.accepted = this.requested = false
    this.pending = []
    this.sequence = this.revision = 0
    this.startAt = start
    this.match = new Match(seed)
    if (this.difficulty) {
      this.cpu = new Cpu(this.difficulty,this.events.observe(this.match.goal[1]))
      this.startAt = performance.now()+READY_MS
    }
    this.events.start(this.match,this.side)
    this.events.update(this.match,this.side)
    this.tick()
    this.timer = window.setInterval(() => this.tick(),25)
  }

  private tick() {
    const m = this.match
    if (!m || this.closed || this.ended) return
    const elapsed = performance.now()-this.startAt
    if (this.side===0) m.capture(elapsed)
    this.events.time(Math.min(MATCH_MS,elapsed))
    if (elapsed >= MATCH_MS) {
      if (this.side === 0) {
        this.snapshot(true)
        this.done(m)
      }
      return
    }
    if (elapsed < 0 || !this.cpu) return
    const key = this.cpu.nextBreak(elapsed,m.breaks[1])
    if (key) {
      m.apply(1,{action:'break',key},elapsed)
      this.cpu.retarget(this.events.observe(m.goal[1]),key,elapsed)
      this.events.update(m,this.side)
    }
    const move = this.cpu.tick(m.figure,elapsed)
    if (move) {
      m.apply(1,move,elapsed)
      this.events.update(m,this.side)
    }
  }

  private done(m: Match) {
    window.clearInterval(this.timer)
    this.ended = true
    this.events.time(MATCH_MS)
    this.events.finish(m,this.side)
  }

  elapsed() {
    return performance.now()-this.startAt
  }

  playing(t = this.elapsed()) {
    return !!this.match && !this.closed && !this.ended && t>=0 && t<MATCH_MS
  }

  private snapshot(final: boolean) {
    const m = this.match
    if (!m || !this.link) return
    this.send({
      kind:'state',seed:m.seed,rev:++this.revision,ack:this.sequence,...stateOf(m,final)
    })
  }

  activate(key: Key) {
    if (this.match && canBreak(this.match.breaks[this.side],key)) {
      this.submit({action:'break',key})
    }
  }

  move(key: Key | null, value = 0) {
    this.submit({key,value:key ? bounded(key,value,true) : 0})
  }

  private submit(input: Command) {
    const elapsed = this.elapsed()
    const m = this.match
    if (!m || !this.playing(elapsed)) return
    if (this.side===0) m.capture(elapsed)
    m.apply(this.side,input,elapsed)
    if (this.side===0) this.snapshot(false)
    else {
      const seq = ++this.sequence
      this.pending.push({seq,input,elapsed})
      this.send({kind:'intent',seed:m.seed,seq,input})
    }
    this.events.update(m,this.side)
  }

  rematch() {
    if (!this.ended || !this.match || this.closed || this.requested) return
    if (this.cpu) return this.newRound()
    this.requested = true
    this.send({kind:'again',seed:this.match.seed})
    if (this.side === 0 && this.accepted) this.syncClocks()
  }

  close() {
    this.closed = true
    window.clearTimeout(this.retry)
    window.clearTimeout(this.roundTimer)
    window.clearInterval(this.timer)
    this.link?.close()
  }
}
