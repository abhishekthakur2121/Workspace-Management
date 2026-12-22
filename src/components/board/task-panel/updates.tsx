"use client";

import { startTransition, useRef, useState } from "react";
import { AtSign, Loader2, MessageSquare, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { MentionText } from "@/components/mentions/mention-text";
import { MentionTextarea, type MentionTextareaHandle } from "@/components/mentions/mention-textarea";
import { addComment, deleteComment, editComment, type TaskThread, type ThreadComment } from "@/server/actions/comments";
import { fullDate, timeAgo } from "@/lib/time";
import { toEditable, toStored, type Mention } from "@/lib/mentions";
import { cn } from "@/lib/utils";
import { useBoard } from "../board-context";
import { useMentionPeople } from "./people";

// The task's comment thread: post, edit and delete updates. Type @ to tag
// someone; they're told in their inbox.
export function Updates({
  taskId,
  thread,
  setThread,
}: {
  taskId: string;
  thread: TaskThread;
  setThread: React.Dispatch<React.SetStateAction<TaskThread | null>>;
}) {
  const { board, currentUserId } = useBoard();
  const me = board.users.find((u) => u.id === currentUserId);
  const { candidates } = useMentionPeople();
  const [draft, setDraft] = useState("");
  const [mentions, setMentions] = useState<Mention[]>([]);
  const [posting, setPosting] = useState(false);
  const editor = useRef<MentionTextareaHandle>(null);

  function post() {
    const body = toStored(draft, mentions).trim();
    if (!body || posting) return;
    const typed = { draft, mentions };
    setPosting(true);
    const temp: ThreadComment = {
      id: `temp-${crypto.randomUUID()}`,
      body,
      via: null,
      createdAt: new Date().toISOString(),
      editedAt: null,
      author: { id: currentUserId, name: me?.name ?? null, email: me?.email ?? "", image: me?.image ?? null, active: true },
    };
    setThread((t) => t && { ...t, comments: [temp, ...t.comments] });
    setDraft("");
    setMentions([]);
    startTransition(async () => {
      try {
        const saved = await addComment({ taskId, body });
        setThread((t) => t && { ...t, comments: t.comments.map((c) => (c.id === temp.id ? saved : c)) });
      } catch {
        setThread((t) => t && { ...t, comments: t.comments.filter((c) => c.id !== temp.id) });
        setDraft(typed.draft);
        setMentions(typed.mentions);
        toast.error("Couldn't post your update. Please try again.");
      } finally {
        setPosting(false);
        editor.current?.focus();
      }
    });
  }

  return (
    <div className="space-y-4 p-6">
      <div className="card-shadow rounded-xl border border-grid bg-surface transition focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
        <MentionTextarea
          ref={editor}
          value={draft}
          mentions={mentions}
          people={candidates}
          onChange={(value, tagged) => {
            setDraft(value);
            setMentions(tagged);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) post();
          }}
          rows={3}
          maxLength={5000}
          placeholder="Write an update… Type @ to tag someone."
          aria-label="Write an update"
          className="block w-full resize-y rounded-t-xl bg-transparent px-4 pt-3 text-sm outline-none placeholder:text-muted"
        />
        <div className="flex items-center gap-2 px-3 pb-2.5">
          <TagButton onClick={() => editor.current?.startMention()} />
          <span className="flex-1 text-xs text-muted">Ctrl + Enter to post</span>
          <Button size="sm" onClick={post} disabled={!draft.trim() || posting}>
            {posting && <Loader2 className="size-3.5 animate-spin" />} Update
          </Button>
        </div>
      </div>

      {thread.comments.length === 0 ? (
        <div className="grid place-items-center py-10 text-center">
          <MessageSquare className="size-8 text-muted/50" />
          <p className="mt-3 text-sm font-medium">No updates yet</p>
          <p className="mt-1 text-xs text-muted">Share progress, ask a question, or leave a note for the team.</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {thread.comments.map((c) => (
            <CommentItem key={c.id} comment={c} setThread={setThread} />
          ))}
        </ul>
      )}
    </div>
  );
}

function TagButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label="Tag someone"
      title="Tag someone"
      onMouseDown={(e) => e.preventDefault()} // keep the caret where it is
      onClick={onClick}
      className="rounded-md p-1 text-muted transition hover:bg-hover hover:text-foreground"
    >
      <AtSign className="size-4" />
    </button>
  );
}

