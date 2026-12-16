// Dateityp anhand der ersten Bytes erkennen.
// [hex signature (?? = beliebig), offset, ext, mime, label]
const SIGS = [
  ['89504E470D0A1A0A', 0, 'png', 'image/png', 'PNG-Bild'],
  ['FFD8FF', 0, 'jpg', 'image/jpeg', 'JPEG-Bild'],
  ['474946383?61', 0, 'gif', 'image/gif', 'GIF-Bild'],
  ['52494646????????57454250', 0, 'webp', 'image/webp', 'WebP-Bild'],
  ['52494646????????57415645', 0, 'wav', 'audio/wav', 'WAV-Audio'],
  ['52494646????????41564920', 0, 'avi', 'video/x-msvideo', 'AVI-Video'],
  ['424D', 0, 'bmp', 'image/bmp', 'BMP-Bild'],
  ['49492A00', 0, 'tif', 'image/tiff', 'TIFF-Bild'],
  ['4D4D002A', 0, 'tif', 'image/tiff', 'TIFF-Bild'],
  ['00000100', 0, 'ico', 'image/x-icon', 'Icon'],
  ['0000000C6A5020200D0A870A', 0, 'jp2', 'image/jp2', 'JPEG 2000'],
  ['6674797061766966', 4, 'avif', 'image/avif', 'AVIF-Bild'],
  ['6674797068656963', 4, 'heic', 'image/heic', 'HEIC-Bild'],
  ['667479706865696D', 4, 'heic', 'image/heic', 'HEIC-Bild'],
  ['667479706D696631', 4, 'heic', 'image/heif', 'HEIF-Bild'],
  ['6674797071742020', 4, 'mov', 'video/quicktime', 'QuickTime-Video'],
  ['667479704D3441', 4, 'm4a', 'audio/mp4', 'M4A-Audio'],
  ['6674797033677', 4, '3gp', 'video/3gpp', '3GP-Video'],
  ['66747970', 4, 'mp4', 'video/mp4', 'MP4-Video'],
  ['1A45DFA3', 0, 'mkv', 'video/x-matroska', 'Matroska / WebM'],
  ['494433', 0, 'mp3', 'audio/mpeg', 'MP3-Audio (ID3)'],
  ['FFFB', 0, 'mp3', 'audio/mpeg', 'MP3-Audio'],
  ['FFF3', 0, 'mp3', 'audio/mpeg', 'MP3-Audio'],
  ['FFF1', 0, 'aac', 'audio/aac', 'AAC-Audio'],
  ['FFF9', 0, 'aac', 'audio/aac', 'AAC-Audio'],
  ['4F676753', 0, 'ogg', 'audio/ogg', 'Ogg (Audio/Video)'],
  ['664C6143', 0, 'flac', 'audio/flac', 'FLAC-Audio'],
  ['4D546864', 0, 'mid', 'audio/midi', 'MIDI'],
  ['464C56', 0, 'flv', 'video/x-flv', 'Flash-Video'],
  ['25504446', 0, 'pdf', 'application/pdf', 'PDF-Dokument'],
  ['504B0304', 0, 'zip', 'application/zip', 'ZIP-Archiv'],
  ['504B0506', 0, 'zip', 'application/zip', 'ZIP-Archiv (leer)'],
  ['526172211A07', 0, 'rar', 'application/vnd.rar', 'RAR-Archiv'],
  ['377ABCAF271C', 0, '7z', 'application/x-7z-compressed', '7-Zip-Archiv'],
  ['1F8B', 0, 'gz', 'application/gzip', 'GZIP-Archiv'],
  ['425A68', 0, 'bz2', 'application/x-bzip2', 'BZIP2-Archiv'],
  ['FD377A585A00', 0, 'xz', 'application/x-xz', 'XZ-Archiv'],
  ['28B52FFD', 0, 'zst', 'application/zstd', 'Zstandard-Archiv'],
  ['7573746172', 257, 'tar', 'application/x-tar', 'TAR-Archiv'],
  ['D0CF11E0A1B11AE1', 0, 'doc', 'application/msword', 'Office 97–2003 (DOC/XLS/PPT)'],
  ['7B5C727466', 0, 'rtf', 'application/rtf', 'RTF-Dokument'],
  ['53514C69746520666F726D6174203300', 0, 'sqlite', 'application/vnd.sqlite3', 'SQLite-Datenbank'],
  ['4D5A', 0, 'exe', 'application/vnd.microsoft.portable-executable', 'Windows-Programm (EXE/DLL)'],
  ['7F454C46', 0, 'elf', 'application/x-elf', 'Linux-Programm (ELF)'],
  ['CAFEBABE', 0, 'class', 'application/java-vm', 'Java-Klasse / Mach-O Fat'],
  ['CFFAEDFE', 0, 'macho', 'application/x-mach-binary', 'macOS-Programm (Mach-O)'],
  ['FEEDFACF', 0, 'macho', 'application/x-mach-binary', 'macOS-Programm (Mach-O)'],
  ['0061736D', 0, 'wasm', 'application/wasm', 'WebAssembly'],
  ['774F4646', 0, 'woff', 'font/woff', 'WOFF-Schrift'],
  ['774F4632', 0, 'woff2', 'font/woff2', 'WOFF2-Schrift'],
  ['00010000', 0, 'ttf', 'font/ttf', 'TrueType-Schrift'],
  ['4F54544F', 0, 'otf', 'font/otf', 'OpenType-Schrift'],
  ['38425053', 0, 'psd', 'image/vnd.adobe.photoshop', 'Photoshop-Datei'],
  ['25215053', 0, 'ps', 'application/postscript', 'PostScript'],
  ['C5D0D3C6', 0, 'eps', 'application/postscript', 'EPS'],
  ['594F4D4931', 0, 'enc', 'application/octet-stream', 'Yomi-verschlüsselt'],
  ['2D2D2D2D2D424547494E', 0, 'pem', 'application/x-pem-file', 'PEM-Schlüssel/Zertifikat'],
  ['3082', 0, 'der', 'application/x-x509-ca-cert', 'DER-Zertifikat / Schlüssel'],
  ['4245474953', 0, 'ics', 'text/calendar', 'Kalender'],
  ['424547494E3A5643414C454E444152', 0, 'ics', 'text/calendar', 'iCalendar'],
  ['424547494E3A5643415244', 0, 'vcf', 'text/vcard', 'vCard'],
]
const match = (u8, sig, off) => {
  const h = sig.replace(/\?/g, '.')
  for (let i = 0; i < h.length; i += 2) {
    const pair = h.slice(i, i + 2)
    if (pair.includes('.')) continue
    if (u8[off + i / 2] !== parseInt(pair, 16)) return false
  }
  return true
}

