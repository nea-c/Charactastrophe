import { DEFAULT, type Paint } from './types'

export const hex = (n: number) => '#' + n.toString(16).padStart(6,'0')
export const rgb = (color: number) => [color >>> 16,(color >> 8) & 255,color & 255]
export const pack = (r: number,g: number,b: number) => (r << 16) | (g << 8) | b

export function hsv(n: number, fallbackHue = 0) {
  const [r,g,b] = rgb(n)
  const top = Math.max(r,g,b)
  const range = top-Math.min(r,g,b)
  const delta = top===r ? g-b : top===g ? b-r : r-g
  const start = top===r ? 0 : top===g ? 2 : 4
  const hue = range ? ((start+delta/range)*60+360)%360 : fallbackHue
  return [hue,top ? range/top : 0,top/255]
}

export function fromHSV(h: number, s: number, v: number) {
  const channel = (k: number) => {
    const x = (k+h/60)%6
    return Math.round(255*v*(1-s*Math.max(0,Math.min(1,x,4-x))))
  }
  return pack(channel(5),channel(3),channel(1))
}

const hair = [
  DEFAULT.hairColor,0x1b1718,0x653c27,0x90492c,0xc38145,0xe7bf79,0xd5cec3,0x958c89,
  0x94424d,0x7f3541,0x363550,0x597c93,0x647b55,0xa35f87,0xc69593,0xe3d4b9
]
const skins = [
  DEFAULT.skin,0xf8dab8,0xeab790,0xd4a682,0xad704d,0x845a3d,0x683b29,0x442b25,
  0xd78e77,0xc98463,0xb8907f,0x9a6d59,0xf5ceb8,0xd4b190,0xac8561,0x825541
]
const cloth = [
  DEFAULT.shirt,DEFAULT.pants,0x1b1d22,0x776755,0x8e876f,0x7b3036,0x384634,0x34334e,
  0x984337,0x804d2e,0xc69154,0xdcd1b7,0x2c7667,0x3879a2,0x5c5990,0x915971
]
const bright = [
  0xf2f3ed,0xff4436,0xf08b2d,0xfdd959,0x56ad78,0x2ba4cd,0x6653bc,0xe7799d
]
export const palette: Record<Paint,number[]> = {
  skin:[...skins,...bright], hairColor:[...hair,...bright], beardColor:[...hair,...bright],
  shirt:[...cloth,...bright], pants:[...cloth,...bright]
}
