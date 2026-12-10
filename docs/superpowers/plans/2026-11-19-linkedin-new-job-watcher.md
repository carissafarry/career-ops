# LinkedIn New-Job Watcher Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A small Chrome extension in the user's own Chrome reloads her pre-filtered LinkedIn search at random intervals and pushes what it sees to the local app. The app saves postings it has not seen before, sends a macOS notification, and lists them in a new LinkedIn menu with an "Add to pipeline" button.

**Architecture:** The extension is deliberately dumb: an alarm fires, it reloads one tab, a content script reads the result-list cards, and the background script POSTs them to `http://localhost:3000/api/linkedin-watch/ingest`. The app decides everything: it diffs, stores, notifies, detects halt pages, and replies with `{ enabled, nextDelayMs, searchUrl }`, which the extension turns into the next one-shot `chrome.alarms` alarm. Every ingest doubles as a heartbeat. The existing Scheduled scans scheduler is not reused (it ticks every 15 minutes, too coarse). Playwright is not used (change from the first design, her call: her real Chrome session, no headless flags, no second login).

**Tech Stack:** Chrome extension (Manifest V3, plain JS, no build step), Node 22 `.mjs` modules, Next.js 16 app router, `node --test`.

**Spec:** `docs/superpowers/specs/2026-11-19-linkedin-new-job-watcher-design.md` (this plan supersedes its worker and Playwright parts: extension instead).

## Global Constraints

- Run Node 22: `export PATH="$HOME/.nvm/versions/node/v22.23.4/bin:$PATH"`. Tests: `cd web && node --experimental-strip-types --test tests/lib/<file>`; also `npm run typecheck`.
- No commits; the user decides. Never add a Claude co-author line anywhere. Every task ends with "show `git diff --stat`".
- No new npm dependencies and no installs without asking. The extension has no build step and is loaded unpacked by the user.
- Notification: macOS only (`osascript`). No ntfy.
- Interval floor 5 minutes, jitter default 30 percent, max 150 polls per day, optional active hours `08:00-23:00`. All of this is computed in the app, never in the extension.
- The extension touches ONLY the saved URLs URL tab: no clicking into postings, no scrolling past the first page, no other LinkedIn URL, no reading profile or messages. Host permissions: `https://www.linkedin.com/jobs/search/*` and `http://localhost:3000/*` only.
- Any login wall, captcha, checkpoint, "unusual activity" or HTTP 429 seen in the page info: the app sets status `halted`, notifies once, replies `enabled: false`. No retry, no workaround.
- The only writer of `data/pipeline.md` is the "Add to pipeline" action, through the existing `addOffersToPipeline` in `web/src/lib/core/pipeline.ts`.
- Her hard rule on 4+ year minimums is enforced at evaluation as today; the watcher has no JD and does not judge it.
- State lives in `.career-ops-web/` under the resolved data root; config in `data/linkedin-watch.yml`. Both are user layer.

## Review Focus

- Zero cards parsed (layout changed, or the tab did not render because it is hidden): never overwrite state, never notify, count as a failed poll; two in a row halt with reason `no-results`.
- First run with zero cards must not be saved as a baseline.
- A card missing id or link is skipped, not a crash.
- Titles and companies containing quotes, backslashes or newlines must not break or inject into the `osascript` call.
- Mac asleep for hours then wakes: one normal poll, no burst of catch-up polls (the extension always sets exactly one pending alarm).
- App not running when an alarm fires: the extension retries in 2 minutes and keeps nothing queued; no crash, no duplicate alarms.
- Heartbeat missing longer than twice the interval plus jitter: the menu shows "extension silent" (Chrome closed, tab closed, or logged out).
- A reposted job that gets a new LinkedIn id will notify again; accepted, shown as a "may be a repost" hint.

## File Structure