export function sniffBytes(u8, name = '') {
  for (const [sig, off, ext, mime, label] of SIGS as [string, number, string, string, string][]) {
    if (u8.length >= off + sig.length / 2 && match(u8, sig, off)) {
      if (ext === 'zip') return refineZip(u8, name) || { ext, mime, label }
      return { ext, mime, label }
    }
  }
  // Text?
  const sample = u8.subarray(0, 4096)
  let bad = 0
  for (const b of sample) if (b === 0 || (b < 9) || (b > 13 && b < 32 && b !== 27)) bad++
  if (sample.length && bad / sample.length < 0.01) {
    const t = new TextDecoder().decode(sample).trimStart()
    const low = t.slice(0, 200).toLowerCase()
    if (low.startsWith('<?xml') && low.includes('<svg') || low.startsWith('<svg')) return { ext: 'svg', mime: 'image/svg+xml', label: 'SVG-Grafik' }
    if (low.startsWith('<!doctype html') || low.startsWith('<html')) return { ext: 'html', mime: 'text/html', label: 'HTML-Dokument' }
    if (low.startsWith('<?xml')) return { ext: 'xml', mime: 'application/xml', label: 'XML-Dokument' }
    if (/^[[{]/.test(t)) { try { JSON.parse(new TextDecoder().decode(u8)); return { ext: 'json', mime: 'application/json', label: 'JSON' } } catch { /* kein JSON */ } }
    if (low.startsWith('%!ps')) return { ext: 'ps', mime: 'application/postscript', label: 'PostScript' }
    if (low.startsWith('#!')) return { ext: 'sh', mime: 'text/x-shellscript', label: 'Skript' }
    if (low.startsWith('begin:vcard')) return { ext: 'vcf', mime: 'text/vcard', label: 'vCard' }
    if (low.startsWith('begin:vcalendar')) return { ext: 'ics', mime: 'text/calendar', label: 'iCalendar' }
    if (/^webvtt/.test(low)) return { ext: 'vtt', mime: 'text/vtt', label: 'WebVTT-Untertitel' }
    if (/^\d+\r?\n\d\d:\d\d:\d\d,\d{3} -->/.test(t)) return { ext: 'srt', mime: 'application/x-subrip', label: 'SRT-Untertitel' }
    const firstLines = t.split('\n').slice(0, 5)
    if (firstLines.length > 1 && firstLines.every((l) => (l.match(/[,;\t]/g) || []).length === (firstLines[0].match(/[,;\t]/g) || []).length && /[,;\t]/.test(l))) return { ext: 'csv', mime: 'text/csv', label: 'CSV-Tabelle' }
    if (/^#{1,6} |\n#{1,6} /.test(t)) return { ext: 'md', mime: 'text/markdown', label: 'Markdown' }
    return { ext: 'txt', mime: 'text/plain', label: 'Textdatei' }
  }
  return { ext: '', mime: 'application/octet-stream', label: 'Unbekannt (Binärdaten)' }
}

function refineZip(u8, name) {
  // In den ersten KB nach typischen Dateinamen suchen
  const s = new TextDecoder('latin1').decode(u8.subarray(0, Math.min(u8.length, 4000)))
  if (s.includes('mimetypeapplication/epub+zip')) return { ext: 'epub', mime: 'application/epub+zip', label: 'E-Book (EPUB)' }
  if (s.includes('mimetypeapplication/vnd.oasis.opendocument.text')) return { ext: 'odt', mime: 'application/vnd.oasis.opendocument.text', label: 'OpenDocument-Text' }
  if (s.includes('mimetypeapplication/vnd.oasis.opendocument.spreadsheet')) return { ext: 'ods', mime: 'application/vnd.oasis.opendocument.spreadsheet', label: 'OpenDocument-Tabelle' }
  if (s.includes('word/')) return { ext: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', label: 'Word-Dokument (DOCX)' }
  if (s.includes('xl/')) return { ext: 'xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', label: 'Excel-Tabelle (XLSX)' }
  if (s.includes('ppt/')) return { ext: 'pptx', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', label: 'PowerPoint (PPTX)' }
  if (s.includes('AndroidManifest.xml')) return { ext: 'apk', mime: 'application/vnd.android.package-archive', label: 'Android-App (APK)' }
  if (s.includes('META-INF/MANIFEST.MF')) return { ext: 'jar', mime: 'application/java-archive', label: 'Java-Archiv (JAR)' }
  if (/\[Content_Types\]\.xml/.test(s)) {
    const e = (name.match(/\.(docx|xlsx|pptx)$/i) || [])[1]
    if (e) return { ext: e.toLowerCase(), mime: 'application/zip', label: 'Office-Dokument (' + e.toUpperCase() + ')' }
    return { ext: 'docx', mime: 'application/zip', label: 'Office-Open-XML-Dokument' }
  }
  return null
}

export async function sniffFile(f) {
  const u8 = new Uint8Array(await f.slice(0, 8192).arrayBuffer())
  return { ...sniffBytes(u8, f.name), head: u8 }
}

const SYN = { jpeg: 'jpg', jpe: 'jpg', tiff: 'tif', htm: 'html', mpeg: 'mp3', yml: 'yaml', m4v: 'mp4', webm: 'mkv', oga: 'ogg', ogv: 'ogg', opus: 'ogg', xls: 'doc', ppt: 'doc', msi: 'doc', dll: 'exe', heif: 'heic', crt: 'pem', key: 'pem', cer: 'der', mjs: 'txt', js: 'txt', ts: 'txt', jsx: 'txt', tsx: 'txt', css: 'txt', py: 'txt', log: 'txt', ini: 'txt', conf: 'txt', env: 'txt', tsv: 'csv', yaml: 'txt', toml: 'txt', rs: 'txt', go: 'txt', java: 'txt', c: 'txt', h: 'txt', cpp: 'txt', sql: 'txt', srt: 'txt', vtt: 'txt' }
export function extMatches(name, detected) {
  const e = (name.match(/\.([^.]+)$/) || [])[1]?.toLowerCase() || ''
  if (!detected.ext) return null
  const n = SYN[e] || e, d = SYN[detected.ext] || detected.ext
  if (n === d) return true
  if (d === 'txt' && ['csv', 'md', 'json', 'xml', 'html', 'svg', 'sh'].includes(n)) return true
  if (d === 'zip' && ['docx', 'xlsx', 'pptx', 'odt', 'ods', 'epub', 'jar', 'apk'].includes(n)) return true
  if (d === 'mp4' && ['m4a', 'mov', '3gp', 'm4v'].includes(n)) return true
  return false
}

export const CATEGORY = (ext, mime = '') => {
  if (/^image\//.test(mime) || /^(png|jpe?g|gif|webp|bmp|tiff?|svg|ico|heic|heif|avif|psd|raw|cr2|nef|arw|dng)$/.test(ext)) return 'Bilder'
  if (/^video\//.test(mime) || /^(mp4|mov|mkv|webm|avi|m4v|wmv|flv|3gp)$/.test(ext)) return 'Videos'
  if (/^audio\//.test(mime) || /^(mp3|wav|flac|ogg|m4a|aac|opus|mid|midi|aiff?)$/.test(ext)) return 'Audio'
  if (/^(pdf|docx?|odt|rtf|txt|md|pages|epub|tex)$/.test(ext)) return 'Dokumente'
  if (/^(xlsx?|ods|csv|tsv|numbers|json|xml|ya?ml|sqlite|db)$/.test(ext)) return 'Daten & Tabellen'
  if (/^(pptx?|odp|key)$/.test(ext)) return 'Präsentationen'
  if (/^(zip|rar|7z|tar|gz|bz2|xz|zst|tgz)$/.test(ext)) return 'Archive'
  if (/^(js|jsx|ts|tsx|mjs|cjs|py|rb|go|rs|java|kt|c|h|cpp|cs|php|swift|sh|html?|css|scss|vue|svelte|sql|lua|r)$/.test(ext)) return 'Code'
  if (/^(ttf|otf|woff2?|eot)$/.test(ext)) return 'Schriften'
  if (/^(exe|dll|app|dmg|pkg|deb|rpm|msi|apk|wasm|so|dylib|bin)$/.test(ext)) return 'Programme'
  return 'Sonstiges'
}

export function hexDump(u8, start = 0, len = 512) {
  const out = []
  for (let i = 0; i < Math.min(len, u8.length); i += 16) {
    const row = u8.subarray(i, i + 16)
    const hx = [...row].map((b) => b.toString(16).padStart(2, '0')).join(' ').padEnd(47)
    const asc = [...row].map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join('')
    out.push(`${(start + i).toString(16).padStart(8, '0')}  ${hx}  ${asc}`)
  }
  return out.join('\n')
}
