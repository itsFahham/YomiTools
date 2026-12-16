// Bildbearbeitung auf Canvas-Ebene: Filter, Effekte, Geometrie, Freistellen, Farben.
import { newCanvas } from './ui.tsx'
import { rgbToHsl, hslToRgb } from './color.ts'

export const ctx = (c) => c.getContext('2d', { willReadFrequently: true })
export const getData = (c) => ctx(c).getImageData(0, 0, c.width, c.height)
export const clone = (c) => { const o = newCanvas(c.width, c.height); o.getContext('2d').drawImage(c, 0, 0); return o }
const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v)
export const hexToRgb = (h) => { const n = parseInt(h.replace('#', '').padEnd(6, '0').slice(0, 6), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255] }

/* Pixelweise Abbildung */
export function mapPx(c, f) {
  const d = getData(c), a = d.data
  for (let i = 0; i < a.length; i += 4) { const r = f(a[i], a[i + 1], a[i + 2], a[i + 3], i); if (r) { a[i] = r[0]; a[i + 1] = r[1]; a[i + 2] = r[2]; if (r[3] != null) a[i + 3] = r[3] } }
  ctx(c).putImageData(d, 0, 0); return c
}
const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b

/* Faltung (3×3 / 5×5) */
export function convolve(c, k, { div, bias = 0, alpha = false }: Record<string, any> = {}) {
  const n = Math.sqrt(k.length) | 0, h = n >> 1, W = c.width, H = c.height
  const src = getData(c), s = src.data, out = new ImageData(W, H), o = out.data
  const dv = div || k.reduce((a, b) => a + b, 0) || 1
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0
    for (let j = 0; j < n; j++) { const yy = Math.min(H - 1, Math.max(0, y + j - h)); for (let i = 0; i < n; i++) { const xx = Math.min(W - 1, Math.max(0, x + i - h)), p = (yy * W + xx) * 4, w = k[j * n + i]; r += s[p] * w; g += s[p + 1] * w; b += s[p + 2] * w } }
    const p = (y * W + x) * 4
    o[p] = clamp(r / dv + bias); o[p + 1] = clamp(g / dv + bias); o[p + 2] = clamp(b / dv + bias); o[p + 3] = alpha ? 255 : s[p + 3]
  }
  ctx(c).putImageData(out, 0, 0); return c
}

