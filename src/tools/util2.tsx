import { useEffect, useMemo, useRef, useState } from 'react'
import { Play, Pause, RotateCcw, Flag, Camera, Square, Plus, X, Volume2 } from 'lucide-react'
import qrcode from 'qrcode-generator'
import { Form, useForm, useLocal, KV, Table, Err, Drop, CopyBtn, download, canvasBlob, loadImage, imgToCanvas, Tabs, fmtN, cx, toast } from '../lib/ui.tsx'

const C = (slug, name, desc, f, fn, x: Record<string, any> = {}) => ({ slug, name, desc, kind: 'calc', f, fn, ...x })
const rnd = (n) => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n }
const rint = (lo, hi) => lo + rnd(hi - lo + 1)
const pad = (x, k = 2) => String(x).padStart(k, '0')

/* ── Wissenschaftlicher Rechner ── */
const FN = {
  sin: 1, cos: 1, tan: 1, asin: 1, acos: 1, atan: 1, sinh: 1, cosh: 1, tanh: 1, sqrt: 1, cbrt: 1, ln: 1, log: 1, log2: 1, abs: 1, exp: 1, floor: 1, ceil: 1, round: 1, sign: 1,
}
function tokenize(s) {
  const t = []; let i = 0
  s = s.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/π/g, 'pi').replace(/√/g, 'sqrt').replace(/,/g, '.')
  while (i < s.length) {
    const c = s[i]
    if (/\s/.test(c)) { i++; continue }
    const num = s.slice(i).match(/^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i)
    if (num) { t.push({ t: 'n', v: parseFloat(num[0]) }); i += num[0].length; continue }
    const id = s.slice(i).match(/^[a-z_][a-z0-9_]*/i)
    if (id) { t.push({ t: 'id', v: id[0].toLowerCase() }); i += id[0].length; continue }
    if ('+-*/^()!%;'.includes(c)) { t.push({ t: c }); i++; continue }
    if (c === '=') { t.push({ t: '=' }); i++; continue }
    throw new Error(`Unbekanntes Zeichen „${c}“`)
  }
  return t
}
function evaluate(src, env) {
  const tk = tokenize(src); let p = 0
  const peek = () => tk[p]?.t, eat = (x) => { if (peek() !== x) throw new Error(x === ')' ? 'Klammer nicht geschlossen' : `„${x}“ erwartet`); p++ }
  const ang = (x) => (env.deg ? (x * Math.PI) / 180 : x), iang = (x) => (env.deg ? (x * 180) / Math.PI : x)
  const fact = (x) => { if (x < 0 || !Number.isInteger(x)) return gamma(x + 1); if (x > 170) return Infinity; let r = 1; for (let i = 2; i <= x; i++) r *= i; return r }
  const call = (f, a) => {
    const x = a[0]
    switch (f) {
      case 'sin': return Math.sin(ang(x)); case 'cos': return Math.cos(ang(x)); case 'tan': return Math.tan(ang(x))
      case 'asin': return iang(Math.asin(x)); case 'acos': return iang(Math.acos(x)); case 'atan': return iang(Math.atan(x))
      case 'sinh': return Math.sinh(x); case 'cosh': return Math.cosh(x); case 'tanh': return Math.tanh(x)
      case 'sqrt': return Math.sqrt(x); case 'cbrt': return Math.cbrt(x); case 'ln': return Math.log(x)
      case 'log': return a.length > 1 ? Math.log(a[1]) / Math.log(x) : Math.log10(x); case 'log2': return Math.log2(x)
      case 'abs': return Math.abs(x); case 'exp': return Math.exp(x); case 'floor': return Math.floor(x); case 'ceil': return Math.ceil(x)
      case 'round': return a.length > 1 ? Math.round(x * 10 ** a[1]) / 10 ** a[1] : Math.round(x); case 'sign': return Math.sign(x)
      case 'ncr': return fact(x) / (fact(a[1]) * fact(x - a[1])); case 'npr': return fact(x) / fact(x - a[1])
      case 'mod': return ((x % a[1]) + a[1]) % a[1]; case 'gcd': { let [u, v] = [Math.abs(x), Math.abs(a[1])]; while (v) [u, v] = [v, u % v]; return u }
      case 'min': return Math.min(...a); case 'max': return Math.max(...a); case 'hypot': return Math.hypot(...a)
      case 'rand': return Math.random()
      default: throw new Error(`Unbekannte Funktion „${f}“`)
    }
  }
  function primary() {
    const k = peek()
    if (k === 'n') return tk[p++].v
    if (k === '(') { p++; const v = expr(); eat(')'); return v }
    if (k === '-') { p++; return -power() }
    if (k === '+') { p++; return power() }
    if (k === 'id') {
      const name = tk[p++].v
      if (peek() === '(' || FN[name]) {
        if (peek() !== '(') { return call(name, [power()]) }
        p++; const args = peek() === ')' ? [] : [expr()]
        while (peek() === ';') { p++; args.push(expr()) }
        eat(')'); return call(name, args)
      }
      if (name === 'pi') return Math.PI
      if (name === 'e') return Math.E
      if (name === 'tau') return 2 * Math.PI
      if (name === 'phi') return (1 + Math.sqrt(5)) / 2
      if (name in env.vars) return env.vars[name]
      throw new Error(`Unbekannte Variable „${name}“`)
    }
    throw new Error(k ? `Unerwartetes „${k === 'n' ? 'Zahl' : k}“` : 'Ausdruck unvollständig')
  }
  function postfix() {
    let v = primary()
    for (;;) {
      if (peek() === '!') { p++; v = fact(v) } else if (peek() === '%') { p++; v = v / 100 }
      else if (peek() === '(' || peek() === 'id' || peek() === 'n') { v *= primary() } // implizite Multiplikation: 2pi, 3(4)
      else return v
    }
  }
  function power() { const b = postfix(); if (peek() === '^') { p++; return b ** unary() } return b }
  function unary() { if (peek() === '-') { p++; return -unary() } if (peek() === '+') { p++; return unary() } return power() }
  function term() { let v = unary(); while (peek() === '*' || peek() === '/') { const o = tk[p++].t, r = unary(); v = o === '*' ? v * r : v / r } return v }
  function expr() { let v = term(); while (peek() === '+' || peek() === '-') { const o = tk[p++].t, r = term(); v = o === '+' ? v + r : v - r } return v }
  let assign = null
  if (tk[0]?.t === 'id' && tk[1]?.t === '=') { assign = tk[0].v; p = 2 }
  if (!tk.length) return { v: null }
  const v = expr()
  if (p < tk.length) throw new Error(`Unerwartetes „${tk[p].t === 'n' ? tk[p].v : tk[p].t === 'id' ? tk[p].v : tk[p].t}“`)
  return { v, assign }
}
function gamma(z) {
  if (z < 0.5) return Math.PI / (Math.sin(Math.PI * z) * gamma(1 - z))
  z -= 1; const g = 7, c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61503916999185, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7]
  let x = c[0]; for (let i = 1; i < g + 2; i++) x += c[i] / (z + i)
  const t = z + g + 0.5; return Math.sqrt(2 * Math.PI) * t ** (z + 0.5) * Math.exp(-t) * x
}
const fmtRes = (v) => (typeof v !== 'number' ? '' : !isFinite(v) ? (isNaN(v) ? 'Nicht definiert' : v > 0 ? '∞' : '−∞') : Math.abs(v) >= 1e15 || (Math.abs(v) < 1e-9 && v !== 0) ? v.toExponential(10).replace(/\.?0+e/, 'e') : String(+v.toPrecision(14)))

