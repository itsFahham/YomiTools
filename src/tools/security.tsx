import { useEffect, useState } from 'react'
import exifr from 'exifr'
import effList from 'diceware-wordlist-en-eff'
import DE from '../lib/words-de.ts'
import { CopyBtn, Drop, KV, Table, download, zipAndDownload, fmtBytes, canvasBlob } from '../lib/ui.tsx'
import { randomFrom, randBytes, jwtParts } from '../lib/crypto.ts'
import { randInt, b64, hex } from '../lib/textfx.ts'

const C = (slug, name, desc, f, fn, x: Record<string, any> = {}) => ({ slug, name, desc, kind: 'calc', f, fn, regen: 1, ...x })
const T = (slug, name, desc, fn, x: Record<string, any> = {}) => ({ slug, name, desc, kind: 'text', fn, ...x })
const EN = Object.values(effList)

/* ── Stärke ── */
function strength(bits) {
  if (bits < 40) return ['Sehr schwach', '#c0392b', 'Sekunden']
  if (bits < 60) return ['Schwach', '#d9822b', 'Stunden bis Tage']
  if (bits < 80) return ['Ordentlich', '#c9a227', 'Jahre']
  if (bits < 110) return ['Stark', '#3d8b4f', 'Jahrtausende']
  return ['Sehr stark', '#2a6f3d', 'praktisch unknackbar']
}
function Meter({ bits }: any) {
  const [l, c, t] = strength(bits)
  return (
    <div>
      <div className="row" style={{ justifyContent: 'space-between', fontSize: 13 }}><b style={{ color: c }}>{l}</b><span className="note">≈ {Math.round(bits)} Bit Entropie · Offline-Angriff: {t}</span></div>
      <div style={{ height: 8, borderRadius: 5, background: 'var(--panel2)', marginTop: 6, overflow: 'hidden' }}><div style={{ width: Math.min(100, (bits / 128) * 100) + '%', height: '100%', background: c, transition: 'width .2s' }} /></div>
    </div>
  )
}
/* Erstes Ergebnis groß in der Mitte, darunter die übrigen */
function HeroList({ items, bits }: any) {
  const [l, c, t] = strength(bits)
  const [first, ...rest] = items
  return (
    <div className="hero-res">
      <code className="hero-val">{first}</code>
      <div className="row" style={{ justifyContent: 'center' }}><CopyBtn text={first} className="p" /></div>
      <div className="hero-meter" title={`Offline-Angriff: ${t}`}>
        <div className="meter">{[0, 1, 2, 3].map((i) => <i key={i} style={{ background: bits >= [1, 40, 80, 110][i] ? c : undefined }} />)}</div>
        <p><b style={{ color: c }}>{l}</b> · {Math.round(bits)} Bit · {t}</p>
      </div>
      {rest.length > 0 && <div className="hero-rest">{rest.map((p, i) => <div key={i} className="hero-row"><code>{p}</code><CopyBtn text={p} label="" className="ghost" /></div>)}</div>}
    </div>
  )
}
const SETS = { up: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', lo: 'abcdefghijklmnopqrstuvwxyz', dg: '0123456789', sy: '!@#$%^&*()-_=+[]{};:,.?/~' }
function password(o) {
  let sets = Object.keys(SETS).filter((k) => o[k]).map((k) => SETS[k])
  if (o.sy && o.syc) sets = sets.map((s) => (s === SETS.sy ? o.syc : s))
  if (o.amb) sets = sets.map((s) => s.replace(/[0O1lI|]/g, ''))
  sets = sets.filter(Boolean)
  if (!sets.length) throw new Error('Bitte mindestens einen Zeichensatz wählen.')
  const all = sets.join('')
  const n = Math.max(4, Math.min(256, +o.len || 16))
  // mindestens ein Zeichen aus jedem gewählten Satz, Rest zufällig, dann mischen
  const chars = sets.map((s) => s[randInt(s.length)])
  while (chars.length < n) chars.push(all[randInt(all.length)])
  for (let i = chars.length - 1; i > 0; i--) { const j = randInt(i + 1); [chars[i], chars[j]] = [chars[j], chars[i]] }
  return { pw: chars.join(''), bits: n * Math.log2(all.length) }
}

function passphrase(o) {
  const W = o.lang === 'de' ? DE : EN
  const n = Math.max(3, Math.min(20, +o.n || 6))
  let words: string[] = Array.from({ length: n }, () => W[randInt(W.length)] as string)
  if (o.cap) words = words.map((w) => w[0].toUpperCase() + w.slice(1))
  let bits = n * Math.log2(W.length)
  if (o.num) { const i = randInt(n); words[i] += String(randInt(10)); bits += Math.log2(10 * n) }
  return { pw: words.join(o.sep === 'space' ? ' ' : o.sep), bits }
}

/* ── EXIF ── */
const EXIF_OPTS = { tiff: true, exif: true, gps: true, interop: true, ifd1: false, xmp: true, iptc: true, icc: false, jfif: true, ihdr: true, makerNote: false, userComment: true, mergeOutput: false, translateValues: true, reviveValues: true, sanitize: true }
const GROUP = { ifd0: 'Kamera & Bild', exif: 'Aufnahme', gps: 'GPS-Standort', iptc: 'IPTC (Autor, Rechte)', xmp: 'XMP', jfif: 'JFIF', ihdr: 'PNG', interop: 'Interop' }
const show = (v) => (v instanceof Date ? v.toLocaleString('de-DE') : v instanceof Uint8Array ? `${v.length} Byte` : Array.isArray(v) ? v.join(', ') : typeof v === 'object' && v ? JSON.stringify(v) : String(v))

export function ExifViewer() {
  const [file, setFile] = useState<any>(null)
  const [data, setData] = useState<any>(null)
  const [thumb, setThumb] = useState<any>(null)
  const [err, setErr] = useState<any>(null)
  const load = async ([f]) => {
    setFile(f); setErr(null); setData(null); setThumb(null)
    try {
      const d = await exifr.parse(f, EXIF_OPTS)
      const gps = await exifr.gps(f).catch(() => null)
      setData({ groups: d || {}, gps })
      setThumb(await exifr.thumbnailUrl(f).catch(() => null) || URL.createObjectURL(f))
    } catch (e) { setErr(e.message) }
  }
  const groups = data ? Object.entries(data.groups).filter(([, v]) => v && typeof v === 'object' && Object.keys(v).length) : []
  const count = groups.reduce((a, [, v]) => a + Object.keys(v).length, 0)
  const i0 = data?.groups.ifd0 || {}, ex = data?.groups.exif || {}
  return (
    <>
      <Drop onFiles={load} accept="image/*,.heic,.heif,.tif,.tiff" label="Foto ablegen (JPG, HEIC, PNG, TIFF, WebP)" />
      {err && <div className="err" style={{ marginTop: 12 }}>{err}</div>}
      {data && (
        <div style={{ display: 'grid', gap: 14, marginTop: 14 }}>
          <div className="two">
            <div className="stage checker" style={{ borderRadius: 10, display: 'block', textAlign: 'center' }}>{thumb && <img src={thumb} alt="" style={{ maxWidth: '100%', maxHeight: 280 }} />}</div>
            <div style={{ display: 'grid', gap: 10, alignContent: 'start' }}>
              {data.gps ? (
                <div className="err" style={{ background: 'var(--acc-soft)', color: 'inherit' }}>
                  <b>Dieses Foto verrät, wo es aufgenommen wurde.</b><br />
                  {data.gps.latitude.toFixed(6)}, {data.gps.longitude.toFixed(6)} · <a href={`https://www.openstreetmap.org/?mlat=${data.gps.latitude}&mlon=${data.gps.longitude}#map=16/${data.gps.latitude}/${data.gps.longitude}`} target="_blank" rel="noreferrer noopener">Auf Karte zeigen</a>
                </div>
              ) : <div className="note">Keine GPS-Daten gefunden.</div>}
              <KV items={[['Felder', count, 1], ['Datei', `${file.name} · ${fmtBytes(file.size)}`], ['Kamera', [i0.Make, i0.Model].filter(Boolean).join(' ') || '–'], ['Objektiv', ex.LensModel || '–'], ['Aufgenommen', ex.DateTimeOriginal ? show(ex.DateTimeOriginal) : '–'], ['Belichtung', [ex.ExposureTime && (ex.ExposureTime < 1 ? `1/${Math.round(1 / ex.ExposureTime)} s` : ex.ExposureTime + ' s'), ex.FNumber && `f/${ex.FNumber}`, ex.ISO && `ISO ${ex.ISO}`, ex.FocalLength && `${ex.FocalLength} mm`].filter(Boolean).join(' · ') || '–'], ['Software', i0.Software || '–'], ['Autor', i0.Artist || data.groups.iptc?.Byline || '–']]} />
            </div>
          </div>
          {groups.map(([g, v]) => (
            <div key={g}>
              <h2 style={{ marginTop: 6 }}>{GROUP[g] || g}</h2>
              <Table head={['Feld', 'Wert']} rows={Object.entries(v).map(([k, x]) => [k, <span key={k} style={{ wordBreak: 'break-word' }}>{show(x)}</span>])} />
            </div>
          ))}
          {!groups.length && <div className="note">Keine Metadaten enthalten – das Bild ist sauber.</div>}
        </div>
      )}
    </>
  )
}

/* Verlustfreies Entfernen: JPEG-APP-Segmente bzw. PNG-Text-Chunks streichen */
function stripJpeg(u8, keepIcc) {
  if (u8[0] !== 0xff || u8[1] !== 0xd8) return null
  const out = [u8.subarray(0, 2)]
  let i = 2, removed = 0
  while (i < u8.length) {
    if (u8[i] !== 0xff) return null
    const m = u8[i + 1]
    if (m === 0xda) { out.push(u8.subarray(i)); break }
    const len = (u8[i + 2] << 8) | u8[i + 3]
    const seg = u8.subarray(i, i + 2 + len)
    const isApp = m >= 0xe1 && m <= 0xef
    const isIcc = m === 0xe2 && String.fromCharCode(...seg.subarray(4, 15)) === 'ICC_PROFILE'
    if ((isApp && !(keepIcc && isIcc)) || m === 0xfe) removed++
    else out.push(seg)
    i += 2 + len
  }
  const total = out.reduce((a, b) => a + b.length, 0)
  const r = new Uint8Array(total); let o = 0
  for (const s of out) { r.set(s, o); o += s.length }
  return { bytes: r, removed }
}
function stripPng(u8) {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10]
  if (!sig.every((b, i) => u8[i] === b)) return null
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength)
  const out = [u8.subarray(0, 8)]; let i = 8, removed = 0
  while (i < u8.length) {
    const len = dv.getUint32(i); const type = String.fromCharCode(...u8.subarray(i + 4, i + 8))
    const chunk = u8.subarray(i, i + 12 + len)
    if (['tEXt', 'iTXt', 'zTXt', 'eXIf', 'tIME'].includes(type)) removed++
    else out.push(chunk)
    i += 12 + len
  }
  const r = new Uint8Array(out.reduce((a, b) => a + b.length, 0)); let o = 0
  for (const s of out) { r.set(s, o); o += s.length }
  return { bytes: r, removed }
}
async function reencode(f) {
  const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' })
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height
  c.getContext('2d').drawImage(bmp, 0, 0)
  const type = f.type === 'image/png' ? 'image/png' : f.type === 'image/webp' ? 'image/webp' : 'image/jpeg'
  return { bytes: new Uint8Array(await (await canvasBlob(c, type, 0.95)).arrayBuffer()), type }
}

