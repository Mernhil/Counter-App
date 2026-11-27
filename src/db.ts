import Dexie, { type EntityTable } from 'dexie'
import type { Counter, ExportFile, Goal, Tap } from './types'

export const db = new Dexie('life-stats-counter') as Dexie & {
  counters: EntityTable<Counter, 'id'>
  taps: EntityTable<Tap, 'id'>
}

db.version(1).stores({
  counters: 'id, order, deleted, updatedAt',
  taps: 'id, counterId, timestamp, deleted, updatedAt, [counterId+timestamp]',
})

const uid = () => crypto.randomUUID()

export const COLORS = ['#6c5ce7', '#e17055', '#00b894', '#0984e3', '#e84393', '#fdcb6e', '#00cec9', '#d63031']
export const COLOR_NAMES: Record<string, string> = {
  '#6c5ce7': 'Purple', '#e17055': 'Orange', '#00b894': 'Green', '#0984e3': 'Blue',
  '#e84393': 'Pink', '#fdcb6e': 'Yellow', '#00cec9': 'Teal', '#d63031': 'Red',
}
export const ICONS = ['💧', '☕', '🚬', '🏃', '😴', '🍎', '💊', '🤧', '📱', '🎮', '🍺', '⭐']

export async function addCounter(name: string, color: string, icon: string, goal?: Goal): Promise<Counter> {
  const now = Date.now()
  // Highest existing order + 1 (a count would collide after deletes). Includes soft-deleted rows.
  const last = await db.counters.orderBy('order').last()
  const order = (last?.order ?? 0) + 1
  const counter: Counter = { id: uid(), name: name.trim(), color, icon, order, createdAt: now, updatedAt: now, deleted: 0 }
  if (goal) counter.goal = goal
  await db.counters.add(counter)
  return counter
}

/** Pass `goal: undefined` to remove the goal. */
export async function updateCounter(id: string, changes: Partial<Pick<Counter, 'name' | 'color' | 'icon' | 'goal'>>) {
  await db.counters.update(id, { ...changes, updatedAt: Date.now() })
}

/** Moves a live counter one place up or down among the live counters. */
export async function moveCounter(id: string, direction: 'up' | 'down') {
  await db.transaction('rw', db.counters, async () => {
    const list = await db.counters.where('deleted').equals(0).sortBy('order')
    const i = list.findIndex((c) => c.id === id)
    const j = direction === 'up' ? i - 1 : i + 1
    if (i < 0 || j < 0 || j >= list.length) return
    ;[list[i], list[j]] = [list[j], list[i]]
    const now = Date.now()
    // Renumber 1..n so orders are always unique; only touch rows whose order changed.
    for (const [k, c] of list.entries()) {
      if (c.order !== k + 1) await db.counters.update(c.id, { order: k + 1, updatedAt: now })
    }
  })
}

/** Soft-deletes the counter and all of its taps. */
export async function deleteCounter(id: string) {
  const now = Date.now()
  await db.transaction('rw', db.counters, db.taps, async () => {
    await db.counters.update(id, { deleted: 1, updatedAt: now })
    await db.taps.where('counterId').equals(id).modify({ deleted: 1, updatedAt: now })
  })
}

export async function addTap(counterId: string, timestamp = Date.now(), note = ''): Promise<Tap> {
  const now = Date.now()
  const tap: Tap = { id: uid(), counterId, timestamp, note, createdAt: now, updatedAt: now, deleted: 0 }
  await db.taps.add(tap)
  return tap
}

export async function updateTap(id: string, changes: Partial<Pick<Tap, 'timestamp' | 'note'>>) {
  await db.taps.update(id, { ...changes, updatedAt: Date.now() })
}

export async function deleteTap(id: string) {
  await db.taps.update(id, { deleted: 1, updatedAt: Date.now() })
}

/** Removes the most recent live tap of a counter. Returns it, or undefined if none. */
export async function undoLastTap(counterId: string): Promise<Tap | undefined> {
  const taps = await db.taps.where('counterId').equals(counterId).filter((t) => !t.deleted).sortBy('timestamp')
  const last = taps[taps.length - 1]
  if (last) await deleteTap(last.id)
  return last
}

