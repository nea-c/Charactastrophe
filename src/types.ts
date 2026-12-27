export type Difficulty = 'easy' | 'normal' | 'hard'
export type CameraView = 'full' | 'upper' | 'legs' | 'face' | 'profile'
export const DEFAULT = {
  shoulders: 50, chest: 50, belly: 50, upperArm: 50, forearm: 50,
  height: 50, neck: 50, legs: 50, thigh: 50, calf: 50,
  eyeSize: 50, eyeGap: 50, eyeTilt: 50, browHeight: 50, browTilt: 50,
  noseHeight: 50, noseWidth: 50, noseTip: 50, mouthWidth: 50, lipSize: 50,
  headSize: 50, faceWidth: 50, cheeks: 50, jawWidth: 50, chin: 50,
  hair: 0, beard: 0,
  hairColor: 0x392820, beardColor: 0x392820, skin: 0xbb886b, shirt: 0x36475b, pants: 0x323334,
  gloss: 28, hairMetal: 0, hairGlow: 0, beardMetal: 0, beardGlow: 0,
  skinMetal: 0, skinGlow: 0,
  shirtMetal: 0, shirtGlow: 0, pantsMetal: 0, pantsGlow: 0
}

export type Figure = typeof DEFAULT
export type Key = keyof Figure
export const keys = Object.keys(DEFAULT) as Key[]
export const styles = [
  'ショート','刈り上げ','ボブ','ロング','ポニーテール','アフロ','横分け','オールバック',
  'ワンレン','三つ編み','坊主','モヒカン','ツインテール','お団子','リーゼント','爆発ヘア',
  'マッシュ','ちょんまげ','縦ロール','ツノヘア'
]
export const shaved = 10
export const hairOrder = [
  shaved,0,1,6,7,
  16,2,8,3,4,
  9,17,5,11,14,
  12,13,18,19,15
]
export const beards = [
  'なし','口ヒゲ','あごヒゲ','フルヒゲ','無精ヒゲ',
  'ペンシル','八の字','カイゼル','垂れヒゲ','セイウチ',
  '口下ヒゲ','囲みヒゲ','もみあげ','頬ヒゲ','ラインヒゲ',
  '山羊ヒゲ','二股ヒゲ','三つ編みヒゲ','ロングヒゲ','仙人ヒゲ'
]
export const choices = { hair: styles, beard: beards }
export type Choice = keyof typeof choices
export const finishes = {
  hairColor: ['hairMetal','hairGlow'],
  beardColor: ['beardMetal','beardGlow'],
  skin: ['skinMetal','skinGlow'],
  shirt: ['shirtMetal','shirtGlow'],
  pants: ['pantsMetal','pantsGlow']
} as const
export type Paint = keyof typeof finishes
export const paints = Object.keys(finishes) as Paint[]
export const isChoice = (key: Key): key is Choice => Object.hasOwn(choices,key)
export const isPaint = (key: Key): key is Paint => Object.hasOwn(finishes,key)
export const isStep = (key: Key) => isChoice(key) || isPaint(key)
export const minimum = (key: Key, extended = false) =>
  extended && shapePage.has(key) ? -100 : 0
export const limit = (key: Key, extended = false) =>
  isChoice(key) ? choices[key].length-1 : isPaint(key) ? 0xffffff : extended && shapePage.has(key) ? 200 : 100
export const bounded = (key: Key, value: number, extended = false) =>
  Math.max(minimum(key,extended), Math.min(limit(key,extended), Math.round(value)))
// Signed fraction beyond the ordinary range, from -1 to 1 for a slider.
export const excess = (value: number) => (value-Math.max(0,Math.min(100,value)))/100
export function isKey(value: unknown): value is Key {
  return typeof value === 'string' && Object.hasOwn(DEFAULT, value)
}

