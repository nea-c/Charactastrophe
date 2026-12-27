import { by } from './editor'
import type { Portraits } from './face3d'
import { localized, t } from './i18n'
import { resultUrl } from './result'
import type { Figure } from './types'

export function preparePost(scene: Portraits, final: Figure, code: string, verdict: string) {
  const intent = new URL('https://x.com/intent/tweet')
  intent.searchParams.set('text',localized(
    '熾烈なキャラクリバトルの結果は……'+verdict+'！\n#キャラクリバトル',
    'Three minutes, two rivals, one avatar. The result… '+verdict+'!\n#AvatarClash'
  ))
  intent.searchParams.set('url',resultUrl(code))
  const button = by<HTMLButtonElement>('#btn-post')
  const hint = by('#post-hint')
  const paste = /Mac/i.test(navigator.platform) ? '⌘V' : 'Ctrl+V'
  const touch = matchMedia('(pointer: coarse)').matches
  let canCopy = false
  try {
    canCopy = !!navigator.clipboard?.write && typeof ClipboardItem!=='undefined' &&
      (!ClipboardItem.supports || ClipboardItem.supports('image/png'))
  } catch {
    // The text and link work even in webviews without clipboard access.
  }
  const label = by('#btn-post span')
  label.textContent = t('post')
  button.disabled = false
  hint.hidden = !canCopy
  hint.textContent = touch ? localized('長押しで顔を貼る','Hold to paste') :
    localized('顔を貼る '+paste,paste+' to paste')
  button.title = canCopy ? localized('完成した顔をコピーしてXを開きます。投稿欄に貼り付けてください。',
    'Copy the final portrait and open X. Paste the image into your post.') : ''
  const share = async () => {
    if (canCopy) {
      button.disabled = true
      try {
        // Keep the clipboard operation in this gesture even while the PNG encodes.
        const item = new ClipboardItem({'image/png':scene.portrait(final)})
        await navigator.clipboard.write([item])
      } catch {
        // Don't invite the user to paste the previous contents of their clipboard.
        if (button.onclick!==share) return
        canCopy = false
        button.title = ''
        label.textContent = localized('本文でXを開く','Text only')
        hint.textContent = localized('画像コピー失敗','Copy failed')
        return
      } finally {
        if (button.onclick===share) button.disabled = false
      }
    }
    if (button.onclick===share) window.open(intent.href,'_blank','noopener,noreferrer')
  }
  button.onclick = share
}
