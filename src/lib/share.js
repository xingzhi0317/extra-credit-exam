import { dueLabel, shortDate, diffDays } from './dates.js'
import { describeRecur } from './recur.js'

// Plain-text output for people who will never open this app: they get a
// message, not a link.

function dueBit(t, today) {
  if (!t.due) return ''
  const diff = diffDays(t.due, today)
  if (diff < 0) return ` (was due ${shortDate(t.due, today)})`
  const label = dueLabel(t.due, today)
  const date = shortDate(t.due, today)
  // dueLabel is already the plain date from a week out; don't say it twice.
  return ` (due ${label}${diff > 1 && label !== date ? `, ${date}` : ''})`
}

function dueLine(t, today) {
  const label = dueLabel(t.due, today)
  const date = shortDate(t.due, today)
  return `Due: ${label}${t.due !== today && label !== date ? ` (${date})` : ''}`
}

export function nudgeText(person, tasks, today) {
  const lines = tasks.map((t) => `• ${t.title}${dueBit(t, today)}`)
  const intro =
    tasks.length === 1
      ? `Hi ${person}, a quick check-in on something I'm waiting on from you:`
      : `Hi ${person}, a quick check-in on a few things I'm waiting on from you:`
  const ask = tasks.length === 1 ? 'Could you let me know where this stands?' : 'Could you let me know where these stand?'
  return `${intro}\n\n${lines.join('\n')}\n\n${ask} Thanks!`
}

export function taskText(t, today) {
  const out = [t.title]
  const meta = []
  if (t.due) meta.push(dueLine(t, today))
  if (t.waitingOn) meta.push(`Waiting on: ${t.waitingOn}`)
  if (t.recur) meta.push(`Repeats: ${describeRecur(t.recur, t.slot)}`)
  if (meta.length) out.push(meta.join(' · '))
  if (t.notes.trim()) out.push('', t.notes.trim())
  if (t.subtasks.length) out.push('', ...t.subtasks.map((s) => `${s.done ? '[x]' : '[ ]'} ${s.text}`))
  return out.join('\n')
}

export function listText(sections, today) {
  return sections
    .map((s) => `${s.title}\n${s.tasks.map((t) => `${t.done ? '[x]' : '[ ]'} ${t.title}${t.done ? '' : dueBit(t, today)}`).join('\n')}`)
    .join('\n\n')
}

export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* fall back below */
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch {
    return false
  }
}

export function mailtoHref(subject, body) {
  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}

export function downloadFile(name, text, type = 'application/json') {
  const blob = new Blob([text], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
