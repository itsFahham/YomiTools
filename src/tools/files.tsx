import { useMemo, useState } from 'react'
import { Drop, KV, Table, Out, Field, download, zipAndDownload, fmtBytes, relPath, toast, useForm, Form } from '../lib/ui.tsx'
import { sniffFile, sniffBytes, extMatches, CATEGORY, hexDump } from '../lib/magic.ts'
import { md5, digest, crc32 } from '../lib/crypto.ts'
import { hex, encryptBytes, decryptBytes } from '../lib/textfx.ts'

const extOf = (n) => (n.match(/\.([^./]+)$/) || [])[1]?.toLowerCase() || ''
const loadZip = async () => (await import('jszip')).default
const IMG = /^(png|jpe?g|gif|webp|bmp|svg|avif|ico)$/
const TXT = /^(txt|md|json|csv|tsv|xml|html?|css|js|mjs|ts|jsx|tsx|py|rb|go|rs|java|c|h|cpp|sh|ya?ml|toml|ini|log|sql|svg|env|gitignore|srt|vtt)$/

function Bar({ rows, total }: any) {
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {rows.map(([label, v, extra]) => (
        <div key={label}>
          <div className="row" style={{ justifyContent: 'space-between', fontSize: 13 }}><span style={{ wordBreak: 'break-all' }}>{label}</span><span className="num note">{extra}</span></div>
          <div style={{ height: 6, background: 'var(--panel2)', borderRadius: 4, overflow: 'hidden', marginTop: 3 }}><div style={{ width: (total ? (v / total) * 100 : 0) + '%', height: '100%', background: 'var(--acc)' }} /></div>
        </div>
      ))}
    </div>
  )
}

/* ── Datei-Inspektor ── */
function FileInspector() {
  const [r, setR] = useState<any>(null)
  const go = async ([f]) => {
    const buf = new Uint8Array(await f.arrayBuffer())
    const t = sniffBytes(buf.subarray(0, 8192), f.name)
    const [sha1, sha256] = await Promise.all([digest('SHA-1', buf), digest('SHA-256', buf)])
    let extra = []
    if (t.mime.startsWith('image/') && t.ext !== 'heic' && t.ext !== 'psd' && t.ext !== 'tif') {
      try { const bmp = await createImageBitmap(f); extra.push(['Abmessungen', `${bmp.width} × ${bmp.height} px`]) } catch { /* nicht dekodierbar */ }
    }
    if (/^(audio|video)\//.test(t.mime)) {
      const url = URL.createObjectURL(f)
      const el = document.createElement(t.mime.startsWith('video') ? 'video' : 'audio')
      el.preload = 'metadata'; el.src = url
      await new Promise<any>((res) => { el.onloadedmetadata = res; el.onerror = res; setTimeout(res, 3000) })
      if (isFinite(el.duration)) extra.push(['Dauer', `${Math.floor(el.duration / 60)}:${String(Math.round(el.duration % 60)).padStart(2, '0')} min`])
      if (el instanceof HTMLVideoElement && el.videoWidth) extra.push(['Video', `${el.videoWidth} × ${el.videoHeight} px`])
      URL.revokeObjectURL(url)
    }
    let text = null
    if (t.mime.startsWith('text') || ['json', 'svg', 'xml', 'csv', 'md'].includes(t.ext)) {
      const s = new TextDecoder().decode(buf)
      text = s.slice(0, 4000)
      extra.push(['Zeilen', s.split('\n').length.toLocaleString('de-DE')], ['Zeichen', s.length.toLocaleString('de-DE')])
    }
    const match = extMatches(f.name, t)
    setR({ f, t, md5: md5(buf), sha1: hex(new Uint8Array(sha1)), sha256: hex(new Uint8Array(sha256)), crc: crc32(buf), extra, text, match, dump: hexDump(buf, 0, 512) })
  }
  return (
    <>
      <Drop onFiles={go} label="Beliebige Datei ablegen" />
      {r && (
        <div style={{ display: 'grid', gap: 14, marginTop: 14 }}>
          <KV items={[['Erkannter Typ', r.t.label, 1], ['Dateiname', r.f.name], ['Größe', `${fmtBytes(r.f.size)} (${r.f.size.toLocaleString('de-DE')} Byte)`], ['MIME (erkannt)', r.t.mime], ['MIME (Browser)', r.f.type || '–'], ['Endung passt', r.match == null ? '–' : r.match ? 'Ja' : `Nein – eigentlich .${r.t.ext}`], ['Zuletzt geändert', new Date(r.f.lastModified).toLocaleString('de-DE')], ...r.extra]} />
          <Table head={['Prüfsumme', 'Wert']} rows={[['MD5', r.md5], ['SHA-1', r.sha1], ['SHA-256', r.sha256], ['CRC32', r.crc]].map(([k, v]) => [k, <code key={k} style={{ wordBreak: 'break-all' }}>{v}</code>])} />
          <div><h2 style={{ marginTop: 0 }}>Die ersten 512 Byte</h2><pre className="out mono" style={{ fontSize: 12, overflow: 'auto' }}>{r.dump}</pre></div>
          {r.text && <div><h2 style={{ marginTop: 0 }}>Textvorschau</h2><Out text={r.text} /></div>}
        </div>
      )}
    </>
  )
}

