import { describe, expect, it } from 'vitest'
import { csvField, tapsToCsv } from './csv'
import type { Counter, Tap } from './types'

const c = (id: string, name: string, deleted: 0 | 1 = 0): Counter => ({ id, name, color: '#000', icon: 'x', order: 1, createdAt: 0, updatedAt: 0, deleted })
const t = (id: string, counterId: string, timestamp: number, note = '', deleted: 0 | 1 = 0): Tap => ({ id, counterId, timestamp, note, createdAt: 0, updatedAt: 0, deleted })
const at = (d: number, h: number, m = 0) => new Date(2026, 2, d, h, m).getTime()

describe('csv', () => {
  it('quotes commas, quotes and newlines', () => {
    expect(csvField('plain')).toBe('plain')
    expect(csvField('a,b')).toBe('"a,b"')
    expect(csvField('say "hi"')).toBe('"say ""hi"""')
    expect(csvField('l1\nl2')).toBe('"l1\nl2"')
  })

  it('defuses spreadsheet formulas', () => {
    expect(csvField('=SUM(A1)')).toBe("'=SUM(A1)")
    expect(csvField('@x')).toBe("'@x")
    expect(csvField('-1')).toBe("'-1")
  })

  it('exports live taps of live counters, oldest first', () => {
    const csv = tapsToCsv(
      [c('a', 'Coffee'), c('b', 'Gone', 1)],
      [t('1', 'a', at(5, 9, 5), 'late, tired'), t('2', 'a', at(4, 8)), t('3', 'a', at(4, 9), '', 1), t('4', 'b', at(4, 10))],
    )
    expect(csv).toBe('Counter,Date,Time,Note\r\nCoffee,2026-03-04,08:00,\r\nCoffee,2026-03-05,09:05,"late, tired"\r\n')
  })

  it('exports just the header when empty', () => {
    expect(tapsToCsv([], [])).toBe('Counter,Date,Time,Note\r\n')
  })
})
