import { describe, expect, it } from "vitest";

import { summarizeAttendance, type AttendanceSession } from "@/lib/attendance";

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

describe("attendance summaries", () => {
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
});
