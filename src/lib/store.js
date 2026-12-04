import { useCallback, useEffect, useRef, useState } from 'react'
import { isISODate, todayISO, addDays, diffDays, fromISO } from './dates.js'
import { normalizeRecur, nextOccurrence, withAnchor } from './recur.js'

export const STORAGE_KEY = 'taskmanager.v1'
const SCHEMA_VERSION = 1

export function uid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  return Date.now().toString(36) + Math.random().toString(36).slice(2)
}

// Never truncate what the user typed: anything the editor accepts must come
// back identical after a reload.
const str = (v) => (typeof v === 'string' ? v : '')

// Defensive: anything read from storage or an imported file goes through
// here, so one malformed task can never crash the app.
export function normalizeTask(t) {
  if (!t || typeof t !== 'object') return null
  const title = str(t.title).trim()
  if (!title) return null
  const now = Date.now()
  const due = isISODate(t.due) ? t.due : null
  const recur = normalizeRecur(t.recur)
  // Repeating tasks saved without a schedule date (older data, the welcome
  // examples) start their schedule at their due date.
  const slot = isISODate(t.slot) ? t.slot : recur ? due : null
  if (recur && (recur.freq === 'month' || recur.freq === 'year') && !recur.anchor && slot) recur.anchor = fromISO(slot).getDate()
  return {
    id: typeof t.id === 'string' && t.id ? t.id : uid(),
    title,
    notes: str(t.notes),
    due,
    priority: [0, 1, 2, 3].includes(t.priority) ? t.priority : 0,
    tags: Array.isArray(t.tags)
      ? [...new Set(t.tags.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim().toLowerCase().replace(/^#+/, '')).filter(Boolean))]
      : [],
    waitingOn: str(t.waitingOn).trim() || null,
    recur,
    subtasks: Array.isArray(t.subtasks)
      ? t.subtasks
          .filter((s) => s && typeof s.text === 'string')
          .map((s) => ({ id: typeof s.id === 'string' ? s.id : uid(), text: s.text, done: !!s.done }))
      : [],
    done: !!t.done,
    completedAt: typeof t.completedAt === 'number' ? t.completedAt : null,
    createdAt: typeof t.createdAt === 'number' ? t.createdAt : now,
    updatedAt: typeof t.updatedAt === 'number' ? t.updatedAt : now,
    slips: Number.isInteger(t.slips) && t.slips > 0 ? t.slips : 0,
    nextId: typeof t.nextId === 'string' ? t.nextId : null,
    slot,
  }
}

export function normalizeState(raw) {
  const list = Array.isArray(raw) ? raw : raw && Array.isArray(raw.tasks) ? raw.tasks : null
  if (!list) return null
  const seen = new Set()
  const tasks = []
  for (const t of list) {
    const n = normalizeTask(t)
    if (n && !seen.has(n.id)) {
      seen.add(n.id)
      tasks.push(n)
    }
  }
  return { version: SCHEMA_VERSION, tasks }
}

// Strict check for files the user restores. Nothing is coerced: if any entry
// has a missing title or a field of the wrong type, nothing is restored and
// the user is told exactly which entry and field are wrong.
const FIELD_CHECKS = {
  id: (v) => typeof v === 'string' && v.length > 0,
  title: (v) => typeof v === 'string' && v.trim().length > 0,
  notes: (v) => typeof v === 'string',
  due: (v) => v === null || isISODate(v),
  priority: (v) => [0, 1, 2, 3].includes(v),
  tags: (v) => Array.isArray(v) && v.every((x) => typeof x === 'string'),
  waitingOn: (v) => v === null || typeof v === 'string',
  recur: (v) => v === null || (normalizeRecur(v) !== null && normalizeRecur(v).interval === v.interval),
  subtasks: (v) =>
    Array.isArray(v) && v.every((x) => x && typeof x === 'object' && typeof x.text === 'string' && (x.done === undefined || typeof x.done === 'boolean')),
  done: (v) => typeof v === 'boolean',
  completedAt: (v) => v === null || (typeof v === 'number' && Number.isFinite(v)),
  createdAt: (v) => typeof v === 'number' && Number.isFinite(v),
  updatedAt: (v) => typeof v === 'number' && Number.isFinite(v),
  slips: (v) => Number.isInteger(v) && v >= 0,
  nextId: (v) => v === null || typeof v === 'string',
  slot: (v) => v === null || isISODate(v),
}

function entryProblem(t) {
  if (!t || typeof t !== 'object' || Array.isArray(t)) return 'is not a task'
  if (!('title' in t)) return 'has no title'
  for (const [field, ok] of Object.entries(FIELD_CHECKS)) {
    if (field in t && t[field] !== undefined && !ok(t[field])) return `has an invalid “${field}” (${JSON.stringify(t[field])?.slice(0, 40)})`
  }
  return null
}

export function validateBackup(raw) {
  const list = Array.isArray(raw) ? raw : raw && typeof raw === 'object' && Array.isArray(raw.tasks) ? raw.tasks : null
  if (!list) return { error: 'This file is not a task backup (no task list found).' }
  // An empty list is only trusted when it is clearly this app's own export.
  if (!list.length && !(raw && raw.app === 'task-manager')) return { error: 'This backup contains no tasks.' }
  const problems = []
  list.forEach((t, i) => {
    const p = entryProblem(t)
    if (p) problems.push(`#${i + 1} ${p}`)
  })
  if (problems.length) {
    const more = problems.length > 3 ? ` (and ${problems.length - 3} more)` : ''
    return { error: `Task ${problems.slice(0, 3).join('; ')}${more}, so the backup was not restored.` }
  }
  const ids = list.filter((t) => typeof t.id === 'string').map((t) => t.id)
  if (new Set(ids).size !== ids.length) return { error: 'This backup contains duplicate task ids, so it was not restored.' }
  return { state: normalizeState(list) }
}

function sampleTasks() {
  const t = todayISO()
  const mk = (o) => normalizeTask({ id: uid(), ...o })
  return [
    mk({ title: 'Welcome! Press ? for keyboard shortcuts, or tap a task to edit it', priority: 0, due: t, notes: 'Everything saves automatically in this browser. Use Backup in the menu to keep a copy elsewhere. Delete these examples whenever you like.' }),
    mk({ title: 'Send Q3 budget numbers', waitingOn: 'Priya', due: addDays(t, -2), tags: ['finance'], priority: 3, slips: 1 }),
    mk({ title: 'Weekly status update to the team', due: t, recur: { freq: 'week', interval: 1 }, tags: ['work'] }),
    mk({
      title: 'Prepare quarterly review deck',
      due: addDays(t, 3),
      priority: 2,
      subtasks: [
        { id: uid(), text: 'Pull metrics', done: true },
        { id: uid(), text: 'Draft slides', done: false },
        { id: uid(), text: 'Get feedback from Jordan', done: false },
      ],
    }),
    mk({ title: 'Signed lease renewal', waitingOn: 'Landlord', due: addDays(t, 5), tags: ['home'] }),
    mk({ title: 'Pay rent', due: addDays(t, 8), recur: { freq: 'month', interval: 1 }, tags: ['home'] }),
  ].filter(Boolean)
}

// A copy of saved data the app can't fully read is kept under its own key,
// once per distinct content however often the page is reloaded (so a broken
// save can't slowly fill the storage quota).
function setAside(raw) {
  try {
    const prefix = `${STORAGE_KEY}.unreadable.`
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && k.startsWith(prefix) && localStorage.getItem(k) === raw) return
    }
    localStorage.setItem(prefix + Date.now(), raw)
  } catch {
    /* ignore */
  }
}

function loadInitial() {
  let raw = null
  try {
    raw = localStorage.getItem(STORAGE_KEY)
  } catch {
    return { state: { version: SCHEMA_VERSION, tasks: [] }, problem: 'storage-unavailable' }
  }
  if (raw === null) return { state: { version: SCHEMA_VERSION, tasks: sampleTasks() }, problem: null }
  let data
  try {
    data = JSON.parse(raw)
  } catch {
    data = undefined
  }
  const parsed = normalizeState(data)
  if (parsed) {
    const total = (Array.isArray(data) ? data : data.tasks).length
    if (parsed.tasks.length === total) return { state: parsed, problem: null }
    // Some entries could not be read. Keep the ones that could, but never
    // silently drop the rest: set the original aside and tell the user.
    setAside(raw)
    return { state: parsed, problem: parsed.tasks.length ? 'partly-corrupt' : 'corrupt' }
  }
  // Never silently throw away data we could not read: park it under a
  // separate key before starting fresh, and tell the user.
  setAside(raw)
  return { state: { version: SCHEMA_VERSION, tasks: [] }, problem: 'corrupt' }
}

function persist(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
}

const MAX_UNDO = 100

// A small store with synchronous persistence: every change is written to
// localStorage before the next render, so closing the tab can't lose it.
export function useTaskStore() {
  const initial = useRef(null)
  if (!initial.current) initial.current = loadInitial()
  const stateRef = useRef(initial.current.state)
  const undoRef = useRef([])
  const redoRef = useRef([])
  const [, setVersion] = useState(0)
  const [problem, setProblem] = useState(initial.current.problem)

  const rerender = () => setVersion((v) => v + 1)

  const write = useCallback((next) => {
    try {
      persist(next)
      setProblem((p) => (p === 'save-failed' || p === 'storage-unavailable' ? null : p))
    } catch {
      setProblem('save-failed')
    }
  }, [])

  // Make sure the sample tasks (first run) are saved too.
  useEffect(() => {
    if (initial.current.problem === null) write(stateRef.current)
  }, [write])

  const commit = useCallback(
    (fn, { label = '', coalesce = null } = {}) => {
      const prev = stateRef.current
      const next = fn(prev)
      if (!next || next === prev) return false
      const top = undoRef.current[undoRef.current.length - 1]
      if (!(coalesce && top && top.coalesce === coalesce)) {
        undoRef.current.push({ id: uid(), state: prev, label, coalesce })
        if (undoRef.current.length > MAX_UNDO) undoRef.current.shift()
      }
      redoRef.current = []
      stateRef.current = next
      write(next)
      rerender()
      return true
    },
    [write],
  )

  const undo = useCallback(() => {
    const entry = undoRef.current.pop()
    if (!entry) return null
    redoRef.current.push({ id: uid(), state: stateRef.current, label: entry.label })
    stateRef.current = entry.state
    write(entry.state)
    rerender()
    return entry.label || 'change'
  }, [write])

  const redo = useCallback(() => {
    const entry = redoRef.current.pop()
    if (!entry) return null
    undoRef.current.push({ id: uid(), state: stateRef.current, label: entry.label })
    stateRef.current = entry.state
    write(entry.state)
    rerender()
    return entry.label || 'change'
  }, [write])

  // Stop coalescing (e.g. when the editor closes) so the next keystrokes get
  // their own undo step.
  const breakCoalesce = useCallback(() => {
    const top = undoRef.current[undoRef.current.length - 1]
    if (top) top.coalesce = null
  }, [])

  // Keep several open tabs in sync: when another tab saves, adopt its data.
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key !== STORAGE_KEY || e.newValue === null) return
      try {
        const next = normalizeState(JSON.parse(e.newValue))
        if (!next) return
        stateRef.current = next
        undoRef.current = []
        redoRef.current = []
        rerender()
      } catch {
        /* ignore partial writes */
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  // Identifies the change an Undo button would revert, so a stale Undo toast
  // can be withdrawn once something else has changed.
  const topUndoId = useCallback(() => undoRef.current[undoRef.current.length - 1]?.id ?? null, [])

  return { state: stateRef.current, commit, undo, redo, breakCoalesce, topUndoId, problem, setProblem }
}

// ---- Pure state transitions -------------------------------------------------

const touch = (t, patch) => ({ ...t, ...patch, updatedAt: Date.now() })

export function addTask(state, fields) {
  const task = normalizeTask({ ...fields, id: uid(), createdAt: Date.now() })
  if (!task) return state
  task.recur = withAnchor(task.recur, task.due)
  task.slot = task.recur ? task.due : null
  return { ...state, tasks: [task, ...state.tasks] }
}

// Pushing an open task's due date later counts as a "slip"; the count is shown
// so chronically postponed tasks become visible instead of quietly piling up.
function slipsAfter(t, due) {
  return !t.done && t.due && due && due > t.due ? t.slips + 1 : t.slips
}

// `slip: true` is for postponing (→ Tomorrow, "s", "t", Move all to today):
// only this occurrence moves. Editing the date in the task panel, or choosing
// a repeat rule, sets the schedule itself.
export function updateTask(state, id, patch, today = todayISO(), { slip = false } = {}) {
  let changed = false
  const tasks = state.tasks.map((t) => {
    if (t.id !== id) return t
    const p = { ...patch }
    const dueChanged = 'due' in p && p.due !== t.due
    // The editor's date field passes its own count (see TaskEditor typeDue).
    if (dueChanged && !('slips' in patch)) p.slips = slipsAfter(t, p.due)
    const due = 'due' in p ? p.due : t.due
    if ('recur' in p) {
      p.recur = withAnchor(normalizeRecur(p.recur), due)
      p.slot = p.recur ? due : null
    } else if ('slot' in p) {
      // "Repeat from this date instead"
      p.recur = withAnchor(t.recur, p.slot)
    } else if (dueChanged && !slip && t.recur) {
      p.recur = withAnchor(t.recur, due)
      p.slot = due
    }
    const next = touch(t, p)
    if ('title' in p && !next.title.trim()) return t
    // Ignore no-op patches (e.g. "due today" on a task already due today) so
    // they don't create empty undo steps.
    if (Object.keys(p).every((k) => JSON.stringify(p[k]) === JSON.stringify(t[k]))) return t
    changed = true
    return next
  })
  return changed ? { ...state, tasks } : state
}

// Postpones several tasks at once; like any postpone, schedules stay put.
export function rescheduleMany(state, ids, due) {
  const set = new Set(ids)
  return {
    ...state,
    tasks: state.tasks.map((t) => (set.has(t.id) && t.due !== due ? touch(t, { due, slips: slipsAfter(t, due) }) : t)),
  }
}

// Completing a repeating task logs this occurrence as done and schedules the
// next one, so the history stays truthful and the task keeps coming back.
export function toggleDone(state, id, today = todayISO()) {
  const t = state.tasks.find((x) => x.id === id)
  if (!t) return { state, next: null }
  if (t.done) {
    // Reopening a finished occurrence of a repeating task: if the occurrence
    // scheduled in its place hasn't been touched, fold it back into this one
    // instead of leaving two copies of the same task.
    const follow = t.nextId && state.tasks.find((x) => x.id === t.nextId)
    if (follow && !follow.done && follow.updatedAt === follow.createdAt) {
      const reopened = touch(t, { done: false, completedAt: null, recur: follow.recur, nextId: null })
      return {
        state: { ...state, tasks: state.tasks.filter((x) => x.id !== follow.id).map((x) => (x.id === id ? reopened : x)) },
        next: null,
      }
    }
    return { state: updateTask(state, id, { done: false, completedAt: null, nextId: null }, today), next: null }
  }
  const done = touch(t, { done: true, completedAt: Date.now() })
  if (!t.recur) {
    return { state: { ...state, tasks: state.tasks.map((x) => (x.id === id ? done : x)) }, next: null }
  }
  const nextDue = nextOccurrence(t.slot || t.due, t.recur, today)
  const stamp = Date.now()
  const following = {
    ...t,
    id: uid(),
    due: nextDue,
    done: false,
    completedAt: null,
    slips: 0,
    subtasks: t.subtasks.map((s) => ({ ...s, id: uid(), done: false })),
    nextId: null,
    slot: nextDue,
    createdAt: stamp,
    updatedAt: stamp,
  }
  // The completed copy no longer repeats; the new open copy carries the rule.
  const doneCopy = { ...done, recur: null, nextId: following.id }
  return {
    state: { ...state, tasks: [following, ...state.tasks.map((x) => (x.id === id ? doneCopy : x))] },
    next: following,
  }
}

export function deleteTasks(state, ids) {
  const set = new Set(ids)
  return { ...state, tasks: state.tasks.filter((t) => !set.has(t.id)) }
}

export function duplicateTask(state, id) {
  const t = state.tasks.find((x) => x.id === id)
  if (!t) return { state, copy: null }
  const copy = {
    ...t,
    id: uid(),
    title: t.title,
    done: false,
    completedAt: null,
    slips: 0,
    subtasks: t.subtasks.map((s) => ({ ...s, id: uid() })),
    nextId: null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  }
  const idx = state.tasks.findIndex((x) => x.id === id)
  const tasks = [...state.tasks]
  tasks.splice(idx, 0, copy)
  return { state: { ...state, tasks }, copy }
}

export function isOverdue(t, today) {
  return !t.done && !!t.due && t.due < today
}

export function daysOverdue(t, today) {
  return t.due ? diffDays(today, t.due) : 0
}
