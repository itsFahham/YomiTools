import { useMemo, useState } from 'react'
import * as yaml from 'js-yaml'
import { JSONPath } from 'jsonpath-plus'
import { ArrowUp, ArrowDown } from 'lucide-react'
import { Drop, KV, Table, Out, Tabs, Form, useForm, download, fmtN, fmtBytes, toast } from '../lib/ui.tsx'
import { parseCSV, parseRows, writeCSV, sniff, DELIMS, numVal } from '../lib/csv.ts'
import { profile, describe, nums, histogram, isEmpty, quantile, mean, sum } from '../lib/stats.ts'
import { Chart } from '../lib/Chart.tsx'
import { generate, parseSchema, PRESETS, TYPES, toCSV, toSQL, toTS } from '../lib/mock.ts'

const T = (slug, name, desc, fn, x: Record<string, any> = {}) => ({ slug, name, desc, kind: 'text', fn, ...x })
const C = (slug, name, desc, f, fn, x: Record<string, any> = {}) => ({ slug, name, desc, kind: 'calc', f, fn, ...x })

const SAMPLE_CSV = 'id,name,stadt,abteilung,umsatz,eintritt,aktiv\n1,Anna Becker,Köln,Vertrieb,48200,2019-03-01,ja\n2,Ben Schulz,Berlin,Technik,61500,2020-07-15,ja\n3,Clara Wolf,Hamburg,Vertrieb,39900,2021-01-10,nein\n4,David Klein,Berlin,Marketing,,2018-11-23,ja\n5,Eva Braun,München,Technik,72300,2017-05-02,ja\n6,Felix Neumann,Köln,Vertrieb,51800,2022-02-14,ja\n7,Greta Hoff,München,Marketing,44100,2020-09-30,nein\n3,Clara Wolf,Hamburg,Vertrieb,39900,2021-01-10,nein\n8,Hannes Roth,Berlin,Technik,128000,2016-04-11,ja\n9,Ida Lang,Hamburg,,46700,2023-06-01,ja'
const SAMPLE_JSON = '{\n  "projekt": "Yomi",\n  "version": 3,\n  "lokal": true,\n  "werkzeuge": [\n    { "name": "JSON Studio", "kategorie": "Daten", "beliebt": true },\n    { "name": "PDF zusammenfügen", "kategorie": "PDF", "beliebt": false }\n  ],\n  "autor": { "name": "Alex", "stadt": "Berlin", "tags": ["design", "code"] },\n  "notiz": null\n}'

/* ── JSON-Hilfen ── */
// Kleiner Parser nur zur Fehlersuche: liefert die Position des ersten Fehlers
function locateJsonError(s) {
  let i = 0
  const ws = () => { while (i < s.length && ' \t\n\r'.includes(s[i])) i++ }
  const fail = () => { throw i }
  const str = () => { i++; while (i < s.length && s[i] !== '"') { if (s[i] === '\\') i++; else if (s[i] < ' ') fail(); i++ } if (s[i] !== '"') fail(); i++ }
  const val = () => {
    ws()
    const c = s[i]
    if (c === '{') { i++; ws(); if (s[i] === '}') { i++; return } for (;;) { ws(); if (s[i] !== '"') fail(); str(); ws(); if (s[i] !== ':') fail(); i++; val(); ws(); if (s[i] === ',') { i++; continue } if (s[i] === '}') { i++; return } fail() } }
    if (c === '[') { i++; ws(); if (s[i] === ']') { i++; return } for (;;) { val(); ws(); if (s[i] === ',') { i++; continue } if (s[i] === ']') { i++; return } fail() } }
    if (c === '"') return str()
    const m = s.slice(i).match(/^(-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?|true|false|null)/)
    if (!m) fail()
    i += m[0].length
  }
  try { val(); ws(); if (i < s.length) fail(); return NaN } catch (p) { return typeof p === 'number' ? p : NaN }
}
export function parseJSON(s) {
  try { return JSON.parse(s) } catch (e) {
    let pos = +(e.message.match(/position (\d+)/) || [])[1]
    if (!isFinite(pos)) pos = locateJsonError(s)
    let line, col
    const lc = e.message.match(/line (\d+) column (\d+)/)
    if (lc) { line = +lc[1]; col = +lc[2] } else if (isFinite(pos)) { const pre = s.slice(0, pos).split('\n'); line = pre.length; col = pre[pre.length - 1].length + 1 }
    const err = new Error(line ? `Zeile ${line}, Spalte ${col}: ${e.message.replace(/^JSON\.parse: /, '')}` : e.message)
    Object.assign(err, { line, col })
    throw err
  }
}
const sortKeys = (v) => (Array.isArray(v) ? v.map(sortKeys) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort((a, b) => a.localeCompare(b)).map((k) => [k, sortKeys(v[k])])) : v)
export function flatten(v, sep = '.', arr = 'dot', prefix = '', out: Record<string, any> = {}) {
  if (v && typeof v === 'object' && (Array.isArray(v) ? v.length : Object.keys(v).length)) {
    for (const [k, x] of Object.entries(v)) {
      const key = Array.isArray(v) ? (arr === 'bracket' ? `${prefix}[${k}]` : prefix ? `${prefix}${sep}${k}` : k) : prefix ? `${prefix}${sep}${k}` : k
      flatten(x, sep, arr, key, out)
    }
  } else if (prefix) out[prefix] = v
  return out
}
export function unflatten(obj, sep = '.') {
  const root: Record<string, any> = {}
  for (const [path, v] of Object.entries(obj)) {
    const parts = path.replace(/\[(\d+)\]/g, `${sep}$1`).split(sep).filter((p) => p !== '')
    let cur = root
    parts.forEach((p, i) => {
      if (i === parts.length - 1) cur[p] = v
      else { if (cur[p] == null || typeof cur[p] !== 'object') cur[p] = /^\d+$/.test(parts[i + 1]) ? [] : {}; cur = cur[p] }
    })
  }
  const fix = (v) => (Array.isArray(v) ? v.map(fix) : v && typeof v === 'object' ? (Object.keys(v).length && Object.keys(v).every((k) => /^\d+$/.test(k)) ? Object.keys(v).sort((a, b) => +a - +b).map((k) => fix(v[k])) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fix(x)]))) : v)
  return fix(root)
}
function schemaOf(v, draft = true) {
  const s = (x) => {
    if (x === null) return { type: 'null' }
    if (Array.isArray(x)) {
      if (!x.length) return { type: 'array', items: {} }
      const items = x.map(s)
      if (items.every((i) => i.type === 'object')) {
        const keys = [...new Set(items.flatMap((i) => Object.keys(i.properties)))]
        const props = Object.fromEntries(keys.map((k) => { const sub = x.filter((o) => o && k in o).map((o) => s(o[k])); const types = [...new Set(sub.map((t) => t.type))]; return [k, types.length === 1 ? sub.find((t) => t.properties || t.items) || sub[0] : { type: types }] }))
        return { type: 'array', items: { type: 'object', properties: props, required: keys.filter((k) => x.every((o) => o && k in o)) } }
      }
      const types = [...new Set(items.map((i) => i.type))]
      return { type: 'array', items: types.length === 1 ? items[0] : { type: types } }
    }
    if (typeof x === 'object') return { type: 'object', properties: Object.fromEntries(Object.entries(x).map(([k, y]) => [k, s(y)])), required: Object.keys(x) }
    if (typeof x === 'number') return { type: Number.isInteger(x) ? 'integer' : 'number' }
    if (typeof x === 'boolean') return { type: 'boolean' }
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(x)) return { type: 'string', format: 'date-time' }
    if (/^\d{4}-\d{2}-\d{2}$/.test(x)) return { type: 'string', format: 'date' }
    if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x)) return { type: 'string', format: 'email' }
    if (/^https?:\/\//.test(x)) return { type: 'string', format: 'uri' }
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x)) return { type: 'string', format: 'uuid' }
    return { type: 'string' }
  }
  return { ...(draft ? { $schema: 'https://json-schema.org/draft/2020-12/schema' } : {}), ...s(v) }
}
function jsonDiff(a, b, path = '$', out = []) {
  const t = (x) => (x === null ? 'null' : Array.isArray(x) ? 'array' : typeof x)
  if (t(a) !== t(b)) { out.push(['geändert', path, JSON.stringify(a), JSON.stringify(b)]); return out }
  if (t(a) === 'object') {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const p = /^[A-Za-z_$][\w$]*$/.test(k) ? `${path}.${k}` : `${path}[${JSON.stringify(k)}]`
      if (!(k in b)) out.push(['entfernt', p, JSON.stringify(a[k]), ''])
      else if (!(k in a)) out.push(['hinzugefügt', p, '', JSON.stringify(b[k])])
      else jsonDiff(a[k], b[k], p, out)
    }
  } else if (t(a) === 'array') {
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      if (i >= b.length) out.push(['entfernt', `${path}[${i}]`, JSON.stringify(a[i]), ''])
      else if (i >= a.length) out.push(['hinzugefügt', `${path}[${i}]`, '', JSON.stringify(b[i])])
      else jsonDiff(a[i], b[i], `${path}[${i}]`, out)
    }
  } else if (a !== b) out.push(['geändert', path, JSON.stringify(a), JSON.stringify(b)])
  return out
}
const short = (s) => (s && s.length > 80 ? s.slice(0, 77) + '…' : s)

