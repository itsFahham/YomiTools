import type { ComponentType } from 'react'

/* Werte eines Formulars: Schlüssel = Feld-k */
export type Vals = Record<string, any>
export type SetVal = (k: string, v: any) => void

export type Opt = string | number | (string | number)[]

/* Ein Feld im Optionen-Formular */
export interface Field {
  k: string
  l?: string
  t?: 'text' | 'number' | 'check' | 'range' | 'select' | 'radio' | 'color' | 'textarea' | 'date' | 'time' | 'datetime-local' | 'file' | string
  v?: any
  o?: Opt[]
  min?: number
  max?: number
  step?: number | string
  unit?: string
  ph?: string
  rows?: number
  w?: boolean | number
  bar?: boolean | number
  if?: (o: Vals) => boolean
  [extra: string]: any
}

/* Ein Werkzeug im Register */
export interface Tool {
  slug: string
  name: string
  desc: string
  cat?: string
  k?: string
  top?: boolean | number
  C?: ComponentType<{ def: Tool }>
  kind?: string
  [extra: string]: any
}

/* CSS-Variablen in style={{ '--c': … }} erlauben */
declare module 'react' {
  interface CSSProperties { [v: `--${string}`]: string | number | undefined }
}

/* Browser-APIs, die noch nicht in lib.dom stehen, und eigene Zusatzfelder */
declare global {
  interface Window { webkitAudioContext?: typeof AudioContext; EyeDropper?: new () => { open(): Promise<{ sRGBHex: string }> } }
  interface Navigator { deviceMemory?: number }
  interface HTMLImageElement { _w?: number; _h?: number }
  interface HTMLCanvasElement { _full?: () => HTMLCanvasElement }
  function isNaN(v: number | Date | string): boolean
}
declare module 'react' {
  interface InputHTMLAttributes<T> { directory?: string }
}
