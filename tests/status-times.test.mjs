// status-times.tsv: the date AND time of a status change, beside status-log.tsv (which keeps dates only).
//
// Run: node --test tests/status-times.test.mjs

import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { recordStatusTime } from "../tracker-utils.mjs";

const NOW = new Date(2026, 11, 4, 14, 5, 9);

test("a change dated today is stored with hour and minute and the local offset", () => {
  const dir = mkdtempSync(join(tmpdir(), "status-times-"));
  const tracker = join(dir, "applications.md");
  recordStatusTime(tracker, { num: 7, from: "-", to: "Applied", date: "2026-12-04" }, NOW);
  recordStatusTime(tracker, { num: 7, from: "Applied", to: "Viewed", date: "2026-12-04" }, NOW);
  const lines = readFileSync(join(dir, "status-times.tsv"), "utf8").trim().split("\n");
  assert.equal(lines.length, 2);
  assert.match(lines[1], /^7\tApplied\tViewed\t2026-12-04T14:05:09[+-]\d\d:\d\d$/);
  rmSync(dir, { recursive: true, force: true });
});

test("a backdated change or an unknown target has no real time, so nothing is written", () => {
  const dir = mkdtempSync(join(tmpdir(), "status-times-"));
  const tracker = join(dir, "applications.md");
  recordStatusTime(tracker, { num: 7, from: "Applied", to: "Viewed", date: "2026-12-01" }, NOW);
  recordStatusTime(tracker, { num: 7, from: "-", to: "-", date: "2026-12-04" }, NOW);
  assert.equal(existsSync(join(dir, "status-times.tsv")), false);
  rmSync(dir, { recursive: true, force: true });
});
