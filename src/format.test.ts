import { describe, expect, it } from 'vitest'
import { fmtDuration, hourLabel, readableOn } from './format'

describe('format', () => {
  it('formats durations', () => {
    expect(fmtDuration(10_000)).toBe('1 min')
    expect(fmtDuration(45 * 60_000)).toBe('45 min')
    expect(fmtDuration(210 * 60_000)).toBe('3.5 h')
    expect(fmtDuration(72 * 3600_000)).toBe('3 days')
  })

  it('labels hours', () => {
    expect(hourLabel(9)).toBe('09:00–10:00')
    expect(hourLabel(23)).toBe('23:00–00:00')
  })

  it('picks readable text colour for every counter colour', () => {
    expect(readableOn('#fdcb6e')).toBe('#000000') // yellow
    expect(readableOn('#00cec9')).toBe('#000000') // teal
    expect(readableOn('#6c5ce7')).toBe('#ffffff') // purple
    expect(readableOn('#d63031')).toBe('#ffffff') // red
    expect(readableOn('nonsense')).toBe('#ffffff')
  })
})
