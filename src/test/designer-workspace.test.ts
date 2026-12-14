import { describe, expect, it } from "vitest";

import {
  getWorkspaceVideoEmbedUrl,
  isWorkspaceFileAllowed,
  WORKSPACE_FILE_ACCEPT,
} from "@/lib/designer-workspace";

describe("workspace file uploads", () => {
  it.each([
    ["README.md", "text/markdown"],
    ["notes.txt", "text/plain"],
    ["component.tsx", ""],
    ["main.py", ""],
    ["schema.sql", "application/sql"],
  ])("allows text and programming file %s", (fileName, mimeType) => {
    expect(isWorkspaceFileAllowed(fileName, mimeType)).toBe(true);
  });

  it("does not allow executable or other unsupported extensions", () => {
    expect(isWorkspaceFileAllowed("malware.exe", "application/octet-stream")).toBe(false);
  });

  it("includes text and programming extensions in the file input accept list", () => {
    expect(WORKSPACE_FILE_ACCEPT).toContain(".txt");
    expect(WORKSPACE_FILE_ACCEPT).toContain(".md");
    expect(WORKSPACE_FILE_ACCEPT).toContain(".tsx");
    expect(WORKSPACE_FILE_ACCEPT).toContain(".py");
  });
});

describe("workspace video embeds", () => {
  it.each([
    {
      url: "https://www.youtube.com/watch?v=a1B2c3D4e5F&t=30",
      expected: "https://www.youtube-nocookie.com/embed/a1B2c3D4e5F?autoplay=1",
    },
    {
      url: "https://youtu.be/a1B2c3D4e5F",
      expected: "https://www.youtube-nocookie.com/embed/a1B2c3D4e5F?autoplay=1",
    },
    {
      url: "https://youtube.com/shorts/a1B2c3D4e5F",
      expected: "https://www.youtube-nocookie.com/embed/a1B2c3D4e5F?autoplay=1",
    },
  ])("creates a privacy-enhanced YouTube embed for $url", ({ url, expected }) => {
    expect(getWorkspaceVideoEmbedUrl(url)).toBe(expected);
  });

  it("supports Vimeo links and retains the private-video hash", () => {
    expect(getWorkspaceVideoEmbedUrl("https://vimeo.com/123456789?h=privatehash")).toBe(
      "https://player.vimeo.com/video/123456789?h=privatehash&autoplay=1",
    );
  });

  it.each([
    "https://youtube.com.attacker.test/watch?v=a1B2c3D4e5F",
    "https://youtube.com/watch?v=invalid",
    "javascript:alert(1)",
    "https://example.com/tutorial",
  ])("does not embed unsupported or unsafe URLs: %s", (url) => {
    expect(getWorkspaceVideoEmbedUrl(url)).toBeNull();
  });
});
