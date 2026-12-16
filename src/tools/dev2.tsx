import { useEffect, useMemo, useRef, useState } from 'react'
import hljs from 'highlight.js/lib/common'
import { Form, useForm, KV, Table, CopyBtn, DlBtn, Out, Drop, FileList, Err, useRun, RunBtn, fmtN, fmtBytes, download, canvasBlob, useLocal } from '../lib/ui.tsx'
import { b64, hex, utf8, slugify } from '../lib/textfx.ts'
import { digest, crc32, totp, b32enc, b32dec, randomFrom, randBytes, genKeyPair, jwtSign, JWT_ALGS } from '../lib/crypto.ts'
import { ip4, ip4s, cidr, ipClass, rangeToCidrs, ip6parse, ip6full, ip6short, semver, semverCmp, semverBump, satisfies } from '../lib/devfx.ts'
import { parseSchema, generate, PRESETS, TYPES, toSQL } from '../lib/mock.ts'
import { RefTable, HEADERS, GIT } from './ref.tsx'
import { parseCSV } from '../lib/csv.ts'
import { ImageMaker } from './composer.tsx'

const T = (slug, name, desc, fn, x: Record<string, any> = {}) => ({ slug, name, desc, kind: 'text', fn, ...x })
const C = (slug, name, desc, f, fn, x: Record<string, any> = {}) => ({ slug, name, desc, kind: 'calc', f, fn, ...x })

