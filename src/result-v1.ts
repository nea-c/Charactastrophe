import { DEFAULT } from './types'

// Version 1 links store a seed instead of both targets. Preserve the original
// ordering solely to reconstruct the goals and verdict when viewing an old link.
const hair = [
  DEFAULT.hairColor,0x1b1718,0x653c27,0x90492c,0xc38145,0xe7bf79,0xd5cec3,0x958c89,
  0x94424d,0x7f3541,0x363550,0x597c93,0x647b55,0xa35f87,0xc69593,0xe3d4b9
]
const cloth = [
  DEFAULT.shirt,DEFAULT.pants,0x1b1d22,0x776755,0x8e876f,0x7b3036,0x384634,0x34334e,
  0x984337,0x804d2e,0xc69154,0xdcd1b7,0x2c7667,0x3879a2,0x5c5990,0x915971
]
const bright = [
  0xf2f3ed,0xff4436,0xf08b2d,0xfdd959,0x56ad78,0x2ba4cd,0x6653bc,0xe7799d
]
export const previousDyes = {
  hairColor:[...hair,...bright], beardColor:[...hair,...bright],
  shirt:[...cloth,...bright], pants:[...cloth,...bright]
}
