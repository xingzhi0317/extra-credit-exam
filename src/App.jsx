import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import './styles.css'
import {
  useTaskStore,
  addTask,
  updateTask,
  toggleDone,
  deleteTasks,
  duplicateTask,
  rescheduleMany,
  validateBackup,
  uid,
} from './lib/store.js'
import { todayISO, addDays, dueLabel, toISO } from './lib/dates.js'
import { VIEWS, buildSections, emptyMessage } from './lib/views.js'
import { nudgeText, taskText, listText, copyText, mailtoHref, downloadFile } from './lib/share.js'
import QuickAdd from './components/QuickAdd.jsx'
import TaskItem from './components/TaskItem.jsx'
import TaskEditor from './components/TaskEditor.jsx'
import HelpDialog from './components/HelpDialog.jsx'
import Toasts from './components/Toasts.jsx'

const isTyping = (el) =>
  el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)

// Ctrl/⌘+Z in a text box that has text in it is the browser's own typing
// undo. Anywhere else (the empty add box right after adding a task, a date
// field, a select) it undoes the last change to the tasks.
const hasTextUndo = (el) =>
  !!el &&
  (el.isContentEditable ||
    (el.tagName === 'TEXTAREA' && el.value !== '') ||
    (el.tagName === 'INPUT' && /^(text|search|email|url|tel|password)$/i.test(el.type) && el.value !== ''))

// "Today" has to roll over at midnight even if the tab stays open for days.
function useToday() {
  const [today, setToday] = useState(todayISO)
  useEffect(() => {
    const check = () => setToday((cur) => (cur === todayISO() ? cur : todayISO()))
    const id = setInterval(check, 30000)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('focus', check)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('focus', check)
    }
  }, [])
  return today
}

