import { getSupabaseClient } from "@/lib/supabase";

export const WORKSPACE_BUCKET = "designer-workspace";
export const WORKSPACE_TYPES = [
  "guideline",
  "procedure",
  "policy",
  "checklist",
  "learning",
  "resource",
  "notice",
] as const;

export type WorkspaceType = (typeof WORKSPACE_TYPES)[number];
export const WORKSPACE_STATUSES = ["Draft", "In review", "Published", "Archived"] as const;
export type WorkspaceStatus = (typeof WORKSPACE_STATUSES)[number];
export function isWorkspaceStatus(value: unknown): value is WorkspaceStatus {
  return typeof value === "string" && WORKSPACE_STATUSES.some((status) => status === value);
}
export type WorkspaceCategory = {
  id: string;
  name: string;
  workspace_type: WorkspaceType;
  description: string;
  sort_order: number;
};
export type WorkspaceDocument = {
  id: string;
  workspace_type: Exclude<WorkspaceType, "resource" | "notice">;
  category_id: string | null;
  title: string;
  summary: string;
  content: string;
  objectives: string[];
  attachment_paths: string[];
  external_url: string | null;
  status: WorkspaceStatus;
  version: number;
  mandatory_reading: boolean;
  require_renewed_acknowledgement: boolean;
  published_at: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};
export type WorkspaceResource = {
  id: string;
  category_id: string | null;
  name: string;
  description: string;
  resource_type: string;
  preview_path: string | null;
  file_path: string | null;
  external_url: string | null;
  status: WorkspaceStatus;
  created_at: string;
  updated_at: string;
};
export const DESIGN_REVIEW_STATUSES = [
  "Draft",
  "In review",
  "Changes requested",
  "Approved",
] as const;
export type DesignReviewStatus = (typeof DESIGN_REVIEW_STATUSES)[number];
export type WorkspaceDesignReviewRevision = {
  id: string;
  review_id: string;
  revision_number: number;
  note: string;
  file_path: string | null;
  external_url: string | null;
  submitted_by: string;
  created_at: string;
};
export type WorkspaceDesignReviewComment = {
  id: string;
  review_id: string;
  body: string;
  author_id: string;
  created_at: string;
};
export type WorkspaceDesignReview = {
  id: string;
  title: string;
  brief: string;
  status: DesignReviewStatus;
  created_by: string;
  approved_by: string | null;
  approved_at: string | null;
  submitted_at: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
  revisions: WorkspaceDesignReviewRevision[];
  comments: WorkspaceDesignReviewComment[];
};
export type WorkspaceNotice = {
  id: string;
  title: string;
  message: string;
  attachment_path: string | null;
  priority: "Low" | "Normal" | "High" | "Urgent";
  published_at: string | null;
  expires_at: string | null;
  show_after_expiry: boolean;
  pinned: boolean;
  audience_roles: string[];
  status: WorkspaceStatus;
  created_at: string;
  updated_at: string;
};
export type WorkspaceAcknowledgement = {
  document_id: string;
  document_version: number;
  user_id: string;
  acknowledged_at: string;
};

export async function saveWorkspaceRow(
  table: string,
  values: Record<string, unknown>,
  id?: string,
) {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase is not configured.");
  const result = id
    ? await supabase.from(table).update(values).eq("id", id).select().single()
    : await supabase.from(table).insert(values).select().single();
  if (result.error) {
    const diagnostic = [
      result.error.code ? `(${result.error.code})` : "",
      result.error.details,
      result.error.hint ? `Hint: ${result.error.hint}` : "",
    ]
      .filter(Boolean)
      .join(" ");
    throw new Error(diagnostic ? `${result.error.message} ${diagnostic}` : result.error.message);
  }
  return result.data;
}

export async function deleteWorkspaceRow(table: string, id: string) {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase is not configured.");
  const result = await supabase.from(table).delete().eq("id", id);
  if (result.error) throw new Error(result.error.message);
}

const allowedMimeTypes = new Set([
  "application/pdf",
  "application/zip",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/json",
  "application/xml",
  "application/javascript",
  "application/typescript",
  "application/x-httpd-php",
  "application/x-python-code",
  "application/x-sh",
  "application/x-yaml",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/svg+xml",
]);

