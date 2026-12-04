// Reads status-times.tsv (written by recordStatusTime in tracker-utils.mjs) for the Pipeline page:
// when each row got its current status, and how long after the status before it.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const gapText = (ms) => {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${minutes % 60}m`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h`;
};

// Taken from the stored text, so the wall-clock time stays the one recorded whatever zone reads it.
const clockLabel = (iso) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(11, 16)}`;

const same = (a, b) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();

export function statusTimeLabels(content, rows) {
  const byRow = new Map();
  for (const line of String(content ?? "").split("\n")) {
    const [n, from, to, at] = line.trim().split("\t");
    if (!at || Number.isNaN(Date.parse(at))) continue;
    // `-` marks a newly added row: a reused row number starts a new chain.
    if (from === "-" || !byRow.has(n)) byRow.set(n, []);
    byRow.get(n).push({ to, at });
  }
  const out = {};
  for (const row of rows) {
    const events = byRow.get(String(row.n)) ?? [];
    const i = events.findLastIndex((e) => same(e.to, row.status));
    if (i < 0) continue;
    const prev = events[i - 1];
    out[row.n] = {
      status: row.status,
      at: clockLabel(events[i].at),
      gap: prev ? `${gapText(Date.parse(events[i].at) - Date.parse(prev.at))} after ${prev.to}` : "",
    };
  }
  return out;
}
