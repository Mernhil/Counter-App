import { useState } from 'react'
import { COLORS, COLOR_NAMES, ICONS } from '../db'
import type { Goal } from '../types'
import { Modal } from './Modal'

interface Props {
  title: string
  initial?: { name: string; color: string; icon: string; goal?: Goal }
  onSave: (v: { name: string; color: string; icon: string; goal?: Goal }) => void
  onClose: () => void
  onDelete?: () => void
  /** Edit only: reorder the counter. Omit a direction's handler at the end of the list. */
  onMoveUp?: () => void
  onMoveDown?: () => void
}

export function CounterForm({ title, initial, onSave, onClose, onDelete, onMoveUp, onMoveDown }: Props) {
  const [name, setName] = useState(initial?.name ?? '')
  const [color, setColor] = useState(initial?.color ?? COLORS[0])
  const [icon, setIcon] = useState(initial?.icon ?? ICONS[0])
  const [goalType, setGoalType] = useState<Goal['type'] | 'none'>(initial?.goal?.type ?? 'none')
  const [target, setTarget] = useState(String(initial?.goal?.target ?? 1))
  const targetNum = Math.floor(Number(target))
  const goalValid = goalType === 'none' || (Number.isFinite(targetNum) && targetNum >= (goalType === 'min' ? 1 : 0))

  return (
    <Modal title={title} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (name.trim() && goalValid) onSave({ name: name.trim(), color, icon, goal: goalType === 'none' ? undefined : { type: goalType, target: targetNum } })
        }}
      >
        <label className="field">
          Name
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Coffee" maxLength={40} />
        </label>
        <div className="field">
          Color
          <div className="swatches">
            {COLORS.map((c) => (
              <button
                type="button"
                key={c}
                aria-label={`Color ${COLOR_NAMES[c] ?? c}`}
                aria-pressed={c === color}
                className={`swatch${c === color ? ' on' : ''}`}
                style={{ background: c }}
                onClick={() => setColor(c)}
              />
            ))}
          </div>
        </div>
        <div className="field">
          Icon
          <div className="swatches">
            {ICONS.map((i) => (
              <button type="button" key={i} aria-label={`Icon ${i}`} aria-pressed={i === icon} className={`icon-pick${i === icon ? ' on' : ''}`} onClick={() => setIcon(i)}>
                {i}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          Daily goal
          <div className="row">
            <select value={goalType} onChange={(e) => setGoalType(e.target.value as Goal['type'] | 'none')} aria-label="Goal type">
              <option value="none">No goal</option>
              <option value="min">At least</option>
              <option value="max">At most</option>
            </select>
            {goalType !== 'none' && (
              <input type="number" inputMode="numeric" min={goalType === 'min' ? 1 : 0} value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Goal target per day" />
            )}
          </div>
        </div>
        {(onMoveUp || onMoveDown) && (
          <div className="field">
            Position
            <div className="row">
              <button type="button" className="btn ghost small" onClick={onMoveUp} disabled={!onMoveUp}>
                ↑ Move up
              </button>
              <button type="button" className="btn ghost small" onClick={onMoveDown} disabled={!onMoveDown}>
                ↓ Move down
              </button>
            </div>
          </div>
        )}
        <div className="row end">
          {onDelete && (
            <button type="button" className="btn danger" onClick={onDelete}>
              Delete
            </button>
          )}
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={!name.trim() || !goalValid}>
            Save
          </button>
        </div>
      </form>
    </Modal>
  )
}
