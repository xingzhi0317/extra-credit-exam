# INFO 153A/253A Extra Credit Exam
## A task manager worth keeping

**Date:** Friday, December 4, 2026 (Week 14 lab)
**Duration:** 50 minutes in class; Canvas submission by 11:30 PM
**Points:** 10 bonus points, all or nothing
**AI Tools:** ENCOURAGED. Use ChatGPT, Claude, Gemini, Copilot, anything.

---

Build a task manager that a busy person would actually keep using.

You have built one before in this course. This one has to be far better. We are not giving you a feature list. A basic add, complete and delete app will not pass, and neither will a merely good one.

Picture the person using it. They do not work alone: some of what they track belongs to other people, and some of those people will never open this app. Their work repeats, slips and piles up. They live on the keyboard some days and on their phone on others. They have lost work to a browser tab before and do not forgive it.

Think about what that person needs that they would never think to ask for. Decide what matters most, and build that well.

**Everything you ship must work.** A feature that is present and broken counts against you, so a short list done properly beats a long list done badly.

You pass if your app clears a quality bar we set before the exam. The bar is high on purpose: this is extra credit, and most submissions are not expected to clear it. We will publish the bar and the checklist behind it after grading.

## The only fixed rules

- React, in this starter (`npm install`, `npm run dev`). No backend: the app runs entirely in the browser.
- Use only the packages already in `package.json`.
- It must build with `npm run build` and open at `/`.
- Create your repo from this template, push your work, and submit the repo URL on bCourses by 11:30 PM. If the repo is private, add `kayashaolu` as a collaborator and make sure the invite is sent before you submit.

---

## What I built

A task manager for someone busy, who works with other people and switches between keyboard and phone. Run with `npm install` then `npm run dev`. The app opens at `/`, and views use `?view=` so a refresh never 404s.

**Never loses work**
- Every change is saved to `localStorage` right away. There is no Save button.
- Undo/redo for everything: Ctrl/⌘+Z, plus an Undo button on every toast. Delete, complete, reschedule and restore can all be undone.
- A half-typed task in the add box is kept as a draft across reloads.
- Open tabs stay in sync live.
- **Backup / Restore** downloads or loads a JSON file. Files are validated, so a bad file changes nothing.
- If storage is full or blocked, a banner says so, offers a backup, and the browser warns before you close the tab. Unreadable saved data is set aside instead of being overwritten.

**Other people**
- `@name` marks a task as *waiting on* someone. The **Waiting on** view groups tasks by person.
- Each person gets **Copy check-in**, **Email** and (on phones) **Share**. These produce a ready-to-send plain-text message, so people who never open the app can still be chased.

**Work that repeats, slips and piles up**
- Repeats: every day, weekday, N weeks, month (the 31st clamps to the end of shorter months), or year. Completing a repeating task logs it and schedules the next one, never in the past.
- An **Overdue** section has **Move all to today**. Each task has a one-click "push to tomorrow".
- Tasks that keep getting pushed back show a "pushed back N×" badge.
- Views: Today, Upcoming (grouped by day), Waiting on, Anytime, All, Done (log by completion date). Counts show in the tab title, and "today" rolls over at midnight.
- Search across everything, with `#tag` and `@person` filters.

**Keyboard and phone**
- Quick add understands `tomorrow`, `fri`, `next week`, `in 3 days`, `dec 12`, `12/12`, `@person`, `#tag`, `!1`, `every monday`.
- It shows what it understood as chips. Tap × on any chip to keep those words as plain text.
- Shortcuts: `n` new, `/` search, `j/k` move, `x` complete, `s` snooze, `t` today, `Enter` open, `Delete` delete, `1–6` views, `?` help.
- On phones there is a bottom tab bar, large tap targets and a full-screen editor. Inputs are 16px so iOS doesn't zoom. Dark mode follows the system.
