// Colour maths: parsing, conversions (RGB, HSL, HSV, CMYK, OKLab/OKLCH), contrast, palettes.
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
let ctx
export function parse(str) {
  if (!str) return null
  const s = String(str).trim()
  const m = s.match(/^#?([0-9a-f]{3,8})$/i)
  if (m) {
    let h = m[1]
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('')
    if (h.length !== 6 && h.length !== 8) return null
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1 }
  }
  const ok = s.match(/^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)/i)
  if (ok) return { ...oklchToRgb(+ok[1] / (ok[2] ? 100 : 1), +ok[3], +ok[4]), a: 1 }
  ctx ||= document.createElement('canvas').getContext('2d')
  ctx.fillStyle = '#000001'
  ctx.fillStyle = s
  if (ctx.fillStyle === '#000001' && !/^(#000001|rgb\(0,\s*0,\s*1\))$/i.test(s)) return null
  const f = ctx.fillStyle
  if (f.startsWith('#')) return parse(f)
  const n = f.match(/[\d.]+/g).map(Number)
  return { r: n[0], g: n[1], b: n[2], a: n[3] ?? 1 }
}
const h2 = (n) => Math.round(clamp(n, 0, 255)).toString(16).padStart(2, '0')
export const toHex = ({ r, g, b, a = 1 }) => `#${h2(r)}${h2(g)}${h2(b)}${a < 1 ? h2(a * 255) : ''}`
export function rgbToHsl({ r, g, b }) {
  r /= 255; g /= 255; b /= 255
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2
  let h = 0, s = 0
  if (mx !== mn) {
    const d = mx - mn
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn)
    h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
    h *= 60
  }
  return { h, s: s * 100, l: l * 100 }
}
export function hslToRgb(h, s, l) {
  h = ((h % 360) + 360) % 360; s /= 100; l /= 100
  const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l)
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))
  return { r: f(0) * 255, g: f(8) * 255, b: f(4) * 255 }
}
export function rgbToHsv({ r, g, b }) {
  r /= 255; g /= 255; b /= 255
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn
  const h = d === 0 ? 0 : mx === r ? 60 * (((g - b) / d) % 6) : mx === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4)
  return { h: (h + 360) % 360, s: mx ? (d / mx) * 100 : 0, v: mx * 100 }
}
export function rgbToCmyk({ r, g, b }) {
  const k = 1 - Math.max(r, g, b) / 255
  if (k === 1) return { c: 0, m: 0, y: 0, k: 100 }
  return { c: ((1 - r / 255 - k) / (1 - k)) * 100, m: ((1 - g / 255 - k) / (1 - k)) * 100, y: ((1 - b / 255 - k) / (1 - k)) * 100, k: k * 100 }
}
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
const unlin = (c) => 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)
export function rgbToOklab({ r, g, b }) {
  const R = lin(r), G = lin(g), B = lin(b)
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B)
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B)
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B)
  return { L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s }
}
export function oklabToRgb(L, a, b) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return { r: clamp(unlin(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), 0, 255), g: clamp(unlin(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), 0, 255), b: clamp(unlin(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s), 0, 255) }
}
export function rgbToOklch(c) { const { L, a, b } = rgbToOklab(c); return { L, C: Math.hypot(a, b), H: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360 } }
export function oklchToRgb(L, C, H) { const h = (H * Math.PI) / 180; return oklabToRgb(L, C * Math.cos(h), C * Math.sin(h)) }
export const luminance = ({ r, g, b }) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
export function contrast(a, b) { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
export const mix = (a, b, t) => ({ r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t })
export const textOn = (c) => (luminance(c) > 0.4 ? '#111111' : '#ffffff')

export function formats(c) {
  const hsl = rgbToHsl(c), hsv = rgbToHsv(c), cm = rgbToCmyk(c), ok = rgbToOklch(c)
  const R = Math.round
  return [
    ['HEX', toHex(c)],
    ['RGB', `rgb(${R(c.r)} ${R(c.g)} ${R(c.b)}${c.a < 1 ? ` / ${+c.a.toFixed(2)}` : ''})`],
    ['HSL', `hsl(${R(hsl.h)} ${R(hsl.s)}% ${R(hsl.l)}%)`],
    ['HSV', `hsv(${R(hsv.h)}, ${R(hsv.s)}%, ${R(hsv.v)}%)`],
    ['OKLCH', `oklch(${(ok.L * 100).toFixed(1)}% ${ok.C.toFixed(3)} ${ok.H.toFixed(1)})`],
    ['CMYK', `cmyk(${R(cm.c)}%, ${R(cm.m)}%, ${R(cm.y)}%, ${R(cm.k)}%)`],
    ['RGB 0–1', `${(c.r / 255).toFixed(3)}, ${(c.g / 255).toFixed(3)}, ${(c.b / 255).toFixed(3)}`],
    ['Ganzzahl', String((R(c.r) << 16) + (R(c.g) << 8) + R(c.b))],
  ]
}

export function harmony(c, kind) {
  const { h, s, l } = rgbToHsl(c)
  const rot = (d) => hslToRgb(h + d, s, l)
  switch (kind) {
    case 'complementary': return [c, rot(180)]
    case 'analogous': return [rot(-30), c, rot(30)]
    case 'triadic': return [c, rot(120), rot(240)]
    case 'tetradic': return [c, rot(90), rot(180), rot(270)]
    case 'split': return [c, rot(150), rot(210)]
    case 'mono': return [20, 35, 50, 65, 80].map((L) => hslToRgb(h, s, L))
    default: return [c]
  }
}
export function scale(c, steps = 11) {
  // perceptual 50…950 scale in OKLCH
  const { C, H } = rgbToOklch(c)
  const Ls = [0.97, 0.93, 0.87, 0.78, 0.68, 0.58, 0.49, 0.41, 0.33, 0.26, 0.2].slice(0, steps)
  const names = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]
  return Ls.map((L, i) => ({ name: names[i], c: oklchToRgb(L, C * (1 - Math.abs(L - 0.6) * 0.6), H) }))
}

// Colour-vision deficiency simulation matrices (Machado 2009, severity 1.0)
export const CVD = {
  Protanopie: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  Deuteranopie: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  Tritanopie: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
  Achromatopsie: [0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722],
}
export function simulate(c, m) {
  const R = lin(c.r), G = lin(c.g), B = lin(c.b)
  return { r: clamp(unlin(m[0] * R + m[1] * G + m[2] * B), 0, 255), g: clamp(unlin(m[3] * R + m[4] * G + m[5] * B), 0, 255), b: clamp(unlin(m[6] * R + m[7] * G + m[8] * B), 0, 255) }
}
const LUT = new Float32Array(256).map((_, i) => lin(i))
export function simulateImage(data, m) {
  for (let i = 0; i < data.length; i += 4) {
    const R = LUT[data[i]], G = LUT[data[i + 1]], B = LUT[data[i + 2]]
    data[i] = unlin(clamp(m[0] * R + m[1] * G + m[2] * B)); data[i + 1] = unlin(clamp(m[3] * R + m[4] * G + m[5] * B)); data[i + 2] = unlin(clamp(m[6] * R + m[7] * G + m[8] * B))
  }
}
export const randomColor = () => ({ r: Math.random() * 255, g: Math.random() * 255, b: Math.random() * 255 })
