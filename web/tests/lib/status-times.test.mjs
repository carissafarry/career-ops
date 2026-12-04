// The Pipeline line under a row's status: when it changed, and how long after the status before it.
//
// Run: node --experimental-strip-types --test tests/lib/status-times.test.mjs

import test from "node:test";
import assert from "node:assert/strict";
import { statusTimeLabels, gapText } from "../../src/lib/status-times.mjs";

const LOG = [
  "7\t-\tApplied\t2026-12-04T09:00:00+07:00",
  "7\tApplied\tViewed\t2026-12-04T12:20:00+07:00",
  "8\t-\tApplied\t2026-12-04T10:00:00+07:00",
].join("\n");

test("labels the current status with its time and the gap from the previous one", () => {
  const out = statusTimeLabels(LOG, [{ n: "7", status: "Viewed" }, { n: "8", status: "Applied" }]);
  assert.deepEqual(out["7"], { status: "Viewed", at: "4 Dec 12:20", gap: "3h 20m after Applied" });
  assert.deepEqual(out["8"], { status: "Applied", at: "4 Dec 10:00", gap: "" });
});

test("a status with no recorded time gets no label", () => {
  assert.deepEqual(statusTimeLabels(LOG, [{ n: "8", status: "Viewed" }, { n: "9", status: "Applied" }]), {});
  assert.deepEqual(statusTimeLabels(null, [{ n: "7", status: "Viewed" }]), {});
});

test("an undone change falls back to the time the restored status was first set", () => {
  assert.equal(statusTimeLabels(LOG, [{ n: "7", status: "Applied" }])["7"].at, "4 Dec 09:00");
});

test("a reused row number does not measure from the deleted row", () => {
  const log = `${LOG}\n7\t-\tApplied\t2026-12-05T08:00:00+07:00`;
  assert.equal(statusTimeLabels(log, [{ n: "7", status: "Applied" }])["7"].gap, "");
});

test("gap wording scales from minutes to days", () => {
  assert.equal(gapText(45 * 60_000), "45m");
  assert.equal(gapText((3 * 60 + 5) * 60_000), "3h 5m");
  assert.equal(gapText((2 * 24 + 3) * 3_600_000), "2d 3h");
});
