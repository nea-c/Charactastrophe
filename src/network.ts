import type { Room } from 'trystero/mqtt'
import { validName } from './identity'
import { RELEASE } from './version'

export type Mode = 'quick' | 'local'
export interface Link {
  send: (msg: string) => void
  close: () => void
}
interface Events {
  connected: (host: boolean, name: string) => void
  received: (msg: string) => void
  disconnected: () => void
}

type Packet = {
  kind: 'hello' | 'offer' | 'accept' | 'paired' | 'busy' | 'bye' | 'pulse' | 'data'
  data?: string
  name?: string
}

// Isolate releases before peer discovery, including same-browser play.
const appId = 'face-tug-p2p-3d-v12-'+RELEASE

export function peerConfig() {
  // Trystero closes the channel and the peer in succession. Allow the web
  // browser to finish the channel shutdown before releasing its transport.
  class GamePeer extends RTCPeerConnection {
    private stream?: RTCDataChannel
    private closing = false

    constructor(config?: RTCConfiguration) {
      super(config)
      this.addEventListener('datachannel', e => { this.stream = e.channel })
    }

    override createDataChannel(label: string, options?: RTCDataChannelInit) {
      this.stream = super.createDataChannel(label,options)
      return this.stream
    }

    override close() {
      const dc = this.stream
      if (this.closing) return
      this.closing = true
      if (dc?.readyState !== 'closing' || this.connectionState !== 'connected') {
        super.close()
        return
      }
      const fallback = window.setTimeout(() => super.close(),1100)
      dc.addEventListener('close',() => {
        window.clearTimeout(fallback)
        super.close()
      },{once:true})
    }
  }
  return {appId, rtcPolyfill:GamePeer}
}

export function connect(mode: Mode, word: string, name: string, events: Events): Link {
  const key = word.trim().toLowerCase()
  let id = Array.from(crypto.getRandomValues(new Uint32Array(4)),n => n.toString(36)).join('')
  let partner = ''
  let reserved = ''
  let expires = 0
  let seen = 0
  let closed = false
  const joined = new Map<string,number>()
  let room: Room | undefined
  let channel: BroadcastChannel | undefined
  let post: (msg: Packet,to?: string) => void = () => {}

  function link(peer: string, opponent: string) {
    partner = peer
    reserved = ''
    seen = performance.now()
    events.connected(id < peer,opponent)
  }

  function receive(msg: Packet, from: string) {
    if (closed || from === id || !from || typeof msg?.kind !== 'string') return
    const now = performance.now()
    if (partner) {
      if (from !== partner) {
        if (msg.kind === 'offer') post({kind:'busy'},from)
        return
      }
      seen = now
      if (msg.kind === 'data' && typeof msg.data === 'string') events.received(msg.data)
      if (msg.kind === 'bye') breakLink()
      if (msg.kind === 'accept' && id < from) post({kind:'paired',name},from)
      return
    }
    if (reserved && now > expires) reserved = ''
    if (reserved && from !== reserved) {
      if (msg.kind === 'offer') post({kind:'busy'},from)
      return
    }
    if (msg.kind === 'hello' && id < from) {
      reserved = from
      expires = now+2800
      post({kind:'offer'}, from)
    } else if (msg.kind === 'offer' && from < id) {
      reserved = from
      expires = now+2800
      post({kind:'accept',name},from)
    } else if (msg.kind === 'accept' && reserved === from && id < from && validName(msg.name)) {
      post({kind:'paired',name},from)
      link(from,msg.name)
    } else if (msg.kind === 'paired' && reserved === from && from < id && validName(msg.name)) {
      link(from,msg.name)
    } else if ((msg.kind === 'busy' || msg.kind === 'bye') && reserved === from) {
      reserved = ''
    }
  }

  const hello = () => {
    if (mode==='local') return post({kind:'hello'})
    const now = performance.now()
    for (const [peer,ready] of joined) {
      if (now>=ready) post({kind:'hello'},peer)
    }
  }
  if (mode === 'local') {
    channel = new BroadcastChannel(appId+'-'+key)
    post = (msg,to) => channel?.postMessage({msg,to,from:id})
    channel.onmessage = e => {
      if (!e.data?.to || e.data.to === id) receive(e.data.msg,e.data.from)
    }
    hello()
  } else {
    // Only load MQTT for WebRTC matchmaking. All game packets use the selected peer.
    void import('trystero/mqtt').then(({joinRoom,selfId}) => {
      if (closed) return
      id = selfId
      const config = peerConfig()
      room = joinRoom(config,'quick')
      const [send,listen] = room.makeAction<Packet>('game')
      post = (msg,to) => {
        void send(msg,to).catch(() => {
          if (!closed && to && partner === to) breakLink()
        })
      }
      listen(receive)
      room.onPeerJoin(peer => {
        // Concurrent relay offers can briefly open competing channels. Let
        // Trystero retire duplicates before sending the first game packet.
        if (!closed && !partner) joined.set(peer,performance.now()+160)
      })
      room.onPeerLeave(peer => {
        joined.delete(peer)
        if (closed) return
        if (partner === peer) breakLink()
        if (reserved === peer) reserved = ''
      })
    }).catch(() => breakLink())
  }

  let pulse = 0
  const timer = window.setInterval(() => {
    if (closed) return
    const now = performance.now()
    if (partner) {
      if (now-seen>18000) return breakLink()
      if (now-pulse>=2000) {
        pulse = now
        post({kind:'pulse'},partner)
      }
    } else if (!reserved || now>expires) {
      reserved = ''
      hello()
    }
  },500)

  function close() {
    if (closed) return
    if (channel && (partner || reserved)) post({kind:'bye'},partner || reserved)
    closed = true
    window.clearInterval(timer)
    channel?.close()
    void room?.leave().catch(() => {})
    window.removeEventListener('pagehide',close)
  }
  function breakLink() {
    if (closed) return
    close()
    events.disconnected()
  }
  window.addEventListener('pagehide',close)
  return {
    send(data) {
      if (!closed && partner) post({kind:'data',data},partner)
    },
    close
  }
}
