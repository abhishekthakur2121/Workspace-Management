import "server-only";
import { db } from "@/server/db";
import { visibleBoardWhere, type Actor } from "@/server/access";
import { plainText } from "@/lib/mentions";
import type { Prisma } from "@/generated/prisma/client";

// The inbox: places where someone tagged this person. Only notifications
// about live tasks they can still see, and updates that weren't deleted.
function visibleWhere(user: Actor): Prisma.NotificationWhereInput {
  return {
    userId: user.id,
    task: {
      deletedAt: null,
      group: { deletedAt: null },
      OR: [{ parentId: null }, { parent: { deletedAt: null } }],
      board: { deletedAt: null, workspace: { deletedAt: null }, ...visibleBoardWhere(user) },
    },
    OR: [{ commentId: null }, { comment: { deletedAt: null } }],
  };
}

export async function countUnreadNotifications(user: Actor) {
  return db.notification.count({ where: { ...visibleWhere(user), readAt: null } });
}

const SNIPPET = 240;

export async function getInbox(user: Actor, take = 100) {
  const rows = await db.notification.findMany({
    where: visibleWhere(user),
    orderBy: { createdAt: "desc" },
    take,
    select: {
      id: true,
      kind: true,
      createdAt: true,
      readAt: true,
      actor: { select: { name: true, email: true, image: true, active: true } },
      comment: { select: { body: true } },
      task: {
        select: {
          id: true,
          name: true,
          description: true,
          parent: { select: { name: true } },
          board: { select: { id: true, name: true, workspace: { select: { name: true, color: true } } } },
        },
      },
    },
  });
  return rows.map((n) => {
    // What they were tagged in, as it reads now, with tags written as @Name.
    const source = n.comment ? n.comment.body : (n.task.description ?? "");
    const text = plainText(source).replace(/\s+/g, " ").trim();
    return {
      id: n.id,
      kind: n.kind,
      in: n.comment ? ("update" as const) : ("description" as const),
      createdAt: n.createdAt.toISOString(),
      read: !!n.readAt,
      actor: n.actor ? { name: n.actor.name ?? n.actor.email, image: n.actor.image, active: n.actor.active } : null,
      snippet: text.length > SNIPPET ? `${text.slice(0, SNIPPET - 1)}…` : text,
      task: { id: n.task.id, name: n.task.name, parentName: n.task.parent?.name ?? null },
      board: { id: n.task.board.id, name: n.task.board.name, workspace: n.task.board.workspace },
    };
  });
}

export type InboxItem = Awaited<ReturnType<typeof getInbox>>[number];
