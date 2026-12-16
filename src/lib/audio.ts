// Audio-Helfer: Dekodieren, WAV, Bearbeitung (alles lokal im Browser).

/* Native Abtastrate aus dem Datei-Header lesen (WAV, FLAC, MP3, Ogg). */
export function sniffAudio(u8) {
  const s = (a, b) => String.fromCharCode(...u8.slice(a, b))
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength)
  try {
    if (s(0, 4) === 'RIFF' && s(8, 12) === 'WAVE') {
      let p = 12
      while (p + 8 < u8.length) {
        const id = s(p, p + 4), len = dv.getUint32(p + 4, true)
        if (id === 'fmt ') { const fmt = dv.getUint16(p + 8, true); return { format: 'WAV', codec: fmt === 3 ? 'PCM (Float)' : fmt === 1 ? 'PCM' : fmt === 0xfffe ? 'PCM (Extensible)' : 'Codec ' + fmt, channels: dv.getUint16(p + 10, true), sampleRate: dv.getUint32(p + 12, true), bits: dv.getUint16(p + 22, true) } }
        p += 8 + len + (len & 1)
      }
    }
    if (s(0, 4) === 'fLaC') { const b = u8.slice(18, 22); const sr = (b[0] << 12) | (b[1] << 4) | (b[2] >> 4); return { format: 'FLAC', codec: 'FLAC', sampleRate: sr, channels: ((b[2] >> 1) & 7) + 1, bits: (((b[2] & 1) << 4) | (b[3] >> 4)) + 1 } }
    if (s(0, 4) === 'OggS') {
      const head = s(0, Math.min(400, u8.length))
      const i = head.indexOf('OpusHead'); if (i >= 0) return { format: 'Ogg', codec: 'Opus', channels: u8[i + 9], sampleRate: dv.getUint32(i + 12, true) || 48000 }
      const v = head.indexOf('vorbis'); if (v >= 0) return { format: 'Ogg', codec: 'Vorbis', channels: u8[v + 10], sampleRate: dv.getUint32(v + 11, true) }
      return { format: 'Ogg' }
    }
    let p = 0
    if (s(0, 3) === 'ID3') p = 10 + ((u8[6] & 0x7f) << 21 | (u8[7] & 0x7f) << 14 | (u8[8] & 0x7f) << 7 | (u8[9] & 0x7f))
    for (let i = p; i < Math.min(u8.length - 4, p + 65536); i++) {
      if (u8[i] === 0xff && (u8[i + 1] & 0xe0) === 0xe0) {
        const ver = (u8[i + 1] >> 3) & 3, layer = (u8[i + 1] >> 1) & 3, sri = (u8[i + 2] >> 2) & 3, bri = u8[i + 2] >> 4
        if (ver === 1 || layer === 0 || sri === 3 || bri === 0 || bri === 15) continue
        const SR = [[11025, 12000, 8000], null, [22050, 24000, 16000], [44100, 48000, 32000]][ver][sri]
        const BR = ver === 3 ? (layer === 1 ? [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320] : layer === 2 ? [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384] : [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448]) : [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]
        return { format: 'MP3', codec: `MPEG-${ver === 3 ? 1 : ver === 2 ? 2 : 2.5} Layer ${4 - layer}`, sampleRate: SR, channels: (u8[i + 3] >> 6) === 3 ? 1 : 2, bitrate: BR[bri] }
      }
    }
    if (s(4, 8) === 'ftyp') { const head = s(0, Math.min(u8.length, 400000)); return { format: /M4A|isom|mp4/i.test(s(8, 12)) ? 'MP4/M4A' : 'MP4', codec: head.includes('mp4a') ? 'AAC' : head.includes('Opus') ? 'Opus' : head.includes('alac') ? 'ALAC' : '' } }
    if (u8[0] === 0x1a && u8[1] === 0x45) return { format: 'WebM/Matroska', codec: s(0, 4000).includes('A_OPUS') ? 'Opus' : s(0, 4000).includes('A_VORBIS') ? 'Vorbis' : '' }
  } catch { /* egal */ }
  return {}
}

