"use server";

// Task panel: the description, the "Updates" thread (comments) and the
// change history.

import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/server/db";
import { requireUser } from "@/server/auth-guard";
import { assertCanSeeTasks } from "@/server/access";
import { addCommentAs, commentAuthor as author, deleteCommentAs, editCommentAs } from "@/server/tasks/comments";
import { setDescriptionAs } from "@/server/tasks/description";
import type { Prisma } from "@/generated/prisma/client";

const id = z.string().min(1);

export async function loadTaskThread(input: { taskId: string }) {
  const user = await requireUser();
  const { taskId } = z.object({ taskId: id }).parse(input);
  await assertCanSeeTasks(user, [taskId]);
  const [task, comments, activity, seen] = await Promise.all([
    db.task.findUniqueOrThrow({ where: { id: taskId }, select: { description: true } }),
    db.comment.findMany({
      where: { taskId, deletedAt: null },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: { id: true, body: true, via: true, createdAt: true, editedAt: true, author },
    }),
    db.activity.findMany({
      where: { taskId },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: { id: true, action: true, field: true, oldValue: true, newValue: true, via: true, createdAt: true, actor: author },
    }),
    // Opening a task reads the notifications about it.
    db.notification.updateMany({ where: { userId: user.id, taskId, readAt: null }, data: { readAt: new Date() } }),
  ]);
  // Only then does the inbox count in the sidebar need redrawing.
  if (seen.count) refresh();
  return {
    description: task.description,
    comments: comments.map((c) => ({ ...c, createdAt: c.createdAt.toISOString(), editedAt: c.editedAt?.toISOString() ?? null })),
    activity: activity.map((a) => ({
      ...a,
      oldValue: a.oldValue as Prisma.JsonValue,
      newValue: a.newValue as Prisma.JsonValue,
      createdAt: a.createdAt.toISOString(),
    })),
  };
}

export type TaskThread = Awaited<ReturnType<typeof loadTaskThread>>;
export type ThreadComment = TaskThread["comments"][number];
export type ThreadActivity = TaskThread["activity"][number];

export async function addComment(input: { taskId: string; body: string }) {
  const user = await requireUser();
  const comment = await addCommentAs(user, input);
  refresh();
  return { ...comment, createdAt: comment.createdAt.toISOString(), editedAt: null };
}

// Authors edit their own updates; admins may also remove anyone's. Both are
// logged with the text, see src/server/tasks/comments.ts.
export async function editComment(input: { id: string; body: string }) {
  const user = await requireUser();
  await editCommentAs(user, input);
  refresh();
}

export async function deleteComment(input: { id: string }) {
  const user = await requireUser();
  await deleteCommentAs(user, input);
  refresh();
}

// Saves the description unless someone else changed it since `base`; then
// returns theirs (ok: false) and the editor keeps what this person wrote.
export async function saveDescription(input: { taskId: string; description: string | null; base: string | null }) {
  const user = await requireUser();
  const result = await setDescriptionAs(user, input);
  if (result.ok) refresh();
  return result;
}