/* ── ZIP öffnen / durchsuchen ── */
function ZipView({ def }: any) {
  const extract = !!def.extract
  const [zip, setZip] = useState<any>(null)
  const [name, setName] = useState('')
  const [sel, setSel] = useState(new Set())
  const [q, setQ] = useState('')
  const [prev, setPrev] = useState<any>(null)
  const [err, setErr] = useState<any>(null)
  const open = async ([f]) => {
    setErr(null); setPrev(null)
    try {
      const JSZip = await loadZip()
      const z = await JSZip.loadAsync(f)
      setZip(z); setName(f.name.replace(/\.[^.]+$/, '')); setSel(new Set())
    } catch (e) { setErr('Kein lesbares ZIP-Archiv: ' + e.message) }
  }
  const entries = useMemo(() => (zip ? Object.values(zip.files as Record<string, any>).filter((e) => !e.dir) : []), [zip])
  const shown = entries.filter((e) => !q || e.name.toLowerCase().includes(q.toLowerCase()))
  const total: number = entries.reduce((a: number, e: any) => a + (e._data?.uncompressedSize || 0), 0)
  const packed: number = entries.reduce((a: number, e: any) => a + (e._data?.compressedSize || 0), 0)
  const save = async (list) => {
    if (list.length === 1) { const e = list[0]; download(await e.async('blob'), e.name.split('/').pop()); return }
    const files = await Promise.all(list.map(async (e) => ({ name: e.name, data: await e.async('uint8array') })))
    await zipAndDownload(files, `${name}-auswahl.zip`)
  }
  const preview = async (e) => {
    const ext = extOf(e.name)
    if (IMG.test(ext)) setPrev({ name: e.name, img: URL.createObjectURL(new Blob([await e.async('uint8array')], { type: ext === 'svg' ? 'image/svg+xml' : 'image/' + ext })) })
    else if (TXT.test(ext) || !ext) setPrev({ name: e.name, text: (await e.async('string')).slice(0, 20000) })
    else setPrev({ name: e.name, text: hexDump(await e.async('uint8array'), 0, 512) })
  }
  return (
    <>
      <Drop onFiles={open} accept=".zip,.docx,.xlsx,.pptx,.epub,.jar,.apk,.odt,.ods,application/zip" label="ZIP-Archiv ablegen" small={!!zip} />
      {err && <div className="err" style={{ marginTop: 12 }}>{err}</div>}
      {zip && (
        <div style={{ display: 'grid', gap: 12, marginTop: 14 }}>
          <KV items={[['Dateien', entries.length, 1], ['Entpackt', fmtBytes(total)], ['Gepackt', fmtBytes(packed)], ['Kompression', total ? Math.round((1 - packed / total) * 100) + ' %' : '–']]} />
          <div className="row">
            <input aria-label="Dateien filtern …" type="search" placeholder="Dateien filtern …" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1, minWidth: 200 }} />
            {extract && <>
              <button className="btn" onClick={() => setSel(sel.size === shown.length ? new Set() : new Set(shown.map((e) => e.name)))}>{sel.size === shown.length && shown.length ? 'Keine' : 'Alle'} auswählen</button>
              <button className="btn p" disabled={!sel.size} onClick={() => save(entries.filter((e) => sel.has(e.name)))}>{sel.size ? `${sel.size} entpacken` : 'Auswahl entpacken'}</button>
            </>}
          </div>
          <Table head={[extract ? '' : '#', 'Datei', 'Größe', 'Gepackt', 'Geändert', '']} rows={shown.slice(0, 1500).map((e, i) => [
            extract ? <input key="c" type="checkbox" checked={sel.has(e.name)} onChange={() => { const s = new Set(sel); s.has(e.name) ? s.delete(e.name) : s.add(e.name); setSel(s) }} /> : i + 1,
            <span key="n" style={{ wordBreak: 'break-all' }}>{e.name}</span>, fmtBytes(e._data?.uncompressedSize || 0), fmtBytes(e._data?.compressedSize || 0), e.date ? e.date.toLocaleDateString('de-DE') : '–',
            <span key="b" className="row" style={{ flexWrap: 'nowrap' }}><button className="btn sm" onClick={() => preview(e)}>Ansehen</button><button className="btn sm" onClick={() => save([e])}>Laden</button></span>,
          ])} />
          {prev && (
            <div className="box">
              <div className="io-head"><b>{prev.name}</b><span className="sp" /><button className="btn sm" onClick={() => setPrev(null)}>Schließen</button></div>
              {prev.img ? <img src={prev.img} alt="" style={{ maxWidth: '100%', maxHeight: 420 }} /> : <pre className="out mono" style={{ maxHeight: 420, overflow: 'auto', fontSize: 12 }}>{prev.text}</pre>}
            </div>
          )}
        </div>
      )}
    </>
  )
}