- `web/src/lib/linkedin-watch/config.mjs`: parse and validate config, delay and quota logic.
- `web/src/lib/linkedin-watch/state.mjs`: diff new postings, merge, prune, baseline rule.
- `web/src/lib/linkedin-watch/page-read.mjs`: normalise raw cards, detect halt pages.
- `web/src/lib/linkedin-watch/store.mjs`: atomic read and write of state and status.
- `web/src/lib/linkedin-watch/notify.mjs`: macOS notification.
- `web/src/lib/linkedin-watch/ingest.mjs`: `handleIngest`, the orchestration of one poll result.
- `web/extensions/linkedin-watch/`: `manifest.json`, `background.js`, `content.js`, `README.md`.
- `web/src/app/api/linkedin-watch/route.ts`, `.../config/route.ts`, `.../ingest/route.ts`, `.../add/route.ts`.
- `web/src/app/linkedin/page.tsx`, `web/src/components/linkedin-watch-view.tsx`; modify `web/src/lib/nav-items.ts`.
- Tests: `web/tests/lib/linkedin-watch-*.test.mjs`.

---

### Task 1: Config, delay and quota logic

**Files:** Create `web/src/lib/linkedin-watch/config.mjs`; Test `web/tests/lib/linkedin-watch-config.test.mjs`.

