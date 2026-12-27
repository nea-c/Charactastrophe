import { choices, labels, type Choice, type Key } from './types'

export type Language = 'ja' | 'en'
const preference = 'face-tug-p2p.language'
let language: Language = 'ja'

export function detectLanguage(preferred: readonly string[]): Language {
  for (const tag of preferred) {
    const code = tag.toLowerCase().split(/[-_]/,1)[0]
    if (code==='ja' || code==='en') return code
  }
  return 'en'
}

export function initialLanguage(): Language {
  try {
    const saved = localStorage.getItem(preference)
    if (saved==='ja' || saved==='en') return saved
  } catch {
    // Language selection also works when browser storage is blocked.
  }
  return detectLanguage([...(navigator.languages ?? []), navigator.language || ''])
}

export function localized<T>(ja: T, en: T): T {
  return language==='ja' ? ja : en
}

const messages = {
  title: ['キャラクリ', 'Avatar '],
  subtitle: ['バトル', 'Clash'],
  howToPlay: ['遊び方', 'How to Play'],
  myGoalBefore: ['突破前の目標', 'Original Target'],
  myGoalAfter: ['突破後の目標', 'New Target'],
  rulesTab: ['基本ルール', 'Rules'],
  sharedHeading: ['2人で1人のキャラを編集', 'One shared character'],
  sharedHelp: ['左のキャラを2人で同時に編集します。右に表示される目標は、プレイヤーごとに違います。', 'You both edit the avatar on the left. Each player has a different target on the right.'],
  goalHeading: ['制限時間は3分', 'Three minutes to win'],
  goalHelp: ['顔や体格、髪型を自分の目標に近づけましょう。時間切れの瞬間、より似ている方が勝ちです。', 'Match your target’s face, build and style. The closest match when time runs out wins.'],
  photosHeading: ['完成した姿を見比べる', 'Compare the results'],
  photosHelp: ['試合後は両者の目標を公開。1分、2分、完成時の姿を見比べられます。「Xにポスト」でコピーした完成顔は投稿欄に貼り付けられます。', 'Compare all three snapshots. Post on X copies the final portrait so you can paste it into your post.'],
  controlsTab: ['操作方法', 'Controls'],
  editHeading: ['部位を選んで調整', 'Choose a feature'],
  editHelp: ['体格と顔はスライダーで調整し、髪型とヒゲは一覧から選びます。色は外の輪で色相、内側の四角で鮮やかさと明るさを変えられます。', 'Use sliders for Body and Face. Choose hair and beards from the gallery. Pick a hue on the ring, then adjust saturation and brightness in the square.'],
  rivalHeading: ['赤い印は相手の操作', 'Red marks show rival edits'],
  rivalHelp: ['同時に動かしたスライダーは2人の中間の値に。髪型・ヒゲ・色は、最後に選んだ方が反映されます。', 'Shared sliders average both inputs. For hair, beards and colors, the last pick wins.'],
  cameraHeading: ['角度と大きさを変える', 'Move the camera'],
  cameraHelp: ['横ドラッグで回転、縦ドラッグで上下移動。ホイールやピンチで拡大・縮小できます。', 'Drag sideways to rotate or up and down to pan. Scroll or pinch to zoom.'],
  limitTab: ['限界突破', 'Limit Break'],
  usesHeading: ['体格と顔で1回ずつ', 'Once for Body, once for Face'],
  usesHelp: ['1人2回。使う順番は自由です。例えば「首の長さ」で使うと体格に「済」がつき、残りの1回は顔に使えます。', 'Each player gets two uses in any order. If you choose Neck Length, Body is marked as used. Your other use is for Face.'],
  extendHeading: ['目標が−100か200に変化', 'Your target jumps to −100 or 200'],
  extendHelp: ['項目名を選んで「限界突破」を押すと、自分の目標が変化。広がったゲージは最後まで2人とも動かせます。', 'Pick a feature, then press Limit Break. Only your target changes. Both players can use the wider slider until the end.'],
  doubleHeading: ['ゲージを動かして最大2倍', 'Move the slider for up to 2×'],
  doubleHelp: ['目標が200なら、時間切れのときに150まで近づけるとその項目でつく差は1.5倍、200で2倍です。', 'For a target of 200, finish at 150 for 1.5× the advantage on that feature, or at 200 for 2×.'],
  modesTab: ['対戦方法', 'Play Modes'],
  startHeading: ['CPUと対戦', 'Play vs. CPU'],
  startHelp: ['強さを選んで「CPUと対戦」を押します。', 'Choose a difficulty and select Play vs. CPU.'],
  quickHeading: ['クイックマッチ', 'Quick Match'],
  quickHelp: ['ニックネームを入力して「クイックマッチ」を押すと、自動で対戦相手を探します。「配信者モード」で対戦中やルームの相手の名前を隠せます。', 'Enter a nickname and choose Quick Match to find an opponent. Streamer Mode hides other players’ names in matches and rooms.'],
  friendHeading: ['カスタムルーム', 'Custom Room'],
  friendHelp: ['同じ合言葉で最大10人が入室。対戦台に2人が参加すると試合が始まります。観戦中はどちらの視点でも見られます。', 'Up to 10 players can enter with the same code. Join the same table to play, or watch a match and switch between both players’ views.'],
  language: ['言語', 'Language'],
  difficulty: ['CPUの強さ', 'CPU Difficulty'],
  easy: ['よわい', 'Easy'],
  normal: ['ふつう', 'Normal'],
  hard: ['むずかしい', 'Hard'],
  cpu: ['CPUと対戦', 'Play vs. CPU'],
  online: ['通信対戦', 'Multiplayer'],
  nickname: ['ニックネーム', 'Nickname'],
  required: ['入力必須', 'Required'],
  enterName: ['ニックネームを入力してください', 'Enter a nickname to play online.'],
  streamer: ['配信者モード', 'Streamer Mode'],
  hideNames: ['相手の名前を隠す', 'Hide other names'],
  quick: ['クイックマッチ', 'Quick Match'],
  roomCode: ['合言葉', 'Room Code'],
  join: ['入室', 'Enter'],
  customRoom: ['カスタムルーム', 'Custom Room'],
  tables: ['対戦台', 'Tables'],
  members: ['メンバー', 'Players'],
  me: ['あなた', 'You'],
  vacant: ['空席', 'Open'],
  sit: ['参加', 'Join'],
  stand: ['取消', 'Cancel'],
  standby: ['待機中', 'Idle'],
  seatWait: ['相手を待っています', 'Waiting for an opponent'],
  roomGuide: ['2人の参加で対戦開始', 'Two players start a match'],
  entering: ['入室中', 'Joining room'],
  roomFull: ['ルームが満員です', 'The room is full.'],
  watch: ['観戦', 'Watch'],
  watching: ['観戦中', 'Watching'],
  playing: ['対戦中', 'Playing'],
  finished: ['決着', 'Finished'],
  perspective: ['観戦視点', 'Player view'],
  backRoom: ['ルームに戻る', 'Back to Room'],
  copy: ['招待URLをコピー', 'Copy Invite Link'],
  cancel: ['戻る', 'Back'],
  model: ['キャラクターの3D表示', '3D character preview'],
  creation: ['キャラクター作成', 'Character Creation'],
  category: ['部位', 'Categories'],
  sound: ['効果音', 'Sound'],
  on: ['入', 'On'],
  off: ['切', 'Off'],
  rival: ['相手', 'Rival'],
  leave: ['退出', 'Exit'],
  current: ['編集中', 'Current'],
  time: ['残り時間', 'Time remaining'],
  target: ['目標', 'Target'],
  views: ['限界突破と視点', 'Limit Break and camera views'],
  limit: ['限界突破', 'Limit Break'],
  stock: ['残', 'left'],
  full: ['全身', 'Full'],
  upper: ['上半身', 'Torso'],
  legs: ['脚', 'Legs'],
  face: ['顔', 'Face'],
  profile: ['横顔', 'Profile'],
  drag: ['回転・上下移動', 'Rotate & Pan'],
  zoom: ['拡大・縮小', 'Zoom'],
  myTarget: ['自分の目標', 'Your Target'],
  complete: ['完成', 'Final'],
  theirTarget: ['相手の目標', 'Rival’s Target'],
  progress: ['経過写真', 'Snapshots'],
  post: ['Xにポスト', 'Post on X'],
  creatorTarget: ['投稿者の目標', 'Creator’s Target'],
  rematch: ['再戦', 'Rematch'],
  menu: ['対戦メニュー', 'Main Menu'],
  loading: ['モデルを読み込んでいます', 'Loading character…'],
  loadError: ['3Dモデルを読み込めませんでした。再読み込みしてください。', 'Couldn’t load the 3D model. Reload the page to try again.'],
  empty: ['合言葉を入力してください', 'Enter a room code.'],
  lost: ['接続が切れました', 'Connection lost.'],
  waitingLocal: ['別タブの参加を待っています', 'Waiting for the other tab…'],
  searching: ['対戦相手を探しています', 'Finding a match…'],
  connected: ['対戦相手が見つかりました', 'Opponent found'],
  localMatch: ['別タブ対戦', 'Local'],
  onlineMatch: ['オンライン対戦', 'Online'],
  copied: ['コピーしました', 'Link Copied'],
  draw: ['引き分け', 'Draw'],
  win: ['勝利', 'Victory'],
  loss: ['敗北', 'Defeat'],
  lastPhoto: ['3分・完成', '3 min · Final'],
  accept: ['再戦を受ける', 'Accept'],
  departed: ['相手が退出しました', 'Rival Left'],
  waitingRematch: ['相手を待っています', 'Waiting…'],
  faceOnly: ['顔のみ', 'Face only'],
  bodyOnly: ['体格のみ', 'Body only'],
  used: ['済', 'Used'],
  exhausted: ['使用済', 'All Used'],
  noUses: ['限界突破を使い切りました', 'No Limit Breaks left'],
  shapesOnly: ['体格・顔で使えます', 'Available in Body and Face'],
  ownBreak: ['突破済', 'Your Break'],
  theirBreak: ['相手が突破', 'Rival’s Break'],
  bothBreak: ['両者が突破', 'Both Used'],
  clash: ['同時操作', 'Both'],
  hue: ['色相', 'Hue'],
  sv: ['彩度と明るさ', 'Saturation and brightness']
} as const