/* Weichzeichnen: CSS-Filter, sonst Box-Blur (3 Durchgänge ≈ Gauß) */
const hasFilter = (() => { try { const g = document.createElement('canvas').getContext('2d'); g.filter = 'blur(2px)'; return g.filter === 'blur(2px)' } catch { return false } })()
export function blur(c, r) {
  if (r <= 0) return c
  if (hasFilter) { const o = clone(c), g = c.getContext('2d'); g.clearRect(0, 0, c.width, c.height); g.filter = `blur(${r}px)`; g.drawImage(o, 0, 0); g.filter = 'none'; return c }
  const W = c.width, H = c.height, d = getData(c), a = d.data, t = new Float32Array(a.length), rad = Math.max(1, Math.round(r / 2))
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < H; y++) for (let ch = 0; ch < 4; ch++) { let acc = 0; for (let x = -rad; x <= rad; x++) acc += a[(y * W + Math.min(W - 1, Math.max(0, x))) * 4 + ch]; for (let x = 0; x < W; x++) { t[(y * W + x) * 4 + ch] = acc / (2 * rad + 1); acc += a[(y * W + Math.min(W - 1, x + rad + 1)) * 4 + ch] - a[(y * W + Math.max(0, x - rad)) * 4 + ch] } }
    for (let x = 0; x < W; x++) for (let ch = 0; ch < 4; ch++) { let acc = 0; for (let y = -rad; y <= rad; y++) acc += t[(Math.min(H - 1, Math.max(0, y)) * W + x) * 4 + ch]; for (let y = 0; y < H; y++) { a[(y * W + x) * 4 + ch] = acc / (2 * rad + 1); acc += t[(Math.min(H - 1, y + rad + 1) * W + x) * 4 + ch] - t[(Math.max(0, y - rad) * W + x) * 4 + ch] } }
  }
  ctx(c).putImageData(d, 0, 0); return c
}
/* CSS-artige Anpassungen per Pixel (funktioniert überall) */
export function adjust(c, { brightness = 0, contrast = 0, saturation = 0, exposure = 0, temperature = 0, tint = 0, highlights = 0, shadows = 0, hue = 0, gamma = 1 }: Record<string, any> = {}) {
  const cf = (259 * (contrast * 2.55 + 255)) / (255 * (259 - contrast * 2.55)), ex = Math.pow(2, exposure / 50), sat = 1 + saturation / 100
  const G = new Uint8ClampedArray(256).map((_, i) => 255 * Math.pow(i / 255, 1 / gamma))
  return mapPx(c, (r, g, b) => {
    r *= ex; g *= ex; b *= ex
    r += brightness * 2.55; g += brightness * 2.55; b += brightness * 2.55
    r = cf * (r - 128) + 128; g = cf * (g - 128) + 128; b = cf * (b - 128) + 128
    r += temperature * 0.6; b -= temperature * 0.6; g += tint * 0.5
    const l = lum(r, g, b) / 255
    if (highlights) { const k = Math.max(0, l - 0.5) * 2 * highlights * 0.8; r += k; g += k; b += k }
    if (shadows) { const k = Math.max(0, 0.5 - l) * 2 * shadows * 0.8; r += k; g += k; b += k }
    if (sat !== 1) { const L = lum(r, g, b); r = L + (r - L) * sat; g = L + (g - L) * sat; b = L + (b - L) * sat }
    if (hue) { const h = rgbToHsl({ r: clamp(r), g: clamp(g), b: clamp(b) }); const o = hslToRgb((h.h + hue + 360) % 360, h.s, h.l); r = o.r; g = o.g; b = o.b }
    return gamma !== 1 ? [G[clamp(r) | 0], G[clamp(g) | 0], G[clamp(b) | 0]] : [clamp(r), clamp(g), clamp(b)]
  })
}