function SciCalc({ def }: any) {
  const pro = !!def.pro
  const [expr, setExpr] = useState('')
  const [deg, setDeg] = useLocal('calc:deg', true)
  const [hist, setHist] = useLocal(pro ? 'calc:hist' : 'calc:hist-s', [])
  const [vars, setVars] = useLocal('calc:vars', {})
  const [mem, setMem] = useState(0)
  const ref = useRef<any>(null)
  const env = { deg, vars: { ...vars, ans: hist[0]?.v ?? 0 } }
  let preview = '', err = null
  try { const r = evaluate(expr, env); preview = r.v == null ? '' : fmtRes(r.v) } catch (e) { err = e }
  const commit = () => {
    try {
      const r = evaluate(expr, env); if (r.v == null) return
      if (r.assign) setVars((s) => ({ ...s, [r.assign]: r.v }))
      setHist((h) => [{ e: expr, v: r.v }, ...h].slice(0, 50)); setExpr(fmtRes(r.v).replace('Nicht definiert', ''))
    } catch (e) { toast(e.message) }
  }
  const ins = (s) => { const el = ref.current; const a = el?.selectionStart ?? expr.length, b = el?.selectionEnd ?? expr.length; const nx = expr.slice(0, a) + s + expr.slice(b); setExpr(nx); requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(a + s.length, a + s.length) }) }
  const K = (lbl, act?, cls?) => <button key={lbl} className={cx('key', cls)} onClick={act || (() => ins(lbl))}>{lbl}</button>
  const fnKeys = [['sin', 'sin('], ['cos', 'cos('], ['tan', 'tan('], ['ln', 'ln('], ['log', 'log('], ['√', 'sqrt('], ['x²', '^2'], ['xʸ', '^'], ['x!', '!'], ['π', 'pi'], ['e', 'e'], ['%', '%'], ['asin', 'asin('], ['acos', 'acos('], ['atan', 'atan('], ['1/x', '1/('], ['|x|', 'abs('], ['ans', 'ans']]
  const proKeys = [['nCr', 'ncr('], ['nPr', 'npr('], ['mod', 'mod('], ['∛', 'cbrt('], ['log₂', 'log2('], ['eˣ', 'exp(']]
  const num = hist[0]?.v
  return (
    <div className="calc-wrap">
      <div className="box calc">
        <div className="calc-screen">
          <input ref={ref} value={expr} onChange={(e) => setExpr(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setExpr('') }} placeholder="z. B. 2 sin(30) + sqrt(16)" spellCheck={false} aria-label="Ausdruck" />
          <div className={cx('calc-prev', err && expr && 'bad')}>{expr ? (err ? err.message : '= ' + preview) : ' '}</div>
        </div>
        <div className="row" style={{ marginBottom: 10 }}>
          <div className="chips"><button className={cx('chip', deg && 'on')} onClick={() => setDeg(true)}>Grad</button><button className={cx('chip', !deg && 'on')} onClick={() => setDeg(false)}>Radiant</button></div>
          {pro && <div className="chips" style={{ marginLeft: 'auto' }}>
            <button className="chip" onClick={() => setMem(0)}>MC</button><button className="chip" onClick={() => toast('Speicher: ' + fmtRes(mem))}>MR</button>
            <button className="chip" onClick={() => setMem((m) => m + (+preview || 0))}>M+</button><button className="chip" onClick={() => setMem((m) => m - (+preview || 0))}>M−</button>
            {mem !== 0 && <span className="pill">M = {fmtRes(mem)}</span>}
          </div>}
        </div>
        <div className="keys fn">{[...fnKeys, ...(pro ? proKeys : [])].map(([l, s]) => K(l, () => ins(s)))}</div>
        <div className="keys">
          {K('C', () => setExpr(''), 'mut')}{K('(', null, 'mut')}{K(')', null, 'mut')}{K('÷', () => ins('/'), 'op')}
          {K('7')}{K('8')}{K('9')}{K('×', () => ins('*'), 'op')}
          {K('4')}{K('5')}{K('6')}{K('−', () => ins('-'), 'op')}
          {K('1')}{K('2')}{K('3')}{K('+', null, 'op')}
          {K('⌫', () => setExpr((s) => s.slice(0, -1)), 'mut')}{K('0')}{K('.')}{K('=', commit, 'eq')}
        </div>
      </div>
      <div className="box">
        <div className="io-head">Verlauf<span className="sp" />{hist.length > 0 && <button className="btn sm ghost" onClick={() => setHist([])}>Leeren</button>}</div>
        {!hist.length && <p className="note">Mit Enter oder = rechnen. Funktionen: sin, cos, tan, asin, ln, log(x) oder log(b; x), sqrt, cbrt, abs, round(x; n), ncr(n; k), mod(a; b), min, max, hypot. Fakultät mit !, Prozent mit %.{pro && ' Variablen: x = 5, danach in Ausdrücken nutzen.'}</p>}
        <div className="hist">{hist.map((h, i) => <button key={i} onClick={() => setExpr(h.e)} title="Ausdruck übernehmen"><span>{h.e}</span><b>= {fmtRes(h.v)}</b></button>)}</div>
        {pro && Object.keys(vars).length > 0 && <>
          <div className="io-head" style={{ marginTop: 14 }}>Variablen<span className="sp" /><button className="btn sm ghost" onClick={() => setVars({})}>Leeren</button></div>
          <KV items={Object.entries(vars).map(([k, v]) => [k, fmtRes(v)])} />
        </>}
        {pro && typeof num === 'number' && isFinite(num) && Number.isInteger(num) && Math.abs(num) < 2 ** 53 && <>
          <div className="io-head" style={{ marginTop: 14 }}>Letztes Ergebnis in anderen Basen</div>
          <KV items={[['Binär', (num >>> 0 === num ? num : BigInt(num)).toString(2)], ['Oktal', num.toString(8)], ['Hex', num.toString(16).toUpperCase()]]} />
        </>}
      </div>
    </div>
  )
}

/* ── Zeitzonen ── */
const ZONES = (() => { try { return Intl.supportedValuesOf('timeZone') } catch { return ['UTC', 'Europe/Berlin', 'Europe/London', 'America/New_York', 'Asia/Tokyo'] } })()
const ZNAME = { 'Europe/Berlin': 'Berlin', 'Europe/London': 'London', 'America/New_York': 'New York', 'America/Los_Angeles': 'Los Angeles', 'Asia/Tokyo': 'Tokio', 'Australia/Sydney': 'Sydney', 'Asia/Dubai': 'Dubai', 'Asia/Kolkata': 'Indien', 'Asia/Shanghai': 'Shanghai', 'America/Sao_Paulo': 'São Paulo', UTC: 'UTC' }
const zLabel = (z) => ZNAME[z] || z.split('/').pop().replace(/_/g, ' ')
const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone
function zoneParts(d, tz) { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(d).map((x) => [x.type, x.value])); return p }
function zoneOffset(d, tz) { const p = zoneParts(d, tz); return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - Math.floor(+d / 1000) * 1000) / 60000 }
function wallToUtc(str, tz) { const [ds, ts = '00:00'] = str.split('T'); const [y, mo, d] = ds.split('-').map(Number), [h, mi] = ts.split(':').map(Number); let guess = Date.UTC(y, mo - 1, d, h, mi); for (let i = 0; i < 3; i++) guess = Date.UTC(y, mo - 1, d, h, mi) - zoneOffset(new Date(guess), tz) * 60000; return new Date(guess) }
const offStr = (m) => `UTC${m >= 0 ? '+' : '−'}${pad(Math.floor(Math.abs(m) / 60))}:${pad(Math.abs(m) % 60)}`
const fmtZ = (d, tz, o: Record<string, any> = {}) => d.toLocaleString('de-DE', { timeZone: tz, ...o })
function ZonePicker({ value, onChange, label }: any) {
  return <label>{label}<input list="tzlist" value={value} onChange={(e) => onChange(e.target.value)} /><datalist id="tzlist">{ZONES.map((z) => <option key={z} value={z} />)}</datalist></label>
}
function TimezoneConverter() {
  const [when, setWhen] = useState(() => { const d = new Date(); d.setMinutes(0); return new Date(+d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16) })
  const [from, setFrom] = useState(localZone)
  const [list, setList] = useLocal('tz:list', ['UTC', 'Europe/London', 'America/New_York', 'America/Los_Angeles', 'Asia/Tokyo', 'Australia/Sydney'])
  const [add, setAdd] = useState('')
  const ok = ZONES.includes(from) || from === 'UTC'
  const d = ok && when ? wallToUtc(when, from) : null
  const dayRel = (tz) => { const a = zoneParts(d, tz), b = zoneParts(d, from); const da = Date.UTC(+a.year, +a.month - 1, +a.day), db = Date.UTC(+b.year, +b.month - 1, +b.day); return da > db ? ' (+1 Tag)' : da < db ? ' (−1 Tag)' : '' }
  return (
    <>
      <div className="box"><div className="form" style={{ marginBottom: 0 }}>
        <label>Datum und Uhrzeit<input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} /></label>
        <ZonePicker label="Zeitzone" value={from} onChange={setFrom} />
      </div></div>
      {!ok ? <Err e="Unbekannte Zeitzone – bitte aus der Liste wählen (z. B. Europe/Berlin)." /> : d && <>
        <Table head={['Ort', 'Zeit', 'Datum', 'Versatz', '']} rows={[from, ...list.filter((z) => z !== from)].map((z) => [
          <b key="n">{zLabel(z)}{z === from && <span className="pill" style={{ marginLeft: 6 }}>Quelle</span>}</b>,
          <b key="t" className="num">{fmtZ(d, z, { hour: '2-digit', minute: '2-digit' })}{dayRel(z)}</b>,
          fmtZ(d, z, { weekday: 'short', day: 'numeric', month: 'short' }),
          offStr(zoneOffset(d, z)),
          z === from ? '' : <button key="x" className="btn sm ghost" aria-label="Entfernen" onClick={() => setList((l) => l.filter((x) => x !== z))}><X size={14} /></button>,
        ])} />
        <div className="row" style={{ marginTop: 12 }}>
          <input list="tzlist" value={add} onChange={(e) => setAdd(e.target.value)} aria-label="Zeitzone hinzufügen …" placeholder="Zeitzone hinzufügen …" style={{ maxWidth: 300 }} />
          <button className="btn" disabled={!ZONES.includes(add)} onClick={() => { setList((l) => [...new Set([...l, add])]); setAdd('') }}><Plus size={15} /> Hinzufügen</button>
        </div>
      </>}
    </>
  )
}
function WorldClock() {
  const [now, setNow] = useState(new Date())
  const [list, setList] = useLocal('clock:list', ['Europe/Berlin', 'Europe/London', 'America/New_York', 'America/Los_Angeles', 'Asia/Tokyo', 'Asia/Dubai'])
  const [add, setAdd] = useState('')
  const [h12, setH12] = useLocal('clock:12h', false)
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t) }, [])
  const localOff = zoneOffset(now, localZone)
  return (
    <>
      <div className="clocks">
        {[localZone, ...list.filter((z) => z !== localZone)].map((z) => {
          const p = zoneParts(now, z), h = +p.hour, diff = (zoneOffset(now, z) - localOff) / 60
          return (
            <div key={z} className={cx('clock', (h < 6 || h >= 20) && 'night')}>
              <div className="row" style={{ gap: 6 }}><b>{zLabel(z)}</b>{z === localZone && <span className="pill">Hier</span>}<span className="sp" />{z !== localZone && <button className="btn sm ghost" aria-label="Entfernen" onClick={() => setList((l) => l.filter((x) => x !== z))}><X size={13} /></button>}</div>
              <div className="clock-t">{fmtZ(now, z, { hour: '2-digit', minute: '2-digit', hour12: h12 })}<small>:{p.second}</small></div>
              <div className="note">{fmtZ(now, z, { weekday: 'long', day: 'numeric', month: 'short' })} · {z === localZone ? offStr(localOff) : `${diff >= 0 ? '+' : '−'}${fmtN(Math.abs(diff), diff % 1 ? 1 : 0)} h`}</div>
            </div>
          )
        })}
      </div>
      <div className="row" style={{ marginTop: 14 }}>
        <input list="tzlist2" value={add} onChange={(e) => setAdd(e.target.value)} aria-label="Stadt / Zeitzone hinzufügen …" placeholder="Stadt / Zeitzone hinzufügen …" style={{ maxWidth: 300 }} />
        <datalist id="tzlist2">{ZONES.map((z) => <option key={z} value={z} />)}</datalist>
        <button className="btn" disabled={!ZONES.includes(add)} onClick={() => { setList((l) => [...new Set([...l, add])]); setAdd('') }}><Plus size={15} /> Hinzufügen</button>
        <label className="ck"><input type="checkbox" checked={h12} onChange={(e) => setH12(e.target.checked)} /> 12-Stunden-Format</label>
      </div>
    </>
  )
}

