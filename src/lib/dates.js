// All due dates are stored as local calendar dates ("YYYY-MM-DD") rather than
// timestamps, so a task due "Friday" stays due Friday regardless of time zone
// or daylight-saving shifts.

const pad = (n) => String(n).padStart(2, '0')

export function toISO(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function fromISO(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function isISODate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  return toISO(fromISO(s)) === s
}

export function todayISO() {
  return toISO(new Date())
}

export function addDays(iso, n) {
  const d = fromISO(iso)
  d.setDate(d.getDate() + n)
  return toISO(d)
}

// Adds months, clamping to the end of shorter months. `anchorDay` keeps a
// "31st of every month" task on the 31st when the month allows it.
export function addMonths(iso, n, anchorDay) {
  const d = fromISO(iso)
  const day = anchorDay || d.getDate()
  const t = new Date(d.getFullYear(), d.getMonth() + n, 1)
  const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate()
  t.setDate(Math.min(day, last))
  return toISO(t)
}

// Whole days from b to a (a - b).
export function diffDays(a, b) {
  return Math.round((fromISO(a) - fromISO(b)) / 86400000)
}

export function weekday(iso) {
  return fromISO(iso).getDay()
}

export function isWeekend(iso) {
  const w = weekday(iso)
  return w === 0 || w === 6
}

// Next date strictly after `iso` that falls on weekday `w` (0 = Sunday).
export function nextWeekday(iso, w) {
  let diff = (w - weekday(iso) + 7) % 7
  if (diff === 0) diff = 7
  return addDays(iso, diff)
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const LONG_DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function shortDate(iso, today) {
  const d = fromISO(iso)
  const base = `${MONTHS[d.getMonth()]} ${d.getDate()}`
  return today && fromISO(today).getFullYear() !== d.getFullYear() ? `${base}, ${d.getFullYear()}` : base
}

// Friendly relative label: "Today", "Tomorrow", "Fri", "Dec 12".
export function dueLabel(iso, today) {
  const diff = diffDays(iso, today)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Tomorrow'
  if (diff === -1) return 'Yesterday'
  if (diff > 1 && diff < 7) return DAY_NAMES[weekday(iso)]
  return shortDate(iso, today)
}

// Long heading label used for date groups: "Tomorrow · Sat, Dec 5".
export function dayHeading(iso, today) {
  const diff = diffDays(iso, today)
  const full = `${LONG_DAY_NAMES[weekday(iso)]}, ${shortDate(iso, today)}`
  if (diff === 0) return `Today · ${full}`
  if (diff === 1) return `Tomorrow · ${full}`
  return full
}

// "Friday, Dec 4" (with the year when it isn't this year).
export function longDate(iso, today) {
  return `${LONG_DAY_NAMES[weekday(iso)]}, ${shortDate(iso, today)}`
}

export function overdueText(iso, today) {
  const n = diffDays(today, iso)
  return n === 1 ? '1 day overdue' : `${n} days overdue`
}