/* ── Effekte ── */
export const grayscale = (c, k = 1) => mapPx(c, (r, g, b) => { const l = lum(r, g, b); return [r + (l - r) * k, g + (l - g) * k, b + (l - b) * k] })
export const sepia = (c, k = 1) => mapPx(c, (r, g, b) => { const R = 0.393 * r + 0.769 * g + 0.189 * b, G = 0.349 * r + 0.686 * g + 0.168 * b, B = 0.272 * r + 0.534 * g + 0.131 * b; return [r + (R - r) * k, g + (G - g) * k, b + (B - b) * k] })
export const invert = (c) => mapPx(c, (r, g, b) => [255 - r, 255 - g, 255 - b])
export function duotone(c, dark, light, contrast = 0) {
  const A = hexToRgb(dark), B = hexToRgb(light), cf = 1 + contrast / 100
  return mapPx(c, (r, g, b) => { let t = lum(r, g, b) / 255; t = Math.min(1, Math.max(0, (t - 0.5) * cf + 0.5)); return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t] })
}
export const posterize = (c, n) => { const s = 255 / (n - 1); return mapPx(c, (r, g, b) => [Math.round(r / s) * s, Math.round(g / s) * s, Math.round(b / s) * s]) }
export const threshold = (c, t, dither?) => {
  if (!dither) return mapPx(c, (r, g, b) => { const v = lum(r, g, b) >= t ? 255 : 0; return [v, v, v] })
  const W = c.width, H = c.height, d = getData(c), a = d.data, L = new Float32Array(W * H)
  for (let i = 0; i < W * H; i++) L[i] = lum(a[i * 4], a[i * 4 + 1], a[i * 4 + 2])
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x, o = L[i], n = o >= t ? 255 : 0, e = o - n; L[i] = n; if (x + 1 < W) L[i + 1] += (e * 7) / 16; if (y + 1 < H) { if (x) L[i + W - 1] += (e * 3) / 16; L[i + W] += (e * 5) / 16; if (x + 1 < W) L[i + W + 1] += e / 16 } }
  for (let i = 0; i < W * H; i++) a[i * 4] = a[i * 4 + 1] = a[i * 4 + 2] = L[i]
  ctx(c).putImageData(d, 0, 0); return c
}
export const emboss = (c, k = 1) => { convolve(c, [-2 * k, -k, 0, -k, 1, k, 0, k, 2 * k], { div: 1, bias: 128 * 0 }); return grayscale(c) }
export function sobel(c, { invert: inv, color, strength = 1 }: Record<string, any> = {}) {
  const W = c.width, H = c.height, s = getData(c).data, G = new Float32Array(W * H)
  for (let i = 0; i < W * H; i++) G[i] = lum(s[i * 4], s[i * 4 + 1], s[i * 4 + 2])
  const out = new ImageData(W, H), o = out.data
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = (dx, dy) => G[Math.min(H - 1, Math.max(0, y + dy)) * W + Math.min(W - 1, Math.max(0, x + dx))]
    const gx = -p(-1, -1) - 2 * p(-1, 0) - p(-1, 1) + p(1, -1) + 2 * p(1, 0) + p(1, 1)
    const gy = -p(-1, -1) - 2 * p(0, -1) - p(1, -1) + p(-1, 1) + 2 * p(0, 1) + p(1, 1)
    let v = Math.min(255, Math.hypot(gx, gy) * strength), i = (y * W + x) * 4
    if (inv) v = 255 - v
    if (color) { const k = v / 255; o[i] = s[i] * (inv ? k : k); o[i + 1] = s[i + 1] * k; o[i + 2] = s[i + 2] * k } else o[i] = o[i + 1] = o[i + 2] = v
    o[i + 3] = 255
  }
  ctx(c).putImageData(out, 0, 0); return c
}
export function sketch(c, { radius = 8, darkness = 1 }: Record<string, any> = {}) {
  grayscale(c)
  const b = blur(invert(clone(c)), radius), bd = getData(b).data
  return mapPx(c, (r, g, bb, a, i) => { const v = bd[i] >= 255 ? 255 : Math.min(255, (r * 255) / (255 - bd[i])); const w = 255 - (255 - v) * darkness; return [w, w, w] })
}
export function halftone(c, { size = 8, angle = 45, color = '#111111', bg = '#ffffff', mode = 'dots' }: Record<string, any> = {}) {
  const W = c.width, H = c.height, s = getData(c).data, g = c.getContext('2d')
  g.fillStyle = bg; g.fillRect(0, 0, W, H); g.fillStyle = color
  const a = (angle * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a), D = Math.hypot(W, H)
  for (let v = -D; v < D; v += size) for (let u = -D; u < D; u += size) {
    const x = u * cos - v * sin + W / 2, y = u * sin + v * cos + H / 2
    if (x < -size || y < -size || x > W + size || y > H + size) continue
    const xi = Math.min(W - 1, Math.max(0, x | 0)), yi = Math.min(H - 1, Math.max(0, y | 0)), p = (yi * W + xi) * 4
    const k = 1 - lum(s[p], s[p + 1], s[p + 2]) / 255
    if (k < 0.02) continue
    g.beginPath()
    if (mode === 'lines') { g.save(); g.translate(x, y); g.rotate(a); g.fillRect(-size / 2, -(size * k) / 2, size, size * k); g.restore(); continue }
    if (mode === 'squares') { const r = size * Math.sqrt(k); g.fillRect(x - r / 2, y - r / 2, r, r); continue }
    g.arc(x, y, (size / 2) * Math.sqrt(k) * 1.2, 0, Math.PI * 2); g.fill()
  }
  return c
}
export function pixelate(c, size, rect?) {
  const g = c.getContext('2d'), { x = 0, y = 0, w = c.width, h = c.height } = rect || {}
  if (w < 1 || h < 1) return c
  const sw = Math.max(1, Math.round(w / size)), sh = Math.max(1, Math.round(h / size))
  const t = newCanvas(sw, sh), tg = t.getContext('2d'); tg.imageSmoothingEnabled = true; tg.drawImage(c, x, y, w, h, 0, 0, sw, sh)
  g.save(); g.imageSmoothingEnabled = false; g.clearRect(x, y, w, h); g.drawImage(t, 0, 0, sw, sh, x, y, w, h); g.restore(); return c
}
export function colorize(c, hex, k = 1) { const [R, G, B] = hexToRgb(hex); return mapPx(c, (r, g, b) => { const l = lum(r, g, b) / 255; return [r + (R * l * 1.4 - r) * k, g + (G * l * 1.4 - g) * k, b + (B * l * 1.4 - b) * k] }) }
export function vignette(c, { strength = 0.6, size = 0.6, color = '#000000' }: Record<string, any> = {}) {
  const g = c.getContext('2d'), W = c.width, H = c.height, R = Math.hypot(W, H) / 2
  const gr = g.createRadialGradient(W / 2, H / 2, R * size * 0.6, W / 2, H / 2, R)
  const [r, gg, b] = hexToRgb(color)
  gr.addColorStop(0, `rgba(${r},${gg},${b},0)`); gr.addColorStop(1, `rgba(${r},${gg},${b},${strength})`)
  g.fillStyle = gr; g.fillRect(0, 0, W, H); return c
}
export function grain(c, amount = 20, mono = true, seed = 1) {
  let s = seed * 9301 + 49297
  const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280 - 0.5 }
  return mapPx(c, (r, g, b) => { if (mono) { const n = rnd() * amount * 2; return [r + n, g + n, b + n] } return [r + rnd() * amount * 2, g + rnd() * amount * 2, b + rnd() * amount * 2] })
}
export function sharpen(c, amount = 1, radius = 1) {
  const b = blur(clone(c), radius), bd = getData(b).data
  return mapPx(c, (r, g, bb, a, i) => [r + (r - bd[i]) * amount, g + (g - bd[i + 1]) * amount, bb + (bb - bd[i + 2]) * amount])
}
export const gammaFx = (c, gm) => adjust(c, { gamma: gm })
export const hueShift = (c, deg, sat = 0) => adjust(c, { hue: deg, saturation: sat })
export const solarize = (c, t = 128) => mapPx(c, (r, g, b) => [r > t ? 255 - r : r, g > t ? 255 - g : g, b > t ? 255 - b : b])
export function oilPaint(c, radius = 3, levels = 20) {
  const W = c.width, H = c.height, s = getData(c).data, out = new ImageData(W, H), o = out.data
  const cnt = new Int32Array(levels), R = new Int32Array(levels), G = new Int32Array(levels), B = new Int32Array(levels)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    cnt.fill(0); R.fill(0); G.fill(0); B.fill(0)
    for (let j = -radius; j <= radius; j++) { const yy = Math.min(H - 1, Math.max(0, y + j)); for (let i = -radius; i <= radius; i++) { const xx = Math.min(W - 1, Math.max(0, x + i)), p = (yy * W + xx) * 4, l = ((lum(s[p], s[p + 1], s[p + 2]) * (levels - 1)) / 255) | 0; cnt[l]++; R[l] += s[p]; G[l] += s[p + 1]; B[l] += s[p + 2] } }
    let m = 0; for (let l = 1; l < levels; l++) if (cnt[l] > cnt[m]) m = l
    const p = (y * W + x) * 4; o[p] = R[m] / cnt[m]; o[p + 1] = G[m] / cnt[m]; o[p + 2] = B[m] / cnt[m]; o[p + 3] = s[p + 3]
  }
  ctx(c).putImageData(out, 0, 0); return c
}
export function glitch(c, amount = 12, seed = 3) {
  const W = c.width, H = c.height, src = clone(c), g = c.getContext('2d')
  let s = seed; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647 }
  for (let k = 0; k < amount; k++) { const y = rnd() * H, h = rnd() * H * 0.06 + 2, dx = (rnd() - 0.5) * W * 0.12; g.drawImage(src, 0, y, W, h, dx, y, W, h) }
  const d = getData(c), a = d.data, sh = Math.max(1, Math.round(W * 0.006)) * 4
  for (let i = 0; i < a.length; i += 4) { a[i] = a[i + sh] ?? a[i] }
  ctx(c).putImageData(d, 0, 0); return c
}
export function chromatic(c, px = 4) {
  const W = c.width, d = getData(c), a = d.data, s = new Uint8ClampedArray(a)
  for (let i = 0; i < a.length; i += 4) { const x = (i / 4) % W; a[i] = s[i + Math.min(px, W - 1 - x) * 4]; a[i + 2] = s[i - Math.min(px, x) * 4 + 2] }
  ctx(c).putImageData(d, 0, 0); return c
}
export function scanlines(c, gap = 3, op = 0.25) { const g = c.getContext('2d'); g.fillStyle = `rgba(0,0,0,${op})`; for (let y = 0; y < c.height; y += gap) g.fillRect(0, y, c.width, 1); return c }
export function mosaicGlass(c, size = 14) { pixelate(c, size); const g = c.getContext('2d'); g.strokeStyle = 'rgba(255,255,255,.18)'; for (let x = 0; x < c.width; x += size) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, c.height); g.stroke() } for (let y = 0; y < c.height; y += size) { g.beginPath(); g.moveTo(0, y); g.lineTo(c.width, y); g.stroke() } return c }

