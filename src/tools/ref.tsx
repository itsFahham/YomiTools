import { useMemo, useState } from 'react'
import { Table, CopyBtn } from '../lib/ui.tsx'

/** Searchable reference table. def: { head, rows: string[][], copyCol } */
export function RefTable({ def }: any) {
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const cats = useMemo(() => (def.groupCol != null ? [...new Set<string>(def.rows.map((r) => r[def.groupCol]))] : []), [def])
  const rows = def.rows.filter((r) => (!cat || r[def.groupCol] === cat) && (!q || r.join(' ').toLowerCase().includes(q.toLowerCase())))
  return (
    <>
      <div className="row" style={{ marginBottom: 12 }}>
        <input type="search" placeholder="Filtern …" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 360 }} aria-label="Filtern" />
        {cats.length > 0 && <div className="chips"><button className={`chip ${!cat ? 'on' : ''}`} onClick={() => setCat('')}>Alle</button>{cats.map((c) => <button key={c} className={`chip ${cat === c ? 'on' : ''}`} onClick={() => setCat(c)}>{c}</button>)}</div>}
        <span className="note">{rows.length} Einträge</span>
      </div>
      <Table head={[...def.head, def.copyCol != null ? '' : null].filter((x) => x !== null)} rows={rows.map((r) => [...r.map((c, i) => (i === def.codeCol ? <code key={i}>{c}</code> : c)), def.copyCol != null ? <CopyBtn key="c" text={r[def.copyCol]} label="" /> : null].filter((x) => x !== null))} />
    </>
  )
}

export const HTTP_STATUS = [
  ['100', 'Continue', 'Info', 'Der Server hat die Header erhalten, der Client darf den Body senden.'],
  ['101', 'Switching Protocols', 'Info', 'Protokollwechsel, z. B. zu WebSocket.'],
  ['103', 'Early Hints', 'Info', 'Vorab-Hinweise auf Ressourcen (Link-Header) vor der eigentlichen Antwort.'],
  ['200', 'OK', 'Erfolg', 'Anfrage erfolgreich.'],
  ['201', 'Created', 'Erfolg', 'Ressource wurde angelegt; Location-Header zeigt auf sie.'],
  ['202', 'Accepted', 'Erfolg', 'Angenommen, Verarbeitung läuft noch (asynchron).'],
  ['204', 'No Content', 'Erfolg', 'Erfolgreich, aber ohne Antwort-Body (z. B. nach DELETE).'],
  ['206', 'Partial Content', 'Erfolg', 'Teilinhalt für Range-Anfragen (Video, Downloads).'],
  ['301', 'Moved Permanently', 'Weiterleitung', 'Dauerhaft verschoben; Suchmaschinen übernehmen die neue URL.'],
  ['302', 'Found', 'Weiterleitung', 'Vorübergehend woanders; Methode kann zu GET werden.'],
  ['303', 'See Other', 'Weiterleitung', 'Ergebnis per GET unter anderer URL abrufen (nach POST).'],
  ['304', 'Not Modified', 'Weiterleitung', 'Cache ist noch aktuell (ETag / If-Modified-Since).'],
  ['307', 'Temporary Redirect', 'Weiterleitung', 'Vorübergehend, Methode und Body bleiben gleich.'],
  ['308', 'Permanent Redirect', 'Weiterleitung', 'Dauerhaft, Methode und Body bleiben gleich.'],
  ['400', 'Bad Request', 'Client-Fehler', 'Fehlerhafte Anfrage (Syntax, ungültige Daten).'],
  ['401', 'Unauthorized', 'Client-Fehler', 'Anmeldung fehlt oder ist ungültig.'],
  ['402', 'Payment Required', 'Client-Fehler', 'Reserviert; manche APIs nutzen es für Zahlungslimits.'],
  ['403', 'Forbidden', 'Client-Fehler', 'Angemeldet, aber keine Berechtigung.'],
  ['404', 'Not Found', 'Client-Fehler', 'Ressource existiert nicht.'],
  ['405', 'Method Not Allowed', 'Client-Fehler', 'HTTP-Methode für diese Ressource nicht erlaubt; Allow-Header nennt erlaubte.'],
  ['406', 'Not Acceptable', 'Client-Fehler', 'Kein Format passend zum Accept-Header.'],
  ['408', 'Request Timeout', 'Client-Fehler', 'Client hat zu lange gebraucht.'],
  ['409', 'Conflict', 'Client-Fehler', 'Konflikt mit dem aktuellen Zustand (z. B. Versionskonflikt).'],
  ['410', 'Gone', 'Client-Fehler', 'Dauerhaft entfernt, ohne Weiterleitung.'],
  ['411', 'Length Required', 'Client-Fehler', 'Content-Length fehlt.'],
  ['412', 'Precondition Failed', 'Client-Fehler', 'Bedingung (If-Match …) nicht erfüllt.'],
  ['413', 'Content Too Large', 'Client-Fehler', 'Anfrage-Body zu groß.'],
  ['414', 'URI Too Long', 'Client-Fehler', 'URL zu lang.'],
  ['415', 'Unsupported Media Type', 'Client-Fehler', 'Content-Type wird nicht unterstützt.'],
  ['416', 'Range Not Satisfiable', 'Client-Fehler', 'Angeforderter Bereich liegt außerhalb der Datei.'],
  ['418', "I'm a teapot", 'Client-Fehler', 'Aprilscherz aus RFC 2324.'],
  ['422', 'Unprocessable Content', 'Client-Fehler', 'Syntax korrekt, Inhalt aber ungültig (Validierungsfehler).'],
  ['425', 'Too Early', 'Client-Fehler', 'Anfrage könnte wiederholt werden (TLS Early Data).'],
  ['428', 'Precondition Required', 'Client-Fehler', 'Bedingte Anfrage nötig, um Konflikte zu vermeiden.'],
  ['429', 'Too Many Requests', 'Client-Fehler', 'Rate-Limit erreicht; Retry-After beachten.'],
  ['431', 'Request Header Fields Too Large', 'Client-Fehler', 'Header zu groß (oft zu viele Cookies).'],
  ['451', 'Unavailable For Legal Reasons', 'Client-Fehler', 'Aus rechtlichen Gründen gesperrt.'],
  ['500', 'Internal Server Error', 'Server-Fehler', 'Unerwarteter Fehler auf dem Server.'],
  ['501', 'Not Implemented', 'Server-Fehler', 'Funktion wird nicht unterstützt.'],
  ['502', 'Bad Gateway', 'Server-Fehler', 'Proxy/Gateway bekam ungültige Antwort vom Upstream.'],
  ['503', 'Service Unavailable', 'Server-Fehler', 'Überlastet oder Wartung; Retry-After möglich.'],
  ['504', 'Gateway Timeout', 'Server-Fehler', 'Upstream hat nicht rechtzeitig geantwortet.'],
  ['505', 'HTTP Version Not Supported', 'Server-Fehler', 'HTTP-Version nicht unterstützt.'],
  ['507', 'Insufficient Storage', 'Server-Fehler', 'Kein Speicherplatz (WebDAV).'],
  ['511', 'Network Authentication Required', 'Server-Fehler', 'Anmeldung im Netzwerk nötig (Captive Portal).'],
]