/* ── ZIP erstellen ── */
const ZS = [{ k: 'name', l: 'Name des Archivs', v: 'archiv' }, { k: 'lvl', l: 'Kompression', t: 'select', v: '6', o: [['0', 'Keine (nur speichern)'], ['3', 'Schnell'], ['6', 'Normal'], ['9', 'Maximal']] }, { k: 'flat', l: 'Ordnerstruktur verwerfen', t: 'check' }]
function ZipCreate() {
  const [files, setFiles] = useState([])
  const [o, set] = useForm(ZS)
  const [busy, setBusy] = useState(false)
  const make = async () => {
    setBusy(true)
    try {
      const JSZip = await loadZip(); const z = new JSZip()
      const used = new Set()
      for (const f of files) {
        let p = o.flat ? f.name : relPath(f)
        while (used.has(p)) p = p.replace(/(\.[^.]+)?$/, (m) => '-' + Math.random().toString(36).slice(2, 5) + m)
        used.add(p)
        z.file(p, f, { date: new Date(f.lastModified) })
      }
      const blob = await z.generateAsync({ type: 'blob', compression: o.lvl === '0' ? 'STORE' : 'DEFLATE', compressionOptions: { level: +o.lvl } })
      download(blob, (o.name || 'archiv') + '.zip')
      toast(`ZIP erstellt: ${fmtBytes(blob.size)}`)
    } finally { setBusy(false) }
  }
  const total = files.reduce((a, f) => a + f.size, 0)
  return (
    <>
      <Drop onFiles={(fs) => setFiles([...files, ...fs])} multiple label="Dateien oder Ordner hierher ziehen" small={!!files.length} />
      <label className="btn sm ghost" style={{ marginTop: 8, cursor: 'pointer' }}>Ordner wählen …<input type="file" hidden webkitdirectory="" directory="" onChange={(e) => { setFiles([...files, ...e.target.files]); e.target.value = '' }} /></label>
      {files.length > 0 && (
        <div style={{ display: 'grid', gap: 12, marginTop: 12 }}>
          <Form spec={ZS} vals={o} set={set} />
          <div className="row"><button className="btn p" onClick={make} disabled={busy}>{busy ? 'Packe …' : `ZIP erstellen (${files.length} Dateien, ${fmtBytes(total)})`}</button><button className="btn" onClick={() => setFiles([])}>Leeren</button></div>
          <Table head={['Pfad', 'Größe', '']} rows={files.slice(0, 500).map((f, i) => [relPath(f), fmtBytes(f.size), <button key={i} className="btn sm ghost" onClick={() => setFiles(files.filter((_, j) => j !== i))}>Entfernen</button>])} />
        </div>
      )}
    </>
  )
}