/* ── HTTP request → code ── */
function shellSplit(s) {
  const out = []; let cur = '', q = null, esc = false, has = false
  for (const ch of s.replace(/\\\r?\n/g, ' ')) {
    if (esc) { cur += ch; esc = false; continue }
    if (ch === '\\' && q !== "'") { esc = true; continue }
    if (q) { if (ch === q) q = null; else cur += ch; continue }
    if (ch === '"' || ch === "'") { q = ch; has = true; continue }
    if (/\s/.test(ch)) { if (cur || has) out.push(cur); cur = ''; has = false; continue }
    cur += ch
  }
  if (cur || has) out.push(cur)
  return out
}
export function parseCurl(cmd) {
  const a = shellSplit(cmd.trim().replace(/^\$\s*/, ''))
  if (a[0] !== 'curl') throw new Error('Der Befehl muss mit „curl“ beginnen.')
  const r = { method: '', url: '', headers: [], body: '', form: [] }
  let get = false
  for (let i = 1; i < a.length; i++) {
    const x = a[i], nx = () => a[++i]
    if (x === '-X' || x === '--request') r.method = nx().toUpperCase()
    else if (x === '-H' || x === '--header') { const h = nx(); const k = h.indexOf(':'); r.headers.push([h.slice(0, k).trim(), h.slice(k + 1).trim()]) }
    else if (/^(-d|--data|--data-raw|--data-binary|--data-ascii|--data-urlencode)$/.test(x)) r.body = r.body ? r.body + '&' + nx() : nx()
    else if (x === '--json') { r.body = nx(); r.headers.push(['Content-Type', 'application/json'], ['Accept', 'application/json']) }
    else if (x === '-u' || x === '--user') r.headers.push(['Authorization', 'Basic ' + btoa(nx())])
    else if (x === '-b' || x === '--cookie') r.headers.push(['Cookie', nx()])
    else if (x === '-A' || x === '--user-agent') r.headers.push(['User-Agent', nx()])
    else if (x === '-e' || x === '--referer') r.headers.push(['Referer', nx()])
    else if (x === '-F' || x === '--form') { const f = nx(); const k = f.indexOf('='); r.form.push([f.slice(0, k), f.slice(k + 1)]) }
    else if (x === '-G' || x === '--get') get = true
    else if (x === '--url') r.url = nx()
    else if (/^-(o|w|m|x|T|E|-output|-max-time|-proxy|-connect-timeout)$/.test(x)) i++
    else if (!x.startsWith('-')) r.url = x
  }
  if (get && r.body) { r.url += (r.url.includes('?') ? '&' : '?') + r.body; r.body = '' }
  if (!r.method) r.method = r.body || r.form.length ? 'POST' : 'GET'
  return r
}
const q1 = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`
const js = (s) => JSON.stringify(s)
function isJson(b) { try { JSON.parse(b); return true } catch { return false } }
export function toCode(r, lang) {
  const H = r.headers.filter(([k]) => k)
  const hObj = Object.fromEntries(H)
  const body = r.body
  const json = body && isJson(body) && /json/i.test(hObj['Content-Type'] || hObj['content-type'] || 'json')
  switch (lang) {
    case 'curl': return [`curl${r.method !== 'GET' ? ` -X ${r.method}` : ''} ${q1(r.url)}`, ...H.map(([k, v]) => `  -H ${q1(`${k}: ${v}`)}`), ...(r.form || []).map(([k, v]) => `  -F ${q1(`${k}=${v}`)}`), body ? `  --data-raw ${q1(body)}` : null].filter(Boolean).join(' \\\n')
    case 'fetch': return `const res = await fetch(${js(r.url)}, {\n  method: ${js(r.method)},${H.length ? `\n  headers: ${JSON.stringify(hObj, null, 2).replace(/\n/g, '\n  ')},` : ''}${body ? `\n  body: ${json ? `JSON.stringify(${JSON.stringify(JSON.parse(body), null, 2).replace(/\n/g, '\n  ')})` : js(body)},` : ''}\n})\nconst data = await res.${json || /json/.test(hObj.Accept || '') ? 'json' : 'text'}()\nconsole.log(res.status, data)`
    case 'axios': return `import axios from 'axios'\n\nconst { data, status } = await axios({\n  method: ${js(r.method.toLowerCase())},\n  url: ${js(r.url)},${H.length ? `\n  headers: ${JSON.stringify(hObj, null, 2).replace(/\n/g, '\n  ')},` : ''}${body ? `\n  data: ${json ? JSON.stringify(JSON.parse(body), null, 2).replace(/\n/g, '\n  ') : js(body)},` : ''}\n})\nconsole.log(status, data)`
    case 'httpie': {
      const parts = [`http ${r.method} ${q1(r.url)}`]
      H.forEach(([k, v]) => parts.push(q1(`${k}:${v}`)))
      if (json) Object.entries(JSON.parse(body)).forEach(([k, v]) => parts.push(typeof v === 'string' ? q1(`${k}=${v}`) : q1(`${k}:=${JSON.stringify(v)}`)))
      else if (body) return `echo ${q1(body)} | ${parts.join(' ')}`
      return parts.join(' \\\n  ')
    }
    case 'python': return `import requests\n\nres = requests.request(\n    ${js(r.method)},\n    ${js(r.url)},${H.length ? `\n    headers=${JSON.stringify(hObj, null, 4).replace(/\n/g, '\n    ')},` : ''}${body ? (json ? `\n    json=${JSON.stringify(JSON.parse(body), null, 4).replace(/\n/g, '\n    ').replace(/\btrue\b/g, 'True').replace(/\bfalse\b/g, 'False').replace(/\bnull\b/g, 'None')},` : `\n    data=${js(body)},`) : ''}\n)\nprint(res.status_code, res.text)`
    case 'go': return `package main\n\nimport (\n\t"fmt"\n\t"io"\n\t"net/http"${body ? '\n\t"strings"' : ''}\n)\n\nfunc main() {\n\treq, _ := http.NewRequest(${js(r.method)}, ${js(r.url)}, ${body ? `strings.NewReader(${js(body)})` : 'nil'})\n${H.map(([k, v]) => `\treq.Header.Set(${js(k)}, ${js(v)})`).join('\n')}\n\tres, err := http.DefaultClient.Do(req)\n\tif err != nil {\n\t\tpanic(err)\n\t}\n\tdefer res.Body.Close()\n\tb, _ := io.ReadAll(res.Body)\n\tfmt.Println(res.StatusCode, string(b))\n}`
    case 'php': return `<?php\n$ch = curl_init(${js(r.url)});\ncurl_setopt_array($ch, [\n    CURLOPT_CUSTOMREQUEST => ${js(r.method)},\n    CURLOPT_RETURNTRANSFER => true,${H.length ? `\n    CURLOPT_HTTPHEADER => [${H.map(([k, v]) => js(`${k}: ${v}`)).join(', ')}],` : ''}${body ? `\n    CURLOPT_POSTFIELDS => ${js(body)},` : ''}\n]);\n$response = curl_exec($ch);\necho curl_getinfo($ch, CURLINFO_HTTP_CODE), "\\n", $response;\ncurl_close($ch);`
    case 'node': return `const res = await fetch(${js(r.url)}, { method: ${js(r.method)}, headers: ${JSON.stringify(hObj)}${body ? `, body: ${js(body)}` : ''} })\nconsole.log(res.status, await res.text())`
    default: return ''
  }
}
const LANGS = [['curl', 'cURL'], ['fetch', 'fetch()'], ['axios', 'Axios'], ['httpie', 'HTTPie'], ['python', 'Python requests'], ['go', 'Go'], ['php', 'PHP cURL'], ['node', 'Node (kompakt)']]
const parseHeaders = (s) => s.split('\n').map((l) => { const i = l.indexOf(':'); return i > 0 ? [l.slice(0, i).trim(), l.slice(i + 1).trim()] : null }).filter(Boolean)
function RequestBuilder({ def }: any) {
  const [o, set] = useForm([
    { k: 'method', l: 'Methode', t: 'select', v: 'POST', o: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] },
    { k: 'url', l: 'URL', v: 'https://api.example.com/v1/items', w: 1 },
    { k: 'auth', l: 'Bearer-Token (optional)', t: 'password' },
    { k: 'lang', l: 'Ausgabe', t: 'select', v: def.lang, o: LANGS },
    { k: 'headers', l: 'Header (eine Zeile pro Header)', t: 'textarea', v: 'Content-Type: application/json\nAccept: application/json', w: 1, rows: 3 },
    { k: 'body', l: 'Body', t: 'textarea', v: '{\n  "name": "Yomi",\n  "lokal": true\n}', w: 1, rows: 4 },
  ], [def.slug])
  const r = { method: o.method, url: o.url, headers: [...parseHeaders(o.headers), ...(o.auth ? [['Authorization', `Bearer ${o.auth}`]] : [])], body: ['GET', 'HEAD'].includes(o.method) ? '' : o.body }
  return <><div className="box"><Form spec={[{ k: 'method', l: 'Methode', t: 'select', o: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] }, { k: 'url', l: 'URL', w: 1 }, { k: 'auth', l: 'Bearer-Token (optional)', t: 'password' }, { k: 'lang', l: 'Ausgabe', t: 'select', o: LANGS }, { k: 'headers', l: 'Header (eine Zeile pro Header)', t: 'textarea', w: 1, rows: 3 }, { k: 'body', l: 'Body', t: 'textarea', w: 1, rows: 4, if: (v) => !['GET', 'HEAD'].includes(v.method) }]} vals={o} set={set} /></div><Out text={toCode(r, o.lang)} /></>
}
function HttpClient() {
  const [o, set] = useForm([{ k: 'method', v: 'GET' }, { k: 'url', v: 'https://httpbin.org/get' }, { k: 'headers', v: 'Accept: application/json' }, { k: 'body', v: '' }])
  const [res, setRes] = useState<any>(null)
  const { busy, err, run } = useRun()
  const send = () => run(async () => {
    const t0 = performance.now()
    const r = await fetch(o.url, { method: o.method, headers: Object.fromEntries(parseHeaders(o.headers)), body: ['GET', 'HEAD'].includes(o.method) ? undefined : o.body || undefined }).catch((e) => { throw new Error(`Anfrage fehlgeschlagen: ${e.message}. Häufige Ursache: Der Server erlaubt keine Browser-Anfragen von fremden Seiten (CORS).`) })
    const txt = await r.text()
    let pretty = txt
    try { pretty = JSON.stringify(JSON.parse(txt), null, 2) } catch { /* kein JSON */ }
    setRes({ status: r.status, st: r.statusText, ms: performance.now() - t0, headers: [...r.headers], body: pretty, size: txt.length })
  })
  return (
    <>
      <div className="box">
        <div className="row" style={{ marginBottom: 10 }}>
          <select value={o.method} onChange={(e) => set('method', e.target.value)} style={{ width: 120 }}>{['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].map((m) => <option key={m}>{m}</option>)}</select>
          <input type="url" value={o.url} onChange={(e) => set('url', e.target.value)} style={{ flex: 1 }} aria-label="URL" />
          <RunBtn busy={busy} onClick={send}>Senden</RunBtn>
        </div>
        <div className="two"><label className="fld">Header<textarea value={o.headers} onChange={(e) => set('headers', e.target.value)} style={{ minHeight: 90 }} /></label><label className="fld">Body<textarea value={o.body} onChange={(e) => set('body', e.target.value)} style={{ minHeight: 90 }} /></label></div>
        <p className="note">Die Anfrage geht direkt von deinem Browser an den Server. Viele APIs blockieren das per CORS; dann hilft nur ein Server-seitiger Client.</p>
      </div>
      <Err e={err} />
      {res && <><KV items={[['Status', `${res.status} ${res.st}`, 1], ['Dauer', fmtN(res.ms, 0) + ' ms'], ['Größe', fmtBytes(res.size)]]} /><h3>Antwort</h3><Out text={res.body} /><h3>Header</h3><Table rows={res.headers} /></>}
    </>
  )
}
function CurlConverter() {
  const [s, setS] = useState(`curl -X POST 'https://api.example.com/v1/login' \\\n  -H 'Content-Type: application/json' \\\n  -H 'Authorization: Bearer abc123' \\\n  --data-raw '{"user":"yomi","remember":true}'`)
  const [lang, setLang] = useState('fetch')
  let out = '', err
  try { out = toCode(parseCurl(s), lang) } catch (e) { err = e }
  return (
    <>
      <textarea value={s} onChange={(e) => setS(e.target.value)} style={{ minHeight: 140 }} spellCheck={false} aria-label="cURL-Befehl" />
      <div className="chips" style={{ margin: '12px 0' }}>{LANGS.filter(([l]) => l !== 'curl').map(([l, n]) => <button key={l} className={`chip ${lang === l ? 'on' : ''}`} onClick={() => setLang(l)}>{n}</button>)}</div>
      <Err e={err} />{out && <Out text={out} />}
    </>
  )
}

/* ── Query string builder ── */
function QueryBuilder() {
  const [base, setBase] = useState('https://example.com/suche')
  const [rows, setRows] = useState([['q', 'Größe & Preis'], ['seite', '2'], ['', '']])
  const u = (() => { try { const x = new URL(base); rows.forEach(([k, v]) => k && x.searchParams.append(k, v)); return x.toString() } catch { return '?' + new URLSearchParams(rows.filter(([k]) => k)).toString() } })()
  const upd = (i, j, v) => { const n = rows.map((r) => [...r]); n[i][j] = v; if (i === n.length - 1 && v) n.push(['', '']); setRows(n) }
  return (
    <>
      <label className="fld" style={{ marginBottom: 12 }}>Basis-URL<input type="url" value={base} onChange={(e) => setBase(e.target.value)} /></label>
      <div style={{ display: 'grid', gap: 6, marginBottom: 14 }}>{rows.map(([k, v], i) => <div key={i} className="row" style={{ flexWrap: 'nowrap' }}><input aria-label="Schlüssel" type="text" placeholder="Schlüssel" value={k} onChange={(e) => upd(i, 0, e.target.value)} /><input aria-label="Wert" type="text" placeholder="Wert" value={v} onChange={(e) => upd(i, 1, e.target.value)} /><button className="btn sm ghost" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label="Zeile entfernen">✕</button></div>)}</div>
      <Out text={u} />
    </>
  )
}

/* ── gitignore ── */
const GI = {
  'Node.js': 'node_modules/\nnpm-debug.log*\nyarn-debug.log*\nyarn-error.log*\npnpm-debug.log*\n.npm\n.env\n.env.*\n!.env.example\ndist/\nbuild/\ncoverage/\n.cache/\n*.tsbuildinfo',
  'Next.js': '.next/\nout/\nnext-env.d.ts\n.vercel',
  'Vite': 'dist/\ndist-ssr/\n*.local\n.vite/',
  Python: '__pycache__/\n*.py[cod]\n*.so\n.venv/\nvenv/\nenv/\n.pytest_cache/\n.mypy_cache/\n.ruff_cache/\n*.egg-info/\ndist/\nbuild/\n.ipynb_checkpoints/\n.env',
  Go: '*.exe\n*.exe~\n*.dll\n*.so\n*.dylib\n*.test\n*.out\nvendor/\ngo.work',
  Rust: 'target/\n**/*.rs.bk\nCargo.lock # nur für Bibliotheken',
  Java: '*.class\n*.jar\n*.war\ntarget/\n.gradle/\nbuild/\n.mvn/wrapper/maven-wrapper.jar',
  'Swift/Xcode': 'xcuserdata/\nDerivedData/\n*.xcworkspace/xcuserdata/\n.build/\nPods/\n*.ipa\n*.dSYM.zip',
  Android: '*.apk\n*.aab\n.gradle/\nlocal.properties\n/build\ncaptures/\n.externalNativeBuild/\n.cxx/',
  'C/C++': '*.o\n*.obj\n*.a\n*.lib\n*.so\n*.dll\n*.exe\nbuild/\ncmake-build-*/\nCMakeFiles/\nCMakeCache.txt',
  PHP: 'vendor/\ncomposer.phar\n.phpunit.result.cache\n.env',
  Ruby: '*.gem\n.bundle/\nvendor/bundle\nlog/\ntmp/\ncoverage/',
  'Unity': '[Ll]ibrary/\n[Tt]emp/\n[Oo]bj/\n[Bb]uild/\n[Bb]uilds/\n[Ll]ogs/\n[Uu]ser[Ss]ettings/\n*.csproj\n*.sln',
  Terraform: '.terraform/\n*.tfstate\n*.tfstate.*\ncrash.log\n*.tfvars\n.terraform.lock.hcl',
  Docker: '.docker/\ndocker-compose.override.yml',
  macOS: '.DS_Store\n.AppleDouble\n.LSOverride\n._*\n.Spotlight-V100\n.Trashes',
  Windows: 'Thumbs.db\nehthumbs.db\nDesktop.ini\n$RECYCLE.BIN/\n*.lnk',
  Linux: '*~\n.fuse_hidden*\n.directory\n.Trash-*\n.nfs*',
  'VS Code': '.vscode/*\n!.vscode/settings.json\n!.vscode/tasks.json\n!.vscode/launch.json\n!.vscode/extensions.json\n*.code-workspace',
  JetBrains: '.idea/\n*.iml\n*.iws\nout/',
  Logs: 'logs/\n*.log',
}
function Gitignore() {
  const [sel, setSel] = useState(['Node.js', 'macOS', 'VS Code'])
  const out = sel.map((k) => `# ${k}\n${GI[k]}`).join('\n\n') + '\n'
  return (
    <>
      <div className="chips" style={{ marginBottom: 14 }}>{Object.keys(GI).map((k) => <button key={k} className={`chip ${sel.includes(k) ? 'on' : ''}`} onClick={() => setSel(sel.includes(k) ? sel.filter((x) => x !== k) : [...sel, k])}>{k}</button>)}</div>
      <Out text={out} name=".gitignore" />
    </>
  )
}