/* ID3v2-Tags (MP3) grob auslesen. */
export function id3Tags(u8) {
  const s = (a, b) => String.fromCharCode(...u8.slice(a, b))
  if (s(0, 3) !== 'ID3') return {}
  const v = u8[3], size = (u8[6] & 0x7f) << 21 | (u8[7] & 0x7f) << 14 | (u8[8] & 0x7f) << 7 | (u8[9] & 0x7f)
  const N = { TIT2: 'Titel', TPE1: 'Interpret', TALB: 'Album', TYER: 'Jahr', TDRC: 'Jahr', TCON: 'Genre', TRCK: 'Track', TPE2: 'Album-Interpret', TCOM: 'Komponist', TBPM: 'BPM', TKEY: 'Tonart', TENC: 'Encoder', TSSE: 'Encoder-Einstellungen', COMM: 'Kommentar' }
  const out: Record<string, any> = {}; let p = 10, cover = null
  while (p + 10 < 10 + size) {
    const id = s(p, p + 4); if (!/^[A-Z0-9]{4}$/.test(id)) break
    const len = v === 4 ? (u8[p + 4] & 0x7f) << 21 | (u8[p + 5] & 0x7f) << 14 | (u8[p + 6] & 0x7f) << 7 | (u8[p + 7] & 0x7f) : (u8[p + 4] << 24 | u8[p + 5] << 16 | u8[p + 6] << 8 | u8[p + 7]) >>> 0
    const body = u8.slice(p + 10, p + 10 + len)
    const dec = (enc, b) => { try { return new TextDecoder(enc === 1 ? 'utf-16' : enc === 2 ? 'utf-16be' : enc === 3 ? 'utf-8' : 'latin1').decode(b).replace(/\0+$/, '').replace(/\0/g, ' / ') } catch { return '' } }
    if (N[id] && id !== 'COMM') out[N[id]] = dec(body[0], body.slice(1))
    else if (id === 'COMM') { const t = dec(body[0], body.slice(4)); out.Kommentar = t.split(' / ').pop() }
    else if (id === 'APIC' && !cover) { const z = body.indexOf(0, 1); const mime = s(p + 11, p + 10 + z); let q = z + 2; const enc = body[0]; if (enc === 1 || enc === 2) { while (q < body.length - 1 && (body[q] || body[q + 1])) q += 2; q += 2 } else { while (body[q]) q++; q++ } cover = new Blob([body.slice(q)], { type: mime || 'image/jpeg' }) }
    p += 10 + len
  }
  return { tags: out, cover }
}

let ctx
export const audioCtx = () => (ctx ||= new (window.AudioContext || window.webkitAudioContext)())

export async function decodeFile(file, rate?) {
  const buf = await file.arrayBuffer()
  const info = sniffAudio(new Uint8Array(buf, 0, Math.min(buf.byteLength, 400000)))
  const sr = rate || info.sampleRate || audioCtx().sampleRate
  const off = new OfflineAudioContext(2, 1, Math.min(384000, Math.max(8000, sr)))
  try { return { buffer: await off.decodeAudioData(buf), info } }
  catch { throw new Error('Diese Datei kann der Browser nicht dekodieren (Format oder Codec nicht unterstützt).') }
}

/* Einfaches Puffer-Objekt: { sr, ch: Float32Array[] } – unabhängig vom AudioContext. */
export const fromAB = (ab) => ({ sr: ab.sampleRate, ch: Array.from({ length: ab.numberOfChannels }, (_, i) => ab.getChannelData(i).slice()) })
export function toAB(b) { const ab = new AudioBuffer({ length: Math.max(1, b.ch[0].length), numberOfChannels: b.ch.length, sampleRate: b.sr }); b.ch.forEach((d, i) => ab.copyToChannel(d, i)); return ab }
export const dur = (b) => b.ch[0].length / b.sr