/* ── QR-Codes ── */
const escWifi = (s) => s.replace(/([\\;,:"])/g, '\\$1')
const escV = (s) => String(s || '').replace(/([\\;,])/g, '\\$1').replace(/\n/g, '\\n')
const QR_PAYLOAD = {
  text: [[{ k: 'text', l: 'Text oder Link', t: 'textarea', v: 'https://example.com', w: 1, rows: 3 }], (o) => o.text],
  wifi: [[
    { k: 'ssid', l: 'Netzwerkname (SSID)', v: 'MeinWLAN' }, { k: 'pw', l: 'Passwort', v: '' },
    { k: 'sec', l: 'Verschlüsselung', t: 'select', v: 'WPA', o: [['WPA', 'WPA/WPA2/WPA3'], ['WEP', 'WEP'], ['nopass', 'Keine']] }, { k: 'hidden', l: 'Verstecktes Netzwerk', t: 'check' },
  ], (o) => `WIFI:T:${o.sec};S:${escWifi(o.ssid)};${o.sec !== 'nopass' ? `P:${escWifi(o.pw)};` : ''}${o.hidden ? 'H:true;' : ''};`],
  vcard: [[
    { k: 'fn', l: 'Vorname', v: 'Erika' }, { k: 'ln', l: 'Nachname', v: 'Muster' }, { k: 'org', l: 'Firma', v: '' }, { k: 'title', l: 'Position', v: '' },
    { k: 'tel', l: 'Telefon', v: '+49 30 1234567' }, { k: 'mob', l: 'Mobil', v: '' }, { k: 'email', l: 'E-Mail', v: 'erika@example.com' }, { k: 'url', l: 'Website', v: '' },
    { k: 'street', l: 'Straße', v: '' }, { k: 'zip', l: 'PLZ', v: '' }, { k: 'city', l: 'Ort', v: '' }, { k: 'country', l: 'Land', v: '' }, { k: 'note', l: 'Notiz', v: '', w: 1 },
  ], (o) => ['BEGIN:VCARD', 'VERSION:3.0', `N:${escV(o.ln)};${escV(o.fn)};;;`, `FN:${escV(`${o.fn} ${o.ln}`.trim())}`, o.org && `ORG:${escV(o.org)}`, o.title && `TITLE:${escV(o.title)}`, o.tel && `TEL;TYPE=WORK,VOICE:${o.tel}`, o.mob && `TEL;TYPE=CELL:${o.mob}`, o.email && `EMAIL:${o.email}`, o.url && `URL:${o.url}`, (o.street || o.city) && `ADR;TYPE=WORK:;;${escV(o.street)};${escV(o.city)};;${escV(o.zip)};${escV(o.country)}`, o.note && `NOTE:${escV(o.note)}`, 'END:VCARD'].filter(Boolean).join('\r\n')],
}
const QR_STYLE = [
  { k: 'ec', l: 'Fehlerkorrektur', t: 'select', v: 'M', o: [['L', 'L – 7 %'], ['M', 'M – 15 %'], ['Q', 'Q – 25 %'], ['H', 'H – 30 % (für Logos)']] },
  { k: 'size', l: 'Größe', t: 'range', v: 512, min: 128, max: 2048, step: 32, unit: ' px' }, { k: 'margin', l: 'Rand', t: 'range', v: 4, min: 0, max: 10, unit: ' Module' },
  { k: 'shape', l: 'Form', t: 'select', v: 'square', o: [['square', 'Quadrate'], ['round', 'Abgerundet'], ['dots', 'Punkte']] },
  { k: 'fg', l: 'Vordergrund', t: 'color', v: '#111111' }, { k: 'bg', l: 'Hintergrund', t: 'color', v: '#ffffff' }, { k: 'transparent', l: 'Transparenter Hintergrund', t: 'check' },
]
function makeQR(text, ec) {
  const q = qrcode(0, ec); q.addData(unescape(encodeURIComponent(text)), 'Byte'); q.make(); return q
}
function qrSvg(q, o) {
  const n = q.getModuleCount(), m = +o.margin, N = n + 2 * m
  let d = ''
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) {
    const x = c + m, y = r + m
    d += o.shape === 'dots' ? `M${x + 0.5},${y + 0.08}a.42,.42 0 1,0 .001,0z` : o.shape === 'round' ? `M${x + 0.3},${y}h.4a.3,.3 0 0 1 .3,.3v.4a.3,.3 0 0 1 -.3,.3h-.4a.3,.3 0 0 1 -.3,-.3v-.4a.3,.3 0 0 1 .3,-.3z` : `M${x},${y}h1v1h-1z`
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${N} ${N}" width="${o.size}" height="${o.size}" shape-rendering="${o.shape === 'square' ? 'crispEdges' : 'auto'}">${o.transparent ? '' : `<rect width="${N}" height="${N}" fill="${o.bg}"/>`}<path d="${d}" fill="${o.fg}"/></svg>`
}
function QrGen({ def }: any) {
  const [fs, fn] = QR_PAYLOAD[def.mode || 'text']
  const [o, set] = useForm([...fs, ...QR_STYLE], [def.slug])
  const [logo, setLogo] = useState<any>(null)
  const text = fn(o)
  const res = useMemo(() => { try { if (!text) return null; const q = makeQR(text, logo ? 'H' : o.ec); return { q, svg: qrSvg(q, o) } } catch { return { err: 'Zu viel Inhalt für einen QR-Code (max. ca. 2900 Bytes bei Stufe L).' } } }, [text, o, logo])
  const toCanvas = async () => {
    const img = await loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(res.svg))
    const c = document.createElement('canvas'); c.width = c.height = o.size; const g = c.getContext('2d'); g.drawImage(img, 0, 0, o.size, o.size)
    if (logo) { const L = await loadImage(logo), s = o.size * 0.22, x = (o.size - s) / 2; g.fillStyle = o.bg; g.beginPath(); g.roundRect(x - s * 0.08, x - s * 0.08, s * 1.16, s * 1.16, s * 0.12); g.fill(); g.drawImage(L, x, x, s, s) }
    return c
  }
  const [png, setPng] = useState<any>(null)
  useEffect(() => { let dead = false; if (res?.svg) toCanvas().then((c) => !dead && setPng(c.toDataURL())); return () => { dead = true } }, [res, logo]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="split">
      <div className="box">
        <Form spec={fs} vals={o} set={set} />
        <details className="more"><summary>Aussehen</summary><Form spec={QR_STYLE} vals={o} set={set} />
          <div className="row"><label className="btn sm" style={{ cursor: 'pointer' }}>Logo in die Mitte …<input type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files[0]; if (f) { const r = new FileReader(); r.onload = () => setLogo(r.result); r.readAsDataURL(f) } }} /></label>{logo && <button className="btn sm ghost" onClick={() => setLogo(null)}>Logo entfernen</button>}</div>
          {logo && <p className="note">Mit Logo wird automatisch die Fehlerkorrektur H verwendet.</p>}
        </details>
      </div>
      <div className="sticky">
        {res?.err ? <Err e={res.err} /> : res && <>
          <div className="qr-prev" style={{ background: o.transparent ? undefined : o.bg }}>{png ? <img src={png} alt="QR-Code" /> : <div dangerouslySetInnerHTML={{ __html: res.svg }} />}</div>
          <div className="row" style={{ marginTop: 10, justifyContent: 'center' }}>
            <button className="btn p" onClick={async () => download(await canvasBlob(await toCanvas()), `qr-${def.mode || 'code'}.png`)}>PNG</button>
            {!logo && <button className="btn" onClick={() => download(res.svg, `qr-${def.mode || 'code'}.svg`, 'image/svg+xml')}>SVG</button>}
            {def.mode === 'vcard' && <button className="btn" onClick={() => download(text, `${o.fn || 'kontakt'}.vcf`, 'text/vcard')}>.vcf</button>}
            <CopyBtn text={text} label="Inhalt kopieren" />
          </div>
          <p className="note" style={{ textAlign: 'center' }}>Version {(res.q.getModuleCount() - 17) / 4} · {res.q.getModuleCount()}×{res.q.getModuleCount()} Module · {new TextEncoder().encode(text).length} Bytes</p>
        </>}
      </div>
    </div>
  )
}

