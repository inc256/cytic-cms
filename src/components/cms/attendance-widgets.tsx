import { Link } from "@tanstack/react-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/cms/primitives";
import { useAttendanceSnapshot } from "@/hooks/use-attendance";
import {
  summarizeAttendance,
  type EmployeeAttendanceSnapshot,
  type OfficePresence,
} from "@/lib/attendance";

function timestamp(value: string) {
  return new Date(value).toLocaleString();
}

function MyAttendancePanel({ snapshot }: { snapshot: EmployeeAttendanceSnapshot }) {
  const summary = summarizeAttendance(snapshot.monthSessions);
  return (
    <Panel
      title="Your attendance"
      description="Your personal office status and this month's activity"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Badge variant={snapshot.openSession ? "success" : "neutral"}>
            {snapshot.openSession ? "At the office" : "Not checked in"}
          </Badge>
          {snapshot.openSession && (
            <p className="mt-2 text-sm text-muted-foreground">
              Checked in {timestamp(snapshot.openSession.checked_in_at)}
            </p>
          )}
        </div>
        <Button size="sm" variant="outline" asChild>
          <Link to="/attendance">View my attendance</Link>
        </Button>
      </div>
      <div className="mt-4 grid grid-cols-3 gap-3 border-t pt-4 text-center">
        <div>
          <p className="font-display text-lg font-semibold">{summary.checkIns}</p>
          <p className="text-xs text-muted-foreground">Check-ins this month</p>
        </div>
        <div>
          <p className="font-display text-lg font-semibold">{summary.daysPresent}</p>
          <p className="text-xs text-muted-foreground">Days present</p>
        </div>
        <div>
          <p className="font-display text-lg font-semibold">{summary.hoursRecorded}</p>
          <p className="text-xs text-muted-foreground">Hours recorded</p>
        </div>
      </div>
    </Panel>
  );
}

export function OfficePresencePanel({ people }: { people: OfficePresence[] }) {
  return (
    <Panel title="Who's at the office" description={`${people.length} currently checked in`}>
      {people.length ? (
        <ul className="divide-y">
          {people.map((person) => (
            <li key={person.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div>
                <p className="text-sm font-medium">{person.full_name}</p>
                {person.job_title && (
                  <p className="text-xs text-muted-foreground">{person.job_title}</p>
                )}
              </div>
              <span className="text-xs text-muted-foreground">
                Since {timestamp(person.checked_in_at)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-2 text-sm text-muted-foreground">No one is currently checked in.</p>
      )}
    </Panel>
  );
}

export function AttendanceDashboardPanel() {
  const { snapshot, loading, error, refresh } = useAttendanceSnapshot();

  if (loading && !snapshot) {
    return (
      <Panel title="Attendance">
        <p className="text-sm text-muted-foreground" role="status">
          Loading attendance…
        </p>
      </Panel>
    );
  }

  if (error || !snapshot) {
    return (
      <Panel title="Attendance">
        <p className="text-sm text-destructive" role="alert">
          {error ?? "Attendance data is unavailable."}
        </p>
        <Button className="mt-3" size="sm" variant="outline" onClick={() => void refresh()}>
          Retry
        </Button>
      </Panel>
    );
  }

  if (snapshot.kind === "ceo") {
    const profiles = new Map(snapshot.profiles.map((profile) => [profile.user_id, profile]));
    return (
      <Panel
        title="Who's at the office"
        description={`${snapshot.openSessions.length} checked in now`}
        actions={
          <Button size="sm" variant="outline" asChild>
            <Link to="/attendance">Manage attendance</Link>
          </Button>
        }
      >
        {snapshot.openSessions.length ? (
          <ul className="divide-y">
            {snapshot.openSessions.map((session) => {
              const profile = profiles.get(session.user_id);
              return (
                <li
                  key={session.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2"
                >
                  <div>
                    <p className="text-sm font-medium">
                      {profile?.full_name.trim() || "Team profile unavailable"}
                    </p>
                    {profile?.job_title && (
                      <p className="text-xs text-muted-foreground">{profile.job_title}</p>
                    )}
                  </div>
                  <span className="text-xs text-muted-foreground">
                    Since {timestamp(session.checked_in_at)}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="py-2 text-sm text-muted-foreground">No one is currently checked in.</p>
        )}
      </Panel>
    );
  }

  if (snapshot.kind === "designer") {
    return (
      <div className="space-y-6">
        <OfficePresencePanel people={snapshot.officePresence} />
        <MyAttendancePanel snapshot={snapshot.own} />
      </div>
    );
  }

  return <MyAttendancePanel snapshot={snapshot} />;
}