export function encodeWav(b, bits = 16) {
  const n = b.ch[0].length, C = b.ch.length, bps = bits / 8, float = bits === 32
  const buf = new ArrayBuffer(44 + n * C * bps), dv = new DataView(buf)
  const w = (o, s) => [...s].forEach((c, i) => dv.setUint8(o + i, c.charCodeAt(0)))
  w(0, 'RIFF'); dv.setUint32(4, 36 + n * C * bps, true); w(8, 'WAVE'); w(12, 'fmt ')
  dv.setUint32(16, 16, true); dv.setUint16(20, float ? 3 : 1, true); dv.setUint16(22, C, true); dv.setUint32(24, b.sr, true)
  dv.setUint32(28, b.sr * C * bps, true); dv.setUint16(32, C * bps, true); dv.setUint16(34, bits, true); w(36, 'data'); dv.setUint32(40, n * C * bps, true)
  let o = 44
  for (let i = 0; i < n; i++) for (let c = 0; c < C; c++) {
    const v = Math.max(-1, Math.min(1, b.ch[c][i]))
    if (float) dv.setFloat32(o, b.ch[c][i], true)
    else if (bits === 16) dv.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true)
    else if (bits === 24) { const x = Math.round(v < 0 ? v * 0x800000 : v * 0x7fffff); dv.setUint8(o, x & 255); dv.setUint8(o + 1, (x >> 8) & 255); dv.setUint8(o + 2, (x >> 16) & 255) }
    else dv.setUint8(o, Math.round((v + 1) * 127.5))
    o += bps
  }
  return new Blob([buf], { type: 'audio/wav' })
}

export function slice(b, s, e) { const a = Math.max(0, Math.round(s * b.sr)), z = Math.min(b.ch[0].length, Math.round(e * b.sr)); return { sr: b.sr, ch: b.ch.map((d) => d.slice(a, Math.max(a, z))) } }
export function peak(b) { let m = 0; for (const d of b.ch) for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > m) m = v } return m }
export function rms(b) { let s = 0, n = 0; for (const d of b.ch) { for (let i = 0; i < d.length; i++) s += d[i] * d[i]; n += d.length } return Math.sqrt(s / (n || 1)) }
export const db = (x) => (x > 0 ? 20 * Math.log10(x) : -Infinity)
export const fmtDb = (x) => (isFinite(x) ? x.toFixed(1).replace('.', ',') + ' dB' : '−∞ dB')

export function gain(b, g) { return { sr: b.sr, ch: b.ch.map((d) => d.map((v) => v * g)) } }
export function fade(b, fin, fout, curve = 'lin') {
  const out = { sr: b.sr, ch: b.ch.map((d) => d.slice()) }, n = out.ch[0].length, a = Math.min(n, Math.round(fin * b.sr)), z = Math.min(n, Math.round(fout * b.sr))
  const f = (t) => (curve === 'exp' ? t * t : curve === 'log' ? Math.sqrt(t) : curve === 'cos' ? 0.5 - 0.5 * Math.cos(Math.PI * t) : t)
  for (const d of out.ch) { for (let i = 0; i < a; i++) d[i] *= f(i / a); for (let i = 0; i < z; i++) d[n - 1 - i] *= f(i / z) }
  return out
}
export const reverse = (b) => ({ sr: b.sr, ch: b.ch.map((d) => d.slice().reverse()) })

export function resampleLinear(d, factor) {
  // factor > 1 → kürzer (schneller), < 1 → länger
  const n = Math.floor(d.length / factor), out = new Float32Array(n)
  for (let i = 0; i < n; i++) { const x = i * factor, k = Math.floor(x), t = x - k; out[i] = (d[k] || 0) * (1 - t) + (d[k + 1] ?? d[k] ?? 0) * t }
  return out
}
export async function resampleTo(b, sr) {
  if (sr === b.sr) return b
  const off = new OfflineAudioContext(b.ch.length, Math.ceil(dur(b) * sr), sr)
  const s = off.createBufferSource(); s.buffer = toAB(b); s.connect(off.destination); s.start()
  return fromAB(await off.startRendering())
}
export const speed = (b, f) => ({ sr: b.sr, ch: b.ch.map((d) => resampleLinear(d, f)) })

