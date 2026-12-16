import { useEffect, useMemo, useState } from 'react'
import * as yaml from 'js-yaml'
import { format as sqlFormat } from 'sql-formatter'
import { Form, useForm, KV, Table, CopyBtn, Out, Err, fmtN } from '../lib/ui.tsx'
import { esc, diffHtml, CASES, slugify, b64, hex, unhex, utf8, deutf8 } from '../lib/textfx.ts'
import { digest, hmac, b32enc, b32dec, uuid4, uuid7, randomFrom, jwtParts, jwtVerify } from '../lib/crypto.ts'
import { parse as parseColor, formats, contrast, toHex, rgbToHsl, hslToRgb } from '../lib/color.ts'
import { cronNext, cronExplain, formatXml, formatHtml, minifyHtml, formatCss, minifyCss, parseUA } from '../lib/devfx.ts'
import { RefTable, HTTP_STATUS, MIME } from './ref.tsx'

const T = (slug, name, desc, fn, x: Record<string, any> = {}) => ({ slug, name, desc, kind: 'text', fn, ...x })
const C = (slug, name, desc, f, fn, x: Record<string, any> = {}) => ({ slug, name, desc, kind: 'calc', f, fn, ...x })
const dir = (v = 'enc', a = 'Kodieren', b = 'Dekodieren') => ({ k: 'd', l: 'Richtung', t: 'radio', v, o: [['enc', a], ['dec', b]] })

/* ── Regex tester ── */
function RegexTester() {
  const [p, setP] = useState('(\\d{4})-(\\d{2})-(\\d{2})')
  const [fl, setFl] = useState('g')
  const [t, setT] = useState('Termine: 2026-03-14, 2026-04-01 und 2025-12-24.')
  const [rep, setRep] = useState('$3.$2.$1')
  let re, err
  try { re = new RegExp(p, fl) } catch (e) { err = e }
  const ms = re ? (fl.includes('g') ? [...t.matchAll(re)] : [t.match(re)].filter(Boolean)) : []
  let html = '', last = 0
  if (re && p) for (const m of ms) { if (m[0] === '' && m.index === last && last) continue; html += esc(t.slice(last, m.index)) + `<mark>${esc(m[0])}</mark>`; last = m.index + m[0].length }
  html += esc(t.slice(last))
  return (
    <>
      <div className="form" style={{ gridTemplateColumns: '1fr 120px' }}>
        <label>Muster<input type="text" value={p} onChange={(e) => setP(e.target.value)} style={{ fontFamily: 'var(--mono)' }} spellCheck={false} /></label>
        <label>Flags<input type="text" value={fl} onChange={(e) => setFl(e.target.value.replace(/[^dgimsuyv]/g, ''))} style={{ fontFamily: 'var(--mono)' }} /></label>
      </div>
      <div className="chips" style={{ marginBottom: 12 }}>{[['g', 'global'], ['i', 'ohne Groß/klein'], ['m', 'mehrzeilig'], ['s', 'Punkt = alles'], ['u', 'Unicode']].map(([f, l]) => <button key={f} className={`chip ${fl.includes(f) ? 'on' : ''}`} onClick={() => setFl(fl.includes(f) ? fl.replace(f, '') : fl + f)}>{f} · {l}</button>)}</div>
      {err && <div className="err">{err.message}</div>}
      <div className="two">
        <div><div className="io-head">Testtext</div><textarea value={t} onChange={(e) => setT(e.target.value)} spellCheck={false} /></div>
        <div><div className="io-head">Treffer: {ms.length}</div><div className="out" dangerouslySetInnerHTML={{ __html: html }} style={{ minHeight: 190 }} /></div>
      </div>
      {ms.length > 0 && <div style={{ marginTop: 14 }}><Table head={['#', 'Treffer', 'Position', ...Array.from({ length: Math.max(0, ...ms.map((m) => m.length - 1)) }, (_, i) => `Gruppe ${i + 1}`)]} rows={ms.map((m, i) => [i + 1, m[0], m.index, ...m.slice(1)])} /></div>}
      <div className="form" style={{ marginTop: 14 }}><label className="wide">Ersetzen durch ($1, $2, $&lt;name&gt;)<input type="text" value={rep} onChange={(e) => setRep(e.target.value)} style={{ fontFamily: 'var(--mono)' }} /></label></div>
      {re && <Out text={t.replace(re, rep)} />}
    </>
  )
}
const PATTERNS = [
  ['E-Mail', '^[\\w.+-]+@[\\w-]+(\\.[\\w-]+)+$', 'name@example.com'],
  ['URL', '^https?:\\/\\/[\\w.-]+(?:\\.[\\w.-]+)+[\\w\\-._~:/?#[\\]@!$&\'()*+,;=%]*$', 'https://example.com/pfad?x=1'],
  ['IPv4', '^((25[0-5]|2[0-4]\\d|1?\\d?\\d)\\.){3}(25[0-5]|2[0-4]\\d|1?\\d?\\d)$', '192.168.0.1'],
  ['IPv6 (vereinfacht)', '^[0-9a-fA-F:]{2,39}$', '2001:db8::1'],
  ['Datum ISO (JJJJ-MM-TT)', '^\\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])$', '2026-12-14'],
  ['Datum deutsch (TT.MM.JJJJ)', '^(0?[1-9]|[12]\\d|3[01])\\.(0?[1-9]|1[0-2])\\.\\d{4}$', '14.12.2026'],
  ['Uhrzeit 24h', '^([01]\\d|2[0-3]):[0-5]\\d$', '23:59'],
  ['Deutsche PLZ', '^\\d{5}$', '10115'],
  ['Telefon (international)', '^\\+?[1-9]\\d{1,14}$', '+4930123456'],
  ['IBAN', '^[A-Z]{2}\\d{2}[A-Z0-9]{11,30}$', 'DE89370400440532013000'],
  ['Kreditkarte (grob)', '^\\d{13,19}$', '4111111111111111'],
  ['Hex-Farbe', '^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$', '#ff8800'],
  ['Slug', '^[a-z0-9]+(?:-[a-z0-9]+)*$', 'mein-artikel-2'],
  ['Benutzername', '^[a-zA-Z0-9_]{3,20}$', 'yomi_user'],
  ['Starkes Passwort', '^(?=.*[a-z])(?=.*[A-Z])(?=.*\\d)(?=.*[^\\w\\s]).{12,}$', 'Sicher!Passwort1'],
  ['UUID', '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$', '123e4567-e89b-42d3-a456-426614174000'],
  ['SemVer', '^\\d+\\.\\d+\\.\\d+(?:-[\\w.]+)?(?:\\+[\\w.]+)?$', '1.4.2-beta.1'],
  ['HTML-Tag', '<\\/?[a-zA-Z][^>]*>', '<div class="x">'],
  ['Ganze Zahl', '^-?\\d+$', '-42'],
  ['Dezimalzahl', '^-?\\d+([.,]\\d+)?$', '3,14'],
  ['Nur Buchstaben (inkl. Umlaute)', '^\\p{L}+$', 'Größe'],
  ['Doppelte Wörter', '\\b(\\w+)\\s+\\1\\b', 'die die'],
  ['Leerzeichen am Zeilenende', '[ \\t]+$', 'Text   '],
  ['MAC-Adresse', '^([0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}$', '00:1A:2B:3C:4D:5E'],
]
function RegexLibrary() {
  const [t, setT] = useState('')
  return (
    <>
      <input aria-label="Eigenen Testwert eingeben, um alle Muster zu prüfen …" type="text" placeholder="Eigenen Testwert eingeben, um alle Muster zu prüfen …" value={t} onChange={(e) => setT(e.target.value)} style={{ marginBottom: 12 }} />
      <Table head={['Muster', 'Ausdruck', 'Beispiel', t ? 'Passt?' : '', '']} rows={PATTERNS.map(([n, p, ex]) => { let ok = ''; if (t) { try { ok = new RegExp(p, 'u').test(t) ? '✓ ja' : '– nein' } catch { ok = '?' } } return [n, <code key="c" style={{ wordBreak: 'break-all' }}>{p}</code>, ex, ok, <CopyBtn key="b" text={p} label="" />] })} />
    </>
  )
}

