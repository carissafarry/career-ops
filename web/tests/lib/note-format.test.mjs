// Light formatting in tracker notes: bold, italic, bullet and numbered points.
//
// Run: node --experimental-strip-types --test tests/lib/note-format.test.mjs

import test from "node:test";
import assert from "node:assert/strict";
import { parseInline, parseNote, plainNote, hasFormatting, toggleWrap, toggleList, continueList } from "../../src/lib/note-format.mjs";
import { cleanNote, noteToText } from "../../src/lib/tracker-note.mjs";

test("bold and italic spans, unclosed markers stay text", () => {
  assert.deepEqual(parseInline("call **HR** on *Friday*"), [
    { kind: "text", text: "call " },
    { kind: "bold", text: "HR" },
    { kind: "text", text: " on " },
    { kind: "italic", text: "Friday" },
  ]);
  assert.deepEqual(parseInline("_maybe_ later"), [{ kind: "italic", text: "maybe" }, { kind: "text", text: " later" }]);
  assert.deepEqual(parseInline("2 * 3 and **open"), [{ kind: "text", text: "2 * 3 and **open" }]);
  assert.deepEqual(parseInline("snake_case_name"), [{ kind: "text", text: "snake_case_name" }]);
  assert.deepEqual(parseInline("**very *much* so**"), [
    { kind: "bold", text: "very " },
    { kind: "bold", text: "much", italic: true },
    { kind: "bold", text: " so" },
  ]);
});

test("bullet and numbered points group into lists", () => {
  const blocks = parseNote("HR call done\n- salary asked\n- start date\n1. send CV\n2. wait");
  assert.deepEqual(blocks.map((b) => b.type), ["line", "bullets", "numbers"]);
  assert.equal(blocks[1].items.length, 2);
  assert.equal(plainNote("**HR**\n- a\n- *b*\n1. c"), "HR\n• a\n• b\n1. c");
  assert.equal(hasFormatting("plain note"), false);
  assert.equal(hasFormatting("- point"), true);
});

test("a formatted note survives the tracker cell round trip", () => {
  const text = "**Interview** 8 Dec\n- salary *11.5M* net\n- on-site Jakarta";
  const stored = cleanNote(text);
  assert.ok(!stored.includes("\n") && !stored.includes("|"));
  assert.equal(noteToText(stored), text);
  assert.equal(plainNote(noteToText(stored)), "Interview 8 Dec\n• salary 11.5M net\n• on-site Jakarta");
});

test("toolbar bold/italic wraps the selection, and unwraps it again", () => {
  const a = toggleWrap("call HR today", 5, 7, "**");
  assert.deepEqual(a, { value: "call **HR** today", start: 7, end: 9 });
  assert.deepEqual(toggleWrap(a.value, a.start, a.end, "**"), { value: "call HR today", start: 5, end: 7 });
  assert.equal(toggleWrap("call HR ", 5, 8, "*").value, "call *HR* ", "a trailing space stays outside");
  assert.deepEqual(toggleWrap("ab", 1, 1, "**"), { value: "a****b", start: 3, end: 3 });
  assert.equal(toggleWrap("x **HR** y", 2, 8, "**").value, "x HR y", "selection that includes the markers");
});

test("toolbar points turn lines into a list and back", () => {
  const a = toggleList("one\ntwo\nthree", 0, 7, "bullets");
  assert.equal(a.value, "- one\n- two\nthree");
  assert.equal(toggleList(a.value, 0, a.end, "bullets").value, "one\ntwo\nthree");
  assert.equal(toggleList("one\ntwo", 0, 7, "numbers").value, "1. one\n2. two");
  assert.equal(toggleList("- one\n- two", 0, 11, "numbers").value, "1. one\n2. two", "bullets switch to numbers");
});

test("Enter continues a list, Enter on an empty point ends it", () => {
  assert.deepEqual(continueList("- one", 5), { value: "- one\n- ", start: 8, end: 8 });
  assert.deepEqual(continueList("1. one", 6), { value: "1. one\n2. ", start: 10, end: 10 });
  assert.deepEqual(continueList("- one\n- ", 8), { value: "- one\n", start: 6, end: 6 });
  assert.equal(continueList("plain", 5), null);
});
