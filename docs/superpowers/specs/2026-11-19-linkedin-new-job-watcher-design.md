# LinkedIn new-job watcher: design

Status: approved with changes on 2026-11-19 (macOS notification only; separate LinkedIn menu, own store, no automatic writes to the pipeline). Nothing is built yet.

## Intent and the why

The user is a jobseeker who cannot wait for LinkedIn Job Alert emails (they arrive hours late) and refreshes LinkedIn by hand so other applicants do not get there first. She wants a background job that re-loads her own pre-filtered LinkedIn search every few minutes, spots postings it has not seen before, notifies her at once and adds each one to career-ops with its link.

## Goals

- Notice a new posting within one polling interval.
- Notify her immediately with title, company and link.
- Save each new posting in the app first (own LinkedIn store, shown in a new LinkedIn menu), then notify. Moving one into `data/pipeline.md` is a manual button for now; deeper integration comes after the system proves itself.
- Run without taking over her screen or mouse.
- Interval is configurable.

## Non-goals

- No filtering by us on LinkedIn: she sets the filters in the search URL (location, remote, past 24 hours, newest first). We only diff.
- No opening of individual postings, no JD capture, no evaluation, no applying. Evaluation happens later in the normal flow.
- No scraping of other LinkedIn pages, profiles, or people.

## Anti-goals

- Anything that gets her LinkedIn account restricted. Missing a posting is better than tripping a checkpoint.
- Any attempt to get around a login wall, captcha or "unusual activity" page.

## Constraints

- Project rule (`AGENTS.md`, LinkedIn JD loading guard): no anti-bot or login workarounds. The watcher stops instead of working around anything.
- Own Playwright browser only: dedicated profile directory, launched by this project. No `connectOverCDP`, no use of her real Chrome profile.
- User-layer data only under `data/` and `.career-ops-web/`; no system-layer edits for personalization.
- Her hard rule: a role with a stated minimum of 4+ years never enters the pipeline. The watcher has no JD, so it cannot judge this; the check runs at evaluation, as today. Stated explicitly so it is not mistaken for a gap.
- Ask before installing anything. Playwright is already a dependency.
- No commits without her say.

## Approaches considered

1. **Dedicated Playwright profile, headless-ish background (chosen).** Lowest effort, fits the existing scheduled-jobs machinery, no screen takeover. Trade-off: a non-human browser fingerprint, so stop-on-checkpoint and a rate floor matter.
2. **Computer-use driving her real Chrome.** Takes over mouse and screen, defeats the purpose.
3. **Extension refreshing a tab in her real Chrome.** Most human-looking fingerprint, but a new extension to build and Chrome must stay open. Possible later if (1) gets flagged.

She picked (1).

## Design

**Login.** `watch-linkedin login` opens a visible window on the dedicated profile (`.career-ops-web/linkedin-profile/`). She logs in normally, closes it. The session cookie persists in that profile.

**Config** (`data/linkedin-watch.yml`, user layer, gitignored with the rest of `data/`):

```yaml
search_url: "<pasted from her address bar>"
interval_minutes: 10      # floor 5; refused below
jitter_percent: 30        # each wait is interval +/- jitter
max_polls_per_day: 150
active_hours: "08:00-23:00"   # optional, local time
notify: macos             # macOS notification only for now
```

**Poll loop** (one run per interval):

1. Launch the persistent context, load `search_url`, wait for the result list.
2. Read the cards visible in the list only: job id, title, company, location, link, "posted X ago" text. No scrolling past the first page, no clicks.
3. First run ever (no state file): store every id as the baseline, notify nothing, say "baseline of N postings saved".
4. Later runs: ids not in the state file are new. For each new posting: save it to the LinkedIn store (`.career-ops-web/linkedin-watch-state.json`, with title, company, location, link, posted-ago text, first-seen time), then send one macOS notification. The new LinkedIn menu lists these newest first with an "Add to pipeline" button per row, which is the only thing that writes `data/pipeline.md` (same format and dedup as the scanner).
5. State file: `.career-ops-web/linkedin-watch-state.json`, ids plus first-seen time, pruned after 30 days.

**Safety stops.** If the page shows a login wall, captcha, checkpoint, "unusual activity", a 429, or the list cannot be found twice in a row: write status `halted`, send a notification explaining why, and do not poll again until she re-runs login or resumes. No retries, no alternate routes.

**Scheduling.** Reuse the Scheduled scans store and OS scheduler in `web/src/lib/scheduled-*.mjs` rather than a second scheduler. Status (last poll, new found today, halted reason) shown on the same page. Jitter is done by the runner choosing the next delay, not by a fixed cron.

**Notification.** macOS notification (her choice). Carries title, company; clicking opens the link if the platform allows it, otherwise the LinkedIn menu.

**LinkedIn menu.** New sidebar entry: status (running, last poll, halted reason, new today), the new-postings list, Login and Resume buttons, and the config fields (URL, interval).

## Left to the builder

- Exact CSS/ARIA selectors for the result cards (LinkedIn changes them; keep them in one small module with a test fixture).
- How the runner hides the window on macOS (headless vs off-screen headed). Prefer whichever does not trigger a checkpoint in a short manual trial; she is told which was used.
- Test layout: pure diff and state logic unit-tested in `web/tests/lib`; browser part checked by hand with her.

## Open items for her

- Paste the search URL when ready.