export function ExifRemover() {
  const [res, setRes] = useState([])
  const [keepIcc, setKeepIcc] = useState(true)
  const [busy, setBusy] = useState(false)
  const run = async (files) => {
    setBusy(true)
    const out = []
    for (const f of files) {
      try {
        const u8 = new Uint8Array(await f.arrayBuffer())
        let orient = 1
        try { orient = (await exifr.orientation(f)) || 1 } catch { /* keine EXIF */ }
        let r: any = orient === 1 ? (stripJpeg(u8, keepIcc) || stripPng(u8)) : null
        let how = 'verlustfrei'
        let name = f.name
        if (!r) {
          const e = await reencode(f); r = { bytes: e.bytes }; how = orient !== 1 ? 'neu kodiert (Drehung übernommen)' : 'neu kodiert'
          if (e.type === 'image/jpeg' && !/\.jpe?g$/i.test(name)) name = name.replace(/\.[^.]+$/, '') + '.jpg'
        }
        const before = await exifr.parse(f, { gps: true, tiff: true, xmp: true, iptc: true }).catch(() => null)
        out.push({ name: name.replace(/(\.[^.]+)$/, '-sauber$1'), data: r.bytes, size: f.size, nsize: r.bytes.length, how, gps: !!(before?.latitude), fields: before ? Object.keys(before).length : 0 })
      } catch (e) { out.push({ name: f.name, error: e.message }) }
    }
    setRes(out); setBusy(false)
  }
  const ok = res.filter((r) => !r.error)
  return (
    <>
      <Drop onFiles={run} accept="image/*,.heic" multiple label="Fotos ablegen – Metadaten werden lokal entfernt" />
      <label className="ck" style={{ marginTop: 10 }}><input type="checkbox" checked={keepIcc} onChange={(e) => setKeepIcc(e.target.checked)} /> Farbprofil (ICC) behalten</label>
      {busy && <div className="note" style={{ marginTop: 10 }}>Wird bereinigt …</div>}
      {res.length > 0 && (
        <div style={{ display: 'grid', gap: 12, marginTop: 14 }}>
          <div className="row">
            {ok.length === 1 ? <button className="btn p" onClick={() => download(ok[0].data, ok[0].name)}>Bild herunterladen</button> : ok.length > 1 && <button className="btn p" onClick={() => zipAndDownload(ok.map((r) => ({ name: r.name, data: r.data })), 'ohne-metadaten.zip')}>Alle als ZIP</button>}
          </div>
          <Table head={['Datei', 'Vorher', 'Nachher', 'Entfernt', 'Methode', '']} rows={res.map((r, i) => (r.error ? [r.name, '–', '–', '–', <span key="e" className="err">{r.error}</span>, ''] : [r.name, fmtBytes(r.size), fmtBytes(r.nsize), `${r.fields} Felder${r.gps ? ' inkl. GPS' : ''}`, r.how, <button key={i} className="btn sm" onClick={() => download(r.data, r.name)}>Laden</button>]))} />
        </div>
      )}
    </>
  )
}