/* JSON-Baum */
function Node({ k, v, depth, open }: any) {
  const isObj = v && typeof v === 'object'
  const key = k != null ? <><span className="k">{typeof k === 'number' ? k : JSON.stringify(k)}</span>: </> : null
  if (!isObj) return <div className="leaf">{key}<span className={v === null ? 'z' : typeof v === 'string' ? 's' : typeof v === 'number' ? 'n' : 'b'}>{JSON.stringify(v)}</span></div>
  const arr = Array.isArray(v), ent = Object.entries(v)
  return (
    <details open={depth < open}>
      <summary>{key}{arr ? '[' : '{'}<span className="cnt"> {ent.length} {arr ? (ent.length === 1 ? 'Eintrag' : 'Einträge') : ent.length === 1 ? 'Schlüssel' : 'Schlüssel'} </span>{arr ? ']' : '}'}</summary>
      <div className="kids">{ent.slice(0, 2000).map(([kk, x]) => <Node key={kk} k={arr ? +kk : kk} v={x} depth={depth + 1} open={open} />)}{ent.length > 2000 && <div className="z">… {ent.length - 2000} weitere</div>}</div>
    </details>
  )
}
function JsonTree({ value, open = 2 }: any) { return <div className="jtree box"><Node v={value} depth={0} open={open} /></div> }

function useText(sample, accept = '.json,application/json') {
  const [s, setS] = useState(sample)
  const ui = (
    <>
      <div className="io-head">Eingabe<span className="sp" />{s && <span className="pill">{fmtBytes(new Blob([s]).size)}</span>}<label className="btn sm ghost" style={{ cursor: 'pointer' }}>Datei öffnen<input type="file" hidden accept={accept} onChange={async (e) => e.target.files[0] && setS(await e.target.files[0].text())} /></label></div>
      <textarea value={s} onChange={(e) => setS(e.target.value)} spellCheck={false} style={{ minHeight: 220 }} />
    </>
  )
  return [s, ui, setS]
}

function JsonViewer() {
  const [s, ui] = useText(SAMPLE_JSON)
  const [open, setOpen] = useState(2)
  let v, err
  try { v = parseJSON(s) } catch (e) { err = e }
  return (
    <div className="two">
      <div>{ui}</div>
      <div>
        <div className="io-head">Baumansicht<span className="sp" /><button className="btn sm ghost" onClick={() => setOpen(99)}>Alle öffnen</button><button className="btn sm ghost" onClick={() => setOpen(1)}>Einklappen</button></div>
        {err ? <div className="err">{err.message}</div> : <JsonTree key={open} value={v} open={open} />}
      </div>
    </div>
  )
}

function JsonStudio() {
  const [s, ui, setS] = useText(SAMPLE_JSON)
  const [tab, setTab] = useState('format')
  const [indent, setIndent] = useState('2')
  const [path, setPath] = useState('$.werkzeuge[*].name')
  const [conv, setConv] = useState('yaml')
  let v, err
  try { v = parseJSON(s) } catch (e) { err = e }
  const ind = indent === 'tab' ? '\t' : +indent
  let body
  if (err) body = <div className="err">{err.message}</div>
  else if (tab === 'format') body = <><div className="row" style={{ marginBottom: 10 }}><select value={indent} onChange={(e) => setIndent(e.target.value)} style={{ width: 'auto' }}><option value="2">2 Leerzeichen</option><option value="4">4 Leerzeichen</option><option value="tab">Tabs</option><option value="0">Minifiziert</option></select><button className="btn sm" onClick={() => setS(JSON.stringify(v, null, ind || undefined))}>In Eingabe übernehmen</button><button className="btn sm" onClick={() => setS(JSON.stringify(sortKeys(v), null, ind || undefined))}>Schlüssel sortieren</button></div><Out text={JSON.stringify(v, null, ind || undefined)} name="daten.json" /></>
  else if (tab === 'tree') body = <JsonTree value={v} />
  else if (tab === 'query') { let r, qe; try { r = JSONPath({ path, json: v, wrap: true }) } catch (e) { qe = e.message } body = <><input type="text" value={path} onChange={(e) => setPath(e.target.value)} style={{ marginBottom: 10, fontFamily: 'var(--mono)' }} />{qe ? <div className="err">{qe}</div> : <><KV items={[['Treffer', r.length, 1]]} /><div style={{ height: 10 }} /><Out text={JSON.stringify(r, null, 2)} name="treffer.json" /></>}</> }
  else {
    const rows = Array.isArray(v) ? v : [v]
    let out = ''
    try { out = conv === 'yaml' ? yaml.dump(v, { lineWidth: 120 }) : conv === 'csv' ? toCSV(rows.map((r) => (r && typeof r === 'object' ? flatten(r) : { wert: r }))) : conv === 'ts' ? toTS(v) : conv === 'schema' ? JSON.stringify(schemaOf(v), null, 2) : conv === 'sql' ? toSQL(rows.map((r) => flatten(r, '_')), 'daten') : JSON.stringify(flatten(v), null, 2) } catch (e) { out = 'Fehler: ' + e.message }
    body = <><div className="row" style={{ marginBottom: 10 }}>{[['yaml', 'YAML'], ['csv', 'CSV'], ['ts', 'TypeScript'], ['schema', 'JSON Schema'], ['sql', 'SQL'], ['flat', 'Flach']].map(([k, l]) => <button key={k} className={'chip' + (conv === k ? ' on' : '')} onClick={() => setConv(k)}>{l}</button>)}</div><Out text={out} name={'daten.' + { yaml: 'yaml', csv: 'csv', ts: 'ts', schema: 'schema.json', sql: 'sql', flat: 'json' }[conv]} /></>
  }
  return (
    <div className="two">
      <div>{ui}{!err && <div style={{ marginTop: 12 }}><KV items={[['Gültig', '✓ ja', 1], ['Typ', Array.isArray(v) ? `Array (${v.length})` : v === null ? 'null' : typeof v], ['Tiefe', depthOf(v)], ['Schlüssel gesamt', Object.keys(flatten(v)).length]]} /></div>}</div>
      <div><Tabs tabs={[['format', 'Formatieren'], ['tree', 'Baum'], ['query', 'Abfrage'], ['convert', 'Umwandeln']]} value={tab} onChange={setTab} /><div style={{ marginTop: 12 }}>{body}</div></div>
    </div>
  )
}
const depthOf = (v) => (v && typeof v === 'object' ? 1 + Math.max(0, ...Object.values(v).map(depthOf)) : 0)

/* ── CSV-Werkzeuge ── */
function useCsv(def: Record<string, any> = {}) {
  const [s, setS] = useState(def.sample ?? SAMPLE_CSV)
  const [delim, setDelim] = useState('auto')
  const [hdr, setHdr] = useState(true)
  const parsed = useMemo(() => {
    try {
      const d = delim === 'auto' ? sniff(s) : delim
      const { rows } = parseRows(s.replace(/^﻿/, ''), d)
      if (!rows.length) return { cols: [], data: [], d }
      const w = Math.max(...rows.map((r) => r.length))
      const cols = hdr ? rows[0].map((c, i) => c.trim() || `Spalte ${i + 1}`) : Array.from({ length: w }, (_, i) => `Spalte ${i + 1}`)
      while (cols.length < w) cols.push(`Spalte ${cols.length + 1}`)
      const data = (hdr ? rows.slice(1) : rows).map((r) => cols.map((_, i) => r[i] ?? ''))
      return { cols, data, d }
    } catch (e) { return { error: e.message, cols: [], data: [] } }
  }, [s, delim, hdr])
  const ui = (
    <div style={{ display: 'grid', gap: 8 }}>
      <Drop onFiles={async ([f]) => setS(await f.text())} accept=".csv,.tsv,.txt,text/csv" small label="CSV-Datei ablegen – oder unten einfügen" />
      <textarea value={s} onChange={(e) => setS(e.target.value)} spellCheck={false} style={{ minHeight: 150 }} />
      <div className="row">
        <label className="row note" style={{ gap: 6 }}>Trennzeichen<select value={delim} onChange={(e) => setDelim(e.target.value)} style={{ width: 'auto' }}><option value="auto">Automatisch{delim === 'auto' && parsed.d ? ` (${DELIMS.find((x) => x[0] === parsed.d)?.[1] || parsed.d})` : ''}</option>{DELIMS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="ck"><input type="checkbox" checked={hdr} onChange={(e) => setHdr(e.target.checked)} /> Erste Zeile ist Kopfzeile</label>
        <span className="note">{parsed.data.length.toLocaleString('de-DE')} Zeilen · {parsed.cols.length} Spalten</span>
      </div>
    </div>
  )
  return { ...parsed, ui, setS, raw: s }
}

function SortFilter({ cols, data }: any) {
  const [sort, setSort] = useState<any>(null)
  const [q, setQ] = useState('')
  const [col, setCol] = useState('*')
  const [op, setOp] = useState('contains')
  const rows = useMemo(() => {
    let r = data
    if (q) {
      const test = (v) => { const a = String(v ?? ''), n = numVal(a), qn = numVal(q); switch (op) { case 'eq': return a.toLowerCase() === q.toLowerCase(); case 'ne': return a.toLowerCase() !== q.toLowerCase(); case 'gt': return n > qn; case 'lt': return n < qn; case 'empty': return isEmpty(a); case 'starts': return a.toLowerCase().startsWith(q.toLowerCase()); case 'regex': try { return new RegExp(q, 'i').test(a) } catch { return true } default: return a.toLowerCase().includes(q.toLowerCase()) } }
      r = r.filter((row) => (col === '*' ? row.some(test) : test(row[+col])))
    } else if (op === 'empty' && col !== '*') r = r.filter((row) => isEmpty(row[+col]))
    if (sort) {
      const coll = new Intl.Collator('de', { numeric: true, sensitivity: 'base' })
      const allNum = r.every((x) => isEmpty(x[sort.i]) || isFinite(numVal(x[sort.i])))
      r = [...r].sort((a, b) => { const x = a[sort.i], y = b[sort.i]; if (isEmpty(x)) return 1; if (isEmpty(y)) return -1; const c = allNum ? numVal(x) - numVal(y) : coll.compare(x, y); return sort.dir * c })
    }
    return r
  }, [data, sort, q, col, op])
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div className="row">
        <select value={col} onChange={(e) => setCol(e.target.value)} style={{ width: 'auto' }}><option value="*">Alle Spalten</option>{cols.map((c, i) => <option key={i} value={i}>{c}</option>)}</select>
        <select value={op} onChange={(e) => setOp(e.target.value)} style={{ width: 'auto' }}><option value="contains">enthält</option><option value="eq">ist gleich</option><option value="ne">ist nicht</option><option value="starts">beginnt mit</option><option value="gt">größer als</option><option value="lt">kleiner als</option><option value="empty">ist leer</option><option value="regex">Regex</option></select>
        {op !== 'empty' && <input type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filterwert …" placeholder="Filterwert …" style={{ flex: 1, minWidth: 160 }} />}
        <span className="note">{rows.length.toLocaleString('de-DE')} von {data.length.toLocaleString('de-DE')} Zeilen</span>
        <button className="btn sm" onClick={() => download(writeCSV(cols, rows), 'gefiltert.csv', 'text/csv')}>CSV laden</button>
      </div>
      <div className="scroll" style={{ maxHeight: 520 }}>
        <table className="t">
          <thead><tr>{cols.map((c, i) => <th key={i} aria-sort={sort?.i === i ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined} style={{ whiteSpace: 'nowrap', position: 'sticky', top: 0 }}><button type="button" className="th-sort" onClick={() => setSort(sort?.i === i ? (sort.dir === 1 ? { i, dir: -1 } : null) : { i, dir: 1 })}>{c} {sort?.i === i && (sort.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}</button></th>)}</tr></thead>
          <tbody>{rows.slice(0, 1000).map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} style={isEmpty(v) ? { background: 'var(--acc-soft)' } : null}>{v}</td>)}</tr>)}</tbody>
        </table>
      </div>
      {rows.length > 1000 && <div className="note">Zeige die ersten 1.000 Zeilen. Der Download enthält alle.</div>}
    </div>
  )
}