/* Film-Looks */
export const LOOKS = {
  Original: (c) => c,
  Noir: (c) => { grayscale(c); return adjust(c, { contrast: 35, brightness: -5 }) },
  Warm: (c) => adjust(c, { temperature: 22, saturation: 8, brightness: 3 }),
  Kühl: (c) => adjust(c, { temperature: -22, tint: -4 }),
  Matt: (c) => { adjust(c, { contrast: -18, saturation: -12 }); return mapPx(c, (r, g, b) => [r * 0.88 + 22, g * 0.88 + 20, b * 0.88 + 24]) },
  Vintage: (c) => { sepia(c, 0.55); adjust(c, { contrast: -8, saturation: -10 }); return vignette(c, { strength: 0.45 }) },
  Blockbuster: (c) => mapPx(c, (r, g, b) => { const l = lum(r, g, b) / 255; return [clamp(r + (l > 0.5 ? 18 : -12)), clamp(g + (l > 0.5 ? 6 : 4)), clamp(b + (l > 0.5 ? -16 : 22))] }),
  Verblasst: (c) => { adjust(c, { saturation: -35, contrast: -20, brightness: 8 }); return c },
  Lebhaft: (c) => adjust(c, { saturation: 40, contrast: 12 }),
  Dramatisch: (c) => { adjust(c, { contrast: 40, saturation: -15, highlights: -20 }); return vignette(c, { strength: 0.5 }) },
  Pastell: (c) => mapPx(c, (r, g, b) => [r * 0.75 + 64, g * 0.75 + 60, b * 0.75 + 66]),
  Polaroid: (c) => { adjust(c, { contrast: -6, temperature: 10, saturation: -8 }); return mapPx(c, (r, g, b) => [r * 0.95 + 12, g * 0.95 + 8, b * 0.92 + 4]) },
  Kodachrome: (c) => adjust(c, { contrast: 18, saturation: 22, temperature: 8 }),
  Cyanotypie: (c) => duotone(c, '#0b2a5b', '#e8f1ff'),
  Mondlicht: (c) => { grayscale(c); return mapPx(c, (r, g, b) => [r * 0.85, g * 0.92, Math.min(255, b * 1.08 + 10)]) },
}