const allowedTextExtensions = new Set([
  ".txt",
  ".md",
  ".markdown",
  ".csv",
  ".tsv",
  ".json",
  ".jsonc",
  ".yaml",
  ".yml",
  ".xml",
  ".toml",
  ".ini",
  ".cfg",
  ".conf",
  ".log",
  ".env",
  ".sql",
  ".html",
  ".htm",
  ".css",
  ".scss",
  ".sass",
  ".less",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".ts",
  ".tsx",
  ".vue",
  ".svelte",
  ".py",
  ".pyw",
  ".java",
  ".kt",
  ".kts",
  ".c",
  ".h",
  ".cc",
  ".cpp",
  ".cxx",
  ".hpp",
  ".hxx",
  ".cs",
  ".php",
  ".phtml",
  ".rb",
  ".go",
  ".rs",
  ".swift",
  ".scala",
  ".sc",
  ".dart",
  ".r",
  ".pl",
  ".pm",
  ".lua",
  ".groovy",
  ".gradle",
  ".sh",
  ".bash",
  ".zsh",
  ".fish",
  ".ps1",
  ".bat",
  ".cmd",
  ".dockerfile",
  ".gitignore",
  ".gitattributes",
  ".editorconfig",
]);

const allowedTextBaseNames = new Set([
  "dockerfile",
  "makefile",
  "gemfile",
  "rakefile",
]);

export const WORKSPACE_FILE_ACCEPT = [
  ".pdf",
  ".doc",
  ".docx",
  ".ppt",
  ".pptx",
  ".xls",
  ".xlsx",
  ".zip",
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".gif",
  ".svg",
  ...[...allowedTextExtensions].sort(),
].join(",");

export function isWorkspaceFileAllowed(fileName: string, mimeType: string): boolean {
  const lowerName = fileName.toLowerCase();
  const baseName = lowerName.split(/[\\/]/).pop() ?? lowerName;
  const dotIndex = lowerName.lastIndexOf(".");
  const extension = dotIndex >= 0 ? lowerName.slice(dotIndex) : "";
  return (
    allowedMimeTypes.has(mimeType.toLowerCase()) ||
    allowedTextExtensions.has(extension) ||
    allowedTextBaseNames.has(baseName) ||
    mimeType.toLowerCase().startsWith("text/")
  );
}

export async function uploadWorkspaceFile(file: File) {
  if (!isWorkspaceFileAllowed(file.name, file.type))
    throw new Error("This file type is not allowed.");
  if (file.size > 20 * 1024 * 1024) throw new Error("Files must be 20 MB or smaller.");
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase is not configured.");
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError) throw new Error(userError.message);
  if (!user) throw new Error("Sign in before uploading files.");
  const safeName = file.name.replace(/[^\w.-]/g, "_");
  const path = `${user.id}/${crypto.randomUUID()}-${safeName}`;
  const result = await supabase.storage.from(WORKSPACE_BUCKET).upload(path, file, {
    cacheControl: "3600",
    contentType: file.type,
    upsert: false,
  });
  if (result.error) throw new Error(result.error.message);
  return path;
}

export async function removeWorkspaceFiles(paths: string[]) {
  if (!paths.length) return;
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase is not configured.");
  const result = await supabase.storage.from(WORKSPACE_BUCKET).remove(paths);
  if (result.error) throw new Error(result.error.message);
}

export async function getWorkspaceFileUrl(path: string, download = false) {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase is not configured.");
  const result = await supabase.storage.from(WORKSPACE_BUCKET).createSignedUrl(path, 300, {
    download,
  });
  if (result.error) throw new Error(result.error.message);
  return result.data.signedUrl;
}

export function safeExternalUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