function CommentItem({ comment, setThread }: { comment: ThreadComment; setThread: React.Dispatch<React.SetStateAction<TaskThread | null>> }) {
  const { currentUserId, isAdmin } = useBoard();
  const { everyone, candidates, nameOf } = useMentionPeople();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [mentions, setMentions] = useState<Mention[]>([]);
  const editor = useRef<MentionTextareaHandle>(null);
  const [confirming, setConfirming] = useState(false);
  // Author is null once that person was permanently deleted.
  const author = comment.author;
  const mine = author?.id === currentUserId;
  const pending = comment.id.startsWith("temp-");
  const name = author ? (author.name ?? author.email) : "Deleted user";

  function startEditing() {
    const e = toEditable(comment.body, nameOf);
    setDraft(e.text);
    setMentions(e.mentions);
    setEditing(true);
    // After the menu closes and hands focus back.
    setTimeout(() => editor.current?.focus(), 0);
  }

  function save() {
    const body = toStored(draft, mentions).trim();
    setEditing(false);
    if (!body || body === comment.body) return;
    setThread((t) => t && { ...t, comments: t.comments.map((c) => (c.id === comment.id ? { ...c, body, editedAt: new Date().toISOString() } : c)) });
    startTransition(async () => {
      try {
        await editComment({ id: comment.id, body });
      } catch {
        toast.error("Couldn't save your edit.");
      }
    });
  }

  function remove() {
    setThread((t) => t && { ...t, comments: t.comments.filter((c) => c.id !== comment.id) });
    startTransition(async () => {
      try {
        await deleteComment({ id: comment.id });
      } catch {
        toast.error("Couldn't delete that update.");
      }
    });
  }

  return (
    <li className={cn("anim-page card-shadow group/comment rounded-xl border border-grid bg-surface p-4", pending && "opacity-70")}>
      <div className="flex items-center gap-2.5">
        <Avatar name={name} image={author?.image} className={cn("size-8 text-xs", !author?.active && "opacity-50 grayscale")} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{name}</p>
          <p className="text-xs text-muted" title={fullDate(comment.createdAt)}>
            {pending ? "Posting…" : timeAgo(comment.createdAt)}
            {comment.via && ` · via ${comment.via}`}
            {comment.editedAt && " · edited"}
          </p>
        </div>
        {!pending && (mine || isAdmin) && (
          <Menu modal={false}>
            <MenuTrigger asChild>
              <button
                aria-label="Update options"
                className="rounded-md p-1 text-muted opacity-0 transition group-hover/comment:opacity-100 hover:bg-hover focus:opacity-100 data-[state=open]:opacity-100"
              >
                <MoreHorizontal className="size-4" />
              </button>
            </MenuTrigger>
            <MenuContent align="end" onCloseAutoFocus={(e) => e.preventDefault()}>
              {mine && (
                <MenuItem icon={<Pencil />} onSelect={startEditing}>
                  Edit update
                </MenuItem>
              )}
              <MenuItem danger icon={<Trash2 />} onSelect={() => setConfirming(true)}>
                Delete update
              </MenuItem>
            </MenuContent>
          </Menu>
        )}
      </div>

      {editing ? (
        <div data-keeps-escape className="mt-3">
          <MentionTextarea
            ref={editor}
            value={draft}
            mentions={mentions}
            people={candidates}
            onChange={(value, tagged) => {
              setDraft(value);
              setMentions(tagged);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save();
              if (e.key === "Escape") {
                e.stopPropagation(); // Esc is this editor's (data-keeps-escape holds off the panel)
                setEditing(false);
              }
            }}
            rows={3}
            maxLength={5000}
            aria-label="Edit update"
            className="block w-full resize-y rounded-lg border border-primary bg-surface px-3 py-2 text-sm outline-none ring-2 ring-primary/15"
          />
          <div className="mt-2 flex items-center gap-2">
            <TagButton onClick={() => editor.current?.startMention()} />
            <span className="flex-1" />
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={save}>
              Save
            </Button>
          </div>
        </div>
      ) : (
        <p className="mt-3 text-sm leading-relaxed break-words whitespace-pre-wrap">
          <MentionText text={comment.body} people={everyone} />
        </p>
      )}

      {confirming && (
        <div className="anim-page mt-3 flex items-center justify-between gap-2 rounded-lg bg-danger/10 px-3 py-2 text-sm">
          <span className="text-danger">Delete this update?</span>
          <span className="flex gap-1.5">
            <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
              Keep
            </Button>
            <Button size="sm" variant="danger" onClick={remove}>
              Delete
            </Button>
          </span>
        </div>
      )}
    </li>
  );
}
