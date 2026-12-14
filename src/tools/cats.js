import { Image, FileText, Table2, Code2, Type, Palette, FolderOpen, Calculator, Receipt, Share2, ShieldCheck, Film } from 'lucide-react'

export const CATS = [
  { id: 'images', color: '#ff8a2a', name: 'Bilder', icon: Image, desc: 'Bearbeiten, umwandeln, verkleinern und gestalten.' },
  { id: 'pdf', color: '#ff5a5f', name: 'PDF', icon: FileText, desc: 'Zusammenfügen, teilen, ordnen, signieren und umwandeln.' },
  { id: 'data', color: '#4d8bff', name: 'Daten', icon: Table2, desc: 'CSV, JSON, YAML und Statistik.' },
  { id: 'developer', color: '#a07bff', name: 'Entwickler', icon: Code2, desc: 'Kodieren, formatieren, testen und generieren.' },
  { id: 'text', color: '#ffd21f', name: 'Text', icon: Type, desc: 'Zählen, bereinigen, umwandeln und vergleichen.' },
  { id: 'design', color: '#ff7ac8', name: 'Design', icon: Palette, desc: 'Farben, Verläufe, Schatten und CSS.' },
  { id: 'files', color: '#c7b5ff', name: 'Dateien', icon: FolderOpen, desc: 'ZIP, Prüfsummen, Verschlüsselung und Analyse.' },
  { id: 'utilities', color: '#c3f53c', name: 'Alltag', icon: Calculator, desc: 'Rechner, Umrechner, Zeit, QR-Codes und Zufall.' },
  { id: 'business', color: '#38c8ff', name: 'Business', icon: Receipt, desc: 'Rechnungen, Angebote und Kennzahlen.' },
  { id: 'social', color: '#ffa98a', name: 'Social', icon: Share2, desc: 'Bilder und Texte für soziale Netzwerke.' },
  { id: 'security', color: '#3fdc8a', name: 'Sicherheit', icon: ShieldCheck, desc: 'Passwörter, Schlüssel und Metadaten.' },
  { id: 'media', color: '#2fd9d0', name: 'Audio & Video', icon: Film, desc: 'Schneiden, umwandeln, aufnehmen und erzeugen.' },
]
export const CAT = Object.fromEntries(CATS.map((c) => [c.id, c]))
