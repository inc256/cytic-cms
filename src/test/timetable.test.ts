import { describe, expect, it } from "vitest";

import { fromVapidBase64Url, getTimetableToday } from "@/lib/timetable";

describe("timetable utilities", () => {
  it("uses the configured Uganda calendar date across UTC day boundaries", () => {
    expect(getTimetableToday(new Date("2026-12-08T21:30:00.000Z"))).toBe("2026-12-09");
    expect(getTimetableToday(new Date("2026-12-09T20:59:00.000Z"))).toBe("2026-12-09");
    expect(getTimetableToday(new Date("2026-12-09T21:00:00.000Z"))).toBe("2026-12-10");
  });

  it("decodes URL-safe VAPID public keys", () => {
    expect(Array.from(fromVapidBase64Url("AQID-_8"))).toEqual([1, 2, 3, 251, 255]);
  });
});