/* ── Typ-Erkennung für viele Dateien ── */
const typeRun = async (files) => {
  const rows = []
  let mism = 0
  for (const f of files) {
    const t = await sniffFile(f)
    const m = extMatches(f.name, t)
    if (m === false) mism++
    rows.push([f.name, t.label, t.ext ? '.' + t.ext : '–', t.mime, m == null ? '–' : m ? '✓' : `✗ sollte .${t.ext} sein`])
  }
  return { kv: [['Dateien', files.length, 1], ['Endung passt nicht', mism]], table: { head: ['Datei', 'Erkannt', 'Endung', 'MIME', 'Passt?'], rows } }
}

/* ── Ordner-Analyse ── */
function analyze(files, mode?) {
  const total = files.reduce((a, f) => a + f.size, 0)
  const by = (keyFn) => {
    const m = new Map()
    for (const f of files) { const k = keyFn(f); const v = m.get(k) || { n: 0, s: 0 }; v.n++; v.s += f.size; m.set(k, v) }
    return [...m.entries()].sort((a, b) => b[1].s - a[1].s)
  }
  const types = by((f) => (extOf(f.name) ? '.' + extOf(f.name) : '(ohne Endung)'))
  const cats = by((f) => CATEGORY(extOf(f.name), f.type))
  const dirs = by((f) => { const p = relPath(f).split('/'); return p.length > 2 ? p.slice(0, 2).join('/') + '/' : p.length > 1 ? p[0] + '/' : '(oberste Ebene)' })
  const biggest = [...files].sort((a, b) => b.size - a.size).slice(0, 25)
  return { total, types, cats, dirs, biggest, mode }
}
function FolderTool({ def }: any) {
  const [r, setR] = useState<any>(null)
  const go = (fs) => setR({ files: fs, ...analyze(fs) })
  return (
    <>
      <Drop onFiles={go} multiple dir label="Ordner wählen oder hierher ziehen" small={!!r} />
      {r && (
        <div style={{ display: 'grid', gap: 16, marginTop: 14 }}>
          <KV items={[[def.mode === 'size' ? 'Gesamtgröße' : 'Dateien', def.mode === 'size' ? fmtBytes(r.total) : r.files.length.toLocaleString('de-DE'), 1], [def.mode === 'size' ? 'Dateien' : 'Gesamtgröße', def.mode === 'size' ? r.files.length.toLocaleString('de-DE') : fmtBytes(r.total)], ['Dateitypen', r.types.length], ['Durchschnitt', fmtBytes(r.total / Math.max(1, r.files.length))]]} />
          <div className="two">
            <div className="box"><h2 style={{ marginTop: 0 }}>Nach Art</h2><Bar total={def.mode === 'size' ? r.total : r.files.length} rows={r.cats.map(([k, v]) => [k, def.mode === 'size' ? v.s : v.n, `${v.n} · ${fmtBytes(v.s)}`])} /></div>
            <div className="box"><h2 style={{ marginTop: 0 }}>{def.mode === 'size' ? 'Nach Ordner' : 'Nach Endung'}</h2><Bar total={def.mode === 'size' ? r.total : r.files.length} rows={(def.mode === 'size' ? r.dirs : r.types).slice(0, 15).map(([k, v]) => [k, def.mode === 'size' ? v.s : v.n, `${v.n} · ${fmtBytes(v.s)}`])} /></div>
          </div>
          {def.mode === 'size'
            ? <div><h2>Größte Dateien</h2><Table head={['Datei', 'Größe', 'Anteil']} rows={r.biggest.map((f) => [relPath(f), fmtBytes(f.size), (r.total ? (f.size / r.total * 100).toFixed(1) : 0) + ' %'])} /></div>
            : <div><h2>Alle Endungen</h2><Table head={['Endung', 'Art', 'Anzahl', 'Größe']} rows={r.types.map(([k, v]) => [k, CATEGORY(k.slice(1)), v.n, fmtBytes(v.s)])} /></div>}
        </div>
      )}
    </>
  )
}

