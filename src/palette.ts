export const hex = (n: number) => '#' + n.toString(16).padStart(6,'0')
export const rgb = (color: number) => [color >>> 16,(color >> 8) & 255,color & 255]
export const pack = (r: number,g: number,b: number) => (r << 16) | (g << 8) | b

export function colorGap(a: number, b: number) {
  const [r,g,blue] = rgb(a), [u,v,w] = rgb(b)
  return Math.hypot(r-u,g-v,blue-w)
}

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
