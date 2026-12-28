"use client";

import { startTransition, useRef, useState } from "react";
import { AlignLeft, AtSign, Loader2, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { MentionText } from "@/components/mentions/mention-text";
import { MentionTextarea, type MentionTextareaHandle } from "@/components/mentions/mention-textarea";
import { saveDescription } from "@/server/actions/comments";
import { toEditable, toStored, type Mention } from "@/lib/mentions";
import { fullDate, timeAgo } from "@/lib/time";
import { useMentionPeople } from "./people";

const blank = (t: string | null | undefined) => !t || !t.trim();
const same = (a: string | null | undefined, b: string | null | undefined) => (a ?? "").trimEnd() === (b ?? "").trimEnd();

// The task's description: optional notes on what it's about, what's done and
// what's blocking. Click to edit; it saves when you click away or press
// Ctrl + Enter, and Esc throws the edit away. Each save is kept in Activity.
export function Description({
  taskId,
  description,
  lastEdit,
  onSaved,
}: {
  taskId: string;
  description: string | null;
  lastEdit: { by: string; at: string } | null;
  onSaved: (description: string | null) => void;
}) {
  const { everyone, candidates, nameOf } = useMentionPeople();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [mentions, setMentions] = useState<Mention[]>([]);
  // The description this edit started from; a save is refused if it changed.
  const [base, setBase] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [saving, setSaving] = useState(false);
  const editor = useRef<MentionTextareaHandle>(null);
  // Set at once (state lags a render): a blur that follows Esc or a save must
  // not save again.
  const live = useRef({ open: false, saving: false });

  function startEditing() {
    const e = toEditable(description, nameOf);
    setText(e.text);
    setMentions(e.mentions);
    setBase(description);
    setConflict(false);
    setEditing(true);
    live.current.open = true;
    requestAnimationFrame(() => editor.current?.focus());
  }

  function cancel() {
    live.current.open = false;
    setEditing(false);
    setConflict(false);
  }

  function save() {
    if (!live.current.open || live.current.saving) return;
    const stored = toStored(text, mentions);
    if (same(stored, base) && !conflict) return cancel();
    live.current.saving = true;
    setSaving(true);
    startTransition(async () => {
      try {
        const result = await saveDescription({ taskId, description: blank(stored) ? null : stored, base });
        if (result.ok) {
          live.current.open = false;
          onSaved(result.description);
          setEditing(false);
          setConflict(false);
        } else {
          // Someone else saved meanwhile. Keep this text; a second save replaces theirs.
          setBase(result.current);
          setConflict(true);
          onSaved(result.current);
        }
      } catch {
        toast.error("Couldn't save the description. Your text is still in the editor.");
      } finally {
        live.current.saving = false;
        setSaving(false);
      }
    });
  }

  return (
    <section aria-labelledby={`${taskId}-description`} className="mt-5">
      <div className="mb-1.5 flex items-center gap-2">
        <h2 id={`${taskId}-description`} className="flex items-center gap-1.5 text-xs font-medium text-muted">
          <AlignLeft className="size-3.5" /> Description
        </h2>
        {lastEdit && !editing && (
          <span className="truncate text-xs text-muted/80" title={fullDate(lastEdit.at)}>
            · edited by {lastEdit.by} {timeAgo(lastEdit.at)}
          </span>
        )}
        {!editing && !blank(description) && (
          <button
            onClick={startEditing}
            aria-label="Edit description"
            className="ml-auto rounded-md p-1 text-muted transition hover:bg-hover hover:text-foreground"
          >
            <Pencil className="size-3.5" />
          </button>
        )}
      </div>

      {editing ? (
        <div data-keeps-escape className="card-shadow rounded-xl border border-primary bg-surface ring-2 ring-primary/15">
          <MentionTextarea
            ref={editor}
            value={text}
            mentions={mentions}
            people={candidates}
            onChange={(value, tagged) => {
              setText(value);
              setMentions(tagged);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save();
              if (e.key === "Escape") {
                e.stopPropagation(); // Esc is this editor's (data-keeps-escape holds off the panel)
                cancel();
              }
            }}
            // Clicking away saves, unless there's a clash to settle first.
            onBlur={() => {
              if (!conflict) save();
            }}
            maxLength={20_000}
            rows={5}
            aria-label="Description"
            placeholder="What's this about, what's been done, and is anything blocking it? Type @ to tag someone who can help."
            className="block max-h-[50vh] min-h-28 w-full resize-y rounded-t-xl bg-transparent px-4 pt-3 text-sm leading-relaxed outline-none [field-sizing:content] placeholder:text-muted"
          />
          {conflict && (
            <p role="alert" className="mx-3 mb-2 rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger">
              Someone else changed this description while you were editing. Your text is still here: save again to replace theirs, or cancel
              to keep their version.
            </p>
          )}
          <div className="flex items-center gap-2 px-3 pb-2.5">
            <button
              type="button"
              aria-label="Tag someone"
              title="Tag someone"
              onMouseDown={(e) => e.preventDefault()} // keep the editor focused (no save on blur)
              onClick={() => editor.current?.startMention()}
              className="rounded-md p-1 text-muted transition hover:bg-hover hover:text-foreground"
            >
              <AtSign className="size-4" />
            </button>
            <span className="hidden text-xs text-muted sm:inline">Ctrl + Enter to save · Esc to cancel</span>
            <span className="ml-auto flex gap-2" onMouseDown={(e) => e.preventDefault()}>
              <Button size="sm" variant="ghost" onClick={cancel}>
                Cancel
              </Button>
              <Button size="sm" onClick={save} disabled={saving}>
                {saving && <Loader2 className="size-3.5 animate-spin" />} {conflict ? "Replace theirs" : "Save"}
              </Button>
            </span>
          </div>
        </div>
      ) : blank(description) ? (
        <button
          onClick={startEditing}
          className="block w-full rounded-xl border border-dashed border-border px-4 py-3 text-left text-sm text-muted transition hover:border-primary hover:bg-hover/50 hover:text-foreground"
        >
          Add a description: what it&apos;s about, what&apos;s done, what&apos;s blocking. Type @ to tag someone.
        </button>
      ) : (
        <div
          onClick={(e) => {
            // Click the text to edit it, but not when following a link or selecting text.
            if ((e.target as HTMLElement).closest("a") || window.getSelection()?.toString()) return;
            startEditing();
          }}
          className="cursor-text rounded-xl border border-transparent px-4 py-3 text-sm leading-relaxed break-words whitespace-pre-wrap transition hover:border-grid hover:bg-surface"
        >
          <MentionText text={description!} people={everyone} />
        </div>
      )}
    </section>
  );
}