/* WSOLA-Zeitstreckung: Tempo ändern, Tonhöhe bleibt. rate > 1 = schneller. */
export function timeStretch(b, rate, onProgress?) {
  const N = b.sr > 30000 ? 2048 : 1024, Hs = N / 2, Ha = Hs * rate, delta = N / 4, L = b.ch[0].length
  const mono = b.ch.length === 1 ? b.ch[0] : b.ch[0].map((v, i) => (v + b.ch[1][i]) / 2)
  const win = new Float32Array(N).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N))
  const outLen = Math.ceil(L / rate) + N
  const out = b.ch.map(() => new Float32Array(outLen)), norm = new Float32Array(outLen)
  let prev = 0, k = 0
  for (; ; k++) {
    const target = Math.round(k * Ha)
    if (target >= L) break
    let pos = target
    if (k > 0) {
      const nat = prev + Hs; let best = -Infinity
      const lo = Math.max(0, target - delta), hi = Math.min(L - N, target + delta)
      for (let p = lo; p <= hi; p += 2) { let c = 0; for (let i = 0; i < Hs; i += 4) c += (mono[nat + i] || 0) * (mono[p + i] || 0); if (c > best) { best = c; pos = p } }
    }
    const o = k * Hs
    for (let c = 0; c < out.length; c++) { const src = b.ch[c], dst = out[c]; for (let i = 0; i < N; i++) dst[o + i] += (src[pos + i] || 0) * win[i] }
    for (let i = 0; i < N; i++) norm[o + i] += win[i]
    prev = pos
    if (onProgress && k % 200 === 0) onProgress(target / L)
  }
  const len = Math.ceil(L / rate)
  return { sr: b.sr, ch: out.map((d) => { const r = d.slice(0, len); for (let i = 0; i < len; i++) if (norm[i] > 1e-3) r[i] /= norm[i]; return r }) }
}
export function pitchShift(b, semis) {
  const f = 2 ** (semis / 12)
  const st = timeStretch(b, 1 / f)
  const r = speed(st, f), L = b.ch[0].length
  return { sr: b.sr, ch: r.ch.map((d) => { const o = new Float32Array(L); o.set(d.subarray(0, L)); return o }) }
}

export function silenceMap(b, thrDb = -45, minSil = 0.5, win = 0.01) {
  const W = Math.max(1, Math.round(win * b.sr)), n = Math.ceil(b.ch[0].length / W), thr = 10 ** (thrDb / 20), loud = new Uint8Array(n)
  for (let w = 0; w < n; w++) { let s = 0, c = 0; for (const d of b.ch) for (let i = w * W; i < Math.min(d.length, (w + 1) * W); i++) { s += d[i] * d[i]; c++ } loud[w] = Math.sqrt(s / (c || 1)) > thr ? 1 : 0 }
  const sil = []; let st = -1
  for (let w = 0; w <= n; w++) { if (w < n && !loud[w]) { if (st < 0) st = w } else if (st >= 0) { if ((w - st) * win >= minSil || st === 0 || w === n) sil.push([st * win, Math.min(w * win, dur(b))]); st = -1 } }
  return sil
}
export function removeSilence(b, { thr = -45, min = 0.5, keep = 0.15, edgesOnly = false }: Record<string, any> = {}) {
  let sil = silenceMap(b, thr, min)
  const D = dur(b)
  if (edgesOnly) sil = sil.filter(([s, e]) => s <= 0.001 || e >= D - 0.011)
  const keepParts = []; let t = 0
  for (const [s, e] of sil) {
    const a = s <= 0.001 ? 0 : s + keep, z = e >= D - 0.011 ? D : e - keep
    if (z - a <= 0) continue
    if (a > t) keepParts.push([t, a]); t = z
  }
  if (t < D) keepParts.push([t, D])
  const xf = Math.round(0.005 * b.sr)
  const pieces = keepParts.map(([s, e]) => slice(b, s, e))
  const out = concat(pieces, 0, xf / b.sr)
  return { out, removed: D - dur(out), cuts: sil.length }
}
export function concat(list, gap = 0, cross = 0) {
  const sr = list[0].sr, C = Math.max(...list.map((b) => b.ch.length)), G = Math.round(gap * sr)
  let X = Math.round(cross * sr)
  let len = 0
  list.forEach((b, i) => { len += b.ch[0].length; if (i) len += G - (gap > 0 ? 0 : Math.min(X, b.ch[0].length, list[i - 1].ch[0].length)) })
  const out = Array.from({ length: C }, () => new Float32Array(Math.max(1, len)))
  let pos = 0
  list.forEach((b, i) => {
    const L = b.ch[0].length
    let x = 0
    if (i) { if (gap > 0) pos += G; else { x = Math.min(X, L, list[i - 1].ch[0].length); pos -= x } }
    for (let c = 0; c < C; c++) {
      const src = b.ch[c] || b.ch[0], dst = out[c]
      for (let k = 0; k < L; k++) { const v = src[k]; if (k < x) { const t = k / x; dst[pos + k] = dst[pos + k] * (1 - t) + v * t } else dst[pos + k] = v }
    }
    pos += L
  })
  void X
  return { sr, ch: out }
}
export function channels(b, mode) {
  const [L, R = b.ch[0]] = b.ch
  switch (mode) {
    case 'mono': return { sr: b.sr, ch: [b.ch.length === 1 ? L.slice() : L.map((v, i) => (v + R[i]) / 2)] }
    case 'stereo': return { sr: b.sr, ch: b.ch.length === 1 ? [L.slice(), L.slice()] : [L.slice(), R.slice()] }
    case 'swap': return { sr: b.sr, ch: [R.slice(), L.slice()] }
    case 'left': return { sr: b.sr, ch: [L.slice()] }
    case 'right': return { sr: b.sr, ch: [R.slice()] }
    case 'invert': return { sr: b.sr, ch: [L.slice(), R.map((v) => -v)] }
    default: return b
  }
}