/* ── Stapel-Umbenennen ── */
function BatchRename() {
  const [files, setFiles] = useState([])
  const S = [
    { k: 'pat', l: 'Muster', v: '{name}', w: 1, hint: 'Platzhalter: {name} {n} {ext} {datum} {zeit} {orig} – z. B. Urlaub-{n}' },
    { k: 'start', l: 'Zähler beginnt bei', t: 'number', v: 1 },
    { k: 'pad', l: 'Stellen', t: 'number', v: 3, min: 1, max: 8 },
    { k: 'find', l: 'Suchen' }, { k: 'rep', l: 'Ersetzen durch' },
    { k: 'rx', l: 'Suchen als regulärer Ausdruck', t: 'check' },
    { k: 'case', l: 'Schreibweise', t: 'select', v: 'keep', o: [['keep', 'Unverändert'], ['lower', 'klein'], ['upper', 'GROSS'], ['title', 'Titel'], ['slug', 'url-freundlich']] },
    { k: 'sort', l: 'Reihenfolge', t: 'select', v: 'name', o: [['name', 'Nach Name'], ['date', 'Nach Datum'], ['size', 'Nach Größe'], ['drop', 'Wie abgelegt']] },
    { k: 'extcase', l: 'Endung klein schreiben', t: 'check', v: true },
  ]
  const [o, set] = useForm(S)
  const plan = useMemo(() => {
    const list = [...files]
    if (o.sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }))
    if (o.sort === 'date') list.sort((a, b) => a.lastModified - b.lastModified)
    if (o.sort === 'size') list.sort((a, b) => a.size - b.size)
    const used = new Set()
    return list.map((f, i) => {
      const e = extOf(f.name), base = e ? f.name.slice(0, -(e.length + 1)) : f.name
      let b = base
      if (o.find) { try { b = o.rx ? b.replace(new RegExp(o.find, 'g'), o.rep || '') : b.split(o.find).join(o.rep || '') } catch { /* ungültiger Ausdruck */ } }
      const d = new Date(f.lastModified)
      let out = (o.pat || '{name}').replace(/\{name\}/g, b).replace(/\{orig\}/g, base).replace(/\{n\}/g, String((+o.start || 0) + i).padStart(+o.pad || 1, '0')).replace(/\{ext\}/g, e).replace(/\{datum\}/g, d.toISOString().slice(0, 10)).replace(/\{zeit\}/g, d.toTimeString().slice(0, 8).replace(/:/g, '-'))
      if (o.case === 'lower') out = out.toLowerCase()
      if (o.case === 'upper') out = out.toUpperCase()
      if (o.case === 'title') out = out.toLowerCase().replace(/(^|[\s_-])(\p{L})/gu, (m, a, c) => a + c.toUpperCase())
      if (o.case === 'slug') out = out.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
      out = out.replace(/[\\/:*?"<>|]/g, '_') || 'datei'
      let full = e ? `${out}.${o.extcase ? e.toLowerCase() : e}` : out
      let k = 2
      while (used.has(full.toLowerCase())) full = e ? `${out}-${k++}.${e}` : `${out}-${k++}`
      used.add(full.toLowerCase())
      return [f, full]
    })
  }, [files, o])
  return (
    <>
      <Drop onFiles={(fs) => setFiles([...files, ...fs])} multiple label="Dateien ablegen" small={!!files.length} />
      <div style={{ marginTop: 12 }}><Form spec={S} vals={o} set={set} /></div>
      {files.length > 0 && (
        <div style={{ display: 'grid', gap: 12 }}>
          <div className="row"><button className="btn p" onClick={() => zipAndDownload(plan.map(([f, n]) => ({ name: n, data: f })), 'umbenannt.zip')}>Als ZIP herunterladen</button><button className="btn" onClick={() => setFiles([])}>Leeren</button></div>
          <Table head={['Vorher', 'Nachher']} rows={plan.map(([f, n]) => [f.name, <b key="n">{n}</b>])} />
        </div>
      )}
    </>
  )
}

