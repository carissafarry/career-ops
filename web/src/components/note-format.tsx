"use client";

import { Fragment, type KeyboardEvent, type RefObject } from "react";
import { Bold, Italic, List, ListOrdered } from "lucide-react";
import { continueList, noteLines, parseNote, toggleList, toggleWrap } from "@/lib/note-format.mjs";

type Span = { kind: "text" | "bold" | "italic"; text: string; italic?: boolean };

function Spans({ spans }: { spans: Span[] }) {
  return (
    <>
      {spans.map((s, i) => {
        if (s.kind === "bold") {
          return s.italic
            ? <strong key={i} className="font-semibold text-foreground"><em>{s.text}</em></strong>
            : <strong key={i} className="font-semibold text-foreground">{s.text}</strong>;
        }
        if (s.kind === "italic") return <em key={i}>{s.text}</em>;
        return <Fragment key={i}>{s.text}</Fragment>;
      })}
    </>
  );
}

/** A note with its formatting: lines, bullet points and numbered points. */
export function NoteText({ text, className = "" }: { text: string; className?: string }) {
  const blocks = parseNote(text) as Array<{ type: "line"; spans: Span[] } | { type: "bullets" | "numbers"; items: Span[][] }>;
  return (
    <div className={`space-y-1 break-words ${className}`}>
      {blocks.map((b, i) => {
        if (b.type === "line") return <p key={i}><Spans spans={b.spans} /></p>;
        const items = b.items.map((spans, j) => <li key={j}><Spans spans={spans} /></li>);
        return b.type === "bullets"
          ? <ul key={i} className="list-disc space-y-0.5 pl-5">{items}</ul>
          : <ol key={i} className="list-decimal space-y-0.5 pl-5">{items}</ol>;
      })}
    </div>
  );
}

/** The note on one line (a table cell): formatting kept, lines joined with " · ", points shown as "•" / "1.". */
export function NoteLine({ text }: { text: string }) {
  const lines = noteLines(text) as Array<{ prefix: string; spans: Span[] }>;
  return (
    <>
      {lines.map((l, i) => (
        <Fragment key={i}>
          {i > 0 && " · "}
          {l.prefix}
          <Spans spans={l.spans} />
        </Fragment>
      ))}
    </>
  );
}

const toolClass =
  "grid size-7 place-items-center rounded-md border border-transparent text-muted hover:border-border hover:bg-surface-hover hover:text-foreground disabled:opacity-50";

/**
 * A textarea with Bold / Italic / bullet / numbered buttons. The note is stored as light markdown (**bold**,
 * *italic*, "- " points); the buttons and Cmd/Ctrl+B, Cmd/Ctrl+I write those markers for you, and Enter inside a
 * point starts the next one. `onKeyDown` still receives every key the editor does not handle itself.
 */
export function NoteEditor({
  value,
  onChange,
  areaRef,
  rows = 4,
  placeholder,
  disabled,
  className = "",
  onKeyDown,
}: {
  value: string;
  onChange: (value: string) => void;
  areaRef: RefObject<HTMLTextAreaElement | null>;
  rows?: number;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  onKeyDown?: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
}) {
  function apply(fn: (v: string, s: number, e: number) => { value: string; start: number; end: number }) {
    const el = areaRef.current;
    if (!el) return;
    const r = fn(value, el.selectionStart, el.selectionEnd);
    onChange(r.value);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(r.start, r.end);
    });
  }
  const bold = () => apply((v, s, e) => toggleWrap(v, s, e, "**"));
  const italic = () => apply((v, s, e) => toggleWrap(v, s, e, "*"));
  const bullets = () => apply((v, s, e) => toggleList(v, s, e, "bullets"));
  const numbers = () => apply((v, s, e) => toggleList(v, s, e, "numbers"));

  function keyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    const mod = e.metaKey || e.ctrlKey;
    if (mod && !e.shiftKey && !e.altKey && (e.key === "b" || e.key === "B")) {
      e.preventDefault();
      bold();
      return;
    }
    if (mod && !e.shiftKey && !e.altKey && (e.key === "i" || e.key === "I")) {
      e.preventDefault();
      italic();
      return;
    }
    if (e.key === "Enter" && !mod && !e.shiftKey && !e.altKey && !e.nativeEvent.isComposing) {
      const el = e.currentTarget;
      if (el.selectionStart === el.selectionEnd) {
        const r = continueList(value, el.selectionStart);
        if (r) {
          e.preventDefault();
          onChange(r.value);
          requestAnimationFrame(() => el.setSelectionRange(r.start, r.end));
          return;
        }
      }
    }
    onKeyDown?.(e);
  }

  // onMouseDown preventDefault keeps the textarea's selection while a button is clicked
  const keep = (e: { preventDefault: () => void }) => e.preventDefault();
  return (
    <div className={className}>
      <div role="toolbar" aria-label="Formatting" className="mb-1 flex items-center gap-0.5">
        <button type="button" disabled={disabled} onMouseDown={keep} onClick={bold} title="Bold (Cmd/Ctrl+B)" aria-label="Bold" className={toolClass}>
          <Bold className="size-3.5" aria-hidden="true" />
        </button>
        <button type="button" disabled={disabled} onMouseDown={keep} onClick={italic} title="Italic (Cmd/Ctrl+I)" aria-label="Italic" className={toolClass}>
          <Italic className="size-3.5" aria-hidden="true" />
        </button>
        <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
        <button type="button" disabled={disabled} onMouseDown={keep} onClick={bullets} title="Bullet points" aria-label="Bullet points" className={toolClass}>
          <List className="size-3.5" aria-hidden="true" />
        </button>
        <button type="button" disabled={disabled} onMouseDown={keep} onClick={numbers} title="Numbered points" aria-label="Numbered points" className={toolClass}>
          <ListOrdered className="size-3.5" aria-hidden="true" />
        </button>
      </div>
      <textarea
        ref={areaRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={keyDown}
        rows={rows}
        disabled={disabled}
        aria-label="Note"
        placeholder={placeholder}
        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
      />
    </div>
  );
}