/* ── Geometrie ── */
export function rotateCanvas(c, deg, bg?) {
  const a = (deg * Math.PI) / 180, s = Math.abs(Math.sin(a)), co = Math.abs(Math.cos(a))
  const W = Math.round(c.width * co + c.height * s), H = Math.round(c.width * s + c.height * co)
  const o = newCanvas(W, H), g = o.getContext('2d'); if (bg) { g.fillStyle = bg; g.fillRect(0, 0, W, H) }
  g.translate(W / 2, H / 2); g.rotate(a); g.drawImage(c, -c.width / 2, -c.height / 2); return o
}
/* Begradigen: drehen und auf größtes Innenrechteck zuschneiden */
export function straighten(c, deg) {
  const a = Math.abs((deg * Math.PI) / 180); if (!a) return c
  const W = c.width, H = c.height, sin = Math.sin(a), cos = Math.cos(a)
  const k = Math.min(W / (W * cos + H * sin), H / (W * sin + H * cos)), w = W * k, h = H * k
  const o = newCanvas(Math.round(w), Math.round(h)), g = o.getContext('2d')
  g.translate(w / 2, h / 2); g.rotate((deg * Math.PI) / 180); g.drawImage(c, -W / 2, -H / 2); return o
}
export function flip(c, h, v) { const o = newCanvas(c.width, c.height), g = o.getContext('2d'); g.translate(h ? c.width : 0, v ? c.height : 0); g.scale(h ? -1 : 1, v ? -1 : 1); g.drawImage(c, 0, 0); return o }
export function crop(c, x, y, w, h) { x = Math.round(x); y = Math.round(y); w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h)); const o = newCanvas(w, h); o.getContext('2d').drawImage(c, x, y, w, h, 0, 0, w, h); return o }
export function cropRatio(c, r, pos = 'c') {
  if (!r) return c
  const W = c.width, H = c.height
  let w = W, h = W / r; if (h > H) { h = H; w = H * r }
  const x = pos.includes('l') ? 0 : pos.includes('r') ? W - w : (W - w) / 2, y = pos.includes('t') ? 0 : pos.includes('b') ? H - h : (H - h) / 2
  return crop(c, x, y, w, h)
}
/* Hochwertiges Verkleinern: schrittweise halbieren */
export function resize(c, w, h, { smooth = 'high' }: Record<string, any> = {}) {
  w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h))
  let cur = c
  if (smooth !== 'pixel') while (cur.width / 2 >= w && cur.height / 2 >= h) { const t = newCanvas(Math.round(cur.width / 2), Math.round(cur.height / 2)), g = t.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(cur, 0, 0, t.width, t.height); cur = t }
  const o = newCanvas(w, h), g = o.getContext('2d')
  if (smooth === 'pixel') g.imageSmoothingEnabled = false; else g.imageSmoothingQuality = 'high'
  g.drawImage(cur, 0, 0, w, h); return o
}
export function fitSize(w, h, o) {
  const r = w / h
  if (o.mode === 'percent') return [w * o.pct / 100, h * o.pct / 100]
  if (o.mode === 'long') { const L = +o.long; return w >= h ? [L, L / r] : [L * r, L] }
  let W = +o.w || 0, H = +o.h || 0
  if (o.lock !== false) { if (W && !H) H = W / r; else if (H && !W) W = H * r; else if (W && H) { const k = Math.min(W / w, H / h); W = w * k; H = h * k } }
  return [W || w, H || h]
}
/* Fit in Rahmen: contain/cover */
export function placeIn(g, img, x, y, w, h, mode = 'contain') {
  const iw = img.width || img.naturalWidth, ih = img.height || img.naturalHeight
  const k = mode === 'cover' ? Math.max(w / iw, h / ih) : Math.min(w / iw, h / ih), dw = iw * k, dh = ih * k
  if (mode === 'cover') { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh); g.restore() }
  else g.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh)
}
export function roundRect(g, x, y, w, h, r) { r = Math.max(0, Math.min(r, w / 2, h / 2)); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath() }
export function roundCorners(c, r) { const o = newCanvas(c.width, c.height), g = o.getContext('2d'); roundRect(g, 0, 0, c.width, c.height, r); g.clip(); g.drawImage(c, 0, 0); return o }