**Interfaces:**
- Produces:
  - `parseWatchConfig(raw: unknown): { searchUrl: string, intervalMinutes: number, jitterPercent: number, maxPollsPerDay: number, activeHours: { startMin: number, endMin: number } | null }`; throws exported `WatchConfigError`.
  - `nextDelayMs(cfg, random: () => number): number`
  - `withinActiveHours(cfg, now: Date): boolean`
  - `pollsAllowed(cfg, pollTimesIso: string[], now: Date): boolean` (counts polls on `now`'s local calendar day)

- [ ] **Step 1: Write failing tests**:
  - minimal input (only `search_url: "https://www.linkedin.com/jobs/search/?f_TPR=r86400&sortBy=DD&keywords=x"`) gives `intervalMinutes 10`, `jitterPercent 30`, `maxPollsPerDay 150`, `activeHours null`.
  - `interval_minutes: 4` throws `WatchConfigError` mentioning "5".
  - a `search_url` whose host is not `www.linkedin.com`, whose path does not start with `/jobs/search`, or that is `http://`, throws.
  - `active_hours: "08:00-23:00"` parses to `{ startMin: 480, endMin: 1380 }`; `"25:00-26:00"` throws.
  - `nextDelayMs`, interval 10, jitter 30: `random=0` gives `420000`, `1` gives `780000`, `0.5` gives `600000`.
  - `withinActiveHours` true at 09:00 local, false at 02:00; always true when `activeHours` is null.
  - `pollsAllowed` false when 150 timestamps fall on today's date, true when they are all yesterday.
- [ ] **Step 2: Run, expect FAIL** (module not found).
- [ ] **Step 3: Implement** the four exports; raw keys are snake_case (`search_url`, `interval_minutes`, `jitter_percent`, `max_polls_per_day`, `active_hours`).
- [ ] **Step 4: Run, expect PASS.** Show `git diff --stat`.

### Task 2: State diff and baseline rule

**Files:** Create `web/src/lib/linkedin-watch/state.mjs`; Test `web/tests/lib/linkedin-watch-state.test.mjs`.

**Interfaces:**
- Consumes: `Card = { id: string, title: string, company: string, location: string, link: string, postedText: string }`.
- Produces:
  - `emptyState(): { baselineAt: string | null, seen: Record<string, string>, postings: Posting[] }`, `Posting = Card & { firstSeen: string, addedToPipeline?: boolean }`.
  - `applyPoll(state, cards: Card[], nowIso: string): { state, newPostings: Posting[], baselineSaved: boolean, failed: boolean }` (pure).
  - `prune(state, nowIso, days = 30): state`

- [ ] **Step 1: Write failing tests**:
  - empty state and 3 cards: `baselineSaved true`, `newPostings` empty, `seen` has 3 ids, `baselineAt` set, `postings` empty (baseline rows are not listed).
  - baseline exists, cards `[a,b,c,d]` with `d` new: `newPostings` is `[d]` with `firstSeen = nowIso`; `postings` gains `d` at index 0.
  - zero cards with a baseline: `failed true`, state deep-equals the input, no new postings.
  - zero cards with empty state: `failed true`, `baselineAt` stays null.
  - a card with empty `id` or `link` is dropped; only when all are dropped does it count as zero cards.
  - `prune` removes `seen` ids and `postings` older than 30 days, keeps newer.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** the three functions.
- [ ] **Step 4: Run, expect PASS.** Show `git diff --stat`.

### Task 3: Card normalisation and halt detection

**Files:** Create `web/src/lib/linkedin-watch/page-read.mjs`; Test `web/tests/lib/linkedin-watch-page-read.test.mjs`.

**Interfaces:**
- Produces:
  - `normalizeRawCards(raw: Array<{ jobId?: string, title?: string, company?: string, location?: string, posted?: string }>): Card[]` (trims text; `link` is `https://www.linkedin.com/jobs/view/<id>/`; drops entries without a numeric id).
  - `detectHalt(page: { url: string, title: string, bodyText: string, status: number }): null | 'login-wall' | 'captcha' | 'checkpoint' | 'rate-limited'`

- [ ] **Step 1: Write failing tests**:
  - `{jobId:"4001234567", title:" Backend Engineer "}` becomes a card with `id "4001234567"`, trimmed title, and link `https://www.linkedin.com/jobs/view/4001234567/`; `jobId: "abc"` or missing is dropped.
  - `detectHalt`: status 429 gives `'rate-limited'`; url containing `/login` or `/authwall` gives `'login-wall'`; `/checkpoint` gives `'checkpoint'`; body containing "security verification" or "quick security check" (case-insensitive) gives `'captcha'`; a normal results page (url `https://www.linkedin.com/jobs/search/?...`, status 200) gives `null`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** as pure functions; keep every string pattern in one `HALT_PATTERNS` constant at the top.
- [ ] **Step 4: Run, expect PASS.** Show `git diff --stat`.

### Task 4: Store and macOS notification

**Files:** Create `web/src/lib/linkedin-watch/store.mjs`, `web/src/lib/linkedin-watch/notify.mjs`; Tests `web/tests/lib/linkedin-watch-store.test.mjs`, `web/tests/lib/linkedin-watch-notify.test.mjs`.

**Interfaces:**
- Consumes: `emptyState` (Task 2).
- Produces:
  - `watchPaths(dataRoot: string): { dir, stateFile, statusFile, configFile }` (`dir` is `<dataRoot>/.career-ops-web`; `configFile` is `<dataRoot>/data/linkedin-watch.yml`).
  - `readState(paths)`, `writeState(paths, state)` (atomic: temp file then rename).
  - `Status = { state: 'running'|'stopped'|'halted', haltReason: string|null, lastHeartbeatAt: string|null, lastPollAt: string|null, nextPollAt: string|null, newToday: number, consecutiveFailures: number, pollTimes: string[] }`; `readStatus(paths)` (missing file gives `state: 'stopped'`), `writeStatus(paths, status)`.
  - `buildOsascriptArgs(title: string, body: string): string[]` and `notifyMac({ title, body }, run?): Promise<void>`.

- [ ] **Step 1: Write failing tests** (use `fs.mkdtempSync`):
  - `readState` on a missing file returns `emptyState()`; write then read round-trips; `readStatus` on a missing file has `state 'stopped'`.
  - `buildOsascriptArgs('He said "hi" \\ x', 'line1\nline2')`: the script text is constant (`on run argv` ... `display notification (item 2 of argv) with title (item 1 of argv)`), the last two args are the raw title and body, and the script string contains no part of the title.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.** `notifyMac` calls `osascript` with an argv array (never a shell string); failure is logged with `console.error` and swallowed.
- [ ] **Step 4: Run, expect PASS.** Show `git diff --stat`.

### Task 5: Ingest handler

**Files:** Create `web/src/lib/linkedin-watch/ingest.mjs`; Test `web/tests/lib/linkedin-watch-ingest.test.mjs`.

**Interfaces:**
- Consumes: Tasks 1 to 4.
- Produces: `handleIngest(deps: { payload: { cards: RawCard[], page: { url, title, bodyText, status } }, cfg, state, status, now: Date, random: () => number, notify }): { state, status, reply: { enabled: boolean, nextDelayMs: number, searchUrl: string } }` (pure apart from the injected `notify`).

- [ ] **Step 1: Write failing tests** with fakes:
  - halt page sets `status.state 'halted'` with `haltReason`, calls `notify` exactly once, leaves `state` untouched, `reply.enabled false`.
  - 2 new postings call `notify` ONCE, body states the count and first title; `status.newToday` rises by 2; `reply.enabled true` and `nextDelayMs` equals `nextDelayMs(cfg, random)`.
  - zero cards once: `consecutiveFailures 1`, status stays `running`; twice in a row: `halted` with reason `no-results`.
  - baseline run notifies nothing.
  - outside active hours or over the daily cap: `reply.enabled true` but the poll is not recorded and `nextDelayMs` is 15 minutes (the extension just waits).
  - `status.state 'stopped'` (user disabled it in the menu): `reply.enabled false`, nothing stored.
  - every call sets `status.lastHeartbeatAt` to `now`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement `handleIngest`.** Order: halt check, stopped check, `normalizeRawCards`, `applyPoll`, counters and `pollTimes`, notify once, `prune`.
- [ ] **Step 4: Run, expect PASS.** Show `git diff --stat`.

### Task 6: API routes

**Files:** Create the four route files under `web/src/app/api/linkedin-watch/` plus `web/src/lib/linkedin-watch/api.mjs` for the handler logic; Test `web/tests/lib/linkedin-watch-api.test.mjs`.

**Interfaces:**
- Produces:
  - `GET /api/linkedin-watch` returns `{ config, status, postings }` (`no-store`).
  - `POST /api/linkedin-watch` body `{ action: 'enable' | 'disable' | 'resume' | 'save-config', ... }`; `enable` and `resume` set status `running` and clear `haltReason`/`consecutiveFailures`; `save-config` validates with `parseWatchConfig` and writes `data/linkedin-watch.yml`; invalid input returns 400 with the message.
  - `GET /api/linkedin-watch/config` returns `{ enabled, searchUrl }` for the extension's first poll after install or Chrome start.
  - `POST /api/linkedin-watch/ingest` body is the `handleIngest` payload; returns `reply`. Accepts only requests whose `Origin` starts with `chrome-extension://`, otherwise 403; this route and `/config` send CORS headers for that origin.
  - `POST /api/linkedin-watch/add` body `{ id: string }` adds the posting through `addOffersToPipeline`; returns `{ added: number }`; marks `addedToPipeline: true`.

- [ ] **Step 1: Write failing tests** on `api.mjs`: `save-config` with interval 3 gives 400; `add` with an unknown id gives 404; `add` twice for the same id calls the pipeline writer once; `ingest` with a non-extension origin gives 403.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** `api.mjs` and the route files following the `scheduled-jobs/route.ts` pattern (`runtime = "nodejs"`, `dynamic = "force-dynamic"`, same `apiError` shape). Build the `DiscoveredOffer` from the posting (type in `web/src/lib/core/pipeline.ts`).
- [ ] **Step 4: Run, expect PASS; `npm run typecheck`.** Show `git diff --stat`.

### Task 7: The Chrome extension

**Files:** Create `web/extensions/linkedin-watch/manifest.json`, `background.js`, `content.js`, `README.md`; Test `web/tests/lib/linkedin-watch-extension.test.mjs`.

**Interfaces:**
- Consumes: `/config` and `/ingest` from Task 6.
- Produces: an unpacked extension folder.

- [ ] **Step 1: Write failing tests** on `manifest.json`: `manifest_version 3`; `permissions` equals `["alarms", "tabs", "storage"]`; `host_permissions` equals `["https://www.linkedin.com/jobs/search/*", "http://localhost:3000/*"]`; a content script matches only `https://www.linkedin.com/jobs/search/*`; `background.service_worker` is `background.js`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.**
  - `content.js`: on load, wait for the result list (up to 10 s), then send `{ cards, page: { url, title, bodyText (first 2000 chars), status: 200 } }` to the background; selectors for list items live in one constant at the top. A page that never shows a list still sends `cards: []` with the page info.
  - `background.js`: on `runtime.onStartup`, `onInstalled` and a 1-minute bootstrap alarm when none is pending, GET `/config` and, if `enabled`, schedule a poll. A poll finds or creates one dedicated tab for `searchUrl` (window placement per the trial in Step 5), `tabs.reload`s it, awaits the content script message, POSTs it to `/ingest`, then `chrome.alarms.create('poll', { when: Date.now() + reply.nextDelayMs })`. Exactly one `poll` alarm exists at any time (clear before create). If the POST fails, set the alarm 2 minutes out. If `reply.enabled` is false, create no alarm.
  - `README.md`: install steps in plain Indonesian-friendly English: open `chrome://extensions`, turn on Developer mode, Load unpacked, pick this folder, pin it; then open the LinkedIn menu in the app and press Enable.
- [ ] **Step 4: Run tests, expect PASS.**
- [ ] **Step 5: Manual trial with the user, present at her laptop.** She loads the extension, pastes her search URL in the menu, presses Enable. Confirm: baseline saved without a notification; after a real new posting, a macOS notification arrives. Test a minimized window versus a small unminimized window and keep whichever renders the list reliably; tell her which. Show `git diff --stat`.

### Task 8: LinkedIn menu

**Files:** Create `web/src/app/linkedin/page.tsx`, `web/src/components/linkedin-watch-view.tsx`; Modify `web/src/lib/nav-items.ts` (add `{ href: "/linkedin", label: "LinkedIn", icon: <lucide icon> }` after Scheduled scans, and update any nav-items test that asserts the list).

**Interfaces:**
- Consumes: the API from Task 6.

- [ ] **Step 1: Write a failing test** (existing nav-items test style in `web/tests/lib`) that `NAV_ITEMS` contains `/linkedin`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** the page and view: status card (enabled, stopped, or halted with the reason in plain language), last heartbeat, next poll, new today, and an "extension silent" warning when the last heartbeat is older than twice the interval plus jitter while status is `running`; Enable, Disable and Resume buttons; config form (URL, interval with the 5 minute floor shown, active hours); newest-first postings list with title, company, location, posted text, first-seen time, "may be a repost" hint, link in a new tab, and an "Add to pipeline" button that becomes "Added". Poll the GET every 15 seconds while the tab is visible. Follow the styling of `scheduled-jobs-view.tsx`.
- [ ] **Step 4: Run test, expect PASS; `npm run typecheck`.**
- [ ] **Step 5: Look at it in the browser** with Playwright MCP screenshots at desktop and phone width (she rebuilds the production app herself). Show `git diff --stat`.

---

## Self-Review

- **Spec coverage:** random interval and jitter (T1, applied via the reply in T5), baseline then diff (T2), halt pages (T3, T5), macOS notification (T4, T5), extension poll and push (T7), heartbeat and silent warning (T5, T8), own menu and store (T6, T8), manual Add to pipeline as the only pipeline writer (T6). Playwright and the worker are removed everywhere.
- **Types:** `Card`, `Posting`, `Status` defined in T2 and T4, used unchanged in T5 and T6; `reply` shape defined in T5, consumed by T7.
- **Review Focus:** zero cards and baseline (T2, T5), missing id (T2, T3), notification injection (T4), sleep burst and app-down (T7), silent extension (T8), repost hint (T8).
- **Open risk, checked live in T7 Step 5:** LinkedIn's list markup (selectors in one constant) and whether a minimized tab renders the list.
