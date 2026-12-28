export interface Identity {
  name: string
  streamer: boolean
}

const preference = 'face-tug-p2p.identity'
export const HIDDEN_NAME = '***'

// The room sends all ten names in the same 8192-character packet. Reserve
// space for seats, peer identifiers and JSON escaping in the transmitted name.
const wireLength = 256

export function nickname(value: unknown) {
  if (typeof value!=='string') return ''
  const text = value.replace(/[\p{Cc}\p{Cs}\p{Bidi_Control}]/gu,'').trim()
  return /[^\s\p{Default_Ignorable_Code_Point}]/u.test(text) ? text : ''
}

export function displayName(value: string) {
  const name = nickname(value)
  if (name.length<=wireLength) return name
  return name.slice(0,wireLength-1).replace(/[\uD800-\uDBFF]$/,'')+'…'
}

export function validName(value: unknown): value is string {
  return typeof value==='string' && !!value && value.length<=wireLength && value===nickname(value)
}

export function loadIdentity(): Identity {
  try {
    const saved = JSON.parse(localStorage.getItem(preference) ?? 'null')
    return {name:nickname(saved?.name),streamer:saved?.streamer===true}
  } catch {
    return {name:'',streamer:false}
  }
}

export function saveIdentity(identity: Identity) {
  try {
    localStorage.setItem(preference,JSON.stringify(identity))
  } catch {
    // The fields are also the in-memory settings when storage is unavailable.
  }
}