export function getWorkspaceVideoEmbedUrl(value: string | null): string | null {
  const safeUrl = safeExternalUrl(value);
  if (!safeUrl) return null;

  const url = new URL(safeUrl);
  const hostname = url.hostname.toLowerCase().replace(/^www\./, "");

  if (
    hostname === "youtu.be" ||
    hostname === "youtube.com" ||
    hostname === "m.youtube.com" ||
    hostname === "youtube-nocookie.com"
  ) {
    const segments = url.pathname.split("/").filter(Boolean);
    const videoId =
      hostname === "youtu.be"
        ? segments[0]
        : url.pathname === "/watch"
          ? url.searchParams.get("v")
          : ["embed", "shorts", "live", "v"].includes(segments[0] ?? "")
            ? segments[1]
            : null;

    return videoId && /^[\w-]{11}$/.test(videoId)
      ? `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1`
      : null;
  }

  if (hostname === "vimeo.com" || hostname === "player.vimeo.com") {
    const segments = url.pathname.split("/").filter(Boolean);
    const videoSegmentIndex = segments.lastIndexOf("video");
    const videoId =
      videoSegmentIndex >= 0 ? segments[videoSegmentIndex + 1] : segments[segments.length - 1];
    if (!videoId || !/^\d+$/.test(videoId)) return null;

    const embedUrl = new URL(`https://player.vimeo.com/video/${videoId}`);
    const privacyHash = url.searchParams.get("h");
    if (privacyHash) embedUrl.searchParams.set("h", privacyHash);
    embedUrl.searchParams.set("autoplay", "1");
    return embedUrl.href;
  }

  return null;
}

export async function fetchWorkspaceDesignReviews(): Promise<WorkspaceDesignReview[]> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase is not configured.");

  const [reviews, revisions, comments] = await Promise.all([
    supabase.from("cms_design_reviews").select("*").order("updated_at", { ascending: false }),
    supabase
      .from("cms_design_review_revisions")
      .select("*")
      .order("revision_number", { ascending: false }),
    supabase.from("cms_design_review_comments").select("*").order("created_at"),
  ]);
  if (reviews.error) throw new Error(reviews.error.message);
  if (revisions.error) throw new Error(revisions.error.message);
  if (comments.error) throw new Error(comments.error.message);

  const revisionRows = (revisions.data ?? []) as WorkspaceDesignReviewRevision[];
  const commentRows = (comments.data ?? []) as WorkspaceDesignReviewComment[];
  return ((reviews.data ?? []) as Omit<WorkspaceDesignReview, "revisions" | "comments">[]).map(
    (review) => ({
      ...review,
      revisions: revisionRows.filter((revision) => revision.review_id === review.id),
      comments: commentRows.filter((comment) => comment.review_id === review.id),
    }),
  );
}

export async function createWorkspaceDesignReview(input: {
  title: string;
  brief: string;
  note: string;
  filePath: string | null;
  externalUrl: string | null;
  submitForReview: boolean;
}): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase is not configured.");
  const result = await supabase.rpc("create_workspace_design_review", {
    p_title: input.title,
    p_brief: input.brief,
    p_note: input.note,
    p_file_path: input.filePath,
    p_external_url: input.externalUrl,
    p_submit_for_review: input.submitForReview,
  });
  if (result.error) throw new Error(result.error.message);
  if (typeof result.data !== "string")
    throw new Error("The new design review ID was not returned.");
  return result.data;
}

export async function submitWorkspaceDesignReview(reviewId: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase is not configured.");
  const result = await supabase.rpc("submit_workspace_design_review", {
    p_review_id: reviewId,
  });
  if (result.error) throw new Error(result.error.message);
}

export async function submitWorkspaceDesignReviewRevision(input: {
  reviewId: string;
  note: string;
  filePath: string | null;
  externalUrl: string | null;
}): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase is not configured.");
  const result = await supabase.rpc("submit_workspace_design_review_revision", {
    p_review_id: input.reviewId,
    p_note: input.note,
    p_file_path: input.filePath,
    p_external_url: input.externalUrl,
  });
  if (result.error) throw new Error(result.error.message);
}

export async function addWorkspaceDesignReviewComment(
  reviewId: string,
  body: string,
): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase is not configured.");
  const result = await supabase.from("cms_design_review_comments").insert({
    review_id: reviewId,
    body,
  });
  if (result.error) throw new Error(result.error.message);
}

export async function decideWorkspaceDesignReview(
  reviewId: string,
  status: "Changes requested" | "Approved",
  comment: string,
): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase is not configured.");
  const result = await supabase.rpc("decide_workspace_design_review", {
    p_review_id: reviewId,
    p_status: status,
    p_comment: comment,
  });
  if (result.error) throw new Error(result.error.message);
}