/* ── Colour picker / converter ── */
function ColorTools() {
  const [v, setV] = useState('#b93d0b')
  const c = parseColor(v)
  const hsl = c ? rgbToHsl(c) : null
  return (
    <div className="two">
      <div className="box">
        <div className="row" style={{ marginBottom: 12 }}>
          <input type="color" value={c ? toHex({ ...c, a: 1 }) : '#000000'} onChange={(e) => setV(e.target.value)} style={{ width: 64, height: 64 }} aria-label="Farbe wählen" />
          <input type="text" value={v} onChange={(e) => setV(e.target.value)} style={{ flex: 1, fontFamily: 'var(--mono)' }} aria-label="#hex, rgb(), hsl(), oklch() oder Name" placeholder="#hex, rgb(), hsl(), oklch() oder Name" />
          {'EyeDropper' in window && <button className="btn" onClick={async () => { try { const r = await new window.EyeDropper!().open(); setV(r.sRGBHex) } catch { /* abgebrochen */ } }}>Pipette</button>}
        </div>
        {!c ? <div className="err">Unbekannte Farbe. Probier z. B. #ff8800, rgb(255 136 0), hsl(30 100% 50%) oder „tomato“.</div> : (
          <>
            <div className="swatch" style={{ height: 120, borderRadius: 12, background: toHex(c), border: '1px solid var(--line)' }} />
            <div className="form" style={{ marginTop: 14 }}>
              <label>Farbton <span className="rv">{Math.round(hsl.h)}°</span><input type="range" min={0} max={360} value={hsl.h} onChange={(e) => setV(toHex(hslToRgb(+e.target.value, hsl.s, hsl.l)))} /></label>
              <label>Sättigung <span className="rv">{Math.round(hsl.s)}%</span><input type="range" min={0} max={100} value={hsl.s} onChange={(e) => setV(toHex(hslToRgb(hsl.h, +e.target.value, hsl.l)))} /></label>
              <label>Helligkeit <span className="rv">{Math.round(hsl.l)}%</span><input type="range" min={0} max={100} value={hsl.l} onChange={(e) => setV(toHex(hslToRgb(hsl.h, hsl.s, +e.target.value)))} /></label>
            </div>
          </>
        )}
      </div>
      <div>{c && <Table rows={formats(c).map(([k, x]) => [k, <code key="c">{x}</code>, <CopyBtn key="b" text={x} label="" />])} />}
        {c && <div className="swatches" style={{ marginTop: 12 }}>{[90, 75, 60, 45, 30, 15].map((l) => { const x = toHex(hslToRgb(hsl.h, hsl.s, l)); return <button type="button" key={l} style={{ background: x, color: l > 50 ? '#111' : '#fff' }} onClick={() => setV(x)}>{x}</button> })}</div>}
      </div>
    </div>
  )
}