/* ── code to image ── */
const THEMES = {
  Dunkel: { bg: '#1e1e2a', fg: '#e4e4ef', c: { keyword: '#ff8f6b', string: '#a8e2a0', number: '#f5c97a', comment: '#7b7f95', title: '#82c7ff', built_in: '#e7a3ff', attr: '#f5c97a', literal: '#ff8f6b', params: '#e4e4ef', meta: '#7b7f95', type: '#82c7ff', variable: '#ffcf9e', property: '#82c7ff', tag: '#ff8f6b', name: '#ff8f6b', 'attr-name': '#f5c97a', regexp: '#a8e2a0', symbol: '#f5c97a' } },
  Hell: { bg: '#fbf9f4', fg: '#2a2721', c: { keyword: '#b93d0b', string: '#2f7a4b', number: '#9a5b00', comment: '#958d80', title: '#1f5fa8', built_in: '#7a3fa0', attr: '#9a5b00', literal: '#b93d0b', type: '#1f5fa8', variable: '#7a4b12', property: '#1f5fa8', tag: '#b93d0b', name: '#b93d0b', regexp: '#2f7a4b' } },
  Mitternacht: { bg: '#0b1020', fg: '#cfd8ff', c: { keyword: '#7aa2ff', string: '#9ef0c2', number: '#ffcb6b', comment: '#56608a', title: '#ffd580', built_in: '#89ddff', attr: '#ffcb6b', literal: '#ff7a93', type: '#89ddff', variable: '#cfd8ff', property: '#89ddff', tag: '#ff7a93', name: '#ff7a93' } },
}
function tokensFromHtml(html) {
  const d = document.createElement('div'); d.innerHTML = html
  const out = []
  const walk = (n, cls) => { for (const c of n.childNodes) { if (c.nodeType === 3) out.push([c.nodeValue, cls]); else walk(c, (c.className || '').replace('hljs-', '').split(' ')[0] || cls) } }
  walk(d, null)
  return out
}
function CodeToImage() {
  const [code, setCode] = useState("function gruss(name) {\n  // Begrüßt freundlich\n  const zeit = new Date().getHours()\n  return `Guten ${zeit < 12 ? 'Morgen' : 'Tag'}, ${name}!`\n}\n\nconsole.log(gruss('Yomi'))")
  const [o, set] = useForm([{ k: 'lang', v: 'auto' }, { k: 'theme', v: 'Dunkel' }, { k: 'bg', v: '#b93d0b' }, { k: 'bg2', v: '#f2a46e' }, { k: 'pad', v: 56 }, { k: 'fs', v: 18 }, { k: 'title', v: 'gruss.js' }, { k: 'win', v: true }, { k: 'nums', v: true }])
  const ref = useRef<any>(null)
  useEffect(() => {
    const th = THEMES[o.theme]
    const res = o.lang === 'auto' ? hljs.highlightAuto(code) : hljs.highlight(code, { language: o.lang })
    const toks = tokensFromHtml(res.value)
    const lines = [[]]
    toks.forEach(([t, c]) => t.split('\n').forEach((part, i) => { if (i) lines.push([]); if (part) lines[lines.length - 1].push([part, c]) }))
    const c = ref.current, x = c.getContext('2d')
    const fs = +o.fs, lh = fs * 1.55, font = `${fs}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`
    x.font = font
    const gut = o.nums ? x.measureText(String(lines.length)).width + 24 : 0
    const w = Math.max(420, ...lines.map((l) => x.measureText(l.map((p) => p[0]).join('')).width)) + 56 + gut
    const bar = o.win ? 44 : 0
    const h = lines.length * lh + 48 + bar
    const W = w + o.pad * 2, Hh = h + o.pad * 2, s = 2
    c.width = W * s; c.height = Hh * s
    x.scale(s, s)
    const g = x.createLinearGradient(0, 0, W, Hh); g.addColorStop(0, o.bg); g.addColorStop(1, o.bg2)
    x.fillStyle = g; x.fillRect(0, 0, W, Hh)
    x.save(); x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowBlur = 40; x.shadowOffsetY = 16
    x.fillStyle = th.bg; x.beginPath(); x.roundRect(o.pad, o.pad, w, h, 14); x.fill(); x.restore()
    if (o.win) {
      ;['#ff5f57', '#febc2e', '#28c840'].forEach((col, i) => { x.fillStyle = col; x.beginPath(); x.arc(o.pad + 22 + i * 20, o.pad + 22, 6, 0, 7); x.fill() })
      x.fillStyle = th.c.comment || '#888'; x.font = `13px system-ui`; x.textAlign = 'center'; x.fillText(o.title, o.pad + w / 2, o.pad + 27); x.textAlign = 'left'
    }
    x.font = font; x.textBaseline = 'middle'
    lines.forEach((l, i) => {
      const y = o.pad + bar + 24 + i * lh + lh / 2
      if (o.nums) { x.fillStyle = th.c.comment || '#777'; x.globalAlpha = 0.6; x.textAlign = 'right'; x.fillText(String(i + 1), o.pad + 18 + gut - 14, y); x.textAlign = 'left'; x.globalAlpha = 1 }
      let px = o.pad + 28 + gut
      for (const [t, cl] of l) { x.fillStyle = th.c[cl] || th.fg; x.fillText(t, px, y); px += x.measureText(t).width }
    })
  }, [code, o])
  return (
    <div className="two">
      <div>
        <textarea value={code} onChange={(e) => setCode(e.target.value)} style={{ minHeight: 230 }} spellCheck={false} aria-label="Code" />
        <Form spec={[{ k: 'lang', l: 'Sprache', t: 'select', o: [['auto', 'Automatisch'], ...hljs.listLanguages().sort().map((l) => [l, l])] }, { k: 'theme', l: 'Farbschema', t: 'select', o: Object.keys(THEMES) }, { k: 'bg', l: 'Hintergrund 1', t: 'color' }, { k: 'bg2', l: 'Hintergrund 2', t: 'color' }, { k: 'pad', l: 'Rand', t: 'range', min: 0, max: 140 }, { k: 'fs', l: 'Schriftgröße', t: 'range', min: 11, max: 32 }, { k: 'title', l: 'Dateiname' }, { k: 'win', l: 'Fensterrahmen', t: 'check' }, { k: 'nums', l: 'Zeilennummern', t: 'check' }]} vals={o} set={set} />
      </div>
      <div>
        <div className="row" style={{ marginBottom: 10 }}><button className="btn p" onClick={async () => download(await canvasBlob(ref.current), 'code.png')}>PNG herunterladen</button><button className="btn" onClick={async () => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': await canvasBlob(ref.current) })]) } catch { /* nicht unterstützt */ } }}>Bild kopieren</button></div>
        <canvas ref={ref} style={{ maxWidth: '100%', borderRadius: 8 }} />
      </div>
    </div>
  )
}

/* ── live unix time ── */
function UnixNow() {
  const [n, setN] = useState(Date.now())
  const [v, setV] = useState('')
  useEffect(() => { const t = setInterval(() => setN(Date.now()), 100); return () => clearInterval(t) }, [])
  const d = v ? (/^\d+$/.test(v.trim()) ? new Date(+v * (v.trim().length > 11 ? 1 : 1000)) : new Date(v)) : null
  return (
    <>
      <div className="box" style={{ textAlign: 'center' }}><div className="note">Aktuelle Unix-Zeit (Sekunden)</div><div className="big">{Math.floor(n / 1000)}</div><div className="note">{n} ms · {new Date(n).toISOString()}</div><div className="row" style={{ justifyContent: 'center', marginTop: 10 }}><CopyBtn text={String(Math.floor(n / 1000))} label="Sekunden kopieren" /><CopyBtn text={String(n)} label="Millisekunden kopieren" /></div></div>
      <label className="fld">Zeitstempel oder Datum umrechnen<input type="text" value={v} onChange={(e) => setV(e.target.value)} placeholder="z. B. 1767225600 oder 2026-12-24 18:00" /></label>
      {d && (isNaN(d) ? <div className="err">Unbekanntes Format.</div> : <div style={{ marginTop: 12 }}><KV items={[['Unix (s)', Math.floor(+d / 1000)], ['Unix (ms)', +d], ['ISO 8601', d.toISOString()], ['Lokal', d.toLocaleString('de-DE')]]} /></div>)}
    </>
  )
}

/* ── hex viewer ── */
function HexViewer() {
  const [buf, setBuf] = useState<any>(null)
  const [name, setName] = useState('')
  const [page, setPage] = useState(0)
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<any>(null)
  const PER = 16 * 64
  const hits = useMemo(() => {
    if (!buf || !q) return []
    const pat = /^([0-9a-f]{2}\s*)+$/i.test(q.trim()) && q.trim().includes(' ') ? [...q.trim().split(/\s+/).map((h) => parseInt(h, 16))] : [...utf8(q)]
    const r = []
    outer: for (let i = 0; i <= buf.length - pat.length && r.length < 1000; i++) { for (let j = 0; j < pat.length; j++) if (buf[i + j] !== pat[j]) continue outer; r.push(i) }
    return r
  }, [buf, q])
  if (!buf) return <Drop onFiles={async (f) => { setName(f[0].name); setBuf(new Uint8Array(await f[0].arrayBuffer())) }} />
  const pages = Math.ceil(buf.length / PER)
  const rows = []
  for (let o = page * PER; o < Math.min(buf.length, (page + 1) * PER); o += 16) {
    const b = buf.subarray(o, o + 16)
    rows.push(<tr key={o}><td style={{ color: 'var(--mute)' }}>{o.toString(16).padStart(8, '0')}</td><td>{[...b].map((x, i) => <span key={i} onClick={() => setSel(o + i)} style={{ cursor: 'pointer', background: sel === o + i ? 'var(--acc-soft)' : hits.some((h) => o + i >= h && o + i < h + Math.max(1, q.length)) ? '#f5b40066' : undefined, marginRight: i === 7 ? 10 : 4 }}>{x.toString(16).padStart(2, '0')}</span>)}</td><td>{[...b].map((x) => (x >= 32 && x < 127 ? String.fromCharCode(x) : '·')).join('')}</td></tr>)
  }
  const dv = sel != null ? new DataView(buf.buffer, sel) : null
  const safe = (f) => { try { return f() } catch { return '–' } }
  return (
    <>
      <div className="row" style={{ marginBottom: 10 }}>
        <b>{name}</b><span className="note">{fmtBytes(buf.length)}</span><span className="sp" />
        <input aria-label="Suche: Text oder Hex (4d 5a)" type="search" placeholder="Suche: Text oder Hex (4d 5a)" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 240 }} />{q && <span className="note">{hits.length} Treffer</span>}
        {hits.length > 0 && <button className="btn sm" onClick={() => { setPage(Math.floor(hits[0] / PER)); setSel(hits[0]) }}>Zum ersten</button>}
        <button className="btn sm" disabled={!page} onClick={() => setPage(page - 1)}>‹</button><span className="note">Seite {page + 1}/{pages}</span><button className="btn sm" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>›</button>
        <button className="btn sm" onClick={() => setBuf(null)}>Andere Datei</button>
      </div>
      <div className="scroll"><table className="t" style={{ fontFamily: 'var(--mono)', fontSize: 12.5 }}><tbody>{rows}</tbody></table></div>
      {dv && <div style={{ marginTop: 12 }}><KV items={[['Offset', `${sel} (0x${sel.toString(16)})`], ['Uint8', dv.getUint8(0)], ['Int8', dv.getInt8(0)], ['Uint16 LE', safe(() => dv.getUint16(0, true))], ['Uint32 LE', safe(() => dv.getUint32(0, true))], ['Int32 LE', safe(() => dv.getInt32(0, true))], ['Float32 LE', safe(() => dv.getFloat32(0, true))], ['Uint32 BE', safe(() => dv.getUint32(0))], ['Binär', dv.getUint8(0).toString(2).padStart(8, '0')]]} /></div>}
    </>
  )
}

