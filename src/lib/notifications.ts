import { getSupabaseClient } from "@/lib/supabase";

export type NotificationHref =
  | "/notifications"
  | "/timetable"
  | "/analytics/goals"
  | "/analytics/finance"
  | "/analytics/projects"
  | "/analytics/invoices"
  | "/analytics/receipts"
  | "/website/proposals"
  | "/website/inquiries"
  | "/website/services";

export type SiteNotification = {
  id: string;
  source_table: string;
  source_id: string;
  event_type: string;
  title: string;
  message: string | null;
  href: NotificationHref | null;
  created_at: string;
};

const notificationHrefs = new Set<string>([
  "/notifications",
  "/timetable",
  "/analytics/goals",
  "/analytics/finance",
  "/analytics/projects",
  "/analytics/invoices",
  "/analytics/receipts",
  "/website/proposals",
  "/website/inquiries",
  "/website/services",
]);

function isNotificationHref(value: unknown): value is NotificationHref {
  return typeof value === "string" && notificationHrefs.has(value);
}

export async function getNotifications(userId: string, offset: number, pageSize: number) {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase is not configured.");

  const result = await supabase
    .from("cms_notifications")
    .select("id,source_table,source_id,event_type,title,message,href,created_at")
    .order("created_at", { ascending: false })
    .range(offset, offset + pageSize - 1);
  if (result.error) throw new Error(result.error.message);

  const rows = result.data ?? [];
  const ids = rows.map((row) => row.id);
  let readIds: string[] = [];
  if (ids.length) {
    const reads = await supabase
      .from("cms_notification_reads")
      .select("notification_id")
      .eq("user_id", userId)
      .in("notification_id", ids);
    if (reads.error) throw new Error(reads.error.message);
    readIds = (reads.data ?? []).map((row) => row.notification_id);
  }

  return {
    notifications: rows.map((row) => ({
      ...row,
      href: isNotificationHref(row.href) ? row.href : null,
    })) as SiteNotification[],
    readIds,
  };
}

export async function markNotificationsRead(userId: string, notificationIds: string[]) {
  if (!notificationIds.length) return;
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase is not configured.");

  const result = await supabase.from("cms_notification_reads").upsert(
    notificationIds.map((notificationId) => ({
      notification_id: notificationId,
      user_id: userId,
    })),
    { onConflict: "notification_id,user_id", ignoreDuplicates: true },
  );
  if (result.error) throw new Error(result.error.message);
}