const metal: [string,string,string] = ['メタリック','なし','金属']
const glow: [string,string,string] = ['発光','なし','強い']
export const labels: Record<Key, [string, string, string]> = {
  shoulders: ['肩幅', '狭い', '広い'],
  chest: ['胸囲', '細い', '太い'],
  belly: ['お腹の張り', '平ら', '丸い'],
  upperArm: ['上腕の太さ', '細い', '太い'],
  forearm: ['前腕の太さ', '細い', '太い'],
  height: ['身長', '低い', '高い'],
  neck: ['首の長さ', '短い', '長い'],
  legs: ['脚の長さ', '短い', '長い'],
  thigh: ['太ももの太さ', '細い', '太い'],
  calf: ['ふくらはぎの太さ', '細い', '太い'],
  eyeSize: ['目の大きさ', '小さい', '大きい'],
  eyeGap: ['目の間隔', '近い', '遠い'],
  eyeTilt: ['目尻の角度', '下げる', '上げる'],
  browHeight: ['眉の高さ', '低い', '高い'],
  browTilt: ['眉の角度', '下げる', '上げる'],
  noseHeight: ['鼻の高さ', '低い', '高い'],
  noseWidth: ['小鼻の幅', '狭い', '広い'],
  noseTip: ['鼻先の向き', '下向き', '上向き'],
  mouthWidth: ['口の幅', '狭い', '広い'],
  lipSize: ['唇の厚さ', '薄い', '厚い'],
  headSize: ['頭の大きさ', '小さい', '大きい'],
  faceWidth: ['顔の幅', '狭い', '広い'],
  cheeks: ['頬の丸み', 'こける', 'ふっくら'],
  jawWidth: ['あごの幅', '細い', '広い'],
  chin: ['あご先の位置', '引く', '出す'],
  hair: ['髪型', '', ''],
  hairColor: ['髪色', '', ''],
  beard: ['ヒゲ', '', ''],
  beardColor: ['ヒゲの色', '', ''],
  skin: ['肌色', '', ''],
  shirt: ['上着の色', '', ''],
  pants: ['ズボンの色', '', ''],
  gloss: ['肌のツヤ', 'マット', '光沢'],
  hairMetal: metal, beardMetal: metal, skinMetal: metal, shirtMetal: metal, pantsMetal: metal,
  hairGlow: glow, beardGlow: glow, skinGlow: glow, shirtGlow: glow, pantsGlow: glow
}
export interface Page {
  name: string
  view: CameraView
  items: Key[]
  paint?: Paint
}
export const groups: { name: string, icon: string, pages: Page[] }[] = [
  { name: '体格', icon: 'body', pages: [
    { name: '上半身', view: 'upper', items: ['shoulders','chest','belly','upperArm','forearm'] },
    { name: '全身・脚', view: 'full', items: ['height','neck','legs','thigh','calf'] }
  ] },
  { name: '顔', icon: 'face', pages: [
    { name: '目・眉', view: 'face', items: ['eyeSize','eyeGap','eyeTilt','browHeight','browTilt'] },
    { name: '鼻・口', view: 'face', items: ['noseHeight','noseWidth','noseTip','mouthWidth','lipSize'] },
    { name: '輪郭', view: 'face', items: ['headSize','faceWidth','cheeks','jawWidth','chin'] }
  ] },
  { name: '髪・ヒゲ', icon: 'hair', pages: [
    { name: '髪型', view: 'face', items: ['hair','hairColor'] },
    { name: 'ヒゲ', view: 'face', items: ['beard','beardColor'] }
  ] },
  { name: '色・質感', icon: 'skin', pages: [
    { name: '髪', view: 'face', paint:'hairColor', items: ['hairColor',...finishes.hairColor] },
    { name: 'ヒゲ', view: 'face', paint:'beardColor', items: ['beardColor',...finishes.beardColor] },
    { name: '肌', view: 'face', paint:'skin', items: ['skin','gloss',...finishes.skin] },
    { name: '上着', view: 'upper', paint:'shirt', items: ['shirt',...finishes.shirt] },
    { name: 'ズボン', view: 'legs', paint:'pants', items: ['pants',...finishes.pants] }
  ] }
]

// Shape categories share a single use across their tabs. Page identity is
// retained for restoring the earlier shared results.
export const shapeGroup = new Map<Key,'body' | 'face'>()
export const shapePage = new Map<Key,Page>()
for (const group of groups) {
  if (group.icon!=='body' && group.icon!=='face') continue
  for (const page of group.pages) {
    for (const key of page.items) {
      shapeGroup.set(key,group.icon)
      shapePage.set(key,page)
    }
  }
}
export const shapeKeys = Array.from(shapePage.keys())
