import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db } from "@/server/db";
import { assertCanSeeTasks, isAppAdmin, type Actor } from "@/server/access";
import { mentionRows, newlyMentioned } from "./mentions";

// Posting, editing and deleting updates on a task as a given person, from the
// task panel or a connected app (`via`, its name, shown next to the update).
// Each one is logged in the task history with the full text (before and after
// for an edit), so the history keeps every version even after an update is
// changed or deleted. People tagged in an update are told (see mentions.ts).

export const commentBody = z.string().trim().min(1, "Write something first").max(5000);
export const commentAuthor = { select: { id: true, name: true, email: true, image: true, active: true } } as const;
const commentSelect = { id: true, body: true, via: true, createdAt: true, editedAt: true, author: commentAuthor } as const;

// Bumping the task's updatedAt lets other open boards notice the new count.
export const touchTask = (taskId: string) => db.task.update({ where: { id: taskId }, data: { updatedAt: new Date() } });

export async function addCommentAs(user: Actor, input: { taskId: string; body: string }, via?: string) {
  const data = z.object({ taskId: z.string().min(1), body: commentBody }).parse(input);
  await assertCanSeeTasks(user, [data.taskId]);
  const task = await db.task.findFirstOrThrow({ where: { id: data.taskId, deletedAt: null }, select: { boardId: true } });
  const commentId = randomUUID();
  const at = { taskId: data.taskId, boardId: task.boardId, actorId: user.id, commentId, via };
  const tagged = mentionRows(await newlyMentioned(task.boardId, data.body, null, user.id), at);

  const [comment] = await db.$transaction([
    db.comment.create({ data: { id: commentId, taskId: data.taskId, authorId: user.id, body: data.body, via }, select: commentSelect }),
    db.activity.create({
      data: {
        taskId: data.taskId,
        boardId: task.boardId,
        actorId: user.id,
        action: "commented",
        newValue: { commentId, body: data.body },
        via: via ?? null,
      },
    }),
    db.notification.createMany({ data: tagged.notifications }),
    db.activity.createMany({ data: tagged.activity }),
    touchTask(data.taskId),
  ]);
  return comment;
}

// Authors edit their own updates; app admins may also delete anyone's.
async function findComment(user: Actor, commentId: string, allowAdmin: boolean) {
  const comment = await db.comment.findFirstOrThrow({
    where: { id: commentId, deletedAt: null, task: { deletedAt: null } },
    select: {
      id: true,
      authorId: true,
      taskId: true,
      body: true,
      task: { select: { boardId: true } },
      author: { select: { name: true, email: true } },
    },
  });
  await assertCanSeeTasks(user, [comment.taskId]);
  const allowed = comment.authorId === user.id || (allowAdmin && isAppAdmin(user));
  if (!allowed) throw new Error("Not allowed");
  return comment;
}

export async function editCommentAs(user: Actor, input: { id: string; body: string }, via?: string) {
  const data = z.object({ id: z.string().min(1), body: commentBody }).parse(input);
  const comment = await findComment(user, data.id, false);
  if (comment.body === data.body) return;
  const boardId = comment.task.boardId;
  const at = { taskId: comment.taskId, boardId, actorId: user.id, commentId: comment.id, via };
  const tagged = mentionRows(await newlyMentioned(boardId, data.body, comment.body, user.id), at);

  await db.$transaction([
    db.comment.update({ where: { id: comment.id }, data: { body: data.body, editedAt: new Date() } }),
    db.activity.create({
      data: {
        taskId: comment.taskId,
        boardId,
        actorId: user.id,
        action: "comment_edited",
        oldValue: { commentId: comment.id, body: comment.body },
        newValue: { commentId: comment.id, body: data.body },
        via: via ?? null,
      },
    }),
    db.notification.createMany({ data: tagged.notifications }),
    db.activity.createMany({ data: tagged.activity }),
    touchTask(comment.taskId),
  ]);
}

export async function deleteCommentAs(user: Actor, input: { id: string }, via?: string) {
  const data = z.object({ id: z.string().min(1) }).parse(input);
  const comment = await findComment(user, data.id, true);
  const author = comment.author ? (comment.author.name ?? comment.author.email) : "Deleted user";
  await db.$transaction([
    db.comment.update({ where: { id: comment.id }, data: { deletedAt: new Date() } }),
    db.activity.create({
      data: {
        taskId: comment.taskId,
        boardId: comment.task.boardId,
        actorId: user.id,
        action: "comment_deleted",
        oldValue: { commentId: comment.id, body: comment.body, author },
        via: via ?? null,
      },
    }),
    touchTask(comment.taskId),
  ]);
}
