import { audioCtx, pickMime, fixDuration } from './audio.ts'

export function loadVideo(src, { muted = true }: Record<string, any> = {}) {
  return new Promise<any>((res, rej) => {
    const v = document.createElement('video')
    v.preload = 'auto'; v.muted = muted; v.playsInline = true; v.crossOrigin = 'anonymous'
    v.src = typeof src === 'string' ? src : URL.createObjectURL(src)
    v.onloadeddata = () => res(v)
    v.onerror = () => rej(new Error('Dieses Video kann der Browser nicht abspielen (Codec nicht unterstützt). Tipp: In Chrome oder Edge öffnen oder vorher in WebM/MP4 umwandeln.'))
  })
}
export function seek(v, t) {
  return new Promise<any>((res) => {
    const T = Math.max(0, Math.min(t, (v.duration || 0) - 0.001))
    if (Math.abs(v.currentTime - T) < 0.001 && v.readyState >= 2) { res(undefined); return }
    const done = () => { v.removeEventListener('seeked', done); res(undefined) }
    v.addEventListener('seeked', done); v.currentTime = T
  })
}
export async function grab(v, t, w, h) {
  await seek(v, t)
  const c = document.createElement('canvas'); c.width = w || v.videoWidth; c.height = h || v.videoHeight
  c.getContext('2d').drawImage(v, 0, 0, c.width, c.height)
  return c
}
export function hasAudio(v) {
  if (v.mozHasAudio !== undefined) return v.mozHasAudio
  if (v.webkitAudioDecodedByteCount !== undefined) return v.webkitAudioDecodedByteCount > 0 || null
  if (v.audioTracks) return v.audioTracks.length > 0
  return null
}

/* Video in Echtzeit neu kodieren: Frames über Canvas, Ton über Web Audio.
   draw(ctx, video, w, h) zeichnet einen Frame. */
export async function recordVideo(file, { w, h, draw, start = 0, end, rate = 1, audio = true, video: withVideo = true, vbr, abr = 128000, mime, fps = 30, onProgress, signal }) {
  const v = await loadVideo(file, { muted: false })
  end = Math.min(end ?? v.duration, v.duration)
  const tracks = []
  let c, g
  if (withVideo) {
    c = document.createElement('canvas'); c.width = w; c.height = h; g = c.getContext('2d')
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h)
    tracks.push(...c.captureStream(fps).getVideoTracks())
  }
  let src, dest
  if (audio) {
    const ac = audioCtx(); await ac.resume()
    src = ac.createMediaElementSource(v); dest = ac.createMediaStreamDestination(); src.connect(dest)
    tracks.push(...dest.stream.getAudioTracks())
  } else v.muted = true
  const stream = new MediaStream(tracks)
  const type = mime || pickMime(withVideo ? 'video' : 'audio')
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: vbr, audioBitsPerSecond: abr })
  const chunks = []
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data)
  await seek(v, start)
  v.playbackRate = rate; v.preservesPitch = true
  const done = new Promise<any>((res) => { rec.onstop = res })
  let stopped = false
  const stop = () => { if (stopped) return; stopped = true; v.pause(); if (rec.state !== 'inactive') rec.stop() }
  signal?.addEventListener('abort', stop)
  if (withVideo) draw(g, v, w, h)
  rec.start(250)
  await v.play()
  const tick = () => {
    if (stopped) return
    if (withVideo) draw(g, v, w, h)
    onProgress?.((v.currentTime - start) / (end - start))
    if (v.currentTime >= end - 0.005 || v.ended) { stop(); return }
    next()
  }
  const next = () => (withVideo && v.requestVideoFrameCallback ? v.requestVideoFrameCallback(tick) : requestAnimationFrame(tick))
  next()
  // Sicherheitsnetz, falls keine Frame-Callbacks kommen (z. B. reines Audio)
  const iv = setInterval(() => { onProgress?.((v.currentTime - start) / (end - start)); if (v.currentTime >= end - 0.005 || v.ended) stop() }, 100)
  v.onended = stop
  await done
  clearInterval(iv)
  try { src?.disconnect() } catch { /* */ }
  URL.revokeObjectURL(v.src)
  if (signal?.aborted) throw new Error('Abgebrochen.')
  return fixDuration(new Blob(chunks, { type: type.split(';')[0] }), ((end - start) / rate) * 1000)
}
