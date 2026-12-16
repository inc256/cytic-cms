import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  Bell,
  BellOff,
  CalendarDays,
  Check,
  Circle,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/components/auth/auth-context";
import { AnalyticsState } from "@/components/cms/analytics-state";
import { PageHeader } from "@/components/cms/primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { CMS_ROLES, type CmsRole } from "@/lib/cms-access";
import { meta } from "@/lib/seo";
import {
  createTimetableEvent,
  deleteTimetableEvent,
  disableTimetablePush,
  enableTimetablePush,
  fetchTimetableEvents,
  getTimetableToday,
  isTimetableEventPast,
  setTimetableEventCompleted,
  setTimetableEventPinned,
  updateTimetableEvent,
  type TimetableEvent,
} from "@/lib/timetable";

export const Route = createFileRoute("/timetable")({
  head: () => meta("Scheduler", "View and manage scheduled plans."),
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

type CalendarView = "day" | "week" | "month" | "year";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const CALENDAR_VIEWS: CalendarView[] = ["day", "week", "month", "year"];

function parseDate(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function dateKey(value: Date): string {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function mondayOfWeek(value: Date): Date {
  const monday = new Date(value.getFullYear(), value.getMonth(), value.getDate());
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return monday;
}

function getWeekDays(value: Date): Date[] {
  const monday = mondayOfWeek(value);
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + index);
    return date;
  });
}

function getMonthDays(value: Date): Date[] {
  const firstDay = new Date(value.getFullYear(), value.getMonth(), 1);
  const start = mondayOfWeek(firstDay);
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return date;
  });
}

function titleForView(view: CalendarView, selectedDate: Date): string {
  if (view === "year") return String(selectedDate.getFullYear());
  if (view === "month") {
    return selectedDate.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  }
  if (view === "week") {
    const week = getWeekDays(selectedDate);
    const start = week[0].toLocaleDateString(undefined, { month: "short", day: "numeric" });
    const end = week[6].toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
    return `${start} – ${end}`;
  }
  return displayDate(dateKey(selectedDate));
}

