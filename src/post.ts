import { by } from './editor'
import type { Portraits } from './face3d'
import { localized, t } from './i18n'
import { resultUrl } from './result'
import type { Figure } from './types'

interface Post {
  final: Figure
  text: string
  url: string
  file?: File
  objectUrl?: string
}

export function setupPost(scene: Portraits) {
  const sheet = by<HTMLDialogElement>('#post-sheet')
  const preview = by<HTMLImageElement>('#post-preview')
  const status = by('#post-status')
  const link = by<HTMLAnchorElement>('#post-url')
  const share = by<HTMLButtonElement>('#post-share')
  const web = by<HTMLButtonElement>('#post-web')
  const hint = by('#share-hint')
  const attach = by('#attach-hint')
  let post: Post | undefined
  let job: AbortController | undefined

  function stop() {
    job?.abort()
    job = undefined
  }

  function reset() {
    stop()
    if (sheet.open) sheet.close()
    preview.removeAttribute('src')
    if (post?.objectUrl) URL.revokeObjectURL(post.objectUrl)
    post = undefined
  }

  function set(final: Figure, code: string, verdict: string) {
    reset()
    const text = localized(
      '2人で3分間、同じキャラを作った結果は……'+verdict+'！\n#キャラクリバトル',
      verdict+'! Here’s the avatar we made together in 3 minutes.\n#AvatarClash'
    )
    post = {final:{...final},text,url:resultUrl(code)}
  }

  function payload(data: Post) {
    // Keep the result link in the text for apps that accept just one file and a caption.
    return {files:[data.file!],text:data.text+'\n'+data.url}
  }

  function ready(data: Post) {
    preview.src = data.objectUrl!
    preview.hidden = false
    status.textContent = ''
    let canShare = false
    try {
      canShare = !!navigator.share && !!navigator.canShare?.(payload(data))
    } catch {
      // Some embedded browsers expose sharing but reject file capability checks.
    }
    share.hidden = hint.hidden = !canShare
    share.disabled = false
    web.disabled = false
    web.className = canShare ? 'match' : 'play'
  }

  async function open() {
    const data = post
    if (!data || sheet.open) return
    stop()
    by('#post-text').textContent = data.text
    link.href = data.url
    link.textContent = new URL(data.url).hostname
    preview.alt = t('turntable')
    preview.hidden = true
    web.disabled = true
    web.textContent = t('postWeb')
    share.hidden = hint.hidden = true
    attach.hidden = false
    status.textContent = t('makingGif')
    sheet.showModal()
    if (data.file) return ready(data)
    const task = job = new AbortController()
    try {
      const { turntableGif } = await import('./turntable')
      const file = await turntableGif(scene,data.final,task.signal,percent => {
        status.textContent = t('makingGif')+' '+percent+'%'
      })
      if (task.signal.aborted || post!==data) return
      data.file = file
      data.objectUrl = URL.createObjectURL(file)
      ready(data)
    } catch {
      if (task.signal.aborted || post!==data) return
      status.textContent = t('gifFailed')
      web.disabled = false
      web.className = 'play'
      web.textContent = t('postOnly')
      attach.hidden = true
    } finally {
      if (job===task) job = undefined
    }
  }

  by('#btn-post').onclick = open
  by('#post-close').onclick = () => {
    stop()
    sheet.close()
  }
  sheet.oncancel = stop

  share.onclick = async () => {
    const data = post
    if (!data?.file) return
    share.disabled = true
    try {
      await navigator.share(payload(data))
    } catch (error) {
      if (post!==data || (error instanceof DOMException && error.name==='AbortError')) return
      share.hidden = hint.hidden = true
      web.className = 'play'
    } finally {
      share.disabled = false
    }
  }

  web.onclick = () => {
    if (!post) return
    // Web Intent accepts the caption and URL. The attachment must come from
    // the user, so offer the real GIF in the same click that opens the composer.
    if (post.file && post.objectUrl) {
      const download = document.createElement('a')
      download.href = post.objectUrl
      download.download = post.file.name
      download.click()
    }
    const intent = new URL('https://x.com/intent/tweet')
    intent.searchParams.set('text',post.text)
    intent.searchParams.set('url',post.url)
    window.open(intent.href,'_blank','noopener,noreferrer')
  }
  return {set,reset}
}
