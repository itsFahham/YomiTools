// Minimaler XLSX-Leser: Blattnamen, Zellwerte, Datumsformate. Keine Formeln, keine Formatierung.

const xml = (s) => new DOMParser().parseFromString(s, 'application/xml')
const kids = (el, name) => [...el.getElementsByTagName(name)]

/* "BC12" → { c: 54, r: 11 } (nullbasiert) */
export function cellRef(ref) {
  const m = /^([A-Z]+)(\d+)$/.exec(ref)
  if (!m) return null
  let c = 0
  for (const ch of m[1]) c = c * 26 + (ch.charCodeAt(0) - 64)
  return { c: c - 1, r: +m[2] - 1 }
}

/* Excel-Seriennummer → Datum (1900-System) */
export function serialDate(n) {
  const ms = Math.round((n - 25569) * 86400000)
  return new Date(ms)
}
export function fmtDate(d: Date, time = false) {
  const p = (x) => String(x).padStart(2, '0')
  const s = `${p(d.getUTCDate())}.${p(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`
  return time ? `${s} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}` : s
}

const DATE_IDS = new Set([14, 15, 16, 17, 22, 27, 30, 36, 45, 46, 47, 50, 57])
export function isDateFormat(code) {
  const c = code.replace(/\[[^\]]*\]|"[^"]*"|\\./g, '')
  return /[dmyhs]/i.test(c) && !/^[#0.,%\s]*$/.test(c)
}

function styles(doc) {
  if (!doc) return []
  const custom: Record<string, any> = {}
  for (const f of kids(doc, 'numFmt')) custom[+f.getAttribute('numFmtId')] = f.getAttribute('formatCode') || ''
  const xfs = doc.getElementsByTagName('cellXfs')[0]
  if (!xfs) return []
  return kids(xfs, 'xf').map((x) => {
    const id = +(x.getAttribute('numFmtId') || 0)
    const code = custom[id]
    return code != null ? (isDateFormat(code) ? (/[hs]/i.test(code.replace(/\[[^\]]*\]|"[^"]*"/g, '')) ? 'dt' : 'd') : '') : DATE_IDS.has(id) ? (id === 22 ? 'dt' : 'd') : ''
  })
}

const text = (el) => kids(el, 't').map((t) => t.textContent).join('')

/* Ein Blatt-XML in ein Zeilen-Array umwandeln */
export function parseSheet(sheetXml, shared = [], st = []) {
  const doc = xml(sheetXml), rows = []
  let width = 0
  for (const c of kids(doc, 'c')) {
    const pos = cellRef(c.getAttribute('r') || '')
    if (!pos) continue
    const t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0]?.textContent
    let val = ''
    if (t === 's') val = shared[+v] ?? ''
    else if (t === 'inlineStr') val = text(c)
    else if (t === 'b') val = v === '1' ? 'WAHR' : 'FALSCH'
    else if (t === 'str' || t === 'e') val = v ?? ''
    else if (v != null && v !== '') {
      const kind = st[+(c.getAttribute('s') || 0)]
      const n = +v
      val = kind ? fmtDate(serialDate(n), kind === 'dt') : String(Number.isInteger(n) ? n : +n.toPrecision(12)).replace('.', ',')
    }
    if (val === '') continue
    ;(rows[pos.r] ||= [])[pos.c] = val
    width = Math.max(width, pos.c + 1)
  }
  const out = []
  for (let r = 0; r < rows.length; r++) out.push(Array.from({ length: width }, (_, i) => rows[r]?.[i] ?? ''))
  while (out.length && out[out.length - 1].every((x) => x === '')) out.pop()
  return out
}

/* ArrayBuffer → [{ name, rows }] */
export async function readXlsx(buf) {
  const { default: JSZip } = await import('jszip')
  let zip
  try { zip = await JSZip.loadAsync(buf) } catch { throw new Error('Keine gültige XLSX-Datei.') }
  const read = (p) => zip.file(p)?.async('string')
  const wb = await read('xl/workbook.xml')
  if (!wb) throw new Error('Keine gültige XLSX-Datei (workbook.xml fehlt).')
  const rels = xml((await read('xl/_rels/workbook.xml.rels')) || '<r/>')
  const target: Record<string, any> = {}
  for (const r of kids(rels, 'Relationship')) target[r.getAttribute('Id')] = r.getAttribute('Target')
  const ss = await read('xl/sharedStrings.xml')
  const shared = ss ? kids(xml(ss), 'si').map(text) : []
  const stx = await read('xl/styles.xml')
  const st = styles(stx ? xml(stx) : null)
  const out = []
  for (const s of kids(xml(wb), 'sheet')) {
    const id = s.getAttribute('r:id') || s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')
    let t = target[id] || ''
    t = t.startsWith('/') ? t.slice(1) : 'xl/' + t.replace(/^\.\//, '')
    const x = await read(t)
    if (x) out.push({ name: s.getAttribute('name') || `Blatt ${out.length + 1}`, rows: parseSheet(x, shared, st) })
  }
  return out
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
export function sheetsToHtml(sheets, { headers = true }: Record<string, any> = {}) {
  return sheets.filter((s) => s.rows.length).map((s) => {
    const [h, ...rest] = s.rows
    const body = (headers ? rest : s.rows).map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')
    const head = headers ? `<thead><tr>${h.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead>` : ''
    return `<h2>${esc(s.name)}</h2><table>${head}<tbody>${body}</tbody></table>`
  }).join('')
}
