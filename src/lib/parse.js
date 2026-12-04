import { addDays, addMonths, nextWeekday, weekday, isWeekend, isISODate, toISO, fromISO } from './dates.js'

// Quick-add syntax, parsed out of a single line of text:
//   Send Q3 numbers @Sam tomorrow #finance !1 every month
// Each recognised piece is returned as a "match" so the UI can show what was
// understood and let the user switch off any piece it got wrong.
//
// The parser is deliberately conservative: a word only becomes a date or a
// repeat rule when it can't reasonably be part of a normal title, so
// "Prepare weekly report" or "Read novel 2" keep their words.

const DAYS = {
  sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2, wed: 3, wednesday: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6,
}
// Short forms that are also ordinary English words ("sun cream", "sat down",
// "wed in June") only count as dates with "on", "by", "due", "next" or "this".
const AMBIGUOUS_DAYS = new Set(['sun', 'sat', 'wed'])
const DAY_RE = 'sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?'
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
// Only real month names and abbreviations ("novel" and "Janet" are not months).
const MONTH_RE =
  '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:tember|t)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?'

const PRIORITY_WORDS = { 1: 3, 2: 2, 3: 1, high: 3, hi: 3, urgent: 3, med: 2, medium: 2, low: 1 }

// Trailing punctuation shouldn't stop a word being recognised ("tomorrow.").
const stripPunct = (s) => s.replace(/[.,;:!?)\]]+$/, '')

// Build a date for month/day, rolling into next year if it has already passed.
function upcomingMonthDay(m, d, today) {
  const y = fromISO(today).getFullYear()
  // Up to the next leap year, so "feb 29" always finds one.
  for (let year = y; year <= y + 4; year++) {
    const dt = new Date(year, m, d)
    if (dt.getMonth() !== m) {
      if (m === 1 && d === 29) continue
      return null // e.g. Feb 30
    }
    const iso = toISO(dt)
    if (iso >= today) return iso
  }
  return null
}

// Saturday of the current weekend (on Sunday, that was yesterday).
function saturdayOfThisWeekend(t) {
  const w = weekday(t)
  if (w === 6) return t
  if (w === 0) return addDays(t, -1)
  return nextWeekday(t, 6)
}

const DATE_RULES = [
  { re: /^(?:due\s+|on\s+|by\s+)?(?:today|tonight)$/i, f: (m, t) => t },
  { re: /^(?:due\s+|on\s+|by\s+)?(?:tomorrow|tmrw?)$/i, f: (m, t) => addDays(t, 1) },
  { re: /^(?:due\s+|by\s+)?next\s+week$/i, f: (m, t) => nextWeekday(t, 1) },
  { re: /^(?:due\s+|by\s+)?next\s+month$/i, f: (m, t) => addMonths(t.slice(0, 8) + '01', 1) },
  {
    // "the weekend" only with a preposition: "Fix the weekend schedule" is a title.
    re: /^(?:(?:(?:due|on|by|over)\s+)?this|(?:due|on|by|over)\s+the)\s+weekend$/i,
    f: (m, t) => {
      const sat = saturdayOfThisWeekend(t)
      return sat < t ? t : sat
    },
  },
  { re: /^(?:(?:due|on|by)\s+)?next\s+weekend$/i, f: (m, t) => addDays(saturdayOfThisWeekend(t), 7) },
  {
    re: /^in\s+(\d{1,3})\s+(day|days|week|weeks|month|months)$/i,
    f: (m, t) => {
      const n = Number(m[1])
      const u = m[2].toLowerCase()
      if (u.startsWith('day')) return addDays(t, n)
      if (u.startsWith('week')) return addDays(t, 7 * n)
      return addMonths(t, n)
    },
  },
  {
    re: new RegExp(`^(?:(due|on|by)\\s+)?(?:(next|this)\\s+)?(${DAY_RE})$`, 'i'),
    f: (m, t) => {
      const word = m[3].toLowerCase()
      if (AMBIGUOUS_DAYS.has(word) && !m[1] && !m[2]) return null
      const w = DAYS[word]
      const sameDay = weekday(t) === w
      // "fri" said on a Friday means today; "next fri" means a week from today.
      if (m[2] && m[2].toLowerCase() === 'next') return sameDay ? addDays(t, 7) : nextWeekday(t, w)
      return sameDay ? t : nextWeekday(t, w)
    },
  },
  { re: /^(?:due\s+|on\s+|by\s+)?(\d{4}-\d{2}-\d{2})$/, f: (m) => (isISODate(m[1]) ? m[1] : null) },
  {
    re: /^(?:due\s+|on\s+|by\s+)?(\d{1,2})\/(\d{1,2})$/,
    f: (m, t) => upcomingMonthDay(Number(m[1]) - 1, Number(m[2]), t),
  },
  {
    re: new RegExp(`^(?:due\\s+|on\\s+|by\\s+)?${MONTH_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?$`, 'i'),
    f: (m, t) => upcomingMonthDay(MONTHS.indexOf(m[1].toLowerCase().slice(0, 3)), Number(m[2]), t),
  },
  {
    re: new RegExp(`^(?:due\\s+|on\\s+|by\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTH_RE}$`, 'i'),
    f: (m, t) => upcomingMonthDay(MONTHS.indexOf(m[2].toLowerCase().slice(0, 3)), Number(m[1]), t),
  },
]