function describeQR(s) {
  if (/^WIFI:/i.test(s)) { const g = (k) => (s.match(new RegExp(`[;:]${k}:((?:\\\\.|[^;])*)`)) || [])[1]?.replace(/\\(.)/g, '$1'); return [['Typ', 'WLAN'], ['Netzwerk', g('S')], ['Passwort', g('P') || '–'], ['Verschlüsselung', g('T') || '–']] }
  if (/^BEGIN:VCARD/i.test(s)) { const g = (k) => (s.match(new RegExp(`^${k}[^:]*:(.*)$`, 'mi')) || [])[1]; return [['Typ', 'Kontakt (vCard)'], ['Name', g('FN')], ['Telefon', g('TEL') || '–'], ['E-Mail', g('EMAIL') || '–'], ['Firma', g('ORG') || '–']] }
  if (/^https?:\/\//i.test(s)) return [['Typ', 'Link'], ['Adresse', s]]
  if (/^mailto:/i.test(s)) return [['Typ', 'E-Mail'], ['An', s.slice(7)]]
  if (/^tel:/i.test(s)) return [['Typ', 'Telefon'], ['Nummer', s.slice(4)]]
  if (/^BCD\n/.test(s)) { const l = s.split('\n'); return [['Typ', 'Überweisung (EPC/GiroCode)'], ['Empfänger', l[5]], ['IBAN', l[6]], ['Betrag', l[7]], ['Zweck', l[9] || l[10] || '–']] }
  return [['Typ', 'Text']]
}
function QrScanner() {
  const [tab, setTab] = useState('img')
  const [res, setRes] = useState<any>(null)
  const [err, setErr] = useState<any>(null)
  const [cam, setCam] = useState(false)
  const video = useRef<any>(null), stream = useRef<any>(null), raf = useRef<any>(null)
  const decode = async (c) => { const { default: jsQR } = await import('jsqr'); const g = c.getContext('2d', { willReadFrequently: true }); const d = g.getImageData(0, 0, c.width, c.height); return jsQR(d.data, d.width, d.height, { inversionAttempts: 'attemptBoth' }) }
  const fromFile = async (fs) => {
    setErr(null); setRes(null)
    const img = await loadImage(URL.createObjectURL(fs[0])); let c = imgToCanvas(img)
    if (c.width > 1600) { const s = 1600 / c.width, d = document.createElement('canvas'); d.width = 1600; d.height = Math.round(c.height * s); d.getContext('2d').drawImage(c, 0, 0, d.width, d.height); c = d }
    const r = await decode(c); if (r) setRes(r.data); else setErr('Kein QR-Code gefunden. Tipp: Bild zuschneiden oder schärfer fotografieren.')
  }
  const stop = () => { cancelAnimationFrame(raf.current); stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; setCam(false) }
  const start = async () => {
    setErr(null); setRes(null)
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }); setCam(true)
      const v = video.current; v.srcObject = stream.current; await v.play()
      const c = document.createElement('canvas')
      const loop = async () => { if (!stream.current) return; if (v.videoWidth) { c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d', { willReadFrequently: true }).drawImage(v, 0, 0); const r = await decode(c); if (r?.data) { setRes(r.data); stop(); return } } raf.current = requestAnimationFrame(loop) }
      loop()
    } catch (e) { setErr('Kamera nicht verfügbar: ' + (e.name === 'NotAllowedError' ? 'Zugriff verweigert.' : e.message)); stop() }
  }
  useEffect(() => stop, [])
  return (
    <>
      <Tabs tabs={[['img', 'Aus Bild'], ['cam', 'Mit Kamera']]} value={tab} onChange={(t) => { stop(); setTab(t) }} />
      <div style={{ height: 14 }} />
      {tab === 'img' ? <Drop accept="image/*" onFiles={fromFile} label="Bild oder Screenshot mit QR-Code ablegen" /> : (
        <div className="box" style={{ textAlign: 'center' }}>
          <video ref={video} playsInline muted style={{ width: '100%', maxWidth: 520, borderRadius: 10, display: cam ? 'inline-block' : 'none', background: '#000' }} />
          <div className="row" style={{ justifyContent: 'center', marginTop: cam ? 10 : 0 }}>{cam ? <button className="btn" onClick={stop}><Square size={15} /> Stoppen</button> : <button className="btn p" onClick={start}><Camera size={15} /> Kamera starten</button>}</div>
          <p className="note">Das Bild wird nur in deinem Browser ausgewertet.</p>
        </div>
      )}
      <div style={{ height: 14 }} />
      <Err e={err} />
      {res != null && <div style={{ display: 'grid', gap: 12 }}>
        <KV items={describeQR(res)} />
        <div className="out"><pre>{res}</pre></div>
        <div className="row"><CopyBtn text={res} />{/^https?:\/\//i.test(res) && <a className="btn" href={res} target="_blank" rel="noopener noreferrer">Link öffnen</a>}</div>
      </div>}
    </>
  )
}

/* ── Barcodes ── */
const eanCheck = (d) => { const s = d.split('').reverse().reduce((a, c, i) => a + +c * (i % 2 ? 1 : 3), 0); return (10 - (s % 10)) % 10 }
const BC_FMT = [['CODE128', 'Code 128 (beliebiger Text)'], ['EAN13', 'EAN-13'], ['EAN8', 'EAN-8'], ['UPC', 'UPC-A'], ['UPCE', 'UPC-E'], ['CODE39', 'Code 39'], ['ITF14', 'ITF-14'], ['ITF', 'ITF (2/5 interleaved)'], ['MSI', 'MSI'], ['pharmacode', 'Pharmacode'], ['codabar', 'Codabar']]
function Barcode({ def }: any) {
  const fixed = def.fmt
  const spec = [
    ...(fixed ? [] : [{ k: 'fmt', l: 'Format', t: 'select', v: 'CODE128', o: BC_FMT }]),
    { k: 'val', l: fixed === 'EAN13' ? 'EAN-13 (12 oder 13 Ziffern)' : fixed === 'UPC' ? 'UPC-A (11 oder 12 Ziffern)' : 'Inhalt', v: fixed === 'EAN13' ? '400638133393' : fixed === 'UPC' ? '03600029145' : 'YOMI-2026-001', w: 1 },
    ...(fixed === 'EAN13' ? [{ k: 'sub', l: 'Variante', t: 'select', v: 'EAN13', o: [['EAN13', 'EAN-13'], ['EAN8', 'EAN-8 (7 oder 8 Ziffern)']] }] : []),
    { k: 'h', l: 'Höhe', t: 'range', v: 90, min: 30, max: 240, unit: ' px' }, { k: 'w', l: 'Strichbreite', t: 'range', v: 2, min: 1, max: 5 },
    { k: 'text', l: 'Klartext anzeigen', t: 'check', v: true }, { k: 'fs', l: 'Schriftgröße', t: 'range', v: 18, min: 10, max: 32, if: (o) => o.text },
    { k: 'fg', l: 'Striche', t: 'color', v: '#000000' }, { k: 'bg', l: 'Hintergrund', t: 'color', v: '#ffffff' },
  ]
  const [o, set] = useForm(spec, [def.slug])
  const ref = useRef<any>(null)
  const [err, setErr] = useState<any>(null)
  const [info, setInfo] = useState<any>(null)
  const fmt = fixed ? (fixed === 'EAN13' ? o.sub : fixed) : o.fmt
  useEffect(() => {
    let dead = false
    import('jsbarcode').then(({ default: JsBarcode }) => {
      if (dead) return
      let v = String(o.val).trim(); setErr(null); setInfo(null)
      const digits = { EAN13: 12, EAN8: 7, UPC: 11 }[fmt]
      if (digits) {
        if (!/^\d+$/.test(v)) { setErr('Nur Ziffern erlaubt.'); return }
        if (v.length === digits) { const c = eanCheck(v); setInfo(`Prüfziffer ${c} ergänzt`); v += c }
        else if (v.length === digits + 1) { const c = eanCheck(v.slice(0, -1)); if (c !== +v.slice(-1)) { setErr(`Prüfziffer falsch – korrekt wäre ${c} (${v.slice(0, -1)}${c}).`); return } setInfo('Prüfziffer korrekt ✓') }
        else { setErr(`Bitte ${digits} Ziffern (ohne Prüfziffer) oder ${digits + 1} (mit) eingeben.`); return }
      }
      try { JsBarcode(ref.current, v, { format: fmt, height: o.h, width: o.w, displayValue: o.text, fontSize: o.fs, lineColor: o.fg, background: o.bg, margin: 12, font: 'Hanken Grotesk Variable, sans-serif', valid: (ok) => { if (!ok) setErr('Dieser Inhalt passt nicht zum gewählten Format.') } }) } catch (e) { setErr(String(e.message || e).replace(/^.*?: /, 'Ungültig: ')) }
    })
    return () => { dead = true }
  }, [o, fmt])
  const svgText = () => new XMLSerializer().serializeToString(ref.current)
  const png = async () => { const img = await loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgText())); const s = 3, c = document.createElement('canvas'); c.width = img.width * s; c.height = img.height * s; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); download(await canvasBlob(c), `barcode-${o.val}.png`) }
  return (
    <>
      <div className="box"><Form spec={spec} vals={o} set={set} /></div>
      <Err e={err} />
      <div className="qr-prev" style={{ display: err ? 'none' : 'flex', background: o.bg }}><svg ref={ref} /></div>
      {!err && <div className="row" style={{ marginTop: 10, justifyContent: 'center' }}>
        <button className="btn p" onClick={png}>PNG</button><button className="btn" onClick={() => download(svgText(), `barcode-${o.val}.svg`, 'image/svg+xml')}>SVG</button>
        {info && <span className="pill">{info}</span>}
      </div>}
    </>
  )
}

/* ── Zufall ── */
const VORN = 'Anna Ben Clara David Emma Felix Greta Hannah Jonas Karl Lea Leon Lina Luca Marie Max Mia Noah Paul Sophie Tim Lena Elias Nele Finn Ida Moritz Frieda Jakob Mila Theo Lotta Henri Emil Johanna Oskar Ella Anton Maja Leonie Niklas Laura Julian Sarah Lukas Amelie Samuel Pia Erik Zoe Simon Helena Jan Clara Vincent Romy Liam Marlene Matteo Charlotte Tom'.split(' ')
const NACHN = 'Müller Schmidt Schneider Fischer Weber Meyer Wagner Becker Schulz Hoffmann Schäfer Koch Bauer Richter Klein Wolf Schröder Neumann Schwarz Zimmermann Braun Krüger Hofmann Hartmann Lange Schmitt Werner Krause Meier Lehmann Schmid Schulze Maier Köhler Herrmann König Walter Mayer Huber Kaiser Fuchs Peters Lang Scholz Möller Weiß Jung Hahn Vogel Friedrich Keller Günther Frank Berger Winkler Roth Beck Lorenz Baumann Franke Albrecht Schuster Simon Ludwig Böhm'.split(' ')
const EN_F = 'Olivia Emma Ava Sophia Isabella Mia Amelia Harper Evelyn Abigail Emily Ella Grace Chloe Lily Zoe'.split(' '), EN_M = 'Liam Noah Oliver Elijah James William Benjamin Lucas Henry Alexander Jack Daniel Owen Ethan Leo Ryan'.split(' '), EN_L = 'Smith Johnson Williams Brown Jones Garcia Miller Davis Wilson Taylor Anderson Thomas Moore Martin Lee Walker Hall Allen Young King'.split(' ')
const pick = (a) => a[rnd(a.length)]
function shuffle(a) { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]] } return a }
const hsl2hex = (h, s, l) => { s /= 100; l /= 100; const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))); return '#' + [f(0), f(8), f(4)].map((x) => pad(Math.round(x * 255).toString(16))).join('') }
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))