/* ── JWT-Prüfung ── */
const CLAIMS = { iss: 'Aussteller', sub: 'Subjekt (Nutzer)', aud: 'Empfänger', exp: 'Ablauf', nbf: 'Gültig ab', iat: 'Ausgestellt', jti: 'Token-ID', scope: 'Berechtigungen', scp: 'Berechtigungen', azp: 'Autorisierte Partei', nonce: 'Nonce', email: 'E-Mail', name: 'Name', roles: 'Rollen', sid: 'Sitzung' }
function JwtInspect() {
  const [t, setT] = useState('')
  const [now, setNow] = useState(Date.now() / 1000)
  useEffect(() => { const i = setInterval(() => setNow(Date.now() / 1000), 1000); return () => clearInterval(i) }, [])
  let r = null, err = null
  try { if (t.trim()) r = jwtParts(t.trim()) } catch (e) { err = e.message }
  const p = r?.payload || {}, h = r?.header || {}
  const dur = (s) => { const a = Math.abs(s); const d = Math.floor(a / 86400), hh = Math.floor((a % 86400) / 3600), m = Math.floor((a % 3600) / 60), ss = Math.floor(a % 60); return [d && d + ' T', hh && hh + ' Std', m && m + ' Min', !d && ss + ' s'].filter(Boolean).join(' ') }
  const warn = []
  if (r) {
    if (!h.alg || h.alg.toLowerCase() === 'none') warn.push('Algorithmus „none“ – das Token ist nicht signiert und darf nicht akzeptiert werden.')
    if (!p.exp) warn.push('Kein Ablaufdatum (exp) – das Token gilt unbegrenzt.')
    else if (p.exp < now) warn.push(`Abgelaufen seit ${dur(now - p.exp)}.`)
    if (p.nbf && p.nbf > now) warn.push(`Noch nicht gültig – erst in ${dur(p.nbf - now)}.`)
    if (p.iat && p.iat > now + 60) warn.push('Ausstellungszeit (iat) liegt in der Zukunft.')
    if (p.exp && p.iat && p.exp - p.iat > 86400 * 30) warn.push(`Sehr lange Laufzeit (${dur(p.exp - p.iat)}).`)
    if (!p.aud) warn.push('Kein Empfänger (aud) – das Token könnte für andere Dienste wiederverwendet werden.')
    if (!p.iss) warn.push('Kein Aussteller (iss).')
    if (/^HS/.test(h.alg || '') && r.sig.length < 32) warn.push('Auffällig kurze HMAC-Signatur.')
    const sens = Object.keys(p).filter((k) => /pass|secret|pwd|token|key|ssn|iban|card/i.test(k))
    if (sens.length) warn.push(`Möglicherweise sensible Daten im Klartext: ${sens.join(', ')}. JWT-Inhalte sind nur kodiert, nicht verschlüsselt.`)
  }
  const tm = (s) => `${new Date(s * 1000).toLocaleString('de-DE')} (${s < now ? 'vor ' + dur(now - s) : 'in ' + dur(s - now)})`
  return (
    <>
      <textarea value={t} onChange={(e) => setT(e.target.value)} aria-label="eyJhbGciOi… hier einfügen" placeholder="eyJhbGciOi… hier einfügen" spellCheck={false} style={{ minHeight: 110 }} />
      {err && <div className="err" style={{ marginTop: 12 }}>{err}</div>}
      {r && (
        <div style={{ display: 'grid', gap: 12, marginTop: 14 }}>
          <KV items={[['Status', !p.exp ? 'Kein Ablauf' : p.exp < now ? 'Abgelaufen' : `Gültig – noch ${dur(p.exp - now)}`, 1], ['Algorithmus', h.alg || '–'], ['Schlüssel-ID (kid)', h.kid || '–'], ['Typ', h.typ || '–']]} />
          {warn.length > 0 && <div className="box" style={{ display: 'grid', gap: 6 }}>{warn.map((w, i) => <div key={i}>⚠︎ {w}</div>)}</div>}
          <Table head={['Claim', 'Bedeutung', 'Wert']} rows={Object.entries(p).map(([k, v]) => [<code key="k">{k}</code>, CLAIMS[k] || '', ['exp', 'nbf', 'iat', 'auth_time'].includes(k) && typeof v === 'number' ? tm(v) : typeof v === 'object' ? JSON.stringify(v) : String(v)])} />
          <div className="note">Die Signatur wird hier nicht geprüft – dafür gibt es den JWT-Decoder im Entwickler-Bereich.</div>
        </div>
      )}
    </>
  )
}

