import "server-only";
import { db } from "@/server/db";
import { boardAudience } from "@/server/access";
import { mentionedIds } from "@/lib/mentions";
import type { Prisma } from "@/generated/prisma/client";

// Who to tell when a description or an update is saved: people tagged in the
// new text but not in the old one (so an edit doesn't tell them twice), who
// can see the board, other than the person writing. Anyone else tagged stays
// in the text as a name only.
export async function newlyMentioned(boardId: string, text: string | null, before: string | null, actorId: string) {
  const had = new Set(mentionedIds(before));
  const ids = mentionedIds(text).filter((id) => !had.has(id) && id !== actorId);
  if (!ids.length) return [];
  const audience = new Set(await boardAudience(boardId));
  const people = await db.user.findMany({
    where: { id: { in: ids.filter((id) => audience.has(id)) }, active: true },
    select: { id: true, name: true, email: true },
  });
  return ids.flatMap((id) => {
    const p = people.find((u) => u.id === id);
    return p ? [{ id: p.id, name: p.name ?? p.email }] : [];
  });
}

// The rows that tell them, plus one history entry naming who was tagged.
// Plain data, so both batched and interactive transactions can write them.
export function mentionRows(
  people: { id: string; name: string }[],
  at: { taskId: string; boardId: string; actorId: string; commentId?: string; via?: string | null },
): { notifications: Prisma.NotificationCreateManyInput[]; activity: Prisma.ActivityCreateManyInput[] } {
  if (!people.length) return { notifications: [], activity: [] };
  return {
    notifications: people.map((p) => ({
      userId: p.id,
      actorId: at.actorId,
      kind: "mention",
      taskId: at.taskId,
      commentId: at.commentId ?? null,
    })),
    activity: [
      {
        taskId: at.taskId,
        boardId: at.boardId,
        actorId: at.actorId,
        action: "mentioned",
        newValue: { people: people.map((p) => p.name), in: at.commentId ? "update" : "description", commentId: at.commentId ?? null },
        via: at.via ?? null,
      },
    ],
  };
}