function RandomColor() {
  const [o, set] = useForm([{ k: 'n', l: 'Anzahl', t: 'range', v: 6, min: 1, max: 24 }, { k: 'mode', l: 'Art', t: 'select', v: 'any', o: [['any', 'Völlig zufällig'], ['pastel', 'Pastell'], ['vivid', 'Kräftig'], ['dark', 'Dunkel'], ['muted', 'Gedeckt'], ['harm', 'Harmonisch (eine Grundfarbe)']] }])
  const [tick, setTick] = useState(0)
  const cols = useMemo(() => { void tick; const base = rnd(360); return Array.from({ length: o.n }, (_, i) => { const h = o.mode === 'harm' ? (base + i * (360 / o.n) * 0.35) % 360 : rnd(360); const [s, l] = { any: [rint(0, 100), rint(10, 90)], pastel: [rint(55, 90), rint(78, 88)], vivid: [rint(80, 100), rint(45, 58)], dark: [rint(30, 70), rint(12, 28)], muted: [rint(12, 35), rint(40, 65)], harm: [rint(45, 75), rint(40, 70)] }[o.mode]; return hsl2hex(h, s, l) }) }, [o, tick])
  return (
    <>
      <div className="box"><Form spec={[{ k: 'n', l: 'Anzahl', t: 'range', v: 6, min: 1, max: 24 }, { k: 'mode', l: 'Art', t: 'select', o: [['any', 'Völlig zufällig'], ['pastel', 'Pastell'], ['vivid', 'Kräftig'], ['dark', 'Dunkel'], ['muted', 'Gedeckt'], ['harm', 'Harmonisch (eine Grundfarbe)']] }]} vals={o} set={set} />
        <button className="btn p" onClick={() => setTick((t) => t + 1)}><RotateCcw size={15} /> Neue Farben</button></div>
      <div className="swatches">{cols.map((c, i) => { const [r, g, b] = hexRgb(c), light = 0.299 * r + 0.587 * g + 0.114 * b > 150; return <button type="button" key={i} style={{ background: c, color: light ? '#111' : '#fff', paddingTop: 70 }} onClick={() => { navigator.clipboard?.writeText(c); toast(c + ' kopiert') }}>{c}<br />rgb({r}, {g}, {b})</button> })}</div>
      <div className="row" style={{ marginTop: 12 }}><CopyBtn text={cols.join('\n')} label="Alle kopieren" /><CopyBtn text={`:root {\n${cols.map((c, i) => `  --farbe-${i + 1}: ${c};`).join('\n')}\n}`} label="Als CSS" /></div>
    </>
  )
}

function Dice() {
  const [o, set] = useForm([{ k: 'not', l: 'Würfel (Notation)', v: '2d6', hint: 'z. B. 1d20, 3d6+2, 4d6k3 (beste 3 behalten), d100' }])
  const [rolls, setRolls] = useState([])
  const presets = ['1d6', '2d6', '1d20', '1d12', '1d10', '1d8', '1d4', '4d6k3', 'd100']
  const roll = (not = o.not) => {
    const m = String(not).replace(/\s/g, '').toLowerCase().match(/^(\d*)[dw](\d+)(k\d+)?([+-]\d+)?$/)
    if (!m) { toast('Notation nicht verstanden – z. B. 2d6+1'); return }
    const n = Math.min(100, +(m[1] || 1)), s = Math.min(1000, +m[2]), keep = m[3] ? +m[3].slice(1) : n, mod = +(m[4] || 0)
    if (s < 2) return
    const dice = Array.from({ length: n }, () => rint(1, s)), kept = [...dice].sort((a, b) => b - a).slice(0, keep)
    setRolls((r) => [{ not, dice, kept, total: kept.reduce((a, b) => a + b, 0) + mod, mod, s, id: Math.random() }, ...r].slice(0, 20))
  }
  const DOT = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] }
  const last = rolls[0]
  return (
    <>
      <div className="box">
        <Form spec={[{ k: 'not', l: 'Würfel (Notation)', hint: 'z. B. 1d20, 3d6+2, 4d6k3 (beste 3 behalten), d100' }]} vals={o} set={set} />
        <div className="row"><button className="btn p" onClick={() => roll()}>Würfeln</button><div className="chips">{presets.map((p) => <button key={p} className="chip" onClick={() => { set('not', p); roll(p) }}>{p}</button>)}</div></div>
      </div>
      {last && <div className="box" style={{ textAlign: 'center' }} key={last.id}>
        <div className="dice">{last.dice.slice(0, 30).map((d, i) => last.s === 6 ? <div key={i} className={cx('die', !last.kept.includes(d) && 'off')} style={{ animationDelay: i * 40 + 'ms' }}>{Array.from({ length: 9 }, (_, k) => <i key={k} className={DOT[d].includes(k) ? 'on' : ''} />)}</div> : <div key={i} className="die num" style={{ animationDelay: i * 40 + 'ms' }}>{d}</div>)}</div>
        <div className="big" style={{ marginTop: 12 }}>{last.total}</div>
        <div className="note">{last.not}{last.mod ? ` (Würfel ${last.total - last.mod} ${last.mod > 0 ? '+' : '−'} ${Math.abs(last.mod)})` : ''}</div>
      </div>}
      {rolls.length > 1 && <Table head={['Wurf', 'Würfel', 'Summe']} rows={rolls.slice(1).map((r) => [r.not, r.dice.join(', '), <b key="t">{r.total}</b>])} />}
    </>
  )
}

function Picker() {
  const [items, setItems] = useLocal('picker:items', 'Anna\nBen\nClara\nDavid\nEmma\nFelix')
  const [o, set] = useForm([{ k: 'mode', v: 'one' }, { k: 'n', v: 2 }, { k: 'teams', v: 2 }, { k: 'noRepeat', v: false }])
  const [res, setRes] = useState<any>(null)
  const [spin, setSpin] = useState<any>(null)
  const [used, setUsed] = useState([])
  const list = items.split('\n').map((s) => s.trim()).filter(Boolean)
  const pool = o.noRepeat ? list.filter((x) => !used.includes(x)) : list
  const go = () => {
    if (!pool.length) { toast(o.noRepeat ? 'Alle wurden schon gezogen – zurücksetzen.' : 'Liste ist leer.'); return }
    if (o.mode === 'one') {
      const win = pick(pool); let i = 0; const steps = 14
      const t = setInterval(() => { setSpin(pool[rnd(pool.length)]); if (++i >= steps) { clearInterval(t); setSpin(null); setRes({ one: win }); if (o.noRepeat) setUsed((u) => [...u, win]) } }, 45 + i * 4)
    } else if (o.mode === 'n') { setRes({ many: shuffle(pool).slice(0, Math.min(+o.n, pool.length)) }) }
    else if (o.mode === 'order') setRes({ many: shuffle(pool), ordered: 1 })
    else { const s = shuffle(pool), k = Math.max(2, +o.teams), t = Array.from({ length: k }, () => []); s.forEach((x, i) => t[i % k].push(x)); setRes({ teams: t }) }
  }
  return (
    <div className="split">
      <div className="box">
        <div className="io-head">Einträge (einer pro Zeile)<span className="sp" /><span className="pill">{list.length}</span></div>
        <textarea value={items} onChange={(e) => setItems(e.target.value)} style={{ minHeight: 220 }} />
        <div className="form" style={{ marginTop: 12 }}>
          <Form spec={[{ k: 'mode', l: 'Modus', t: 'radio', o: [['one', 'Einen ziehen'], ['n', 'Mehrere ziehen'], ['order', 'Reihenfolge'], ['teams', 'Teams bilden']], w: 1 }, { k: 'n', l: 'Anzahl', t: 'number', min: 1, if: (v) => v.mode === 'n' }, { k: 'teams', l: 'Anzahl Teams', t: 'number', min: 2, if: (v) => v.mode === 'teams' }, { k: 'noRepeat', l: 'Gezogene nicht erneut ziehen', t: 'check', if: (v) => v.mode === 'one' }]} vals={o} set={set} />
        </div>
        <div className="row"><button className="btn p" onClick={go}>Los</button>{used.length > 0 && <button className="btn ghost" onClick={() => setUsed([])}>Zurücksetzen ({used.length} gezogen)</button>}</div>
      </div>
      <div>
        {(spin || res?.one) && <div className="box pick-hero"><div className={cx('big', spin && 'spinning')}>{spin || res.one}</div></div>}
        {res?.many && <div className="box"><ol className="pick-list">{res.many.map((x, i) => <li key={i}>{x}</li>)}</ol><CopyBtn text={res.many.join('\n')} /></div>}
        {res?.teams && <div className="teams">{res.teams.map((t, i) => <div className="box" key={i}><b>Team {i + 1}</b><ul>{t.map((x) => <li key={x}>{x}</li>)}</ul></div>)}</div>}
      </div>
    </div>
  )
}

/* ── Zeit: Stoppuhr, Timer, Pomodoro, Countdown ── */
function useTicker(active, ms = 50) { const [, f] = useState(0); useEffect(() => { if (!active) return; const t = setInterval(() => f((x) => x + 1), ms); return () => clearInterval(t) }, [active, ms]) }
const fmtMs = (t, cs = true) => { t = Math.max(0, t); const h = Math.floor(t / 3600000), m = Math.floor((t % 3600000) / 60000), s = Math.floor((t % 60000) / 1000), c = Math.floor((t % 1000) / 10); return `${h ? h + ':' : ''}${pad(m)}:${pad(s)}${cs ? ',' + pad(c) : ''}` }
let actx
const ac = () => (actx ||= new (window.AudioContext || window.webkitAudioContext)())
function beep(times = 3, freq = 880) { const c = ac(); for (let i = 0; i < times; i++) { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = freq; o.connect(g).connect(c.destination); const t = c.currentTime + i * 0.35; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25); o.start(t); o.stop(t + 0.3) } }
function notify(title, body) { try { if (Notification?.permission === 'granted') new Notification(title, { body }) } catch { /* egal */ } }