/* ── TOTP ── */
function Totp() {
  const [s, setS] = useState('JBSWY3DPEHPK3PXP')
  const [o, set] = useForm([{ k: 'digits', v: 6 }, { k: 'period', v: 30 }, { k: 'alg', v: 'SHA-1' }])
  const [code, setCode] = useState(['', ''])
  const [now, setNow] = useState(Date.now())
  let secret = s.trim(), d = o, label = ''
  if (secret.startsWith('otpauth://')) { try { const u = new URL(secret); secret = u.searchParams.get('secret') || ''; label = decodeURIComponent(u.pathname.replace(/^\/+totp\//, '').replace(/^\/\//, '')); d = { digits: +(u.searchParams.get('digits') || 6), period: +(u.searchParams.get('period') || 30), alg: 'SHA-' + (u.searchParams.get('algorithm') || 'SHA1').replace(/\D/g, '') } } catch { /* ignorieren */ } }
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t) }, [])
  const slot = Math.floor(now / 1000 / d.period)
  useEffect(() => { let dead = false; if (!b32dec(secret).length) { setCode(['', '']); return } Promise.all([totp(secret, { ...d, time: now }), totp(secret, { ...d, time: now + d.period * 1000 })]).then((c) => !dead && setCode(c)).catch(() => setCode(['', ''])); return () => { dead = true } }, [secret, slot, d.digits, d.period, d.alg]) // eslint-disable-line
  const left = d.period - ((now / 1000) % d.period)
  return (
    <>
      <label className="fld" style={{ marginBottom: 12 }}>Geheimnis (Base32) oder otpauth://-Link<input type="text" value={s} onChange={(e) => setS(e.target.value)} style={{ fontFamily: 'var(--mono)' }} /></label>
      <Form spec={[{ k: 'digits', l: 'Stellen', t: 'select', o: [[6, '6'], [8, '8']] }, { k: 'period', l: 'Intervall (s)', t: 'number' }, { k: 'alg', l: 'Algorithmus', t: 'select', o: ['SHA-1', 'SHA-256', 'SHA-512'] }]} vals={o} set={(k, v) => set(k, k === 'alg' ? v : +v)} />
      <div className="box" style={{ textAlign: 'center' }}>
        {label && <div className="note">{label}</div>}
        <div className="big" style={{ letterSpacing: '0.12em' }}>{code[0] ? code[0].replace(/(\d{3})(?=\d)/g, '$1 ') : '– – –'}</div>
        <div style={{ height: 6, background: 'var(--panel2)', borderRadius: 9, overflow: 'hidden', margin: '12px auto', maxWidth: 320 }}><div style={{ height: '100%', width: `${(left / d.period) * 100}%`, background: left < 6 ? 'var(--warn)' : 'var(--acc)', transition: 'width .25s linear' }} /></div>
        <div className="note">Noch {Math.ceil(left)} s · danach: {code[1]}</div>
        <div className="row" style={{ justifyContent: 'center', marginTop: 8 }}><CopyBtn text={code[0]} label="Code kopieren" /><button className="btn sm" onClick={() => setS(b32enc(randBytes(20), false))}>Neues Geheimnis</button></div>
      </div>
      <p className="note">Das Geheimnis bleibt in diesem Tab und wird nicht gespeichert.</p>
    </>
  )
}

/* ── keys ── */
function KeyGen({ def }: any) {
  const [o, set] = useForm([{ k: 'type', v: def.type || 'ed25519' }, { k: 'bits', v: '3072' }, { k: 'comment', v: 'ich@rechner' }], [def.slug])
  const [k, setK] = useState<any>(null)
  const { busy, err, run } = useRun()
  const types = def.types || [['ed25519', 'Ed25519 (empfohlen)'], ['rsa', 'RSA'], ['P-256', 'ECDSA P-256'], ['P-384', 'ECDSA P-384'], ['P-521', 'ECDSA P-521']]
  const blk = (title, text, file) => text && <div style={{ marginBottom: 12 }}><div className="io-head">{title}<span className="sp" /><CopyBtn text={text} /><DlBtn data={text} name={file} type="text/plain" label="Speichern" /></div><div className="out">{text}</div></div>
  return (
    <>
      <Form spec={[{ k: 'type', l: 'Typ', t: 'select', o: types }, { k: 'bits', l: 'RSA-Länge', t: 'select', o: ['2048', '3072', '4096'], if: (v) => v.type.startsWith('rsa') }, { k: 'comment', l: 'Kommentar', if: () => def.ssh !== false }]} vals={o} set={set} />
      <div className="row" style={{ marginBottom: 14 }}><RunBtn busy={busy} onClick={() => run(async () => setK(await genKeyPair(o.type, o.bits, o.comment)))}>Schlüsselpaar erzeugen</RunBtn></div>
      <Err e={err} />
      {k && <>
        {k.fingerprint && <KV items={[['Fingerabdruck', k.fingerprint]]} />}<div style={{ height: 12 }} />
        {def.ssh !== false && blk('Öffentlicher SSH-Schlüssel (für authorized_keys / GitHub)', k.sshPub, `id_${o.type === 'rsa' ? 'rsa' : o.type === 'ed25519' ? 'ed25519' : 'ecdsa'}.pub`)}
        {def.ssh !== false && blk('Privater SSH-Schlüssel (geheim halten!)', k.sshPriv, `id_${o.type === 'rsa' ? 'rsa' : o.type === 'ed25519' ? 'ed25519' : 'ecdsa'}`)}
        {blk('Öffentlicher Schlüssel (PEM, SPKI)', k.publicPem, 'public.pem')}
        {blk('Privater Schlüssel (PEM, PKCS#8)', k.privatePem, 'private.pem')}
        {def.jwk !== false && blk('JWK (öffentlich)', JSON.stringify(k.jwkPub, null, 2), 'public.jwk.json')}
        {def.ssh !== false && <p className="note">Speichern unter ~/.ssh, dann: chmod 600 ~/.ssh/id_*; der .pub-Teil kommt zu GitHub unter Settings → SSH keys.</p>}
      </>}
    </>
  )
}

/* ── JWT generator ── */
function JwtGen() {
  const [o, set] = useForm([{ k: 'alg', v: 'HS256' }, { k: 'key', v: 'mein-geheimes-schluesselwort' }, { k: 'payload', v: JSON.stringify({ sub: '1234', name: 'Yomi', iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600 }, null, 2) }])
  const [tok, setTok] = useState('')
  const { busy, err, run } = useRun()
  return (
    <>
      <Form spec={[{ k: 'alg', l: 'Algorithmus', t: 'select', o: JWT_ALGS }, { k: 'key', l: o.alg.startsWith('HS') ? 'Secret' : 'Privater Schlüssel (PEM, PKCS#8)', t: o.alg.startsWith('HS') ? 'text' : 'textarea', w: 1, rows: 4 }, { k: 'payload', l: 'Payload (JSON)', t: 'textarea', w: 1, rows: 7 }]} vals={o} set={set} />
      <div className="row" style={{ marginBottom: 12 }}>
        <RunBtn busy={busy} onClick={() => run(async () => setTok(await jwtSign({ alg: o.alg, typ: 'JWT' }, JSON.parse(o.payload), o.key)))}>Token signieren</RunBtn>
        {!o.alg.startsWith('HS') && <button className="btn" onClick={() => run(async () => { const t = { RS: 'rsa', PS: 'rsa', ES: o.alg === 'ES384' ? 'P-384' : 'P-256', Ed: 'ed25519' }[o.alg.slice(0, 2)]; const alg = o.alg.startsWith('PS') ? { name: 'RSA-PSS', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' } : null; if (alg) { const kp = await crypto.subtle.generateKey(alg, true, ['sign', 'verify']); const pk = await crypto.subtle.exportKey('pkcs8', kp.privateKey); set('key', `-----BEGIN PRIVATE KEY-----\n${b64.enc(new Uint8Array(pk)).match(/.{1,64}/g).join('\n')}\n-----END PRIVATE KEY-----`) } else set('key', (await genKeyPair(t, 2048)).privatePem) })}>Testschlüssel erzeugen</button>}
        <button className="btn ghost" onClick={() => { const p = JSON.parse(o.payload); p.iat = Math.floor(Date.now() / 1000); p.exp = p.iat + 3600; set('payload', JSON.stringify(p, null, 2)) }}>iat/exp aktualisieren</button>
      </div>
      <Err e={err} />{tok && <Out text={tok} />}
    </>
  )
}

/* ── file hash ── */
function FileHash() {
  const [files, setFiles] = useState([])
  const [rows, setRows] = useState([])
  const [exp, setExp] = useState('')
  const { busy, err, run } = useRun()
  const go = (fs) => run(async () => {
    setFiles(fs)
    const out = []
    for (const f of fs) { const b = new Uint8Array(await f.arrayBuffer()); const h: Record<string, any> = {}; for (const a of ['MD5', 'SHA-1', 'SHA-256', 'SHA-384', 'SHA-512']) h[a] = hex(await digest(a, b)); h.CRC32 = crc32(b); out.push([f, h]) }
    setRows(out)
  })
  const e = exp.trim().toLowerCase()
  return (
    <>
      <Drop onFiles={go} multiple small={!!files.length} />
      <label className="fld" style={{ margin: '12px 0' }}>Erwarteter Hash zum Vergleichen (optional)<input type="text" value={exp} onChange={(x) => setExp(x.target.value)} style={{ fontFamily: 'var(--mono)' }} /></label>
      {busy && <div className="skel" style={{ height: 80 }} />}<Err e={err} />
      {rows.map(([f, h]) => <div key={f.name} className="box"><b>{f.name}</b> <span className="note">{fmtBytes(f.size)}</span>{e && <div className={Object.values(h).includes(e) ? 'ok' : 'err'} style={{ margin: '6px 0' }}>{Object.values(h).includes(e) ? `✓ Stimmt überein (${Object.keys(h).find((k) => h[k] === e)})` : '✗ Kein Hash stimmt überein'}</div>}<Table rows={Object.entries(h).map(([k, v]) => [k, <code key="c" style={{ wordBreak: 'break-all' }}>{v as string}</code>, <CopyBtn key="b" text={v} label="" />])} /></div>)}
    </>
  )
}

/* ── chmod ── */
function Chmod() {
  const [bits, setBits] = useState([true, true, false, true, false, true, true, false, true])
  const [oct, setOct] = useState('')
  const val = [0, 3, 6].map((i) => (bits[i] ? 4 : 0) + (bits[i + 1] ? 2 : 0) + (bits[i + 2] ? 1 : 0)).join('')
  const sym = bits.map((b, i) => (b ? 'rwx'[i % 3] : '-')).join('')
  const setFromOct = (s) => { setOct(s); if (/^[0-7]{3}$/.test(s)) setBits([...s].flatMap((d) => [!!(d & 4), !!(d & 2), !!(d & 1)])) }
  return (
    <>
      <Table head={['', 'Lesen (r)', 'Schreiben (w)', 'Ausführen (x)']} rows={['Besitzer', 'Gruppe', 'Andere'].map((n, r) => [n, ...[0, 1, 2].map((c) => <input key={c} type="checkbox" checked={bits[r * 3 + c]} onChange={(e) => { const b = [...bits]; b[r * 3 + c] = e.target.checked; setBits(b); setOct('') }} aria-label={`${n} ${'rwx'[c]}`} />)])} />
      <div style={{ height: 12 }} />
      <KV items={[['Oktal', val, 1], ['Symbolisch', '-' + sym], ['Befehl', `chmod ${val} datei`], ['umask dazu', (0o777 - parseInt(val, 8)).toString(8).padStart(3, '0')]]} />
      <label className="fld" style={{ marginTop: 12, maxWidth: 240 }}>Oktalwert eingeben<input type="text" value={oct} onChange={(e) => setFromOct(e.target.value)} placeholder="z. B. 644" /></label>
      <div className="chips" style={{ marginTop: 10 }}>{['644', '600', '755', '700', '664', '775', '777', '400'].map((p) => <button key={p} className="chip" onClick={() => setFromOct(p)}>{p}</button>)}</div>
    </>
  )
}

export default [
  T('url-parser', 'URL zerlegen', 'Eine URL in Protokoll, Host, Pfad, Query und Fragment aufteilen.', (t) => { const u = new URL(t.trim()); return { kv: [['Protokoll', u.protocol], ['Host', u.hostname], ['Port', u.port || '(Standard)'], ['Pfad', u.pathname], ['Query', u.search || '–'], ['Fragment', u.hash || '–'], ['Origin', u.origin], ['Benutzer', u.username || '–']], table: { head: ['Parameter', 'Wert (dekodiert)'], rows: [...u.searchParams] } } }, { sample: 'https://nutzer@shop.example.com:8443/produkte/tee?farbe=grün&größe=L&seite=2#bewertungen' }),
  T('utm-cleaner', 'UTM entfernen', 'UTM-Kampagnenparameter aus Links löschen.', (t) => t.split('\n').map((l) => { try { const u = new URL(l.trim()); [...u.searchParams.keys()].filter((k) => /^utm_/i.test(k)).forEach((k) => u.searchParams.delete(k)); return u.toString().replace(/\?$/, '') } catch { return l } }).join('\n'), { sample: 'https://example.com/seite?id=7&utm_source=newsletter&utm_medium=email&utm_campaign=winter' }),
  { slug: 'query-string-builder', name: 'Query-String bauen', desc: 'Korrekt kodierte ?schlüssel=wert-Strings erstellen.', C: QueryBuilder },
  T('query-string-parser', 'Query-String lesen', 'Jeden Parameter einer URL dekodiert sehen.', (t) => { const s = t.trim(); const q = s.includes('?') ? s.slice(s.indexOf('?') + 1).split('#')[0] : s.replace(/^\?/, ''); const p = [...new URLSearchParams(q)]; return { kv: [['Parameter', p.length]], table: { head: ['Schlüssel', 'Wert'], rows: p }, text: JSON.stringify(Object.fromEntries(p), null, 2) } }, { sample: 'https://example.com/?q=gr%C3%BC%C3%9Fe+preis&tags=a&tags=b&leer=' }),
  C('utm-builder', 'UTM-Link-Builder', 'Kampagnen-URLs mit utm_source, medium und campaign.', [{ k: 'url', l: 'Ziel-URL', v: 'https://example.com/angebot', w: 1 }, { k: 'source', l: 'Quelle (utm_source)', v: 'newsletter' }, { k: 'medium', l: 'Medium (utm_medium)', v: 'email' }, { k: 'campaign', l: 'Kampagne (utm_campaign)', v: 'winter-2026' }, { k: 'term', l: 'Begriff (utm_term)' }, { k: 'content', l: 'Inhalt (utm_content)' }, { k: 'low', l: 'Werte kleinschreiben', t: 'check', v: true }], (o) => { const u = new URL(o.url); for (const k of ['source', 'medium', 'campaign', 'term', 'content']) if (o[k]) u.searchParams.set('utm_' + k, o.low ? o[k].toLowerCase().replace(/\s+/g, '-') : o[k]); return { text: u.toString() } }),
  { slug: 'http-client', name: 'HTTP-Client', desc: 'GET-, POST-, PUT-, PATCH- und DELETE-Anfragen aus dem Browser senden.', C: HttpClient },
  { slug: 'curl-converter', name: 'cURL umwandeln', desc: 'cURL-Befehl in fetch, Axios, Python, Go oder PHP übersetzen.', C: CurlConverter },
  { slug: 'curl-generator', name: 'cURL-Generator', desc: 'cURL-Befehl aus einem Formular bauen.', C: RequestBuilder, lang: 'curl' },
  { slug: 'fetch-generator', name: 'fetch()-Generator', desc: 'JavaScript-fetch-Code für jede Anfrage.', C: RequestBuilder, lang: 'fetch' },
  { slug: 'axios-generator', name: 'Axios-Generator', desc: 'Axios-Code für jede Anfrage.', C: RequestBuilder, lang: 'axios' },
  { slug: 'httpie-generator', name: 'HTTPie-Generator', desc: 'HTTPie-Befehle für jede Anfrage.', C: RequestBuilder, lang: 'httpie' },
  { slug: 'http-headers-reference', name: 'HTTP-Header', desc: 'Was jeder gängige Anfrage- und Antwort-Header tut.', C: RefTable, head: ['Header', 'Richtung', 'Zweck'], rows: HEADERS, groupCol: 1, codeCol: 0 },
  { slug: 'git-commands', name: 'Git-Befehle', desc: 'Alltägliche Git-Befehle, mit Rezepten zum Rückgängigmachen.', C: RefTable, head: ['Bereich', 'Befehl', 'Wofür'], rows: GIT, groupCol: 0, codeCol: 1, copyCol: 1 },
  { slug: 'ascii-table', name: 'ASCII-Tabelle', desc: 'Alle 128 ASCII-Zeichen mit Dezimal, Hex, Oktal und Binär.', C: RefTable, head: ['Dez', 'Hex', 'Okt', 'Binär', 'Zeichen', 'Beschreibung'], rows: Array.from({ length: 128 }, (_, i) => [String(i), i.toString(16).toUpperCase().padStart(2, '0'), i.toString(8).padStart(3, '0'), i.toString(2).padStart(7, '0'), i < 32 || i === 127 ? '' : i === 32 ? '␠' : String.fromCharCode(i), i < 32 ? 'NUL SOH STX ETX EOT ENQ ACK BEL BS TAB LF VT FF CR SO SI DLE DC1 DC2 DC3 DC4 NAK SYN ETB CAN EM SUB ESC FS GS RS US'.split(' ')[i] : i === 127 ? 'DEL' : i === 32 ? 'Leerzeichen' : /\d/.test(String.fromCharCode(i)) ? 'Ziffer' : /[a-z]/i.test(String.fromCharCode(i)) ? 'Buchstabe' : 'Zeichen']) },
  { slug: 'gitignore-generator', name: '.gitignore-Generator', desc: 'Vorlagen für Node, Python, Go, Rust, Next.js und mehr kombinieren.', C: Gitignore },
  C('conventional-commit', 'Conventional Commit', 'Saubere Commit-Nachrichten mit Typ, Bereich und Beschreibung.', [{ k: 'type', l: 'Typ', t: 'select', v: 'feat', o: [['feat', 'feat: neue Funktion'], ['fix', 'fix: Fehlerbehebung'], ['docs', 'docs: Dokumentation'], ['style', 'style: Formatierung'], ['refactor', 'refactor: Umbau'], ['perf', 'perf: Leistung'], ['test', 'test: Tests'], ['build', 'build: Build'], ['ci', 'ci: CI'], ['chore', 'chore: Wartung'], ['revert', 'revert: Rücknahme']] }, { k: 'scope', l: 'Bereich (optional)', v: 'pdf' }, { k: 'desc', l: 'Kurzbeschreibung', v: 'Seiten per Drag-and-drop sortieren', w: 1 }, { k: 'body', l: 'Ausführliche Beschreibung', t: 'textarea', w: 1 }, { k: 'brk', l: 'Breaking Change', t: 'check' }, { k: 'brkd', l: 'Was bricht?', if: (o) => o.brk, w: 1 }, { k: 'issue', l: 'Issue (z. B. #42)' }], (o) => { const head = `${o.type}${o.scope ? `(${o.scope})` : ''}${o.brk ? '!' : ''}: ${o.desc}`; const msg = [head, o.body, o.brk ? `BREAKING CHANGE: ${o.brkd || o.desc}` : '', o.issue ? `Refs: ${o.issue}` : ''].filter(Boolean).join('\n\n'); return { kv: [['Kopfzeile', `${head.length} Zeichen${head.length > 72 ? ' (zu lang, max. 72)' : ''}`]], text: msg } }),
  C('git-branch-name', 'Git-Branch-Namen', 'Saubere Branch-Namen aus Ticket und Beschreibung.', [{ k: 'type', l: 'Präfix', t: 'select', v: 'feature', o: ['feature', 'fix', 'bugfix', 'hotfix', 'chore', 'docs', 'refactor', 'release', '(keins)'] }, { k: 'ticket', l: 'Ticket', v: 'YOMI-142' }, { k: 'desc', l: 'Beschreibung', v: 'PDF-Seiten per Drag & Drop sortieren', w: 1 }, { k: 'max', l: 'Max. Länge', t: 'number', v: 60 }], (o) => { const p = [o.type !== '(keins)' && o.type, [o.ticket && o.ticket.toUpperCase(), slugify(o.desc)].filter(Boolean).join('-')].filter(Boolean).join('/'); const b = p.slice(0, o.max).replace(/[-/]+$/, ''); return { text: b, kv: [['Befehl', `git switch -c ${b}`]] } }),
  C('semver-calculator', 'SemVer-Rechner', 'Versionen vergleichen, hochzählen und npm-Bereiche prüfen.', [{ k: 'a', l: 'Version', v: '1.4.2' }, { k: 'b', l: 'Vergleichen mit', v: '1.10.0' }, { k: 'range', l: 'npm-Bereich prüfen', v: '^1.2.0 || >=2.0.0-beta' }, { k: 'pre', l: 'Pre-Release-Kennung', v: 'beta' }], (o) => { const c = semverCmp(o.a, o.b); return [['Vergleich', `${o.a} ${c > 0 ? '>' : c < 0 ? '<' : '='} ${o.b}`, 1], [`Passt ${o.a} zu „${o.range}“?`, satisfies(o.a, o.range) ? '✓ ja' : '✗ nein'], [`Passt ${o.b}?`, satisfies(o.b, o.range) ? '✓ ja' : '✗ nein'], ['Nächste Major', semverBump(o.a, 'major')], ['Nächste Minor', semverBump(o.a, 'minor')], ['Nächster Patch', semverBump(o.a, 'patch')], ['Nächstes Pre-Release', semverBump(o.a, 'prerelease', o.pre)]] }),
  T('semver-parser', 'SemVer zerlegen', 'Major, Minor, Patch, Pre-Release und Build-Teile.', (t) => { const v = semver(t); return [['Major', v.major], ['Minor', v.minor], ['Patch', v.patch], ['Pre-Release', v.pre.join('.') || '–'], ['Build', v.build || '–'], ['Stabil', v.pre.length || v.major === 0 ? 'nein' : 'ja']] }, { sample: '2.0.0-rc.1+build.5' }),
  T('github-url-parser', 'GitHub-URL zerlegen', 'Besitzer, Repo, Branch und Pfad, dazu Raw-, Clone- und ZIP-Links.', (t) => {
    const s = t.trim().replace(/^git@github\.com:/, 'https://github.com/').replace(/\.git$/, '')
    const u = new URL(s.startsWith('http') ? s : 'https://' + s)
    const p = u.pathname.split('/').filter(Boolean)
    let [owner, repo, kind, branch, ...rest] = p
    if (u.hostname === 'raw.githubusercontent.com') { [owner, repo, branch, ...rest] = p; kind = 'blob' }
    if (!owner || !repo) throw new Error('Keine GitHub-Repository-URL erkannt.')
    branch = branch || 'main'
    const path = rest.join('/')
    return { table: { rows: [['Besitzer', owner], ['Repository', repo], ['Typ', kind || 'Repository'], ['Branch / Ref', branch], ['Pfad', path || '–'], ['Repo-URL', `https://github.com/${owner}/${repo}`], ['Clone (HTTPS)', `https://github.com/${owner}/${repo}.git`], ['Clone (SSH)', `git@github.com:${owner}/${repo}.git`], ['ZIP', `https://github.com/${owner}/${repo}/archive/refs/heads/${branch}.zip`], path && ['Raw-Datei', `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${path}`], ['API', `https://api.github.com/repos/${owner}/${repo}`]].filter(Boolean).map(([k, v]) => [k, v, <CopyBtn key="c" text={v} label="" />]) } }
  }, { sample: 'https://github.com/vitejs/vite/blob/main/packages/vite/package.json' }),
  T('sql-insert-generator', 'SQL-INSERT-Generator', 'Stapel-INSERTs für PostgreSQL, MySQL, SQLite und SQL Server.', (t, o) => { const s = t.trim(); const rows = s.startsWith('[') || s.startsWith('{') ? [].concat(JSON.parse(s)) : parseCSV(s, { header: true }).rows; return toSQL(rows, o.table, { dialect: o.d, create: o.create, batch: +o.batch }) }, { opts: [{ k: 'table', l: 'Tabelle', v: 'kunden' }, { k: 'd', l: 'Dialekt', t: 'select', v: 'postgres', o: [['postgres', 'PostgreSQL'], ['mysql', 'MySQL'], ['sqlite', 'SQLite'], ['mssql', 'SQL Server']] }, { k: 'batch', l: 'Zeilen pro INSERT', t: 'number', v: 100 }, { k: 'create', l: 'CREATE TABLE erzeugen', t: 'check', v: true }], sample: 'id,name,stadt,umsatz\n1,Anna,Köln,1200.50\n2,Ben,Bonn,980\n3,"O\'Neil, Clara",Wien,', inLabel: 'CSV oder JSON-Array', outName: 'insert.sql' }),
  T('sql-in-clause', 'SQL-IN-Liste', 'Eine Liste von Werten in IN (…) verwandeln.', (t, o) => { let v = t.split(o.sep === 'line' ? /\r?\n/ : /[,;\s\n]+/).map((x) => x.trim()).filter(Boolean); if (o.u) v = [...new Set(v)]; const num = o.q === 'auto' ? v.every((x) => /^-?\d+(\.\d+)?$/.test(x)) : o.q === 'none'; return `${o.col ? o.col + ' ' : ''}IN (${v.map((x) => (num ? x : `'${x.replace(/'/g, "''")}'`)).join(', ')})` }, { opts: [{ k: 'col', l: 'Spalte (optional)', v: 'id' }, { k: 'q', l: 'Anführungszeichen', t: 'select', v: 'auto', o: [['auto', 'Automatisch'], ['quote', 'Immer'], ['none', 'Nie']] }, { k: 'sep', l: 'Trennung', t: 'select', v: 'any', o: [['any', 'Komma, Leerzeichen, Zeilen'], ['line', 'Nur Zeilen']] }, { k: 'u', l: 'Duplikate entfernen', t: 'check', v: true }], sample: '101\n102\n103\n101' }),
  { slug: 'mock-json', name: 'Test-JSON erzeugen', desc: 'Synthetische JSON-Datensätze aus einem Schema.', kind: 'calc', f: [{ k: 'preset', l: 'Vorlage', t: 'select', v: 'Nutzer', o: Object.keys(PRESETS) }, { k: 'n', l: 'Anzahl', t: 'number', v: 10, min: 1, max: 10000 }, { k: 'schema', l: 'Schema (Feld:Typ, eine Zeile pro Feld; leer = Vorlage)', t: 'textarea', w: 1, rows: 6, hint: 'Typen: ' + TYPES.join(', ') }], fn: (o) => ({ text: JSON.stringify(generate(parseSchema(o.schema || PRESETS[o.preset]), Math.min(10000, o.n)), null, 2), name: 'daten.json' }) },
  { slug: 'jwt-generator', name: 'JWT-Generator', desc: 'JWTs mit HS256, RS256, PS256, ES256 oder EdDSA signieren.', C: JwtGen },
  C('subnet-calculator', 'Subnetz-Rechner', 'Netz, Broadcast, Host-Bereich und Maske für jede IPv4.', [{ k: 'c', l: 'IP/Präfix', v: '192.168.10.37/26', w: 1 }], (o) => { const r = cidr(o.c); const m = ip4s(r.mask); const hosts = r.bits >= 31 ? r.size : r.size - 2; return [['Netzadresse', `${ip4s(r.net)}/${r.bits}`, 1], ['Subnetzmaske', m], ['Wildcard', ip4s(~r.mask >>> 0)], ['Broadcast', ip4s(r.bc)], ['Erster Host', ip4s(r.bits >= 31 ? r.net : r.net + 1)], ['Letzter Host', ip4s(r.bits >= 31 ? r.bc : r.bc - 1)], ['Nutzbare Hosts', fmtN(hosts, 0)], ['Adressen gesamt', fmtN(r.size, 0)], ['Typ', ipClass(r.ip)], ['Maske binär', m.split('.').map((x) => (+x).toString(2).padStart(8, '0')).join('.')]] }),
  C('cidr-splitter', 'Subnetz aufteilen', 'Ein Netz in gleich große kleinere Subnetze teilen.', [{ k: 'c', l: 'Netz', v: '10.0.0.0/22' }, { k: 'p', l: 'Neues Präfix', t: 'number', v: 24, min: 1, max: 32 }], (o) => { const r = cidr(o.c); if (o.p < r.bits) throw new Error('Das neue Präfix muss größer oder gleich dem alten sein.'); const n = 2 ** (o.p - r.bits); if (n > 4096) throw new Error(`Das wären ${n} Subnetze. Bitte ein kleineres Präfix wählen.`); const sz = 2 ** (32 - o.p); return { kv: [['Subnetze', n], ['Adressen je Subnetz', sz]], table: { head: ['#', 'Subnetz', 'Erster Host', 'Letzter Host', 'Broadcast'], rows: Array.from({ length: n }, (_, i) => { const net = r.net + i * sz; return [i + 1, `${ip4s(net)}/${o.p}`, ip4s(o.p >= 31 ? net : net + 1), ip4s(o.p >= 31 ? net + sz - 1 : net + sz - 2), ip4s(net + sz - 1)] }) } } }),
  C('ip-range-to-cidr', 'IP-Bereich zu CIDR', 'Die kleinste Menge an CIDR-Blöcken für einen Bereich.', [{ k: 'a', l: 'Start-IP', v: '192.168.1.5' }, { k: 'b', l: 'End-IP', v: '192.168.1.130' }], (o) => { const r = rangeToCidrs(o.a, o.b); return { kv: [['Blöcke', r.length], ['Adressen', fmtN(Math.abs(ip4(o.b) - ip4(o.a)) + 1, 0)]], text: r.join('\n') } }),
  C('ipv6-calculator', 'IPv6-Rechner', 'IPv6-Adressen und Präfixe kürzen, ausschreiben und analysieren.', [{ k: 'a', l: 'IPv6-Adresse/Präfix', v: '2001:db8:0:0:8a2e:0:370:7334/64', w: 1 }], (o) => { const [addr, pre = '128'] = o.a.split('/'); const w = ip6parse(addr); const p = +pre; const net = w.map((x, i) => { const b = Math.max(0, Math.min(16, p - i * 16)); return x & (b === 0 ? 0 : (0xffff << (16 - b)) & 0xffff) }); const type = w[0] === 0 && w.slice(1, 7).every((x) => !x) && w[7] === 1 ? 'Loopback' : (w[0] & 0xffc0) === 0xfe80 ? 'Link-local' : (w[0] & 0xfe00) === 0xfc00 ? 'Unique local (privat)' : (w[0] & 0xff00) === 0xff00 ? 'Multicast' : w[0] === 0x2001 && w[1] === 0xdb8 ? 'Dokumentation' : w.slice(0, 5).every((x) => !x) && w[5] === 0xffff ? 'IPv4-gemappt' : (w[0] & 0xe000) === 0x2000 ? 'Global Unicast' : 'Andere'; return [['Gekürzt', ip6short(w), 1], ['Ausgeschrieben', ip6full(w)], ['Präfix', `/${p}`], ['Netz', `${ip6short(net)}/${p}`], ['Typ', type], ['Adressen im Netz', p >= 128 ? '1' : `2^${128 - p}`], ['Reverse-DNS', ip6full(w).replace(/:/g, '').split('').reverse().join('.') + '.ip6.arpa']] }),
  C('ip-converter', 'IP-Adresse umrechnen', 'IPv4 als Ganzzahl, Hex, Binär und IPv4-gemappte IPv6.', [{ k: 'a', l: 'IPv4-Adresse oder Ganzzahl', v: '192.168.1.1' }], (o) => { const s = String(o.a).trim(); const n = /^\d+$/.test(s) ? +s >>> 0 : /^0x/i.test(s) ? parseInt(s, 16) >>> 0 : ip4(s); return [['IPv4', ip4s(n), 1], ['Ganzzahl', n], ['Hex', '0x' + n.toString(16).toUpperCase().padStart(8, '0')], ['Binär', ip4s(n).split('.').map((x) => (+x).toString(2).padStart(8, '0')).join('.')], ['Oktal (gepunktet)', ip4s(n).split('.').map((x) => '0' + (+x).toString(8)).join('.')], ['IPv6 (gemappt)', `::ffff:${ip4s(n)}`], ['IPv6 (hex)', `::ffff:${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`], ['Typ', ipClass(n)], ['Reverse-DNS', ip4s(n).split('.').reverse().join('.') + '.in-addr.arpa']] }),
  { slug: 'chmod-calculator', name: 'chmod-Rechner', desc: 'Unix-Rechte als Häkchen, Oktal, symbolisch und umask.', C: Chmod },
  { slug: 'code-to-image', name: 'Code als Bild', desc: 'Schön hervorgehobene Code-Screenshots für Folien und Beiträge.', C: CodeToImage },
  { slug: 'unix-timestamp', name: 'Unix-Zeitstempel', desc: 'Aktuelle Epoch-Zeit und Umrechnungen.', C: UnixNow },
  C('clamp-generator', 'CSS-clamp()-Generator', 'Fließende Schriftgrößen und Abstände zwischen zwei Viewport-Breiten.', [{ k: 'min', l: 'Min. Größe (px)', t: 'number', v: 18 }, { k: 'max', l: 'Max. Größe (px)', t: 'number', v: 40 }, { k: 'vmin', l: 'Ab Viewport (px)', t: 'number', v: 375 }, { k: 'vmax', l: 'Bis Viewport (px)', t: 'number', v: 1280 }, { k: 'root', l: 'Root-Schriftgröße (px)', t: 'number', v: 16 }, { k: 'u', l: 'Einheit', t: 'radio', v: 'rem', o: ['rem', 'px'] }], (o) => { const slope = (o.max - o.min) / (o.vmax - o.vmin); const yi = o.min - slope * o.vmin; const f = (px) => (o.u === 'rem' ? `${+(px / o.root).toFixed(4)}rem` : `${+px.toFixed(2)}px`); const css = `clamp(${f(o.min)}, ${f(yi)} + ${+(slope * 100).toFixed(4)}vw, ${f(o.max)})`; return { text: `font-size: ${css};`, node: <div style={{ fontSize: css, fontWeight: 650, lineHeight: 1.1 }}>Diese Zeile wächst mit dem Fenster.</div> } }),
  { slug: 'hex-viewer', name: 'Hex-Viewer', desc: 'Rohe Bytes jeder Datei in Hex und ASCII, mit Suche und Inspektor.', C: HexViewer },
  C('px-to-rem', 'px ⇄ rem/em', 'Pixel in rem und em umrechnen und zurück.', [{ k: 'v', l: 'Wert', t: 'number', v: 24 }, { k: 'u', l: 'Einheit', t: 'radio', v: 'px', o: ['px', 'rem', 'em', 'pt'] }, { k: 'root', l: 'Root-Schriftgröße (px)', t: 'number', v: 16 }, { k: 'parent', l: 'Eltern-Schriftgröße für em (px)', t: 'number', v: 16 }], (o) => { const px = o.u === 'px' ? o.v : o.u === 'rem' ? o.v * o.root : o.u === 'em' ? o.v * o.parent : (o.v * 96) / 72; return { kv: [['px', +px.toFixed(3)], ['rem', +(px / o.root).toFixed(4)], ['em', +(px / o.parent).toFixed(4)], ['pt', +((px * 72) / 96).toFixed(3)], ['%', +((px / o.parent) * 100).toFixed(2)]], table: { head: ['px', 'rem'], rows: [10, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 64].map((p) => [p, +(p / o.root).toFixed(4)]) } } }),
  C('viewport-calculator', 'Viewport-Einheiten', 'vw, vh, vmin und vmax in Pixel umrechnen.', [{ k: 'v', l: 'Wert', t: 'number', v: 50 }, { k: 'u', l: 'Einheit', t: 'radio', v: 'vw', o: ['vw', 'vh', 'vmin', 'vmax', 'px'] }, { k: 'w', l: 'Viewport-Breite', t: 'number', v: () => innerWidth }, { k: 'h', l: 'Viewport-Höhe', t: 'number', v: () => innerHeight }], (o) => { const mn = Math.min(o.w, o.h), mx = Math.max(o.w, o.h); const px = { vw: (o.v * o.w) / 100, vh: (o.v * o.h) / 100, vmin: (o.v * mn) / 100, vmax: (o.v * mx) / 100, px: o.v }[o.u]; return [['Pixel', +px.toFixed(2) + ' px', 1], ['vw', +((px / o.w) * 100).toFixed(3)], ['vh', +((px / o.h) * 100).toFixed(3)], ['vmin', +((px / mn) * 100).toFixed(3)], ['vmax', +((px / mx) * 100).toFixed(3)]] }),
  C('grid-calculator', '8px-Raster', 'Größen an ein 8-Punkt- (oder beliebiges) Raster anpassen.', [{ k: 'v', l: 'Werte (px, mit Komma)', v: '13, 22, 37, 50, 103', w: 1 }, { k: 'g', l: 'Raster (px)', t: 'number', v: 8 }], (o) => ({ table: { head: ['Wert', 'Abrunden', 'Nächster', 'Aufrunden'], rows: String(o.v).split(/[,;\s]+/).filter(Boolean).map(Number).map((v) => [v, Math.floor(v / o.g) * o.g, Math.round(v / o.g) * o.g, Math.ceil(v / o.g) * o.g]) }, node: <div className="chips">{Array.from({ length: 12 }, (_, i) => <span key={i} className="chip">{(i + 1) * o.g}px</span>)}</div> })),
  C('golden-ratio', 'Goldener Schnitt', 'Eine Größe nach φ teilen und eine goldene Typo-Skala bauen.', [{ k: 'v', l: 'Größe', t: 'number', v: 960 }, { k: 'base', l: 'Basis-Schriftgröße (px)', t: 'number', v: 16 }], (o) => { const p = (1 + Math.sqrt(5)) / 2; return { kv: [['φ', p.toFixed(6)], ['Größerer Teil', fmtN(o.v / p)], ['Kleinerer Teil', fmtN(o.v - o.v / p)], ['× φ', fmtN(o.v * p)], ['÷ φ', fmtN(o.v / p)]], table: { head: ['Stufe', 'px', 'rem'], rows: [-2, -1, 0, 1, 2, 3, 4].map((s) => { const px = o.base * p ** s; return [s, fmtN(px), +(px / 16).toFixed(3)] }) } } }),
  C('number-base-converter', 'Zahlensysteme', 'Binär, Oktal, Dezimal, Hex und jede Basis 2–36, beliebig groß.', [{ k: 'v', l: 'Zahl', v: '255' }, { k: 'from', l: 'Von Basis', t: 'number', v: 10, min: 2, max: 36 }, { k: 'to', l: 'Nach Basis', t: 'number', v: 36, min: 2, max: 36 }], (o) => {
    const s = String(o.v).trim().toLowerCase().replace(/^0[xbo]/, '').replace(/[_\s]/g, ''), neg = s.startsWith('-')
    const digits = neg ? s.slice(1) : s
    let n = 0n
    for (const c of digits) { const d = parseInt(c, 36); if (isNaN(d) || d >= o.from) throw new Error(`„${c}“ ist keine gültige Ziffer zur Basis ${o.from}.`); n = n * BigInt(o.from) + BigInt(d) }
    const f = (b) => (neg ? '-' : '') + n.toString(b)
    return [[`Basis ${o.to}`, f(o.to).toUpperCase(), 1], ['Binär (2)', f(2)], ['Oktal (8)', f(8)], ['Dezimal (10)', f(10)], ['Hex (16)', f(16).toUpperCase()], ['Base36', f(36)], ['Bits', n.toString(2).length]]
  }),
  C('random-string', 'Zufallstext-Generator', 'Zufällige Zeichenketten aus beliebigen Zeichensätzen.', [{ k: 'len', l: 'Länge', t: 'number', v: 24, min: 1, max: 4096 }, { k: 'n', l: 'Anzahl', t: 'number', v: 5, min: 1, max: 500 }, { k: 'up', l: 'Großbuchstaben', t: 'check', v: true }, { k: 'lo', l: 'Kleinbuchstaben', t: 'check', v: true }, { k: 'dg', l: 'Ziffern', t: 'check', v: true }, { k: 'sy', l: 'Sonderzeichen', t: 'check' }, { k: 'ex', l: 'Eigene Zeichen' }], (o) => { const A = [...new Set((o.up ? 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' : '') + (o.lo ? 'abcdefghijklmnopqrstuvwxyz' : '') + (o.dg ? '0123456789' : '') + (o.sy ? '!@#$%^&*()-_=+[]{};:,.?/' : '') + (o.ex || ''))].join(''); if (!A) throw new Error('Bitte mindestens einen Zeichensatz wählen.'); return { text: Array.from({ length: Math.min(500, o.n) }, () => randomFrom(A, Math.min(4096, o.len))).join('\n') } }, { regen: 1 }),
  C('secret-generator', 'Geheimschlüssel-Generator', '256-Bit-Schlüssel als Hex, Base64 oder Base64URL.', [{ k: 'bits', l: 'Länge', t: 'select', v: '256', o: [['128', '128 bit'], ['192', '192 bit'], ['256', '256 bit'], ['384', '384 bit'], ['512', '512 bit']] }], (o) => { const b = randBytes(+o.bits / 8); return { table: { rows: [['Hex', hex(b)], ['Base64', b64.enc(b)], ['Base64URL', b64.url(b)], ['.env-Zeile', `SECRET_KEY=${b64.url(b)}`]].map(([k, v]) => [k, <code key="c" style={{ wordBreak: 'break-all' }}>{v as string}</code>, <CopyBtn key="b" text={v} label="" />]) } } }, { regen: 1 }),
  { slug: 'file-hash', name: 'Datei-Prüfsumme', desc: 'SHA-256, SHA-512, SHA-1, MD5 und CRC32 jeder Datei, Downloads prüfen.', C: FileHash },
  { slug: 'totp-generator', name: '2FA-Codes (TOTP)', desc: 'Live-Authenticator-Codes aus einem Geheimnis oder otpauth-Link.', C: Totp },
  { slug: 'key-pair-generator', name: 'Schlüsselpaar-Generator', desc: 'Ed25519-, RSA- und ECDSA-Schlüssel als OpenSSH, PEM und JWK.', C: KeyGen },
  { slug: 'ssh-key-generator', name: 'SSH-Schlüssel-Generator', desc: 'id_ed25519- und id_rsa-Paare für ~/.ssh und GitHub.', C: KeyGen, types: [['ed25519', 'Ed25519 (empfohlen)'], ['rsa', 'RSA'], ['P-256', 'ECDSA P-256']], jwk: false },
  { slug: 'rsa-key-generator', name: 'RSA-Schlüssel-Generator', desc: 'RSA-Schlüssel mit 2048–4096 Bit als PEM (SPKI / PKCS#8).', C: KeyGen, type: 'rsa', types: [['rsa', 'RSA (Signatur)'], ['rsa-oaep', 'RSA-OAEP (Verschlüsselung)']], ssh: false },
  { slug: 'og-image-maker', name: 'Open-Graph-Bild', desc: 'Vorschaubilder (1200 × 630) für Websites und Blogs.', C: ImageMaker, preset: 'og' },
]
