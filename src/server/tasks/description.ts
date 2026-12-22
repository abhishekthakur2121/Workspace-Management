import "server-only";
import { z } from "zod";
import { db } from "@/server/db";
import { assertCanSeeTasks, type Actor } from "@/server/access";
import { mentionRows, newlyMentioned } from "./mentions";

// A task's description: optional notes on what it's about, what's done and
// what's blocking, for tasks and subtasks alike. Anyone who can see the board
// can edit it. Every save is logged with the full text before and after, so
// the history holds every version. People newly tagged are told.

export const descriptionText = z.string().max(20_000);

// Empty (or only blank lines) means "no description".
const normalise = (text: string | null | undefined) => {
  const t = (text ?? "").replace(/\s+$/, "").replace(/^(\s*\n)+/, "");
  return t.trim() ? t : null;
};

export type DescriptionResult = { ok: true; description: string | null } | { ok: false; current: string | null };

// `base` is the description the editor started from. When it's given and the
// stored one has changed since (someone else saved meanwhile), nothing is
// saved and the current text comes back, so nobody's words are silently
// overwritten. Connected apps don't send one.
export async function setDescriptionAs(
  user: Actor,
  input: { taskId: string; description: string | null; base?: string | null },
  via?: string,
): Promise<DescriptionResult> {
  const data = z
    .object({ taskId: z.string().min(1), description: descriptionText.nullable(), base: descriptionText.nullable().optional() })
    .parse(input);
  await assertCanSeeTasks(user, [data.taskId]);
  const next = normalise(data.description);

  const task = await db.task.findFirstOrThrow({
    where: { id: data.taskId, deletedAt: null },
    select: { boardId: true, description: true },
  });
  if (data.base !== undefined && normalise(data.base) !== task.description) return { ok: false, current: task.description };
  if (next === task.description) return { ok: true, description: next };

  const at = { taskId: data.taskId, boardId: task.boardId, actorId: user.id, via };
  const tagged = mentionRows(await newlyMentioned(task.boardId, next, task.description, user.id), at);

  // Saved only if the description is still the one read above; otherwise
  // someone saved in between and the save is refused, as above.
  const saved = await db.$transaction(async (tx) => {
    const { count } = await tx.task.updateMany({
      where: { id: data.taskId, deletedAt: null, description: task.description },
      data: { description: next, updatedAt: new Date() },
    });
    if (!count) return false;
    await tx.activity.create({
      data: {
        taskId: data.taskId,
        boardId: task.boardId,
        actorId: user.id,
        action: "updated",
        field: "description",
        oldValue: task.description ?? undefined,
        newValue: next ?? undefined,
        via: via ?? null,
      },
    });
    if (tagged.notifications.length) {
      await tx.notification.createMany({ data: tagged.notifications });
      await tx.activity.createMany({ data: tagged.activity });
    }
    return true;
  });
  if (!saved) {
    const current = await db.task.findUnique({ where: { id: data.taskId }, select: { description: true } });
    return { ok: false, current: current?.description ?? null };
  }
  return { ok: true, description: next };
}
