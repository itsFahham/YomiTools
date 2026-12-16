import { LOREM } from './textfx.ts'

const R = Math.random
const ri = (a, b) => Math.floor(R() * (b - a + 1)) + a
const pk = (a) => a[Math.floor(R() * a.length)]
const FIRST = 'Anna Ben Clara David Emma Felix Greta Hannes Ida Jonas Klara Leon Mia Noah Olivia Paul Quentin Rosa Samuel Tilda Ulrich Vera Wim Yara Zoe Aiko Hiro Sofia Luca Mateo Amara Kofi Lena Omar Priya Ravi Sara Tom Uma'.split(' ')
const LAST = 'Müller Schmidt Schneider Fischer Weber Meyer Wagner Becker Schulz Hoffmann Koch Richter Klein Wolf Neumann Schwarz Braun Zimmermann Krüger Hartmann Lange Werner Tanaka Sato Rossi Garcia Novak Jensen Silva Okafor Patel Kim'.split(' ')
const CITY = 'Berlin Hamburg München Köln Frankfurt Stuttgart Leipzig Dresden Wien Zürich Graz Basel Bremen Hannover Nürnberg Bonn Kyoto Osaka Lissabon Oslo Rom Paris Madrid'.split(' ')
const COUNTRY = 'Deutschland Österreich Schweiz Japan Portugal Norwegen Italien Frankreich Spanien Niederlande'.split(' ')
const STREET = 'Hauptstraße Bahnhofstraße Gartenweg Lindenallee Schulstraße Bergstraße Ringstraße Am Markt Mühlenweg Rosenstraße'.split(' ')
const COMPANY = ['Nordlicht GmbH', 'Kiefer & Söhne', 'Blauwal AG', 'Morgenrot KG', 'Feldmaus Studio', 'Tannenzapf GmbH', 'Wellenreiter AG', 'Funkturm Medien', 'Grünspan Labs', 'Kranich Logistik']
const JOB = ['Entwicklerin', 'Designer', 'Projektleiterin', 'Buchhalter', 'Vertrieb', 'Support', 'Datenanalystin', 'Marketing', 'Einkauf', 'Geschäftsführung']
const PRODUCT = ['Teekanne', 'Notizbuch', 'Rucksack', 'Kopfhörer', 'Lampe', 'Tasse', 'Stift', 'Pflanze', 'Uhr', 'Kissen', 'Schreibtisch', 'Fahrradhelm']
const STATUS = ['offen', 'in Bearbeitung', 'versendet', 'geliefert', 'storniert']
const pad = (n, l = 2) => String(n).padStart(l, '0')
const date = (from = 2018, to = 2026) => new Date(ri(Date.UTC(from, 0, 1), Date.UTC(to, 11, 31)))

let seq = 0
export const GEN = {
  id: () => ++seq,
  uuid: () => crypto.randomUUID(),
  firstName: () => pk(FIRST),
  lastName: () => pk(LAST),
  fullName: () => `${pk(FIRST)} ${pk(LAST)}`,
  email: (_, row) => `${(row?.firstName || pk(FIRST)).toLowerCase()}.${(row?.lastName || pk(LAST)).toLowerCase().replace(/ü/g, 'ue').replace(/ö/g, 'oe').replace(/ä/g, 'ae')}${ri(1, 99)}@example.com`,
  username: () => `${pk(FIRST).toLowerCase()}${ri(10, 9999)}`,
  phone: () => `+49 ${ri(150, 179)} ${ri(1000000, 9999999)}`,
  street: () => `${pk(STREET)} ${ri(1, 120)}`,
  zip: () => pad(ri(1000, 99999), 5),
  city: () => pk(CITY),
  country: () => pk(COUNTRY),
  company: () => pk(COMPANY),
  jobTitle: () => pk(JOB),
  product: () => pk(PRODUCT),
  status: () => pk(STATUS),
  date: () => date().toISOString().slice(0, 10),
  datetime: () => date().toISOString(),
  time: () => `${pad(ri(0, 23))}:${pad(ri(0, 59))}`,
  bool: () => R() < 0.5,
  int: (a = [0, 100]) => ri(+a[0], +a[1]),
  float: (a = [0, 100, 2]) => +(R() * (a[1] - a[0]) + +a[0]).toFixed(+(a[2] ?? 2)),
  price: (a = [1, 500]) => +(R() * (a[1] - a[0]) + +a[0]).toFixed(2),
  currency: () => pk(['EUR', 'USD', 'CHF', 'JPY', 'GBP']),
  color: () => '#' + Math.floor(R() * 0xffffff).toString(16).padStart(6, '0'),
  url: () => `https://example.com/${pk(LOREM)}/${ri(1, 999)}`,
  ip: () => `${ri(1, 223)}.${ri(0, 255)}.${ri(0, 255)}.${ri(1, 254)}`,
  word: () => pk(LOREM),
  sentence: () => { const s = Array.from({ length: ri(6, 14) }, () => pk(LOREM)).join(' '); return s[0].toUpperCase() + s.slice(1) + '.' },
  paragraph: () => Array.from({ length: ri(3, 6) }, () => GEN.sentence()).join(' '),
  enum: (a = ['a', 'b']) => pk(a),
  lat: () => +(R() * 180 - 90).toFixed(5),
  lng: () => +(R() * 360 - 180).toFixed(5),
  iban: () => `DE${ri(10, 99)} ${Array.from({ length: 4 }, () => pad(ri(0, 9999), 4)).join(' ')} ${pad(ri(0, 99), 2)}`,
}
export const TYPES = Object.keys(GEN)

