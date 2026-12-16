import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { useAuth } from "@/components/auth/auth-context";
import { OfficePresencePanel } from "@/components/cms/attendance-widgets";
import { PageHeader, Panel, Stat, StatGrid } from "@/components/cms/primitives";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAttendanceSnapshot } from "@/hooks/use-attendance";
import {
  formatAttendanceTimestamp,
  recordAttendanceCheckIn,
  recordAttendanceCheckOut,
  summarizeAttendance,
} from "@/lib/attendance";
import { meta } from "@/lib/seo";

export const Route = createFileRoute("/attendance")({
  head: () => meta("Attendance", "Office attendance status and history."),
  component: AttendancePage,
});

function formatTimestamp(value: string | null) {
  return value ? formatAttendanceTimestamp(value) : "—";
}

function formatDuration(start: string, end: string | null) {
  if (!end) return "In progress";
  const hours = Math.max(0, new Date(end).getTime() - new Date(start).getTime()) / 3_600_000;
  return `${Math.round(hours * 10) / 10} hrs`;
}

function AttendancePage() {
  const { state } = useAuth();
  const { snapshot, loading, error, refresh } = useAttendanceSnapshot();
  const [savingUserId, setSavingUserId] = useState<string | null>(null);
  const isCeo = state.status === "signed-in" && state.role === "CEO";

  const updateAttendance = async (userId: string, sessionId: string | null) => {
    setSavingUserId(userId);
    try {
      if (sessionId) {
        await recordAttendanceCheckOut(sessionId);
        toast.success("Check-out recorded");
      } else {
        await recordAttendanceCheckIn(userId);
        toast.success("Check-in recorded");
      }
      await refresh();
    } catch (cause) {
      toast.error(
        `Could not record attendance: ${cause instanceof Error ? cause.message : String(cause)}`,
      );
    } finally {
      setSavingUserId(null);
    }
  };

  if (loading && !snapshot) {
    return (
      <>
        <PageHeader
          title="Attendance"
          description="Office check-in status and attendance history."
        />
        <Panel>
          <p className="text-sm text-muted-foreground" role="status">
            Loading attendance…
          </p>
        </Panel>
      </>
    );
  }

  if (error || !snapshot) {
    return (
      <>
        <PageHeader
          title="Attendance"
          description="Office check-in status and attendance history."
        />
        <Panel title="Attendance data could not be loaded">
          <p className="text-sm text-destructive" role="alert">
            {error ?? "Attendance data is unavailable."}
          </p>
          <Button className="mt-3" size="sm" variant="outline" onClick={() => void refresh()}>
            Retry
          </Button>
          <p className="mt-3 text-xs text-muted-foreground">
            Verify that the attendance migration is installed and your account has access.
          </p>
        </Panel>
      </>
    );
  }

  if (snapshot.kind === "ceo" && isCeo) {
    const activeCount = snapshot.profiles.filter(
      (profile) => profile.employment_status === "Active",
    ).length;
    const monthlySummary = summarizeAttendance(snapshot.monthSessions);
    const openByUser = new Map(snapshot.openSessions.map((session) => [session.user_id, session]));
    const monthlyByUser = new Map(
      snapshot.profiles.map((profile) => [
        profile.user_id,
        summarizeAttendance(
          snapshot.monthSessions.filter((session) => session.user_id === profile.user_id),
        ),
      ]),
    );
    const profiles = new Map(snapshot.profiles.map((profile) => [profile.user_id, profile]));

    return (
      <>
        <PageHeader
          title="Attendance"
          description="Check workers in when they arrive and check them out when they leave."
          actions={
            <Button size="sm" variant="outline" onClick={() => void refresh()}>
              Refresh
            </Button>
          }
        />
        <StatGrid>
          <Stat label="At the office now" value={String(snapshot.openSessions.length)} />
          <Stat label="Active team members" value={String(activeCount)} />
          <Stat label="Check-ins this month" value={String(monthlySummary.checkIns)} />
          <Stat label="Hours recorded this month" value={String(monthlySummary.hoursRecorded)} />
        </StatGrid>
        <Panel
          title="Team attendance"
          description="Only active team profiles can be checked in. Open sessions remain active until checkout."
          className="mt-6"
        >
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Team member</TableHead>
                <TableHead>Employment</TableHead>
                <TableHead>Office status</TableHead>
                <TableHead>Check-in</TableHead>
                <TableHead>This month</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {snapshot.profiles.map((profile) => {
                const session = openByUser.get(profile.user_id);
                const summary = monthlyByUser.get(profile.user_id);
                return (
                  <TableRow key={profile.user_id}>
                    <TableCell data-label="Team member" data-primary>
                      <p className="font-medium">
                        {profile.full_name.trim() || "Unnamed team member"}
                      </p>
                      <p className="text-xs text-muted-foreground">{profile.job_title || "—"}</p>
                    </TableCell>
                    <TableCell data-label="Employment">{profile.employment_status}</TableCell>
                    <TableCell data-label="Office status">
                      <Badge variant={session ? "success" : "neutral"}>
                        {session ? "At the office" : "Not checked in"}
                      </Badge>
                    </TableCell>
                    <TableCell data-label="Check-in">
                      {session ? formatTimestamp(session.checked_in_at) : "—"}
                    </TableCell>
                    <TableCell data-label="This month">
                      {summary?.checkIns ?? 0} check-ins · {summary?.hoursRecorded ?? 0} hrs
                    </TableCell>
                    <TableCell data-label="Action" className="text-right">
                      {session ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={savingUserId !== null}
                          onClick={() => void updateAttendance(profile.user_id, session.id)}
                        >
                          Check out
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          disabled={profile.employment_status !== "Active" || savingUserId !== null}
                          onClick={() => void updateAttendance(profile.user_id, null)}
                        >
                          Check in
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
              {snapshot.openSessions
                .filter((session) => !profiles.has(session.user_id))
                .map((session) => (
                  <TableRow key={session.user_id}>
                    <TableCell data-label="Team member" data-primary>
                      <p className="font-medium">Team profile unavailable</p>
                      <p className="text-xs text-muted-foreground">{session.user_id}</p>
                    </TableCell>
                    <TableCell data-label="Employment">—</TableCell>
                    <TableCell data-label="Office status">
                      <Badge variant="success">At the office</Badge>
                    </TableCell>
                    <TableCell data-label="Check-in">
                      {formatTimestamp(session.checked_in_at)}
                    </TableCell>
                    <TableCell data-label="This month">
                      {
                        summarizeAttendance(
                          snapshot.monthSessions.filter((item) => item.user_id === session.user_id),
                        ).hoursRecorded
                      }{" "}
                      hrs
                    </TableCell>
                    <TableCell data-label="Action" className="text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={savingUserId !== null}
                        onClick={() => void updateAttendance(session.user_id, session.id)}
                      >
                        Check out
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              {!snapshot.profiles.length && !snapshot.openSessions.length && (
                <TableRow>
                  <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                    Create team profiles before recording attendance.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </Panel>
        <Panel
          title="Recent attendance"
          description="Latest check-in and check-out records."
          className="mt-6"
        >
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Team member</TableHead>
                <TableHead>Checked in</TableHead>
                <TableHead>Checked out</TableHead>
                <TableHead>Duration</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {snapshot.recentSessions.map((session) => (
                <TableRow key={session.id}>
                  <TableCell data-label="Team member" data-primary className="font-medium">
                    {profiles.get(session.user_id)?.full_name ?? "Unmatched team profile"}
                  </TableCell>
                  <TableCell data-label="Checked in">
                    {formatTimestamp(session.checked_in_at)}
                  </TableCell>
                  <TableCell data-label="Checked out">
                    {formatTimestamp(session.checked_out_at)}
                  </TableCell>
                  <TableCell data-label="Duration">
                    {formatDuration(session.checked_in_at, session.checked_out_at)}
                  </TableCell>
                </TableRow>
              ))}
              {!snapshot.recentSessions.length && (
                <TableRow>
                  <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
                    No attendance has been recorded yet.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </Panel>
      </>
    );
  }

  const employeeSnapshot =
    snapshot.kind === "employee" ? snapshot : snapshot.kind === "designer" ? snapshot.own : null;
  const openSession = employeeSnapshot?.openSession ?? null;
  const summary = employeeSnapshot ? summarizeAttendance(employeeSnapshot.monthSessions) : null;
  const recentSessions = employeeSnapshot?.recentSessions ?? [];

  return (
    <>
      <PageHeader
        title="My attendance"
        description="Your personal office status and attendance history."
      />
      {snapshot.kind === "designer" && (
        <div className="mb-6">
          <OfficePresencePanel people={snapshot.officePresence} />
        </div>
      )}
      {error && (
        <p className="mb-4 text-sm text-destructive" role="alert">
          Attendance could not be refreshed: {error}
        </p>
      )}
      {summary && (
        <StatGrid>
          <Stat label="Check-ins this month" value={String(summary.checkIns)} />
          <Stat label="Days present this month" value={String(summary.daysPresent)} />
          <Stat label="Hours recorded this month" value={String(summary.hoursRecorded)} />
          <Stat label="Current status" value={openSession ? "At the office" : "Checked out"} />
        </StatGrid>
      )}
      <Panel title="My recent attendance" className="mt-6">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Checked in</TableHead>
              <TableHead>Checked out</TableHead>
              <TableHead>Duration</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {recentSessions.map((session) => (
              <TableRow key={session.id}>
                <TableCell data-label="Checked in">
                  {formatTimestamp(session.checked_in_at)}
                </TableCell>
                <TableCell data-label="Checked out">
                  {formatTimestamp(session.checked_out_at)}
                </TableCell>
                <TableCell data-label="Duration">
                  {formatDuration(session.checked_in_at, session.checked_out_at)}
                </TableCell>
                <TableCell data-label="Status">
                  <Badge variant={session.checked_out_at ? "neutral" : "success"}>
                    {session.checked_out_at ? "Checked out" : "At the office"}
                  </Badge>
                </TableCell>
              </TableRow>
            ))}
            {!recentSessions.length && (
              <TableRow>
                <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
                  No attendance records yet. The CEO records check-ins and check-outs.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Panel>
    </>
  );
}
