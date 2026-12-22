"use client";

import { useState } from "react";
import { ArrowRight, ChevronRight } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { formatDue } from "@/lib/dates";
import { fullDate, timeAgo } from "@/lib/time";
import { cn } from "@/lib/utils";
import type { ThreadActivity } from "@/server/actions/comments";
import { MentionText } from "@/components/mentions/mention-text";
import { PRIORITIES } from "../model";
import { useMentionPeople } from "./people";

// The task's change history, rendered from the snapshots in the Activity table.
// Text changes (the description, updates) keep the full before and after, shown
// on request.
export function ActivityLog({ items }: { items: ThreadActivity[] }) {
  if (!items.length) {
    return <p className="p-10 text-center text-sm text-muted">No changes recorded yet.</p>;
  }
  return (
    <ol className="relative space-y-1 p-6 before:absolute before:top-8 before:bottom-8 before:left-[39px] before:w-px before:bg-grid">
      {items.map((a) => {
        // Actor is null once that person was permanently deleted.
        const name = a.actor ? (a.actor.name ?? a.actor.email) : "Deleted user";
        return (
          <li key={a.id} className="relative flex gap-3 py-2">
            <Avatar name={name} image={a.actor?.image} className={cn("relative size-8 shrink-0 text-xs ring-4 ring-background", !a.actor && "opacity-50 grayscale")} />
            <div className="min-w-0 flex-1 pt-1 text-sm">
              <span className="font-semibold">{name}</span> <Describe a={a} />
              <p className="mt-0.5 text-xs text-muted" title={fullDate(a.createdAt)}>
                {timeAgo(a.createdAt)}
                {a.via && ` · via ${a.via}`}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

const FIELD_LABELS: Record<string, string> = {
  name: "Name",
  status: "Status",
  accountable: "Accountable",
  responsible: "Responsible",
  dueDate: "Due date",
  priority: "Priority",
  tags: "Tags",
  group: "Group",
  description: "Description",
};

// Logged text: a description is stored as the text itself, an update as
// { commentId, body, author? }.
const textOf = (v: unknown): string | null =>
  typeof v === "string" ? v : v && typeof v === "object" && "body" in v && typeof v.body === "string" ? v.body : null;

function Describe({ a }: { a: ThreadActivity }) {
  if (a.field === "description") {
    const before = textOf(a.oldValue);
    const after = textOf(a.newValue);
    return (
      <>
        <span className="text-muted">{!before ? "added a description" : !after ? "removed the description" : "edited the description"}</span>
        <TextChange before={before} after={after} />
      </>
    );
  }
  switch (a.action) {
    case "commented":
      return (
        <>
          <span className="text-muted">posted an update</span>
          <Quote text={textOf(a.newValue)} />
        </>
      );
    case "comment_edited":
      return (
        <>
          <span className="text-muted">edited an update</span>
          <TextChange before={textOf(a.oldValue)} after={textOf(a.newValue)} />
        </>
      );
    case "comment_deleted": {
      const author = a.oldValue && typeof a.oldValue === "object" && "author" in a.oldValue ? String(a.oldValue.author) : null;
      const theirs = author && author !== (a.actor?.name ?? a.actor?.email);
      return (
        <>
          <span className="text-muted">deleted an update{theirs ? ` by ${author}` : ""}</span>
          <TextChange before={textOf(a.oldValue)} after={null} label="Show deleted text" beforeTitle="Deleted text" />
        </>
      );
    }
    case "mentioned": {
      const v = (a.newValue ?? {}) as { people?: string[]; in?: string };
      return (
        <span className="text-muted">
          tagged <span className="font-medium text-foreground">{(v.people ?? []).join(", ")}</span> in{" "}
          {v.in === "description" ? "the description" : "an update"}
        </span>
      );
    }
    case "created":
      return <span className="text-muted">created this task</span>;
    case "deleted":
      return <span className="text-muted">deleted this task</span>;
    case "restored":
      return <span className="text-muted">restored this task</span>;
    case "moved":
      return (
        <span className="text-muted">
          moved it <Change field="group" from={a.oldValue} to={a.newValue} />
        </span>
      );
    default:
      return (
        <span className="text-muted">
          changed <span className="font-medium text-foreground">{FIELD_LABELS[a.field ?? ""] ?? a.field}</span>{" "}
          <Change field={a.field ?? ""} from={a.oldValue} to={a.newValue} />
        </span>
      );
  }
}

function Change({ field, from, to }: { field: string; from: unknown; to: unknown }) {
  return (
    <span className="mt-1 inline-flex flex-wrap items-center gap-1.5 align-middle">
      <Value field={field} value={from} faded />
      <ArrowRight className="size-3.5 text-muted" />
      <Value field={field} value={to} />
    </span>
  );
}

// Renders a logged value the way it looks on the board.
function Value({ field, value, faded }: { field: string; value: unknown; faded?: boolean }) {
  const empty = <span className="rounded-md border border-dashed border-border px-1.5 py-0.5 text-xs text-muted">none</span>;
  if (value === null || value === undefined || (Array.isArray(value) && value.length === 0)) return empty;

  const chip = (text: string, color?: string) => (
    <span
      className={cn(
        "inline-block max-w-56 truncate rounded-full px-2.5 py-0.5 text-xs align-middle",
        color ? "neon-pill" : "bg-hover font-medium text-foreground",
        faded && "opacity-60",
      )}
      style={color ? ({ "--c": color } as React.CSSProperties) : undefined}
    >
      {text}
    </span>
  );

  if ((field === "status" || field === "group") && typeof value === "object" && value && "name" in value) {
    const v = value as { name: string; color?: string };
    return chip(v.name, field === "status" ? v.color : undefined);
  }
  if (field === "priority" && typeof value === "string") {
    const p = PRIORITIES.find((x) => x.value === value);
    return chip(p?.label ?? value, p?.color);
  }
  if (field === "dueDate" && typeof value === "string") return chip(formatDue(value));
  if (field === "accountable" && typeof value === "object" && value && "name" in value) return chip((value as { name: string }).name);
  if (Array.isArray(value)) return chip(value.map((v) => (field === "tags" ? `#${v}` : v)).join(", "));
  return chip(String(value));
}

// A short, muted quote of logged text.
function Quote({ text }: { text: string | null }) {
  const { everyone } = useMentionPeople();
  if (!text) return null;
  return (
    <p className="mt-1 line-clamp-3 border-l-2 border-grid pl-2.5 text-xs leading-relaxed break-words whitespace-pre-wrap text-muted">
      <MentionText text={text} people={everyone} />
    </p>
  );
}

// Before and after of a text change, hidden until asked for.
function TextChange({
  before,
  after,
  label = "Show changes",
  beforeTitle = "Before",
}: {
  before: string | null;
  after: string | null;
  label?: string;
  beforeTitle?: string;
}) {
  const { everyone } = useMentionPeople();
  const [open, setOpen] = useState(false);
  const block = (title: string, text: string | null, faded?: boolean) => (
    <div>
      <p className="mb-1 text-[11px] font-medium tracking-wide text-muted uppercase">{title}</p>
      <div
        className={cn(
          "max-h-60 overflow-y-auto rounded-lg border border-grid bg-surface px-3 py-2 text-xs leading-relaxed break-words whitespace-pre-wrap",
          faded && "text-muted",
        )}
      >
        {text ? <MentionText text={text} people={everyone} /> : <span className="text-muted italic">empty</span>}
      </div>
    </div>
  );
  return (
    <div className="mt-1">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="inline-flex items-center gap-0.5 text-xs font-medium text-primary hover:underline"
      >
        <ChevronRight className={cn("size-3.5 transition-transform", open && "rotate-90")} />
        {open ? "Hide" : label}
      </button>
      {open && (
        <div className="anim-page mt-2 space-y-2">
          {before !== null && block(beforeTitle, before, true)}
          {after !== null && block(before !== null ? "After" : "Text", after)}
          {before === null && after === null && <p className="text-xs text-muted">No text was recorded.</p>}
        </div>
      )}
    </div>
  );
}
