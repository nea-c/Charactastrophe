import { DefaultLoadingManager } from 'three'

// Time offsets and natural decays in the mono foley track, in seconds.
const clips = {
  detent:[0,.045], tap:[.095,.191], snap:[.336,.37], clasp:[.756,.571],
  knock:[1.377,.221], answer:[1.648,.583], strike:[2.281,.866],
  bell:[3.197,.711], chime:[3.255,.56]
}
type Cue = keyof typeof clips

class Sound {
  private context?: AudioContext
  private master?: GainNode
  private track?: AudioBuffer
  private source?: Promise<void>
  private queued: AudioBufferSourceNode[] = []
  private lastTick = -Infinity
  private lastAction = -Infinity
  private lastStep = ''
  private quiet = false

  get muted() { return this.quiet }
  set muted(silent: boolean) {
    this.quiet = silent
    if (silent) this.cancelStart()
    if (this.master && this.context) {
      this.master.gain.setTargetAtTime(silent ? 0 : .83,this.context.currentTime,.008)
    }
  }

  prepare() {
    const url = DefaultLoadingManager.resolveURL('./models/foley.wav')
    // Decode during the model load so a first-click match has all three knocks.
    // An invite may connect before the first gesture, subject to browser autoplay.
    if (!window.OfflineAudioContext && !this.context) return
    this.source ??= fetch(url)
      .then(r => r.arrayBuffer())
      .then(data => (this.context ?? new OfflineAudioContext(1,1,24000)).decodeAudioData(data))
      .then(buffer => { this.track = buffer })
      .catch(() => { this.source = undefined })
  }

  unlock() {
    if (this.quiet || !window.AudioContext) return
    if (!this.context) {
      const ctx = this.context = new AudioContext()
      this.prepare()
      this.master = ctx.createGain()
      this.master.gain.value = .83
      this.master.connect(ctx.destination)
    }
    if (this.context.state === 'suspended') void this.context.resume()
  }

  private play(cue: Cue, volume: number, speed = 1, when = 0) {
    const ctx = this.context
    if (this.quiet || !ctx || !this.track || !this.master || document.hidden) return
    const source = ctx.createBufferSource()
    source.buffer = this.track
    source.playbackRate.value = speed
    const gain = ctx.createGain()
    gain.gain.value = volume
    source.connect(gain).connect(this.master)
    const [offset,duration] = clips[cue]
    source.start(when,offset,duration)
    return source
  }

  // Use the audio clock for the three existing taps and the one start hit.
  // A slow render should never cause two queued beats to play back-to-back.
  countIn(remainingMs: number) {
    if (!this.context || this.queued.length || !this.track || this.quiet || document.hidden) return
    // Never queue an entire countdown to play on the first gesture after it.
    if (this.context.state==='suspended') return
    const now = this.context.currentTime
    const start = now+remainingMs/1000
    for (let beat=Math.ceil(remainingMs/1000); beat>=0; beat--) {
      const when = start-beat
      if (when<now-.25) continue
      const node = beat ? this.play('knock',.30,1,Math.max(now,when)) :
        this.play('strike',.36,1,start)
      if (node) this.queued.push(node)
    }
  }

  cancelStart() {
    for (const node of this.queued) node.stop()
    this.queued.length = 0
  }

  select(confirm = false) {
    const now = performance.now()
    if (now-this.lastAction < 84) return
    this.lastAction = now
    this.play(confirm ? 'clasp' : 'tap',confirm ? .22 : .14,confirm ? .93 : .85)
  }

  step(key: string, value: number) {
    const now = performance.now()
    const step = key+'-'+Math.round(value/10)
    if (step === this.lastStep || now-this.lastTick < 135) return
    this.lastStep = step
    this.lastTick = now
    this.play('detent',.09,.82)
  }

  clash() { this.play('snap',.15,.72) }
  ready() {
    // An invite URL can join automatically, before a button has unlocked audio.
    if (this.quiet || document.hidden) return
    this.unlock()
    const ctx = this.context
    if (!ctx) return
    const now = ctx.currentTime
    const hit = this.play('strike',.20,1.55,now)
    const ring = this.play('chime',.25,.57,now)
    if (hit) this.queued.push(hit)
    if (ring) this.queued.push(ring)
  }
  urgent() { this.play('answer',.33,.98) }
  end() { this.play('bell',.32,.74) }
}

export const sound = new Sound()