function Profile({ cols, data }: any) {
  const p = useMemo(() => profile(cols, data), [cols, data])
  const dups = data.length - new Set(data.map((r) => JSON.stringify(r))).size
  const miss = p.reduce((a, c) => a + c.missing, 0)
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <KV items={[['Zeilen', data.length.toLocaleString('de-DE'), 1], ['Spalten', cols.length], ['Leere Zellen', `${miss} (${fmtN((miss / Math.max(1, data.length * cols.length)) * 100, 1)} %)`], ['Doppelte Zeilen', dups], ['Zahlenspalten', p.filter((c) => c.d).length]]} />
      <Table head={['Spalte', 'Typ', 'Gefüllt', 'Eindeutig', 'Min', 'Max', 'Mittel', 'Median', 'Std.-Abw.', 'Ausreißer', 'Häufigste Werte']} rows={p.map((c) => [<b key="n">{c.name}</b>, c.type, `${c.n - c.missing}/${c.n}`, c.unique, c.d ? fmtN(c.d.min) : c.minLen + ' Z.', c.d ? fmtN(c.d.max) : c.maxLen + ' Z.', c.d ? fmtN(c.d.mean) : '–', c.d ? fmtN(c.d.median) : '–', c.d ? fmtN(c.d.sd) : '–', c.d ? (c.d.outliers.length ? <span key="o" title={c.d.outliers.slice(0, 20).join(', ')} style={{ color: 'var(--acc)' }}>{c.d.outliers.length}</span> : 0) : '–', <span key="t" className="note">{c.top.slice(0, 3).map(([v, n]) => `${short(String(v))} (${n})`).join(', ')}</span>])} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 12 }}>
        {p.filter((c) => c.d && c.d.n > 2).map((c) => <div key={c.i}><div className="io-head">Verteilung: {c.name}</div><Chart kind="hist" points={histogram(c.d.sorted)} title={'verteilung-' + c.name} /></div>)}
      </div>
    </div>
  )
}

function Missing({ cols, data }: any) {
  const p = useMemo(() => profile(cols, data), [cols, data])
  const rowsWith = data.filter((r) => r.some(isEmpty)).length
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <KV items={[['Zeilen mit Lücken', `${rowsWith} von ${data.length}`, 1], ['Leere Zellen', p.reduce((a, c) => a + c.missing, 0)], ['Vollständige Spalten', p.filter((c) => !c.missing).length + ' von ' + cols.length]]} />
      <div style={{ display: 'grid', gap: 8 }}>
        {p.map((c) => { const pct = (c.missing / Math.max(1, c.n)) * 100; return (
          <div key={c.i}>
            <div className="row" style={{ justifyContent: 'space-between', fontSize: 13 }}><b>{c.name}</b><span className="note num">{c.missing} leer · {fmtN(pct, 1)} %</span></div>
            <div style={{ height: 8, borderRadius: 4, background: 'var(--panel2)', overflow: 'hidden', marginTop: 3 }}><div style={{ width: pct + '%', height: '100%', background: pct > 20 ? '#c0392b' : 'var(--acc)' }} /></div>
          </div>) })}
      </div>
      {rowsWith > 0 && <><h2 style={{ margin: '6px 0 0' }}>Zeilen mit Lücken</h2><Table head={['Zeile', ...cols]} rows={data.map((r, i) => [i + 1, r]).filter(([, r]) => r.some(isEmpty)).slice(0, 200).map(([i, r]) => [i, ...r.map((v, j) => (isEmpty(v) ? <span key={j} style={{ color: 'var(--acc)' }}>∅</span> : v))])} /></>}
    </div>
  )
}

function CsvChart({ cols, data }: any) {
  const p = useMemo(() => profile(cols, data), [cols, data])
  const numCols = p.filter((c) => c.d)
  const [kind, setKind] = useState('bar')
  const idLike = (c) => /^(id|nr|no|#|index)$/i.test(c.name) || (c.type === 'Ganzzahl' && c.unique >= c.n - c.missing - 1 && c.d?.range < c.n * 2)
  const [x, setX] = useState(() => String([...p].filter((c) => !c.d && c.unique > 1 && c.unique <= 30).sort((a, b) => +(a.unique < 3) - +(b.unique < 3) || a.unique - b.unique)[0]?.i ?? p.find((c) => !c.d)?.i ?? 0))
  const [y, setY] = useState(() => String((numCols.find((c) => !idLike(c)) || numCols[0])?.i ?? ''))
  const [agg, setAgg] = useState('sum')
  const [sortBy, setSortBy] = useState('value')
  const points = useMemo(() => {
    const xi = +x, yi = y === '' ? -1 : +y
    if (kind === 'hist') return yi < 0 ? [] : histogram(nums(data.map((r) => r[yi])))
    if (kind === 'scatter') return yi < 0 ? [] : data.map((r) => ({ x: numVal(r[xi]), y: numVal(r[yi]) })).filter((q) => isFinite(q.x) && isFinite(q.y))
    const g = new Map()
    for (const r of data) { const k = isEmpty(r[xi]) ? '(leer)' : r[xi]; const v = numVal(r[yi]); const e = g.get(k) || []; if (agg === 'count' || isFinite(v)) e.push(v); g.set(k, e) }
    let pts = [...g.entries()].map(([label, vs]) => ({ label, value: agg === 'count' ? vs.length : agg === 'avg' ? mean(vs.filter(isFinite)) : agg === 'max' ? Math.max(...vs) : agg === 'min' ? Math.min(...vs) : sum(vs) })).filter((q) => isFinite(q.value))
    if (kind === 'line' || sortBy === 'label') pts.sort((a, b) => String(a.label).localeCompare(String(b.label), 'de', { numeric: true }))
    else pts.sort((a, b) => b.value - a.value)
    return kind === 'bar' ? pts.slice(0, 40) : pts
  }, [kind, x, y, agg, sortBy, data])
  const needX = kind !== 'hist'
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div className="row">
        <select value={kind} onChange={(e) => setKind(e.target.value)} style={{ width: 'auto' }}><option value="bar">Balken</option><option value="line">Linie</option><option value="hist">Histogramm</option><option value="scatter">Streudiagramm</option><option value="pie">Ring (Anteile)</option></select>
        {needX && <label className="row note" style={{ gap: 6 }}>{kind === 'scatter' ? 'X' : 'Gruppe'}<select value={x} onChange={(e) => setX(e.target.value)} style={{ width: 'auto' }}>{(kind === 'scatter' ? numCols : p).map((c) => <option key={c.i} value={c.i}>{c.name}</option>)}</select></label>}
        {!(agg === 'count' && kind !== 'scatter' && kind !== 'hist') && <label className="row note" style={{ gap: 6 }}>{kind === 'scatter' ? 'Y' : 'Wert'}<select value={y} onChange={(e) => setY(e.target.value)} style={{ width: 'auto' }}>{numCols.map((c) => <option key={c.i} value={c.i}>{c.name}</option>)}</select></label>}
        {(kind === 'bar' || kind === 'line' || kind === 'pie') && <select value={agg} onChange={(e) => setAgg(e.target.value)} style={{ width: 'auto' }}><option value="sum">Summe</option><option value="avg">Durchschnitt</option><option value="count">Anzahl Zeilen</option><option value="min">Minimum</option><option value="max">Maximum</option></select>}
        {kind === 'bar' && <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} style={{ width: 'auto' }}><option value="value">Nach Wert</option><option value="label">Nach Name</option></select>}
      </div>
      {!numCols.length && agg !== 'count' && <div className="note">Keine Zahlenspalte gefunden – wähle „Anzahl Zeilen“.</div>}
      <Chart kind={kind} points={points} xLabel={kind === 'scatter' ? cols[+x] : kind === 'hist' ? cols[+y] : null} yLabel={kind === 'scatter' ? cols[+y] : kind === 'hist' ? 'Anzahl' : null} title={`diagramm-${kind}`} />
    </div>
  )
}

