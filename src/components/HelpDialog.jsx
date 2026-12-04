import { useEffect, useRef } from 'react'

const SHORTCUTS = [
  ['n', 'New task'],
  ['/', 'Search (try #tag or @person)'],
  ['j / k  or  ↓ / ↑', 'Move between tasks'],
  ['Enter  or  e', 'Open the selected task'],
  ['x', 'Complete / reopen'],
  ['s', 'Push later (to tomorrow, or one more day)'],
  ['t', 'Make it due today'],
  ['Delete', 'Delete (undoable)'],
  ['Ctrl/⌘ + Z', 'Undo'],
  ['Ctrl/⌘ + Shift + Z', 'Redo'],
  ['1 – 6', 'Switch view'],
  ['Esc', 'Close panel / clear search'],
  ['?', 'This help'],
]

const SYNTAX = [
  ['today, tomorrow, fri, next mon, next week, this weekend, in 3 days, dec 12, 12/12', 'Due date'],
  ['@Sam', 'Waiting on Sam (shows in “Waiting on”)'],
  ['#work', 'Tag'],
  ['!1  !2  !3', 'High / medium / low priority'],
  ['every day, every weekday, every 2 weeks, every monday, every month (or daily / weekly / monthly at the end)', 'Repeat'],
]

export default function HelpDialog({ onClose }) {
  const ref = useRef(null)
  useEffect(() => {
    const d = ref.current
    // No close() in cleanup: it fires a "close" event, which under StrictMode's
    // double-run would immediately dismiss the dialog. Unmounting removes it.
    if (d && !d.open) d.showModal()
  }, [])

  return (
    <dialog ref={ref} className="help" onClose={onClose} onClick={(e) => e.target === ref.current && onClose()} aria-labelledby="help-title">
      <div className="help-inner">
        <h2 id="help-title">How to drive this thing</h2>
        <h3>Quick add</h3>
        <p className="muted">Type it the way you'd say it. What gets recognised shows up under the box; tap × on any piece to keep it as plain text.</p>
        <table>
          <tbody>
            {SYNTAX.map(([k, v]) => (
              <tr key={k}>
                <td>
                  <code>{k}</code>
                </td>
                <td>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="example">
          <code>Send signed contract @Alex fri #legal !1</code>
        </p>
        <h3>Keyboard</h3>
        <table>
          <tbody>
            {SHORTCUTS.map(([k, v]) => (
              <tr key={k}>
                <td>
                  <kbd>{k}</kbd>
                </td>
                <td>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h3>Your data</h3>
        <p className="muted">
          Everything is saved in this browser the moment you change it, and stays in sync across open tabs. Mistakes can be undone. Use <b>Backup</b> to
          download a copy, and <b>Restore</b> to bring it back on another device or browser.
        </p>
        <div className="help-actions">
          <button type="button" className="btn primary" onClick={onClose} autoFocus>
            Got it
          </button>
        </div>
      </div>
    </dialog>
  )
}
