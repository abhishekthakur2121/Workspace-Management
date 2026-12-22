"use server";

// Inbox: marking notifications as read. Each person only touches their own.

import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/server/db";
import { requireUser } from "@/server/auth-guard";

export async function markNotificationsRead(input: { ids: string[] }) {
  const user = await requireUser();
  const { ids } = z.object({ ids: z.array(z.string().min(1)).min(1).max(500) }).parse(input);
  await db.notification.updateMany({ where: { id: { in: ids }, userId: user.id, readAt: null }, data: { readAt: new Date() } });
  refresh();
}

export async function markAllNotificationsRead() {
  const user = await requireUser();
  await db.notification.updateMany({ where: { userId: user.id, readAt: null }, data: { readAt: new Date() } });
  refresh();
}

export async function markNotificationUnread(input: { id: string }) {
  const user = await requireUser();
  const { id } = z.object({ id: z.string().min(1) }).parse(input);
  await db.notification.updateMany({ where: { id, userId: user.id }, data: { readAt: null } });
  refresh();
}
