// Light formatting for tracker notes. A note stays plain text in the tracker's Notes cell, using a small slice of
// markdown: **bold**, *italic* (or _italic_), lines starting with "- " for bullet points and "1. " for numbered
// points. Everything else is shown as typed. Nothing here produces HTML: the parse result is rendered as React
// elements, so a note can never inject markup.

/** @typedef {{ kind: "text" | "bold" | "italic", text: string, italic?: boolean }} Span */
/** @typedef {{ type: "line", spans: Span[] } | { type: "bullets" | "numbers", items: Span[][] }} Block */

const BULLET = /^[-*•]\s+(.*)$/;
const NUMBER = /^\d+[.)]\s+(.*)$/;

/** Inline spans of one line: **bold**, *italic* / _italic_ (italic may sit inside bold). Unclosed markers stay text. */
export function parseInline(line) {
  /** @type {Span[]} */
  const out = [];
  const push = (kind, text, italic = false) => {
    if (!text) return;
    const last = out[out.length - 1];
    if (last && last.kind === kind && kind === "text") last.text += text;
    else out.push(italic ? { kind, text, italic: true } : { kind, text });
  };
  const ITALIC = /\*(?!\s)([^*]+?)\*|(?<![\w])_(?!\s)([^_]+?)_(?![\w])/g;
  const italics = (text, kind) => {
    let at = 0;
    for (const m of text.matchAll(ITALIC)) {
      push(kind, text.slice(at, m.index));
      push(kind === "bold" ? "bold" : "italic", m[1] ?? m[2], kind === "bold");
      at = m.index + m[0].length;
    }
    push(kind, text.slice(at));
  };
  const s = String(line ?? "");
  let at = 0;
  for (const m of s.matchAll(/\*\*(?!\s)(.+?)\*\*/g)) {
    italics(s.slice(at, m.index), "text");
    italics(m[1], "bold");
    at = m.index + m[0].length;
  }
  italics(s.slice(at), "text");
  return out;
}

/** The note (real line breaks) as blocks: plain lines, bullet lists, numbered lists. */
export function parseNote(text) {
  /** @type {Block[]} */
  const blocks = [];
  for (const raw of String(text ?? "").split(/\r\n|\r|\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const bullet = BULLET.exec(line);
    const number = bullet ? null : NUMBER.exec(line);
    const type = bullet ? "bullets" : number ? "numbers" : "line";
    if (type === "line") {
      blocks.push({ type, spans: parseInline(line) });
      continue;
    }
    const spans = parseInline((bullet ?? number)[1]);
    const last = blocks[blocks.length - 1];
    if (last && last.type === type) last.items.push(spans);
    else blocks.push({ type, items: [spans] });
  }
  return blocks;
}

const plainSpans = (spans) => spans.map((s) => s.text).join("");

/** The note without markers, one entry per line: bullets as "• ", numbers kept. For tooltips and one-line views. */
export function noteLines(text) {
  const lines = [];
  for (const b of parseNote(text)) {
    if (b.type === "line") lines.push({ prefix: "", spans: b.spans });
    else b.items.forEach((spans, i) => lines.push({ prefix: b.type === "bullets" ? "• " : `${i + 1}. `, spans }));
  }
  return lines;
}

/** Plain text of the note without formatting markers (tooltips, aria labels). */
export const plainNote = (text) => noteLines(text).map((l) => l.prefix + plainSpans(l.spans)).join("\n");

/** True when the note uses any formatting the plain textarea does not show as such. */
export const hasFormatting = (text) =>
  noteLines(text).some((l) => l.prefix || l.spans.some((s) => s.kind !== "text"));

// ---- Editing helpers for the toolbar (pure: value + selection in, value + selection out) ----

/**
 * Wrap the selection in a marker ("**" or "*"), or unwrap it when it already is. With nothing selected the markers
 * are inserted and the caret lands between them.
 * @returns {{ value: string, start: number, end: number }}
 */
export function toggleWrap(value, start, end, marker) {
  const before = value.slice(0, start);
  const sel = value.slice(start, end);
  const after = value.slice(end);
  const n = marker.length;
  // already wrapped just outside the selection
  if (before.endsWith(marker) && after.startsWith(marker) && !(marker === "*" && before.endsWith("**") && after.startsWith("**"))) {
    return { value: before.slice(0, -n) + sel + after.slice(n), start: start - n, end: end - n };
  }
  // the selection itself carries the markers
  if (sel.length >= 2 * n && sel.startsWith(marker) && sel.endsWith(marker)) {
    const inner = sel.slice(n, sel.length - n);
    return { value: before + inner + after, start, end: start + inner.length };
  }
  // keep surrounding spaces outside the markers: "**word** " not "**word **"
  const lead = sel.length - sel.trimStart().length;
  const trail = sel.length - sel.trimEnd().length;
  const core = sel.trim();
  if (!core) return { value: before + marker + marker + after, start: start + n, end: start + n };
  const wrapped = sel.slice(0, lead) + marker + core + marker + sel.slice(sel.length - trail);
  return { value: before + wrapped + after, start: start + lead + n, end: start + lead + n + core.length };
}

/**
 * Turn the lines touched by the selection into bullet ("bullets") or numbered ("numbers") points, or back into plain
 * lines when every touched line already is one of that kind.
 * @returns {{ value: string, start: number, end: number }}
 */
export function toggleList(value, start, end, kind) {
  const lineStart = value.lastIndexOf("\n", start - 1) + 1;
  let lineEnd = value.indexOf("\n", end > start && value[end - 1] === "\n" ? end - 1 : end);
  if (lineEnd === -1) lineEnd = value.length;
  const lines = value.slice(lineStart, lineEnd).split("\n");
  const re = kind === "bullets" ? BULLET : NUMBER;
  const strip = (l) => {
    const t = l.trimStart();
    const m = BULLET.exec(t) ?? NUMBER.exec(t);
    return m ? m[1] : t;
  };
  const all = lines.every((l) => !l.trim() || re.test(l.trimStart()));
  let k = 0;
  const next = lines.map((l) => {
    if (!l.trim()) return l;
    if (all) return strip(l);
    k += 1;
    return (kind === "bullets" ? "- " : `${k}. `) + strip(l);
  });
  const block = next.join("\n");
  const out = value.slice(0, lineStart) + block + value.slice(lineEnd);
  return { value: out, start: lineStart, end: lineStart + block.length };
}

/**
 * Enter inside a list item continues the list ("- " or the next number); Enter on an empty item ends the list.
 * @returns {{ value: string, start: number, end: number } | null} null when the caret is not in a list item
 */
export function continueList(value, caret) {
  const lineStart = value.lastIndexOf("\n", caret - 1) + 1;
  const line = value.slice(lineStart, caret);
  const bullet = /^([-*•])\s+(.*)$/.exec(line.trimStart());
  const number = bullet ? null : /^(\d+)([.)])\s+(.*)$/.exec(line.trimStart());
  if (!bullet && !number) return null;
  const rest = bullet ? bullet[2] : number[3];
  if (!rest.trim()) {
    // an empty point: remove its marker and leave the list
    const out = value.slice(0, lineStart) + value.slice(caret);
    return { value: out, start: lineStart, end: lineStart };
  }
  const marker = bullet ? "- " : `${Number(number[1]) + 1}${number[2]} `;
  const insert = "\n" + marker;
  const out = value.slice(0, caret) + insert + value.slice(caret);
  return { value: out, start: caret + insert.length, end: caret + insert.length };
}