export type Message = keyof typeof messages
export const t = (id: Message) => messages[id][language==='ja' ? 0 : 1]
export const gameTitle = () => t('title')+t('subtitle')

export function applyLanguage(next: Language, remember = false) {
  language = next
  if (remember) {
    try {
      localStorage.setItem(preference, next)
    } catch {
      // Keep the manual selection for this page even without storage.
    }
  }
  document.documentElement.lang = next
  document.title = gameTitle()
  for (const el of document.querySelectorAll<HTMLElement>('[data-text]')) {
    el.textContent = t(el.dataset.text as Message)
  }
  for (const el of document.querySelectorAll<HTMLElement>('[data-aria]')) {
    el.setAttribute('aria-label',t(el.dataset.aria as Message))
  }
  for (const el of document.querySelectorAll<HTMLElement>('[data-language]')) {
    el.setAttribute('aria-pressed',String(el.dataset.language===next))
  }
  document.querySelector<HTMLInputElement>('#room-input')!.placeholder = t('roomCode')
  document.querySelector<HTMLInputElement>('#nickname')!.placeholder = t('required')
}

const englishSections: Record<string,string> = {
  '体格':'Body', '顔':'Face', '髪・ヒゲ':'Hair & Beard', '色・質感':'Colors',
  '上半身':'Upper Body', '全身・脚':'Body & Legs', '目・眉':'Eyes & Brows',
  '鼻・口':'Nose & Mouth', '輪郭':'Face Shape', '髪型':'Hairstyle',
  '髪':'Hair', 'ヒゲ':'Beard', '肌':'Skin', '上着':'Top', 'ズボン':'Pants'
}