export const MIME = [
  ['html', 'text/html'], ['htm', 'text/html'], ['css', 'text/css'], ['js', 'text/javascript'], ['mjs', 'text/javascript'], ['json', 'application/json'], ['jsonld', 'application/ld+json'],
  ['xml', 'application/xml'], ['txt', 'text/plain'], ['csv', 'text/csv'], ['tsv', 'text/tab-separated-values'], ['md', 'text/markdown'], ['ics', 'text/calendar'], ['vcf', 'text/vcard'],
  ['yaml', 'application/yaml'], ['yml', 'application/yaml'], ['pdf', 'application/pdf'], ['zip', 'application/zip'], ['gz', 'application/gzip'], ['tar', 'application/x-tar'],
  ['7z', 'application/x-7z-compressed'], ['rar', 'application/vnd.rar'], ['wasm', 'application/wasm'], ['bin', 'application/octet-stream'], ['exe', 'application/vnd.microsoft.portable-executable'],
  ['doc', 'application/msword'], ['docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'], ['xls', 'application/vnd.ms-excel'],
  ['xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'], ['ppt', 'application/vnd.ms-powerpoint'], ['pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  ['odt', 'application/vnd.oasis.opendocument.text'], ['ods', 'application/vnd.oasis.opendocument.spreadsheet'], ['epub', 'application/epub+zip'], ['rtf', 'application/rtf'],
  ['png', 'image/png'], ['jpg', 'image/jpeg'], ['jpeg', 'image/jpeg'], ['gif', 'image/gif'], ['webp', 'image/webp'], ['avif', 'image/avif'], ['svg', 'image/svg+xml'], ['ico', 'image/vnd.microsoft.icon'],
  ['bmp', 'image/bmp'], ['tif', 'image/tiff'], ['tiff', 'image/tiff'], ['heic', 'image/heic'], ['heif', 'image/heif'], ['jxl', 'image/jxl'],
  ['mp3', 'audio/mpeg'], ['wav', 'audio/wav'], ['ogg', 'audio/ogg'], ['oga', 'audio/ogg'], ['opus', 'audio/opus'], ['flac', 'audio/flac'], ['m4a', 'audio/mp4'], ['aac', 'audio/aac'], ['weba', 'audio/webm'], ['mid', 'audio/midi'],
  ['mp4', 'video/mp4'], ['m4v', 'video/mp4'], ['webm', 'video/webm'], ['ogv', 'video/ogg'], ['mov', 'video/quicktime'], ['avi', 'video/x-msvideo'], ['mkv', 'video/x-matroska'], ['mpeg', 'video/mpeg'], ['ts', 'video/mp2t'],
  ['woff', 'font/woff'], ['woff2', 'font/woff2'], ['ttf', 'font/ttf'], ['otf', 'font/otf'], ['eot', 'application/vnd.ms-fontobject'],
  ['sh', 'application/x-sh'], ['php', 'application/x-httpd-php'], ['py', 'text/x-python'], ['java', 'text/x-java-source'], ['jar', 'application/java-archive'], ['apk', 'application/vnd.android.package-archive'],
  ['webmanifest', 'application/manifest+json'], ['map', 'application/json'], ['atom', 'application/atom+xml'], ['rss', 'application/rss+xml'], ['sql', 'application/sql'], ['toml', 'application/toml'],
]

export const HEADERS = [
  ['Accept', 'Anfrage', 'Welche Formate der Client verarbeiten kann.'], ['Accept-Encoding', 'Anfrage', 'Unterstützte Kompression (gzip, br, zstd).'], ['Accept-Language', 'Anfrage', 'Bevorzugte Sprachen.'],
  ['Authorization', 'Anfrage', 'Zugangsdaten, z. B. Bearer-Token oder Basic.'], ['Cookie', 'Anfrage', 'Gespeicherte Cookies für diese Domain.'], ['Content-Type', 'Beide', 'Format des Bodys (z. B. application/json).'],
  ['Content-Length', 'Beide', 'Länge des Bodys in Bytes.'], ['Host', 'Anfrage', 'Zielhost (Pflicht in HTTP/1.1).'], ['If-None-Match', 'Anfrage', 'Bedingte Anfrage mit ETag, ergibt 304 wenn unverändert.'],
  ['If-Modified-Since', 'Anfrage', 'Bedingte Anfrage nach Datum.'], ['Origin', 'Anfrage', 'Herkunft bei CORS- und POST-Anfragen.'], ['Referer', 'Anfrage', 'Seite, von der die Anfrage kam.'],
  ['User-Agent', 'Anfrage', 'Kennung von Browser oder Client.'], ['Range', 'Anfrage', 'Teilbereich einer Datei anfordern.'], ['Cache-Control', 'Beide', 'Caching-Regeln (max-age, no-store, private …).'],
  ['ETag', 'Antwort', 'Versionskennung einer Ressource.'], ['Last-Modified', 'Antwort', 'Letzte Änderung der Ressource.'], ['Expires', 'Antwort', 'Ablaufzeitpunkt (veraltet, besser Cache-Control).'],
  ['Location', 'Antwort', 'Ziel einer Weiterleitung oder neu angelegten Ressource.'], ['Set-Cookie', 'Antwort', 'Setzt ein Cookie (mit Secure, HttpOnly, SameSite).'], ['Vary', 'Antwort', 'Welche Anfrage-Header die Antwort beeinflussen.'],
  ['Retry-After', 'Antwort', 'Wann es erneut versucht werden darf (bei 429/503).'], ['Content-Encoding', 'Antwort', 'Verwendete Kompression.'], ['Content-Disposition', 'Antwort', 'Anzeige inline oder als Download mit Dateiname.'],
  ['Access-Control-Allow-Origin', 'Antwort', 'CORS: Welche Origins zugreifen dürfen.'], ['Access-Control-Allow-Methods', 'Antwort', 'CORS: Erlaubte Methoden für Preflight.'], ['Access-Control-Allow-Headers', 'Antwort', 'CORS: Erlaubte Anfrage-Header.'],
  ['Access-Control-Allow-Credentials', 'Antwort', 'CORS: Cookies/Credentials erlauben.'], ['Content-Security-Policy', 'Antwort', 'Erlaubte Quellen für Skripte, Bilder usw.'], ['Strict-Transport-Security', 'Antwort', 'Nur noch HTTPS nutzen (HSTS).'],
  ['X-Content-Type-Options', 'Antwort', 'nosniff: Browser soll Content-Type nicht raten.'], ['X-Frame-Options', 'Antwort', 'Einbetten in Frames verbieten (besser CSP frame-ancestors).'], ['Referrer-Policy', 'Antwort', 'Wie viel vom Referer weitergegeben wird.'],
  ['Permissions-Policy', 'Antwort', 'Browser-Funktionen erlauben/sperren (Kamera, Standort …).'], ['Cross-Origin-Opener-Policy', 'Antwort', 'Isolation des Browsing-Kontexts.'], ['Cross-Origin-Embedder-Policy', 'Antwort', 'Nur freigegebene Ressourcen einbetten.'],
  ['Server', 'Antwort', 'Software des Servers.'], ['Date', 'Antwort', 'Zeitpunkt der Antwort.'], ['Link', 'Antwort', 'Verweise, z. B. preload oder Pagination.'], ['WWW-Authenticate', 'Antwort', 'Wie authentifiziert werden muss (bei 401).'],
  ['Accept-Ranges', 'Antwort', 'Ob Range-Anfragen unterstützt werden.'], ['Age', 'Antwort', 'Wie lange die Antwort im Cache liegt.'], ['Connection', 'Beide', 'keep-alive oder close (HTTP/1.1).'],
  ['Upgrade', 'Beide', 'Protokollwechsel anfordern, z. B. websocket.'], ['X-Forwarded-For', 'Anfrage', 'Ursprüngliche Client-IP hinter Proxys.'], ['X-Request-ID', 'Beide', 'Kennung zum Nachverfolgen einer Anfrage.'],
]

export const GIT = [
  ['Einrichten', 'git config --global user.name "Name"', 'Namen für Commits setzen'], ['Einrichten', 'git config --global init.defaultBranch main', 'Standard-Branch für neue Repos'],
  ['Start', 'git init', 'Neues Repository anlegen'], ['Start', 'git clone <url>', 'Repository kopieren'],
  ['Alltag', 'git status', 'Was ist geändert?'], ['Alltag', 'git add -p', 'Änderungen stückweise vormerken'], ['Alltag', 'git commit -m "Nachricht"', 'Commit anlegen'],
  ['Alltag', 'git diff --staged', 'Vorgemerkte Änderungen ansehen'], ['Alltag', 'git log --oneline --graph --all', 'Verlauf kompakt als Graph'], ['Alltag', 'git show <commit>', 'Einen Commit ansehen'],
  ['Branches', 'git switch -c feature/x', 'Neuen Branch anlegen und wechseln'], ['Branches', 'git switch main', 'Branch wechseln'], ['Branches', 'git branch -d feature/x', 'Gemergten Branch löschen'],
  ['Branches', 'git merge feature/x', 'Branch einmergen'], ['Branches', 'git rebase main', 'Eigenen Branch auf main neu aufsetzen'],
  ['Remote', 'git fetch --prune', 'Remote-Stand holen, gelöschte Branches entfernen'], ['Remote', 'git pull --rebase', 'Holen und eigene Commits oben drauf setzen'],
  ['Remote', 'git push -u origin feature/x', 'Branch pushen und verknüpfen'], ['Remote', 'git remote -v', 'Remotes anzeigen'],
  ['Rückgängig', 'git restore datei.txt', 'Ungespeicherte Änderungen einer Datei verwerfen'], ['Rückgängig', 'git restore --staged datei.txt', 'Datei wieder aus dem Staging nehmen'],
  ['Rückgängig', 'git commit --amend', 'Letzten Commit ändern (nur wenn nicht gepusht)'], ['Rückgängig', 'git reset --soft HEAD~1', 'Letzten Commit aufheben, Änderungen behalten'],
  ['Rückgängig', 'git reset --hard HEAD~1', 'Letzten Commit samt Änderungen verwerfen (Vorsicht!)'], ['Rückgängig', 'git revert <commit>', 'Commit durch Gegen-Commit rückgängig machen (sicher nach Push)'],
  ['Rückgängig', 'git reflog', 'Verlorene Commits wiederfinden'], ['Rückgängig', 'git checkout <commit> -- datei', 'Datei aus altem Commit wiederherstellen'],
  ['Stash', 'git stash push -m "wip"', 'Änderungen zur Seite legen'], ['Stash', 'git stash pop', 'Zurückholen'], ['Stash', 'git stash list', 'Alle Stashes'],
  ['Suchen', 'git grep "text"', 'Im Repo suchen'], ['Suchen', 'git log -S "text"', 'Commits finden, die Text hinzufügen/entfernen'], ['Suchen', 'git blame datei', 'Wer hat welche Zeile geändert?'],
  ['Suchen', 'git bisect start', 'Fehlerhaften Commit per Binärsuche finden'], ['Tags', 'git tag -a v1.0.0 -m "Version 1.0.0"', 'Annotierten Tag setzen'], ['Tags', 'git push --tags', 'Tags pushen'],
  ['Aufräumen', 'git clean -fdn', 'Zeigen, welche ungetrackten Dateien gelöscht würden'], ['Aufräumen', 'git gc', 'Repository aufräumen'],
  ['Profi', 'git cherry-pick <commit>', 'Einzelnen Commit übernehmen'], ['Profi', 'git worktree add ../x branch', 'Zweiten Arbeitsordner für einen Branch'], ['Profi', 'git rebase -i HEAD~5', 'Commits umsortieren/zusammenfassen'],
]
