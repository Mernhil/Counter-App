import { beforeEach, describe, expect, it } from 'vitest'
import {
  addCounter,
  addTap,
  applyImport,
  db,
  deleteCounter,
  exportData,
  importData,
  moveCounter,
  planImport,
  undoLastTap,
  updateCounter,
} from './db'

beforeEach(async () => {
  await db.counters.clear()
  await db.taps.clear()
})

const liveNames = async () => (await db.counters.where('deleted').equals(0).sortBy('order')).map((c) => c.name)

describe('counters', () => {
  it('gives unique increasing order even after a delete', async () => {
    const a = await addCounter('A', '#000', 'x')
    await addCounter('B', '#000', 'x')
    await deleteCounter(a.id)
    const c = await addCounter('C', '#000', 'x')
    const orders = (await db.counters.toArray()).map((x) => x.order)
    expect(new Set(orders).size).toBe(3)
    expect(c.order).toBe(3)
  })

  it('moves counters up and down, clamped at the ends', async () => {
    const a = await addCounter('A', '#000', 'x')
    const b = await addCounter('B', '#000', 'x')
    const c = await addCounter('C', '#000', 'x')
    await moveCounter(c.id, 'up')
    expect(await liveNames()).toEqual(['A', 'C', 'B'])
    await moveCounter(a.id, 'up')
    expect(await liveNames()).toEqual(['A', 'C', 'B'])
    await moveCounter(a.id, 'down')
    expect(await liveNames()).toEqual(['C', 'A', 'B'])
    await moveCounter(b.id, 'down')
    expect(await liveNames()).toEqual(['C', 'A', 'B'])
  })

  it('move ignores soft-deleted counters and renumbers', async () => {
    const a = await addCounter('A', '#000', 'x')
    const b = await addCounter('B', '#000', 'x')
    const c = await addCounter('C', '#000', 'x')
    await deleteCounter(b.id)
    await moveCounter(c.id, 'up')
    expect(await liveNames()).toEqual(['C', 'A'])
    expect((await db.counters.get(a.id))?.order).toBe(2)
  })

  it('stores, changes and removes a goal', async () => {
    const a = await addCounter('A', '#000', 'x', { type: 'max', target: 3 })
    expect((await db.counters.get(a.id))?.goal).toEqual({ type: 'max', target: 3 })
    await updateCounter(a.id, { goal: { type: 'min', target: 8 } })
    expect((await db.counters.get(a.id))?.goal).toEqual({ type: 'min', target: 8 })
    await updateCounter(a.id, { goal: undefined })
    expect((await db.counters.get(a.id))?.goal).toBeUndefined()
  })
})

describe('taps', () => {
  it('deleteCounter soft-deletes its taps', async () => {
    const a = await addCounter('A', '#000', 'x')
    await addTap(a.id)
    await deleteCounter(a.id)
    expect((await db.counters.get(a.id))?.deleted).toBe(1)
    expect((await db.taps.toArray()).every((t) => t.deleted === 1)).toBe(true)
  })

  it('undoLastTap removes the newest live tap only', async () => {
    const a = await addCounter('A', '#000', 'x')
    await addTap(a.id, 1000)
    const newest = await addTap(a.id, 3000)
    await addTap(a.id, 2000)
    expect((await undoLastTap(a.id))?.id).toBe(newest.id)
    expect((await undoLastTap(a.id))?.timestamp).toBe(2000)
    expect((await undoLastTap(a.id))?.timestamp).toBe(1000)
    expect(await undoLastTap(a.id)).toBeUndefined()
  })
})

describe('import', () => {
  it('round-trips an export into an empty database', async () => {
    const a = await addCounter('A', '#000', 'x', { type: 'min', target: 2 })
    await addTap(a.id, 5, 'hi')
    const file = JSON.parse(JSON.stringify(await exportData()))
    await db.counters.clear()
    await db.taps.clear()
    const plan = await planImport(file)
    expect([plan.newCounters.length, plan.newTaps.length, plan.updatedCounters.length]).toEqual([1, 1, 0])
    expect(await applyImport(plan)).toEqual({ counters: 1, taps: 1 })
    expect((await db.counters.get(a.id))?.goal).toEqual({ type: 'min', target: 2 })
  })

  it('newer updatedAt wins; older or equal is ignored; plan writes nothing', async () => {
    const a = await addCounter('A', '#000', 'x')
    const file = JSON.parse(JSON.stringify(await exportData()))
    file.counters[0].name = 'Older'
    file.counters[0].updatedAt = a.updatedAt - 1
    const plan = await planImport(file)
    expect(plan.updatedCounters).toHaveLength(0)
    await importData(file)
    expect((await db.counters.get(a.id))?.name).toBe('A')

    file.counters[0].name = 'Newer'
    file.counters[0].updatedAt = a.updatedAt + 10
    expect((await planImport(file)).updatedCounters).toHaveLength(1)
    expect((await db.counters.get(a.id))?.name).toBe('A') // planning wrote nothing
    await importData(file)
    expect((await db.counters.get(a.id))?.name).toBe('Newer')
  })

  it('rejects other files and damaged rows without writing anything', async () => {
    const a = await addCounter('A', '#000', 'x')
    await addTap(a.id)
    const good = JSON.parse(JSON.stringify(await exportData()))
    await db.counters.clear()
    await db.taps.clear()

    await expect(planImport(null)).rejects.toThrow('not a Life Stats Counter')
    await expect(planImport({ app: 'other' })).rejects.toThrow('not a Life Stats Counter')

    const badCounter = structuredClone(good)
    badCounter.counters[0].order = 'first'
    await expect(importData(badCounter)).rejects.toThrow('counter #1')

    const badTap = structuredClone(good)
    badTap.taps[0].timestamp = null
    await expect(importData(badTap)).rejects.toThrow('tap #1')

    const badGoal = structuredClone(good)
    badGoal.counters[0].goal = { type: 'sometimes', target: 1 }
    await expect(importData(badGoal)).rejects.toThrow('counter #1')

    const nullRow = structuredClone(good)
    nullRow.taps.push(null)
    await expect(importData(nullRow)).rejects.toThrow('tap #2')

    expect(await db.counters.count()).toBe(0)
    expect(await db.taps.count()).toBe(0)
  })
})
