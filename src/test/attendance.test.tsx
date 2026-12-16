import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { OfficePresencePanel } from "@/components/cms/attendance-widgets";
import {
  formatAttendanceTimestamp,
  summarizeAttendance,
  type AttendanceSession,
} from "@/lib/attendance";

function session(id: string, checkedIn: Date, checkedOut: Date | null): AttendanceSession {
  return {
    id,
    user_id: "worker-1",
    checked_in_at: checkedIn.toISOString(),
    checked_in_by: "ceo-1",
    checked_out_at: checkedOut?.toISOString() ?? null,
    checked_out_by: checkedOut ? "ceo-1" : null,
  };
}

describe("attendance", () => {
  it("formats timestamps in Kampala time and labels the timezone", () => {
    expect(formatAttendanceTimestamp("2026-12-15T20:06:20.149Z")).toContain("11:06:20 PM EAT");
    expect(formatAttendanceTimestamp("2026-12-15T06:44:47.405Z")).toContain("9:44:47 AM EAT");
  });

  it("counts unique days and includes the elapsed time of an open session", () => {
    const now = new Date(2026, 11, 5, 15);
    const summary = summarizeAttendance(
      [
        session("one", new Date(2026, 11, 2, 9), new Date(2026, 11, 2, 17)),
        session("two", new Date(2026, 11, 2, 18), new Date(2026, 11, 2, 20)),
        session("three", new Date(2026, 11, 4, 13), null),
        session("old", new Date(2026, 10, 30, 9), new Date(2026, 10, 30, 17)),
      ],
      now,
    );

    expect(summary).toEqual({ checkIns: 3, daysPresent: 2, hoursRecorded: 36 });
  });

  it("does not count future time in an open session", () => {
    const summary = summarizeAttendance(
      [session("future", new Date(2026, 11, 5, 16), null)],
      new Date(2026, 11, 5, 15),
    );

    expect(summary.hoursRecorded).toBe(0);
  });

  it("shows names and positions in the live office presence panel", () => {
    render(
      <OfficePresencePanel
        people={[
          {
            id: "session-1",
            full_name: "Alex Designer",
            job_title: "Graphic Designer",
            checked_in_at: "2026-12-07T08:30:00.000Z",
          },
        ]}
      />,
    );

    expect(screen.getByText("Who's at the office")).toBeInTheDocument();
    expect(screen.getByText("Alex Designer")).toBeInTheDocument();
    expect(screen.getByText("Graphic Designer")).toBeInTheDocument();
  });

  it("shows an empty state when nobody is currently at the office", () => {
    render(<OfficePresencePanel people={[]} />);

    expect(screen.getByText("No one is currently checked in.")).toBeInTheDocument();
  });
});
