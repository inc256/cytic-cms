import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Bell, BellOff, CalendarDays, Pin, PinOff, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/components/auth/auth-context";
import { AnalyticsState } from "@/components/cms/analytics-state";
import { PageHeader, Panel } from "@/components/cms/primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { meta } from "@/lib/seo";
import {
  createTimetableEvent,
  deleteTimetableEvent,
  disableTimetablePush,
  enableTimetablePush,
  fetchTimetableEvents,
  getTimetableToday,
  setTimetableEventPinned,
  type TimetableEvent,
} from "@/lib/timetable";

export const Route = createFileRoute("/timetable")({
  head: () => meta("Team Timetable", "View team activities and enable timetable reminders."),
  component: TimetablePage,
});

function displayDate(value: string): string {
  return new Date(`${value}T00:00:00`).toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function TimetablePage() {
  const { state } = useAuth();
  const isCeo = state.status === "signed-in" && state.role === "CEO";
  const [events, setEvents] = useState<TimetableEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [activityDate, setActivityDate] = useState(getTimetableToday());
  const [isPinned, setIsPinned] = useState(true);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushSupported, setPushSupported] = useState(false);
  const [pushConfigured, setPushConfigured] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setEvents(await fetchTimetableEvents());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load the timetable.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const supported =
      "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    setPushSupported(supported);
    setPushConfigured(Boolean(import.meta.env["VITE_WEB_PUSH_PUBLIC_KEY"]));
    if (!supported) return;
    let active = true;
    void navigator.serviceWorker.ready
      .then((registration) => registration.pushManager.getSubscription())
      .then((subscription) => {
        if (active) setPushEnabled(Boolean(subscription));
      })
      .catch((cause: unknown) => {
        if (active) toast.error(`Could not check notification settings: ${String(cause)}`);
      });
    return () => {
      active = false;
    };
  }, []);

  const onCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (state.status !== "signed-in") return;
    if (activityDate < getTimetableToday()) {
      toast.error("Choose today or a future date for a timetable activity.");
      return;
    }
    setSaving(true);
    try {
      await createTimetableEvent({
        title,
        description,
        activityDate,
        createdBy: state.user.id,
        isPinned,
      });
      setTitle("");
      setDescription("");
      setActivityDate(getTimetableToday());
      setIsPinned(true);
      toast.success(isPinned ? "Activity pinned to the timetable" : "Activity saved as a draft");
      await load();
    } catch (cause) {
      toast.error(
        `Could not save activity: ${cause instanceof Error ? cause.message : String(cause)}`,
      );
    } finally {
      setSaving(false);
    }
  };

  const onPinChange = async (item: TimetableEvent) => {
    try {
      await setTimetableEventPinned(item.id, !item.is_pinned);
      toast.success(item.is_pinned ? "Activity unpinned" : "Activity pinned");
      await load();
    } catch (cause) {
      toast.error(
        `Could not update activity: ${cause instanceof Error ? cause.message : String(cause)}`,
      );
    }
  };

  const onDelete = async (item: TimetableEvent) => {
    if (!window.confirm(`Delete "${item.title}" from the timetable?`)) return;
    try {
      await deleteTimetableEvent(item.id);
      toast.success("Activity deleted");
      await load();
    } catch (cause) {
      toast.error(
        `Could not delete activity: ${cause instanceof Error ? cause.message : String(cause)}`,
      );
    }
  };

  const onPushToggle = async () => {
    if (state.status !== "signed-in") return;
    setPushBusy(true);
    try {
      if (pushEnabled) {
        await disableTimetablePush(state.user.id);
        setPushEnabled(false);
        toast.success("Timetable reminders disabled on this device");
      } else {
        await enableTimetablePush(state.user.id);
        setPushEnabled(true);
        toast.success("Timetable reminders enabled on this device");
      }
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setPushBusy(false);
    }
  };

  const visibleEvents = events.filter((event) => isCeo || event.is_pinned);

  return (
    <>
      <PageHeader
        eyebrow="Africa/Kampala"
        title="Team timetable"
        description="Activities pinned by the CEO for the team."
        actions={
          pushSupported && pushConfigured ? (
            <Button
              variant="outline"
              onClick={() => void onPushToggle()}
              disabled={pushBusy}
              aria-pressed={pushEnabled}
            >
              {pushEnabled ? <BellOff /> : <Bell />}
              {pushBusy
                ? "Updating…"
                : pushEnabled
                  ? "Disable reminders on this device"
                  : "Enable reminders"}
            </Button>
          ) : undefined
        }
      />

      <Panel
        title="Timetable reminders"
        description="Daily reminders are sent at the start of the activity date in Uganda time."
      >
        {!pushSupported ? (
          <p className="text-sm text-muted-foreground">
            Push reminders are not supported by this browser. You can still view the timetable here.
          </p>
        ) : !pushConfigured ? (
          <p className="text-sm text-muted-foreground">
            Push reminders have not been configured for this app yet. Ask the administrator to
            finish the web-push setup.
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            {pushEnabled
              ? "This device is subscribed. Enable reminders separately on each device you use."
              : "Enable reminders on this device. Your browser will ask for notification permission."}
          </p>
        )}
      </Panel>

      {isCeo && (
        <Panel
          title="Add a timetable activity"
          description="Pin an activity for a date so the team can see it."
        >
          <form onSubmit={(event) => void onCreate(event)} className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="timetable-title">Activity</Label>
              <Input
                id="timetable-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                maxLength={160}
                required
                placeholder="e.g. Weekly team meeting"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="timetable-date">Date</Label>
              <Input
                id="timetable-date"
                type="date"
                min={getTimetableToday()}
                value={activityDate}
                onChange={(event) => setActivityDate(event.target.value)}
                required
              />
            </div>
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <input
                type="checkbox"
                checked={isPinned}
                onChange={(event) => setIsPinned(event.target.checked)}
                className="size-4 accent-primary"
              />
              Pin for workers now
            </label>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="timetable-description">Details (optional)</Label>
              <Textarea
                id="timetable-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                maxLength={2000}
                rows={3}
                placeholder="Add any useful context for the team."
              />
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" disabled={saving || !title.trim()}>
                <Plus />
                {saving ? "Saving…" : isPinned ? "Pin activity" : "Save draft"}
              </Button>
            </div>
          </form>
        </Panel>
      )}

      <Panel
        title="Upcoming activities"
        description="Pinned items are visible to all signed-in team members."
      >
        <AnalyticsState loading={loading} error={error} onRetry={() => void load()} />
        {!loading && !error && visibleEvents.length === 0 && (
          <div className="flex flex-col items-center py-8 text-center">
            <CalendarDays className="size-8 text-muted-foreground" />
            <p className="mt-3 text-sm font-medium">No activities scheduled</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {isCeo
                ? "Add an activity above to plan the team's day."
                : "The CEO has not pinned any activities yet."}
            </p>
          </div>
        )}
        {!loading && !error && visibleEvents.length > 0 && (
          <ul className="divide-y">
            {visibleEvents.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-start gap-3 py-4 first:pt-0 last:pb-0"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-md bg-primary-subtle text-primary">
                  {item.is_pinned ? <Pin className="size-4" /> : <PinOff className="size-4" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">{item.title}</p>
                    {!item.is_pinned && (
                      <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                        Draft
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {displayDate(item.activity_date)}
                    {item.reminder_sent_at
                      ? " · Reminder sent"
                      : item.is_pinned
                        ? " · Reminder scheduled"
                        : ""}
                  </p>
                  {item.description && (
                    <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">
                      {item.description}
                    </p>
                  )}
                </div>
                {isCeo && (
                  <div className="flex shrink-0 gap-2">
                    <Button size="sm" variant="outline" onClick={() => void onPinChange(item)}>
                      {item.is_pinned ? <PinOff /> : <Pin />}
                      {item.is_pinned ? "Unpin" : "Pin"}
                    </Button>
                    <Button
                      size="icon"
                      variant="outline"
                      onClick={() => void onDelete(item)}
                      aria-label={`Delete ${item.title}`}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