/* ── Duplikate ── */
async function dupRun(files) {
  const bySize = new Map()
  for (const f of files) { const a = bySize.get(f.size) || []; a.push(f); bySize.set(f.size, a) }
  const groups = []
  for (const [, arr] of bySize) {
    if (arr.length < 2) continue
    const byHash = new Map()
    for (const f of arr) { const h = hex(new Uint8Array(await digest('SHA-256', new Uint8Array(await f.arrayBuffer())))); const a = byHash.get(h) || []; a.push(f); byHash.set(h, a) }
    for (const [h, g] of byHash) if (g.length > 1) groups.push([h, g])
  }
  const wasted = groups.reduce((a, [, g]) => a + g[0].size * (g.length - 1), 0)
  if (!groups.length) return { kv: [['Geprüft', files.length, 1], ['Duplikate', 0]], text: 'Keine identischen Dateien gefunden.' }
  return {
    kv: [['Gruppen mit Duplikaten', groups.length, 1], ['Überzählige Dateien', groups.reduce((a, [, g]) => a + g.length - 1, 0)], ['Verschwendeter Platz', fmtBytes(wasted)], ['Geprüft', files.length]],
    table: { head: ['Gruppe', 'Datei', 'Größe', 'SHA-256'], rows: groups.flatMap(([h, g], gi) => g.map((f, i) => [i ? '' : gi + 1, relPath(f), fmtBytes(f.size), i ? '' : <code key="h">{h.slice(0, 16)}…</code>])) },
  }
}