export const sectionName = (name: string) => localized(name,englishSections[name] ?? name)

// These indices are shared with the 3D assets and must never depend on language.
const englishChoices: typeof choices = {
  hair: [
    'Short','Undercut','Bob','Long','Ponytail','Afro','Side Part','Slicked Back',
    'Blunt Cut','Braid','Shaved','Mohawk','Pigtails','Double Buns','Pompadour','Wild',
    'Bowl Cut','Topknot','Ringlets','Horns'
  ],
  beard: [
    'None','Mustache','Chin Beard','Full Beard','Stubble',
    'Pencil','Chevron','Handlebar','Horseshoe','Walrus',
    'Soul Patch','Circle Beard','Sideburns','Mutton Chops','Chin Strap',
    'Goatee','Forked Beard','Braided Beard','Long Beard','Sage Beard'
  ]
}

export const choiceName = (key: Choice, n: number) => localized(choices,englishChoices)[key][n]

const metal: typeof labels.hairMetal = ['Metallic','None','Metal']
const glow: typeof labels.hairGlow = ['Glow','None','Bright']
const englishLabels: typeof labels = {
  shoulders: ['Shoulder Width','Narrow','Wide'],
  chest: ['Chest Size','Small','Large'],
  belly: ['Belly','Flat','Round'],
  upperArm: ['Upper Arms','Thin','Thick'],
  forearm: ['Forearms','Thin','Thick'],
  height: ['Height','Short','Tall'],
  neck: ['Neck Length','Short','Long'],
  legs: ['Leg Length','Short','Long'],
  thigh: ['Thighs','Thin','Thick'],
  calf: ['Calves','Thin','Thick'],
  eyeSize: ['Eye Size','Small','Large'],
  eyeGap: ['Eye Spacing','Close','Wide'],
  eyeTilt: ['Eye Tilt','Down','Up'],
  browHeight: ['Brow Height','Low','High'],
  browTilt: ['Brow Angle','Down','Up'],
  noseHeight: ['Nose Height','Low','High'],
  noseWidth: ['Nose Width','Narrow','Wide'],
  noseTip: ['Nose Tip','Down','Up'],
  mouthWidth: ['Mouth Width','Narrow','Wide'],
  lipSize: ['Lip Thickness','Thin','Full'],
  headSize: ['Head Size','Small','Large'],
  faceWidth: ['Face Width','Narrow','Wide'],
  cheeks: ['Cheeks','Hollow','Full'],
  jawWidth: ['Jaw Width','Narrow','Wide'],
  chin: ['Chin Position','Back','Forward'],
  hair: ['Hairstyle','',''],
  hairColor: ['Hair Color','',''],
  beard: ['Beard','',''],
  beardColor: ['Beard Color','',''],
  skin: ['Skin Tone','',''],
  shirt: ['Top Color','',''],
  pants: ['Pants Color','',''],
  gloss: ['Skin Gloss','Matte','Glossy'],
  hairMetal: metal, beardMetal: metal, skinMetal: metal, shirtMetal: metal, pantsMetal: metal,
  hairGlow: glow, beardGlow: glow, skinGlow: glow, shirtGlow: glow, pantsGlow: glow
}

export const label = (key: Key) => localized(labels,englishLabels)[key]