export default function App() {
  const { state, commit, undo, redo, breakCoalesce, topUndoId, problem, setProblem } = useTaskStore()
  const today = useToday()
  const [params, setParams] = useSearchParams()
  const view = VIEWS.some((v) => v.key === params.get('view')) ? params.get('view') : 'today'
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState(null)
  const [openId, setOpenId] = useState(null)
  const [focusTitle, setFocusTitle] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [toasts, setToasts] = useState([])
  const quickRef = useRef(null)
  const searchRef = useRef(null)
  const fileRef = useRef(null)
  const listRef = useRef(null)
  const menuRef = useRef(null)

  // Close the ⋯ menu on any click outside it, like a normal menu.
  useEffect(() => {
    const onDown = (e) => {
      const m = menuRef.current
      if (m && m.open && !m.contains(e.target)) m.removeAttribute('open')
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [])

  const tasks = state.tasks
  const sections = useMemo(() => buildSections(view, tasks, today, query), [view, tasks, today, query])
  const flat = useMemo(() => sections.flatMap((s) => s.tasks), [sections])
  const openTask = openId ? tasks.find((t) => t.id === openId) : null
  const people = useMemo(() => [...new Set(tasks.map((t) => t.waitingOn).filter(Boolean))].sort(), [tasks])

  const counts = useMemo(() => {
    const open = tasks.filter((t) => !t.done)
    return {
      today: open.filter((t) => t.due && t.due <= today).length,
      overdue: open.filter((t) => t.due && t.due < today).length,
      upcoming: open.filter((t) => t.due && t.due > today).length,
      waiting: open.filter((t) => t.waitingOn).length,
      anytime: open.filter((t) => !t.due).length,
      all: open.length,
      done: tasks.length - open.length,
    }
  }, [tasks, today])

  useEffect(() => {
    document.title = counts.today ? `(${counts.today}) Tasks` : 'Tasks'
  }, [counts.today])

  // Close the editor if its task disappears (deleted, undone, another tab).
  useEffect(() => {
    if (openId && !openTask) setOpenId(null)
  }, [openId, openTask])

  // ---- toasts --------------------------------------------------------------
  const dismissToast = useCallback((id) => setToasts((ts) => ts.filter((t) => t.id !== id)), [])
  const toast = useCallback((message, opts = {}) => {
    const t = { id: uid(), message, ...opts }
    if (t.action) t.undoId = topUndoId()
    // Only the newest Undo is offered, so it always undoes what it says.
    setToasts((ts) => [...ts.filter((x) => !(t.action && x.action)), t].slice(-3))
  }, [topUndoId])

  // An Undo button must undo what its toast describes. As soon as any other
  // change lands (an edit, another tab, Ctrl+Z), withdraw stale Undo buttons.
  useEffect(() => {
    const top = topUndoId()
    setToasts((ts) => (ts.some((x) => x.action && x.undoId !== top) ? ts.filter((x) => !x.action || x.undoId === top) : ts))
  }, [state, topUndoId])

  const doUndo = useCallback(() => {
    const label = undo()
    setToasts((ts) => ts.filter((x) => !x.action))
    toast(label ? `Undid: ${label}` : 'Nothing to undo')
  }, [undo, toast])
  const doRedo = useCallback(() => {
    const label = redo()
    toast(label ? `Redid: ${label}` : 'Nothing to redo')
  }, [redo, toast])
  const undoAction = useMemo(() => ({ label: 'Undo', run: doUndo }), [doUndo])

  // ---- actions -------------------------------------------------------------
  const setView = (key) => {
    setParams(key === 'today' ? {} : { view: key })
    setQuery('')
    setSelectedId(null)
  }

  const onAdd = useCallback(
    (fields) => {
      commit((s) => addTask(s, fields), { label: `add “${fields.title}”` })
      const where = fields.due ? dueLabel(fields.due, today) : 'Anytime'
      toast(`Added to ${fields.waitingOn ? `Waiting on ${fields.waitingOn}` : where}`, { action: undoAction })
    },
    [commit, today, toast, undoAction],
  )

  const onToggle = useCallback(
    (id) => {
      const t = tasks.find((x) => x.id === id)
      if (!t) return
      let nextTask = null
      commit(
        (s) => {
          const r = toggleDone(s, id, today)
          nextTask = r.next
          return r.state
        },
        { label: t.done ? `reopen “${t.title}”` : `complete “${t.title}”` },
      )
      if (t.done) toast(`Reopened “${t.title}”`, { action: undoAction })
      else if (nextTask) {
        toast(`Done. Next one: ${dueLabel(nextTask.due, today)}`, { action: undoAction, tone: 'good' })
        if (openId === id) setOpenId(nextTask.id)
      } else toast(`Completed “${t.title}”`, { action: undoAction, tone: 'good' })
    },
    [tasks, commit, today, toast, undoAction, openId],
  )

  const onSnooze = useCallback(
    (id) => {
      const t = tasks.find((x) => x.id === id)
      if (!t) return
      const due = !t.due || t.due <= today ? addDays(today, 1) : addDays(t.due, 1)
      commit((s) => updateTask(s, id, { due }, today, { slip: true }), { label: `push “${t.title}”` })
      toast(`Moved to ${dueLabel(due, today)}`, { action: undoAction })
    },
    [tasks, commit, today, toast, undoAction],
  )

  const onPatch = useCallback(
    (id, patch, coalesce) => commit((s) => updateTask(s, id, patch, today), { label: 'edit', coalesce }),
    [commit, today],
  )

  const onDelete = useCallback(
    (id) => {
      const t = tasks.find((x) => x.id === id)
      if (!t) return
      const idx = flat.findIndex((x) => x.id === id)
      commit((s) => deleteTasks(s, [id]), { label: `delete “${t.title}”` })
      if (openId === id) setOpenId(null)
      if (selectedId === id) {
        const neighbour = flat[idx + 1] || flat[idx - 1]
        setSelectedId(neighbour ? neighbour.id : null)
      }
      toast(`Deleted “${t.title}”`, { action: undoAction })
    },
    [tasks, flat, commit, openId, selectedId, toast, undoAction],
  )

  const onDuplicate = useCallback(
    (id) => {
      let copy = null
      commit(
        (s) => {
          const r = duplicateTask(s, id)
          copy = r.copy
          return r.state
        },
        { label: 'duplicate' },
      )
      if (copy) {
        setOpenId(copy.id)
        setSelectedId(copy.id)
        toast('Duplicated', { action: undoAction })
      }
    },
    [commit, toast, undoAction],
  )

  const onCopy = useCallback(
    async (text, what = 'Copied to clipboard') => {
      const ok = await copyText(text)
      toast(ok ? what : 'Could not copy. Your browser blocked the clipboard.', { tone: ok ? '' : 'bad' })
    },
    [toast],
  )

  const openEditor = useCallback((id, viaKeyboard = false) => {
    setFocusTitle(viaKeyboard)
    setOpenId(id)
  }, [])

  const closeEditor = useCallback(() => {
    breakCoalesce()
    const id = openId
    setOpenId(null)
    // Return focus to the task row for keyboard users.
    requestAnimationFrame(() => {
      const el = id && document.querySelector(`[data-task-id="${id}"] .task-title`)
      if (el) el.focus({ preventScroll: false })
    })
  }, [breakCoalesce, openId])

  const moveOverdueToToday = (list) => {
    commit((s) => rescheduleMany(s, list.map((t) => t.id), today), { label: 'move overdue to today' })
    toast(`Moved ${list.length} task${list.length === 1 ? '' : 's'} to today`, { action: undoAction })
  }

  const clearCompleted = () => {
    const done = tasks.filter((t) => t.done)
    if (!done.length) return
    if (!window.confirm(`Delete ${done.length} completed task${done.length === 1 ? '' : 's'}? You can undo this right after.`)) return
    commit((s) => deleteTasks(s, done.map((t) => t.id)), { label: 'clear completed' })
    toast(`Deleted ${done.length} completed`, { action: undoAction })
  }

  // ---- backup / restore ----------------------------------------------------
  const backup = useCallback(() => {
    const data = JSON.stringify({ app: 'task-manager', version: state.version, exportedAt: new Date().toISOString(), tasks }, null, 2)
    downloadFile(`tasks-backup-${toISO(new Date())}.json`, data)
    toast(`Backup downloaded (${tasks.length} tasks)`)
  }, [state.version, tasks, toast])

  const restore = async (file) => {
    if (!file) return
    let raw
    try {
      raw = JSON.parse(await file.text())
    } catch {
      toast('That file is not valid JSON, so nothing was changed.', { tone: 'bad' })
      return
    }
    const { state: next, error } = validateBackup(raw)
    if (error) {
      toast(`${error} Your current tasks are unchanged.`, { tone: 'bad' })
      return
    }
    if (!window.confirm(`Replace your ${tasks.length} current tasks with ${next.tasks.length} from “${file.name}”? You can undo this right after.`)) return
    commit(() => next, { label: 'restore backup' })
    setOpenId(null)
    toast(`Restored ${next.tasks.length} tasks`, { action: undoAction })
  }

  // Warn before closing only when we know saving is broken.
  useEffect(() => {
    if (problem !== 'save-failed' && problem !== 'storage-unavailable') return
    const h = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [problem])

  // ---- keyboard ------------------------------------------------------------
  const select = useCallback((id) => {
    setSelectedId(id)
    requestAnimationFrame(() => {
      // Move real focus too, so Enter/Space and screen readers follow along.
      const row = document.querySelector(`[data-task-id="${id}"]`)
      row?.querySelector('.task-title')?.focus({ preventScroll: true })
      row?.scrollIntoView({ block: 'nearest' })
    })
  }, [])

  useEffect(() => {
    const onKey = (e) => {
      const mod = e.metaKey || e.ctrlKey
      const typing = isTyping(e.target)
      if (helpOpen) return // the dialog handles its own keys

      if (mod && !e.altKey && e.key.toLowerCase() === 'z' && !hasTextUndo(e.target)) {
        e.preventDefault()
        if (e.shiftKey) doRedo()
        else doUndo()
        return
      }
      if (mod && !e.altKey && e.key.toLowerCase() === 'y' && !hasTextUndo(e.target)) {
        e.preventDefault()
        doRedo()
        return
      }
      if (e.key === 'Escape') {
        if (menuRef.current?.open) menuRef.current.removeAttribute('open')
        else if (openId) closeEditor()
        else if (query) {
          setQuery('')
          if (typing) e.target.blur()
        } else if (typing) e.target.blur()
        else setSelectedId(null)
        return
      }
      if (typing || mod || e.altKey) return
      // While the detail panel is open, list shortcuts would act on rows
      // hidden behind it; only Esc and undo/redo apply.
      if (openId) return

      // Keys act on the row that has keyboard focus (its checkbox, snooze,
      // tag...), falling back to the remembered selection.
      const rowId = e.target?.closest?.('[data-task-id]')?.getAttribute('data-task-id')
      const sel = (rowId && flat.find((t) => t.id === rowId)) || flat.find((t) => t.id === selectedId)
      const idx = sel ? flat.indexOf(sel) : -1

      switch (e.key) {
        case 'n':
        case 'q':
          e.preventDefault()
          quickRef.current?.focus()
          break
        case '/':
          e.preventDefault()
          searchRef.current?.focus()
          searchRef.current?.select()
          break
        case '?':
          e.preventDefault()
          setHelpOpen(true)
          break
        case 'j':
        case 'ArrowDown':
          if (!flat.length) break
          e.preventDefault()
          select(flat[Math.min(flat.length - 1, idx + 1)].id)
          break
        case 'k':
        case 'ArrowUp':
          if (!flat.length) break
          e.preventDefault()
          select(flat[idx <= 0 ? 0 : idx - 1].id)
          break
        case 'Enter':
        case 'e':
          if (sel && (e.key === 'e' || e.target === document.body || e.target.classList?.contains('task-title'))) {
            e.preventDefault()
            openEditor(sel.id, true)
          }
          break
        case 'x':
          if (sel) {
            e.preventDefault()
            // Keep the cursor in place: select the neighbour that will take its spot.
            const neighbour = flat[idx + 1] || flat[idx - 1]
            onToggle(sel.id)
            if (neighbour && !query) select(neighbour.id)
          }
          break
        case 's':
          if (sel && !sel.done) {
            e.preventDefault()
            onSnooze(sel.id)
          }
          break
        case 't':
          if (sel && !sel.done && sel.due !== today) {
            e.preventDefault()
            commit((s) => updateTask(s, sel.id, { due: today }, today, { slip: true }), { label: `move “${sel.title}” to today` })
            toast('Due today', { action: undoAction })
          }
          break
        case 'Delete':
        case 'Backspace':
        case '#':
          if (sel) {
            e.preventDefault()
            onDelete(sel.id)
          }
          break
        default:
          if (/^[1-6]$/.test(e.key)) {
            e.preventDefault()
            setView(VIEWS[Number(e.key) - 1].key)
          }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // ---- render --------------------------------------------------------------
  const activeView = VIEWS.find((v) => v.key === view)
  const empty = emptyMessage(view, query)
  const quickDefaults = useMemo(() => (view === 'today' && !query ? { due: today } : {}), [view, query, today])

  return (
    <div className={`app${openTask ? ' editor-open' : ''}`}>
      <nav className="sidebar" aria-label="Views">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">◆</span> Tasks
        </div>
        <ul>
          {VIEWS.map((v, i) => (
            <li key={v.key}>
              <button
                type="button"
                className={`nav-item${view === v.key && !query ? ' active' : ''}`}
                aria-current={view === v.key && !query ? 'page' : undefined}
                onClick={() => setView(v.key)}
                aria-label={v.key !== 'done' && counts[v.key] > 0 ? `${v.label}, ${counts[v.key]}` : v.label}
                title={`${v.hint} (${i + 1})`}
              >
                <span className="nav-icon" aria-hidden="true">{v.icon}</span>
                <span className="nav-label">{v.label}</span>
                {v.key !== 'done' && counts[v.key] > 0 && (
                  <span className={`count${v.key === 'today' && counts.overdue ? ' alert' : ''}`}>{counts[v.key]}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
        <div className="sidebar-foot">
          <button type="button" className="linklike" onClick={backup}>
            ⤓ Backup
          </button>
          <button type="button" className="linklike" onClick={() => fileRef.current?.click()}>
            ⤒ Restore
          </button>
          <button type="button" className="linklike" onClick={() => setHelpOpen(true)}>
            ? Shortcuts
          </button>
        </div>
      </nav>

      <main className="main" aria-labelledby="view-title">
        <header className="topbar">
          <h1 id="view-title">{query ? 'Search' : activeView.label}</h1>
          <div className="search">
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setSelectedId(null)
              }}
              placeholder="Search  /"
              aria-label="Search tasks. Use #tag or @person to filter"
            />
          </div>
          <details className="menu" ref={menuRef}>
            <summary aria-label="More options">⋯</summary>
            <div className="menu-pop" onClick={(e) => e.target.closest('button') && e.currentTarget.parentElement.removeAttribute('open')}>
              <button type="button" onClick={() => onCopy(listText(sections, today), 'This list was copied as text')} disabled={!flat.length}>
                Copy this list as text
              </button>
              <button type="button" onClick={backup}>
                Download backup
              </button>
              <button type="button" onClick={() => fileRef.current?.click()}>
                Restore from backup…
              </button>
              <button type="button" onClick={doUndo}>
                Undo last change
              </button>
              <button type="button" onClick={() => setHelpOpen(true)}>
                Shortcuts &amp; tips
              </button>
            </div>
          </details>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              restore(e.target.files[0])
              e.target.value = ''
            }}
          />
        </header>

        {problem && (
          <div className={`banner ${problem === 'corrupt' || problem === 'partly-corrupt' ? 'warn' : 'bad'}`} role="alert">
            {problem === 'save-failed' && <span>Your latest changes could not be saved (browser storage is full or blocked). Download a backup so nothing is lost.</span>}
            {problem === 'storage-unavailable' && (
              <span>This browser is blocking storage (private mode?), so tasks will vanish when this tab closes. Download a backup before you go.</span>
            )}
            {problem === 'corrupt' && (
              <span>Your saved tasks could not be read, so the app started empty. The unreadable copy was kept in this browser's storage, not deleted.</span>
            )}
            {problem === 'partly-corrupt' && (
              <span>Some of your saved tasks could not be read; the rest are below. The original data was kept in this browser's storage, not deleted.</span>
            )}
            {problem !== 'corrupt' && problem !== 'partly-corrupt' ? (
              <button type="button" className="btn" onClick={backup}>
                Download backup
              </button>
            ) : (
              <button type="button" className="btn" onClick={() => setProblem(null)}>
                Dismiss
              </button>
            )}
          </div>
        )}

        <QuickAdd ref={quickRef} today={today} onAdd={onAdd} defaults={quickDefaults} />

        {query && (
          <p className="muted search-note">
            {flat.length} result{flat.length === 1 ? '' : 's'} for “{query}”.{' '}
            <button type="button" className="linklike" onClick={() => setQuery('')}>
              Clear search
            </button>
          </p>
        )}

        <div className="list" ref={listRef}>
          {sections.map((sec) => (
            <section key={sec.key} className={`section ${sec.kind || ''}`} aria-label={sec.title}>
              <div className="section-head">
                <h2>
                  {sec.title} <span className="section-count">{sec.tasks.length}</span>
                </h2>
                <div className="section-actions">
                  {sec.kind === 'overdue' && (
                    <button type="button" className="btn small" onClick={() => moveOverdueToToday(sec.tasks)}>
                      Move all to today
                    </button>
                  )}
                  {sec.kind === 'person' && (
                    <>
                      <button
                        type="button"
                        className="btn small"
                        onClick={() => onCopy(nudgeText(sec.person, sec.tasks, today), `Check-in message for ${sec.person} copied`)}
                        title={`Copy a ready-to-send check-in message for ${sec.person}`}
                      >
                        Copy check-in
                      </button>
                      <a
                        className="btn small"
                        href={mailtoHref(`Checking in: ${sec.tasks.length === 1 ? sec.tasks[0].title : `${sec.tasks.length} open items`}`, nudgeText(sec.person, sec.tasks, today))}
                      >
                        Email
                      </a>
                      {typeof navigator !== 'undefined' && navigator.share && (
                        <button
                          type="button"
                          className="btn small"
                          onClick={() => navigator.share({ text: nudgeText(sec.person, sec.tasks, today) }).catch(() => {})}
                        >
                          Share
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
              <ul className="tasks">
                {sec.tasks.map((t) => (
                  <TaskItem
                    key={t.id}
                    task={t}
                    today={today}
                    selected={t.id === selectedId}
                    onSelect={setSelectedId}
                    onOpen={openEditor}
                    onToggle={onToggle}
                    onSnooze={onSnooze}
                    onTag={(tag) => setQuery('#' + tag)}
                    onPerson={(p) => setQuery(/\s/.test(p.trim()) ? `@"${p.trim()}"` : '@' + p.trim())}
                    showPerson={sec.kind !== 'person'}
                  />
                ))}
              </ul>
            </section>
          ))}

          {!flat.length && (
            <div className="empty">
              <h2>{empty.title}</h2>
              <p>{empty.body}</p>
              {view === 'today' && !query && counts.upcoming > 0 && (
                <button type="button" className="btn" onClick={() => setView('upcoming')}>
                  See {counts.upcoming} upcoming
                </button>
              )}
            </div>
          )}

          {view === 'done' && !query && counts.done > 0 && (
            <div className="list-foot">
              <button type="button" className="btn danger small" onClick={clearCompleted}>
                Delete all completed…
              </button>
            </div>
          )}
        </div>

        <p className="kbd-hint">
          Press <kbd>?</kbd> for shortcuts · <kbd>n</kbd> new · <kbd>j</kbd>/<kbd>k</kbd> move · <kbd>x</kbd> done
        </p>
      </main>

      {openTask && (
        <>
          <div className="scrim" onClick={closeEditor} aria-hidden="true" />
          <TaskEditor
            key={openTask.id}
            notSaving={problem === 'save-failed' || problem === 'storage-unavailable'}
            task={openTask}
            today={today}
            people={people}
            focusTitle={focusTitle}
            onPatch={onPatch}
            onClose={closeEditor}
            onToggle={onToggle}
            onDelete={onDelete}
            onDuplicate={onDuplicate}
            onCopy={(t) => onCopy(taskText(t, today), 'Task copied as text')}
            onEmail={(t) => mailtoHref(t.title, taskText(t, today))}
          />
        </>
      )}

      <nav className="bottombar" aria-label="Views">
        {VIEWS.map((v) => (
          <button
            key={v.key}
            type="button"
            className={view === v.key && !query ? 'active' : ''}
            aria-current={view === v.key && !query ? 'page' : undefined}
            onClick={() => setView(v.key)}
          >
            <span className="nav-icon" aria-hidden="true">
              {v.icon}
              {v.key !== 'done' && v.key !== 'all' && counts[v.key] > 0 && (
                <span className={`dot${v.key === 'today' && counts.overdue ? ' alert' : ''}`}>{counts[v.key]}</span>
              )}
            </span>
            <span className="nav-label">{v.label.replace(' open', '').replace('Waiting on', 'Waiting')}</span>
          </button>
        ))}
      </nav>

      {helpOpen && <HelpDialog onClose={() => setHelpOpen(false)} />}
      <Toasts toasts={toasts} onDismiss={dismissToast} />
    </div>
  )
}