function TimetablePage() {
  const { state } = useAuth();
  const isCeo = state.status === "signed-in" && state.role === "CEO";
  const [events, setEvents] = useState<TimetableEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [selectedDate, setSelectedDate] = useState(getTimetableToday);
  const [view, setView] = useState<CalendarView>("month");
  const [dayCardOpen, setDayCardOpen] = useState(false);
  const [dayCardAnchor, setDayCardAnchor] = useState({ left: 0, top: 0 });
  const [eventCardOpen, setEventCardOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [activityDate, setActivityDate] = useState(getTimetableToday());
  const [isPinned, setIsPinned] = useState(true);
  const [audienceRoles, setAudienceRoles] = useState<CmsRole[]>([...CMS_ROLES]);
  const [editingEvent, setEditingEvent] = useState<TimetableEvent | null>(null);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushSupported, setPushSupported] = useState(false);
  const [pushConfigured, setPushConfigured] = useState(false);
  const calendarRef = useRef<HTMLElement | null>(null);
  const selectedDateValue = parseDate(selectedDate);
  const monthDays = getMonthDays(selectedDateValue);
  const weekDays = getWeekDays(selectedDateValue);
  const visibleEvents = events.filter((event) => isCeo || event.is_pinned);
  const selectedEvents = visibleEvents.filter((event) => event.activity_date === selectedDate);
  const orderedEvents = [...visibleEvents].sort(
    (first, second) =>
      first.activity_date.localeCompare(second.activity_date) ||
      first.created_at.localeCompare(second.created_at),
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setEvents(await fetchTimetableEvents(null));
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

  const onSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (state.status !== "signed-in") return;
    if (audienceRoles.length === 0) {
      toast.error("Choose at least one role that can see this plan.");
      return;
    }
    if (!editingEvent && activityDate < getTimetableToday()) {
      toast.error("Choose today or a future date for a timetable activity.");
      return;
    }
    setSaving(true);
    try {
      const input = {
        title,
        description,
        activityDate,
        isPinned,
        audienceRoles,
      };
      if (editingEvent) {
        await updateTimetableEvent(editingEvent.id, input);
        toast.success("Plan updated");
      } else {
        await createTimetableEvent({ ...input, createdBy: state.user.id });
        toast.success(isPinned ? "Plan published" : "Plan saved as a draft");
      }
      setTitle("");
      setDescription("");
      setActivityDate(getTimetableToday());
      setSelectedDate(activityDate);
      setIsPinned(true);
      setAudienceRoles([...CMS_ROLES]);
      setEditingEvent(null);
      setEventCardOpen(false);
      setDayCardOpen(false);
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

  const onCompleteChange = async (item: TimetableEvent) => {
    try {
      await setTimetableEventCompleted(item.id, !item.is_completed);
      toast.success(item.is_completed ? "Plan marked as not done" : "Plan marked as done");
      await load();
    } catch (cause) {
      toast.error(
        `Could not update plan: ${cause instanceof Error ? cause.message : String(cause)}`,
      );
    }
  };

  const onEdit = (item: TimetableEvent) => {
    setEditingEvent(item);
    setTitle(item.title);
    setDescription(item.description ?? "");
    setActivityDate(item.activity_date);
    setIsPinned(item.is_pinned);
    setAudienceRoles(item.audience_roles);
    setEventCardOpen(true);
    setDayCardOpen(false);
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

  const changePeriod = (direction: -1 | 1) => {
    const nextDate = new Date(selectedDateValue);
    if (view === "year") nextDate.setFullYear(nextDate.getFullYear() + direction, 0, 1);
    else if (view === "month") nextDate.setMonth(nextDate.getMonth() + direction, 1);
    else nextDate.setDate(nextDate.getDate() + direction * (view === "week" ? 7 : 1));
    setSelectedDate(dateKey(nextDate));
    setDayCardOpen(false);
  };

  const selectDate = (value: string) => {
    setSelectedDate(value);
    setActivityDate(value);
  };

  const openDayCard = (value: string, target: HTMLElement) => {
    const calendarBounds = calendarRef.current?.getBoundingClientRect();
    const targetBounds = target.getBoundingClientRect();
    if (calendarBounds) {
      setDayCardAnchor({
        left: targetBounds.left - calendarBounds.left + targetBounds.width / 2,
        top: targetBounds.top - calendarBounds.top + targetBounds.height / 2,
      });
    }
    selectDate(value);
    setDayCardOpen(true);
    setEventCardOpen(false);
  };

  const openEventCard = () => {
    setEditingEvent(null);
    setTitle("");
    setDescription("");
    setIsPinned(true);
    setAudienceRoles([...CMS_ROLES]);
    setActivityDate(selectedDate);
    setEventCardOpen(true);
    setDayCardOpen(false);
  };

  const renderEventChips = (value: string) => {
    const dayEvents = visibleEvents.filter((event) => event.activity_date === value);
    return (
      <>
        {dayEvents.slice(0, 3).map((event) => {
          const isPast = isTimetableEventPast(event.activity_date);
          return (
            <button
              type="button"
              key={event.id}
              title={`${event.title}${isPast ? (event.is_completed ? " — Done" : " — Past, not done") : ""}`}
              onClick={() => selectDate(value)}
              className={`w-full truncate rounded border px-1.5 py-1 text-left text-[9px] font-medium leading-tight transition-colors sm:max-h-none sm:text-[11px] ${
                event.is_completed
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 line-through dark:text-emerald-300"
                  : isPast
                    ? "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                    : "border-primary/20 bg-primary-subtle text-primary hover:bg-primary/15 dark:text-primary-foreground"
              }`}
            >
              {event.title}
            </button>
          );
        })}
        {dayEvents.length > 3 && (
          <span className="px-1 text-[11px] text-muted-foreground">
            +{dayEvents.length - 3} more
          </span>
        )}
      </>
    );
  };

  return (
    <>
      <PageHeader
        title="Scheduler"
        description="Schedule plans and track them by date."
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

      <Tabs defaultValue="calendar" className="w-full">
        <TabsList aria-label="Scheduler views">
          <TabsTrigger value="calendar">Calendar</TabsTrigger>
          <TabsTrigger value="plans">All plans</TabsTrigger>
        </TabsList>
        <TabsContent value="calendar">
          <section
            ref={calendarRef}
            className="relative flex h-[calc(100dvh-24rem)] min-h-0 max-h-[50rem] flex-col overflow-hidden rounded-xl border bg-card shadow-soft md:h-[calc(100dvh-16rem)]"
          >
            <header className="flex shrink-0 flex-col gap-2 border-b px-3 py-2 sm:gap-4 sm:px-6 sm:py-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex min-w-0 flex-wrap items-center gap-3">
                <h2 className="min-w-[11rem] font-sans text-xl font-medium tracking-tight text-foreground">
                  {titleForView(view, selectedDateValue)}
                </h2>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label="Previous period"
                    onClick={() => changePeriod(-1)}
                  >
                    <ChevronLeft />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label="Next period"
                    onClick={() => changePeriod(1)}
                  >
                    <ChevronRight />
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      selectDate(getTimetableToday());
                      setDayCardOpen(false);
                    }}
                  >
                    Today
                  </Button>
                </div>
              </div>
              <div
                role="tablist"
                aria-label="Calendar view"
                className="flex items-center justify-between gap-4 overflow-x-auto border-b border-transparent text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground sm:justify-start sm:gap-6"
              >
                {CALENDAR_VIEWS.map((option) => (
                  <button
                    type="button"
                    role="tab"
                    key={option}
                    aria-selected={view === option}
                    onClick={() => {
                      setView(option);
                      setDayCardOpen(false);
                    }}
                    className={`relative py-2 transition-colors ${
                      view === option
                        ? "text-primary dark:text-primary-foreground after:absolute after:-bottom-px after:left-0 after:h-0.5 after:w-full after:rounded-t after:bg-primary"
                        : "hover:text-foreground"
                    }`}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </header>

            <div className="flex shrink-0 items-center justify-between border-b bg-muted/50 px-3 py-1.5 text-[11px] text-muted-foreground sm:px-6 sm:py-2.5 sm:text-xs">
              <span>
                {pushSupported && pushConfigured
                  ? pushEnabled
                    ? "Reminders are enabled on this device"
                    : "Daily reminders use Uganda time"
                  : !pushSupported
                    ? "Push reminders are not supported by this browser"
                    : "Push reminders are not configured"}
              </span>
              {view !== "month" && <span className="capitalize">{view} view</span>}
            </div>

            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <AnalyticsState loading={loading} error={error} onRetry={() => void load()} />
              {!loading && !error && (
                <>
                  {view !== "year" && (
                    <div className="grid grid-cols-7 border-b bg-muted/50">
                      {WEEKDAYS.map((day) => (
                        <div
                          key={day}
                          className="px-1 py-2.5 text-center text-[11px] font-medium text-muted-foreground sm:py-3 sm:text-xs"
                        >
                          {day}
                        </div>
                      ))}
                    </div>
                  )}

                  {view === "month" && (
                    <div className="grid min-h-0 flex-1 grid-cols-7 grid-rows-6">
                      {monthDays.map((date) => {
                        const key = dateKey(date);
                        const inMonth = date.getMonth() === selectedDateValue.getMonth();
                        const isToday = key === getTimetableToday();
                        return (
                          <div
                            key={key}
                            onClick={(event) => openDayCard(key, event.currentTarget)}
                            className={`min-h-0 cursor-pointer overflow-hidden border-b border-r p-1 transition-colors sm:p-2 ${
                              inMonth ? "bg-card" : "bg-muted/30"
                            } ${key === selectedDate ? "bg-primary-subtle/70" : "hover:bg-accent"}`}
                          >
                            <button
                              type="button"
                              aria-label={`Select ${displayDate(key)}`}
                              onClick={() => selectDate(key)}
                              className={`mb-0.5 grid size-5 place-items-center rounded-full text-[10px] font-medium sm:mb-1.5 sm:size-7 sm:text-sm ${
                                isToday
                                  ? "bg-primary font-semibold text-primary-foreground"
                                  : key === selectedDate
                                    ? "bg-primary-subtle text-primary dark:text-primary-foreground"
                                    : inMonth
                                      ? "text-foreground"
                                      : "text-muted-foreground"
                              }`}
                            >
                              {date.getDate()}
                            </button>
                            <div className="grid max-h-4 gap-0.5 overflow-hidden sm:max-h-none sm:gap-1">
                              {renderEventChips(key)}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {view === "week" && (
                    <div className="grid min-h-0 flex-1 grid-cols-7">
                      {weekDays.map((date) => {
                        const key = dateKey(date);
                        return (
                          <div
                            key={key}
                            onClick={(event) => openDayCard(key, event.currentTarget)}
                            className={`min-h-0 cursor-pointer overflow-y-auto border-b border-r p-1 sm:p-2 ${
                              key === selectedDate ? "bg-primary-subtle/70" : "bg-card"
                            }`}
                          >
                            <button
                              type="button"
                              aria-label={`Select ${displayDate(key)}`}
                              onClick={() => selectDate(key)}
                              className={`mb-2 flex items-center gap-1.5 rounded-full px-1.5 py-1 text-xs font-medium ${
                                key === getTimetableToday()
                                  ? "bg-primary text-primary-foreground"
                                  : "text-foreground hover:bg-accent"
                              }`}
                            >
                              <span className="hidden sm:inline">
                                {WEEKDAYS[(date.getDay() + 6) % 7]}
                              </span>
                              {date.getDate()}
                            </button>
                            <div className="grid max-h-4 gap-0.5 overflow-hidden sm:max-h-none sm:gap-1">
                              {renderEventChips(key)}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {view === "day" && (
                    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3 sm:px-6 sm:py-5">
                      <div className="mx-auto max-w-2xl">
                        <div className="mb-4 flex items-center gap-3 border-b pb-3">
                          <span
                            className={`grid size-10 place-items-center rounded-full text-sm font-semibold ${
                              selectedDate === getTimetableToday()
                                ? "bg-primary text-primary-foreground"
                                : "bg-primary-subtle text-primary dark:text-primary-foreground"
                            }`}
                          >
                            {selectedDateValue.getDate()}
                          </span>
                          <p className="text-sm font-medium text-foreground">
                            {displayDate(selectedDate)}
                          </p>
                        </div>
                        <div className="grid gap-2">{renderEventChips(selectedDate)}</div>
                      </div>
                    </div>
                  )}

                  {view === "year" && (
                    <div className="min-h-0 flex-1 overflow-y-auto grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 sm:gap-4 sm:p-6 lg:grid-cols-4">
                      {Array.from({ length: 12 }, (_, month) => {
                        const monthDate = new Date(selectedDateValue.getFullYear(), month, 1);
                        const count = visibleEvents.filter((event) => {
                          const eventDate = parseDate(event.activity_date);
                          return (
                            eventDate.getFullYear() === selectedDateValue.getFullYear() &&
                            eventDate.getMonth() === month
                          );
                        }).length;
                        const selected = month === selectedDateValue.getMonth();
                        return (
                          <button
                            type="button"
                            key={month}
                            onClick={() => {
                              selectDate(dateKey(monthDate));
                              setView("month");
                              setDayCardOpen(false);
                            }}
                            className={`rounded-lg border p-4 text-left transition-colors hover:border-primary/40 hover:bg-primary-subtle/60 ${
                              selected ? "border-primary/40 bg-primary-subtle/70" : "bg-card"
                            }`}
                          >
                            <span className="font-medium text-foreground">
                              {monthDate.toLocaleDateString(undefined, { month: "long" })}
                            </span>
                            <span className="mt-1 block text-xs text-muted-foreground">
                              {count} {count === 1 ? "plan" : "plans"}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>

            <Popover open={dayCardOpen} onOpenChange={setDayCardOpen}>
              <PopoverAnchor asChild>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute size-px"
                  style={{ left: dayCardAnchor.left, top: dayCardAnchor.top }}
                />
              </PopoverAnchor>
              <PopoverContent
                align="start"
                side="bottom"
                sideOffset={8}
                className="max-h-[min(70vh,28rem)] w-[min(26rem,calc(100vw-1rem))] overflow-y-auto"
              >
                <div className="mb-3 flex items-center gap-2">
                  <CalendarDays className="size-4 text-primary dark:text-primary-foreground" />
                  <h3 className="min-w-0 flex-1 text-sm font-semibold text-foreground">
                    Plans for {displayDate(selectedDate)}
                  </h3>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label="Close activities"
                    onClick={() => setDayCardOpen(false)}
                  >
                    <X />
                  </Button>
                </div>
                {selectedEvents.length === 0 ? (
                  <p className="py-2 text-sm text-muted-foreground">No plans scheduled.</p>
                ) : (
                  <ul className="divide-y">
                    {selectedEvents.map((item) => (
                      <li
                        key={item.id}
                        className="flex flex-wrap items-start gap-3 py-3 first:pt-0"
                      >
                        <span className="grid size-8 shrink-0 place-items-center rounded-md bg-primary-subtle text-primary dark:text-primary-foreground">
                          {item.is_pinned ? (
                            <Pin className="size-4" />
                          ) : (
                            <PinOff className="size-4" />
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-medium">{item.title}</p>
                            {!item.is_pinned && (
                              <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                                Draft
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {isTimetableEventPast(item.activity_date)
                              ? item.is_completed
                                ? "Past plan · Done"
                                : "Past plan · Not done"
                              : item.reminder_sent_at
                                ? "Reminder sent"
                                : item.is_pinned
                                  ? "Reminder scheduled"
                                  : "Not visible to the team"}
                          </p>
                          {item.description && (
                            <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">
                              {item.description}
                            </p>
                          )}
                        </div>
                        {isCeo && (
                          <div className="flex shrink-0 gap-2">
                            {isTimetableEventPast(item.activity_date) && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => void onCompleteChange(item)}
                              >
                                {item.is_completed ? <Circle /> : <Check />}
                                {item.is_completed ? "Not done" : "Mark done"}
                              </Button>
                            )}
                            <Button size="sm" variant="outline" onClick={() => onEdit(item)}>
                              <Pencil />
                              Edit
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => void onPinChange(item)}
                            >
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
              </PopoverContent>
            </Popover>

            {isCeo && (
              <Button
                type="button"
                size="icon"
                aria-label="Add event"
                aria-expanded={eventCardOpen}
                onClick={() => (eventCardOpen ? setEventCardOpen(false) : openEventCard())}
                className="absolute bottom-3 right-3 z-20 size-11 rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/30 hover:bg-primary-hover sm:bottom-6 sm:right-6 sm:size-[52px]"
              >
                {eventCardOpen ? <X className="size-6" /> : <Plus className="size-6" />}
              </Button>
            )}

            {isCeo && eventCardOpen && (
              <div
                role="dialog"
                aria-labelledby="timetable-event-title"
                className="absolute bottom-[5rem] right-3 z-30 w-[min(22rem,calc(100%-1.5rem))] rounded-xl border bg-card p-4 text-card-foreground shadow-xl sm:bottom-[5.5rem] sm:right-6 sm:p-5"
              >
                <div className="mb-4 flex items-center justify-between">
                  <h3 id="timetable-event-title" className="font-semibold">
                    {editingEvent ? "Edit plan" : "Add plan"}
                  </h3>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label="Close event form"
                    onClick={() => setEventCardOpen(false)}
                  >
                    <X />
                  </Button>
                </div>
                <form onSubmit={(event) => void onSave(event)} className="grid gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="timetable-title">Plan</Label>
                    <Input
                      id="timetable-title"
                      value={title}
                      onChange={(event) => setTitle(event.target.value)}
                      maxLength={160}
                      required
                      placeholder="e.g. Weekly team meeting"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="timetable-date">Date</Label>
                    <Input
                      id="timetable-date"
                      type="date"
                      min={editingEvent ? undefined : getTimetableToday()}
                      value={activityDate}
                      onChange={(event) => setActivityDate(event.target.value)}
                      required
                    />
                  </div>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={isPinned}
                      onChange={(event) => setIsPinned(event.target.checked)}
                      className="size-4 accent-primary"
                    />
                    Publish this plan
                  </label>
                  <fieldset className="space-y-2">
                    <legend className="text-sm font-medium">Who can see this plan?</legend>
                    <div className="grid grid-cols-2 gap-2">
                      {CMS_ROLES.map((role) => {
                        const roleId = `timetable-audience-${role.toLowerCase().replace(/\s+/g, "-")}`;
                        return (
                          <label
                            key={role}
                            htmlFor={roleId}
                            className="flex items-center gap-2 text-xs"
                          >
                            <input
                              id={roleId}
                              type="checkbox"
                              checked={audienceRoles.includes(role)}
                              onChange={(event) =>
                                setAudienceRoles((current) =>
                                  event.target.checked
                                    ? [...current, role]
                                    : current.filter((value) => value !== role),
                                )
                              }
                              className="size-4 accent-primary"
                            />
                            {role}
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                  <div className="space-y-1.5">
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
                  <Button type="submit" disabled={saving || !title.trim()}>
                    {editingEvent ? <Pencil /> : <Plus />}
                    {saving
                      ? "Saving…"
                      : editingEvent
                        ? "Save changes"
                        : isPinned
                          ? "Publish plan"
                          : "Save draft"}
                  </Button>
                </form>
              </div>
            )}
          </section>
        </TabsContent>
        <TabsContent value="plans">
          <section
            aria-labelledby="timetable-plan-list"
            className="mt-5 rounded-xl border bg-card shadow-soft"
          >
            <header className="border-b px-4 py-4 sm:px-6">
              <h2 id="timetable-plan-list" className="font-sans text-lg font-semibold">
                All plans
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Ordered by commencement date, including past plans.
              </p>
            </header>
            {loading ? (
              <p className="p-5 text-sm text-muted-foreground" role="status">
                Loading plans…
              </p>
            ) : error ? (
              <p className="p-5 text-sm text-destructive" role="alert">
                {error}
              </p>
            ) : orderedEvents.length === 0 ? (
              <p className="p-5 text-sm text-muted-foreground">No plans scheduled.</p>
            ) : (
              <ul className="divide-y">
                {orderedEvents.map((item) => {
                  const isPast = isTimetableEventPast(item.activity_date);
                  return (
                    <li
                      key={item.id}
                      className="grid grid-cols-[2.5rem_minmax(0,1fr)] items-start gap-x-3 gap-y-3 px-3 py-3 sm:flex sm:gap-3 sm:px-6 sm:py-4"
                    >
                      <div
                        className={`grid size-10 shrink-0 place-items-center rounded-lg ${
                          item.is_completed
                            ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                            : isPast
                              ? "bg-amber-500/10 text-amber-700 dark:text-amber-300"
                              : "bg-primary-subtle text-primary dark:text-primary-foreground"
                        }`}
                      >
                        {item.is_completed ? <Check /> : <CalendarDays />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3
                            className={`min-w-0 break-words font-medium ${item.is_completed ? "line-through" : ""}`}
                          >
                            {item.title}
                          </h3>
                          <span
                            className={`rounded-full px-2 py-0.5 text-xs ${
                              item.is_completed
                                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                : isPast
                                  ? "bg-amber-500/10 text-amber-700 dark:text-amber-300"
                                  : "bg-muted text-muted-foreground"
                            }`}
                          >
                            {item.is_completed ? "Done" : isPast ? "Past · Not done" : "Upcoming"}
                          </span>
                          {!item.is_pinned && (
                            <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                              Draft
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-sm text-muted-foreground">
                          Commences {displayDate(item.activity_date)}
                        </p>
                        {item.description && (
                          <p className="mt-2 break-words whitespace-pre-wrap text-sm text-muted-foreground">
                            {item.description}
                          </p>
                        )}
                        {isCeo && (
                          <p className="mt-2 break-words text-xs text-muted-foreground">
                            Visible to: {item.audience_roles.join(", ")}
                          </p>
                        )}
                      </div>
                      {isCeo && (
                        <div className="col-span-2 flex w-full flex-wrap gap-2 sm:ml-auto sm:w-auto sm:shrink-0">
                          {isPast && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="min-w-0 flex-1 sm:flex-none"
                              onClick={() => void onCompleteChange(item)}
                            >
                              {item.is_completed ? <Circle /> : <Check />}
                              {item.is_completed ? "Mark not done" : "Mark done"}
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="outline"
                            className="min-w-0 flex-1 sm:flex-none"
                            onClick={() => onEdit(item)}
                          >
                            <Pencil />
                            Edit
                          </Button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </TabsContent>
      </Tabs>
    </>
  );
}
