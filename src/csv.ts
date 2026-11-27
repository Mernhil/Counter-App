import { format } from 'date-fns'
import type { Counter, Tap } from './types'

/** Quotes a CSV field; also defuses spreadsheet formulas (=, +, -, @ at the start). */
export function csvField(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

/** One row per live tap, oldest first: counter, date, time, note. Local time zone. */
export function tapsToCsv(counters: Counter[], taps: Tap[]): string {
  const names = new Map(counters.filter((c) => !c.deleted).map((c) => [c.id, c.name]))
  const rows = taps
    .filter((t) => !t.deleted && names.has(t.counterId))
    .sort((a, b) => a.timestamp - b.timestamp)
    .map((t) => [names.get(t.counterId)!, format(t.timestamp, 'yyyy-MM-dd'), format(t.timestamp, 'HH:mm'), t.note].map(csvField).join(','))
  return ['Counter,Date,Time,Note', ...rows].join('\r\n') + '\r\n'
}