function Cleaner({ cols, data, onApply }: any) {
  const S = [
    { k: 'trim', l: 'Leerzeichen am Rand entfernen', t: 'check', v: true }, { k: 'spaces', l: 'Mehrfache Leerzeichen zusammenfassen', t: 'check', v: true },
    { k: 'emptyRows', l: 'Leere Zeilen löschen', t: 'check', v: true }, { k: 'dedupe', l: 'Doppelte Zeilen löschen', t: 'check', v: true },
    { k: 'emptyCols', l: 'Komplett leere Spalten löschen', t: 'check' }, { k: 'headers', l: 'Spaltennamen', t: 'select', v: 'keep', o: [['keep', 'Unverändert'], ['snake', 'snake_case'], ['camel', 'camelCase'], ['lower', 'klein']] },
    { k: 'nums', l: 'Deutsche Zahlen (1.234,5) → 1234.5', t: 'check' }, { k: 'dates', l: 'Datum TT.MM.JJJJ → JJJJ-MM-TT', t: 'check' },
    { k: 'fill', l: 'Leere Zellen füllen mit', ph: 'leer lassen' }, { k: 'case', l: 'Text', t: 'select', v: 'keep', o: [['keep', 'Unverändert'], ['lower', 'klein'], ['upper', 'GROSS'], ['title', 'Erster Buchstabe groß']] },
    { k: 'drop', l: 'Spalten entfernen (Namen, kommagetrennt)', w: 1 }, { k: 'rename', l: 'Umbenennen (alt=neu, kommagetrennt)', w: 1 },
  ]
  const [o, set] = useForm(S)
  const res = useMemo(() => {
    let c = [...cols], d = data.map((r) => [...r])
    const log = []
    const n0 = d.length
    d = d.map((r) => r.map((v) => {
      let x = String(v ?? '')
      if (o.trim) x = x.trim()
      if (o.spaces) x = x.replace(/\s{2,}/g, ' ')
      if (o.nums && /^-?\d{1,3}(\.\d{3})*(,\d+)?$|^-?\d+,\d+$/.test(x)) x = x.replace(/\./g, '').replace(',', '.')
      if (o.dates) x = x.replace(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/, (_, dd, mm, yy) => `${yy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`)
      if (o.case === 'lower') x = x.toLowerCase(); else if (o.case === 'upper') x = x.toUpperCase(); else if (o.case === 'title' && !isFinite(numVal(x))) x = x.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase())
      if (o.fill && isEmpty(x)) x = o.fill
      return x
    }))
    if (o.emptyRows) { d = d.filter((r) => r.some((v) => !isEmpty(v))); if (n0 - d.length) log.push(`${n0 - d.length} leere Zeilen gelöscht`) }
    if (o.dedupe) { const seen = new Set(), n1 = d.length; d = d.filter((r) => { const k = JSON.stringify(r); if (seen.has(k)) return false; seen.add(k); return true }); if (n1 - d.length) log.push(`${n1 - d.length} doppelte Zeilen gelöscht`) }
    const dropSet = new Set((o.drop || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean))
    const keep = c.map((name, i) => !dropSet.has(name.toLowerCase()) && !(o.emptyCols && d.every((r) => isEmpty(r[i]))))
    if (keep.some((k) => !k)) log.push(`${keep.filter((k) => !k).length} Spalten entfernt`)
    c = c.filter((_, i) => keep[i]); d = d.map((r) => r.filter((_, i) => keep[i]))
    const ren = Object.fromEntries((o.rename || '').split(',').map((p) => p.split('=').map((x) => x.trim())).filter((p) => p.length === 2 && p[0]))
    c = c.map((n) => ren[n] ?? n)
    if (o.headers !== 'keep') {
      const w = (n) => n.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss').split(/[^A-Za-z0-9]+/).filter(Boolean)
      c = c.map((n) => (o.headers === 'snake' ? w(n).join('_').toLowerCase() : o.headers === 'lower' ? n.toLowerCase() : w(n).map((p, i) => (i ? p[0].toUpperCase() + p.slice(1).toLowerCase() : p.toLowerCase())).join('')))
    }
    return { c, d, log }
  }, [cols, data, o])
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div className="box"><Form spec={S} vals={o} set={set} /></div>
      <KV items={[['Zeilen danach', res.d.length, 1], ['Spalten danach', res.c.length], ['Änderungen', res.log.join(' · ') || 'Zellen normalisiert']]} />
      <div className="row"><button className="btn p" onClick={() => download('﻿' + writeCSV(res.c, res.d), 'bereinigt.csv', 'text/csv')}>Bereinigte CSV laden</button>{onApply && <button className="btn" onClick={() => { onApply(writeCSV(res.c, res.d)); toast('Übernommen') }}>In Eingabe übernehmen</button>}</div>
      <Table head={res.c} rows={res.d.slice(0, 100)} />
    </div>
  )
}

function CsvExport({ cols, data }: any) {
  const [f, setF] = useState('json')
  const objs = data.map((r) => Object.fromEntries(cols.map((c, i) => [c, typedVal(r[i])])))
  const out = f === 'json' ? JSON.stringify(objs, null, 2) : f === 'tsv' ? writeCSV(cols, data, '\t') : f === 'semi' ? writeCSV(cols, data, ';') : f === 'md' ? mdTable(cols, data) : f === 'sql' ? toSQL(objs, 'daten') : f === 'html' ? `<table>\n  <thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead>\n  <tbody>\n${data.map((r) => `    <tr>${r.map((v) => `<td>${esc(v)}</td>`).join('')}</tr>`).join('\n')}\n  </tbody>\n</table>` : yaml.dump(objs)
  return <div style={{ display: 'grid', gap: 10 }}><div className="row">{[['json', 'JSON'], ['tsv', 'TSV'], ['semi', 'CSV (Semikolon, Excel DE)'], ['md', 'Markdown'], ['html', 'HTML'], ['sql', 'SQL'], ['yaml', 'YAML']].map(([k, l]) => <button key={k} className={'chip' + (f === k ? ' on' : '')} onClick={() => setF(k)}>{l}</button>)}</div><Out text={out} name={'daten.' + { json: 'json', tsv: 'tsv', semi: 'csv', md: 'md', html: 'html', sql: 'sql', yaml: 'yaml' }[f]} /></div>
}
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const mdTable = (cols, data) => [`| ${cols.join(' | ')} |`, `| ${cols.map(() => '---').join(' | ')} |`, ...data.map((r) => `| ${r.map((v) => String(v ?? '').replace(/\|/g, '\\|')).join(' | ')} |`)].join('\n')
const typedVal = (v) => { if (isEmpty(v)) return null; const s = String(v).trim(); if (/^-?\d+(\.\d+)?$/.test(s) && !/^0\d/.test(s)) return +s; if (/^(true|false)$/i.test(s)) return s.toLowerCase() === 'true'; return s }

function CsvView({ def }: any) {
  const csv = useCsv()
  const [tab, setTab] = useState('table')
  const which = def.view
  const props = { cols: csv.cols, data: csv.data }
  const views = { table: <SortFilter {...props} />, profile: <Profile {...props} />, missing: <Missing {...props} />, chart: <CsvChart {...props} />, clean: <Cleaner {...props} onApply={csv.setS} />, export: <CsvExport {...props} /> }
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      {csv.ui}
      {csv.error ? <div className="err">{csv.error}</div> : !csv.cols.length ? <div className="note">Noch keine Daten.</div> : which ? views[which] : (
        <>
          <Tabs tabs={[['table', 'Tabelle'], ['profile', 'Profil'], ['missing', 'Lücken'], ['chart', 'Diagramm'], ['clean', 'Bereinigen'], ['export', 'Export']]} value={tab} onChange={setTab} />
          {views[tab]}
        </>
      )}
    </div>
  )
}

