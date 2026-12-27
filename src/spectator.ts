import { applyState, stateOf, type State } from './battle'
import type { Editor, Panel } from './editor'
import { Match, MATCH_MS, READY_MS } from './match'
import { groups, keys } from './types'

interface Frame extends State {
  panel?: Panel
  elapsed: number
  seed: number
  seq?: number
}

interface Changes {
  seed: number
  seq: number
  edits: [number,number][]
  inputs?: [number,number][]
  panel?: Panel
  motion?: [number,number,number]
}

export interface Screen {
  match: Match
  panel?: Panel
  elapsed: number
  seq: number
  updated: boolean
}

function validPanel(panel: Panel) {
  if (!panel || !Number.isInteger(panel.category) || !Number.isInteger(panel.page)) return false
  const page = groups[panel.category]?.pages[panel.page]
  if (!page || (panel.active!==undefined && !page.items.includes(panel.active))) return false
  const c = panel.camera
  return !!c && ['full','legs','upper','face','profile'].includes(c.mode) &&
    (c.focus===undefined || c.focus==='hair' || c.focus==='beard') &&
    Number.isFinite(c.rotation) && Number.isFinite(c.pan) && Math.abs(c.pan)<=1 &&
    Number.isFinite(c.zoom) && c.zoom>=.6 && c.zoom<=5.2
}

// Serialize just the selected player's game view, never their desktop, a
// video stream or a screenshot. The receiver already has the same 3D assets.
export function liveFrame(match: Match, elapsed: number, editor: Editor, final: boolean, seq?: number) {
  const frame: Frame = {
    ...stateOf(match,final),
    seq,
    seed:match.seed,
    elapsed:final ? MATCH_MS : Math.min(MATCH_MS,Math.max(-READY_MS,Math.round(elapsed))),
    panel:final ? undefined : editor.panel()
  }
  return JSON.stringify(frame)
}

// A full frame starts each view and refreshes the clock. Between these, the
// player's resolved values include both simultaneous edits and guest feedback.
export class ViewStream {
  private sequence = 0
  private last?: State
  private panel?: Panel

  send(match: Match, elapsed: number, editor: Editor, final: boolean, full: boolean, compact: boolean) {
    const state = stateOf(match,final)
    const panel = final ? undefined : editor.panel()
    const before = this.last
    const last = this.panel
    const seq = this.sequence+1
    let data: string | undefined
    if (!full && panel && last && before && state.breaks.every((list,i) =>
      list.length===before.breaks[i].length && list.every((key,j) => key===before.breaks[i][j]))) {
      const edits: Changes['edits'] = []
      state.values.forEach((v,i) => {
        if (v!==before.values[i]) edits.push([i,v])
      })
      const inputChanged = state.inputs.some(({key,value},i) =>
        key!==before.inputs[i].key || value!==before.inputs[i].value)
      const {mode,focus,rotation,pan,zoom} = panel.camera
      const switched = panel.category!==last.category || panel.page!==last.page || panel.active!==last.active ||
        mode!==last.camera.mode || focus!==last.camera.focus
      const moved = rotation!==last.camera.rotation || pan!==last.camera.pan || zoom!==last.camera.zoom
      if (!edits.length && !inputChanged && !switched && !moved) return
      if (compact) {
        const changes: Changes = {seed:match.seed,seq,edits}
        // Use the same key indices as edits, with -1 for a released control.
        if (inputChanged) changes.inputs = state.inputs.map(({key,value}) => [key ? keys.indexOf(key) : -1,value])
        if (switched) changes.panel = panel
        else if (moved) changes.motion = [rotation,pan,zoom]
        data = JSON.stringify(changes)
      }
    }
    this.sequence = seq
    this.panel = panel
    // Match reuses the input slots and appends new breaks in place.
    this.last = {...state,inputs:[...state.inputs],breaks:[[...state.breaks[0]],[...state.breaks[1]]]}
    return data ?? liveFrame(match,elapsed,editor,final,seq)
  }
}

export function readFrame(data: string, previous?: Screen): Screen | undefined {
  let frame: Frame | Changes
  try { frame = JSON.parse(data) } catch { return }
  if (!frame || !Number.isInteger(frame.seed) || frame.seed<0 || frame.seed>0xffffffff) return
  const seq = frame.seq ?? 0
  if (frame.seq!==undefined && (!Number.isSafeInteger(seq) || seq<1 || seq<=(previous?.seq ?? 0))) return
  const same = previous?.match.seed===frame.seed
  if ('edits' in frame) {
    // On a gap (e.g. switching from a relay to a direct link), wait for
    // the next full frame instead of applying edits against the wrong base.
    if (!same || !previous.panel || seq!==previous.seq+1 || !Array.isArray(frame.edits) ||
      frame.edits.length>keys.length) return
    const {match,elapsed} = previous
    let panel = previous.panel
    if (frame.panel!==undefined) panel = frame.panel
    if (frame.motion!==undefined) {
      if (frame.panel!==undefined || !Array.isArray(frame.motion) || frame.motion.length!==3) return
      const [rotation,pan,zoom] = frame.motion
      panel = {...panel,camera:{...panel.camera,rotation,pan,zoom}}
    }
    if (!validPanel(panel)) return
    const updated = frame.edits.length>0 || frame.inputs!==undefined
    if (updated) {
      const state = stateOf(match,false)
      for (const pair of frame.edits) {
        if (!Array.isArray(pair) || pair.length!==2 || !Number.isInteger(pair[0]) ||
          pair[0]<0 || pair[0]>=keys.length) return
        state.values[pair[0]] = pair[1]
      }
      if (frame.inputs!==undefined) {
        if (!Array.isArray(frame.inputs) || frame.inputs.length!==2) return
        state.inputs = [...state.inputs]
        for (const side of [0,1] as const) {
          const pair = frame.inputs[side]
          if (!Array.isArray(pair) || pair.length!==2 || !Number.isInteger(pair[0]) ||
            pair[0]<-1 || pair[0]>=keys.length) return
          state.inputs[side] = {key:pair[0]===-1 ? null : keys[pair[0]],value:pair[1]}
        }
      }
      if (!applyState(match,state)) return
    }
    return {match,elapsed,panel,seq,updated}
  }
  if (!Number.isInteger(frame.elapsed) || frame.elapsed < -READY_MS || frame.elapsed>MATCH_MS) return
  if (frame.final ? frame.elapsed!==MATCH_MS : !frame.panel || !validPanel(frame.panel)) return
  if (same && (!previous.panel || frame.elapsed<previous.elapsed)) return
  const match = same ? previous.match : new Match(frame.seed)
  if (!applyState(match,frame)) return
  return {match,elapsed:frame.elapsed,panel:frame.final ? undefined : frame.panel,seq,updated:true}
}