/* ── Zwei Dateien vergleichen ── */
function FileCompare() {
  const [a, setA] = useState<any>(null), [b, setB] = useState<any>(null)
  const [r, setR] = useState<any>(null)
  const cmp = async (fa = a, fb = b) => {
    if (!fa || !fb) return
    const [x, y] = await Promise.all([fa.arrayBuffer(), fb.arrayBuffer()]).then((v) => v.map((q) => new Uint8Array(q)))
    const [hx, hy] = await Promise.all([digest('SHA-256', x), digest('SHA-256', y)]).then((v) => v.map((q) => hex(new Uint8Array(q))))
    let first = -1, diff = 0
    const n = Math.min(x.length, y.length)
    for (let i = 0; i < n; i++) if (x[i] !== y[i]) { if (first < 0) first = i; diff++ }
    diff += Math.abs(x.length - y.length)
    if (first < 0 && x.length !== y.length) first = n
    setR({ same: hx === hy, first, diff, hx, hy, x, y })
  }
  return (
    <>
      <div className="two">
        <div><div className="io-head">Datei A</div><Drop onFiles={([f]) => { setA(f); cmp(f, b) }} small label={a ? a.name : 'Erste Datei'} /></div>
        <div><div className="io-head">Datei B</div><Drop onFiles={([f]) => { setB(f); cmp(a, f) }} small label={b ? b.name : 'Zweite Datei'} /></div>
      </div>
      {r && (
        <div style={{ display: 'grid', gap: 12, marginTop: 14 }}>
          <KV items={[['Ergebnis', r.same ? 'Identisch ✓' : 'Unterschiedlich ✗', 1], ['Größe A', fmtBytes(a.size)], ['Größe B', fmtBytes(b.size)], ['Abweichende Bytes', r.diff.toLocaleString('de-DE')], ['Erster Unterschied', r.first < 0 ? '–' : `Offset ${r.first} (0x${r.first.toString(16)})`]]} />
          <Table head={['', 'SHA-256']} rows={[['A', <code key="a" style={{ wordBreak: 'break-all' }}>{r.hx}</code>], ['B', <code key="b" style={{ wordBreak: 'break-all' }}>{r.hy}</code>]]} />
          {!r.same && r.first >= 0 && (
            <div className="two">
              <div><div className="io-head">A ab Unterschied</div><pre className="out mono" style={{ fontSize: 11.5, overflow: 'auto' }}>{hexDump(r.x.subarray(r.first & ~15, (r.first & ~15) + 128), r.first & ~15, 128)}</pre></div>
              <div><div className="io-head">B ab Unterschied</div><pre className="out mono" style={{ fontSize: 11.5, overflow: 'auto' }}>{hexDump(r.y.subarray(r.first & ~15, (r.first & ~15) + 128), r.first & ~15, 128)}</pre></div>
            </div>
          )}
        </div>
      )}
    </>
  )
}

