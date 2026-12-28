import type { Metadata } from "next";
import { requireUser } from "@/server/auth-guard";
import { getInbox } from "@/server/queries/notifications";
import { PageHeader } from "@/components/page-header";
import { InboxList } from "@/components/inbox/inbox-list";

export const metadata: Metadata = { title: "Inbox" };

export default async function InboxPage() {
  const user = await requireUser();
  const items = await getInbox(user);

  return (
    <>
      <PageHeader title="Inbox" subtitle="Where someone tagged you with @, in a task's description or an update." />
      <InboxList items={items} />
    </>
  );
}
