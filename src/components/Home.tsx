import { useRef, useState } from 'react'
import { addCounter, addTap, undoLastTap, updateTap } from '../db'
import { readableOn, timeSince } from '../format'
import { useCounters, useNow, useTapsByCounter } from '../hooks'
import { countToday, goalMet, goalStreak, lastTapTime, streaks } from '../stats'
import type { Counter } from '../types'
import { CounterForm } from './CounterForm'
import { Modal } from './Modal'

interface Toast {
  counter: Counter
  tapId: string
}

export function Home({ onOpenHistory }: { onOpenHistory: (id: string) => void }) {
  const counters = useCounters()
  const taps = useTapsByCounter()
  const now = useNow()
  const [adding, setAdding] = useState(false)
  const [toast, setToast] = useState<Toast | null>(null)
  const [noteFor, setNoteFor] = useState<Toast | null>(null)
  const toastTimer = useRef<number>(undefined)

  if (!counters || !taps) return null

  async function tap(c: Counter) {
    const t = await addTap(c.id)
    navigator.vibrate?.(15)
    setToast({ counter: c, tapId: t.id })
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 5000)
  }

  /** Holding the button adds +1 and goes straight to the note, skipping the toast. */
  async function tapWithNote(c: Counter) {
    const t = await addTap(c.id)
    navigator.vibrate?.([15, 40, 15])
    window.clearTimeout(toastTimer.current)
    setToast(null)
    setNoteFor({ counter: c, tapId: t.id })
  }

  async function undo(c: Counter) {
    await undoLastTap(c.id)
    setToast(null)
  }

  return (
    <div className="screen">
      <header className="top">
        <h1>Today</h1>
        <button className="btn primary small" onClick={() => setAdding(true)}>
          + Counter
        </button>
      </header>

      {counters.length === 0 && (
        <div className="empty">
          <p>No counters yet.</p>
          <p>Create one for anything you want to count — coffee, headaches, workouts…</p>
          <button className="btn primary" onClick={() => setAdding(true)}>
            Create your first counter
          </button>
        </div>
      )}

      <div className="cards">
        {counters.map((c) => {
          const ts = (taps.get(c.id) ?? []).map((t) => t.timestamp)
          const s = streaks(ts, now)
          const today = countToday(ts, now)
          return (
            <section key={c.id} className="card" style={{ '--c': c.color } as React.CSSProperties}>
              <div className="card-head">
                <span className="card-name">
                  <span aria-hidden>{c.icon}</span> {c.name}
                </span>
                <button className="link" onClick={() => onOpenHistory(c.id)}>
                  History
                </button>
              </div>

              <TapButton
                color={c.color}
                label={`Add one to ${c.name}. ${today} today. Hold to add a note.`}
                onTap={() => tap(c)}
                onHold={() => tapWithNote(c)}
              >
                <span className="tap-count">{today}</span>
                <span className="tap-label">{c.goal ? `${c.goal.type === 'min' ? 'goal' : 'limit'} ${c.goal.target}` : 'tap to add +1 · hold for a note'}</span>
              </TapButton>

              {c.goal && (
                <p className={`goal ${goalMet(today, c.goal) ? 'ok' : 'miss'}`} role="status">
                  {goalMet(today, c.goal) ? '✓' : '✗'}{' '}
                  {c.goal.type === 'min'
                    ? today >= c.goal.target ? 'Goal reached' : `${c.goal.target - today} to go`
                    : today <= c.goal.target ? `${c.goal.target - today} left today` : `${today - c.goal.target} over the limit`}
                  {' · '}
                  <b>{goalStreak(ts, c.goal, Math.min(c.createdAt, ...ts), now)}</b> day goal streak
                </p>
              )}

              <div className="mini">
                <span>
                  <b>{s.current}</b> day streak
                </span>
                <span>
                  Last <b>{timeSince(lastTapTime(ts), now)}</b>
                </span>
                <button className="link" onClick={() => undo(c)} disabled={!ts.length}>
                  Undo
                </button>
              </div>
            </section>
          )
        })}
      </div>

      {toast && (
        <div className="toast" role="status">
          <span>
            {toast.counter.icon} +1 {toast.counter.name}
          </span>
          <button onClick={() => undo(toast.counter)}>Undo</button>
          <button
            onClick={() => {
              setNoteFor(toast)
              setToast(null)
            }}
          >
            Note
          </button>
        </div>
      )}

      {noteFor && <NoteModal toast={noteFor} onClose={() => setNoteFor(null)} />}

      {adding && (
        <CounterForm
          title="New counter"
          onClose={() => setAdding(false)}
          onSave={async (v) => {
            await addCounter(v.name, v.color, v.icon, v.goal)
            setAdding(false)
          }}
        />
      )}
    </div>
  )
}

function NoteModal({ toast, onClose }: { toast: Toast; onClose: () => void }) {
  const [note, setNote] = useState('')
  return (
    <Modal title={`Note for ${toast.counter.name}`} onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          await updateTap(toast.tapId, { note: note.trim() })
          onClose()
        }}
      >
        <input autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="What was going on?" />
        <div className="row end">
          <button type="button" className="btn ghost" onClick={onClose}>
            Skip
          </button>
          <button type="submit" className="btn primary">
            Save
          </button>
        </div>
      </form>
    </Modal>
  )
}

const HOLD_MS = 500

/** A button that fires `onTap` on a normal press and `onHold` (instead) after a long press. */
function TapButton({ color, label, onTap, onHold, children }: { color: string; label: string; onTap: () => void; onHold: () => void; children: React.ReactNode }) {
  const timer = useRef<number>(undefined)
  const held = useRef(false)
  const cancel = () => window.clearTimeout(timer.current)
  return (
    <button
      className="tap"
      style={{ color: readableOn(color) }}
      aria-label={label}
      onPointerDown={() => {
        held.current = false
        cancel()
        timer.current = window.setTimeout(() => {
          held.current = true
          onHold()
        }, HOLD_MS)
      }}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onContextMenu={(e) => e.preventDefault()}
      onClick={() => {
        // A completed long press already handled this gesture; keyboard clicks (no pointerdown) fall through.
        if (held.current) held.current = false
        else onTap()
      }}
    >
      {children}
    </button>
  )
}