export function parseSchema(s) {
  return s.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((l) => {
    const [name, spec = 'word'] = l.split(':').map((x) => x.trim())
    const m = spec.match(/^(\w+)(?:\((.*)\))?$/)
    const type = m?.[1] || 'word'
    if (!GEN[type]) throw new Error(`Unbekannter Typ „${type}“ in Zeile „${l}“. Erlaubt: ${TYPES.join(', ')}`)
    return { name, type, args: m?.[2] ? m[2].split(/\s*[,|]\s*/) : undefined }
  })
}
export function generate(schema, n) {
  seq = 0
  return Array.from({ length: n }, () => {
    const row: Record<string, any> = {}
    for (const f of schema) row[f.name] = GEN[f.type](f.args, row)
    return row
  })
}
export const PRESETS = {
  Nutzer: 'id:id\nfirstName:firstName\nlastName:lastName\nemail:email\ncity:city\nage:int(18,80)\nactive:bool',
  Bestellungen: 'orderId:uuid\ncustomer:fullName\nproduct:product\nquantity:int(1,5)\nprice:price(5,300)\nstatus:status\ncreated:datetime',
  Firmen: 'id:id\ncompany:company\ncontact:fullName\nphone:phone\nstreet:street\nzip:zip\ncity:city\ncountry:country',
  Mitarbeitende: 'id:id\nname:fullName\njob:jobTitle\nsalary:int(35000,120000)\nstart:date\nremote:bool',
}

/* ── serialisers ── */
export const csvCell = (v, d = ',') => { const s = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); return /[",\n\r]/.test(s) || s.includes(d) ? `"${s.replace(/"/g, '""')}"` : s }
export function toCSV(rows, d = ',') {
  if (!rows.length) return ''
  const cols = [...new Set<string>(rows.flatMap((r) => Object.keys(r)))]
  return [cols.map((c) => csvCell(c, d)).join(d), ...rows.map((r) => cols.map((c) => csvCell(r[c], d)).join(d))].join('\n')
}
const sqlVal = (v) => (v == null ? 'NULL' : typeof v === 'number' ? v : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : `'${String(typeof v === 'object' ? JSON.stringify(v) : v).replace(/'/g, "''")}'`)
export function toSQL(rows, table = 'daten', { dialect = 'postgres', create = true, batch = 100 }: Record<string, any> = {}) {
  if (!rows.length) return ''
  const q = (n) => (dialect === 'mysql' ? `\`${n}\`` : dialect === 'mssql' ? `[${n}]` : `"${n}"`)
  const cols = [...new Set<string>(rows.flatMap((r) => Object.keys(r)))]
  const type = (c) => {
    const vs = rows.map((r) => r[c]).filter((v) => v != null && v !== '')
    if (vs.every((v) => typeof v === 'boolean')) return dialect === 'mssql' ? 'BIT' : 'BOOLEAN'
    if (vs.every((v) => Number.isInteger(+v) && v !== '' && !/^0\d/.test(v))) return 'INTEGER'
    if (vs.every((v) => !isNaN(+v))) return dialect === 'sqlite' ? 'REAL' : 'NUMERIC'
    const mx = Math.max(1, ...vs.map((v) => String(v).length))
    return dialect === 'sqlite' ? 'TEXT' : mx > 255 ? 'TEXT' : `VARCHAR(${Math.min(255, Math.ceil(mx / 50) * 50)})`
  }
  const out = []
  if (create) out.push(`CREATE TABLE ${q(table)} (\n${cols.map((c) => `  ${q(c)} ${type(c)}`).join(',\n')}\n);\n`)
  for (let i = 0; i < rows.length; i += batch) {
    const chunk = rows.slice(i, i + batch)
    out.push(`INSERT INTO ${q(table)} (${cols.map(q).join(', ')}) VALUES\n${chunk.map((r) => `  (${cols.map((c) => sqlVal(r[c])).join(', ')})`).join(',\n')};`)
  }
  return out.join('\n')
}
export function toTS(value, name = 'Root') {
  const ifaces = []
  const seen = new Map()
  const pascal = (s) => s.replace(/(^|[^a-zA-Z0-9])([a-zA-Z0-9])/g, (_, a, b) => b.toUpperCase()).replace(/^\d/, '_$&') || 'Item'
  const typeOf = (v, key) => {
    if (v === null) return 'null'
    if (Array.isArray(v)) {
      if (!v.length) return 'unknown[]'
      const objs = v.filter((x) => x && typeof x === 'object' && !Array.isArray(x))
      if (objs.length === v.length) return `${iface(Object.assign({}, ...objs), pascal(key.replace(/s$/, '')) + (key === name ? 'Item' : ''), objs)}[]`
      const ts = [...new Set(v.map((x) => typeOf(x, key)))]
      return ts.length === 1 ? `${ts[0]}[]` : `(${ts.join(' | ')})[]`
    }
    if (typeof v === 'object') return iface(v, pascal(key))
    return typeof v
  }
  const iface = (obj, nm, all = [obj]) => {
    let n = nm, i = 2
    while (seen.has(n) && seen.get(n) !== obj) n = nm + i++
    seen.set(n, obj)
    const lines = Object.keys(obj).map((k) => {
      const opt = all.some((o) => !(k in o))
      const key = /^[a-zA-Z_$][\w$]*$/.test(k) ? k : JSON.stringify(k)
      return `  ${key}${opt ? '?' : ''}: ${typeOf(obj[k], k)};`
    })
    ifaces.push(`export interface ${n} {\n${lines.join('\n')}\n}`)
    return n
  }
  const t = typeOf(value, name)
  if (!/^[A-Z]/.test(t) || t.endsWith('[]')) ifaces.push(`export type ${name} = ${t};`)
  return ifaces.join('\n\n')
}