/* ── Freistellen ── */
export function colorDist(a, b) { const dr = a[0] - b[0], dg = a[1] - b[1], db = a[2] - b[2]; return Math.sqrt(2 * dr * dr + 4 * dg * dg + 3 * db * db) / 3 }
/* Hintergrundfarbe aus den Ecken/Rändern schätzen */
export function edgeColor(c) {
  const W = c.width, H = c.height, a = getData(c).data, m = new Map()
  const add = (x, y) => { const p = (y * W + x) * 4, k = ((a[p] >> 3) << 10) | ((a[p + 1] >> 3) << 5) | (a[p + 2] >> 3); m.set(k, (m.get(k) || 0) + 1) }
  const st = Math.max(1, Math.floor(Math.max(W, H) / 400))
  for (let x = 0; x < W; x += st) { add(x, 0); add(x, H - 1) } for (let y = 0; y < H; y += st) { add(0, y); add(W - 1, y) }
  const k = [...m.entries()].sort((x, y) => y[1] - x[1])[0][0]
  return [((k >> 10) & 31) * 8 + 4, ((k >> 5) & 31) * 8 + 4, (k & 31) * 8 + 4]
}
/* Hintergrund entfernen: global (alle ähnlichen Pixel) oder nur zusammenhängend vom Rand aus */
export function removeColor(c, col, { tol = 30, soft = 10, flood = true }: Record<string, any> = {}) {
  const W = c.width, H = c.height, d = getData(c), a = d.data, N = W * H
  const dist = new Float32Array(N)
  for (let i = 0; i < N; i++) dist[i] = colorDist([a[i * 4], a[i * 4 + 1], a[i * 4 + 2]], col)
  let mask
  if (flood) {
    mask = new Uint8Array(N); const st = []
    const push = (i) => { if (!mask[i] && dist[i] <= tol + soft) { mask[i] = 1; st.push(i) } }
    for (let x = 0; x < W; x++) { push(x); push((H - 1) * W + x) } for (let y = 0; y < H; y++) { push(y * W); push(y * W + W - 1) }
    while (st.length) { const i = st.pop(), x = i % W; if (x > 0) push(i - 1); if (x < W - 1) push(i + 1); if (i >= W) push(i - W); if (i < N - W) push(i + W) }
  }
  for (let i = 0; i < N; i++) {
    if (flood && !mask[i]) continue
    const dd = dist[i]
    if (dd <= tol) a[i * 4 + 3] = 0
    else if (dd <= tol + soft && soft > 0) {
      const t = (dd - tol) / soft; a[i * 4 + 3] = Math.min(a[i * 4 + 3], 255 * t)
      // Farbsaum: Hintergrundanteil herausrechnen
      for (let ch = 0; ch < 3; ch++) a[i * 4 + ch] = clamp((a[i * 4 + ch] - col[ch] * (1 - t)) / Math.max(0.05, t))
    }
  }
  ctx(c).putImageData(d, 0, 0); return c
}
/* Chroma-Key mit Spill-Unterdrückung */
export function chromaKey(c, { key = 'green', tol = 40, soft = 30, spill = 0.6 }: Record<string, any> = {}) {
  const [K, O1, O2] = key === 'blue' ? [2, 0, 1] : [1, 0, 2]
  return mapPx(c, (r, g, b, al) => {
    const p = [r, g, b], k = p[K], m = Math.max(p[O1], p[O2]), diff = k - m
    let alpha = al
    if (diff > tol) alpha = 0
    else if (diff > tol - soft) alpha = Math.min(al, 255 * ((tol - diff) / Math.max(1, soft)))
    if (diff > 0 && spill) p[K] = k - diff * spill
    return [p[0], p[1], p[2], alpha]
  })
}
/* Unterschrift: helles Papier → transparent, Tinte einfärben */
export function extractInk(c, { thr = 170, soft = 40, color, boost = 1.3 }: Record<string, any> = {}) {
  const C = color ? hexToRgb(color) : null
  return mapPx(c, (r, g, b) => {
    const l = lum(r, g, b), alpha = l >= thr ? 0 : l <= thr - soft ? 255 : (255 * (thr - l)) / soft
    const a2 = Math.min(255, alpha * boost)
    return C ? [C[0], C[1], C[2], a2] : [r * 0.8, g * 0.8, b * 0.8, a2]
  })
}
export function trimTransparent(c, pad = 0) {
  const W = c.width, H = c.height, a = getData(c).data
  let x0 = W, y0 = H, x1 = -1, y1 = -1
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (a[(y * W + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  if (x1 < 0) return c
  const o = newCanvas(x1 - x0 + 1 + pad * 2, y1 - y0 + 1 + pad * 2); o.getContext('2d').drawImage(c, x0 - pad, y0 - pad, o.width, o.height, 0, 0, o.width, o.height); return o
}

/* ── Farben ── */
/* Dominante Farben per k-means auf verkleinerter Probe (deterministisch) */
export function dominantColors(src, k = 6) {
  const S = 120, r = Math.min(1, S / Math.max(src.width, src.height)), c = newCanvas(Math.max(1, src.width * r | 0), Math.max(1, src.height * r | 0))
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height)
  const a = getData(c).data, px = []
  for (let i = 0; i < a.length; i += 4) if (a[i + 3] > 128) px.push([a[i], a[i + 1], a[i + 2]])
  if (!px.length) return []
  // Start: k-means++ (deterministisch über Abstände)
  const cents = [px[Math.floor(px.length / 2)]]
  while (cents.length < k) { let best = null, bd = -1; for (let i = 0; i < px.length; i += 3) { const d = Math.min(...cents.map((cc) => colorDist(px[i], cc))); if (d > bd) { bd = d; best = px[i] } } if (!best || bd < 4) break; cents.push(best) }
  let assign = new Int32Array(px.length)
  for (let it = 0; it < 12; it++) {
    const sum = cents.map(() => [0, 0, 0, 0])
    px.forEach((p, i) => { let m = 0, md = Infinity; cents.forEach((cc, j) => { const d = (p[0] - cc[0]) ** 2 + (p[1] - cc[1]) ** 2 + (p[2] - cc[2]) ** 2; if (d < md) { md = d; m = j } }); assign[i] = m; const s = sum[m]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++ })
    sum.forEach((s, j) => { if (s[3]) cents[j] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]] })
  }
  const cnt = cents.map(() => 0); assign.forEach((m) => cnt[m]++)
  return cents.map((cc, j) => ({ rgb: cc.map(Math.round), share: cnt[j] / px.length })).filter((x) => x.share > 0.004).sort((x, y) => y.share - x.share)
}
export const rgbHex = ([r, g, b]) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')

