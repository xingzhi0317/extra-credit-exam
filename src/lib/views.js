import { addDays, dayHeading, toISO } from './dates.js'

export const VIEWS = [
  { key: 'today', label: 'Today', icon: '☀', hint: 'Overdue and due today' },
  { key: 'upcoming', label: 'Upcoming', icon: '▦', hint: 'Next two weeks and later' },
  { key: 'waiting', label: 'Waiting on', icon: '⇄', hint: 'Things other people owe you' },
  { key: 'anytime', label: 'Anytime', icon: '◇', hint: 'Open tasks with no date' },
  { key: 'all', label: 'All open', icon: '≡', hint: 'Every open task' },
  { key: 'done', label: 'Done', icon: '✓', hint: 'Completed log' },
]

const byPriorityThenCreated = (a, b) => b.priority - a.priority || a.createdAt - b.createdAt
const byDue = (a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0) || byPriorityThenCreated(a, b)
const byDueNullsLast = (a, b) => {
  if (a.due && b.due) return byDue(a, b)
  if (a.due) return -1
  if (b.due) return 1
  return byPriorityThenCreated(a, b)
}

export function parseSearch(q) {
  const tags = []
  const people = []
  const words = []
  // @"Mary Ann" keeps a name with spaces together (person chips search that way).
  for (const m of q.trim().toLowerCase().matchAll(/@"([^"]*)"?|\S+/g)) {
    if (m[1] !== undefined) {
      if (m[1].trim()) people.push(m[1].trim())
      continue
    }
    const w = m[0]
    if (w.startsWith('#') && w.length > 1) tags.push(w.slice(1))
    else if (w.startsWith('@') && w.length > 1) people.push(w.slice(1))
    else words.push(w)
  }
  return { tags, people, words }
}

// A #tag term matches that exact tag when it exists (clicking #work must not
// also show #workshop), otherwise any tag starting with it (while typing).
// People work the same way: clicking "Al" must not also show Alex.
export function matchesSearch(t, s, knownTags = new Set(), knownPeople = new Set()) {
  if (s.tags.some((tag) => !t.tags.some((x) => (knownTags.has(tag) ? x === tag : x.startsWith(tag))))) return false
  const who = (t.waitingOn || '').trim().toLowerCase()
  if (s.people.some((p) => (knownPeople.has(p) ? who !== p : !who.startsWith(p)))) return false
  if (!s.words.length) return true
  const hay = [t.title, t.notes, t.waitingOn || '', ...t.tags, ...t.subtasks.map((x) => x.text)].join(' ').toLowerCase()
  return s.words.every((w) => hay.includes(w))
}

// Each view is a list of sections: { key, title, tasks, kind?, person? }.
// The same structure drives rendering and keyboard navigation.
export function buildSections(view, tasks, today, query) {
  if (query.trim()) {
    const s = parseSearch(query)
    const knownTags = new Set(tasks.flatMap((t) => t.tags))
    const knownPeople = new Set(tasks.map((t) => (t.waitingOn || '').trim().toLowerCase()).filter(Boolean))
    const hits = tasks.filter((t) => matchesSearch(t, s, knownTags, knownPeople))
    return [
      { key: 'search-open', title: 'Open', tasks: hits.filter((t) => !t.done).sort(byDueNullsLast) },
      { key: 'search-done', title: 'Completed', tasks: hits.filter((t) => t.done).sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0)) },
    ].filter((sec) => sec.tasks.length)
  }

  const open = tasks.filter((t) => !t.done)

  switch (view) {
    case 'today': {
      const overdue = open.filter((t) => t.due && t.due < today).sort(byDue)
      const due = open.filter((t) => t.due === today).sort(byPriorityThenCreated)
      return [
        { key: 'overdue', title: 'Overdue', tasks: overdue, kind: 'overdue' },
        { key: 'today', title: dayHeading(today, today), tasks: due, kind: 'today' },
      ].filter((s) => s.tasks.length)
    }
    case 'upcoming': {
      const sections = []
      for (let i = 1; i <= 14; i++) {
        const d = addDays(today, i)
        const list = open.filter((t) => t.due === d).sort(byPriorityThenCreated)
        if (list.length) sections.push({ key: d, title: dayHeading(d, today), tasks: list, date: d })
      }
      const horizon = addDays(today, 14)
      const later = open.filter((t) => t.due && t.due > horizon).sort(byDue)
      if (later.length) sections.push({ key: 'later', title: 'Later', tasks: later })
      return sections
    }
    case 'anytime':
      return [{ key: 'anytime', title: 'No date', tasks: open.filter((t) => !t.due).sort(byPriorityThenCreated) }].filter(
        (s) => s.tasks.length,
      )
    case 'waiting': {
      const groups = new Map()
      for (const t of open.filter((x) => x.waitingOn && x.waitingOn.trim())) {
        const k = t.waitingOn.trim().toLowerCase()
        if (!groups.has(k)) groups.set(k, { name: t.waitingOn.trim(), tasks: [] })
        groups.get(k).tasks.push(t)
      }
      return [...groups.values()]
        .map((g) => ({ key: 'p:' + g.name.toLowerCase(), title: g.name, person: g.name, tasks: g.tasks.sort(byDueNullsLast), kind: 'person' }))
        .sort((a, b) => byDueNullsLast(a.tasks[0], b.tasks[0]))
    }
    case 'all': {
      return [
        { key: 'overdue', title: 'Overdue', tasks: open.filter((t) => t.due && t.due < today).sort(byDue), kind: 'overdue' },
        { key: 'today', title: 'Today', tasks: open.filter((t) => t.due === today).sort(byPriorityThenCreated) },
        { key: 'scheduled', title: 'Scheduled', tasks: open.filter((t) => t.due && t.due > today).sort(byDue) },
        { key: 'nodate', title: 'No date', tasks: open.filter((t) => !t.due).sort(byPriorityThenCreated) },
      ].filter((s) => s.tasks.length)
    }
    case 'done': {
      const done = tasks.filter((t) => t.done).sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0))
      const groups = new Map()
      for (const t of done) {
        const d = t.completedAt ? toISO(new Date(t.completedAt)) : 'unknown'
        if (!groups.has(d)) groups.set(d, [])
        groups.get(d).push(t)
      }
      return [...groups.entries()].map(([d, list]) => ({
        key: 'd:' + d,
        title: d === 'unknown' ? 'Earlier' : dayHeading(d, today),
        tasks: list,
      }))
    }
    default:
      return []
  }
}

export function emptyMessage(view, query) {
  if (query.trim()) return { title: 'No matches', body: 'Try fewer words, or search #tag or @person.' }
  switch (view) {
    case 'today':
      return { title: 'Nothing due today', body: 'Add a task above, or look at Upcoming to get ahead.' }
    case 'upcoming':
      return { title: 'Nothing scheduled', body: 'Give tasks a date (try typing “tomorrow” or “fri”) and they show up here.' }
    case 'waiting':
      return { title: 'Not waiting on anyone', body: 'Add @name to a task, e.g. “Send contract @Alex fri”, to track what others owe you.' }
    case 'anytime':
      return { title: 'No undated tasks', body: 'Tasks without a date collect here.' }
    case 'done':
      return { title: 'Nothing completed yet', body: 'Completed tasks are kept here so you can see what got done.' }
    default:
      return { title: 'All clear', body: 'No open tasks.' }
  }
}