/* ── Keyboard / browser ── */
function KeyboardTester() {
  const [e, setE] = useState<any>(null)
  const [log, setLog] = useState([])
  useEffect(() => {
    const k = (ev) => { if (!/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) ev.preventDefault(); setE(ev); setLog((l) => [ev, ...l].slice(0, 30)) }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])
  return (
    <>
      <div className="box" style={{ textAlign: 'center', padding: 30 }}>
        {e ? <><div className="big">{e.key === ' ' ? 'Leertaste' : e.key}</div><p className="note">Drück eine beliebige Taste</p></> : <p className="lede" style={{ margin: 0 }}>Drück eine beliebige Taste.</p>}
      </div>
      {e && <KV items={[['key', e.key], ['code', e.code], ['keyCode (veraltet)', e.keyCode], ['location', ['Standard', 'Links', 'Rechts', 'Ziffernblock'][e.location]], ['Modifikatoren', [e.ctrlKey && 'Strg', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Meta/⌘'].filter(Boolean).join(' + ') || 'keine'], ['Wiederholt', e.repeat ? 'ja' : 'nein']]} />}
      {log.length > 1 && <div style={{ marginTop: 14 }}><Table head={['key', 'code', 'Modifikatoren']} rows={log.map((x) => [x.key, x.code, [x.ctrlKey && 'Strg', x.altKey && 'Alt', x.shiftKey && 'Shift', x.metaKey && 'Meta'].filter(Boolean).join('+')])} /></div>}
    </>
  )
}
function BrowserInfo() {
  const n = navigator
  const ua = parseUA(n.userAgent)
  const cv = document.createElement('canvas')
  const gl = cv.getContext('webgl2') || cv.getContext('webgl')
  const dbg = gl?.getExtension('WEBGL_debug_renderer_info')
  const yes = (b) => (b ? 'ja' : 'nein')
  return (
    <>
      <KV items={[['Browser', `${ua.browser} ${ua.bv}`], ['Engine', ua.engine], ['System', ua.os], ['Gerät', ua.device], ['Sprache', n.languages?.join(', ')], ['Zeitzone', Intl.DateTimeFormat().resolvedOptions().timeZone],
        ['Bildschirm', `${screen.width} × ${screen.height}`], ['Fenster', `${innerWidth} × ${innerHeight}`], ['Pixeldichte', devicePixelRatio], ['Farbtiefe', screen.colorDepth + ' bit'],
        ['CPU-Kerne', n.hardwareConcurrency ?? '–'], ['Arbeitsspeicher', n.deviceMemory ? `≥ ${n.deviceMemory} GB` : '–'], ['Touch', yes(n.maxTouchPoints > 0)], ['Online', yes(n.onLine)],
        ['Cookies', yes(n.cookieEnabled)], ['Dunkelmodus', yes(matchMedia('(prefers-color-scheme: dark)').matches)], ['Weniger Bewegung', yes(matchMedia('(prefers-reduced-motion: reduce)').matches)],
        ['WebGL', gl ? (gl instanceof WebGL2RenderingContext ? 'WebGL 2' : 'WebGL 1') : 'nein'], ['Grafik', dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '–'],
        ['WebGPU', yes('gpu' in n)], ['Service Worker', yes('serviceWorker' in n)], ['Zwischenablage', yes(!!n.clipboard)], ['Teilen', yes(!!n.share)], ['WebAssembly', yes(typeof WebAssembly === 'object')]]} />
      <h3>User-Agent</h3><Out text={n.userAgent} />
    </>
  )
}

/* ── Playgrounds ── */
function Playground({ def }: any) {
  const [html, setHtml] = useState(def.html ?? '<h1>Hallo Yomi</h1>\n<p>Bearbeite HTML, CSS und JavaScript.</p>\n<button id="b">Klick</button>')
  const [css, setCss] = useState(def.css ?? 'body { font: 16px system-ui; padding: 20px; }\nh1 { color: #b93d0b; }\nbutton { padding: 8px 14px; border-radius: 8px; }')
  const [js, setJs] = useState(def.js ?? "document.getElementById('b')?.addEventListener('click', () => console.log('Geklickt!', new Date().toLocaleTimeString()))\nconsole.log('Bereit')")
  const [log, setLog] = useState([])
  const [doc, setDoc] = useState('')
  const run = () => {
    setLog([])
    const hook = `<script>(function(){const s=(t,a)=>parent.postMessage({yomiLog:[t,a.map(x=>{try{return typeof x==='object'?JSON.stringify(x,null,1):String(x)}catch(e){return String(x)}}).join(' ')]},'*');['log','info','warn','error'].forEach(k=>{const o=console[k];console[k]=(...a)=>{s(k,a);o.apply(console,a)}});addEventListener('error',e=>s('error',[e.message]));})();<\/script>`
    setDoc(`<!doctype html><html><head><meta charset="utf-8"><style>${css}</style>${def.noJs ? '' : hook}</head><body>${html}${def.noJs ? '' : `<script>${js.replace(/<\/script/gi, '<\\/script')}<\/script>`}</body></html>`)
  }
  useEffect(() => { const t = setTimeout(run, 300); return () => clearTimeout(t) }, [html, css, js]) // eslint-disable-line
  useEffect(() => { const m = (e) => e.data?.yomiLog && setLog((l) => [...l, e.data.yomiLog].slice(-200)); window.addEventListener('message', m); return () => window.removeEventListener('message', m) }, [])
  const eds = def.only || ['html', 'css', 'js']
  return (
    <>
      <div className={eds.length > 1 ? 'two' : ''} style={{ marginBottom: 14 }}>
        <div style={{ display: 'grid', gap: 10 }}>
          {eds.includes('html') && <div><div className="io-head">HTML</div><textarea value={html} onChange={(e) => setHtml(e.target.value)} spellCheck={false} style={{ minHeight: 140 }} /></div>}
          {eds.includes('css') && <div><div className="io-head">CSS</div><textarea value={css} onChange={(e) => setCss(e.target.value)} spellCheck={false} style={{ minHeight: 140 }} /></div>}
          {eds.includes('js') && <div><div className="io-head">JavaScript</div><textarea value={js} onChange={(e) => setJs(e.target.value)} spellCheck={false} style={{ minHeight: def.only ? 260 : 140 }} /></div>}
        </div>
        <div>
          <div className="io-head">Vorschau (abgeschottet, ohne Netzwerkzugriff auf deine Daten)<span className="sp" /><button className="btn sm" onClick={run}>Neu laden</button></div>
          <iframe title="Vorschau" sandbox="allow-scripts allow-modals" srcDoc={doc} style={{ width: '100%', height: def.only?.length === 1 ? 160 : 340, border: '1px solid var(--line)', borderRadius: 10, background: '#fff' }} />
          {!def.noJs && <><div className="io-head" style={{ marginTop: 10 }}>Konsole<span className="sp" /><button className="btn sm ghost" onClick={() => setLog([])}>Leeren</button></div>
            <div className="out" style={{ minHeight: 90 }}>{log.map(([t, m], i) => <div key={i} style={{ color: t === 'error' ? 'var(--warn)' : t === 'warn' ? '#b7791f' : undefined }}>{m}</div>)}</div></>}
        </div>
      </div>
    </>
  )
}

/* ── encoding helpers ── */
const toB64 = (s, url?) => { const e = b64.enc(utf8(s)); return url ? e.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : e }
const MORSE = { A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..', 0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.', '.': '.-.-.-', ',': '--..--', '?': '..--..', "'": '.----.', '!': '-.-.--', '/': '-..-.', '(': '-.--.', ')': '-.--.-', '&': '.-...', ':': '---...', ';': '-.-.-.', '=': '-...-', '+': '.-.-.', '-': '-....-', _: '..--.-', '"': '.-..-.', $: '...-..-', '@': '.--.-.', Ä: '.-.-', Ö: '---.', Ü: '..--', ß: '...--..' }
const MORSE_R = Object.fromEntries(Object.entries(MORSE).map(([k, v]) => [v, k]))
const TRACK = /^(utm_\w+|fbclid|gclid|gclsrc|dclid|msclkid|mc_cid|mc_eid|igshid|yclid|_hsenc|_hsmi|mkt_tok|ref_src|ref_url|si|spm|scid|vero_\w+|oly_\w+|rb_clickid|s_cid|wickedid|twclid|ttclid|li_fat_id|epik|__s|_ga|_gl|trk|trkCampaign|cmpid|campaign_id|ad_id|adset_id|feature|sr_share|pd_rd_\w+|pf_rd_\w+|ref|tag)$/i
const cleanUrl = (u, all?) => { try { const x = new URL(u.trim()); for (const k of [...x.searchParams.keys()]) if (all ? /^utm_/i.test(k) : TRACK.test(k)) x.searchParams.delete(k); if (!all && /amazon\./.test(x.host)) { const m = x.pathname.match(/\/(dp|gp\/product)\/(\w{10})/); if (m) { x.pathname = '/dp/' + m[2]; x.search = '' } } return x.toString().replace(/\?$/, '') } catch { return u } }

const CASE = (slug, name, key, desc) => T(slug, name, desc, (t) => CASES[key](t), { sample: 'Hallo Welt, das ist ein Beispiel\nuserProfileSettings' })

export default [
  { slug: 'regex-tester', name: 'Regex-Tester', desc: 'Live-Treffer, Gruppen und Ersetzen mit regulären Ausdrücken.', C: RegexTester, top: 1, k: 'regulärer ausdruck regexp' },
  T('diff-checker', 'Diff-Checker', 'Text und Code vergleichen, Zeile für Zeile oder Wort für Wort.', ({ a, b }, o) => { const d = diffHtml(a, b, o.m, o); return { kv: [['Hinzugefügt', d.add], ['Entfernt', d.del]], html: d.html, cls: 'out diff' } }, { two: ['Alt', 'Neu'], opts: [{ k: 'm', l: 'Vergleich', t: 'radio', v: 'line', o: [['line', 'Zeilen'], ['word', 'Wörter'], ['char', 'Zeichen']] }, { k: 'ignoreWs', l: 'Leerraum ignorieren', t: 'check' }, { k: 'ignoreCase', l: 'Groß/klein ignorieren', t: 'check' }], sample: 'body {\n  color: red;\n  margin: 0;\n}', sampleB: 'body {\n  color: black;\n  margin: 0;\n  padding: 4px;\n}' }),
  T('jwt-decoder', 'JWT-Decoder', 'Header und Claims lesen, HMAC- und RSA/EC-Signaturen prüfen.', async (t, o) => {
    if (!t.trim()) return ''
    const { header, payload } = jwtParts(t)
    const now = Date.now() / 1000
    const tm = (s) => (s ? `${new Date(s * 1000).toLocaleString('de-DE')} (${s < now ? 'vergangen' : 'zukünftig'})` : '–')
    let ver = 'Kein Schlüssel angegeben'
    if (o.key) { try { ver = (await jwtVerify(t, o.key)) ? '✓ Signatur gültig' : '✗ Signatur ungültig' } catch (e) { ver = e.message } }
    return { kv: [['Algorithmus', header.alg], ['Typ', header.typ || '–'], ['Ausgestellt (iat)', tm(payload.iat)], ['Gültig ab (nbf)', tm(payload.nbf)], ['Läuft ab (exp)', tm(payload.exp)], ['Status', payload.exp ? (payload.exp < now ? 'Abgelaufen' : 'Gültig') : 'Kein Ablauf'], ['Signatur', ver]], text: `// Header\n${JSON.stringify(header, null, 2)}\n\n// Payload\n${JSON.stringify(payload, null, 2)}` }
  }, { opts: [{ k: 'key', l: 'Secret oder öffentlicher Schlüssel (PEM) zum Prüfen', t: 'textarea', w: 1, rows: 2 }], sample: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IllvbWkiLCJpYXQiOjE3NjU3MDAwMDB9.zkZ3D6Gv0f0P7l0sJhJ8Hc4o3fGXu6vYqWcG2iQjv5M', help: 'Das Token wird nur in deinem Browser dekodiert.' }),
  { slug: 'color-tools', name: 'Farbwähler', desc: 'Farben wählen und zwischen HEX, RGB, HSL, HSV und OKLCH umrechnen.', C: ColorTools, top: 1, k: 'color picker farbe' },
  C('uuid-generator', 'UUID-Generator', 'UUID v4 und zeitlich sortierbare v7 erzeugen.', [{ k: 'v', l: 'Version', t: 'radio', v: '4', o: [['4', 'v4 (zufällig)'], ['7', 'v7 (zeitbasiert)']] }, { k: 'n', l: 'Anzahl', t: 'number', v: 5, min: 1, max: 1000 }, { k: 'up', l: 'Großbuchstaben', t: 'check' }, { k: 'nh', l: 'Ohne Bindestriche', t: 'check' }], (o) => ({ text: Array.from({ length: Math.min(1000, o.n || 1) }, () => { let u = o.v === '7' ? uuid7() : uuid4(); if (o.nh) u = u.replace(/-/g, ''); return o.up ? u.toUpperCase() : u }).join('\n') }), { regen: 1 }),
  T('url-cleaner', 'URL bereinigen', 'utm_, fbclid, gclid und andere Tracking-Parameter aus Links entfernen.', (t) => t.split('\n').map((l) => (l.trim() ? cleanUrl(l) : l)).join('\n'), { sample: 'https://example.com/artikel?id=42&utm_source=newsletter&utm_medium=email&fbclid=IwAR123\nhttps://www.amazon.de/Produkt-Name/dp/B0ABCDEFGH/ref=sr_1_1?keywords=x&qid=123' }),
  C('timestamp-converter', 'Zeitstempel umrechnen', 'Unix-Zeit, ISO 8601 und Zeitzonen.', [{ k: 'v', l: 'Zeitstempel oder Datum', v: () => String(Math.floor(Date.now() / 1000)), w: 1 }, { k: 'tz', l: 'Zeitzone', t: 'select', v: Intl.DateTimeFormat().resolvedOptions().timeZone, o: Intl.supportedValuesOf?.('timeZone') || ['UTC', 'Europe/Berlin'] }], (o) => {
    const s = String(o.v).trim()
    let d = /^-?\d+(\.\d+)?$/.test(s) ? new Date(+s * (s.replace('-', '').split('.')[0].length > 11 ? 1 : 1000)) : new Date(s)
    if (isNaN(d)) return { error: 'Unbekanntes Format. Erlaubt sind Unix-Sekunden, Millisekunden oder ein Datum wie 2026-12-14T10:00.' }
    const f = (tz) => d.toLocaleString('de-DE', { timeZone: tz, dateStyle: 'full', timeStyle: 'long' })
    const rel = new Intl.RelativeTimeFormat('de', { numeric: 'auto' })
    const diff = (+d - Date.now()) / 1000
    const [n, u] = Math.abs(diff) < 60 ? [diff, 'second'] : Math.abs(diff) < 3600 ? [diff / 60, 'minute'] : Math.abs(diff) < 86400 ? [diff / 3600, 'hour'] : Math.abs(diff) < 2592000 ? [diff / 86400, 'day'] : Math.abs(diff) < 31536000 ? [diff / 2592000, 'month'] : [diff / 31536000, 'year']
    return [['Unix (Sekunden)', Math.floor(+d / 1000)], ['Unix (Millisekunden)', +d], ['ISO 8601 (UTC)', d.toISOString()], ['Gewählte Zeitzone', f(o.tz)], ['UTC', f('UTC')], ['RFC 2822', d.toUTCString()], ['Relativ', rel.format(Math.round(n), u as Intl.RelativeTimeFormatUnit)], ['Wochentag', d.toLocaleDateString('de-DE', { weekday: 'long', timeZone: o.tz })]]
  }),
  T('base64', 'Base64 kodieren', 'Text als Base64 oder Data-URL kodieren.', (t, o) => (o.d === 'dec' ? deutf8(b64.dec(t.trim())) : o.data ? `data:text/plain;base64,${toB64(t)}` : toB64(t, o.url)), { opts: [dir(), { k: 'url', l: 'URL-sicher (Base64URL)', t: 'check' }, { k: 'data', l: 'Als Data-URL', t: 'check' }], sample: 'Hallo Yomi! 👋', help: 'Für Bilder nimm „Bild zu Base64“, für beliebige Dateien „Base64 dekodieren“.' }),
  C('contrast-checker', 'Kontrast prüfen', 'WCAG-2-Kontrastverhältnis für Text und Bedienelemente.', [{ k: 'fg', l: 'Textfarbe', t: 'color', v: '#1c1a17' }, { k: 'bg', l: 'Hintergrund', t: 'color', v: '#f3efe6' }, { k: 'fgt', l: 'oder Text-Farbwert', ph: 'z. B. rgb(20 20 20)' }, { k: 'bgt', l: 'oder Hintergrund-Wert', ph: 'z. B. tomato' }], (o) => {
    const a = parseColor(o.fgt || o.fg), b = parseColor(o.bgt || o.bg)
    if (!a || !b) return { error: 'Eine der Farben ist ungültig.' }
    const r = contrast(a, b), ok = (x) => (r >= x ? '✓ bestanden' : '✗ nicht bestanden')
    return { kv: [['Kontrast', `${r.toFixed(2)} : 1`, 1], ['AA normaler Text (4,5)', ok(4.5)], ['AA großer Text (3)', ok(3)], ['AAA normaler Text (7)', ok(7)], ['AAA großer Text (4,5)', ok(4.5)], ['Bedienelemente (3)', ok(3)]], node: <div style={{ background: toHex(b), color: toHex(a), padding: 22, borderRadius: 12, border: '1px solid var(--line)' }}><div style={{ fontSize: 26, fontWeight: 700 }}>Große Überschrift</div><p style={{ margin: '6px 0 0' }}>Normaler Fließtext in 15 Pixeln, so wie er im Alltag vorkommt.</p></div> }
  }),
  { slug: 'regex-library', name: 'Regex-Muster', desc: 'Fertige Muster für E-Mails, URLs, Datumsangaben und mehr.', C: RegexLibrary },
  T('base64-decode', 'Base64 dekodieren', 'Base64 zurück in Text oder eine Datei verwandeln.', (t) => {
    const s = t.trim(); if (!s) return ''
    const m = s.match(/^data:([^;,]+)?(?:;[^,]*)?,(.*)$/s)
    const bytes = b64.dec(m ? m[2] : s)
    const txt = deutf8(bytes)
    const bin = /[\u0000-\u0008\u000e-\u001f�]/.test(txt)
    const type = m?.[1] || 'application/octet-stream'
    const url = URL.createObjectURL(new Blob([bytes], { type }))
    return { kv: [['Größe', `${bytes.length} Bytes`], ['Inhalt', bin ? 'Binärdaten' : 'Text']], node: <div className="row">{type.startsWith('image/') && <img src={url} alt="Vorschau" style={{ maxHeight: 200, borderRadius: 8 }} />}<a className="btn sm" href={url} download={'datei.' + (type.split('/')[1] || 'bin')}>Als Datei speichern</a></div>, text: bin ? undefined : txt }
  }, { sample: 'SGFsbG8gWW9taSEg8J+Riw==' }),
  T('url-encoder', 'URL kodieren', 'Text prozentkodieren und Query-Strings zerlegen.', (t, o) => (o.m === 'component' ? encodeURIComponent(t) : o.m === 'uri' ? encodeURI(t) : t.replace(/[^\w.~-]/g, (c) => encodeURIComponent(c)).replace(/%20/g, '+')), { opts: [{ k: 'm', l: 'Modus', t: 'radio', v: 'component', o: [['component', 'Komponente (encodeURIComponent)'], ['uri', 'Ganze URL (encodeURI)'], ['form', 'Formular (+ statt %20)']] }], sample: 'Größe & Preis = 10 €/Stück?' }),
  T('url-decoder', 'URL dekodieren', 'Prozentkodierte URLs und Parameter lesbar machen.', (t, o) => { try { return decodeURIComponent(o.plus ? t.replace(/\+/g, ' ') : t) } catch { return { error: 'Ungültige Prozentkodierung (z. B. ein einzelnes %).' } } }, { opts: [{ k: 'plus', l: '+ als Leerzeichen', t: 'check', v: true }], sample: 'Gr%C3%B6%C3%9Fe%20%26%20Preis%20%3D%2010%20%E2%82%AC' }),
  T('html-entities', 'HTML kodieren', 'Text als HTML-Entitäten maskieren.', (t, o) => (o.all ? [...t].map((c) => (c.codePointAt(0) > 127 || /[<>&"']/.test(c) ? `&#${o.hex ? 'x' + c.codePointAt(0).toString(16) : c.codePointAt(0)};` : c)).join('') : esc(t)), { opts: [{ k: 'all', l: 'Auch alle Nicht-ASCII-Zeichen', t: 'check' }, { k: 'hex', l: 'Hexadezimal (&#x…;)', t: 'check' }], sample: '<a href="x">Größe & „Preis“</a>' }),
  T('html-decode', 'HTML dekodieren', '&amp;amp; und &amp;#x27; zurück in Zeichen verwandeln.', (t) => { const d = document.createElement('textarea'); d.innerHTML = t; return d.value }, { sample: '&lt;p&gt;Gr&ouml;&szlig;e &amp; &#x201E;Preis&#x201C;&lt;/p&gt;' }),
  T('hash-generator', 'Hash-Generator', 'MD5, SHA-1, SHA-256, SHA-384, SHA-512 und HMAC.', async (t, o) => {
    const b = utf8(t)
    const algs = ['MD5', 'SHA-1', 'SHA-256', 'SHA-384', 'SHA-512']
    const rows = await Promise.all(algs.map(async (a) => { const h = o.key && a !== 'MD5' ? await hmac(a, o.key, b) : a === 'MD5' && o.key ? null : await digest(a, b); if (!h) return [a, '– (HMAC-MD5 nicht unterstützt)']; const v = o.f === 'b64' ? b64.enc(h) : o.up ? hex(h).toUpperCase() : hex(h); return [(o.key ? 'HMAC-' : '') + a, <code key="c" style={{ wordBreak: 'break-all' }}>{v}</code>, <CopyBtn key="b" text={v} label="" />] }))
    return { table: { rows } }
  }, { opts: [{ k: 'key', l: 'HMAC-Schlüssel (optional)' }, { k: 'f', l: 'Ausgabe', t: 'radio', v: 'hex', o: [['hex', 'Hex'], ['b64', 'Base64']] }, { k: 'up', l: 'Großbuchstaben', t: 'check' }], sample: 'Hallo Yomi' }),
  C('nanoid-generator', 'Nano-ID-Generator', 'Kurze, URL-sichere Zufalls-IDs mit eigenem Alphabet.', [{ k: 'len', l: 'Länge', t: 'number', v: 21, min: 2, max: 256 }, { k: 'n', l: 'Anzahl', t: 'number', v: 5, min: 1, max: 1000 }, { k: 'a', l: 'Alphabet', t: 'select', v: 'default', o: [['default', 'URL-sicher (A–Z a–z 0–9 _ -)'], ['alnum', 'Buchstaben und Ziffern'], ['lower', 'Kleinbuchstaben + Ziffern'], ['hex', 'Hex'], ['num', 'Nur Ziffern'], ['nolook', 'Ohne Verwechslung (kein 0/O/1/l)'], ['custom', 'Eigenes']] }, { k: 'c', l: 'Eigenes Alphabet', v: 'abcdef123', if: (o) => o.a === 'custom' }], (o) => {
    const A = { default: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-', alnum: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789', lower: 'abcdefghijklmnopqrstuvwxyz0123456789', hex: '0123456789abcdef', num: '0123456789', nolook: '23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz', custom: [...new Set(o.c || 'a')].join('') }[o.a]
    return { kv: [['Entropie', `${fmtN(o.len * Math.log2(A.length), 0)} bit`]], text: Array.from({ length: Math.min(1000, o.n) }, () => randomFrom(A, Math.min(256, o.len))).join('\n') }
  }),
  T('sql-formatter', 'SQL formatieren', 'SQL für viele Dialekte formatieren.', (t, o) => sqlFormat(t, { language: o.lang, tabWidth: +o.ind, keywordCase: o.kc, linesBetweenQueries: 2 }), { opts: [{ k: 'lang', l: 'Dialekt', t: 'select', v: 'sql', o: [['sql', 'Standard-SQL'], ['postgresql', 'PostgreSQL'], ['mysql', 'MySQL'], ['mariadb', 'MariaDB'], ['sqlite', 'SQLite'], ['tsql', 'SQL Server (T-SQL)'], ['plsql', 'Oracle PL/SQL'], ['bigquery', 'BigQuery'], ['snowflake', 'Snowflake'], ['redshift', 'Redshift'], ['spark', 'Spark'], ['trino', 'Trino'], ['db2', 'DB2']] }, { k: 'kc', l: 'Schlüsselwörter', t: 'select', v: 'upper', o: [['upper', 'GROSS'], ['lower', 'klein'], ['preserve', 'unverändert']] }, { k: 'ind', l: 'Einrückung', t: 'select', v: '2', o: ['2', '4'] }], sample: "select u.id, u.name, count(o.id) as orders from users u left join orders o on o.user_id = u.id where u.active = true and u.created_at > '2026-01-01' group by u.id, u.name having count(o.id) > 3 order by orders desc limit 10;", outName: 'query.sql' }),
  T('sql-minifier', 'SQL verkleinern', 'SQL auf eine Zeile zusammenfassen.', (t, o) => { let s = t; if (o.c) s = s.replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, ''); const keep = []; s = s.replace(/'(?:''|[^'])*'/g, (m) => { keep.push(m); return `\u0000${keep.length - 1}\u0000` }); s = s.replace(/\s+/g, ' ').replace(/\s*([,()=<>;])\s*/g, '$1').trim(); return s.replace(/\u0000(\d+)\u0000/g, (_, i) => keep[i]) }, { opts: [{ k: 'c', l: 'Kommentare entfernen', t: 'check', v: true }], sample: "SELECT id,\n  name -- Name\nFROM users\nWHERE city = 'Köln  Mitte'\nORDER BY name;" }),
  T('yaml-formatter', 'YAML formatieren', 'YAML prüfen, formatieren und in JSON umwandeln.', (t, o) => { const docs = yaml.loadAll(t); return o.out === 'json' ? JSON.stringify(docs.length === 1 ? docs[0] : docs, null, 2) : docs.map((d) => yaml.dump(d, { indent: +o.ind, lineWidth: 120, sortKeys: o.sort })).join('---\n') }, { opts: [{ k: 'out', l: 'Ausgabe', t: 'radio', v: 'yaml', o: [['yaml', 'YAML'], ['json', 'JSON']] }, { k: 'ind', l: 'Einrückung', t: 'select', v: '2', o: ['2', '4'] }, { k: 'sort', l: 'Schlüssel sortieren', t: 'check' }], sample: 'name: yomi\nversion:   1.0\ntools:\n  - text\n  - pdf\nconfig: {theme: dark, local: true}' }),
  T('xml-formatter', 'XML formatieren', 'XML schön einrücken, verkleinern und prüfen.', (t, o) => (o.m === 'min' ? (formatXml(t), t.replace(/>\s+</g, '><').trim()) : formatXml(t, o.ind === 'tab' ? '\t' : ' '.repeat(+o.ind))), { opts: [{ k: 'm', l: 'Aktion', t: 'radio', v: 'fmt', o: [['fmt', 'Formatieren'], ['min', 'Verkleinern']] }, { k: 'ind', l: 'Einrückung', t: 'select', v: '2', o: ['2', '4', 'tab'] }], sample: '<?xml version="1.0"?><katalog><buch id="1"><titel>Yomi</titel><preis währung="EUR">12.90</preis></buch><buch id="2"><titel>Werkzeuge</titel></buch></katalog>', outName: 'datei.xml' }),
  T('xml-validator', 'XML prüfen', 'Prüfen, ob XML wohlgeformt ist.', (t) => { if (!t.trim()) return ''; const d = new DOMParser().parseFromString(t, 'application/xml'); const e = d.querySelector('parsererror'); return e ? { error: '✗ Nicht wohlgeformt:\n' + e.textContent } : [['Ergebnis', '✓ Wohlgeformt', 1], ['Wurzelelement', d.documentElement.nodeName], ['Elemente', d.getElementsByTagName('*').length]] }, { sample: '<root><a>1</a><b>2</b></root>' }),
  C('cron-helper', 'Cron-Ausdrücke', 'Cron-Zeitpläne erklären und die nächsten Läufe anzeigen.', [{ k: 'e', l: 'Ausdruck', v: '*/15 9-17 * * 1-5', w: 1 }, { k: 'n', l: 'Nächste Läufe', t: 'number', v: 10, min: 1, max: 50 }], (o) => ({ kv: [['Bedeutung', cronExplain(o.e), 1]], table: { head: ['#', 'Zeitpunkt'], rows: cronNext(o.e, o.n).map((d, i) => [i + 1, d.toLocaleString('de-DE', { weekday: 'short', dateStyle: 'medium', timeStyle: 'short' })]) }, node: <div className="chips">{[['Jede Minute', '* * * * *'], ['Stündlich', '0 * * * *'], ['Täglich 9 Uhr', '0 9 * * *'], ['Werktags 8:30', '30 8 * * 1-5'], ['Sonntags', '0 0 * * 0'], ['Monatsanfang', '0 0 1 * *'], ['Alle 5 Minuten', '*/5 * * * *']].map(([l, e]) => <code key={e} className="chip" title={e}>{l}: {e}</code>)}</div> }), { help: 'Format: Minute Stunde Tag Monat Wochentag (0 = Sonntag). Kurzformen wie @daily gehen auch.' }),
  { slug: 'http-status', name: 'HTTP-Statuscodes', desc: 'Alle Statuscodes mit Bedeutung und Einsatz.', C: RefTable, head: ['Code', 'Name', 'Klasse', 'Bedeutung'], rows: HTTP_STATUS, groupCol: 2 },
  { slug: 'mime-lookup', name: 'MIME-Typen', desc: 'MIME-Typ zu einer Dateiendung finden und umgekehrt.', C: RefTable, head: ['Endung', 'MIME-Typ'], rows: MIME.map(([e, m]) => ['.' + e, m]), copyCol: 1 },
  T('user-agent', 'User-Agent analysieren', 'Browser, Engine, System und Gerät aus einem UA-String lesen.', (t) => { const u = parseUA(t); return [['Browser', `${u.browser} ${u.bv}`, 1], ['Engine', u.engine], ['Betriebssystem', u.os], ['Gerät', u.device], ['Bot', u.bot ? 'ja' : 'nein']] }, { sample: navigator.userAgent }),
  { slug: 'browser-info', name: 'Browser-Infos', desc: 'Bildschirm, Funktionen und Fähigkeiten dieses Browsers.', C: BrowserInfo },
  { slug: 'keyboard-tester', name: 'Tastatur-Inspektor', desc: 'key, code und Modifikatoren jeder Taste sehen.', C: KeyboardTester },
  T('hex-encoder', 'Hex kodieren', 'Text in hexadezimale UTF-8-Bytes umwandeln.', (t, o) => { const h = [...utf8(t)].map((b) => b.toString(16).padStart(2, '0')); const s = o.p ? h.map((x) => '0x' + x) : h; return (o.up ? s.map((x) => x.toUpperCase().replace('0X', '0x')) : s).join(o.sep === 'none' ? '' : o.sep === 'space' ? ' ' : o.sep === 'comma' ? ', ' : ':') }, { opts: [{ k: 'sep', l: 'Trenner', t: 'select', v: 'space', o: [['space', 'Leerzeichen'], ['none', 'Keiner'], ['comma', 'Komma'], ['colon', 'Doppelpunkt']] }, { k: 'p', l: '0x-Präfix', t: 'check' }, { k: 'up', l: 'Großbuchstaben', t: 'check' }], sample: 'Yomi ✓' }),
  T('hex-decoder', 'Hex dekodieren', 'Hexadezimale Bytes zurück in Text.', (t) => deutf8(unhex(t.replace(/0x/gi, ''))), { sample: '59 6f 6d 69 20 e2 9c 93' }),
  T('binary-converter', 'Text ⇄ Binär', 'Text in 8-Bit-Binärcode und zurück.', (t, o) => (o.d === 'enc' ? [...utf8(t)].map((b) => b.toString(2).padStart(8, '0')).join(' ') : deutf8(Uint8Array.from((t.match(/[01]{8}/g) || []).map((b) => parseInt(b, 2))))), { opts: [dir('enc', 'Text → Binär', 'Binär → Text')], sample: 'Hi!' }),
  T('ascii-converter', 'Text ⇄ ASCII-Codes', 'Zeichen in Dezimal-Bytewerte und zurück.', (t, o) => (o.d === 'enc' ? (o.cp ? [...t].map((c) => c.codePointAt(0)) : [...utf8(t)]).join(' ') : o.cp ? String.fromCodePoint(...(t.match(/\d+/g) || []).map(Number)) : deutf8(Uint8Array.from((t.match(/\d+/g) || []).map(Number)))), { opts: [dir('enc', 'Text → Zahlen', 'Zahlen → Text'), { k: 'cp', l: 'Unicode-Codepunkte statt UTF-8-Bytes', t: 'check' }], sample: 'Yomi' }),
  T('octal-converter', 'Text ⇄ Oktal', 'Zeichen in oktale Bytewerte und zurück.', (t, o) => (o.d === 'enc' ? [...utf8(t)].map((b) => b.toString(8).padStart(3, '0')).join(' ') : deutf8(Uint8Array.from((t.match(/[0-7]{1,3}/g) || []).map((x) => parseInt(x, 8))))), { opts: [dir('enc', 'Text → Oktal', 'Oktal → Text')], sample: 'Yomi' }),
  T('unicode-converter', 'Unicode-Escapes', 'Text ⇄ \\u-Escapes, Codepunkte und zurück.', (t, o) => o.d === 'enc' ? [...t].map((c) => { const cp = c.codePointAt(0); if (!o.all && cp < 128) return c; if (o.f === 'es6') return `\\u{${cp.toString(16)}}`; if (o.f === 'css') return `\\${cp.toString(16)} `; if (o.f === 'html') return `&#x${cp.toString(16)};`; return cp > 0xffff ? c.split('').map((u) => '\\u' + u.charCodeAt(0).toString(16).padStart(4, '0')).join('') : '\\u' + cp.toString(16).padStart(4, '0') }).join('') : t.replace(/\\u\{([0-9a-f]+)\}/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/\\u([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/\\([0-9a-f]{2,6}) ?/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))), { opts: [dir('enc', 'Text → Escapes', 'Escapes → Text'), { k: 'f', l: 'Format', t: 'select', v: 'js', o: [['js', 'JavaScript \\uXXXX'], ['es6', 'ES6 \\u{…}'], ['css', 'CSS \\XXXX'], ['html', 'HTML &#x…;']] }, { k: 'all', l: 'Auch ASCII kodieren', t: 'check' }], sample: 'Grüße aus 東京 🎌' }),
  T('code-point-converter', 'Text ⇄ Codepunkte', 'U+0041-Schreibweise für jedes Zeichen.', (t, o) => (o.d === 'enc' ? [...t].map((c) => 'U+' + c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')).join(' ') : String.fromCodePoint(...(t.match(/(?:U\+)?([0-9a-f]{2,6})/gi) || []).map((x) => parseInt(x.replace(/U\+/i, ''), 16)))), { opts: [dir('enc', 'Text → U+', 'U+ → Text')], sample: 'A€😀' }),
  T('base32-encoder', 'Base32', 'RFC-4648-Base32 kodieren und dekodieren (z. B. für TOTP).', (t, o) => (o.d === 'enc' ? b32enc(utf8(t), !o.np) : deutf8(b32dec(t))), { opts: [dir(), { k: 'np', l: 'Ohne =-Auffüllung', t: 'check' }], sample: 'Hallo Yomi' }),
  T('rot13', 'ROT13', 'Die klassische Buchstabenverschiebung (auch ROT-n).', (t, o) => t.replace(/[a-z]/gi, (c) => { const b = c <= 'Z' ? 65 : 97; return String.fromCharCode(((c.charCodeAt(0) - b + +o.n + 26 * 10) % 26) + b) }), { opts: [{ k: 'n', l: 'Verschiebung', t: 'number', v: 13, min: -25, max: 25 }], sample: 'Hallo Welt' }),
  T('morse-code', 'Morsecode', 'Text ⇄ Morsezeichen, mit Wiedergabe.', (t, o) => {
    if (o.d === 'enc') { const m = t.toUpperCase().split(/\s+/).map((w) => [...w].map((c) => MORSE[c] || '').filter(Boolean).join(' ')).join(' / '); return { text: m, node: <button className="btn sm" onClick={() => playMorse(m)}>▶ Abspielen</button> } }
    return t.trim().split(/\s*\/\s*|\s{3,}/).map((w) => w.split(/\s+/).map((c) => MORSE_R[c] || '').join('')).join(' ')
  }, { opts: [dir('enc', 'Text → Morse', 'Morse → Text')], sample: 'SOS Yomi' }),
  T('unicode-inspector', 'Unicode-Zeichen untersuchen', 'Codepunkt, UTF-8/16-Bytes und Kategorie jedes Zeichens.', (t) => {
    const cat = (c) => [[/\p{Lu}/u, 'Großbuchstabe'], [/\p{Ll}/u, 'Kleinbuchstabe'], [/\p{L}/u, 'Buchstabe'], [/\p{Nd}/u, 'Ziffer'], [/\p{N}/u, 'Zahl'], [/\p{P}/u, 'Satzzeichen'], [/\p{Sm}/u, 'Mathe-Symbol'], [/\p{Sc}/u, 'Währung'], [/\p{Extended_Pictographic}/u, 'Emoji'], [/\p{S}/u, 'Symbol'], [/\p{Zs}/u, 'Leerzeichen'], [/\p{M}/u, 'Kombinierend'], [/\p{Cf}/u, 'Formatzeichen (unsichtbar)'], [/\p{C}/u, 'Steuerzeichen']].find(([r]) => (r as RegExp).test(c))?.[1] || '–'
    return { table: { head: ['Zeichen', 'Codepunkt', 'UTF-8', 'UTF-16', 'HTML', 'Kategorie'], rows: [...t].slice(0, 2000).map((c) => { const cp = c.codePointAt(0); return [<b key="z" style={{ fontSize: 18 }}>{/\p{C}|\s/u.test(c) ? '·' : c}</b>, 'U+' + cp.toString(16).toUpperCase().padStart(4, '0'), [...utf8(c)].map((b) => b.toString(16).padStart(2, '0')).join(' '), c.split('').map((u) => u.charCodeAt(0).toString(16).padStart(4, '0')).join(' '), `&#${cp};`, cat(c)] }) } }
  }, { sample: 'Aä€ 😀​-' }),
  ...[['camel-case', 'camelCase', 'camel'], ['pascal-case', 'PascalCase', 'pascal'], ['snake-case', 'snake_case', 'snake'], ['kebab-case', 'kebab-case', 'kebab'], ['constant-case', 'CONSTANT_CASE', 'constant'], ['dot-case', 'dot.case', 'dot'], ['path-case', 'path/case', 'path'], ['lowercase', 'kleinschreibung', 'lower'], ['uppercase', 'GROSSSCHREIBUNG', 'upper'], ['title-case', 'Titel-Schreibweise', 'title'], ['sentence-case', 'Satz-Schreibweise', 'sentence']].map(([s, n, k]) => CASE(s, n, k, `Text in ${n} umwandeln.`)),
  T('slug-generator', 'Slug-Generator', 'Titel in saubere URL-Slugs verwandeln.', (t, o) => t.split('\n').map((l) => { let s = slugify(l, o.sep); if (o.max) s = s.slice(0, o.max).replace(/[-_]+$/, ''); return s }).join('\n'), { opts: [{ k: 'sep', l: 'Trenner', t: 'select', v: '-', o: ['-', '_', '.'] }, { k: 'max', l: 'Max. Länge (0 = egal)', t: 'number', v: 0 }], sample: 'Die 10 besten Tipps für Größe & Übersicht!\nÄrger mit Umlauten? Kein Problem' }),
  T('whitespace-visualizer', 'Leerraum sichtbar machen', 'Tabs, geschützte Leerzeichen und unsichtbare Zeichen zeigen.', (t) => {
    const map = { ' ': ['·', 'Leerzeichen'], '\t': ['→', 'Tab'], ' ': ['⍽', 'NBSP'], '​': ['␣', 'Zero-Width Space'], '‌': ['⌧', 'ZWNJ'], '‍': ['⌧', 'ZWJ'], '﻿': ['⦸', 'BOM'], ' ': ['ᐧ', 'Thin Space'], ' ': ['⍽', 'Narrow NBSP'], '\r': ['␍', 'CR'], '­': ['‐', 'Soft Hyphen'] }
    const count: Record<string, any> = {}
    const html = [...t].map((c) => { if (c === '\n') return '<span style="color:var(--acc)">↵</span>\n'; const m = map[c]; if (!m) return esc(c); count[m[1]] = (count[m[1]] || 0) + 1; return `<span style="color:var(--acc);background:var(--acc-soft)" title="${m[1]}">${m[0]}</span>` }).join('')
    return { kv: Object.entries(count).map(([k, v]) => [k, v]), html, cls: 'out' }
  }, { sample: 'Text\tmit Tab, NBSP und​unsichtbarem Zeichen.  \nZweite Zeile' }),
  { slug: 'html-playground', name: 'HTML/CSS/JS-Playground', desc: 'Code schreiben und in einer abgeschotteten Vorschau laufen lassen.', C: Playground },
  { slug: 'css-playground', name: 'CSS-Playground', desc: 'CSS live an einem HTML-Beispiel ausprobieren.', C: Playground, only: ['html', 'css'], noJs: true, html: '<div class="card">\n  <h2>Karte</h2>\n  <p>Spiel mit dem CSS rechts.</p>\n  <button>Aktion</button>\n</div>', css: '.card {\n  max-width: 320px;\n  padding: 24px;\n  border-radius: 16px;\n  background: white;\n  box-shadow: 0 10px 30px -10px #0003;\n  font-family: system-ui;\n}\nbutton {\n  background: #b93d0b;\n  color: white;\n  border: 0;\n  padding: 10px 16px;\n  border-radius: 10px;\n}\nbody { background: #f3efe6; padding: 30px; }' },
  { slug: 'javascript-playground', name: 'JavaScript-Playground', desc: 'JavaScript mit Konsole ausführen, abgeschottet von deinen Daten.', C: Playground, only: ['js'], html: '', css: 'body{font:14px system-ui;color:#666}', js: "const zahlen = [3, 1, 4, 1, 5, 9, 2, 6]\nconsole.log('Sortiert:', [...zahlen].sort((a, b) => a - b))\nconsole.log('Summe:', zahlen.reduce((a, b) => a + b, 0))\nconsole.log({ name: 'Yomi', lokal: true })" },
  T('html-formatter', 'HTML formatieren', 'HTML mit einheitlicher Einrückung verschönern.', (t, o) => formatHtml(t, o.ind === 'tab' ? '\t' : ' '.repeat(+o.ind)), { opts: [{ k: 'ind', l: 'Einrückung', t: 'select', v: '2', o: ['2', '4', 'tab'] }], sample: '<!doctype html><html><head><title>Test</title></head><body><div class="a"><h1>Titel</h1><p>Ein <b>fetter</b> Absatz.</p><ul><li>eins</li><li>zwei</li></ul></div></body></html>', outName: 'index.html' }),
  T('html-minifier', 'HTML verkleinern', 'Leerraum und Kommentare aus HTML entfernen.', (t, o) => { const m = minifyHtml(t, o.c); return { kv: [['Vorher', t.length + ' Zeichen'], ['Nachher', m.length + ' Zeichen'], ['Gespart', fmtN((1 - m.length / (t.length || 1)) * 100, 1) + ' %']], text: m } }, { opts: [{ k: 'c', l: 'Kommentare behalten', t: 'check' }], sample: '<!-- Kommentar -->\n<div class="box">\n    <p>\n        Hallo   Welt\n    </p>\n    <pre>  bleibt   so  </pre>\n</div>' }),
  T('css-formatter', 'CSS formatieren', 'CSS-Regeln und Media-Queries schön einrücken.', (t, o) => formatCss(t, ' '.repeat(+o.ind)), { opts: [{ k: 'ind', l: 'Einrückung', t: 'select', v: '2', o: ['2', '4'] }], sample: 'body{margin:0;font:16px system-ui}a:hover,a:focus{color:red}@media (max-width:600px){.nav{display:none}.grid{gap:8px}}', outName: 'style.css' }),
  T('css-minifier', 'CSS verkleinern', 'Kleineres CSS, Zeichenketten und Kommentare sicher behandelt.', (t) => { const m = minifyCss(t); return { kv: [['Vorher', t.length + ' Zeichen'], ['Nachher', m.length + ' Zeichen'], ['Gespart', fmtN((1 - m.length / (t.length || 1)) * 100, 1) + ' %']], text: m } }, { sample: '/* Kopf */\nbody {\n  margin: 0px;\n  font-family: "Helvetica Neue", sans-serif;\n}\n\n.btn:hover { color : red ; }', outName: 'style.min.css' }),
  T('regex-escape', 'Regex maskieren', 'Sonderzeichen maskieren, damit Text wörtlich passt.', (t) => t.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&'), { sample: 'Preis: 9.99 € (inkl. MwSt.) [Angebot?]' }),
  T('regex-splitter', 'Mit Regex teilen', 'Text an einem regulären Ausdruck aufteilen.', (t, o) => { const r = t.split(new RegExp(o.p, o.f)); return listOut2(o.trim ? r.map((x) => x.trim()).filter(Boolean) : r) }, { opts: [{ k: 'p', l: 'Muster', v: '[,;]\\s*' }, { k: 'f', l: 'Flags', v: 'u' }, { k: 'trim', l: 'Leere Teile entfernen', t: 'check', v: true }], sample: 'Apfel, Birne;Kirsche ,  Banane' }),
  T('regex-match-extractor', 'Regex-Treffer extrahieren', 'Jeden Treffer oder jede Gruppe in eine Liste ziehen.', (t, o) => { const re = new RegExp(o.p, o.f.includes('g') ? o.f : o.f + 'g'); const r = [...t.matchAll(re)].map((m) => (o.g ? m[+o.g] ?? '' : m[0])); return listOut2(o.u ? [...new Set(r)] : r) }, { opts: [{ k: 'p', l: 'Muster', v: '#(\\w+)' }, { k: 'f', l: 'Flags', v: 'gu' }, { k: 'g', l: 'Gruppe (0 = ganzer Treffer)', t: 'number', v: 1, min: 0 }, { k: 'u', l: 'Nur einmalige', t: 'check' }], sample: 'Neue Beiträge: #yomi #tools #yomi #lokal' }),
]

const listOut2 = (arr) => ({ kv: [['Teile', arr.length]], text: arr.join('\n') })

function playMorse(m) {
  const ac = new AudioContext(), u = 0.08
  let t = ac.currentTime + 0.05
  for (const c of m) {
    if (c === '.' || c === '-') {
      const o = ac.createOscillator(), g = ac.createGain()
      o.frequency.value = 650; o.connect(g); g.connect(ac.destination)
      const d = c === '.' ? u : 3 * u
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.4, t + 0.005); g.gain.setValueAtTime(0.4, t + d - 0.005); g.gain.linearRampToValueAtTime(0, t + d)
      o.start(t); o.stop(t + d); t += d + u
    } else if (c === ' ') t += 2 * u
    else if (c === '/') t += 4 * u
  }
}
