import { memo } from 'react'
import { dueLabel, overdueText } from '../lib/dates.js'
import { describeRecur } from '../lib/recur.js'

const PRIORITY_NAMES = { 1: 'Low', 2: 'Medium', 3: 'High' }
const laterLabel = (t, today) => (!t.due || t.due <= today ? 'Push to tomorrow' : 'Push back one day')

function TaskItem({ task: t, today, selected, onSelect, onOpen, onToggle, onSnooze, onTag, onPerson, showPerson = true }) {
  const overdue = !t.done && t.due && t.due < today
  const dueToday = !t.done && t.due === today
  const subDone = t.subtasks.filter((s) => s.done).length

  return (
    <li
      className={`task${selected ? ' selected' : ''}${t.done ? ' done' : ''} p${t.priority}`}
      data-task-id={t.id}
      onClick={() => {
        onSelect(t.id)
        onOpen(t.id)
      }}
    >
      <button
        type="button"
        className={`check${t.done ? ' checked' : ''}`}
        role="checkbox"
        aria-checked={t.done}
        aria-label={t.done ? `Mark “${t.title}” not done` : `Complete “${t.title}”`}
        onClick={(e) => {
          e.stopPropagation()
          // After a completion the next row slides under the pointer; the second
          // click of a double-click must not complete that one too.
          if (e.detail > 1) return
          onToggle(t.id)
        }}
      >
        <span aria-hidden="true">✓</span>
      </button>
      <div className="task-body">
        <button
          type="button"
          className="task-title"
          onClick={(e) => {
            e.stopPropagation()
            onSelect(t.id)
            onOpen(t.id)
          }}
          onFocus={() => onSelect(t.id)}
        >
          {t.title}
        </button>
        <div className="task-meta">
          {t.priority > 0 && !t.done && (
            <span className={`meta prio prio-${t.priority}`} title={`${PRIORITY_NAMES[t.priority]} priority`}>
              ⚑ {PRIORITY_NAMES[t.priority]}
            </span>
          )}
          {t.due && !t.done && (
            <span className={`meta due${overdue ? ' overdue' : ''}${dueToday ? ' today' : ''}`} title={t.due}>
              {t.waitingOn ? 'Follow up ' : ''}
              {overdue ? `${dueLabel(t.due, today)} · ${overdueText(t.due, today)}` : dueLabel(t.due, today)}
            </span>
          )}
          {t.recur && !t.done && <span className="meta" title="Repeats">↻ {describeRecur(t.recur)}</span>}
          {t.waitingOn && showPerson && (
            <button
              type="button"
              className="meta person"
              onClick={(e) => {
                e.stopPropagation()
                onPerson(t.waitingOn)
              }}
              title={`Show everything waiting on ${t.waitingOn}`}
            >
              ⇄ {t.waitingOn}
            </button>
          )}
          {t.subtasks.length > 0 && (
            <span className="meta" title="Checklist progress">
              ☑ {subDone}/{t.subtasks.length}
            </span>
          )}
          {t.notes.trim() && (
            <span className="meta" title="Has notes" aria-label="Has notes">
              ✎
            </span>
          )}
          {t.slips >= 2 && !t.done && (
            <span className="meta slipped" title="Times this task has been pushed later">
              pushed back {t.slips}×
            </span>
          )}
          {t.tags.map((tag) => (
            <button
              type="button"
              key={tag}
              className="meta tag"
              onClick={(e) => {
                e.stopPropagation()
                onTag(tag)
              }}
              title={`Show all #${tag}`}
            >
              #{tag}
            </button>
          ))}
        </div>
      </div>
      {!t.done && onSnooze && (
        <button
          type="button"
          className="snooze"
          title={`${laterLabel(t, today)} (s)`}
          aria-label={`${laterLabel(t, today)}: “${t.title}”`}
          onClick={(e) => {
            e.stopPropagation()
            if (e.detail > 1) return
            onSnooze(t.id)
          }}
        >
          →
          <span className="snooze-label">{!t.due || t.due <= today ? 'Tomorrow' : '+1 day'}</span>
        </button>
      )}
    </li>
  )
}

export default memo(TaskItem)