function Stopwatch() {
  const [st, setSt] = useState({ run: false, base: 0, start: 0, laps: [] })
  useTicker(st.run, 31)
  const now = st.run ? st.base + performance.now() - st.start : st.base
  const toggle = () => setSt((s) => (s.run ? { ...s, run: false, base: s.base + performance.now() - s.start } : { ...s, run: true, start: performance.now() }))
  const lap = () => setSt((s) => ({ ...s, laps: [now, ...s.laps] }))
  useEffect(() => { const k = (e) => { if (e.target.closest('input,textarea')) return; if (e.code === 'Space') { e.preventDefault(); toggle() } if (e.key === 'l' || e.key === 'r') lap() }; addEventListener('keydown', k); return () => removeEventListener('keydown', k) })
  const splits = st.laps.map((t, i) => t - (st.laps[i + 1] || 0)), best = Math.min(...splits), worst = Math.max(...splits)
  return (
    <>
      <div className="box timer-box">
        <div className="timer-big">{fmtMs(now)}</div>
        <div className="row" style={{ justifyContent: 'center' }}>
          <button className="btn p lg" onClick={toggle}>{st.run ? <><Pause size={16} /> Pause</> : <><Play size={16} /> {st.base ? 'Weiter' : 'Start'}</>}</button>
          <button className="btn lg" onClick={lap} disabled={!st.run}><Flag size={16} /> Runde</button>
          <button className="btn lg ghost" onClick={() => setSt({ run: false, base: 0, start: 0, laps: [] })} disabled={!now}><RotateCcw size={16} /> Zurücksetzen</button>
        </div>
        <p className="note">Tastatur: Leertaste = Start/Pause, L = Runde</p>
      </div>
      {st.laps.length > 0 && <Table head={['Runde', 'Rundenzeit', 'Gesamt']} rows={st.laps.map((t, i) => [st.laps.length - i, <b key="s" className={cx('num', splits.length > 2 && splits[i] === best && 'good', splits.length > 2 && splits[i] === worst && 'bad')}>{fmtMs(splits[i])}</b>, fmtMs(t)])} />}
    </>
  )
}
function Ring({ frac, children, color }: any) {
  const R = 120, L = 2 * Math.PI * R
  return (
    <div className="ring">
      <svg viewBox="0 0 280 280"><circle cx="140" cy="140" r={R} className="ring-bg" /><circle cx="140" cy="140" r={R} className="ring-fg" style={{ stroke: color, strokeDasharray: L, strokeDashoffset: L * (1 - Math.max(0, Math.min(1, frac))) }} /></svg>
      <div className="ring-in">{children}</div>
    </div>
  )
}
function Timer() {
  const [dur, setDur] = useLocal('timer:dur', 300)
  const [st, setSt] = useState({ run: false, end: 0, left: null })
  const [h, setH] = useState(Math.floor(dur / 3600)), [m, setM] = useState(Math.floor((dur % 3600) / 60)), [s, setS] = useState(dur % 60)
  useTicker(st.run, 100)
  const left = st.run ? st.end - Date.now() : st.left ?? dur * 1000
  useEffect(() => { if (st.run && left <= 0) { setSt({ run: false, end: 0, left: 0 }); beep(4); notify('Timer abgelaufen', 'Yomi-Timer'); document.title = 'Zeit ist um! – Yomi' } else if (st.run) document.title = fmtMs(left, false) + ' – Timer' }, [left, st.run])
  useEffect(() => () => { document.title = 'Yomi' }, [])
  const set = (sec) => { setDur(sec); setH(Math.floor(sec / 3600)); setM(Math.floor((sec % 3600) / 60)); setS(sec % 60); setSt({ run: false, end: 0, left: null }) }
  const start = () => { ac(); try { Notification?.permission === 'default' && Notification.requestPermission() } catch { /* */ } const d = st.left != null && st.left > 0 ? st.left : dur * 1000; setSt({ run: true, end: Date.now() + d, left: null }) }
  return (
    <>
      <div className="box timer-box">
        <Ring frac={left / (dur * 1000 || 1)}><div className="timer-big">{fmtMs(left, false)}</div>{left <= 0 && <b className="bad">Zeit ist um!</b>}</Ring>
        <div className="row" style={{ justifyContent: 'center' }}>
          {st.run ? <button className="btn p lg" onClick={() => setSt({ run: false, end: 0, left })}><Pause size={16} /> Pause</button> : <button className="btn p lg" onClick={start} disabled={!dur}><Play size={16} /> {st.left > 0 ? 'Weiter' : 'Start'}</button>}
          <button className="btn lg ghost" onClick={() => setSt({ run: false, end: 0, left: null })}><RotateCcw size={16} /> Zurücksetzen</button>
          {st.run && <button className="btn lg" onClick={() => setSt((x) => ({ ...x, end: x.end + 60000 }))}>+1 Min.</button>}
        </div>
      </div>
      {!st.run && <div className="box">
        <div className="form">
          <label>Stunden<input type="number" min="0" value={h} onChange={(e) => { setH(+e.target.value); set(+e.target.value * 3600 + m * 60 + s) }} /></label>
          <label>Minuten<input type="number" min="0" max="59" value={m} onChange={(e) => { setM(+e.target.value); set(h * 3600 + +e.target.value * 60 + s) }} /></label>
          <label>Sekunden<input type="number" min="0" max="59" value={s} onChange={(e) => { setS(+e.target.value); set(h * 3600 + m * 60 + +e.target.value) }} /></label>
        </div>
        <div className="chips">{[[60, '1 Min.'], [180, '3 Min.'], [300, '5 Min.'], [600, '10 Min.'], [900, '15 Min.'], [1800, '30 Min.'], [3600, '1 Std.']].map(([v, l]) => <button key={v} className={cx('chip', dur === v && 'on')} onClick={() => set(v)}>{l}</button>)}</div>
      </div>}
    </>
  )
}
function Pomodoro() {
  const [cfg, setCfg] = useLocal('pomo:cfg', { work: 25, short: 5, long: 15, every: 4, auto: true })
  const [st, setSt] = useState({ phase: 'work', run: false, end: 0, left: null, done: 0 })
  useTicker(st.run, 200)
  const len = { work: cfg.work, short: cfg.short, long: cfg.long }[st.phase] * 60000
  const left = st.run ? st.end - Date.now() : st.left ?? len
  const next = (s) => { const done = s.phase === 'work' ? s.done + 1 : s.done; const phase = s.phase === 'work' ? (done % cfg.every === 0 ? 'long' : 'short') : 'work'; const L = { work: cfg.work, short: cfg.short, long: cfg.long }[phase] * 60000; return { phase, done, run: cfg.auto, end: Date.now() + L, left: cfg.auto ? null : L } }
  useEffect(() => { if (st.run && left <= 0) { beep(st.phase === 'work' ? 3 : 2, st.phase === 'work' ? 660 : 880); notify(st.phase === 'work' ? 'Pause!' : 'Weiter geht’s', 'Pomodoro'); setSt(next(st)) } if (st.run) document.title = `${fmtMs(left, false)} · ${st.phase === 'work' ? 'Fokus' : 'Pause'}` }, [left, st.run]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { document.title = 'Yomi' }, [])
  const NAMES = { work: 'Fokus', short: 'Kurze Pause', long: 'Lange Pause' }
  const color = st.phase === 'work' ? 'var(--acc)' : 'var(--ok)'
  return (
    <>
      <div className="box timer-box">
        <div className="chips" style={{ justifyContent: 'center' }}>{Object.entries(NAMES).map(([k, l]) => <button key={k} className={cx('chip', st.phase === k && 'on')} onClick={() => setSt((s) => ({ ...s, phase: k, run: false, left: null }))}>{l}</button>)}</div>
        <Ring frac={left / len} color={color}><div className="timer-big">{fmtMs(left, false)}</div><span className="note">{NAMES[st.phase]}</span></Ring>
        <div className="row" style={{ justifyContent: 'center' }}>
          {st.run ? <button className="btn p lg" onClick={() => setSt((s) => ({ ...s, run: false, left }))}><Pause size={16} /> Pause</button> : <button className="btn p lg" onClick={() => { ac(); try { Notification?.permission === 'default' && Notification.requestPermission() } catch { /* */ } setSt((s) => ({ ...s, run: true, end: Date.now() + (s.left ?? len) })) }}><Play size={16} /> Start</button>}
          <button className="btn lg ghost" onClick={() => setSt((s) => ({ ...next(s), run: false, left: null }))}>Überspringen</button>
          <button className="btn lg ghost" onClick={() => setSt({ phase: 'work', run: false, end: 0, left: null, done: 0 })}><RotateCcw size={16} /></button>
        </div>
        <div className="pomo-dots">{Array.from({ length: cfg.every }, (_, i) => <i key={i} className={i < st.done % cfg.every || (st.done && st.done % cfg.every === 0 && st.phase === 'long') ? 'on' : ''} />)}<span className="note">{st.done} erledigt</span></div>
      </div>
      <details className="more box"><summary>Einstellungen</summary>
        <div className="form" style={{ marginTop: 10 }}>
          {[['work', 'Fokus (Min.)'], ['short', 'Kurze Pause'], ['long', 'Lange Pause'], ['every', 'Lange Pause alle']].map(([k, l]) => <label key={k}>{l}<input type="number" min="1" value={cfg[k]} onChange={(e) => setCfg((c) => ({ ...c, [k]: Math.max(1, +e.target.value) }))} /></label>)}
          <label className="ck"><input type="checkbox" checked={cfg.auto} onChange={(e) => setCfg((c) => ({ ...c, auto: e.target.checked }))} /> Nächste Phase automatisch starten</label>
        </div>
      </details>
    </>
  )
}
function Countdown() {
  const [ev, setEv] = useLocal('countdown', () => ({ name: 'Silvester', at: `${new Date().getFullYear() + (new Date().getMonth() === 11 && new Date().getDate() === 31 ? 1 : 0)}-12-31T23:59` }))
  useTicker(true, 250)
  const t = +new Date(ev.at) - Date.now(), a = Math.abs(t)
  const parts = [[Math.floor(a / 864e5), 'Tage'], [Math.floor((a % 864e5) / 36e5), 'Stunden'], [Math.floor((a % 36e5) / 6e4), 'Minuten'], [Math.floor((a % 6e4) / 1000), 'Sekunden']]
  return (
    <>
      <div className="box"><div className="form" style={{ marginBottom: 0 }}>
        <label>Ereignis<input value={ev.name} onChange={(e) => setEv({ ...ev, name: e.target.value })} /></label>
        <label>Datum und Uhrzeit<input type="datetime-local" value={ev.at} onChange={(e) => setEv({ ...ev, at: e.target.value })} /></label>
      </div></div>
      {isNaN(t) ? <Err e="Bitte ein Datum wählen." /> : <div className="box" style={{ textAlign: 'center' }}>
        <div className="note" style={{ fontSize: 15 }}>{t >= 0 ? `Noch bis ${ev.name || 'zum Ereignis'}` : `Seit ${ev.name || 'dem Ereignis'} vergangen`}</div>
        <div className="cd">{parts.map(([v, l]) => <div key={l}><b>{l === 'Tage' ? v.toLocaleString('de-DE') : pad(v)}</b><span>{l}</span></div>)}</div>
        <div className="note">{new Date(ev.at).toLocaleString('de-DE', { dateStyle: 'full', timeStyle: 'short' })} · insgesamt {Math.floor(a / 36e5).toLocaleString('de-DE')} Stunden</div>
      </div>}
    </>
  )
}

