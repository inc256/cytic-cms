/* global Deno */
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

type TimetableEvent = {
  id: string;
  title: string;
  description: string | null;
  activity_date: string;
  audience_roles: string[];
};

type PushSubscription = {
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
};

const supabaseUrl = Deno.env.get("SUPABASE_URL");
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const cronSecret = Deno.env.get("TIMETABLE_CRON_SECRET");
const vapidPublicKey = Deno.env.get("VAPID_PUBLIC_KEY");
const vapidPrivateKey = Deno.env.get("VAPID_PRIVATE_KEY");
const vapidSubject = Deno.env.get("VAPID_SUBJECT");

Deno.serve(async (request) => {
  if (request.method !== "POST") {
    return new Response("Method not allowed.", { status: 405 });
  }
  if (!cronSecret || request.headers.get("x-timetable-cron-secret") !== cronSecret) {
    return new Response("Unauthorized.", { status: 401 });
  }
  if (!supabaseUrl || !serviceRoleKey || !vapidPublicKey || !vapidPrivateKey || !vapidSubject) {
    console.error("Timetable reminder secrets are not fully configured.");
    return new Response("Push delivery is not configured.", { status: 500 });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

  const { data: events, error: claimError } = await supabase.rpc("claim_cms_timetable_reminders");
  if (claimError) {
    console.error("Could not claim due timetable reminders:", claimError.message);
    return new Response("Could not claim due reminders.", { status: 500 });
  }

  let sent = 0;
  let retrying = 0;
  for (const event of (events ?? []) as TimetableEvent[]) {
    const recipientRoles = Array.from(new Set([...event.audience_roles, "CEO"]));
    const { data: roleAssignments, error: roleError } = await supabase
      .from("cms_user_roles")
      .select("user_id")
      .in("role", recipientRoles);

    if (roleError) {
      console.error(`Could not load roles for event ${event.id}:`, roleError.message);
      retrying += 1;
      continue;
    }

    const recipientIds = Array.from(
      new Set((roleAssignments ?? []).map((assignment) => assignment.user_id as string)),
    );
    if (recipientIds.length === 0) {
      const { error: markError } = await supabase
        .from("cms_timetable_events")
        .update({ reminder_sent_at: new Date().toISOString(), reminder_claimed_at: null })
        .eq("id", event.id)
        .is("reminder_sent_at", null);
      if (markError) {
        console.error(`Could not mark reminder ${event.id} as sent:`, markError.message);
        retrying += 1;
      } else {
        sent += 1;
      }
      continue;
    }

    const { data: subscriptions, error: subscriptionError } = await supabase
      .from("cms_push_subscriptions")
      .select("user_id,endpoint,p256dh,auth")
      .in("user_id", recipientIds);

    if (subscriptionError) {
      console.error(
        `Could not load subscriptions for event ${event.id}:`,
        subscriptionError.message,
      );
      retrying += 1;
      continue;
    }

    const payload = JSON.stringify({
      title: "Today's timetable",
      body: `${event.title}${event.description ? ` — ${event.description}` : ""}`,
      tag: `timetable-${event.id}`,
      data: { url: "/timetable" },
    });
    let deliveryFailed = false;

    for (const subscription of (subscriptions ?? []) as PushSubscription[]) {
      try {
        await webpush.sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: { p256dh: subscription.p256dh, auth: subscription.auth },
          },
          payload,
        );
      } catch (error) {
        const statusCode =
          typeof error === "object" && error !== null && "statusCode" in error
            ? Number(error.statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          const { error: deleteError } = await supabase
            .from("cms_push_subscriptions")
            .delete()
            .eq("endpoint", subscription.endpoint);
          if (deleteError) {
            console.error("Could not remove expired push subscription:", deleteError.message);
          }
        } else {
          deliveryFailed = true;
          console.error(`Push delivery failed for event ${event.id}:`, error);
        }
      }
    }

    if (deliveryFailed) {
      retrying += 1;
      continue;
    }

    const { error: markError } = await supabase
      .from("cms_timetable_events")
      .update({ reminder_sent_at: new Date().toISOString(), reminder_claimed_at: null })
      .eq("id", event.id)
      .is("reminder_sent_at", null);
    if (markError) {
      console.error(`Could not mark reminder ${event.id} as sent:`, markError.message);
      retrying += 1;
    } else {
      sent += 1;
    }
  }

  return Response.json({ claimed: events?.length ?? 0, sent, retrying });
});
