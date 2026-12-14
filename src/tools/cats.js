import { Image, FileText, Table2, Code2, Type, Palette, FolderOpen, Calculator, Receipt, Share2, ShieldCheck, Film } from 'lucide-react'

export const CATS = [
  { id: 'images', name: 'Bilder', icon: Image, desc: 'Bearbeiten, umwandeln, verkleinern und gestalten.' },
  { id: 'pdf', name: 'PDF', icon: FileText, desc: 'Zusammenfügen, teilen, ordnen, signieren und umwandeln.' },
  { id: 'data', name: 'Daten', icon: Table2, desc: 'CSV, JSON, YAML und Statistik.' },
  { id: 'developer', name: 'Entwickler', icon: Code2, desc: 'Kodieren, formatieren, testen und generieren.' },
  { id: 'text', name: 'Text', icon: Type, desc: 'Zählen, bereinigen, umwandeln und vergleichen.' },
  { id: 'design', name: 'Design', icon: Palette, desc: 'Farben, Verläufe, Schatten und CSS.' },
  { id: 'files', name: 'Dateien', icon: FolderOpen, desc: 'ZIP, Prüfsummen, Verschlüsselung und Analyse.' },
  { id: 'utilities', name: 'Alltag', icon: Calculator, desc: 'Rechner, Umrechner, Zeit, QR-Codes und Zufall.' },
  { id: 'business', name: 'Business', icon: Receipt, desc: 'Rechnungen, Angebote und Kennzahlen.' },
  { id: 'social', name: 'Social', icon: Share2, desc: 'Bilder und Texte für soziale Netzwerke.' },
  { id: 'security', name: 'Sicherheit', icon: ShieldCheck, desc: 'Passwörter, Schlüssel und Metadaten.' },
  { id: 'media', name: 'Audio & Video', icon: Film, desc: 'Schneiden, umwandeln, aufnehmen und erzeugen.' },
]
export const CAT = Object.fromEntries(CATS.map((c) => [c.id, c]))
