import { addDays, addMonths, isWeekend, fromISO, diffDays, weekday, shortDate } from './dates.js'

// recur = { freq: 'day' | 'weekday' | 'week' | 'month' | 'year', interval: number, anchor?: dayOfMonth }
//
// A repeating task also carries `slot`: the date this occurrence was scheduled
// for by the rule. Postponing an occurrence moves its due date but not its
// slot, so one slip never drags the whole schedule along with it.

export const RECUR_PRESETS = [
  { key: '', label: 'Does not repeat', recur: null },
  { key: 'day', label: 'Every day', recur: { freq: 'day', interval: 1 } },
  { key: 'weekday', label: 'Every weekday (Mon–Fri)', recur: { freq: 'weekday', interval: 1 } },
  { key: 'week', label: 'Every week', recur: { freq: 'week', interval: 1 } },
  { key: 'week2', label: 'Every 2 weeks', recur: { freq: 'week', interval: 2 } },
  { key: 'month', label: 'Every month', recur: { freq: 'month', interval: 1 } },
  { key: 'month3', label: 'Every 3 months', recur: { freq: 'month', interval: 3 } },
  { key: 'year', label: 'Every year', recur: { freq: 'year', interval: 1 } },
]

export function recurKey(recur) {
  if (!recur) return ''
  const hit = RECUR_PRESETS.find((p) => p.recur && p.recur.freq === recur.freq && p.recur.interval === recur.interval)
  return hit ? hit.key : 'custom'
}

const UNIT = { day: 'day', week: 'week', month: 'month', year: 'year' }
const LONG_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

function ordinal(n) {
  const v = n % 100
  if (v >= 11 && v <= 13) return `${n}th`
  return `${n}${{ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'}`
}

// "Every week", or with the schedule's date: "Every week on Friday",
// "Every month on the 31st", "Every year on Dec 4".
export function describeRecur(recur, slot) {
  if (!recur) return ''
  if (recur.freq === 'weekday') return 'Every weekday'
  const n = recur.interval || 1
  const base = n === 1 ? `Every ${UNIT[recur.freq]}` : `Every ${n} ${UNIT[recur.freq]}s`
  if (!slot) return base
  if (recur.freq === 'week') return `${base} on ${LONG_DAYS[weekday(slot)]}`
  if (recur.freq === 'month') return `${base} on the ${ordinal(recur.anchor || fromISO(slot).getDate())}`
  if (recur.freq === 'year') return `${base} on ${shortDate(slot)}`
  return base
}

export function normalizeRecur(r) {
  if (!r || typeof r !== 'object') return null
  if (!['day', 'weekday', 'week', 'month', 'year'].includes(r.freq)) return null
  const interval = Math.max(1, Math.min(999, Math.floor(Number(r.interval) || 1)))
  const out = { freq: r.freq, interval }
  if (r.anchor >= 1 && r.anchor <= 31) out.anchor = Math.floor(r.anchor)
  return out
}

function step(iso, recur) {
  const n = recur.interval || 1
  switch (recur.freq) {
    case 'day':
      return addDays(iso, n)
    case 'weekday': {
      let d = addDays(iso, 1)
      while (isWeekend(d)) d = addDays(d, 1)
      return d
    }
    case 'week':
      return addDays(iso, 7 * n)
    case 'month':
      return addMonths(iso, n, recur.anchor)
    case 'year':
      return addMonths(iso, 12 * n, recur.anchor)
    default:
      return addDays(iso, 1)
  }
}

// When a repeating task is completed, the next occurrence is the next date on
// the rule's own rhythm (counted from the occurrence's slot), and never in the
// past: finishing a daily task that is five days overdue schedules it for
// tomorrow, and finishing a "1st of the month" bill late keeps it on the 1st.
export function nextOccurrence(slot, recur, today) {
  const base = slot || today
  const n = recur.interval || 1
  // Fixed-length rules jump straight past today, however long it was overdue.
  if (recur.freq === 'day' || recur.freq === 'week') {
    const len = recur.freq === 'day' ? n : 7 * n
    const behind = diffDays(today, base)
    if (behind >= 0) return addDays(base, (Math.floor(behind / len) + 1) * len)
    return addDays(base, len)
  }
  if (recur.freq === 'weekday') return step(base < today ? today : base, recur)
  // Months/years: catch up by whole steps (cheap even after centuries).
  let next = step(base, recur)
  while (next <= today) next = step(next, recur)
  return next
}

// Day-of-month anchor so "every month on the 31st" survives February.
export function withAnchor(recur, due) {
  if (!recur) return null
  if ((recur.freq === 'month' || recur.freq === 'year') && due) {
    return { ...recur, anchor: fromISO(due).getDate() }
  }
  const { anchor, ...rest } = recur
  return rest
}
