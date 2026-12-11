import { describe, expect, it } from "vitest";

import { buildPostgrestSearchFilter, searchWorkspacePages } from "@/lib/workspace-search";

describe("workspace search filters", () => {
  it("escapes filter syntax and preserves literal wildcard characters", () => {
    expect(buildPostgrestSearchFilter(["name", "client"], "  100%_off, (draft)  ")).toBe(
      "name.ilike.%100\\%\\_off\\, \\(draft\\)%,client.ilike.%100\\%\\_off\\, \\(draft\\)%",
    );
  });

  it("only returns navigation destinations available to the current role", () => {
    expect(searchWorkspacePages("overview", "INVESTOR")).toEqual([
      expect.objectContaining({ title: "Overview", href: "/" }),
    ]);
    expect(searchWorkspacePages("invoices", "INVESTOR")).toEqual([]);
  });
});
