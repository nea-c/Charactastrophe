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
  title: ['キャラクリ', 'Charac'],
  subtitle: ['バトル', 'tastrophe'],
  howToPlay: ['遊び方', 'How to Play'],
  patchNotes: ['パッチノート', 'Patch Notes'],
  initialRelease: ['初版', 'Initial release'],
  close: ['閉じる', 'Close'],
  myGoalBefore: ['突破前の目標', 'Original Target'],
  myGoalAfter: ['突破後の目標', 'New Target'],
  rulesTab: ['基本ルール', 'Rules'],
  sharedHeading: ['2人で1人のキャラを編集', 'One shared character'],
  sharedHelp: ['左のキャラを2人で同時に編集します。右に表示される目標は、プレイヤーごとに違います。', 'You both edit the avatar on the left. Each player has a different target on the right.'],
  goalHeading: ['制限時間は3分', 'Three minutes to win'],
  goalHelp: ['顔や体格、髪型を自分の目標に近づけましょう。時間切れの瞬間、より似ている方が勝ちです。', 'Match your target’s face, build and style. The closest match when time runs out wins.'],
  photosHeading: ['完成した姿を見比べる', 'Compare the results'],
  photosHelp: ['1分、2分、完成時の姿を見比べられます。「画像をコピー」で完成したキャラの顔と全身をまとめて、Xの投稿欄などに貼り付けられます。', 'Compare all three snapshots. Select Copy Image to paste front and angled views of the finished avatar into your post.'],
  controlsTab: ['操作方法', 'Controls'],
  editHeading: ['部位を選んで調整', 'Choose a feature'],
  editHelp: ['体格と顔はスライダーで調整し、髪型とヒゲは一覧から選びます。色は外の輪で色相、内側の四角で鮮やかさと明るさを変えられます。', 'Use sliders for Body and Face. Choose hair and beards from the gallery. Pick a hue on the ring, then adjust saturation and brightness in the square.'],
  rivalHeading: ['赤い印は相手の操作', 'Red marks show rival edits'],
  rivalHelp: ['同時に動かしたスライダーは2人の中間の値に。髪型・ヒゲ・色は、最後に選んだ方が反映されます。', 'Shared sliders average both inputs. For hair, beards and colors, the last pick wins.'],
  cameraHeading: ['角度と大きさを変える', 'Move the camera'],
  cameraHelp: ['横ドラッグで回転、縦ドラッグで上下移動。ホイールやピンチで拡大・縮小できます。', 'Drag sideways to rotate or up and down to pan. Scroll or pinch to zoom.'],
  limitTab: ['限界突破', 'Limit Break'],
  usesHeading: ['限界突破は1人5回', '5 Limit Breaks per player'],
  usesHelp: ['体格・顔から好きな5項目を選べます。5回とも「目・眉」に使うのも自由です。', 'Choose any 5 different features from Body or Face. You can use all 5 on a single tab.'],
  extendHeading: ['長い首はもっと長く、短い首はもっと短く', 'Exaggerate a feature'],
  extendHelp: ['項目名を選んで「限界突破」を押すと、自分の目標だけが変わります。広がったゲージは相手も動かせます。', 'Select a feature and press Limit Break. On your target, a long neck gets even longer and a short one gets shorter. Both players can use the wider slider.'],
  bonusHeading: ['新しい目標に近づけよう', 'Match your new target'],
  bonusHelp: ['目標の首が伸びたら、「首の長さ」を右端まで動かそう。時間切れのとき、新しい目標に近いほど少し有利になります。', 'For a longer neck, drag Neck Length all the way to the right. Finishing close to your new target gives you a slight edge.'],
  modesTab: ['対戦方法', 'Play Modes'],
  startHeading: ['CPUと対戦', 'Play vs. CPU'],
  startHelp: ['強さを選んで「CPUと対戦」を押します。', 'Choose a difficulty and select Play vs. CPU.'],
  quickHeading: ['クイックマッチ', 'Quick Match'],
  quickHelp: ['ニックネームを入力して「クイックマッチ」を押すと、自動で対戦相手を探します。「相手の名前を隠す」は対戦中もルーム内でも有効です。', 'Enter a nickname and choose Quick Match to find an opponent. “Hide other names” works in both matches and rooms.'],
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
  cpuTarget: ['CPUの目標', 'CPU Target'],
  cpuMatch: ['CPU戦', 'CPU Battle'],
  humanMatch: ['対人戦', 'PvP'],
  progress: ['経過写真', 'Snapshots'],
  copyImage: ['画像をコピー', 'Copy Image'],
  copyingImage: ['コピー中…', 'Copying…'],
  copiedImage: ['コピーしました', 'Copied'],
  copyFailed: ['コピー失敗', 'Copy Failed'],
  retryCopy: ['もう一度試す', 'Try again'],
  noClipboard: ['コピー非対応', 'Not available'],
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
