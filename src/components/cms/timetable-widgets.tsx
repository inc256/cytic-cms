import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { CalendarDays } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Panel } from "@/components/cms/primitives";
import { fetchTimetableEvents, getTimetableToday, type TimetableEvent } from "@/lib/timetable";

function dateLabel(value: string): string {
  return new Date(`${value}T00:00:00`).toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

export function TimetableDashboardPanel() {
  const [events, setEvents] = useState<TimetableEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setEvents((await fetchTimetableEvents()).filter((event) => event.is_pinned).slice(0, 5));
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load the timetable.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const interval = window.setInterval(() => void load(), 60_000);
    return () => window.clearInterval(interval);
  }, [load]);

  return (
    <Panel
      title="Team timetable"
      description={`Upcoming activities · Uganda time`}
      actions={
        <Button size="sm" variant="outline" asChild>
          <Link to="/timetable">View timetable</Link>
        </Button>
      }
    >
      {loading ? (
        <p className="text-sm text-muted-foreground" role="status">
          Loading timetable…
        </p>
      ) : error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : events.length ? (
        <ul className="divide-y">
          {events.map((event) => (
            <li key={event.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
              <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-md bg-primary-subtle text-primary dark:text-primary-foreground">
                <CalendarDays className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{event.title}</p>
                <p className="text-xs text-muted-foreground">
                  {event.activity_date === getTimetableToday()
                    ? "Today"
                    : dateLabel(event.activity_date)}
                </p>
                {event.description && (
                  <p className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground">
                    {event.description}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No activities are pinned yet.</p>
      )}
    </Panel>
  );
}
