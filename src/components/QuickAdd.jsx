import { forwardRef, useEffect, useMemo, useState } from 'react'
import { parseQuickAdd } from '../lib/parse.js'
import { dueLabel, shortDate } from '../lib/dates.js'
import { describeRecur } from '../lib/recur.js'

const DRAFT_KEY = 'taskmanager.draft'
const PRIORITY_NAMES = { 1: 'Low', 2: 'Medium', 3: 'High' }

// The draft keeps both the text and which recognised pieces the user switched
// off, so a reload can't silently turn "every monday" back into a rule.
const KINDS = ['due', 'recur', 'waitingOn', 'priority', 'tags']
function readDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_KEY)
    if (!raw) return { text: '', ignored: [] }
    try {
      const d = JSON.parse(raw)
      if (d && typeof d === 'object' && typeof d.text === 'string') {
        return { text: d.text, ignored: Array.isArray(d.ignored) ? d.ignored.filter((k) => KINDS.includes(k)) : [] }
      }
    } catch {
      /* older plain-text draft */
    }
    return { text: raw, ignored: [] }
  } catch {
    return { text: '', ignored: [] }
  }
}

// One line to capture a task without touching the mouse. Whatever is typed
// is kept as a draft, so a reload or closed tab doesn't eat it.
const QuickAdd = forwardRef(function QuickAdd({ today, onAdd, defaults }, ref) {
  const [initialDraft] = useState(readDraft)
  const [text, setText] = useState(initialDraft.text)
  const [ignored, setIgnored] = useState(() => new Set(initialDraft.ignored))

  useEffect(() => {
    try {
      if (text) localStorage.setItem(DRAFT_KEY, JSON.stringify({ text, ignored: [...ignored] }))
      else localStorage.removeItem(DRAFT_KEY)
    } catch {
      /* draft is a nicety */
    }
  }, [text, ignored])

  const parsed = useMemo(() => parseQuickAdd(text, today, ignored), [text, today, ignored])

  const submit = (e) => {
    e.preventDefault()
    if (!parsed.title.trim()) return
    onAdd({
      title: parsed.title,
      due: parsed.due ?? defaults.due ?? null,
      priority: parsed.priority,
      tags: parsed.tags,
      waitingOn: parsed.waitingOn,
      recur: parsed.recur,
    })
    setText('')
    setIgnored(new Set())
  }

  const chips = []
  if (parsed.due) {
    const m = parsed.matches.find((x) => x.kind === 'due' || x.kind === 'recur')
    chips.push({ kind: parsed.matches.some((x) => x.kind === 'due') ? 'due' : 'recur', label: `📅 ${dueLabel(parsed.due, today)} · ${shortDate(parsed.due, today)}`, from: m?.text })
  } else if (defaults.due && parsed.title) {
    chips.push({ kind: null, label: `📅 ${dueLabel(defaults.due, today)} (this view)` })
  }
  if (parsed.recur) chips.push({ kind: 'recur', label: `↻ ${describeRecur(parsed.recur, parsed.due)}` })
  if (parsed.waitingOn) chips.push({ kind: 'waitingOn', label: `⇄ Waiting on ${parsed.waitingOn}` })
  if (parsed.priority) chips.push({ kind: 'priority', label: `⚑ ${PRIORITY_NAMES[parsed.priority]} priority` })
  if (parsed.tags.length) chips.push({ kind: 'tags', label: parsed.tags.map((t) => '#' + t).join(' ') })

  const ignore = (kind) => setIgnored((s) => new Set(s).add(kind))
  const disabled = [...ignored]

  return (
    <form className="quickadd" onSubmit={submit} role="search" aria-label="Add a task">
      <div className="quickadd-row">
        <span className="quickadd-plus" aria-hidden="true">＋</span>
        <input
          ref={ref}
          className="quickadd-input"
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            if (!e.target.value) setIgnored(new Set())
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              if (text) {
                setText('')
                setIgnored(new Set())
              } else e.currentTarget.blur()
            }
          }}
          placeholder="Add a task — e.g. “Send contract @Alex fri #legal !1”"
          aria-label="New task. Supports dates like tomorrow or fri, @person, #tag, !1 priority, every week"
          autoComplete="off"
          enterKeyHint="done"
        />
        <button type="submit" className="btn primary" disabled={!parsed.title.trim()}>
          Add
        </button>
      </div>
      {(chips.length > 0 || disabled.length > 0) && text && (
        <div className="quickadd-chips" aria-live="polite">
          {chips.map((c, i) => (
            <span key={i} className="chip parsed">
              {c.label}
              {c.kind && (
                <button
                  type="button"
                  className="chip-x"
                  onClick={() => ignore(c.kind)}
                  title="Keep these words in the title instead"
                  aria-label={`Don't treat as ${c.kind}; keep the words in the title`}
                >
                  ×
                </button>
              )}
            </span>
          ))}
          {disabled.length > 0 && (
            <button type="button" className="linklike small" onClick={() => setIgnored(new Set())}>
              re-detect
            </button>
          )}
        </div>
      )}
    </form>
  )
})

export default QuickAdd