/* ── Audio ── */
const NOTE = (f) => { const n = Math.round(12 * Math.log2(f / 440)) + 57, names = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'H']; const cents = Math.round(1200 * Math.log2(f / (440 * 2 ** ((n - 57) / 12)))); return `${names[((n % 12) + 12) % 12]}${Math.floor(n / 12)}${cents ? ` ${cents > 0 ? '+' : ''}${cents} ct` : ''}` }
function ToneGen() {
  const [o, set] = useForm([{ k: 'f', v: 440 }, { k: 'w', v: 'sine' }, { k: 'vol', v: 30 }, { k: 'bal', v: 0 }])
  const [on, setOn] = useState(false)
  const nodes = useRef<any>(null)
  const logF = Math.log10(o.f)
  useEffect(() => { const n = nodes.current; if (!n) return; const t = ac().currentTime; n.o.frequency.setTargetAtTime(o.f, t, 0.01); n.o.type = o.w; n.g.gain.setTargetAtTime((o.vol / 100) ** 2 * 0.5, t, 0.02); n.p.pan.setTargetAtTime(o.bal / 100, t, 0.02) }, [o])
  const toggle = () => {
    if (on) { const n = nodes.current, t = ac().currentTime; n.g.gain.setTargetAtTime(0, t, 0.02); n.o.stop(t + 0.15); nodes.current = null; setOn(false); return }
    const c = ac(); c.resume(); const osc = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(); osc.type = o.w; osc.frequency.value = o.f; g.gain.value = 0; osc.connect(g).connect(p).connect(c.destination); osc.start(); g.gain.setTargetAtTime((o.vol / 100) ** 2 * 0.5, c.currentTime, 0.02); p.pan.value = o.bal / 100
    nodes.current = { o: osc, g, p }; setOn(true)
  }
  useEffect(() => () => { try { nodes.current?.o.stop() } catch { /* */ } }, [])
  return (
    <div className="box timer-box">
      <div className="timer-big">{fmtN(o.f, o.f < 100 ? 1 : 0)} <small style={{ fontSize: '0.4em' }}>Hz</small></div>
      <div className="note">{NOTE(o.f)}</div>
      <input type="range" min={Math.log10(20)} max={Math.log10(20000)} step="0.001" value={logF} onChange={(e) => set('f', +(10 ** +e.target.value).toFixed(1))} aria-label="Frequenz" style={{ width: '100%', margin: '14px 0' }} />
      <div className="form">
        <label>Frequenz (Hz)<input type="number" min="1" max="22000" value={o.f} onChange={(e) => set('f', Math.max(1, +e.target.value))} /></label>
        <label>Wellenform<select value={o.w} onChange={(e) => set('w', e.target.value)}><option value="sine">Sinus</option><option value="square">Rechteck</option><option value="triangle">Dreieck</option><option value="sawtooth">Sägezahn</option></select></label>
        <label><span className="lbl">Lautstärke<span className="rv">{o.vol} %</span></span><input type="range" min="0" max="100" value={o.vol} onChange={(e) => set('vol', +e.target.value)} /></label>
        <label><span className="lbl">Balance<span className="rv">{o.bal < 0 ? 'L ' + -o.bal : o.bal > 0 ? 'R ' + o.bal : 'Mitte'}</span></span><input type="range" min="-100" max="100" value={o.bal} onChange={(e) => set('bal', +e.target.value)} /></label>
      </div>
      <div className="chips" style={{ justifyContent: 'center', marginBottom: 14 }}>{[[50, '50 Hz'], [100, '100'], [261.63, 'C4'], [432, '432'], [440, 'A4 440'], [1000, '1 kHz'], [8000, '8 kHz'], [15000, '15 kHz']].map(([v, l]) => <button key={l} className="chip" onClick={() => set('f', v)}>{l}</button>)}</div>
      <button className="btn p lg" onClick={toggle}>{on ? <><Square size={16} /> Stopp</> : <><Volume2 size={16} /> Abspielen</>}</button>
      <p className="note">Vorsicht mit der Lautstärke – besonders bei Kopfhörern und hohen Frequenzen.</p>
    </div>
  )
}
function noiseBuffer(c, type) {
  const len = c.sampleRate * 4, b = c.createBuffer(2, len, c.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch); let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1
      if (type === 'white') d[i] = w * 0.5
      else if (type === 'pink') { b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898; d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926 }
      else { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5 }
    }
  }
  return b
}
function NoiseGen() {
  const [type, setType] = useState('pink')
  const [vol, setVol] = useState(40)
  const [mins, setMins] = useState(0)
  const [on, setOn] = useState(false)
  const n = useRef<any>(null), stopAt = useRef(0)
  useTicker(on && mins > 0, 1000)
  const stop = () => { if (!n.current) return; const t = ac().currentTime; n.current.g.gain.setTargetAtTime(0, t, 0.3); const s = n.current.s; setTimeout(() => { try { s.stop() } catch { /* */ } }, 1500); n.current = null; setOn(false) }
  const play = (ty = type) => {
    if (n.current) { const old = n.current; old.g.gain.setTargetAtTime(0, ac().currentTime, 0.1); setTimeout(() => { try { old.s.stop() } catch { /* */ } }, 600) }
    const c = ac(); c.resume(); const s = c.createBufferSource(), g = c.createGain(); s.buffer = noiseBuffer(c, ty); s.loop = true; g.gain.value = 0; s.connect(g).connect(c.destination); s.start(); g.gain.setTargetAtTime((vol / 100) ** 2, c.currentTime, 0.3)
    n.current = { s, g }; setOn(true); stopAt.current = mins ? Date.now() + mins * 60000 : 0
  }
  useEffect(() => { if (n.current) n.current.g.gain.setTargetAtTime((vol / 100) ** 2, ac().currentTime, 0.05) }, [vol])
  useEffect(() => { if (on && stopAt.current && Date.now() >= stopAt.current) stop() })
  useEffect(() => () => { try { n.current?.s.stop() } catch { /* */ } }, [])
  const T = { white: ['Weißes Rauschen', 'Alle Frequenzen gleich laut – hell, wie ein Fernseher ohne Signal.'], pink: ['Rosa Rauschen', 'Sanfter, wie gleichmäßiger Regen. Beliebt zum Schlafen und Konzentrieren.'], brown: ['Braunes Rauschen', 'Tief und dumpf, wie ein Wasserfall oder Flugzeugkabine.'] }
  return (
    <div className="box timer-box">
      <div className="noise-pick">{Object.entries(T).map(([k, [l, d]]) => <button key={k} className={cx('noise-opt', type === k && 'on', k)} onClick={() => { setType(k); if (on) play(k) }}><b>{l}</b><span>{d}</span></button>)}</div>
      <div className="form" style={{ marginTop: 14 }}>
        <label><span className="lbl">Lautstärke<span className="rv">{vol} %</span></span><input type="range" min="0" max="100" value={vol} onChange={(e) => setVol(+e.target.value)} /></label>
        <label>Ausschalten nach<select value={mins} onChange={(e) => setMins(+e.target.value)}><option value="0">nie</option>{[15, 30, 45, 60, 90, 120].map((x) => <option key={x} value={x}>{x} Minuten</option>)}</select></label>
      </div>
      <button className="btn p lg" onClick={() => (on ? stop() : play())}>{on ? <><Square size={16} /> Stopp</> : <><Play size={16} /> Abspielen</>}</button>
      {on && stopAt.current > 0 && <p className="note">Stoppt in {fmtMs(stopAt.current - Date.now(), false)}</p>}
    </div>
  )
}
function Metronome() {
  const [bpm, setBpm] = useLocal('metro:bpm', 100)
  const [beats, setBeats] = useLocal('metro:beats', 4)
  const [sub, setSub] = useState(1)
  const [accent, setAccent] = useState(true)
  const [on, setOn] = useState(false)
  const [cur, setCur] = useState(-1)
  const sched = useRef<any>({}), taps = useRef([])
  useEffect(() => {
    if (!on) return
    const c = ac(); c.resume(); const s = sched.current; s.next = c.currentTime + 0.06; s.i = 0
    const click = (t, kind) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = kind === 2 ? 1500 : kind === 1 ? 1000 : 700; o.connect(g).connect(c.destination); g.gain.setValueAtTime(kind === 0 ? 0.15 : 0.45, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05); o.start(t); o.stop(t + 0.06) }
    const id = setInterval(() => {
      while (s.next < c.currentTime + 0.12) {
        const beat = Math.floor(s.i / sub) % beats, isBeat = s.i % sub === 0
        click(s.next, !isBeat ? 0 : beat === 0 && accent ? 2 : 1)
        if (isBeat) { const b = beat, d = (s.next - c.currentTime) * 1000; setTimeout(() => setCur(b), Math.max(0, d)) }
        s.next += 60 / bpm / sub; s.i++
      }
    }, 25)
    return () => { clearInterval(id); setCur(-1) }
  }, [on, bpm, beats, sub, accent])
  const tap = () => { const now = performance.now(); taps.current = [...taps.current.filter((t) => now - t < 2500), now].slice(-6); if (taps.current.length > 1) { const d = (taps.current.at(-1) - taps.current[0]) / (taps.current.length - 1); setBpm(Math.round(60000 / d)) } }
  const TEMPO = bpm < 60 ? 'Largo' : bpm < 76 ? 'Adagio' : bpm < 108 ? 'Andante' : bpm < 120 ? 'Moderato' : bpm < 168 ? 'Allegro' : bpm < 200 ? 'Presto' : 'Prestissimo'
  return (
    <div className="box timer-box">
      <div className="beats">{Array.from({ length: beats }, (_, i) => <i key={i} className={cx(i === cur && 'on', i === 0 && accent && 'acc')} />)}</div>
      <div className="timer-big">{bpm}<small style={{ fontSize: '0.35em' }}> BPM</small></div>
      <div className="note">{TEMPO}</div>
      <div className="row" style={{ justifyContent: 'center', margin: '12px 0' }}>
        <button className="btn" onClick={() => setBpm((b) => Math.max(20, b - 1))}>−</button>
        <input type="range" min="20" max="300" value={bpm} onChange={(e) => setBpm(+e.target.value)} style={{ width: 'min(360px, 60vw)' }} aria-label="Tempo" />
        <button className="btn" onClick={() => setBpm((b) => Math.min(300, b + 1))}>+</button>
      </div>
      <div className="form">
        <label>Taktart<select value={beats} onChange={(e) => setBeats(+e.target.value)}>{[1, 2, 3, 4, 5, 6, 7, 9, 12].map((b) => <option key={b} value={b}>{b}/4</option>)}</select></label>
        <label>Unterteilung<select value={sub} onChange={(e) => setSub(+e.target.value)}><option value="1">Viertel</option><option value="2">Achtel</option><option value="3">Triolen</option><option value="4">Sechzehntel</option></select></label>
        <label className="ck"><input type="checkbox" checked={accent} onChange={(e) => setAccent(e.target.checked)} /> Erste Zählzeit betonen</label>
      </div>
      <div className="row" style={{ justifyContent: 'center' }}>
        <button className="btn p lg" onClick={() => setOn((x) => !x)}>{on ? <><Square size={16} /> Stopp</> : <><Play size={16} /> Start</>}</button>
        <button className="btn lg" onClick={tap}>Tippen (Tap-Tempo)</button>
      </div>
    </div>
  )
}