/* CSV → Zeilen als Text-Werkzeug */
const csvIn = (t, d) => { const r = parseCSV(t, { header: true, typed: false, delimiter: d === 'auto' ? undefined : d }); return r }
const DOPT = { k: 'din', l: 'Trennzeichen (Eingabe)', t: 'select', v: 'auto', o: [['auto', 'Automatisch'], ...DELIMS] }
const numList = (t) => nums(t.split(/[\s;\n]+|,(?!\d{1,2}(?:\D|$))/).map((x) => x.trim()).filter(Boolean))
const NUM_SAMPLE = '12, 15, 15, 18, 21, 22, 22, 22, 25, 29, 31, 34, 40, 95'

export default [
  { slug: 'csv-studio', name: 'CSV Studio', desc: 'Tabellen erkunden, analysieren, bereinigen, visualisieren und exportieren.', C: CsvView, top: 1, k: 'excel tabelle analyse' },
  { slug: 'json-studio', name: 'JSON Studio', desc: 'JSON formatieren, prüfen, durchsuchen und umwandeln.', C: JsonStudio, top: 1, k: 'json werkzeug' },
  T('json-formatter', 'JSON formatieren', 'JSON verschönern oder minifizieren, mit wählbarer Einrückung.', (t, o) => { if (!t.trim()) return ''; let v = parseJSON(t); if (o.sort) v = sortKeys(v); return JSON.stringify(v, null, o.i === 'tab' ? '\t' : +o.i || undefined) }, { opts: [{ k: 'i', l: 'Einrückung', t: 'select', v: '2', o: [['2', '2 Leerzeichen'], ['4', '4 Leerzeichen'], ['tab', 'Tab'], ['0', 'Minifiziert']] }, { k: 'sort', l: 'Schlüssel sortieren', t: 'check' }], sample: '{"name":"Yomi","werkzeuge":548,"lokal":true,"tags":["daten","json"]}', outName: 'formatiert.json', top: 1, k: 'beautify pretty print' }),
  C('mock-data-generator', 'Testdaten-Generator', 'Synthetische Nutzer, Bestellungen und mehr – als JSON, CSV, SQL oder TypeScript.', [
    { k: 'preset', l: 'Vorlage', t: 'select', v: 'Nutzer', o: Object.keys(PRESETS) }, { k: 'n', l: 'Anzahl', t: 'number', v: 20, min: 1, max: 50000 },
    { k: 'fmt', l: 'Format', t: 'select', v: 'json', o: [['json', 'JSON'], ['csv', 'CSV'], ['sql', 'SQL INSERT'], ['ts', 'TypeScript'], ['ndjson', 'NDJSON']] },
    { k: 'schema', l: 'Eigenes Schema (Feld:Typ pro Zeile; leer = Vorlage)', t: 'textarea', w: 1, rows: 6, hint: 'Typen: ' + TYPES.join(', ') },
  ], (o) => {
    const rows = generate(parseSchema(o.schema || PRESETS[o.preset]), Math.min(50000, +o.n || 1))
    const text = o.fmt === 'csv' ? toCSV(rows) : o.fmt === 'sql' ? toSQL(rows, o.preset.toLowerCase()) : o.fmt === 'ts' ? `${toTS(rows, 'Daten')}\n\nexport const daten: DatenItem[] = ${JSON.stringify(rows.slice(0, 50), null, 2)}` : o.fmt === 'ndjson' ? rows.map((r) => JSON.stringify(r)).join('\n') : JSON.stringify(rows, null, 2)
    return { text, name: 'testdaten.' + { json: 'json', csv: 'csv', sql: 'sql', ts: 'ts', ndjson: 'ndjson' }[o.fmt] }
  }, { regen: 1, top: 1, k: 'fake mock dummy' }),
  { slug: 'csv-analyzer', name: 'CSV analysieren', desc: 'Spaltentypen, Statistiken, Verteilungen und Ausreißer.', C: CsvView, view: 'profile', k: 'profil statistik' },
  { slug: 'csv-cleaner', name: 'CSV bereinigen', desc: 'Trimmen, Duplikate entfernen, umbenennen und Werte vereinheitlichen.', C: CsvView, view: 'clean', k: 'säubern' },
  { slug: 'csv-chart', name: 'CSV-Diagramme', desc: 'Balken, Linie, Histogramm, Streuung und Anteile.', C: CsvView, view: 'chart', k: 'chart grafik visualisieren' },
  T('csv-duplicates', 'Doppelte Zeilen finden', 'Identische Zeilen zählen und entfernen.', (t, o) => {
    const r = csvIn(t, o.din); const keyIdx = o.cols ? o.cols.split(',').map((c) => r.cols.indexOf(c.trim())).filter((i) => i >= 0) : null
    const key = (row) => JSON.stringify(keyIdx?.length ? keyIdx.map((i) => (o.ci ? String(row[i]).trim().toLowerCase() : row[i])) : o.ci ? row.map((v) => String(v).trim().toLowerCase()) : row)
    const cnt = new Map(); r.data.forEach((row) => cnt.set(key(row), (cnt.get(key(row)) || 0) + 1))
    const seen = new Set(), out = r.data.filter((row) => { const k = key(row); if (seen.has(k)) return false; seen.add(k); return true })
    const dupGroups = [...cnt.entries()].filter(([, n]) => n > 1)
    return { kv: [['Doppelte Zeilen', r.data.length - out.length, 1], ['Betroffene Gruppen', dupGroups.length], ['Zeilen danach', out.length]], table: dupGroups.length ? { head: ['Anzahl', ...r.cols], rows: dupGroups.slice(0, 100).map(([k, n]) => [n, ...r.data.find((row) => key(row) === k)]) } : null, text: writeCSV(r.cols, out, r.delimiter), name: 'ohne-duplikate.csv' }
  }, { opts: [DOPT, { k: 'cols', l: 'Nur diese Spalten vergleichen (optional)', ph: 'z. B. name,stadt' }, { k: 'ci', l: 'Groß/klein & Leerzeichen ignorieren', t: 'check' }], sample: SAMPLE_CSV }),
  { slug: 'csv-missing', name: 'Fehlende Werte', desc: 'Leere Zellen pro Spalte auf einen Blick.', C: CsvView, view: 'missing', k: 'lücken leer null' },
  T('csv-split-column', 'Spalte aufteilen', 'Eine Spalte anhand eines Trennzeichens in mehrere teilen.', (t, o) => {
    const r = csvIn(t, o.din); const i = r.cols.indexOf(o.col); if (i < 0) throw new Error(`Spalte „${o.col}“ nicht gefunden. Vorhanden: ${r.cols.join(', ')}`)
    const sep = o.sep === '\\s' || o.sep === 'Leerzeichen' ? /\s+/ : o.sep
    const parts = r.data.map((row) => { const p = String(row[i]).split(sep); return +o.max > 0 && p.length > +o.max ? [...p.slice(0, +o.max - 1), p.slice(+o.max - 1).join(typeof sep === 'string' ? sep : ' ')] : p })
    const n = Math.max(1, ...parts.map((p) => p.length)), names = (o.names || '').split(',').map((x) => x.trim()).filter(Boolean)
    const newCols = Array.from({ length: n }, (_, k) => names[k] || `${o.col}_${k + 1}`)
    const cols = [...r.cols.slice(0, i + (o.keep ? 1 : 0)), ...newCols, ...r.cols.slice(i + 1)]
    const data = r.data.map((row, j) => [...row.slice(0, i + (o.keep ? 1 : 0)), ...newCols.map((_, k) => (parts[j][k] ?? '').trim()), ...row.slice(i + 1)])
    return { text: writeCSV(cols, data, r.delimiter), table: { head: cols, rows: data.slice(0, 20) }, name: 'aufgeteilt.csv' }
  }, { opts: [DOPT, { k: 'col', l: 'Spalte', v: 'name' }, { k: 'sep', l: 'Trennen bei', v: ' ', hint: 'Leerzeichen, Komma, Bindestrich …' }, { k: 'names', l: 'Neue Spaltennamen', v: 'vorname,nachname' }, { k: 'max', l: 'Maximal Teile (0 = alle)', t: 'number', v: 2 }, { k: 'keep', l: 'Originalspalte behalten', t: 'check' }], sample: SAMPLE_CSV }),
  T('csv-merge-columns', 'Spalten zusammenführen', 'Mehrere Spalten mit Trennzeichen zu einer verbinden.', (t, o) => {
    const r = csvIn(t, o.din); const idx = o.cols.split(',').map((c) => c.trim()).map((c) => { const i = r.cols.indexOf(c); if (i < 0) throw new Error(`Spalte „${c}“ nicht gefunden.`); return i })
    const sep = o.sep.replace(/\\n/g, '\n').replace(/\\t/g, '\t')
    const merged = r.data.map((row) => idx.map((i) => row[i]).filter((v) => !(o.skip && isEmpty(v))).join(sep))
    const pos = Math.min(...idx)
    const cols = [], data = r.data.map(() => [])
    r.cols.forEach((c, i) => { if (i === pos) { cols.push(o.name); data.forEach((d, j) => d.push(merged[j])) } if (o.keep || !idx.includes(i)) { cols.push(c); data.forEach((d, j) => d.push(r.data[j][i])) } })
    return { text: writeCSV(cols, data, r.delimiter), table: { head: cols, rows: data.slice(0, 20) }, name: 'zusammengefuehrt.csv' }
  }, { opts: [DOPT, { k: 'cols', l: 'Spalten (kommagetrennt)', v: 'name,stadt' }, { k: 'sep', l: 'Verbinden mit', v: ' – ' }, { k: 'name', l: 'Name der neuen Spalte', v: 'name_stadt' }, { k: 'skip', l: 'Leere Werte überspringen', t: 'check', v: true }, { k: 'keep', l: 'Originalspalten behalten', t: 'check' }], sample: SAMPLE_CSV }),
  { slug: 'csv-sort-filter', name: 'CSV sortieren & filtern', desc: 'Nach jeder Spalte sortieren und Zeilen sofort filtern.', C: CsvView, view: 'table', k: 'tabelle ansehen' },
  T('csv-to-json', 'CSV zu JSON', 'CSV-Zeilen in ein JSON-Array aus Objekten verwandeln.', (t, o) => {
    const r = csvIn(t, o.din)
    const objs = o.shape === 'arrays' ? [r.cols, ...r.data] : r.data.map((row) => { const obj = Object.fromEntries(r.cols.map((c, i) => [c, o.typed ? typedVal(row[i]) : row[i]])); return o.nest ? unflatten(obj) : obj })
    const v = o.shape === 'keyed' ? Object.fromEntries(objs.map((x) => [x[r.cols[0]], x])) : objs
    return { kv: [['Datensätze', r.data.length, 1], ['Felder', r.cols.length]], text: o.shape === 'ndjson' ? objs.map((x) => JSON.stringify(x)).join('\n') : JSON.stringify(v, null, 2), name: 'daten.json' }
  }, { opts: [DOPT, { k: 'shape', l: 'Form', t: 'select', v: 'objects', o: [['objects', 'Array aus Objekten'], ['arrays', 'Array aus Arrays'], ['keyed', 'Objekt nach erster Spalte'], ['ndjson', 'NDJSON (eine Zeile pro Objekt)']] }, { k: 'typed', l: 'Zahlen & Wahrheitswerte erkennen', t: 'check', v: true }, { k: 'nest', l: 'Punkt-Spalten verschachteln (a.b)', t: 'check' }], sample: SAMPLE_CSV, top: 1, k: 'convert umwandeln' }),
  T('json-to-csv', 'JSON zu CSV', 'JSON-Arrays flach machen und als Tabelle ausgeben.', (t, o) => {
    let v = parseJSON(t); if (!Array.isArray(v)) { const arr = Object.values(v).find(Array.isArray); v = arr || [v] }
    const rows = v.map((r) => (r && typeof r === 'object' ? (o.flat ? flatten(r, o.sep) : Object.fromEntries(Object.entries(r).map(([k, x]) => [k, x && typeof x === 'object' ? JSON.stringify(x) : x]))) : { wert: r }))
    const cols = [...new Set<string>(rows.flatMap((r) => Object.keys(r)))]
    const d = { comma: ',', semi: ';', tab: '\t' }[o.d]
    return { kv: [['Zeilen', rows.length, 1], ['Spalten', cols.length]], text: (o.bom ? '﻿' : '') + writeCSV(cols, rows.map((r) => cols.map((c) => r[c] ?? '')), d), name: 'daten.csv' }
  }, { opts: [{ k: 'd', l: 'Trennzeichen', t: 'select', v: 'comma', o: [['comma', 'Komma'], ['semi', 'Semikolon (Excel DE)'], ['tab', 'Tab']] }, { k: 'flat', l: 'Verschachtelte Felder flach machen', t: 'check', v: true }, { k: 'sep', l: 'Pfad-Trenner', v: '.', if: (o) => o.flat }, { k: 'bom', l: 'BOM für Excel', t: 'check' }], sample: '[\n  {"id": 1, "name": "Anna", "adresse": {"stadt": "Köln", "plz": "50667"}, "tags": ["a", "b"]},\n  {"id": 2, "name": "Ben", "adresse": {"stadt": "Bonn", "plz": "53111"}}\n]', top: 1, k: 'excel convert' }),
  T('json-validator', 'JSON prüfen', 'Syntaxfehler mit genauer Zeile und Spalte finden.', (t) => {
    if (!t.trim()) return ''
    try { const v = parseJSON(t); return { kv: [['Ergebnis', '✓ Gültiges JSON', 1], ['Typ', Array.isArray(v) ? `Array mit ${v.length} Einträgen` : v === null ? 'null' : typeof v], ['Tiefe', depthOf(v)], ['Größe', fmtBytes(new Blob([t]).size)]] } } catch (e) {
      const lines = t.split('\n'), hints = []
      if (/'/.test(t) && !/"/.test(t)) hints.push('JSON braucht doppelte Anführungszeichen statt einfacher.')
      if (/,\s*[}\]]/.test(t)) hints.push('Komma vor schließender Klammer gefunden (Trailing Comma).')
      if (/^\s*\/\//m.test(t) || /\/\*/.test(t)) hints.push('Kommentare sind in JSON nicht erlaubt.')
      if (/[{,]\s*[A-Za-z_]\w*\s*:/.test(t)) hints.push('Schlüssel ohne Anführungszeichen gefunden.')
      const ctx = e.line ? lines.slice(Math.max(0, e.line - 3), e.line + 2).map((l, i) => { const n = Math.max(0, e.line - 3) + i + 1; return `${String(n).padStart(4)} │ ${l}${n === e.line ? '\n     │ ' + ' '.repeat(Math.max(0, e.col - 1)) + '^' : ''}` }).join('\n') : ''
      return { kv: [['Ergebnis', '✗ Ungültig', 1], ['Zeile', e.line || '–'], ['Spalte', e.col || '–']], html: `<div class="err">${esc(e.message)}</div>${hints.length ? '<ul>' + hints.map((h) => `<li>${esc(h)}</li>`).join('') + '</ul>' : ''}`, cls: '', text: ctx || null }
    }
  }, { sample: '{\n  "name": "Yomi",\n  "werkzeuge": 548,\n  "tags": ["json", "daten",],\n}', k: 'lint syntax fehler' }),
  { slug: 'json-viewer', name: 'JSON-Baumansicht', desc: 'Auf- und zuklappbare Ansicht für große Dokumente.', C: JsonViewer, k: 'tree explorer' },
  T('json-schema', 'JSON-Schema erzeugen', 'Ein JSON Schema aus Beispieldaten ableiten.', (t, o) => JSON.stringify(schemaOf(parseJSON(t), o.draft), null, 2), { opts: [{ k: 'draft', l: '$schema-Angabe (Draft 2020-12)', t: 'check', v: true }], sample: SAMPLE_JSON, outName: 'schema.json' }),
  T('json-diff', 'JSON vergleichen', 'Zwei JSON-Dokumente vergleichen – Reihenfolge der Schlüssel egal.', ({ a, b }) => {
    if (!a.trim() || !b.trim()) return ''
    const d = jsonDiff(parseJSON(a), parseJSON(b))
    if (!d.length) return { kv: [['Ergebnis', 'Inhaltlich identisch ✓', 1]] }
    return { kv: [['Unterschiede', d.length, 1], ['Hinzugefügt', d.filter((x) => x[0] === 'hinzugefügt').length], ['Entfernt', d.filter((x) => x[0] === 'entfernt').length], ['Geändert', d.filter((x) => x[0] === 'geändert').length]], table: { head: ['Art', 'Pfad', 'Vorher', 'Nachher'], rows: d.map(([k, p, x, y]) => [k, <code key="p">{p}</code>, short(x), short(y)]) } }
  }, { two: ['JSON A', 'JSON B'], sample: '{"name":"Yomi","version":2,"tags":["a","b"],"meta":{"lokal":true}}', sampleB: '{"version":3,"name":"Yomi","tags":["a","c"],"meta":{"lokal":true,"neu":1}}' }),
  T('tsv-to-csv', 'TSV zu CSV', 'Tab-getrennt zu kommagetrennt – mit korrekten Anführungszeichen.', (t, o) => { const r = parseRows(t, '\t'); return writeCSV(r.rows[0] || [], r.rows.slice(1), o.d === 'semi' ? ';' : ',') }, { opts: [{ k: 'd', l: 'Ziel', t: 'select', v: 'comma', o: [['comma', 'Komma'], ['semi', 'Semikolon']] }], sample: 'name\tstadt\tnotiz\nAnna\tKöln\tmag, Kommas\nBen\tBonn\t"Zitat"', outName: 'daten.csv' }),
  T('csv-to-tsv', 'CSV zu TSV', 'Kommagetrennt zu tab-getrennt.', (t, o) => { const r = csvIn(t, o.din); return writeCSV(r.cols, r.data.map((row) => row.map((v) => String(v).replace(/[\t\n]/g, ' '))), '\t') }, { opts: [DOPT], sample: SAMPLE_CSV, outName: 'daten.tsv' }),
  T('csv-delimiter-converter', 'CSV-Trennzeichen ändern', 'Zwischen Komma, Semikolon, Tab und Pipe wechseln.', (t, o) => { const r = csvIn(t, o.din); return { kv: [['Erkannt', DELIMS.find((d) => d[0] === r.delimiter)?.[1] || r.delimiter, 1], ['Zeilen', r.data.length]], text: (o.bom ? '﻿' : '') + writeCSV(r.cols, r.data, o.dout), name: 'daten.csv' } }, { opts: [DOPT, { k: 'dout', l: 'Neues Trennzeichen', t: 'select', v: ';', o: DELIMS }, { k: 'bom', l: 'BOM für Excel', t: 'check' }], sample: SAMPLE_CSV, k: 'semikolon excel' }),
  T('csv-validator', 'CSV prüfen', 'Ungleich lange Zeilen, doppelte Kopfzeilen und Parse-Fehler finden.', (t, o) => {
    const d = o.din === 'auto' ? sniff(t) : o.din
    const { rows } = parseRows(t.replace(/^﻿/, ''), d)
    const issues = []
    const q = (t.match(/"/g) || []).length
    if (q % 2) issues.push(['Fehler', '–', 'Ungerade Anzahl Anführungszeichen – vermutlich nicht geschlossenes Feld.'])
    const h = rows[0] || [], w = h.length
    const seen = new Map(); h.forEach((c, i) => { const k = c.trim().toLowerCase(); if (!k) issues.push(['Warnung', 1, `Spalte ${i + 1} hat keinen Namen.`]); else if (seen.has(k)) issues.push(['Fehler', 1, `Doppelter Spaltenname „${c}“ (Spalten ${seen.get(k) + 1} und ${i + 1}).`]); else seen.set(k, i) })
    rows.slice(1).forEach((r, i) => { if (r.length !== w) issues.push(['Fehler', i + 2, `${r.length} statt ${w} Felder.`]) })
    rows.forEach((r, i) => r.forEach((c, j) => { if (c !== c.trim() && c.trim()) issues.length < 500 && issues.push(['Hinweis', i + 1, `Leerzeichen am Rand in Spalte ${j + 1}.`]) }))
    if (/\r\n/.test(t) && /[^\r]\n/.test(t)) issues.push(['Warnung', '–', 'Gemischte Zeilenenden (CRLF und LF).'])
    const errs = issues.filter((x) => x[0] === 'Fehler').length
    return { kv: [['Ergebnis', errs ? `✗ ${errs} Fehler` : '✓ Gültig', 1], ['Zeilen', rows.length], ['Spalten', w], ['Trennzeichen', DELIMS.find((x) => x[0] === d)?.[1] || d], ['Hinweise', issues.length - errs]], table: issues.length ? { head: ['Art', 'Zeile', 'Beschreibung'], rows: issues.slice(0, 500) } : null }
  }, { opts: [DOPT], sample: 'id,name,name,stadt\n1,Anna,A,Köln\n2,Ben,B\n3, Clara ,C,Bonn,extra\n4,"David,D",Wien' }),
  T('csv-formatter', 'CSV formatieren', 'Anführungszeichen vereinheitlichen, Zellen trimmen, Zeilenenden reparieren.', (t, o) => {
    const r = parseRows(t.replace(/^﻿/, ''), o.din === 'auto' ? sniff(t) : o.din)
    const d = o.dout === 'same' ? r.delimiter : o.dout
    const cell = (v) => { let s = o.trim ? String(v).trim() : String(v); return o.quote === 'all' || (o.quote === 'text' && !isFinite(numVal(s))) || s.includes(d) || /["\r\n]/.test(s) || (o.quote !== 'none' && /^\s|\s$/.test(s)) ? `"${s.replace(/"/g, '""')}"` : s }
    let rows = r.rows; if (o.empty) rows = rows.filter((x) => x.some((v) => String(v).trim()))
    if (o.pad) { const w = Math.max(...rows.map((x) => x.length)); rows = rows.map((x) => [...x, ...Array(w - x.length).fill('')]) }
    return (o.bom ? '﻿' : '') + rows.map((x) => x.map(cell).join(d)).join(o.eol === 'crlf' ? '\r\n' : '\n') + (o.final ? (o.eol === 'crlf' ? '\r\n' : '\n') : '')
  }, { opts: [DOPT, { k: 'dout', l: 'Trennzeichen (Ausgabe)', t: 'select', v: 'same', o: [['same', 'Wie Eingabe'], ...DELIMS] }, { k: 'quote', l: 'Anführungszeichen', t: 'select', v: 'min', o: [['min', 'Nur wenn nötig'], ['text', 'Alle Textfelder'], ['all', 'Alle Felder']] }, { k: 'eol', l: 'Zeilenende', t: 'select', v: 'lf', o: [['lf', 'LF (Unix/Mac)'], ['crlf', 'CRLF (Windows)']] }, { k: 'trim', l: 'Zellen trimmen', t: 'check', v: true }, { k: 'empty', l: 'Leere Zeilen entfernen', t: 'check', v: true }, { k: 'pad', l: 'Kurze Zeilen auffüllen', t: 'check', v: true }, { k: 'final', l: 'Zeilenumbruch am Ende', t: 'check', v: true }, { k: 'bom', l: 'BOM für Excel', t: 'check' }], sample: '"id","name" ,stadt\n1, Anna ,"Köln"\n\n2,Ben\n3,"Clara ""CJ""",Bonn', outName: 'formatiert.csv' }),
  T('statistics-calculator', 'Statistik-Rechner', 'Mittelwert, Median, Modus, Standardabweichung, Perzentile und Ausreißer.', (t) => {
    const a = numList(t); if (!a.length) return ''
    const d = describe(a)
    return { kv: [['Mittelwert', fmtN(d.mean, 4), 1], ['Anzahl', d.n], ['Summe', fmtN(d.sum, 4)], ['Median', fmtN(d.median, 4)], ['Modus', d.mode.values.length ? d.mode.values.slice(0, 5).map((x) => fmtN(x, 4)).join(', ') + ` (${d.mode.count}×)` : 'keiner'], ['Minimum', fmtN(d.min, 4)], ['Maximum', fmtN(d.max, 4)], ['Spannweite', fmtN(d.range, 4)], ['Std.-Abw. (Stichprobe)', fmtN(d.sd, 4)], ['Std.-Abw. (Grundgesamtheit)', fmtN(d.sdPop, 4)], ['Varianz (Stichprobe)', fmtN(d.var, 4)], ['Q1 / Q3', `${fmtN(d.q1, 4)} / ${fmtN(d.q3, 4)}`], ['IQR', fmtN(d.iqr, 4)], ['Variationskoeffizient', isFinite(d.cv) ? fmtN(d.cv * 100, 2) + ' %' : '–'], ['Schiefe', isFinite(d.skew) ? fmtN(d.skew, 3) : '–'], ['Geom. Mittel', isFinite(d.geo) ? fmtN(d.geo, 4) : '–'], ['Ausreißer (1,5×IQR)', d.outliers.length ? d.outliers.map((x) => fmtN(x, 4)).join(', ') : 'keine']], node: a.length > 3 ? <Chart kind="hist" points={histogram(a)} title="verteilung" /> : null }
  }, { sample: NUM_SAMPLE, ph: 'Zahlen, getrennt durch Komma, Leerzeichen oder Zeilen', k: 'mittelwert median durchschnitt' }),
  T('standard-deviation', 'Standardabweichung', 'Standardabweichung und Varianz für Stichprobe und Grundgesamtheit.', (t) => { const a = numList(t); if (a.length < 2) return ''; const d = describe(a); return [['Std.-Abw. (Stichprobe, s)', fmtN(d.sd, 6), 1], ['Std.-Abw. (Grundgesamtheit, σ)', fmtN(d.sdPop, 6)], ['Varianz (s²)', fmtN(d.var, 6)], ['Varianz (σ²)', fmtN(d.varPop, 6)], ['Mittelwert', fmtN(d.mean, 6)], ['Standardfehler', fmtN(d.sd / Math.sqrt(d.n), 6)], ['Anzahl', d.n]] }, { sample: NUM_SAMPLE, k: 'varianz sigma' }),
  T('percentile-calculator', 'Perzentile', 'Quartile, IQR und P10 bis P99.', (t, o) => {
    const a = numList(t); if (!a.length) return ''
    const s = [...a].sort((x, y) => x - y), q = (p) => quantile(s, p / 100)
    const own = +o.p
    const rank = isFinite(+o.v) && o.v !== '' ? (s.filter((x) => x < +o.v).length + 0.5 * s.filter((x) => x === +o.v).length) / s.length * 100 : NaN
    return { kv: [[`P${own}`, fmtN(q(own), 4), 1], ['Q1 (P25)', fmtN(q(25), 4)], ['Median (P50)', fmtN(q(50), 4)], ['Q3 (P75)', fmtN(q(75), 4)], ['IQR', fmtN(q(75) - q(25), 4)], ...(isFinite(rank) ? [[`Rang von ${o.v}`, `P${fmtN(rank, 1)}`]] : [])], table: { head: ['Perzentil', 'Wert'], rows: [1, 5, 10, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90, 95, 99].map((p) => [`P${p}`, fmtN(q(p), 4)]) } }
  }, { opts: [{ k: 'p', l: 'Gesuchtes Perzentil', t: 'number', v: 90, min: 0, max: 100 }, { k: 'v', l: 'Rang eines Werts (optional)', t: 'number', v: '' }], sample: NUM_SAMPLE, k: 'quartil quantil' }),
  T('yaml-json', 'YAML ⇄ JSON', 'Zwischen YAML und JSON in beide Richtungen umwandeln.', (t, o) => {
    if (!t.trim()) return ''
    const dir = o.dir === 'auto' ? (/^\s*[[{]/.test(t) ? 'j2y' : 'y2j') : o.dir
    if (dir === 'j2y') return { text: yaml.dump(parseJSON(t), { indent: +o.i || 2, lineWidth: 120, noRefs: true, sortKeys: o.sort }), name: 'daten.yaml' }
    const docs = yaml.loadAll(t)
    const v = docs.length === 1 ? docs[0] : docs
    return { text: JSON.stringify(o.sort ? sortKeys(v) : v, null, +o.i || 2), name: 'daten.json' }
  }, { opts: [{ k: 'dir', l: 'Richtung', t: 'select', v: 'auto', o: [['auto', 'Automatisch erkennen'], ['y2j', 'YAML → JSON'], ['j2y', 'JSON → YAML']] }, { k: 'i', l: 'Einrückung', t: 'select', v: '2', o: ['2', '4'] }, { k: 'sort', l: 'Schlüssel sortieren', t: 'check' }], sample: 'name: Yomi\nversion: 3\nlokal: true\nwerkzeuge:\n  - name: JSON Studio\n    kategorie: Daten\n  - name: CSV Studio\n    kategorie: Daten\nautor:\n  name: Alex\n  tags: [design, code]', k: 'yml konvertieren' }),
  T('json-minifier', 'JSON minifizieren', 'Leerraum entfernen und die Ersparnis sehen.', (t) => { if (!t.trim()) return ''; const m = JSON.stringify(parseJSON(t)); const a = new Blob([t]).size, b = new Blob([m]).size; return { kv: [['Ersparnis', a ? Math.round((1 - b / a) * 100) + ' %' : '–', 1], ['Vorher', fmtBytes(a)], ['Nachher', fmtBytes(b)]], text: m, name: 'daten.min.json' } }, { sample: SAMPLE_JSON, k: 'compress komprimieren' }),
  T('json-sort-keys', 'JSON-Schlüssel sortieren', 'Schlüssel auf jeder Ebene alphabetisch ordnen.', (t, o) => { if (!t.trim()) return ''; let v = sortKeys(parseJSON(t)); if (o.desc) { const rev = (x) => (Array.isArray(x) ? x.map(rev) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).reverse().map((k) => [k, rev(x[k])])) : x); v = rev(v) } return JSON.stringify(v, null, 2) }, { opts: [{ k: 'desc', l: 'Absteigend (Z–A)', t: 'check' }], sample: SAMPLE_JSON, outName: 'sortiert.json' }),
  T('json-flatten', 'JSON flach machen', 'Verschachtelte Objekte in Punkt-Pfade umwandeln.', (t, o) => (t.trim() ? JSON.stringify(flatten(parseJSON(t), o.sep, o.arr), null, 2) : ''), { opts: [{ k: 'sep', l: 'Trenner', v: '.' }, { k: 'arr', l: 'Array-Indizes', t: 'select', v: 'dot', o: [['dot', 'a.0.b'], ['bracket', 'a[0].b']] }], sample: SAMPLE_JSON, outName: 'flach.json' }),
  T('json-unflatten', 'JSON verschachteln', 'Punkt-Pfade zurück in verschachteltes JSON.', (t, o) => (t.trim() ? JSON.stringify(unflatten(parseJSON(t), o.sep), null, 2) : ''), { opts: [{ k: 'sep', l: 'Trenner', v: '.' }], sample: '{\n  "projekt": "Yomi",\n  "autor.name": "Alex",\n  "autor.tags.0": "design",\n  "autor.tags.1": "code",\n  "werkzeuge[0].name": "JSON Studio"\n}', outName: 'verschachtelt.json' }),
  T('json-escape', 'JSON-String escapen', 'Text in ein JSON-String-Literal verwandeln.', (t, o) => { const s = JSON.stringify(t); return o.ascii ? s.replace(/[\u007f-￿]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')) : o.quotes ? s : s.slice(1, -1) }, { opts: [{ k: 'quotes', l: 'Mit Anführungszeichen', t: 'check', v: true }, { k: 'ascii', l: 'Nicht-ASCII als \\uXXXX', t: 'check' }], sample: 'Zeile 1 mit "Zitat"\nZeile 2\tmit Tab – und Ümläuten' }),
  T('json-unescape', 'JSON-String entschlüsseln', 'Ein JSON-String-Literal zurück in normalen Text.', (t) => { if (!t.trim()) return ''; const s = t.trim(); return JSON.parse(/^".*"$/s.test(s) ? s : `"${s.replace(/(?<!\\)"/g, '\\"')}"`) }, { sample: '"Zeile 1 mit \\"Zitat\\"\\nZeile 2\\tmit Tab \\u2013 und \\u00dcml\\u00e4uten"' }),
  T('json-path', 'JSONPath-Tester', 'JSON mit $.store.book[*].title und Filtern abfragen.', (t, o) => { if (!t.trim()) return ''; const v = parseJSON(t); const r: any = JSONPath({ path: o.path, json: v, wrap: true, resultType: o.rt }); return { kv: [['Treffer', r.length, 1]], text: JSON.stringify(r, null, 2), name: 'treffer.json' } }, { opts: [{ k: 'path', l: 'Ausdruck', v: '$.store.book[?(@.price < 10)].title', w: 1 }, { k: 'rt', l: 'Ergebnis', t: 'select', v: 'value', o: [['value', 'Werte'], ['path', 'Pfade'], ['pointer', 'JSON Pointer']] }], sample: '{\n  "store": {\n    "book": [\n      { "title": "Momo", "author": "Michael Ende", "price": 9.5 },\n      { "title": "Der Process", "author": "Franz Kafka", "price": 12 },\n      { "title": "Effi Briest", "author": "Theodor Fontane", "price": 7.99 }\n    ],\n    "bicycle": { "color": "rot", "price": 199 }\n  }\n}', help: 'Beispiele: $..author (alle Autoren) · $.store.book[0] · $.store.book[-1:] · $..price · $.store.book[?(@.author.includes("Kafka"))]' }),
  T('json-to-typescript', 'JSON zu TypeScript', 'Interfaces aus einem JSON-Beispiel erzeugen.', (t, o) => (t.trim() ? toTS(parseJSON(t), o.name || 'Root') : ''), { opts: [{ k: 'name', l: 'Name des Haupttyps', v: 'Projekt' }], sample: SAMPLE_JSON, outName: 'typen.ts', k: 'interface types ts' }),
  T('csv-to-sql', 'CSV zu SQL', 'INSERT-Befehle (und CREATE TABLE) aus CSV.', (t, o) => { const r = csvIn(t, o.din); return toSQL(r.data.map((row) => Object.fromEntries(r.cols.map((c, i) => [c, typedVal(row[i])]))), o.table, { dialect: o.dia, create: o.create, batch: +o.batch || 100 }) }, { opts: [DOPT, { k: 'table', l: 'Tabelle', v: 'mitarbeiter' }, { k: 'dia', l: 'Dialekt', t: 'select', v: 'postgres', o: [['postgres', 'PostgreSQL'], ['mysql', 'MySQL'], ['sqlite', 'SQLite'], ['mssql', 'SQL Server']] }, { k: 'batch', l: 'Zeilen pro INSERT', t: 'number', v: 100 }, { k: 'create', l: 'CREATE TABLE erzeugen', t: 'check', v: true }], sample: SAMPLE_CSV, outName: 'import.sql' }),
  T('json-to-sql', 'JSON zu SQL', 'INSERT-Befehle aus einem Array von JSON-Objekten.', (t, o) => { let v = parseJSON(t); if (!Array.isArray(v)) v = [v]; return toSQL(v.map((r) => (o.flat ? flatten(r, '_') : r)), o.table, { dialect: o.dia, create: o.create, batch: +o.batch || 100 }) }, { opts: [{ k: 'table', l: 'Tabelle', v: 'daten' }, { k: 'dia', l: 'Dialekt', t: 'select', v: 'postgres', o: [['postgres', 'PostgreSQL'], ['mysql', 'MySQL'], ['sqlite', 'SQLite'], ['mssql', 'SQL Server']] }, { k: 'batch', l: 'Zeilen pro INSERT', t: 'number', v: 100 }, { k: 'create', l: 'CREATE TABLE erzeugen', t: 'check', v: true }, { k: 'flat', l: 'Verschachtelte Felder flach machen', t: 'check', v: true }], sample: '[\n  {"id": 1, "name": "Anna", "aktiv": true, "adresse": {"stadt": "Köln"}},\n  {"id": 2, "name": "O\'Neil", "aktiv": false, "adresse": {"stadt": "Wien"}}\n]', outName: 'import.sql' }),
  C('mock-csv', 'Test-CSV erzeugen', 'Synthetische CSV-Datensätze aus einem Schema.', [
    { k: 'preset', l: 'Vorlage', t: 'select', v: 'Mitarbeitende', o: Object.keys(PRESETS) }, { k: 'n', l: 'Zeilen', t: 'number', v: 50, min: 1, max: 100000 },
    { k: 'd', l: 'Trennzeichen', t: 'select', v: ',', o: DELIMS }, { k: 'schema', l: 'Eigenes Schema (Feld:Typ pro Zeile; leer = Vorlage)', t: 'textarea', w: 1, rows: 5, hint: 'Typen: ' + TYPES.join(', ') },
  ], (o) => { const rows = generate(parseSchema(o.schema || PRESETS[o.preset]), Math.min(100000, +o.n || 1)); return { kv: [['Zeilen', rows.length, 1]], text: toCSV(rows, o.d), name: 'testdaten.csv' } }, { regen: 1, k: 'fake dummy' }),
]
