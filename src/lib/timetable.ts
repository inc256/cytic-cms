import { getSupabaseClient } from "@/lib/supabase";
import type { CmsRole } from "@/lib/cms-access";

export const TIMETABLE_TIME_ZONE = "Africa/Kampala";

export type TimetableEvent = {
  id: string;
  title: string;
  description: string | null;
  activity_date: string;
  is_pinned: boolean;
  audience_roles: CmsRole[];
  is_completed: boolean;
  created_at: string;
  reminder_sent_at: string | null;
};

type MutationResponse = { error: { message: string } | null };
type MutationFilter = PromiseLike<MutationResponse> & {
  eq(column: string, value: string): MutationFilter;
};
type MutationTable = {
  insert(values: Record<string, unknown>): PromiseLike<MutationResponse>;
  upsert(
    values: Record<string, unknown>,
    options: { onConflict: string },
  ): PromiseLike<MutationResponse>;
  update(values: Record<string, unknown>): MutationFilter;
  delete(): MutationFilter;
};

export function getTimetableToday(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: TIMETABLE_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const getPart = (type: "year" | "month" | "day") => {
    const value = parts.find((part) => part.type === type)?.value;
    if (!value) throw new Error(`Could not determine ${type} in ${TIMETABLE_TIME_ZONE}.`);
    return value;
  };
  return `${getPart("year")}-${getPart("month")}-${getPart("day")}`;
}

export function isTimetableEventPast(activityDate: string, today = getTimetableToday()): boolean {
  return activityDate < today;
}

export function fromVapidBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const paddingStart = value.indexOf("=");
  const encoded = paddingStart === -1 ? value : value.slice(0, paddingStart);
  const padding = paddingStart === -1 ? "" : value.slice(paddingStart);
  const validCharacters = /^[A-Za-z0-9+/_-]+$/.test(encoded);
  const validPadding = /^={1,2}$/.test(padding) && value.length % 4 === 0;
  if (
    !encoded ||
    !validCharacters ||
    (padding && !validPadding) ||
    encoded.length % 4 === 1 ||
    (padding.length === 1 && encoded.length % 4 !== 3) ||
    (padding.length === 2 && encoded.length % 4 !== 2)
  ) {
    throw new Error("The web-push public key is malformed. Configure a valid base64url VAPID key.");
  }
  const normalized = encoded.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const decoded = atob(padded);
  const bytes = new Uint8Array(decoded.length);
  for (let index = 0; index < decoded.length; index += 1) {
    bytes[index] = decoded.charCodeAt(index);
  }
  return bytes;
}

export async function fetchTimetableEvents(
  fromDate: string | null = getTimetableToday(),
): Promise<TimetableEvent[]> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase is not configured.");
  let query = supabase
    .from("cms_timetable_events")
    .select(
      "id,title,description,activity_date,is_pinned,audience_roles,is_completed,created_at,reminder_sent_at",
    );
  if (fromDate) query = query.gte("activity_date", fromDate);
  const { data, error } = await query.order("activity_date").order("created_at");
  if (error) throw new Error(error.message);
  return (data ?? []) as TimetableEvent[];
}

export async function createTimetableEvent(input: {
  title: string;
  description: string;
  activityDate: string;
  createdBy: string;
  isPinned: boolean;
  audienceRoles: CmsRole[];
}): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase is not configured.");
  const table = supabase.from("cms_timetable_events") as unknown as MutationTable;
  const { error } = await table.insert({
    title: input.title.trim(),
    description: input.description.trim() || null,
    activity_date: input.activityDate,
    created_by: input.createdBy,
    is_pinned: input.isPinned,
    audience_roles: input.audienceRoles,
  });
  if (error) throw new Error(error.message);
}

export async function updateTimetableEvent(
  id: string,
  input: {
    title: string;
    description: string;
    activityDate: string;
    isPinned: boolean;
    audienceRoles: CmsRole[];
  },
): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase is not configured.");
  const table = supabase.from("cms_timetable_events") as unknown as MutationTable;
  const { error } = await table
    .update({
      title: input.title.trim(),
      description: input.description.trim() || null,
      activity_date: input.activityDate,
      is_pinned: input.isPinned,
      audience_roles: input.audienceRoles,
    })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export async function setTimetableEventPinned(id: string, isPinned: boolean): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase is not configured.");
  const table = supabase.from("cms_timetable_events") as unknown as MutationTable;
  const { error } = await table.update({ is_pinned: isPinned }).eq("id", id);
  if (error) throw new Error(error.message);
}

export async function setTimetableEventCompleted(id: string, isCompleted: boolean): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase is not configured.");
  const table = supabase.from("cms_timetable_events") as unknown as MutationTable;
  const { error } = await table.update({ is_completed: isCompleted }).eq("id", id);
  if (error) throw new Error(error.message);
}

export async function deleteTimetableEvent(id: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase is not configured.");
  const table = supabase.from("cms_timetable_events") as unknown as MutationTable;
  const { error } = await table.delete().eq("id", id);
  if (error) throw new Error(error.message);
}

export async function enableTimetablePush(userId: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase is not configured.");
  const publicKey = import.meta.env["VITE_WEB_PUSH_PUBLIC_KEY"];
  if (!publicKey) throw new Error("Web push is not configured for this app yet.");
  const applicationServerKey = fromVapidBase64Url(publicKey);
  if (applicationServerKey.length !== 65 || applicationServerKey[0] !== 4) {
    throw new Error("The web-push public key must be a valid uncompressed P-256 VAPID public key.");
  }
  if (
    !("serviceWorker" in navigator) ||
    !("PushManager" in window) ||
    !("Notification" in window)
  ) {
    throw new Error("This browser does not support web push notifications.");
  }
  if (Notification.permission === "denied") {
    throw new Error("Notifications are blocked for this site in your browser settings.");
  }
  const permission =
    Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (permission !== "granted") throw new Error("Notification permission was not granted.");

  const registration = await navigator.serviceWorker.ready;
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey,
    }));
  const json = subscription.toJSON();
  const p256dh = json.keys?.["p256dh"];
  const auth = json.keys?.["auth"];
  if (!p256dh || !auth) throw new Error("The browser returned an incomplete push subscription.");

  const table = supabase.from("cms_push_subscriptions") as unknown as MutationTable;
  const { error } = await table.upsert(
    {
      endpoint: subscription.endpoint,
      user_id: userId,
      p256dh,
      auth,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "endpoint" },
  );
  if (error) throw new Error(error.message);
}

export async function disableTimetablePush(userId: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase is not configured.");
  if (!("serviceWorker" in navigator)) throw new Error("Service workers are unavailable.");

  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  if (!subscription) return;

  const table = supabase.from("cms_push_subscriptions") as unknown as MutationTable;
  const { error } = await table
    .delete()
    .eq("endpoint", subscription.endpoint)
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  const unsubscribed = await subscription.unsubscribe();
  if (!unsubscribed) throw new Error("The browser could not disable this push subscription.");
}
