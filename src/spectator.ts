import { applyState, stateOf, type State } from './battle'
import type { Editor, Panel } from './editor'
import { Match, MATCH_MS, READY_MS } from './match'
import { groups } from './types'

interface Frame extends State {
  panel?: Panel
  elapsed: number
  seed: number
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
export function liveFrame(match: Match, elapsed: number, editor: Editor, final: boolean) {
  const frame: Frame = {
    ...stateOf(match,final),
    seed:match.seed,
    elapsed:final ? MATCH_MS : Math.min(MATCH_MS,Math.max(-READY_MS,Math.round(elapsed))),
    panel:final ? undefined : editor.panel()
  }
  return JSON.stringify(frame)
}

export function readFrame(data: string, previous?: Match) {
  let frame: Frame
  try { frame = JSON.parse(data) } catch { return }
  if (!frame || !Number.isInteger(frame.seed) || frame.seed<0 || frame.seed>0xffffffff ||
    !Number.isInteger(frame.elapsed) || frame.elapsed < -READY_MS || frame.elapsed>MATCH_MS) return
  if (frame.final ? frame.elapsed!==MATCH_MS : !frame.panel || !validPanel(frame.panel)) return
  const match = previous?.seed===frame.seed ? previous : new Match(frame.seed)
  if (!applyState(match,frame)) return
  return {match,elapsed:frame.elapsed,panel:frame.final ? undefined : frame.panel}
}
