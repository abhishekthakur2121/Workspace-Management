"use client";

import { startTransition, useOptimistic } from "react";
import Link from "next/link";
import { AtSign, CheckCheck, Circle, CircleDot, CornerDownRight } from "lucide-react";
import { toast } from "sonner";
import { Avatar, WorkspaceIcon } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { markAllNotificationsRead, markNotificationsRead, markNotificationUnread } from "@/server/actions/notifications";
import type { InboxItem } from "@/server/queries/notifications";
import { usePersistentState } from "@/lib/use-persistent-state";
import { fullDate, timeAgo } from "@/lib/time";
import { cn } from "@/lib/utils";

// Places where someone tagged you. Opening one opens the task, which marks
// everything about that task as read.
export function InboxList({ items }: { items: InboxItem[] }) {
  const [unreadOnly, setUnreadOnly] = usePersistentState("wm:inboxUnreadOnly", false);
  const [shown, setRead] = useOptimistic(items, (state, change: { ids: string[] | "all"; read: boolean }) =>
    state.map((n) => (change.ids === "all" || change.ids.includes(n.id) ? { ...n, read: change.read } : n)),
  );
  const unread = shown.filter((n) => !n.read).length;
  const visible = unreadOnly ? shown.filter((n) => !n.read) : shown;

  function mark(ids: string[] | "all", read: boolean) {
    startTransition(async () => {
      setRead({ ids, read });
      try {
        if (ids === "all") await markAllNotificationsRead();
        else if (read) await markNotificationsRead({ ids });
        else await markNotificationUnread({ id: ids[0] });
      } catch {
        toast.error("Couldn't update your inbox. Please try again.");
      }
    });
  }

  return (
    <div className="space-y-4 p-6">
      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-muted select-none">
          <input type="checkbox" checked={unreadOnly} onChange={(e) => setUnreadOnly(e.target.checked)} className="size-4 accent-primary" />
          Unread only
        </label>
        <span className="flex-1" />
        <Button size="sm" variant="secondary" onClick={() => mark("all", true)} disabled={!unread}>
          <CheckCheck className="size-4" /> Mark all as read
        </Button>
      </div>

      {visible.length === 0 ? (
        <div className="card-shadow grid place-items-center rounded-xl border border-grid bg-surface px-6 py-14 text-center">
          <AtSign className="size-8 text-primary" />
          <p className="mt-3 font-medium">{unreadOnly && shown.length ? "You're all caught up" : "Nothing here yet"}</p>
          <p className="mt-1 max-w-sm text-sm text-muted">
            When someone tags you with @ in a task&apos;s description or an update, it shows up here.
          </p>
        </div>
      ) : (
        <ul className="card-shadow divide-y divide-grid overflow-clip rounded-xl border border-grid bg-surface">
          {visible.map((n) => (
            <Item key={n.id} n={n} onRead={(read) => mark([n.id], read)} />
          ))}
        </ul>
      )}
    </div>
  );
}

function Item({ n, onRead }: { n: InboxItem; onRead: (read: boolean) => void }) {
  const actor = n.actor?.name ?? "Deleted user";
  return (
    <li className={cn("group/item relative flex gap-3 px-4 py-3 transition-colors hover:bg-background/60", !n.read && "bg-selected/30")}>
      <span
        aria-hidden
        className={cn("absolute top-1/2 left-1.5 size-1.5 -translate-y-1/2 rounded-full bg-primary", n.read && "invisible")}
      />
      <Avatar
        name={actor}
        image={n.actor?.image}
        className={cn("mt-0.5 size-8 shrink-0 text-xs", !n.actor?.active && "opacity-50 grayscale")}
      />
      <div className="min-w-0 flex-1">
        <p className="text-sm">
          <span className="font-semibold">{actor}</span>{" "}
          <span className="text-muted">tagged you in {n.in === "description" ? "the description of" : "an update on"}</span>{" "}
          <Link
            href={`/b/${n.board.id}?task=${n.task.id}`}
            className={cn("font-medium hover:text-primary hover:underline", "after:absolute after:inset-0")}
          >
            {n.task.name}
            <span className="sr-only">{n.read ? "" : " (unread)"}</span>
          </Link>
        </p>
        {n.snippet && <p className="mt-1 line-clamp-2 text-sm text-muted">{n.snippet}</p>}
        <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5">
            <WorkspaceIcon name={n.board.workspace.name} color={n.board.workspace.color} className="size-4 text-[9px]" />
            {n.board.name}
          </span>
          {n.task.parentName && (
            <span className="inline-flex items-center gap-1">
              <CornerDownRight className="size-3" /> Subtask of {n.task.parentName}
            </span>
          )}
          <span title={fullDate(n.createdAt)}>· {timeAgo(n.createdAt)}</span>
        </p>
      </div>
      <button
        onClick={() => onRead(!n.read)}
        aria-label={n.read ? "Mark as unread" : "Mark as read"}
        title={n.read ? "Mark as unread" : "Mark as read"}
        className="relative z-10 self-start rounded-md p-1.5 text-muted opacity-0 transition group-hover/item:opacity-100 hover:bg-hover hover:text-foreground focus:opacity-100"
      >
        {n.read ? <Circle className="size-4" /> : <CircleDot className="size-4 text-primary" />}
      </button>
    </li>
  );
}
