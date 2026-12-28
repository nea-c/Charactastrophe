import { by } from './editor'
import type { Portraits } from './face3d'
import { localized, t } from './i18n'
import { resultUrl, type MatchSource } from './result'
import type { Figure } from './types'

export function matchLabel(source: MatchSource) {
  if (source.mode==='cpu') return {kind:t('cpuMatch'),detail:t(source.difficulty)}
  const mode = source.mode==='room' ? 'customRoom' : source.mode==='quick' ? 'quick' : 'localMatch'
  return {kind:t('humanMatch'),detail:t(mode)}
}

export function preparePost(source: MatchSource, code: string, verdict: string) {
  const intent = new URL('https://x.com/intent/tweet')
  const intro = source.mode==='cpu' ? localized(
    '【'+t('cpuMatch')+'】難易度「'+t(source.difficulty)+'」\n',
    t('cpuMatch')+' ('+t(source.difficulty)+')\nThree minutes, one avatar. '
  ) : localized('他プレイヤーとの','Three minutes against another player. ')
  intent.searchParams.set('text',intro+localized(
    '熾烈なキャラクリバトルの結果は……'+verdict+'！\n#キャラクリバトル',
    'The result… '+verdict+'!\n#AvatarClash'
  ))
  intent.searchParams.set('url',resultUrl(code))
  by('#btn-post').onclick = () => window.open(intent.href,'_blank','noopener,noreferrer')
}

export function prepareImage(scene: Portraits, final: Figure) {
  const button = by<HTMLButtonElement>('#btn-copy-image')
  const label = by('#btn-copy-image span')
  const hint = by('#copy-hint')
  const paste = /Mac/i.test(navigator.platform) ? '⌘V' : 'Ctrl+V'
  const help = matchMedia('(pointer: coarse)').matches ? localized('長押しで貼り付け','Hold to paste') :
    localized(paste+'で貼り付け',paste+' to paste')
  const ready = () => {
    label.textContent = t('copyImage')
    hint.textContent = help
    hint.hidden = false
  }
  ready()
  try {
    if (!navigator.clipboard?.write || typeof ClipboardItem==='undefined' ||
      (ClipboardItem.supports && !ClipboardItem.supports('image/png'))) throw new Error()
  } catch {
    hint.textContent = t('noClipboard')
    button.disabled = true
    return
  }
  let reset = 0
  const copy = async () => {
    window.clearTimeout(reset)
    button.disabled = true
    label.textContent = t('copyingImage')
    hint.hidden = true
    try {
      // Request clipboard access during the click, before rendering the PNG.
      const png = Promise.resolve().then(() => scene.resultImage(final))
      const write = navigator.clipboard.write([new ClipboardItem({'image/png':png})])
      await Promise.all([write,png])
      if (button.onclick!==copy) return
      label.textContent = t('copiedImage')
      hint.textContent = help
      reset = window.setTimeout(() => {
        if (button.onclick===copy) ready()
      },2200)
    } catch {
      if (button.onclick!==copy) return
      label.textContent = t('copyFailed')
      hint.textContent = t('retryCopy')
    } finally {
      if (button.onclick===copy) {
        hint.hidden = false
        button.disabled = false
      }
    }
  }
  button.onclick = copy
}