export default [
  { slug: 'scientific-calculator-pro', name: 'Wissenschaftlicher Rechner Pro', desc: 'Mit Variablen, Speicher, Verlauf, nCr/nPr und Zahlenbasen.', C: SciCalc, pro: 1, top: 1, k: 'taschenrechner rechner' },
  { slug: 'scientific-calculator', name: 'Wissenschaftlicher Rechner', desc: 'Trigonometrie, Logarithmen, Potenzen und Verlauf.', C: SciCalc, k: 'taschenrechner sin cos' },
  { slug: 'timezone-converter', name: 'Zeitzonen-Umrechner', desc: 'Eine Uhrzeit in alle Zeitzonen der Welt umrechnen.', C: TimezoneConverter, top: 1, k: 'zeitzone meeting uhrzeit' },
  { slug: 'world-clock', name: 'Weltuhr', desc: 'Live-Uhrzeit in mehreren Städten auf einen Blick.', C: WorldClock, k: 'uhrzeit weltzeit' },
  { slug: 'qr-generator', name: 'QR-Code-Generator', desc: 'QR-Codes für Links und Text – mit Farben, Logo, PNG und SVG.', C: QrGen, mode: 'text', top: 1, k: 'qr code erstellen' },
  { slug: 'wifi-qr', name: 'WLAN-QR-Code', desc: 'Gäste scannen und sind sofort im WLAN.', C: QrGen, mode: 'wifi', k: 'wlan wifi passwort qr' },
  { slug: 'vcard-qr', name: 'Visitenkarten-QR (vCard)', desc: 'Kontakt als QR-Code oder .vcf-Datei.', C: QrGen, mode: 'vcard', k: 'kontakt visitenkarte vcf' },
  { slug: 'qr-scanner', name: 'QR-Code-Scanner', desc: 'QR-Codes aus Bildern oder mit der Kamera lesen.', C: QrScanner, k: 'qr lesen scannen' },
  { slug: 'barcode-generator', name: 'Barcode-Generator', desc: 'Code 128, EAN, UPC, Code 39, ITF und mehr als PNG oder SVG.', C: Barcode, k: 'strichcode barcode' },
  { slug: 'ean-barcode', name: 'EAN-Barcode', desc: 'EAN-13 und EAN-8 mit automatischer Prüfziffer.', C: Barcode, fmt: 'EAN13', k: 'ean gtin artikelnummer' },
  { slug: 'upc-barcode', name: 'UPC-Barcode', desc: 'UPC-A-Barcodes mit Prüfziffer-Check.', C: Barcode, fmt: 'UPC', k: 'upc' },
  { slug: 'countdown-timer', name: 'Countdown', desc: 'Live-Countdown bis zu einem Datum.', C: Countdown, k: 'countdown wie lange noch' },
  C('random-number', 'Zufallszahl', 'Kryptografisch sichere Zufallszahlen in jedem Bereich.', [{ k: 'lo', l: 'Von', t: 'number', v: 1 }, { k: 'hi', l: 'Bis', t: 'number', v: 100 }, { k: 'n', l: 'Anzahl', t: 'number', v: 1, min: 1, max: 10000 }, { k: 'uniq', l: 'Keine Wiederholungen', t: 'check' }, { k: 'sort', l: 'Sortieren', t: 'check' }, { k: 'dec', l: 'Nachkommastellen', t: 'number', v: 0, min: 0, max: 10 }], (o) => {
    const lo = Math.min(+o.lo, +o.hi), hi = Math.max(+o.lo, +o.hi), n = Math.max(1, Math.min(10000, +o.n || 1)), dec = +o.dec || 0
    if (!isFinite(lo) || !isFinite(hi)) throw new Error('Bitte Grenzen eingeben.')
    let r
    if (dec) r = Array.from({ length: n }, () => +(lo + (crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32) * (hi - lo)).toFixed(dec))
    else if (o.uniq) { if (n > hi - lo + 1) throw new Error(`Im Bereich gibt es nur ${hi - lo + 1} verschiedene Zahlen.`); const s = new Set(); while (s.size < n) s.add(rint(Math.ceil(lo), Math.floor(hi))); r = [...s] }
    else r = Array.from({ length: n }, () => rint(Math.ceil(lo), Math.floor(hi)))
    if (o.sort) r.sort((a, b) => a - b)
    return n === 1 ? { node: <div className="box" style={{ textAlign: 'center' }}><div className="big" style={{ fontSize: 88 }}>{r[0].toLocaleString('de-DE')}</div></div> } : { text: r.join(dec ? '\n' : ', '), kv: [['Summe', fmtN(r.reduce((a, b) => a + b, 0), dec)], ['Durchschnitt', fmtN(r.reduce((a, b) => a + b, 0) / n, 3)]] }
  }, { regen: 1, top: 1, k: 'zufall würfel zahl' }),
  { slug: 'random-color', name: 'Zufallsfarben', desc: 'Zufällige Farben – pastell, kräftig oder harmonisch.', C: RandomColor, k: 'farbe zufällig' },
  C('random-name', 'Namensgenerator', 'Zufällige Vor- und Nachnamen für Tests und Platzhalter.', [{ k: 'n', l: 'Anzahl', t: 'number', v: 10, min: 1, max: 500 }, { k: 'lang', l: 'Herkunft', t: 'select', v: 'de', o: [['de', 'Deutsch'], ['en', 'Englisch']] }, { k: 'fmt', l: 'Format', t: 'select', v: 'full', o: [['full', 'Vorname Nachname'], ['first', 'Nur Vorname'], ['last', 'Nachname, Vorname'], ['email', 'mit E-Mail (example.com)'], ['user', 'Benutzername']] }], (o) => {
    const out = Array.from({ length: Math.min(500, +o.n || 1) }, () => {
      const f = o.lang === 'de' ? pick(VORN) : pick(rnd(2) ? EN_F : EN_M), l = o.lang === 'de' ? pick(NACHN) : pick(EN_L)
      const t = (s) => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
      return { full: `${f} ${l}`, first: f, last: `${l}, ${f}`, email: `${f} ${l} <${t(f)}.${t(l)}@example.com>`, user: `${t(f)}${pick(['', '.', '_'])}${t(l).slice(0, rint(3, 6))}${rint(1, 99)}` }[o.fmt]
    })
    return out.join('\n')
  }, { regen: 1, k: 'name zufall fake' }),
  { slug: 'random-picker', name: 'Zufallsauswahl', desc: 'Gewinner ziehen, Reihenfolge auslosen oder Teams bilden.', C: Picker, k: 'losen auslosen gewinnspiel teams' },
  { slug: 'dice-roller', name: 'Würfel', desc: 'Würfeln mit Notation wie 2d6+3 oder 4d6k3.', C: Dice, k: 'würfeln dnd w20' },
  { slug: 'stopwatch', name: 'Stoppuhr', desc: 'Stoppuhr mit Rundenzeiten und Tastatursteuerung.', C: Stopwatch, k: 'stoppuhr runden zeit' },
  { slug: 'timer', name: 'Timer', desc: 'Kurzzeitwecker mit Ton und Benachrichtigung.', C: Timer, top: 1, k: 'eieruhr wecker kurzzeit' },
  { slug: 'pomodoro-timer', name: 'Pomodoro-Timer', desc: 'Fokus- und Pausenphasen im Wechsel.', C: Pomodoro, k: 'pomodoro fokus lernen' },
  { slug: 'tone-generator', name: 'Tongenerator', desc: 'Sinus-, Rechteck-, Dreieck- und Sägezahntöne von 20 Hz bis 20 kHz.', C: ToneGen, k: 'frequenz ton hz hörtest' },
  { slug: 'noise-generator', name: 'Rauschgenerator', desc: 'Weißes, rosa und braunes Rauschen mit Sleep-Timer.', C: NoiseGen, k: 'white noise schlafen konzentration' },
  { slug: 'metronome', name: 'Metronom', desc: 'Präzises Metronom mit Taktart, Betonung und Tap-Tempo.', C: Metronome, k: 'takt bpm musik' },
]