/* ── Verschlüsseln ── */
const MAGIC = new TextEncoder().encode('YFN1')
function wrapName(name, data) {
  const n = new TextEncoder().encode(name)
  const out = new Uint8Array(4 + 2 + n.length + data.length)
  out.set(MAGIC); out[4] = n.length >> 8; out[5] = n.length & 255; out.set(n, 6); out.set(data, 6 + n.length)
  return out
}
function unwrapName(u8, fallback) {
  if (u8.length > 6 && MAGIC.every((b, i) => u8[i] === b)) { const l = (u8[4] << 8) | u8[5]; return [new TextDecoder().decode(u8.subarray(6, 6 + l)), u8.subarray(6 + l)] }
  return [fallback, u8]
}
function Crypt({ def }: any) {
  const enc = def.mode === 'enc'
  const [files, setFiles] = useState([])
  const [pw, setPw] = useState(''), [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false), [err, setErr] = useState<any>(null), [done, setDone] = useState<any>(null)
  const go = async () => {
    setErr(null); setDone(null)
    if (!pw) return setErr('Bitte ein Passwort eingeben.')
    if (enc && pw !== pw2) return setErr('Die Passwörter stimmen nicht überein.')
    setBusy(true)
    try {
      const out = []
      for (const f of files) {
        const u8 = new Uint8Array(await f.arrayBuffer())
        if (enc) out.push({ name: f.name + '.enc', data: await encryptBytes(wrapName(f.name, u8), pw) })
        else { const [n, d] = unwrapName(await decryptBytes(u8, pw), f.name.replace(/\.enc$/i, '')); out.push({ name: n, data: d }) }
      }
      if (out.length === 1) download(out[0].data, out[0].name)
      else await zipAndDownload(out, enc ? 'verschluesselt.zip' : 'entschluesselt.zip')
      setDone(out)
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  return (
    <>
      <Drop onFiles={(fs) => { setFiles(fs); setDone(null) }} multiple accept={enc ? undefined : '.enc'} label={enc ? 'Dateien zum Verschlüsseln ablegen' : '.enc-Datei ablegen'} small={!!files.length} />
      {files.length > 0 && <div className="flist">{files.map((f, i) => <span key={i}>{f.name} · {fmtBytes(f.size)}</span>)}</div>}
      <div className="form" style={{ marginTop: 12 }}>
        <Field f={{ k: 'pw', l: 'Passwort', t: 'password' }} value={pw} set={(_, v) => setPw(v)} />
        {enc && <Field f={{ k: 'pw2', l: 'Passwort wiederholen', t: 'password' }} value={pw2} set={(_, v) => setPw2(v)} />}
      </div>
      <div className="row" style={{ margin: '12px 0' }}><button className="btn p" disabled={!files.length || busy} onClick={go}>{busy ? 'Bitte warten …' : enc ? 'Verschlüsseln & herunterladen' : 'Entschlüsseln & herunterladen'}</button></div>
      {err && <div className="err">{err}</div>}
      {done && <div className="note ok">Fertig: {done.map((d) => d.name).join(', ')}</div>}
      <p className="note">{enc ? 'AES-256-GCM, Schlüssel per PBKDF2 (250.000 Runden) aus dem Passwort. Ohne Passwort ist die Datei nicht wiederherstellbar.' : 'Öffnet Dateien, die mit „Datei verschlüsseln“ erstellt wurden. Der ursprüngliche Dateiname wird wiederhergestellt.'}</p>
    </>
  )
}

export default [
  { slug: 'file-inspector', name: 'Datei-Inspektor', desc: 'Typ, Signatur, Prüfsummen und Hex-Ansicht jeder Datei.', C: FileInspector, top: 1, k: 'magic bytes hash info' },
  { slug: 'zip-tool', name: 'ZIP entpacken', desc: 'ZIP durchsuchen und ausgewählte Dateien entpacken.', C: ZipView, extract: 1, top: 1, k: 'unzip extrahieren archiv' },
  { slug: 'zip-create', name: 'ZIP erstellen', desc: 'Dateien und Ordner zu einem ZIP bündeln.', C: ZipCreate, k: 'packen archiv komprimieren' },
  { slug: 'file-type-detector', name: 'Dateityp erkennen', desc: 'Dateien am Inhalt erkennen – nicht am Namen.', kind: 'file', multi: 1, auto: 1, run: typeRun, k: 'endung mime falsch' },
  { slug: 'file-size-analyzer', name: 'Speicherplatz-Analyse', desc: 'Sieh, was in einem Ordner den Platz belegt.', C: FolderTool, mode: 'size', k: 'ordner größe' },
  { slug: 'batch-rename', name: 'Stapel-Umbenennen', desc: 'Viele Dateien nach Muster umbenennen und als ZIP laden.', C: BatchRename, k: 'umbenennen massen' },
  { slug: 'duplicate-files', name: 'Doppelte Dateien finden', desc: 'Identische Dateien anhand des Inhalts finden.', kind: 'file', multi: 1, button: 'Duplikate suchen', run: dupRun, help: 'Tipp: Ganzen Ordner hierher ziehen.', k: 'duplikate gleich hash' },
  { slug: 'file-compare', name: 'Dateien vergleichen', desc: 'Prüfen, ob zwei Dateien Byte für Byte gleich sind.', C: FileCompare, k: 'binär diff identisch' },
  { slug: 'folder-inspector', name: 'Ordner-Übersicht', desc: 'Dateien eines Ordners nach Typ zählen.', C: FolderTool, mode: 'count', k: 'ordner statistik' },
  { slug: 'zip-browser', name: 'Archiv ansehen', desc: 'In ZIP-Dateien schauen, ohne zu entpacken.', C: ZipView, k: 'zip inhalt vorschau' },
  { slug: 'encrypt-file', name: 'Datei verschlüsseln', desc: 'Jede Datei mit Passwort schützen (AES-256-GCM).', C: Crypt, mode: 'enc', k: 'passwort schutz aes' },
  { slug: 'decrypt-file', name: 'Datei entschlüsseln', desc: '.enc-Dateien aus „Datei verschlüsseln“ öffnen.', C: Crypt, mode: 'dec', k: 'passwort öffnen aes' },
]