export async function exportData(): Promise<ExportFile> {
  const [counters, taps] = await Promise.all([db.counters.toArray(), db.taps.toArray()])
  return { app: 'life-stats-counter', version: 1, exportedAt: Date.now(), counters, taps }
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isStr = (v: unknown): v is string => typeof v === 'string'
const isFlag = (v: unknown): v is 0 | 1 => v === 0 || v === 1

function validCounter(c: any): boolean {
  const goalOk =
    c.goal === undefined ||
    (c.goal !== null && (c.goal.type === 'min' || c.goal.type === 'max') && isNum(c.goal.target) && c.goal.target >= 0)
  return (
    !!c && isStr(c.id) && c.id !== '' && isStr(c.name) && isStr(c.color) && isStr(c.icon) &&
    isNum(c.order) && isNum(c.createdAt) && isNum(c.updatedAt) && isFlag(c.deleted) && goalOk
  )
}

function validTap(t: any): boolean {
  return (
    !!t && isStr(t.id) && t.id !== '' && isStr(t.counterId) && isNum(t.timestamp) && isStr(t.note) &&
    isNum(t.createdAt) && isNum(t.updatedAt) && isFlag(t.deleted)
  )
}

export interface ImportPlan {
  counters: Counter[]
  taps: Tap[]
  /** Rows that do not exist yet / rows that replace an older copy. Rows that are not newer are ignored. */
  newCounters: Counter[]
  updatedCounters: Counter[]
  newTaps: Tap[]
  updatedTaps: Tap[]
}

/** Validates a backup and works out what importing it would change, without writing anything. */
export async function planImport(file: unknown): Promise<ImportPlan> {
  const f = file as Partial<ExportFile>
  if (!f || f.app !== 'life-stats-counter' || f.version !== 1 || !Array.isArray(f.counters) || !Array.isArray(f.taps)) {
    throw new Error('This is not a Life Stats Counter backup file.')
  }
  const badC = f.counters.findIndex((c) => !validCounter(c))
  if (badC >= 0) throw new Error(`Backup is damaged: counter #${badC + 1} is invalid. Nothing was imported.`)
  const badT = f.taps.findIndex((t) => !validTap(t))
  if (badT >= 0) throw new Error(`Backup is damaged: tap #${badT + 1} is invalid. Nothing was imported.`)

  const counters = f.counters
  const taps = f.taps
  const existingC = new Map((await db.counters.bulkGet(counters.map((c) => c.id))).map((c) => [c?.id, c]))
  const existingT = new Map((await db.taps.bulkGet(taps.map((t) => t.id))).map((t) => [t?.id, t]))
  const plan = (rows: { id: string; updatedAt: number }[], existing: Map<string | undefined, { updatedAt: number } | undefined>) => ({
    fresh: rows.filter((r) => !existing.has(r.id)),
    newer: rows.filter((r) => (existing.get(r.id)?.updatedAt ?? Infinity) < r.updatedAt),
  })
  const pc = plan(counters, existingC)
  const pt = plan(taps, existingT)
  return {
    counters,
    taps,
    newCounters: pc.fresh as Counter[],
    updatedCounters: pc.newer as Counter[],
    newTaps: pt.fresh as Tap[],
    updatedTaps: pt.newer as Tap[],
  }
}

/** Writes a planned import: new rows, plus rows newer than the stored copy. */
export async function applyImport(p: ImportPlan): Promise<{ counters: number; taps: number }> {
  const counters = [...p.newCounters, ...p.updatedCounters]
  const taps = [...p.newTaps, ...p.updatedTaps]
  await db.transaction('rw', db.counters, db.taps, async () => {
    await db.counters.bulkPut(counters)
    await db.taps.bulkPut(taps)
  })
  return { counters: counters.length, taps: taps.length }
}

/** Merges a backup into the database; for equal ids the newer updatedAt wins. */
export async function importData(file: unknown): Promise<{ counters: number; taps: number }> {
  return applyImport(await planImport(file))
}
