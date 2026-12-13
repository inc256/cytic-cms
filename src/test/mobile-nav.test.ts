import { describe, expect, it } from "vitest";

import { mobileNavForRole } from "@/components/cms/nav";
import { CMS_ROLES } from "@/lib/cms-access";

describe("mobile navigation", () => {
  it("shows CEO shortcuts without settings or a more button", () => {
    const items = mobileNavForRole("CEO");

    expect(items.map((item) => item.title)).toEqual([
      "Overview",
      "Timetable",
      "Attendance",
      "Notifications",
    ]);
  });

  it("shows the designer overview without settings or a more button", () => {
    const items = mobileNavForRole("DESIGNER");

    expect(items.map((item) => item.to)).toEqual([
      "/designer-workspace",
      "/timetable",
      "/attendance",
      "/notifications",
    ]);
  });

  it.each(CMS_ROLES)("excludes Settings and More from the %s bottom bar", (role) => {
    const titles = mobileNavForRole(role).map((item) => item.title);

    expect(titles).not.toContain("Settings");
    expect(titles).not.toContain("More");
  });
});
