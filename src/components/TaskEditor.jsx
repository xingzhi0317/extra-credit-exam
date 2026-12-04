import { useEffect, useRef, useState } from 'react'
import { addDays, nextWeekday, dueLabel, shortDate, longDate, isISODate, isWeekend } from '../lib/dates.js'
import { RECUR_PRESETS, recurKey, describeRecur } from '../lib/recur.js'
import { uid } from '../lib/store.js'

const PRIORITIES = [
  { v: 0, label: 'None' },
  { v: 1, label: 'Low' },
  { v: 2, label: 'Medium' },
  { v: 3, label: 'High' },
]

const parseTags = (s) => [...new Set(s.split(/[\s,]+/).map((x) => x.replace(/^#+/, '').toLowerCase()).filter(Boolean))]

// Side panel (full screen on phones). Every field saves as you type; there is
// no Save button to forget.
export default function TaskEditor({ task, today, people, onPatch, onClose, onToggle, onDelete, onDuplicate, onCopy, onEmail, focusTitle, notSaving = false }) {
  const [title, setTitle] = useState(task.title)
  const [tagText, setTagText] = useState(task.tags.join(' '))
  const [newSub, setNewSub] = useState('')
  // Local text so spaces can be typed ("Mary Ann"); the saved name is trimmed.
  const [person, setPerson] = useState(task.waitingOn || '')
  const titleRef = useRef(null)
  const panelRef = useRef(null)

  // Re-sync local drafts when another task is opened or the task changes
  // underneath us (undo, another tab).
  useEffect(() => setTitle(task.title), [task.id, task.title])
  useEffect(() => {
    setTagText((cur) => (parseTags(cur).join(' ') === task.tags.join(' ') ? cur : task.tags.join(' ')))
  }, [task.id, task.tags])
  useEffect(() => {
    setPerson((cur) => ((cur.trim() || null) === task.waitingOn ? cur : task.waitingOn || ''))
  }, [task.id, task.waitingOn])

  // Grow the title box to fit long titles (field-sizing isn't in every browser).
  useEffect(() => {
    const el = titleRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px`
  }, [title])

  useEffect(() => {
    if (focusTitle) titleRef.current?.focus()
    else panelRef.current?.focus()
  }, [task.id, focusTitle])

  const patch = (p, field) => onPatch(task.id, p, field ? `edit:${task.id}:${field}` : null)

  const setDue = (due) => patch({ due })
  // Typing a date (12/25/2026) changes the field once per segment. Treat one
  // visit to the field as one edit: a single undo step, and "pushed back"
  // counted against the date it had before, not the half-typed ones.
  const dueBurst = useRef(null)
  const typeDue = (due) => {
    if (!dueBurst.current) dueBurst.current = { key: `edit:${task.id}:due:${Date.now()}`, due: task.due, slips: task.slips }
    const b = dueBurst.current
    const slips = !task.done && b.due && due && due > b.due ? b.slips + 1 : b.slips
    onPatch(task.id, { due, slips }, b.key)
  }
  const setRecur = (key) => {
    const preset = RECUR_PRESETS.find((p) => p.key === key)
    if (!preset) return
    // A repeating task needs a start date; default to today (or Monday for a
    // weekday rule chosen at the weekend).
    const start = preset.recur && preset.recur.freq === 'weekday' && isWeekend(today) ? nextWeekday(today, 1) : today
    patch(preset.recur && !task.due ? { recur: preset.recur, due: start } : { recur: preset.recur })
  }

  const updateSub = (id, p) =>
    patch({ subtasks: task.subtasks.map((s) => (s.id === id ? { ...s, ...p } : s)) }, 'text' in p ? `sub:${id}` : null)
  const removeSub = (id) => patch({ subtasks: task.subtasks.filter((s) => s.id !== id) })
  const addSub = () => {
    const text = newSub.trim()
    if (!text) return
    patch({ subtasks: [...task.subtasks, { id: uid(), text, done: false }] })
    setNewSub('')
  }

  const rk = recurKey(task.recur)

  return (
    <aside
      className="editor"
      aria-label="Task details"
      ref={panelRef}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          onClose()
        }
      }}
    >
      <div className="editor-head">
        <button type="button" className="btn ghost" onClick={onClose} aria-label="Close details (Esc)">
          ← Back
        </button>
        {/* On a phone this panel covers the app's warning banner, so say it here too. */}
        <span className={`saved-note${notSaving ? ' not-saved' : ''}`} aria-live="polite">
          {notSaving ? 'Not saved — download a backup' : 'Saved automatically'}
        </span>
      </div>

      <div className="editor-body">
        <div className="editor-title-row">
          <button
            type="button"
            className={`check big${task.done ? ' checked' : ''}`}
            role="checkbox"
            aria-checked={task.done}
            aria-label={task.done ? 'Mark not done' : 'Complete task'}
            onClick={() => onToggle(task.id)}
          >
            <span aria-hidden="true">✓</span>
          </button>
          <textarea
            ref={titleRef}
            className="editor-title"
            value={title}
            rows={1}
            aria-label="Title"
            onChange={(e) => {
              const v = e.target.value.replace(/\n/g, ' ')
              setTitle(v)
              if (v.trim()) patch({ title: v.trim() }, 'title')
            }}
            onBlur={() => {
              if (!title.trim()) setTitle(task.title)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                e.currentTarget.blur()
              }
            }}
          />
        </div>
        {task.done && <p className="banner subtle">Completed. Tick the circle again to reopen it.</p>}

        <div className="field">
          <span className="field-label" id="due-label">
            {task.waitingOn ? 'Follow up on' : 'Due'}
          </span>
          <div className="due-row">
            <input
              type="date"
              value={task.due || ''}
              min="1900-01-01"
              max="9999-12-31"
              aria-labelledby="due-label"
              onChange={(e) => {
                const v = e.target.value
                // Ignore half-typed or out-of-range dates (e.g. a 6-digit year)
                // so only a real calendar date is ever saved.
                if (!v) typeDue(null)
                else if (isISODate(v) && v >= '1900') typeDue(v)
              }}
              onFocus={() => (dueBurst.current = null)}
              onBlur={() => (dueBurst.current = null)}
            />
            <div className="seg" role="group" aria-label="Quick dates">
              <button type="button" className={task.due === today ? 'on' : ''} onClick={() => setDue(today)}>
                Today
              </button>
              <button type="button" className={task.due === addDays(today, 1) ? 'on' : ''} onClick={() => setDue(addDays(today, 1))}>
                Tomorrow
              </button>
              <button type="button" onClick={() => setDue(nextWeekday(today, 1))}>
                Next Mon
              </button>
              <button type="button" onClick={() => setDue(null)} disabled={!task.due}>
                Clear
              </button>
            </div>
          </div>
          {task.due && (
            <span className="field-hint">
              {dueLabel(task.due, today)}
              {dueLabel(task.due, today) !== shortDate(task.due, today) ? ` · ${shortDate(task.due, today)}` : ''}
              {task.slips > 0 && ` · pushed back ${task.slips}×`}
            </span>
          )}
        </div>

        <label className="field">
          <span className="field-label">Repeat</span>
          <select value={rk === 'custom' ? 'custom' : rk} onChange={(e) => setRecur(e.target.value)}>
            {rk === 'custom' && <option value="custom">{describeRecur(task.recur)}</option>}
            {RECUR_PRESETS.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </select>
          {task.recur && (
            <span className="field-hint">
              {describeRecur(task.recur, task.slot)}. When you complete it, the next one is scheduled automatically.
            </span>
          )}
          {task.recur && !task.done && task.slot && task.due && task.due !== task.slot && (
            <span className="field-hint pushed">
              Only this one was moved (it was due {longDate(task.slot, today)}); the schedule stays the same.{' '}
              <button type="button" className="linklike inline" onClick={() => patch({ slot: task.due })}>
                Repeat from {dueLabel(task.due, today)} instead
              </button>
            </span>
          )}
        </label>

        <label className="field">
          <span className="field-label">Waiting on</span>
          <input
            type="text"
            list="people-list"
            value={person}
            placeholder="Someone else's to deliver? Add their name"
            onChange={(e) => {
              setPerson(e.target.value)
              patch({ waitingOn: e.target.value.trim() || null }, 'waitingOn')
            }}
            onBlur={() => setPerson(task.waitingOn || '')}
          />
          <datalist id="people-list">
            {people.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
        </label>

        <div className="field">
          <span className="field-label" id="prio-label">
            Priority
          </span>
          <div className="seg" role="radiogroup" aria-labelledby="prio-label">
            {PRIORITIES.map((p) => (
              <button
                type="button"
                key={p.v}
                role="radio"
                aria-checked={task.priority === p.v}
                className={`${task.priority === p.v ? 'on' : ''} prio-btn-${p.v}`}
                onClick={() => patch({ priority: p.v })}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <label className="field">
          <span className="field-label">Tags</span>
          <input
            type="text"
            value={tagText}
            placeholder="work home errands"
            onChange={(e) => {
              setTagText(e.target.value)
              patch({ tags: parseTags(e.target.value) }, 'tags')
            }}
            onBlur={() => setTagText(task.tags.join(' '))}
          />
        </label>

        <div className="field">
          <span className="field-label">
            Checklist {task.subtasks.length > 0 && `(${task.subtasks.filter((s) => s.done).length}/${task.subtasks.length})`}
          </span>
          <ul className="subtasks">
            {task.subtasks.map((s) => (
              <li key={s.id}>
                <input
                  type="checkbox"
                  checked={s.done}
                  onChange={(e) => updateSub(s.id, { done: e.target.checked })}
                  aria-label={`Done: ${s.text}`}
                />
                <input
                  type="text"
                  className={s.done ? 'struck' : ''}
                  value={s.text}
                  aria-label="Checklist item"
                  onChange={(e) => updateSub(s.id, { text: e.target.value })}
                  onBlur={(e) => {
                    if (!e.target.value.trim()) removeSub(s.id)
                  }}
                />
                <button type="button" className="icon-btn" onClick={() => removeSub(s.id)} aria-label={`Remove ${s.text}`}>
                  ×
                </button>
              </li>
            ))}
          </ul>
          <div className="subtask-add">
            <input
              type="text"
              value={newSub}
              placeholder="Add a step and press Enter"
              aria-label="New checklist item"
              onChange={(e) => setNewSub(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  addSub()
                }
              }}
            />
            <button type="button" className="btn" onClick={addSub} disabled={!newSub.trim()}>
              Add
            </button>
          </div>
        </div>

        <label className="field">
          <span className="field-label">Notes</span>
          <textarea
            className="notes"
            rows={5}
            value={task.notes}
            placeholder="Links, context, what was agreed…"
            onChange={(e) => patch({ notes: e.target.value }, 'notes')}
          />
        </label>

        <div className="editor-actions">
          <button type="button" className="btn" onClick={() => onCopy(task)}>
            Copy as text
          </button>
          <a className="btn" href={onEmail(task)}>
            Email…
          </a>
          <button type="button" className="btn" onClick={() => onDuplicate(task.id)}>
            Duplicate
          </button>
          <button type="button" className="btn danger" onClick={() => onDelete(task.id)}>
            Delete
          </button>
        </div>
        <p className="timestamps">
          Created {new Date(task.createdAt).toLocaleString()}
          {task.completedAt && ` · Completed ${new Date(task.completedAt).toLocaleString()}`}
        </p>
      </div>
    </aside>
  )
}