/* Spitzenwerte für Wellenform-Zeichnung. */
export function peaks(b, n) {
  const d = b.ch, L = d[0].length, step = L / n, mx = new Float32Array(n), mn = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    let hi = -1, lo = 1; const a = Math.floor(i * step), z = Math.min(L, Math.floor((i + 1) * step) + 1)
    const st = Math.max(1, Math.floor((z - a) / 400))
    for (const c of d) for (let k = a; k < z; k += st) { const v = c[k]; if (v > hi) hi = v; if (v < lo) lo = v }
    mx[i] = hi < lo ? 0 : hi; mn[i] = hi < lo ? 0 : lo
  }
  return { mx, mn }
}

/* FFT (Radix-2, in place). */
export function fft(re, im) {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]];[im[i], im[j]] = [im[j], im[i]] } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang)
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0
      for (let j = 0; j < len / 2; j++) {
        const a = i + j, b2 = a + len / 2, tr = re[b2] * cr - im[b2] * ci, ti = re[b2] * ci + im[b2] * cr
        re[b2] = re[a] - tr; im[b2] = im[a] - ti; re[a] += tr; im[a] += ti
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t
      }
    }
  }
}

export const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'H']
export const noteOf = (f) => { const n = Math.round(12 * Math.log2(f / 440)) + 57; const ct = Math.round(1200 * Math.log2(f / (440 * 2 ** ((n - 57) / 12)))); return `${NOTE_NAMES[((n % 12) + 12) % 12]}${Math.floor(n / 12)}${ct ? ` (${ct > 0 ? '+' : ''}${ct} ct)` : ''}` }

export const fmtTime = (s, ms = true) => { if (!isFinite(s)) return '–'; s = Math.max(0, s); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return `${h ? h + ':' + String(m).padStart(2, '0') : m}:${(ms ? x.toFixed(2) : Math.floor(x).toString()).padStart(ms ? 5 : 2, '0').replace('.', ',')}` }

/* Aufnahme-Format wählen. */
export function pickMime(kind = 'video', prefer = 'auto') {
  const V = { mp4: ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1', 'video/mp4'], webm: ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'] }
  const A = { mp4: ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4'], webm: ['audio/webm;codecs=opus', 'audio/webm'], ogg: ['audio/ogg;codecs=opus'] }
  const T = kind === 'video' ? V : A
  const order = prefer === 'auto' ? Object.keys(T).sort((a) => (a === 'webm' ? -1 : 1)) : [prefer, ...Object.keys(T).filter((k) => k !== prefer)]
  for (const k of order) for (const m of T[k]) if (window.MediaRecorder?.isTypeSupported?.(m)) return m
  return ''
}
export const mimeExt = (m) => (m.includes('mp4') ? (m.startsWith('audio') ? 'm4a' : 'mp4') : m.includes('ogg') ? 'ogg' : 'webm')
export const canRecord = (k) => ({ webm: !!pickMimeStrict(k, 'webm'), mp4: !!pickMimeStrict(k, 'mp4') })
function pickMimeStrict(kind, f) { const m = pickMime(kind, f); return m.includes(f) ? m : '' }

/* MediaRecorder-WebM hat keine Dauer im Header – nachtragen, damit Player spulen können. */
export async function fixDuration(blob, ms) {
  if (!blob.type.includes('webm') || !(ms > 0)) return blob
  try { const { default: fix } = await import('fix-webm-duration'); return await fix(blob, ms, { logger: false }) } catch { return blob }
}
