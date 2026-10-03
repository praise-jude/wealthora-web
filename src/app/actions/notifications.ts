"use server";

import { revalidatePath } from "next/cache";
import { list, nowIso, op, Q, transact } from "@/server/appwrite";
import { requireUser } from "@/server/auth";

export async function markAllNotificationsRead() {
  const user = await requireUser();
  const { rows } = await list("notifications", [Q.equal("user_id", user.id), Q.isNull("read_at"), Q.limit(100), Q.select([])]);
  const now = nowIso();
  await transact(rows.map((r) => op.update("notifications", r.$id, { read_at: now })));
  revalidatePath("/dashboard", "layout");
}