const RECUR_RE = new RegExp(
  `^(?:every\\s+(?:(\\d{1,3})\\s+)?(day|days|weekday|weekdays|week|weeks|month|months|year|years|${DAY_RE})|daily|weekly|monthly|yearly|annually|weekdays)$`,
  'i',
)

function parseRecur(m, today) {
  const word = (m[2] || m[0]).toLowerCase()
  const interval = Math.max(1, Number(m[1]) || 1)
  if (word === 'daily' || word.startsWith('day')) return { recur: { freq: 'day', interval } }
  if (word.startsWith('weekday')) {
    // Starts on the next working day if added at the weekend.
    return { recur: { freq: 'weekday', interval: 1 }, due: isWeekend(today) ? nextWeekday(today, 1) : today }
  }
  if (word === 'weekly' || word.startsWith('week')) return { recur: { freq: 'week', interval } }
  if (word === 'monthly' || word.startsWith('month')) return { recur: { freq: 'month', interval } }
  if (word === 'yearly' || word === 'annually' || word.startsWith('year')) return { recur: { freq: 'year', interval } }
  if (word in DAYS) {
    // "every monday": weekly, first occurrence on the nearest Monday (today counts).
    const w = DAYS[word]
    const due = weekday(today) === w ? today : nextWeekday(today, w)
    return { recur: { freq: 'week', interval }, due }
  }
  return null
}

// Try every window of 1–4 consecutive words, longest first, so "next week"
// wins over "week" and "every 2 weeks" over "every".
function findPhrase(words, used, test) {
  for (let len = 4; len >= 1; len--) {
    for (let i = 0; i + len <= words.length; i++) {
      let free = true
      for (let k = i; k < i + len; k++) if (used[k]) free = false
      if (!free) continue
      const phrase = stripPunct(words.slice(i, i + len).join(' '))
      const hit = test(phrase, i, len)
      if (hit) return { start: i, len, phrase, hit }
    }
  }
  return null
}

export function parseQuickAdd(input, today, ignored = new Set()) {
  const words = input.trim().split(/\s+/).filter(Boolean)
  const used = words.map(() => false)
  // Words the user asked us not to interpret: they stay in the title, and no
  // other rule may claim them either (e.g. "monday" in "every monday").
  const keep = words.map(() => false)
  const result = { title: '', due: null, priority: 0, tags: [], waitingOn: null, recur: null, matches: [] }

  const mark = (start, len) => {
    for (let k = start; k < start + len; k++) used[k] = true
  }

  words.forEach((w, i) => {
    let m
    const core = stripPunct(w)
    if (!ignored.has('tags') && (m = core.match(/^#(\p{L}[\p{L}\p{N}_-]*)$/u))) {
      const tag = m[1].toLowerCase()
      if (!result.tags.includes(tag)) result.tags.push(tag)
      used[i] = true
    } else if (!ignored.has('waitingOn') && !result.waitingOn && (m = core.match(/^@([\p{L}\d][\p{L}\d._-]*)$/u))) {
      result.waitingOn = m[1].replace(/[._-]+$/, '')
      used[i] = true
      result.matches.push({ kind: 'waitingOn', text: w })
    } else if (!ignored.has('priority') && !result.priority && (m = core.match(/^!(1|2|3|high|hi|urgent|med|medium|low)$/i))) {
      result.priority = PRIORITY_WORDS[m[1].toLowerCase()]
      used[i] = true
      result.matches.push({ kind: 'priority', text: w })
    }
  })
  if (result.tags.length) result.matches.push({ kind: 'tags', text: result.tags.map((t) => '#' + t).join(' ') })

  let recurDue = null
  const r = findPhrase(words, used, (p, start, len) => {
    const m = p.match(RECUR_RE)
    if (!m) return null
    // A bare "daily"/"weekly"/"monthly" is usually part of a title ("Prepare
    // weekly report"); it only sets a repeat when it ends the task text.
    if (!/^every\s/i.test(p)) {
      for (let k = start + len; k < words.length; k++) if (!used[k]) return null
    }
    return parseRecur(m, today)
  })
  if (r) {
    mark(r.start, r.len)
    if (ignored.has('recur')) {
      for (let k = r.start; k < r.start + r.len; k++) keep[k] = true
    } else {
      result.recur = r.hit.recur
      recurDue = r.hit.due || null
      result.matches.push({ kind: 'recur', text: r.phrase })
    }
  }

  if (!ignored.has('due')) {
    const d = findPhrase(words, used, (p) => {
      for (const rule of DATE_RULES) {
        const m = p.match(rule.re)
        if (m) {
          const iso = rule.f(m, today)
          if (iso) return iso
        }
      }
      return null
    })
    if (d) {
      mark(d.start, d.len)
      result.due = d.hit
      result.matches.push({ kind: 'due', text: d.phrase })
    }
  }

  if (!result.due && recurDue) result.due = recurDue
  if (!result.due && result.recur) result.due = today

  result.title = words.filter((_, i) => !used[i] || keep[i]).join(' ')
  return result
}