export default [
  C('password-generator', 'Passwort-Generator', 'Starke Zufallspasswörter mit Entropie-Schätzung.', [
    { k: 'len', l: 'Länge', t: 'range', v: 20, min: 6, max: 128 },
    { k: 'n', l: 'Anzahl', t: 'number', v: 5, min: 1, max: 100 },
    { k: 'up', l: 'Großbuchstaben (A–Z)', t: 'check', v: true }, { k: 'lo', l: 'Kleinbuchstaben (a–z)', t: 'check', v: true },
    { k: 'dg', l: 'Ziffern (0–9)', t: 'check', v: true }, { k: 'sy', l: 'Sonderzeichen (#$%)', t: 'check', v: true },
    { k: 'syc', l: 'Erlaubte Sonderzeichen', v: SETS.sy, if: (o) => o.sy, bar: 1 },
    { k: 'amb', l: 'Verwechselbare Zeichen meiden (0 O 1 l I)', t: 'check' },
  ], (o) => { const r = Array.from({ length: Math.min(100, +o.n || 1) }, () => password(o)); return { node: <HeroList items={r.map((x) => x.pw)} bits={r[0].bits} /> } }, { top: 1, k: 'passwort kennwort sicher' }),
  C('passphrase-generator', 'Passphrasen-Generator', 'Merkbare Passphrasen aus mehreren Wörtern.', [
    { k: 'n', l: 'Wörter', t: 'range', v: 6, min: 3, max: 12 },
    { k: 'lang', l: 'Wortliste', t: 'select', v: 'en', o: [['en', 'Englisch (EFF, 7776 Wörter)'], ['de', `Deutsch (${DE.length} Wörter)`]] },
    { k: 'sep', l: 'Trennzeichen', t: 'select', v: '-', o: [['-', 'Bindestrich'], ['space', 'Leerzeichen'], ['.', 'Punkt'], ['_', 'Unterstrich'], ['', 'Keins']] },
    { k: 'cap', l: 'Wörter groß beginnen', t: 'check' }, { k: 'num', l: 'Eine Ziffer einfügen', t: 'check' },
    { k: 'c', l: 'Anzahl', t: 'number', v: 5, min: 1, max: 50 },
  ], (o) => { const r = Array.from({ length: Math.min(50, +o.c || 1) }, () => passphrase(o)); return { node: <HeroList items={r.map((x) => x.pw)} bits={r[0].bits} /> } }, { k: 'diceware merkbar' }),
  { slug: 'exif-viewer', name: 'EXIF-Viewer', desc: 'Sieh genau, was deine Fotos verraten.', C: ExifViewer, k: 'metadaten gps kamera foto' },
  { slug: 'exif-remover', name: 'EXIF entfernen', desc: 'Standort- und Kameradaten aus Fotos löschen.', C: ExifRemover, k: 'metadaten gps löschen datenschutz' },
  { slug: 'jwt-inspect', name: 'Token prüfen', desc: 'Claims und Ablauf eines JWT kontrollieren, bevor du es verwendest.', C: JwtInspect, k: 'jwt token ablauf' },
  C('random-hex', 'Zufälliger Hex-Wert', 'Sichere zufällige Hexadezimal-Zeichenketten.', [
    { k: 'bytes', l: 'Länge in Byte', t: 'number', v: 32, min: 1, max: 1024 }, { k: 'n', l: 'Anzahl', t: 'number', v: 5, min: 1, max: 200 },
    { k: 'up', l: 'Großbuchstaben', t: 'check' }, { k: 'px', l: 'Mit 0x-Präfix', t: 'check' },
  ], (o) => ({ kv: [['Zeichen', (+o.bytes || 1) * 2], ['Entropie', `${(+o.bytes || 1) * 8} Bit`]], text: Array.from({ length: Math.min(200, +o.n || 1) }, () => { let h = hex(randBytes(Math.min(1024, +o.bytes || 1))); if (o.up) h = h.toUpperCase(); return (o.px ? '0x' : '') + h }).join('\n') })),
  C('random-base64', 'Zufallsbytes / Schlüssel', 'Sichere Zufallsbytes als Hex, Base64 und Base64URL.', [
    { k: 'bytes', l: 'Länge in Byte', t: 'select', v: '32', o: [['16', '16 Byte (128 Bit)'], ['24', '24 Byte (192 Bit)'], ['32', '32 Byte (256 Bit)'], ['48', '48 Byte (384 Bit)'], ['64', '64 Byte (512 Bit)']] },
  ], (o) => { const b = randBytes(+o.bytes); const rows = [['Base64', b64.enc(b)], ['Base64URL', b64.url(b)], ['Hex', hex(b)], ['.env', `APP_KEY=base64:${b64.enc(b)}`]]; return { table: { head: ['Format', 'Wert', ''], rows: rows.map(([k, v]) => [k, <code key="v" style={{ wordBreak: 'break-all' }}>{v}</code>, <CopyBtn key="c" text={v} label="" />]) } } }),
  C('pin-generator', 'PIN-Generator', 'Zufällige Zahlen-PINs.', [
    { k: 'len', l: 'Stellen', t: 'number', v: 6, min: 3, max: 32 }, { k: 'n', l: 'Anzahl', t: 'number', v: 10, min: 1, max: 500 },
    { k: 'weak', l: 'Schwache PINs vermeiden (1234, 0000, 1990 …)', t: 'check', v: true },
  ], (o) => {
    const len = Math.max(3, Math.min(32, +o.len || 6))
    const weak = (p) => /^(\d)\1+$/.test(p) || '01234567890123456789'.includes(p) || '98765432109876543210'.includes(p) || (len === 4 && /^(19|20)\d\d$/.test(p)) || /^(\d\d)\1+$/.test(p)
    const out = []
    while (out.length < Math.min(500, +o.n || 1)) { const p = randomFrom('0123456789', len); if (!o.weak || !weak(p)) out.push(p) }
    return { kv: [['Kombinationen', (10 ** len).toLocaleString('de-DE')], ['Entropie', `${(len * Math.log2(10)).toFixed(1)} Bit`]], text: out.join('\n') }
  }),
]

export { strength, Meter }
