"use client";

import { useId, useImperativeHandle, useMemo, useRef, useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { mentionName, type Mention } from "@/lib/mentions";
import { cn } from "@/lib/utils";

export type MentionCandidate = { id: string; name: string | null; email: string; image: string | null };
export type MentionTextareaHandle = { focus: () => void; startMention: () => void };

type Props = Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "onChange"> & {
  value: string;
  mentions: Mention[];
  onChange: (value: string, mentions: Mention[]) => void;
  people: MentionCandidate[]; // who may be tagged: people who can see the board
  ref?: React.Ref<MentionTextareaHandle>;
};

const MAX_SHOWN = 6;

// The "@query" being typed just before the caret, if any. A space is allowed
// once, so "@Ana Lo" still finds Ana Lopez.
function activeQuery(text: string, caret: number) {
  const m = /(^|[\s(])@([^\s@[\]()]{0,30}(?: [^\s@[\]()]{0,30})?)$/u.exec(text.slice(0, caret));
  return m ? { start: caret - m[2].length - 1, query: m[2] } : null;
}

// A textarea where typing @ suggests people to tag. A tag reads as "@Name";
// the ids go back alongside the text (see toStored in src/lib/mentions.ts).
export function MentionTextarea({ value, mentions, onChange, people, ref, onKeyDown, onBlur, onFocus, className, ...rest }: Props) {
  const textarea = useRef<HTMLTextAreaElement>(null);
  const listId = useId();
  const [caret, setCaret] = useState(0);
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(0);
  // Where a list was closed (Escape, or just tagged someone), so it stays closed there.
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);

  const query = focused ? activeQuery(value, caret) : null;
  const matches = useMemo(() => {
    if (!query) return [];
    const q = query.query.toLowerCase();
    return people
      .filter((p) => (p.name ?? "").toLowerCase().includes(q) || p.email.toLowerCase().split("@")[0].includes(q))
      .slice(0, MAX_SHOWN);
  }, [people, query]);
  const open = !!query && query.start !== dismissedAt && matches.length > 0;
  const current = Math.min(active, matches.length - 1);

  function syncCaret() {
    setCaret(textarea.current?.selectionStart ?? 0);
  }

  function placeCaret(at: number) {
    requestAnimationFrame(() => {
      textarea.current?.focus();
      textarea.current?.setSelectionRange(at, at);
      setCaret(at);
    });
  }

  function pick(person: MentionCandidate) {
    if (!query) return;
    const name = mentionName(person.name ?? person.email);
    const inserted = `@${name} `;
    const next = value.slice(0, query.start) + inserted + value.slice(caret);
    const tagged = mentions.some((m) => m.id === person.id && m.name === name) ? mentions : [...mentions, { id: person.id, name }];
    onChange(next, tagged);
    setDismissedAt(query.start);
    setActive(0);
    placeCaret(query.start + inserted.length);
  }

  useImperativeHandle(ref, () => ({
    focus: () => textarea.current?.focus(),
    // The "@" button: starts a tag at the caret.
    startMention: () => {
      const el = textarea.current;
      const at = el && document.activeElement === el ? el.selectionStart : value.length;
      const before = value.slice(0, at);
      const insert = before && !/\s$/.test(before) ? " @" : "@";
      onChange(before + insert + value.slice(at), mentions);
      setDismissedAt(null);
      setFocused(true);
      placeCaret(at + insert.length);
    },
  }));

  return (
    <div className="relative" data-keeps-escape={open || undefined}>
      <textarea
        {...rest}
        ref={textarea}
        value={value}
        className={className}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${listId}-${current}` : undefined}
        onChange={(e) => {
          onChange(e.target.value, mentions);
          setCaret(e.target.selectionStart);
          setActive(0);
          if (dismissedAt !== null && activeQuery(e.target.value, e.target.selectionStart)?.start !== dismissedAt) setDismissedAt(null);
        }}
        onSelect={syncCaret}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        onKeyDown={(e) => {
          if (open) {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const step = e.key === "ArrowDown" ? 1 : -1;
              setActive((current + step + matches.length) % matches.length);
              return;
            }
            if ((e.key === "Enter" && !e.metaKey && !e.ctrlKey) || e.key === "Tab") {
              e.preventDefault();
              pick(matches[current]);
              return;
            }
            if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation(); // close the list, not the editor or the panel
              setDismissedAt(query.start);
              return;
            }
          }
          onKeyDown?.(e);
        }}
      />
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label="People to tag"
          // Keep focus in the textarea while choosing with the mouse.
          onMouseDown={(e) => e.preventDefault()}
          className="anim-page card-shadow absolute top-full left-0 z-20 mt-1 w-72 overflow-hidden rounded-lg border border-grid bg-surface py-1 text-sm shadow-lg"
        >
          {matches.map((p, i) => (
            <li
              key={p.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === current}
              onClick={() => pick(p)}
              onMouseEnter={() => setActive(i)}
              className={cn("flex cursor-pointer items-center gap-2 px-3 py-1.5", i === current && "bg-hover")}
            >
              <Avatar name={p.name ?? p.email} image={p.image} className="size-6 text-[10px]" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{p.name ?? p.email}</span>
                {p.name && <span className="block truncate text-xs text-muted">{p.email}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