/* Fläche aus der Umgebung auffüllen (Zwiebelschalen-Verfahren, danach Glätten).
   px: RGBA-Pixel, mask: 1 = auffüllen. Ändert px direkt. */
export function inpaint(px, w, h, mask, smooth = 24) {
  const known = new Uint8Array(w * h)
  let todo = []
  for (let i = 0; i < w * h; i++) { if (mask[i]) todo.push(i); else known[i] = 1 }
  const hole = todo.slice()
  const N = [[-1, -1, 0.7], [0, -1, 1], [1, -1, 0.7], [-1, 0, 1], [1, 0, 1], [-1, 1, 0.7], [0, 1, 1], [1, 1, 0.7]]
  while (todo.length) {
    const ring = [], rest = []
    for (const i of todo) {
      const x = i % w, y = (i / w) | 0
      let r = 0, g = 0, b = 0, a = 0, s = 0
      for (const [dx, dy, k] of N) {
        const X = x + dx, Y = y + dy
        if (X < 0 || Y < 0 || X >= w || Y >= h) continue
        const j = Y * w + X
        if (!known[j]) continue
        r += px[j * 4] * k; g += px[j * 4 + 1] * k; b += px[j * 4 + 2] * k; a += px[j * 4 + 3] * k; s += k
      }
      if (s) ring.push([i, r / s, g / s, b / s, a / s]); else rest.push(i)
    }
    if (!ring.length) break
    for (const [i, r, g, b, a] of ring) { px[i * 4] = r; px[i * 4 + 1] = g; px[i * 4 + 2] = b; px[i * 4 + 3] = a; known[i] = 1 }
    todo = rest
  }
  for (let n = 0; n < smooth; n++) {
    for (const i of hole) {
      const x = i % w, y = (i / w) | 0
      for (let c = 0; c < 4; c++) {
        let s = 0, k = 0
        if (x > 0) { s += px[(i - 1) * 4 + c]; k++ }
        if (x < w - 1) { s += px[(i + 1) * 4 + c]; k++ }
        if (y > 0) { s += px[(i - w) * 4 + c]; k++ }
        if (y < h - 1) { s += px[(i + w) * 4 + c]; k++ }
        px[i * 4 + c] = s / k
      }
    }
  }
  return px
}
